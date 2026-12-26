package app

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"kenshi/internal/agent"
	"kenshi/internal/ledger"
)

func jakartaTodayISO(now time.Time) string {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return now.In(loc).Format("2006-01-02")
}

// sanitizeCSVCell guards against spreadsheet formula injection (CWE-1236).
func sanitizeCSVCell(s string) string {
	if s == "" {
		return ""
	}
	switch s[0] {
	case '=', '+', '-', '@', '\t', '\r', '\n':
		return "'" + s
	}
	trimmed := strings.TrimLeft(s, " \t\r\n")
	if trimmed != "" {
		switch trimmed[0] {
		case '=', '+', '-', '@':
			return "'" + s
		}
	}
	return s
}

// UpdateDraftJournal updates date, description, and balanced lines on a draft journal.
// Posted, reversed, and rejected journals cannot be edited in place.
func (a *App) UpdateDraftJournal(ctx context.Context, id string, req UpdateDraftRequest) (Journal, error) {
	date := strings.TrimSpace(req.Date)
	if !onboardingDateRE.MatchString(date) {
		return Journal{}, fmt.Errorf("%w: format tanggal harus YYYY-MM-DD", ErrInvalid)
	}
	if _, err := time.Parse("2006-01-02", date); err != nil {
		return Journal{}, fmt.Errorf("%w: tanggal tidak valid", ErrInvalid)
	}
	desc := strings.TrimSpace(req.Description)
	if desc == "" || utf8.RuneCountInString(desc) > 200 {
		return Journal{}, fmt.Errorf("%w: deskripsi wajib diisi (maks 200 karakter)", ErrInvalid)
	}
	if len(req.Lines) < 2 {
		return Journal{}, fmt.Errorf("%w: minimal 2 baris jurnal diperlukan", ErrInvalid)
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return Journal{}, err
	}
	defer rollback(tx)

	j, err := loadJournal(ctx, tx, id)
	if err != nil {
		return Journal{}, err
	}
	if j.Status != "draft" {
		return Journal{}, fmt.Errorf("%w: hanya draf yang dapat diubah (status saat ini: %s)", ErrConflict, j.Status)
	}
	if err := ensureDateOpenTx(ctx, tx, j.Date); err != nil {
		return Journal{}, err
	}
	if err := ensureDateOpenTx(ctx, tx, date); err != nil {
		return Journal{}, err
	}
	if err := validateLinesDB(ctx, tx, req.Lines); err != nil {
		return Journal{}, err
	}

	reqDocsJSON := ""
	taxMemosJSON := ""
	if j.EntryMode == "manual" && j.Intent != "" {
		comp, err := scanCompany(tx.QueryRowContext(ctx, `SELECT `+companyCols+` FROM company WHERE id = 1`))
		if err != nil {
			return Journal{}, err
		}
		targetCode := ""
		for _, l := range req.Lines {
			if !ledger.IsCashOrBankCode(l.AccountCode) {
				targetCode = l.AccountCode
				break
			}
		}
		if targetCode == "" && len(req.Lines) > 0 {
			targetCode = req.Lines[0].AccountCode
		}
		reqs := agent.RequiredDocsFor(j.Intent, targetCode, ledger.JournalAmount(req.Lines), comp.PKP)
		b1, _ := json.Marshal(reqs.RequiredDocs)
		b2, _ := json.Marshal(reqs.TaxMemos)
		reqDocsJSON = string(b1)
		taxMemosJSON = string(b2)
	}

	if reqDocsJSON != "" {
		if _, err := tx.ExecContext(ctx,
			`UPDATE journals SET date = $1, description = $2, required_docs = $3, tax_memos = $4 WHERE id = $5 AND status = 'draft'`,
			date, desc, reqDocsJSON, taxMemosJSON, id); err != nil {
			return Journal{}, err
		}
	} else {
		if _, err := tx.ExecContext(ctx,
			`UPDATE journals SET date = $1, description = $2 WHERE id = $3 AND status = 'draft'`,
			date, desc, id); err != nil {
			return Journal{}, err
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM journal_lines WHERE journal_id = $1`, id); err != nil {
		return Journal{}, err
	}
	for i, l := range req.Lines {
		if err := insertJournalLine(ctx, tx, id, i+1, l); err != nil {
			return Journal{}, err
		}
	}

	now := a.nowISO()
	if err := audit(ctx, tx, now, "user", "journal.draft_updated", "journal", id,
		fmt.Sprintf("Draf %s diperbarui: %s", id, desc),
		map[string]any{"date": date, "amount": ledger.JournalAmount(req.Lines)}); err != nil {
		return Journal{}, err
	}
	if err := tx.Commit(); err != nil {
		return Journal{}, err
	}
	return a.GetJournal(ctx, id)
}

// DuplicateJournal creates a new draft copy of an existing journal dated today (Jakarta).
// It never auto-posts so the user always reviews before committing to the ledger.
func (a *App) DuplicateJournal(ctx context.Context, id string) (Journal, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return Journal{}, err
	}
	defer rollback(tx)

	orig, err := loadJournal(ctx, tx, id)
	if err != nil {
		return Journal{}, err
	}
	if len(orig.Lines) < 2 {
		return Journal{}, fmt.Errorf("%w: jurnal asal tidak memiliki baris yang valid", ErrInvalid)
	}
	if err := validateLinesDB(ctx, tx, orig.Lines); err != nil {
		return Journal{}, err
	}
	date := jakartaTodayISO(a.now())
	if err := ensureDateOpenTx(ctx, tx, date); err != nil {
		return Journal{}, err
	}

	entryMode := orig.EntryMode
	if entryMode == "" {
		entryMode = "manual"
	}
	reqDocsJSON := "[]"
	taxMemosJSON := "[]"
	if len(orig.RequiredDocs) > 0 {
		if b, err := json.Marshal(orig.RequiredDocs); err == nil {
			reqDocsJSON = string(b)
		}
	}
	if len(orig.TaxMemos) > 0 {
		if b, err := json.Marshal(orig.TaxMemos); err == nil {
			taxMemosJSON = string(b)
		}
	}

	seq, err := nextSeq(ctx, tx)
	if err != nil {
		return Journal{}, err
	}
	newID := journalID(seq)
	now := a.nowISO()
	reasoning := fmt.Sprintf("Salinan dari %s — tinjau tanggal, nominal, dan lampirkan bukti terbaru bila perlu.", orig.ID)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO journals (id, seq, date, description, status, confidence, reasoning, auto_posted, source_item_id, created_at, entry_mode, intent, required_docs, tax_memos, attached_doc_types)
		 VALUES ($1, $2, $3, $4, 'draft', 1.0, $5, 0, NULL, $6, $7, $8, $9, $10, '[]')`,
		newID, seq, date, orig.Description, reasoning, now, entryMode, orig.Intent, reqDocsJSON, taxMemosJSON); err != nil {
		return Journal{}, fmt.Errorf("salin jurnal: %w", err)
	}
	for i, l := range orig.Lines {
		if err := insertJournalLine(ctx, tx, newID, i+1, l); err != nil {
			return Journal{}, err
		}
	}
	if err := audit(ctx, tx, now, "user", "journal.duplicated", "journal", newID,
		fmt.Sprintf("Draf %s disalin dari %s", newID, orig.ID),
		map[string]any{"source_id": orig.ID, "date": date, "amount": ledger.JournalAmount(orig.Lines)}); err != nil {
		return Journal{}, err
	}
	if err := tx.Commit(); err != nil {
		return Journal{}, err
	}
	return a.GetJournal(ctx, newID)
}

// BatchApproveDrafts posts all open drafts with confidence >= minConfidence in one
// atomic transaction, skipping manual drafts that are still missing required proof
// or drafts dated in closed periods.
func (a *App) BatchApproveDrafts(ctx context.Context, minConfidence float64) (BatchApproveResult, error) {
	if minConfidence < 0.5 || minConfidence > 1.0 {
		return BatchApproveResult{}, fmt.Errorf("%w: ambang keyakinan harus antara 0.5 dan 1.0", ErrInvalid)
	}
	result := BatchApproveResult{
		ApprovedIDs: []string{},
		SkippedIDs:  []string{},
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return BatchApproveResult{}, err
	}
	defer rollback(tx)
	if err := ensureActivePeriodOpenTx(ctx, tx); err != nil {
		return BatchApproveResult{}, err
	}

	rows, err := tx.QueryContext(ctx, `SELECT id FROM journals WHERE status = 'draft' AND confidence >= $1 ORDER BY seq`, minConfidence)
	if err != nil {
		return BatchApproveResult{}, err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return BatchApproveResult{}, err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return BatchApproveResult{}, err
	}
	rows.Close()

	now := a.nowISO()
	for _, id := range ids {
		j, err := loadJournal(ctx, tx, id)
		if err != nil {
			return BatchApproveResult{}, err
		}
		a.decorateJournal(&j)
		if j.EntryMode == "manual" && len(j.MissingDocs) > 0 {
			result.SkippedIDs = append(result.SkippedIDs, id)
			continue
		}
		if err := ensureDateOpenTx(ctx, tx, j.Date); err != nil {
			result.SkippedIDs = append(result.SkippedIDs, id)
			continue
		}
		if err := validateLinesDB(ctx, tx, j.Lines); err != nil {
			result.SkippedIDs = append(result.SkippedIDs, id)
			continue
		}
		res, err := tx.ExecContext(ctx, `UPDATE journals SET status = 'posted', posted_at = $1 WHERE id = $2 AND status = 'draft'`, now, id)
		if err != nil {
			return BatchApproveResult{}, err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			result.SkippedIDs = append(result.SkippedIDs, id)
			continue
		}
		if err := insertLedgerLines(ctx, tx, id, j.Lines, now); err != nil {
			return BatchApproveResult{}, err
		}
		result.ApprovedIDs = append(result.ApprovedIDs, id)
	}

	result.ApprovedCount = len(result.ApprovedIDs)
	result.SkippedCount = len(result.SkippedIDs)
	if result.ApprovedCount > 0 {
		if err := audit(ctx, tx, now, "user", "journal.batch_approved", "journal", "batch",
			fmt.Sprintf("%d draf disetujui massal (keyakinan >= %d%%)", result.ApprovedCount, int(minConfidence*100)),
			map[string]any{"min_confidence": minConfidence, "approved_ids": result.ApprovedIDs, "skipped_ids": result.SkippedIDs}); err != nil {
			return BatchApproveResult{}, err
		}
	}
	if err := tx.Commit(); err != nil {
		return BatchApproveResult{}, err
	}
	return result, nil
}

// Reconciliation lists bank statement source items and their journal match status.
func (a *App) Reconciliation(ctx context.Context) (ReconciliationView, error) {
	rows, err := a.db.QueryContext(ctx, `
		SELECT si.id, si.document_id, si.date, si.description, si.amount, si.direction,
		       COALESCE(si.reference, ''), COALESCE(si.match_status, ''), COALESCE(si.journal_id, ''),
		       COALESCE(j.status, '')
		FROM source_items si
		JOIN documents d ON d.id = si.document_id
		LEFT JOIN journals j ON j.id = si.journal_id
		WHERE d.kind = 'bank'
		ORDER BY si.date DESC, si.id DESC`)
	if err != nil {
		return ReconciliationView{}, err
	}
	defer rows.Close()

	view := ReconciliationView{Items: []ReconciliationItem{}}
	for rows.Next() {
		var it ReconciliationItem
		if err := rows.Scan(&it.SourceItemID, &it.DocumentID, &it.Date, &it.Description,
			&it.Amount, &it.Direction, &it.Reference, &it.MatchStatus, &it.JournalID, &it.JournalState); err != nil {
			return ReconciliationView{}, err
		}
		if it.JournalID == "" || it.JournalState == "rejected" {
			it.MatchStatus = "unmatched"
			view.UnmatchedCount++
			view.UnmatchedTotal += it.Amount
		} else {
			if it.MatchStatus == "" {
				it.MatchStatus = "matched"
			}
			view.MatchedCount++
		}
		view.TotalCount++
		view.Items = append(view.Items, it)
	}
	return view, rows.Err()
}

// ExportCSV builds a formula-injection-safe RFC 4180 CSV for ledger, trial-balance, or income-statement.
func (a *App) ExportCSV(ctx context.Context, kind string) ([]byte, string, error) {
	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	var filename string

	switch strings.ToLower(strings.TrimSpace(kind)) {
	case "", "ledger":
		rows, err := a.Ledger(ctx, 2000)
		if err != nil {
			return nil, "", err
		}
		filename = "buku-besar.csv"
		_ = w.Write([]string{"Tanggal", "ID Jurnal", "Kode Akun", "Nama Akun", "Deskripsi", "Debit", "Kredit", "Diposting"})
		for _, r := range rows {
			_ = w.Write([]string{
				sanitizeCSVCell(r.Date),
				sanitizeCSVCell(r.JournalID),
				sanitizeCSVCell(r.AccountCode),
				sanitizeCSVCell(r.AccountName),
				sanitizeCSVCell(r.Description),
				strconv.FormatInt(r.Debit, 10),
				strconv.FormatInt(r.Credit, 10),
				sanitizeCSVCell(r.PostedAt),
			})
		}
	case "trial-balance":
		tb, err := a.TrialBalance(ctx)
		if err != nil {
			return nil, "", err
		}
		filename = "neraca-saldo.csv"
		_ = w.Write([]string{"Kode Akun", "Nama Akun", "Tipe", "Debit", "Kredit", "Saldo"})
		for _, r := range tb.Rows {
			_ = w.Write([]string{
				sanitizeCSVCell(r.Code),
				sanitizeCSVCell(r.Name),
				sanitizeCSVCell(r.Type),
				strconv.FormatInt(r.Debit, 10),
				strconv.FormatInt(r.Credit, 10),
				strconv.FormatInt(r.Balance, 10),
			})
		}
	case "income-statement":
		months, err := a.MonthlyPL(ctx)
		if err != nil {
			return nil, "", err
		}
		filename = "laba-rugi.csv"
		_ = w.Write([]string{"Bulan", "Label", "Pendapatan", "HPP", "Beban Operasional", "Laba Kotor", "Laba Bersih", "Margin Kotor", "Margin Bersih"})
		for _, m := range months {
			_ = w.Write([]string{
				sanitizeCSVCell(m.Month),
				sanitizeCSVCell(m.Label),
				strconv.FormatInt(m.Revenue, 10),
				strconv.FormatInt(m.COGS, 10),
				strconv.FormatInt(m.Opex, 10),
				strconv.FormatInt(m.GrossProfit, 10),
				strconv.FormatInt(m.NetProfit, 10),
				fmt.Sprintf("%.4f", m.GrossMargin),
				fmt.Sprintf("%.4f", m.NetMargin),
			})
		}
	default:
		return nil, "", fmt.Errorf("%w: format CSV harus ledger, trial-balance, atau income-statement", ErrInvalid)
	}

	w.Flush()
	if err := w.Error(); err != nil {
		return nil, "", err
	}
	return buf.Bytes(), filename, nil
}
