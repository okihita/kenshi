package app

import (
	"context"
	"fmt"
	"math"
	"time"

	"kenshi/internal/ledger"
)

func round2(v float64) float64 { return math.Round(v*100) / 100 }
func round4(v float64) float64 { return math.Round(v*10000) / 10000 }

// ledgerBalances sums posted ledger lines per account: debit - credit.
func (a *App) ledgerBalances(ctx context.Context, q execer) (map[string]int64, error) {
	rows, err := q.QueryContext(ctx, `SELECT account_code, (COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0))::bigint FROM ledger_lines GROUP BY account_code`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int64{}
	for rows.Next() {
		var code string
		var bal int64
		if err := rows.Scan(&code, &bal); err != nil {
			return nil, err
		}
		out[code] = bal
	}
	return out, rows.Err()
}

func (a *App) monthlyPL(ctx context.Context, q execer) ([]MonthPL, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT substr(j.date, 1, 7) AS month,
			COALESCE(SUM(CASE WHEN a.type = $1 THEN ll.credit - ll.debit ELSE 0 END), 0)::bigint AS revenue,
			COALESCE(SUM(CASE WHEN a.type = $2 AND a.code LIKE '5-%' THEN ll.debit - ll.credit ELSE 0 END), 0)::bigint AS cogs,
			COALESCE(SUM(CASE WHEN a.type = $3 AND a.code NOT LIKE '5-%' THEN ll.debit - ll.credit ELSE 0 END), 0)::bigint AS opex
		FROM ledger_lines ll
		JOIN accounts a ON a.code = ll.account_code
		JOIN journals j ON j.id = ll.journal_id
		GROUP BY month
		ORDER BY month`,
		ledger.TypeRevenue, ledger.TypeExpense, ledger.TypeExpense)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []MonthPL
	for rows.Next() {
		var m MonthPL
		var revenue, cogs, opex int64
		if err := rows.Scan(&m.Month, &revenue, &cogs, &opex); err != nil {
			return nil, err
		}
		m.Label = MonthLabel(m.Month)
		m.Revenue, m.COGS, m.Opex = revenue, cogs, opex
		m.GrossProfit = revenue - cogs
		m.NetProfit = m.GrossProfit - opex
		if revenue != 0 {
			m.GrossMargin = round4(float64(m.GrossProfit) / float64(revenue))
			m.NetMargin = round4(float64(m.NetProfit) / float64(revenue))
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// MonthlyPL returns the income statement per month, oldest first.
func (a *App) MonthlyPL(ctx context.Context) ([]MonthPL, error) {
	return a.monthlyPL(ctx, a.db)
}

func (a *App) dailyPL(ctx context.Context, q execer, month string) ([]DayPL, error) {
	out := []DayPL{}
	if month == "" {
		return out, nil
	}
	t, err := time.Parse("2006-01", month)
	if err != nil {
		return out, fmt.Errorf("invalid month %q: %w", month, err)
	}
	daysInMonth := time.Date(t.Year(), t.Month()+1, 0, 0, 0, 0, 0, time.UTC).Day()
	rows, err := q.QueryContext(ctx, `
		SELECT j.date,
			COALESCE(SUM(CASE WHEN a.type = $1 THEN ll.credit - ll.debit ELSE 0 END), 0)::bigint AS revenue,
			COALESCE(SUM(CASE WHEN a.type = $2 AND a.code LIKE '5-%' THEN ll.debit - ll.credit ELSE 0 END), 0)::bigint AS cogs,
			COALESCE(SUM(CASE WHEN a.type = $3 AND a.code NOT LIKE '5-%' THEN ll.debit - ll.credit ELSE 0 END), 0)::bigint AS opex
		FROM ledger_lines ll
		JOIN accounts a ON a.code = ll.account_code
		JOIN journals j ON j.id = ll.journal_id
		WHERE substr(j.date, 1, 7) = $4
		GROUP BY j.date
		ORDER BY j.date`,
		ledger.TypeRevenue, ledger.TypeExpense, ledger.TypeExpense, month)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byDate := make(map[string]DayPL, daysInMonth)
	for rows.Next() {
		var d DayPL
		if err := rows.Scan(&d.Date, &d.Revenue, &d.COGS, &d.Opex); err != nil {
			return nil, err
		}
		d.NetProfit = d.Revenue - d.COGS - d.Opex
		byDate[d.Date] = d
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out = make([]DayPL, 0, daysInMonth)
	for day := 1; day <= daysInMonth; day++ {
		date := fmt.Sprintf("%s-%02d", month, day)
		row := byDate[date]
		row.Date = date
		row.Day = day
		out = append(out, row)
	}
	return out, nil
}

// DailyPL returns zero-filled daily income statement rows for YYYY-MM.
func (a *App) DailyPL(ctx context.Context, month string) ([]DayPL, error) {
	return a.dailyPL(ctx, a.db, month)
}

// TrialBalance returns every account's debit/credit movement across the posted
// ledger. Total debits must equal total credits.
func (a *App) TrialBalance(ctx context.Context) (TrialBalance, error) {
	rows, err := a.db.QueryContext(ctx, `
		SELECT a.code, a.name, a.type, COALESCE(SUM(ll.debit), 0)::bigint, COALESCE(SUM(ll.credit), 0)::bigint
		FROM accounts a
		LEFT JOIN ledger_lines ll ON ll.account_code = a.code
		GROUP BY a.code, a.name, a.type
		ORDER BY a.code`)
	if err != nil {
		return TrialBalance{}, err
	}
	defer rows.Close()
	tb := TrialBalance{Rows: []TrialBalanceRow{}}
	for rows.Next() {
		var r TrialBalanceRow
		if err := rows.Scan(&r.Code, &r.Name, &r.Type, &r.Debit, &r.Credit); err != nil {
			return TrialBalance{}, err
		}
		r.Balance = r.Debit - r.Credit
		tb.Rows = append(tb.Rows, r)
		tb.TotalDebit += r.Debit
		tb.TotalCredit += r.Credit
	}
	if err := rows.Err(); err != nil {
		return TrialBalance{}, err
	}
	tb.Balanced = tb.TotalDebit == tb.TotalCredit
	return tb, nil
}

// Ledger returns posted ledger lines, newest first.
func (a *App) Ledger(ctx context.Context, limit int) ([]LedgerRow, error) {
	if limit <= 0 || limit > 2000 {
		limit = 300
	}
	rows, err := a.db.QueryContext(ctx, `
		SELECT ll.id, ll.journal_id, j.date, j.description, ll.account_code, COALESCE(a.name, ''), ll.debit, ll.credit, ll.posted_at
		FROM ledger_lines ll
		JOIN journals j ON j.id = ll.journal_id
		LEFT JOIN accounts a ON a.code = ll.account_code
		ORDER BY ll.id DESC
		LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []LedgerRow{}
	for rows.Next() {
		var r LedgerRow
		if err := rows.Scan(&r.ID, &r.JournalID, &r.Date, &r.Description, &r.AccountCode, &r.AccountName, &r.Debit, &r.Credit, &r.PostedAt); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// AuditEvents returns the audit trail, newest first.
func (a *App) AuditEvents(ctx context.Context, limit int) ([]AuditEvent, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	rows, err := a.db.QueryContext(ctx, `SELECT id, at, actor, action, entity, entity_id, summary, detail FROM audit_events ORDER BY id DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AuditEvent{}
	for rows.Next() {
		var e AuditEvent
		var detail string
		if err := rows.Scan(&e.ID, &e.At, &e.Actor, &e.Action, &e.Entity, &e.EntityID, &e.Summary, &detail); err != nil {
			return nil, err
		}
		e.Detail = detailJSON(detail)
		out = append(out, e)
	}
	return out, rows.Err()
}

func (a *App) count(ctx context.Context, query string, args ...any) (int, error) {
	var n int
	err := a.db.QueryRowContext(ctx, query, args...).Scan(&n)
	return n, err
}

// TaxReport summarises PPN Keluaran (output VAT), PPN Masukan (input VAT) and
// the net payable from posted ledger lines. Negative Payable = lebih bayar.
type TaxReport struct {
	OutputVAT     int64          `json:"output_vat"`
	InputVAT      int64          `json:"input_vat"`
	Payable       int64          `json:"payable"`
	OutputSources []AnswerSource `json:"output_sources"`
	InputSources  []AnswerSource `json:"input_sources"`
}

func (a *App) taxReport(ctx context.Context, q execer) (TaxReport, error) {
	balances, err := a.ledgerBalances(ctx, q)
	if err != nil {
		return TaxReport{}, err
	}
	rep := TaxReport{
		OutputVAT: -balances[ledger.AccountVATOut], // credit-normal liability
		InputVAT:  balances[ledger.AccountVATIn],   // debit-normal asset
	}
	rep.Payable = rep.OutputVAT - rep.InputVAT
	if rep.OutputSources, err = a.journalsOnAccounts(ctx, q, []string{ledger.AccountVATOut}, 5); err != nil {
		return TaxReport{}, err
	}
	if rep.InputSources, err = a.journalsOnAccounts(ctx, q, []string{ledger.AccountVATIn}, 5); err != nil {
		return TaxReport{}, err
	}
	return rep, nil
}

// TaxReport returns the PPN recap from the posted ledger.
func (a *App) TaxReport(ctx context.Context) (TaxReport, error) {
	return a.taxReport(ctx, a.db)
}

// Overview assembles the dashboard payload.
func (a *App) Overview(ctx context.Context) (Overview, error) {
	company, err := a.GetCompany(ctx)
	if err != nil {
		return Overview{}, err
	}
	months, err := a.monthlyPL(ctx, a.db)
	if err != nil {
		return Overview{}, err
	}
	balances, err := a.ledgerBalances(ctx, a.db)
	if err != nil {
		return Overview{}, err
	}
	pending, err := a.ListJournals(ctx, "draft")
	if err != nil {
		return Overview{}, err
	}
	recent, err := a.AuditEvents(ctx, 10)
	if err != nil {
		return Overview{}, err
	}
	ov := Overview{
		Company:      company,
		Months:       months,
		DailyPL:      []DayPL{},
		CashBalances: []CashAccountBalance{},
		Pending:      pending,
		RecentAudit:  recent,
		PendingCount: len(pending),
	}
	seenCash := make(map[string]bool)
	for _, acc := range company.CashAccounts {
		if !acc.Active {
			continue
		}
		seenCash[acc.AccountCode] = true
		ov.CashBalances = append(ov.CashBalances, CashAccountBalance{
			AccountCode: acc.AccountCode,
			Name:        acc.Name,
			Kind:        acc.Kind,
			Last4:       acc.Last4,
			Balance:     balances[acc.AccountCode],
		})
	}
	if len(ov.CashBalances) == 0 {
		for _, fallback := range []struct {
			code, name, kind string
		}{
			{ledger.AccountCash, "Kas", "cash"},
			{ledger.AccountBank, "Rekening Bank", "bank"},
		} {
			if balances[fallback.code] != 0 || !seenCash[fallback.code] {
				ov.CashBalances = append(ov.CashBalances, CashAccountBalance{
					AccountCode: fallback.code,
					Name:        fallback.name,
					Kind:        fallback.kind,
					Balance:     balances[fallback.code],
				})
			}
		}
	}
	if len(months) > 0 {
		ov.DailyMonth = months[len(months)-1].Month
		ov.DailyPL, err = a.dailyPL(ctx, a.db, ov.DailyMonth)
		if err != nil {
			return Overview{}, err
		}
	}
	if ov.Months == nil {
		ov.Months = []MonthPL{}
	}
	if ov.Pending == nil {
		ov.Pending = []Journal{}
	}
	if ov.RecentAudit == nil {
		ov.RecentAudit = []AuditEvent{}
	}
	if len(pending) > 6 {
		ov.Pending = pending[:6]
	}
	if ov.Documents, err = a.count(ctx, `SELECT COUNT(*) FROM documents WHERE kind <> 'evidence'`); err != nil {
		return Overview{}, err
	}
	if ov.Journals, err = a.count(ctx, `SELECT COUNT(*) FROM journals`); err != nil {
		return Overview{}, err
	}
	if ov.Posted, err = a.count(ctx, `SELECT COUNT(*) FROM journals WHERE status IN ('posted', 'reversed')`); err != nil {
		return Overview{}, err
	}
	if ov.Reversed, err = a.count(ctx, `SELECT COUNT(*) FROM journals WHERE status = 'reversed'`); err != nil {
		return Overview{}, err
	}
	if ov.UnprocessedItems, err = a.count(ctx, `SELECT COUNT(*) FROM source_items WHERE processed = 0`); err != nil {
		return Overview{}, err
	}
	ov.NeedsOnboarding = !company.OnboardingCompleted && ov.Documents == 0 && ov.Journals == 0

	var bankTotal, cashTotal int64
	for code, bal := range balances {
		if ledger.IsBankCode(code) {
			bankTotal += bal
		}
		if ledger.IsCashCode(code) {
			cashTotal += bal
		}
	}
	m := Metrics{
		BankBalance: bankTotal,
		CashBalance: cashTotal,
	}
	if len(months) > 0 {
		latest := months[len(months)-1]
		m.LatestMonth, m.LatestLabel = latest.Month, latest.Label
		m.RevenueLatest, m.NetProfitLatest, m.GrossMarginLatest = latest.Revenue, latest.NetProfit, latest.GrossMargin
		if len(months) > 1 {
			prev := months[len(months)-2]
			m.RevenuePrevious, m.GrossMarginPrior = prev.Revenue, prev.GrossMargin
			if prev.Revenue > 0 {
				m.RevenueChangePct = round4(float64(latest.Revenue-prev.Revenue) / float64(prev.Revenue))
			}
			m.MarginDeltaPts = round2((latest.GrossMargin - prev.GrossMargin) * 100)
		}
	}
	ov.Metrics = m
	return ov, nil
}
