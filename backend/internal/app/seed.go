package app

import (
	"context"
	"fmt"
	"strconv"
	"strings"

	"kenshi/internal/ledger"
)

const (
	SeedCompanyName = "CV Kopi Lereng Merbabu"
	seedOpeningBank = int64(45_000_000)
)

type seedTxn struct {
	Date   string
	Desc   string
	Amount int64 // signed: + money in, - money out
}

// formatThousands renders 9360000 as "9360000"… no, as "9.360.000".
func formatThousands(n int64) string {
	neg := n < 0
	if neg {
		n = -n
	}
	s := strconv.FormatInt(n, 10)
	var b strings.Builder
	first := len(s) % 3
	if first == 0 {
		first = 3
	}
	b.WriteString(s[:first])
	for i := first; i < len(s); i += 3 {
		b.WriteByte('.')
		b.WriteString(s[i : i+3])
	}
	if neg {
		return "-" + b.String()
	}
	return b.String()
}

func buildSeedBankCSV(startDate string, startBalance int64, rows []seedTxn) string {
	var b strings.Builder
	b.WriteString("Tanggal;Keterangan;Mutasi;Saldo\n")
	balance := startBalance
	fmt.Fprintf(&b, "%s;SALDO AWAL;0;%s\n", startDate, formatThousands(balance))
	for _, r := range rows {
		balance += r.Amount
		fmt.Fprintf(&b, "%s;%s;%s;%s\n", r.Date, r.Desc, formatThousands(r.Amount), formatThousands(balance))
	}
	return b.String()
}

func seedOctBankCSV() string {
	rows := []seedTxn{
		{"2026-10-02", "SETTLEMENT GOFOOD 0110", 38_400_000},
		{"2026-10-03", "PEMBAYARAN QRIS 0209", 22_500_000},
		{"2026-10-05", "TRANSFER MASUK DARI PT KOPI KANTOR", 29_100_000},
		{"2026-10-08", "TRANSFER KE UD BIJI KOPI GAYO 1127", -9_360_000},
		{"2026-10-10", "SEWA RUKO JL BRAGA OKT", -7_500_000},
		{"2026-10-12", "PEMBELIAN SUSU CV SUSU SEGAR LEMBANG", -4_200_000},
		{"2026-10-15", "PEMBELIAN KEMASAN CV KEMAS NUSANTARA", -1_500_000},
		{"2026-10-20", "GAJI KARYAWAN OKT", -18_000_000},
		{"2026-10-22", "TOKEN LISTRIK PLN", -1_600_000},
		{"2026-10-23", "INTERNET INDIHOME", -800_000},
		{"2026-10-25", "IKLAN META ADS OKT", -1_200_000},
		{"2026-10-28", "BIAYA ADMIN BANK", -15_000},
		{"2026-10-29", "PENGIRIMAN KURIR OKT", -900_000},
	}
	return buildSeedBankCSV("2026-10-01", seedOpeningBank, rows)
}

func seedNovBankCSV() string {
	rows := []seedTxn{
		{"2026-11-02", "SETTLEMENT GOFOOD 0111", 36_800_000},
		{"2026-11-03", "PEMBAYARAN QRIS 0211", 21_300_000},
		{"2026-11-05", "TRANSFER MASUK DARI PT KOPI KANTOR", 29_900_000},
		{"2026-11-09", "TRANSFER KE UD BIJI KOPI GAYO 1142", -11_700_000},
		{"2026-11-10", "SEWA RUKO JL BRAGA NOV", -7_500_000},
		{"2026-11-11", "TRANSFER KE CV SUSU SEGAR LEMBANG 2211", -5_200_000},
		{"2026-11-14", "PEMBELIAN KEMASAN CV KEMAS NUSANTARA", -1_600_000},
		{"2026-11-15", "TOKEN LISTRIK PLN", -1_750_000},
		{"2026-11-15", "INTERNET INDIHOME", -800_000},
		{"2026-11-20", "GAJI KARYAWAN NOV", -18_000_000},
		{"2026-11-22", "IKLAN META ADS NOV", -1_400_000},
		{"2026-11-25", "TRANSFER KE ANDI 0921", -350_000},
		{"2026-11-28", "PENGIRIMAN KURIR NOV", -980_000},
		{"2026-11-29", "BIAYA ADMIN BANK", -15_000},
		{"2026-11-30", "TOKEN LISTRIK PLN 3011", -1_750_000},
	}
	// Balance carried from October: 45,000,000 + net October flows = 89,925,000.
	return buildSeedBankCSV("2026-11-01", 89_925_000, rows)
}

