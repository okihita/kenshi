package app

import (
	"context"
	"math"
	"sort"
	"time"

	"kenshi/internal/ledger"
)

// AgingItem represents a single posted AR (1-1200) or AP (2-1000) movement contributing
// to the outstanding receivable/payable position, with its age in days.
type AgingItem struct {
	JournalID   string `json:"journal_id"`
	Date        string `json:"date"`
	Description string `json:"description"`
	AccountCode string `json:"account_code"`
	Side        string `json:"side"` // "ar" | "ap"
	Amount      int64  `json:"amount"`
	DaysOld     int    `json:"days_old"`
	Bucket      string `json:"bucket"` // "0-30" | "31-60" | "61-90" | ">90"
}

// AgingBucketSummary totals one aging bucket for receivables and payables.
type AgingBucketSummary struct {
	Bucket   string `json:"bucket"`
	Label    string `json:"label"`
	ARTotal  int64  `json:"ar_total"`
	ARCount  int    `json:"ar_count"`
	APTotal  int64  `json:"ap_total"`
	APCount  int    `json:"ap_count"`
}

// AgingReport summarizes open AR (1-1200) and AP (2-1000) balances by age bucket.
type AgingReport struct {
	AsOfDate   string               `json:"as_of_date"`
	ARTotal    int64                `json:"ar_total"`
	APTotal    int64                `json:"ap_total"`
	Buckets    []AgingBucketSummary `json:"buckets"`
	ARItems    []AgingItem          `json:"ar_items"`
	APItems    []AgingItem          `json:"ap_items"`
}

func agingBucket(days int) string {
	switch {
	case days <= 30:
		return "0-30"
	case days <= 60:
		return "31-60"
	case days <= 90:
		return "61-90"
	default:
		return ">90"
	}
}

// AgingReport computes AR (1-1200) and AP (2-1000) aging from posted ledger lines.
// Net balances are authoritative from ledger_lines; positive invoice/bill movements
// are matched FIFO against settlements so settled items drop off automatically.
func (a *App) AgingReport(ctx context.Context) (AgingReport, error) {
	todayStr := jakartaTodayISO(a.now())
	today, _ := time.Parse("2006-01-02", todayStr)

	rows, err := a.db.QueryContext(ctx, `
		SELECT j.id, j.date, j.description, ll.account_code, ll.debit::bigint, ll.credit::bigint
		FROM ledger_lines ll
		JOIN journals j ON j.id = ll.journal_id
		WHERE ll.account_code IN ($1, $2)
		ORDER BY j.date ASC, j.seq ASC, ll.id ASC`,
		ledger.AccountReceivable, ledger.AccountPayable,
	)
	if err != nil {
		return AgingReport{}, err
	}
	defer rows.Close()

	var arDebits, arCredits int64
	var apCredits, apDebits int64
	var arSettled, apSettled int64
	var arOpen, apOpen []AgingItem

	for rows.Next() {
		var jid, dateStr, desc, code string
		var debit, credit int64
		if err := rows.Scan(&jid, &dateStr, &desc, &code, &debit, &credit); err != nil {
			return AgingReport{}, err
		}
		txDate, parseErr := time.Parse("2006-01-02", dateStr)
		days := 0
		if parseErr == nil {
			days = int(math.Floor(today.Sub(txDate).Hours() / 24))
			if days < 0 {
				days = 0
			}
		}
		if code == ledger.AccountReceivable {
			arDebits += debit
			arCredits += credit
			if debit > credit {
				arOpen = append(arOpen, AgingItem{
					JournalID: jid, Date: dateStr, Description: desc,
					AccountCode: code, Side: "ar", Amount: debit - credit,
					DaysOld: days, Bucket: agingBucket(days),
				})
			} else if credit > debit {
				arSettled += credit - debit
			}
		} else {
			apCredits += credit
			apDebits += debit
			if credit > debit {
				apOpen = append(apOpen, AgingItem{
					JournalID: jid, Date: dateStr, Description: desc,
					AccountCode: code, Side: "ap", Amount: credit - debit,
					DaysOld: days, Bucket: agingBucket(days),
				})
			} else if debit > credit {
				apSettled += debit - credit
			}
		}
	}
	if err := rows.Err(); err != nil {
		return AgingReport{}, err
	}

	// Apply only net settlement excess FIFO against oldest open invoices/bills.
	arRemaining := fifoApplySettlements(arOpen, arSettled)
	apRemaining := fifoApplySettlements(apOpen, apSettled)

	bucketDefs := []struct{ key, label string }{
		{"0-30", "0-30 hari"},
		{"31-60", "31-60 hari"},
		{"61-90", "61-90 hari"},
		{">90", ">90 hari"},
	}
	buckets := make([]AgingBucketSummary, len(bucketDefs))
	bucketIdx := make(map[string]int, len(bucketDefs))
	for i, d := range bucketDefs {
		buckets[i] = AgingBucketSummary{Bucket: d.key, Label: d.label}
		bucketIdx[d.key] = i
	}
	var arTotal, apTotal int64
	for _, it := range arRemaining {
		arTotal += it.Amount
		idx := bucketIdx[it.Bucket]
		buckets[idx].ARTotal += it.Amount
		buckets[idx].ARCount++
	}
	for _, it := range apRemaining {
		apTotal += it.Amount
		idx := bucketIdx[it.Bucket]
		buckets[idx].APTotal += it.Amount
		buckets[idx].APCount++
	}
	// If net ledger balance differs due to credit-note-first edge case, keep total honest.
	if netAR := arDebits - arCredits; netAR >= 0 && arTotal != netAR {
		arTotal = netAR
	}
	if netAP := apCredits - apDebits; netAP >= 0 && apTotal != netAP {
		apTotal = netAP
	}

	return AgingReport{
		AsOfDate: todayStr,
		ARTotal:  arTotal,
		APTotal:  apTotal,
		Buckets:  buckets,
		ARItems:  arRemaining,
		APItems:  apRemaining,
	}, nil
}

