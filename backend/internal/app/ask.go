package app

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"kenshi/internal/ledger"
)

type categoryTotal struct {
	Code   string
	Name   string
	Amount int64
}

func containsAny(s string, subs ...string) bool {
	for _, sub := range subs {
		if strings.Contains(s, sub) {
			return true
		}
	}
	return false
}

// containsWord matches a whole word (so "ringkas" does not trigger "kas").
func containsWord(s, word string) bool {
	for _, f := range strings.FieldsFunc(s, func(r rune) bool {
		return !(r >= 'a' && r <= 'z') && !(r >= '0' && r <= '9')
	}) {
		if f == word {
			return true
		}
	}
	return false
}

func abs64(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}

func absFloat(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}

func pendingNote(count int, total int64) string {
	if count == 0 {
		return ""
	}
	return fmt.Sprintf(" Catatan: %d draf senilai %s masih menunggu persetujuan dan belum masuk buku besar.", count, FormatIDR(total))
}

func (a *App) pendingInfo(ctx context.Context, q execer) (int, int64, error) {
	var count int
	var total int64
	err := q.QueryRowContext(ctx, `
		SELECT COUNT(DISTINCT j.id), COALESCE(SUM(ll.debit), 0)::bigint
		FROM journals j
		JOIN journal_lines ll ON ll.journal_id = j.id
		WHERE j.status = 'draft'`).Scan(&count, &total)
	return count, total, err
}