type seedDoc struct {
	Filename string
	Content  string
}

func seedDocs() []seedDoc {
	return []seedDoc{
		{Filename: "mutasi-bca-okt-2026.pdf", Content: seedOctBankCSV()},
		{Filename: "mutasi-bca-nov-2026.pdf", Content: seedNovBankCSV()},
		{Filename: "invoice-biji-kopi-1127.pdf", Content: `vendor: UD Biji Kopi Gayo
invoice_no: INV-BBG-1127
date: 2026-10-07
total: Rp 9.360.000
description: Pembelian biji kopi Arabika Gayo 60 kg
`},
		{Filename: "nota-susu-2210.jpg", Content: `vendor: CV Susu Segar Lembang
invoice_no: INV-SSL-2210
date: 2026-10-11
total: Rp 4.200.000
description: Pembelian susu segar 140 liter
`},
		{Filename: "faktur-kopi-kantor-1001.pdf", Content: `customer: PT Kopi Kantor
invoice_no: INV-KK-1001
tanggal: 2026-10-04
total: Rp 29.100.000
deskripsi: Paket kopi kantor Oktober
`},
		{Filename: "invoice-biji-kopi-1142.pdf", Content: `vendor: UD Biji Kopi Gayo
invoice_no: INV-BBG-1142
date: 2026-11-08
total: Rp 11.700.000
description: Pembelian biji kopi Arabika Gayo 60 kg (harga naik 12%)
`},
		{Filename: "nota-susu-2211.jpg", Content: `vendor: CV Susu Segar Lembang
invoice_no: INV-SSL-2211
date: 2026-11-10
total: Rp 5.200.000
description: Pembelian susu segar 160 liter
`},
		{Filename: "faktur-kopi-kantor-1012.pdf", Content: `customer: PT Kopi Kantor
invoice_no: INV-KK-1012
tanggal: 2026-11-04
total: Rp 29.900.000
deskripsi: Paket kopi kantor November
`},
		{Filename: "tagihan-kemas-nusantara.docx", Content: `vendor: CV Kemas Nusantara
invoice_no: INV-KN-3390
date: 2026-11-28
total: Rp 1.850.000
description: Kemasan cup 12 oz dan label
`},
	}
}

// keepDraftForReview selects the three drafts the demo leaves for the human:
// the ambiguous transfer to Andi, November's rent (above the limit), and the
// unpaid vendor bill (accrual, no bank match).
func keepDraftForReview(j Journal) bool {
	desc := strings.ToLower(j.Description)
	if strings.Contains(desc, "andi") {
		return true
	}
	if strings.Contains(desc, "sewa ruko") && strings.Contains(desc, "nov") {
		return true
	}
	for _, s := range j.Sources {
		if strings.Contains(strings.ToLower(s.Filename), "kemas-nusantara") {
			return true
		}
	}
	return false
}