func fifoApplySettlements(items []AgingItem, settled int64) []AgingItem {
	out := make([]AgingItem, 0, len(items))
	rem := settled
	for _, it := range items {
		amt := it.Amount
		if rem > 0 {
			if rem >= amt {
				rem -= amt
				continue
			}
			amt -= rem
			rem = 0
		}
		if amt > 0 {
			it.Amount = amt
			out = append(out, it)
		}
	}
	return out
}

// ExpenseBreakdownRow compares one expense/COGS account across the latest and previous posted month.
type ExpenseBreakdownRow struct {
	AccountCode string  `json:"account_code"`
	AccountName string  `json:"account_name"`
	Latest      int64   `json:"latest"`
	Previous    int64   `json:"previous"`
	Delta       int64   `json:"delta"`
	ChangePct   float64 `json:"change_pct"`
	SharePct    float64 `json:"share_pct"`
}

// ExpenseBreakdownReport compares COGS & Opex accounts month-over-month.
type ExpenseBreakdownReport struct {
	LatestMonth   string                `json:"latest_month"`
	LatestLabel   string                `json:"latest_label"`
	PreviousMonth string                `json:"previous_month,omitempty"`
	PreviousLabel string                `json:"previous_label,omitempty"`
	TotalLatest   int64                 `json:"total_latest"`
	TotalPrevious int64                 `json:"total_previous"`
	Rows          []ExpenseBreakdownRow `json:"rows"`
}

// ExpenseBreakdown compares each COGS/Opex account between the latest two posted months.
func (a *App) ExpenseBreakdown(ctx context.Context) (ExpenseBreakdownReport, error) {
	months, err := a.monthlyPL(ctx, a.db)
	if err != nil {
		return ExpenseBreakdownReport{}, err
	}
	if len(months) == 0 {
		return ExpenseBreakdownReport{Rows: []ExpenseBreakdownRow{}}, nil
	}
	latest := months[len(months)-1]
	rep := ExpenseBreakdownReport{
		LatestMonth: latest.Month,
		LatestLabel: latest.Label,
		Rows:        []ExpenseBreakdownRow{},
	}
	prevMonth := ""
	if len(months) > 1 {
		prev := months[len(months)-2]
		prevMonth = prev.Month
		rep.PreviousMonth = prev.Month
		rep.PreviousLabel = prev.Label
	}

	rows, err := a.db.QueryContext(ctx, `
		SELECT substr(j.date, 1, 7) AS month, a.code, a.name,
		       COALESCE(SUM(ll.debit - ll.credit), 0)::bigint AS net
		FROM ledger_lines ll
		JOIN accounts a ON a.code = ll.account_code
		JOIN journals j ON j.id = ll.journal_id
		WHERE a.type = $1 AND substr(j.date, 1, 7) IN ($2, $3)
		GROUP BY month, a.code, a.name`,
		ledger.TypeExpense, latest.Month, prevMonth,
	)
	if err != nil {
		return ExpenseBreakdownReport{}, err
	}
	defer rows.Close()

	type agg struct {
		name     string
		latest   int64
		previous int64
	}
	byCode := map[string]*agg{}
	for rows.Next() {
		var m, code, name string
		var net int64
		if err := rows.Scan(&m, &code, &name, &net); err != nil {
			return ExpenseBreakdownReport{}, err
		}
		entry := byCode[code]
		if entry == nil {
			entry = &agg{name: name}
			byCode[code] = entry
		}
		if m == latest.Month {
			entry.latest += net
		} else if prevMonth != "" && m == prevMonth {
			entry.previous += net
		}
	}
	if err := rows.Err(); err != nil {
		return ExpenseBreakdownReport{}, err
	}

	for code, entry := range byCode {
		if entry.latest == 0 && entry.previous == 0 {
			continue
		}
		rep.TotalLatest += entry.latest
		rep.TotalPrevious += entry.previous
		delta := entry.latest - entry.previous
		changePct := 0.0
		if entry.previous > 0 {
			changePct = round4(float64(delta) / float64(entry.previous))
		}
		rep.Rows = append(rep.Rows, ExpenseBreakdownRow{
			AccountCode: code,
			AccountName: entry.name,
			Latest:      entry.latest,
			Previous:    entry.previous,
			Delta:       delta,
			ChangePct:   changePct,
		})
	}
	for i := range rep.Rows {
		if rep.TotalLatest > 0 {
			rep.Rows[i].SharePct = round4(float64(rep.Rows[i].Latest) / float64(rep.TotalLatest))
		}
	}
	sort.Slice(rep.Rows, func(i, j int) bool {
		if rep.Rows[i].Latest != rep.Rows[j].Latest {
			return rep.Rows[i].Latest > rep.Rows[j].Latest
		}
		return rep.Rows[i].AccountCode < rep.Rows[j].AccountCode
	})
	return rep, nil
}