func (a *App) categoryTotals(ctx context.Context, q execer, month string) ([]categoryTotal, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT a.code, a.name, COALESCE(SUM(ll.debit - ll.credit), 0)::bigint AS total
		FROM ledger_lines ll
		JOIN accounts a ON a.code = ll.account_code
		JOIN journals j ON j.id = ll.journal_id
		WHERE a.type = $1 AND substr(j.date, 1, 7) = $2
		GROUP BY a.code, a.name
		HAVING SUM(ll.debit - ll.credit) > 0
		ORDER BY total DESC`, ledger.TypeExpense, month)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []categoryTotal{}
	for rows.Next() {
		var c categoryTotal
		if err := rows.Scan(&c.Code, &c.Name, &c.Amount); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// accountMonthJournals returns the journals contributing to an account in a month.
func (a *App) accountMonthJournals(ctx context.Context, q execer, month, accountCode string, limit int) ([]AnswerSource, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT j.id, j.description, COALESCE(SUM(ll.debit - ll.credit), 0)::bigint AS amt
		FROM ledger_lines ll
		JOIN journals j ON j.id = ll.journal_id
		WHERE ll.account_code = $1 AND substr(j.date, 1, 7) = $2
		GROUP BY j.id, j.description
		HAVING SUM(ll.debit - ll.credit) > 0
		ORDER BY amt DESC
		LIMIT $3`, accountCode, month, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AnswerSource{}
	for rows.Next() {
		var s AnswerSource
		if err := rows.Scan(&s.JournalID, &s.Label, &s.Amount); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (a *App) revenueMonthJournals(ctx context.Context, q execer, month string, limit int) ([]AnswerSource, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT j.id, j.description, COALESCE(SUM(ll.credit - ll.debit), 0)::bigint AS amt
		FROM ledger_lines ll
		JOIN accounts a ON a.code = ll.account_code
		JOIN journals j ON j.id = ll.journal_id
		WHERE a.type = $1 AND substr(j.date, 1, 7) = $2
		GROUP BY j.id, j.description
		HAVING SUM(ll.credit - ll.debit) > 0
		ORDER BY amt DESC
		LIMIT $3`, ledger.TypeRevenue, month, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AnswerSource{}
	for rows.Next() {
		var s AnswerSource
		if err := rows.Scan(&s.JournalID, &s.Label, &s.Amount); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (a *App) journalsOnAccounts(ctx context.Context, q execer, accounts []string, limit int) ([]AnswerSource, error) {
	if len(accounts) == 0 {
		return []AnswerSource{}, nil
	}
	placeholders := make([]string, len(accounts))
	args := make([]any, 0, len(accounts)+1)
	for i, code := range accounts {
		placeholders[i] = fmt.Sprintf("$%d", i+1)
		args = append(args, code)
	}
	args = append(args, limit)
	query := `
		SELECT j.id, j.description, COALESCE(SUM(ll.debit - ll.credit), 0)::bigint AS bal
		FROM ledger_lines ll
		JOIN journals j ON j.id = ll.journal_id
		WHERE ll.account_code IN (` + strings.Join(placeholders, ", ") + `)
		GROUP BY j.id, j.description
		HAVING SUM(ll.debit - ll.credit) <> 0
		ORDER BY j.date DESC
		LIMIT $` + fmt.Sprint(len(accounts)+1)
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AnswerSource{}
	for rows.Next() {
		var s AnswerSource
		var balance int64
		if err := rows.Scan(&s.JournalID, &s.Label, &balance); err != nil {
			return nil, err
		}
		s.Amount = abs64(balance)
		out = append(out, s)
	}
	return out, rows.Err()
}

// Ask answers a natural-language question strictly from the posted books,
// without screen context. Kept for callers and tests; HTTP uses AskWithContext.
func (a *App) Ask(ctx context.Context, question string) (AskResult, error) {
	return a.AskWithContext(ctx, question, AskContext{})
}

// AskWithContext answers a question and attaches read-only guardrails,
// deep-link actions, the computed scope line and a context-aware audit event.
func (a *App) AskWithContext(ctx context.Context, question string, rawCtx AskContext) (AskResult, error) {
	question = strings.TrimSpace(question)
	if question == "" {
		return AskResult{}, fmt.Errorf("%w: pertanyaan wajib diisi", ErrInvalid)
	}
	context := sanitizeAskContext(rawCtx)
	q := strings.ToLower(question)
	res := AskResult{Question: question, Sources: []AnswerSource{}}

	months, err := a.monthlyPL(ctx, a.db)
	if err != nil {
		return AskResult{}, err
	}
	pendingCount, pendingTotal, err := a.pendingInfo(ctx, a.db)
	if err != nil {
		return AskResult{}, err
	}
	note := pendingNote(pendingCount, pendingTotal)
	postedCount, err := a.count(ctx, `SELECT COUNT(*) FROM journals WHERE status IN ('posted', 'reversed')`)
	if err != nil {
		return AskResult{}, err
	}
	labels := make([]string, 0, len(months))
	for _, m := range months {
		labels = append(labels, m.Label)
	}
	res.ScopeLabel = formatScopeLabel(postedCount, labels)

	auditAnswer := func() error {
		return audit(ctx, a.db, a.nowISO(), "user", "question.asked", "question", res.Intent,
			fmt.Sprintf("Pertanyaan dijawab (%s): %s", res.Intent, truncateRunes(question, 120)),
			askAuditDetail(res.Intent, context))
	}
	if guard := guardQuestion(question); guard != nil {
		res.Intent, res.Answer = guard.Intent, guard.Answer
		res.Actions = guard.Actions
		if err := auditAnswer(); err != nil {
			return AskResult{}, err
		}
		return res, nil
	}

	switch {
	case containsAny(q, "draf", "menunggu", "persetujuan", "pending", "antrean", "antrian", "approval", "setujui", "disetujui"):
		res.Intent = "pending"
		if pendingCount == 0 {
			res.Answer = "Tidak ada draf yang menunggu persetujuan — antrean bersih. Semua dokumen yang sudah diproses telah diposting ke buku besar."
		} else {
			drafts, err := a.ListJournals(ctx, "draft")
			if err != nil {
				return AskResult{}, err
			}
			lines := make([]string, 0, 3)
			for i, j := range drafts {
				if i >= 3 {
					break
				}
				lines = append(lines, fmt.Sprintf("• %s — %s — %s (keyakinan %.0f%%)", j.ID, j.Description, FormatIDR(j.Amount), j.Confidence*100))
			}
			more := ""
			if len(drafts) > 3 {
				more = fmt.Sprintf("\n…dan %d draf lain.", len(drafts)-3)
			}
			res.Answer = fmt.Sprintf("Ada %d draf senilai %s yang menunggu persetujuan dan belum masuk buku besar:\n%s%s\nBuka halaman Persetujuan untuk menyetujui atau menolak draf.",
				pendingCount, FormatIDR(pendingTotal), strings.Join(lines, "\n"), more)
		}

	case containsAny(q, "ringkas", "ringkasan", "kondisi bisnis", "overview", "summary", "gambaran umum"):
		res.Intent = "summary"
		a.answerSummary(ctx, &res, months, note)

	case containsAny(q, "margin", "laba kotor"):
		res.Intent = "margin"
		a.answerMargin(ctx, &res, months, note)

	case containsAny(q, "pajak", "ppn", "pph", "e-faktur", "faktur pajak"):
		res.Intent = "tax"
		a.answerTax(ctx, &res, months, note)

	case containsAny(q, "utang", "hutang", "piutang", "tagihan", "receivable", "payable"):
		res.Intent = "receivables_payables"
		a.answerReceivablesPayables(ctx, &res, note)

	case containsAny(q, "ke mana uang", "kemana uang", "uang pergi", "ke mana saja", "pengeluaran terbesar", "biaya terbesar", "pengeluaran", "habis", "spending"):
		res.Intent = "expenses"
		a.answerExpenses(ctx, &res, months, note)

	case containsAny(q, "penjualan", "omzet", "pendapatan", "revenue", "sales"):
		res.Intent = "revenue"
		a.answerRevenue(ctx, &res, months, note)

	case containsAny(q, "laba bersih", "laba", "untung", "profit", "keuntungan"):
		res.Intent = "profit"
		a.answerProfit(ctx, &res, months, note)

	case containsAny(q, "saldo", "bank", "cash") || containsWord(q, "kas"):
		res.Intent = "cash"
		a.answerCash(ctx, &res, note)

	default:
		res.Intent = "summary"
		a.answerSummary(ctx, &res, months, note)
	}

	if res.Answer == "" {
		res.Intent = "summary"
		a.answerSummary(ctx, &res, months, note)
	}
	if res.Sources == nil {
		res.Sources = []AnswerSource{}
	}
	res.Actions = actionsForIntent(res.Intent, pendingCount)
	if err := auditAnswer(); err != nil {
		return AskResult{}, err
	}
	return res, nil
}

func noDataAnswer() string {
	return "Belum ada data yang diposting ke buku besar. Masukkan dokumen ke AI Box dan jalankan agen terlebih dahulu."
}

func (a *App) answerMargin(ctx context.Context, res *AskResult, months []MonthPL, note string) {
	if len(months) < 2 {
		res.Answer = "Belum cukup data bulanan untuk membandingkan margin — dibutuhkan minimal dua bulan yang sudah diposting di buku besar."
		return
	}
	latest, prev := months[len(months)-1], months[len(months)-2]
	word := "stabil"
	switch {
	case latest.GrossMargin < prev.GrossMargin:
		word = "turun"
	case latest.GrossMargin > prev.GrossMargin:
		word = "naik"
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Margin kotor %s %s dari %s (%s) menjadi %s (%s).",
		latest.Label, word, FormatPct(prev.GrossMargin), prev.Label, FormatPct(latest.GrossMargin), latest.Label)

	catsLatest, err := a.categoryTotals(ctx, a.db, latest.Month)
	if err != nil {
		res.Answer = b.String()
		return
	}
	catsPrev, err := a.categoryTotals(ctx, a.db, prev.Month)
	if err != nil {
		res.Answer = b.String()
		return
	}
	prevByCode := map[string]int64{}
	for _, c := range catsPrev {
		prevByCode[c.Code] = c.Amount
	}
	latestByCode := map[string]int64{}
	for _, c := range catsLatest {
		latestByCode[c.Code] = c.Amount
	}
	var deltas []categoryTotal
	for _, c := range catsLatest {
		if d := c.Amount - prevByCode[c.Code]; d > 0 {
			deltas = append(deltas, categoryTotal{Code: c.Code, Name: c.Name, Amount: d})
		}
	}
	sort.Slice(deltas, func(i, j int) bool { return deltas[i].Amount > deltas[j].Amount })
	var reasons []string
	for _, d := range deltas {
		if len(reasons) == 2 {
			break
		}
		change := ""
		if p := prevByCode[d.Code]; p > 0 {
			change = fmt.Sprintf(" (+%s)", FormatPct(float64(d.Amount)/float64(p)))
		}
		reasons = append(reasons, fmt.Sprintf("%s naik %s%s menjadi %s", d.Name, FormatIDR(d.Amount), change, FormatIDR(latestByCode[d.Code])))
	}
	if len(reasons) > 0 {
		fmt.Fprintf(&b, " Penyebab utama: %s.", strings.Join(reasons, "; "))
	}
	if prev.Revenue > 0 && latest.Revenue != prev.Revenue {
		delta := latest.Revenue - prev.Revenue
		dir := "naik"
		if delta < 0 {
			dir = "turun"
		}
		fmt.Fprintf(&b, " Penjualan %s %s (%s) menjadi %s.", dir, FormatIDR(abs64(delta)),
			FormatPct(absFloat(float64(delta)/float64(prev.Revenue))), FormatIDR(latest.Revenue))
	}
	res.Answer = b.String() + note
	if len(deltas) > 0 {
		if srcs, err := a.accountMonthJournals(ctx, a.db, latest.Month, deltas[0].Code, 2); err == nil {
			res.Sources = srcs
		}
	}
	if len(res.Sources) == 0 {
		if srcs, err := a.revenueMonthJournals(ctx, a.db, latest.Month, 2); err == nil {
			res.Sources = srcs
		}
	}
}

func (a *App) answerExpenses(ctx context.Context, res *AskResult, months []MonthPL, note string) {
	if len(months) == 0 {
		res.Answer = noDataAnswer()
		return
	}
	latest := months[len(months)-1]
	cats, err := a.categoryTotals(ctx, a.db, latest.Month)
	if err != nil || len(cats) == 0 {
		res.Answer = fmt.Sprintf("Tidak ada pengeluaran yang diposting pada %s.", latest.Label) + note
		return
	}
	var total int64
	for _, c := range cats {
		total += c.Amount
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Total pengeluaran %s yang sudah diposting: %s. Terbesar:\n", latest.Label, FormatIDR(total))
	count := 0
	for _, c := range cats {
		if count == 5 {
			break
		}
		count++
		share := float64(c.Amount) / float64(total)
		fmt.Fprintf(&b, "%d. %s — %s (%s dari total)\n", count, c.Name, FormatIDR(c.Amount), FormatPct(share))
	}
	res.Answer = strings.TrimSpace(b.String()) + note
	for _, c := range cats {
		if len(res.Sources) >= 3 {
			break
		}
		srcs, err := a.accountMonthJournals(ctx, a.db, latest.Month, c.Code, 2)
		if err != nil {
			continue
		}
		for _, s := range srcs {
			if len(res.Sources) >= 3 {
				break
			}
			res.Sources = append(res.Sources, s)
		}
	}
}

func (a *App) answerRevenue(ctx context.Context, res *AskResult, months []MonthPL, note string) {
	if len(months) == 0 {
		res.Answer = noDataAnswer()
		return
	}
	latest := months[len(months)-1]
	var b strings.Builder
	fmt.Fprintf(&b, "Penjualan %s sebesar %s.", latest.Label, FormatIDR(latest.Revenue))
	if len(months) > 1 {
		prev := months[len(months)-2]
		delta := latest.Revenue - prev.Revenue
		dir := "naik"
		if delta < 0 {
			dir = "turun"
		}
		pct := ""
		if prev.Revenue > 0 {
			pct = fmt.Sprintf(" (%s)", FormatPct(absFloat(float64(delta)/float64(prev.Revenue))))
		}
		fmt.Fprintf(&b, " Penjualan %s %s%s dibanding %s (%s).", dir, FormatIDR(abs64(delta)), pct, prev.Label, FormatIDR(prev.Revenue))
	}
	if len(months) > 2 {
		var parts []string
		for _, m := range months {
			parts = append(parts, fmt.Sprintf("%s %s", m.Label, FormatIDR(m.Revenue)))
		}
		fmt.Fprintf(&b, " Rincian bulanan: %s.", strings.Join(parts, "; "))
	}
	res.Answer = b.String() + note
	if srcs, err := a.revenueMonthJournals(ctx, a.db, latest.Month, 3); err == nil {
		res.Sources = srcs
	}
}

func (a *App) answerProfit(ctx context.Context, res *AskResult, months []MonthPL, note string) {
	if len(months) == 0 {
		res.Answer = noDataAnswer()
		return
	}
	latest := months[len(months)-1]
	var b strings.Builder
	fmt.Fprintf(&b, "Laba bersih %s sebesar %s (margin bersih %s): penjualan %s dikurangi HPP %s dan biaya operasional %s. Margin kotor %s.",
		latest.Label, FormatIDR(latest.NetProfit), FormatPct(latest.NetMargin), FormatIDR(latest.Revenue),
		FormatIDR(latest.COGS), FormatIDR(latest.Opex), FormatPct(latest.GrossMargin))
	if len(months) > 1 {
		prev := months[len(months)-2]
		fmt.Fprintf(&b, " Bulan sebelumnya (%s): laba bersih %s.", prev.Label, FormatIDR(prev.NetProfit))
	}
	res.Answer = b.String() + note
	if srcs, err := a.revenueMonthJournals(ctx, a.db, latest.Month, 2); err == nil {
		res.Sources = srcs
	}
	if srcs, err := a.accountMonthJournals(ctx, a.db, latest.Month, ledger.AccountCOGS, 1); err == nil && len(srcs) > 0 {
		res.Sources = append(res.Sources, srcs[0])
	}
}

func (a *App) answerReceivablesPayables(ctx context.Context, res *AskResult, note string) {
	balances, err := a.ledgerBalances(ctx, a.db)
	if err != nil {
		res.Answer = "Gagal membaca saldo buku besar."
		return
	}
	ap := -balances[ledger.AccountPayable]
	ar := balances[ledger.AccountReceivable]
	var b strings.Builder
	if ap == 0 && ar == 0 {
		b.WriteString("Belum ada saldo Utang Usaha maupun Piutang Usaha di buku besar — semua transaksi yang diposting tercatat lunas.")
	} else {
		fmt.Fprintf(&b, "Saldo Utang Usaha (2-1000): %s. Saldo Piutang Usaha (1-1200): %s.", FormatIDR(ap), FormatIDR(ar))
	}
	res.Answer = b.String() + note
	if srcs, err := a.journalsOnAccounts(ctx, a.db, []string{ledger.AccountPayable, ledger.AccountReceivable}, 3); err == nil {
		res.Sources = srcs
	}
}

func (a *App) answerCash(ctx context.Context, res *AskResult, note string) {
	balances, err := a.ledgerBalances(ctx, a.db)
	if err != nil {
		res.Answer = "Gagal membaca saldo buku besar."
		return
	}
	accs, err := a.Accounts(ctx)
	if err != nil {
		res.Answer = "Gagal membaca daftar akun kas & bank."
		return
	}
	var cashTotal, bankTotal int64
	var parts []string
	for _, acc := range accs {
		if ledger.IsCashCode(acc.Code) {
			bal := balances[acc.Code]
			cashTotal += bal
			parts = append(parts, fmt.Sprintf("Saldo %s (%s): %s.", strings.ToLower(acc.Name), acc.Code, FormatIDR(bal)))
		} else if ledger.IsBankCode(acc.Code) {
			bal := balances[acc.Code]
			bankTotal += bal
			parts = append(parts, fmt.Sprintf("Saldo %s (%s): %s.", acc.Name, acc.Code, FormatIDR(bal)))
		}
	}
	res.Answer = strings.Join(parts, " ") + fmt.Sprintf(" Total kas & bank: %s.", FormatIDR(cashTotal+bankTotal)) + note
}

func (a *App) answerTax(ctx context.Context, res *AskResult, months []MonthPL, note string) {
	rep, err := a.taxReport(ctx, a.db)
	if err != nil {
		res.Answer = "Gagal membaca rekap PPN."
		return
	}
	if rep.OutputVAT == 0 && rep.InputVAT == 0 {
		res.Answer = "Belum ada PPN Keluaran maupun PPN Masukan yang diposting di buku besar. " +
			"Prototipe Kenshi belum menghitung tarif PPN/PPh atau membuat e-Faktur; dokumen boleh mencantumkan nominal PPN (baris 'ppn:') agar dicatat sebagai PPN Keluaran (2-2000) atau PPN Masukan (1-1400)." + note
		return
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Rekap PPN di buku besar: PPN Keluaran %s, PPN Masukan %s, ", FormatIDR(rep.OutputVAT), FormatIDR(rep.InputVAT))
	switch {
	case rep.Payable > 0:
		fmt.Fprintf(&b, "kurang bayar %s.", FormatIDR(rep.Payable))
	case rep.Payable < 0:
		fmt.Fprintf(&b, "lebih bayar %s.", FormatIDR(-rep.Payable))
	default:
		b.WriteString("posisi impas.")
	}
	b.WriteString(" Prototipe ini mencatat PPN yang tertulis di dokumen; perhitungan tarif PPN/PPh dan e-Faktur belum otomatis." + note)
	res.Answer = b.String()
	for _, s := range append(append([]AnswerSource{}, rep.OutputSources...), rep.InputSources...) {
		if len(res.Sources) >= 4 {
			break
		}
		res.Sources = append(res.Sources, s)
	}
}

func (a *App) answerSummary(ctx context.Context, res *AskResult, months []MonthPL, note string) {
	if len(months) == 0 {
		res.Answer = noDataAnswer()
		return
	}
	latest := months[len(months)-1]
	balances, _ := a.ledgerBalances(ctx, a.db)
	var totalLiquid int64
	for code, bal := range balances {
		if ledger.IsCashOrBankCode(code) {
			totalLiquid += bal
		}
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Ringkasan %s: penjualan %s; laba kotor %s (margin kotor %s); laba bersih %s. Saldo kas & bank %s.",
		latest.Label, FormatIDR(latest.Revenue), FormatIDR(latest.GrossProfit), FormatPct(latest.GrossMargin),
		FormatIDR(latest.NetProfit), FormatIDR(totalLiquid))
	if len(months) > 1 {
		prev := months[len(months)-2]
		delta := latest.Revenue - prev.Revenue
		dir := "naik"
		if delta < 0 {
			dir = "turun"
		}
		fmt.Fprintf(&b, " Penjualan %s %s dibanding %s.", dir, FormatIDR(abs64(delta)), prev.Label)
	}
	if len(res.Sources) == 0 {
		if srcs, err := a.revenueMonthJournals(ctx, a.db, latest.Month, 2); err == nil {
			res.Sources = srcs
		}
	}
	res.Answer = b.String() + note + fmt.Sprintf(` Anda bisa bertanya misalnya: "Kenapa margin turun?", "Ke mana uang pergi bulan ini?", atau "Berapa laba bersih %s?"`, latest.Label)
}