func (a *App) insertOpeningBalance(ctx context.Context, date string, amount int64) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	lines := []ledger.Line{
		{AccountCode: ledger.AccountBank, Debit: amount, Memo: "Saldo awal — setoran modal"},
		{AccountCode: ledger.AccountEquity, Credit: amount, Memo: "Saldo awal — setoran modal"},
	}
	if err := ledger.ValidateLines(lines); err != nil {
		return err
	}
	now := a.nowISO()
	desc := "Saldo awal — modal pemilik dan saldo bank"
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer rollback(tx)
	seq, err := nextSeq(ctx, tx)
	if err != nil {
		return err
	}
	id := journalID(seq)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO journals (id, seq, date, description, status, confidence, reasoning, auto_posted, source_item_id, created_at, posted_at) VALUES ($1, $2, $3, $4, 'posted', 1.0, $5, 0, NULL, $6, $7)`,
		id, seq, date, desc, "Jurnal pembuka dari data demo.", now, now); err != nil {
		return err
	}
	for i, l := range lines {
		if err := insertJournalLine(ctx, tx, id, i+1, l); err != nil {
			return err
		}
	}
	if err := insertLedgerLines(ctx, tx, id, lines, now); err != nil {
		return err
	}
	if err := audit(ctx, tx, now, "user", "journal.opening", "journal", id,
		fmt.Sprintf("Jurnal pembuka %s diposting: %s (%s)", id, desc, FormatIDR(amount)),
		map[string]any{"amount": amount}); err != nil {
		return err
	}
	return tx.Commit()
}

// SeedDemo loads the fictional "CV Kopi Lereng Merbabu" dataset: two months of
// bank statements, matching invoices, one unpaid vendor bill, and then walks
// the production line (ingest → agent run → approvals → one reversal) so the
// app opens with a realistic history. It refuses to run on a non-empty DB.
func (a *App) SeedDemo(ctx context.Context) (SeedSummary, error) {
	// Atomically guard against racing with SetupOnboarding or double-seeding.
	a.mu.Lock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		a.mu.Unlock()
		return SeedSummary{}, err
	}
	var done int
	if err := tx.QueryRowContext(ctx, `SELECT onboarding_completed FROM company WHERE id = 1 FOR UPDATE`).Scan(&done); err != nil {
		rollback(tx)
		a.mu.Unlock()
		return SeedSummary{}, err
	}
	var docCount, journalCount, cashCount int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM documents`).Scan(&docCount); err != nil {
		rollback(tx)
		a.mu.Unlock()
		return SeedSummary{}, err
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM journals`).Scan(&journalCount); err != nil {
		rollback(tx)
		a.mu.Unlock()
		return SeedSummary{}, err
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM cash_accounts`).Scan(&cashCount); err != nil {
		rollback(tx)
		a.mu.Unlock()
		return SeedSummary{}, err
	}
	if done != 0 || docCount > 0 || journalCount > 0 || cashCount > 0 {
		rollback(tx)
		a.mu.Unlock()
		return SeedSummary{}, ErrAlreadySeeded
	}
	if _, err := tx.ExecContext(ctx, `UPDATE company SET name = $1, onboarding_completed = 1, pkp = 0 WHERE id = 1`, SeedCompanyName); err != nil {
		rollback(tx)
		a.mu.Unlock()
		return SeedSummary{}, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE accounts SET name = 'Bank BCA' WHERE code = $1`, ledger.AccountBank); err != nil {
		rollback(tx)
		a.mu.Unlock()
		return SeedSummary{}, err
	}
	if err := tx.Commit(); err != nil {
		a.mu.Unlock()
		return SeedSummary{}, err
	}
	a.mu.Unlock()

	if err := a.resetComplianceState(ctx, a.db, a.nowISO()); err != nil {
		return SeedSummary{}, fmt.Errorf("seed compliance: %w", err)
	}
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.90); err != nil {
		return SeedSummary{}, err
	}
	if err := a.insertOpeningBalance(ctx, "2026-10-01", seedOpeningBank); err != nil {
		return SeedSummary{}, fmt.Errorf("seed jurnal pembuka: %w", err)
	}
	for _, d := range seedDocs() {
		res, err := a.IngestDocument(ctx, d.Filename, d.Content)
		if err != nil {
			return SeedSummary{}, fmt.Errorf("seed dokumen %s: %w", d.Filename, err)
		}
		if m, ok := seedMetaFor(d.Filename); ok {
			_, _ = a.db.ExecContext(ctx,
				`UPDATE documents SET artifact_url = $1, artifact_mime = $2, artifact_sha256 = $3 WHERE id = $4`,
				m.URL, m.Mime, m.SHA256, res.Document.ID)
		}
	}
	if _, err := a.RunAgent(ctx); err != nil {
		return SeedSummary{}, fmt.Errorf("seed jalankan agen: %w", err)
	}
	drafts, err := a.ListJournals(ctx, "draft")
	if err != nil {
		return SeedSummary{}, err
	}
	for _, j := range drafts {
		if keepDraftForReview(j) {
			continue
		}
		if _, err := a.ApproveJournal(ctx, j.ID); err != nil {
			return SeedSummary{}, fmt.Errorf("seed setujui %s: %w", j.ID, err)
		}
	}
	// Demo the 24-hour undo: reverse the accidental duplicate PLN payment on 30 Nov.
	all, err := a.ListJournals(ctx, "")
	if err != nil {
		return SeedSummary{}, err
	}
	for _, j := range all {
		if j.Date == "2026-11-30" && j.Status == "posted" && strings.Contains(strings.ToLower(j.Description), "listrik") {
			if _, err := a.ReverseJournal(ctx, j.ID); err != nil {
				return SeedSummary{}, fmt.Errorf("seed batalkan %s: %w", j.ID, err)
			}
			break
		}
	}
	ov, err := a.Overview(ctx)
	if err != nil {
		return SeedSummary{}, err
	}
	return SeedSummary{
		Documents: ov.Documents, Journals: ov.Journals, Pending: ov.PendingCount, Posted: ov.Posted, Reversed: ov.Reversed,
	}, nil
}
