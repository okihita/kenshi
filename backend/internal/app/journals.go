package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"kenshi/internal/agent"
	"kenshi/internal/ledger"
)

const journalCols = `id, seq, date, description, status, confidence, reasoning, auto_posted, source_item_id, created_at, posted_at, rejected_at, reject_reason, reverse_of, reversed_by, entry_mode, intent, required_docs, tax_memos, attached_doc_types`

func nullStr(ns sql.NullString) *string {
	if !ns.Valid {
		return nil
	}
	v := ns.String
	return &v
}

func scanJournalRow(sc interface{ Scan(...any) error }) (Journal, error) {
	var (
		j                                           Journal
		autoPosted                                  int
		sourceItemID                                sql.NullInt64
		postedAt, rejectedAt, reverseOf, reversedBy sql.NullString
		reqDocsJSON, taxMemosJSON, attachedJSON     string
	)
	if err := sc.Scan(&j.ID, &j.Seq, &j.Date, &j.Description, &j.Status, &j.Confidence, &j.Reasoning,
		&autoPosted, &sourceItemID, &j.CreatedAt, &postedAt, &rejectedAt, &j.RejectReason, &reverseOf, &reversedBy,
		&j.EntryMode, &j.Intent, &reqDocsJSON, &taxMemosJSON, &attachedJSON); err != nil {
		return Journal{}, err
	}
	j.AutoPosted = autoPosted != 0
	if sourceItemID.Valid {
		v := sourceItemID.Int64
		j.SourceItemID = &v
	}
	j.PostedAt = nullStr(postedAt)
	j.RejectedAt = nullStr(rejectedAt)
	j.ReverseOf = nullStr(reverseOf)
	j.ReversedBy = nullStr(reversedBy)
	if reqDocsJSON != "" && reqDocsJSON != "[]" {
		_ = json.Unmarshal([]byte(reqDocsJSON), &j.RequiredDocs)
	}
	if taxMemosJSON != "" && taxMemosJSON != "[]" {
		_ = json.Unmarshal([]byte(taxMemosJSON), &j.TaxMemos)
	}
	if attachedJSON != "" && attachedJSON != "[]" {
		_ = json.Unmarshal([]byte(attachedJSON), &j.AttachedDocTypes)
	}
	return j, nil
}

func loadJournalLines(ctx context.Context, q execer, journalID string) ([]ledger.Line, error) {
	rows, err := q.QueryContext(ctx, `SELECT account_code, debit, credit, memo FROM journal_lines WHERE journal_id = $1 ORDER BY line_no`, journalID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	lines := []ledger.Line{}
	for rows.Next() {
		var l ledger.Line
		if err := rows.Scan(&l.AccountCode, &l.Debit, &l.Credit, &l.Memo); err != nil {
			return nil, err
		}
		lines = append(lines, l)
	}
	return lines, rows.Err()
}

func loadJournalSources(ctx context.Context, q execer, journalID string) ([]JournalSource, error) {
	rows, err := q.QueryContext(ctx, `SELECT js.document_id, COALESCE(d.filename, ''), js.quote, COALESCE(d.artifact_url, ''), COALESCE(d.artifact_mime, ''), COALESCE(d.artifact_sha256, '') FROM journal_sources js LEFT JOIN documents d ON d.id = js.document_id WHERE js.journal_id = $1 ORDER BY js.id`, journalID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []JournalSource{}
	for rows.Next() {
		var s JournalSource
		if err := rows.Scan(&s.DocumentID, &s.Filename, &s.Quote, &s.ArtifactURL, &s.ArtifactMime, &s.ArtifactSHA256); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func loadJournal(ctx context.Context, q execer, id string) (Journal, error) {
	row := q.QueryRowContext(ctx, `SELECT `+journalCols+` FROM journals WHERE id = $1`, id)
	j, err := scanJournalRow(row)
	if errors.Is(err, sql.ErrNoRows) {
		return Journal{}, fmt.Errorf("%w: jurnal %s", ErrNotFound, id)
	}
	if err != nil {
		return Journal{}, err
	}
	if j.Lines, err = loadJournalLines(ctx, q, id); err != nil {
		return Journal{}, err
	}
	if j.Sources, err = loadJournalSources(ctx, q, id); err != nil {
		return Journal{}, err
	}
	return j, nil
}

func (a *App) decorateJournal(j *Journal) {
	if j.Lines == nil {
		j.Lines = []ledger.Line{}
	}
	if j.Sources == nil {
		j.Sources = []JournalSource{}
	}
	j.Amount = ledger.JournalAmount(j.Lines)
	j.HasEvidence = len(j.Sources) > 0
	if len(j.RequiredDocs) > 0 {
		attached := make(map[string]bool, len(j.AttachedDocTypes))
		for _, k := range j.AttachedDocTypes {
			attached[k] = true
		}
		missing := make([]agent.RequiredDoc, 0, len(j.RequiredDocs))
		for _, doc := range j.RequiredDocs {
			if !attached[doc.Key] {
				missing = append(missing, doc)
			}
		}
		j.MissingDocs = missing
	}
	if j.Status != "posted" || j.PostedAt == nil || j.ReverseOf != nil || j.ReversedBy != nil {
		return
	}
	postedAt, err := time.Parse(time.RFC3339, *j.PostedAt)
	if err != nil {
		return
	}
	until := postedAt.Add(a.undoWindow)
	if a.now().Before(until) {
		j.CanReverse = true
		u := until.UTC().Format(time.RFC3339)
		j.ReversibleTill = &u
	}
}

// GetJournal returns one journal with lines, sources and computed fields.
func (a *App) GetJournal(ctx context.Context, id string) (Journal, error) {
	j, err := loadJournal(ctx, a.db, id)
	if err != nil {
		return Journal{}, err
	}
	a.decorateJournal(&j)
	return j, nil
}

// attachJournalChildren batch-loads lines and sources for all given journals
// in two SQL queries instead of 2*N sequential round-trips.
func attachJournalChildren(ctx context.Context, q execer, journals []Journal) error {
	if len(journals) == 0 {
		return nil
	}
	idxByID := make(map[string]int, len(journals))
	placeholders := make([]string, len(journals))
	args := make([]any, len(journals))
	for i := range journals {
		id := journals[i].ID
		idxByID[id] = i
		journals[i].Lines = []ledger.Line{}
		journals[i].Sources = []JournalSource{}
		placeholders[i] = fmt.Sprintf("$%d", i+1)
		args[i] = id
	}
	inClause := strings.Join(placeholders, ", ")

	lineRows, err := q.QueryContext(ctx,
		`SELECT journal_id, account_code, debit, credit, memo
		 FROM journal_lines
		 WHERE journal_id IN (`+inClause+`)
		 ORDER BY journal_id, line_no`,
		args...,
	)
	if err != nil {
		return err
	}
	for lineRows.Next() {
		var jid string
		var l ledger.Line
		if err := lineRows.Scan(&jid, &l.AccountCode, &l.Debit, &l.Credit, &l.Memo); err != nil {
			lineRows.Close()
			return err
		}
		if idx, ok := idxByID[jid]; ok {
			journals[idx].Lines = append(journals[idx].Lines, l)
		}
	}
	if err := lineRows.Err(); err != nil {
		lineRows.Close()
		return err
	}
	lineRows.Close()

	srcRows, err := q.QueryContext(ctx,
		`SELECT js.journal_id, js.document_id, COALESCE(d.filename, ''), js.quote,
		        COALESCE(d.artifact_url, ''), COALESCE(d.artifact_mime, ''), COALESCE(d.artifact_sha256, '')
		 FROM journal_sources js
		 LEFT JOIN documents d ON d.id = js.document_id
		 WHERE js.journal_id IN (`+inClause+`)
		 ORDER BY js.journal_id, js.id`,
		args...,
	)
	if err != nil {
		return err
	}
	for srcRows.Next() {
		var jid string
		var s JournalSource
		if err := srcRows.Scan(&jid, &s.DocumentID, &s.Filename, &s.Quote, &s.ArtifactURL, &s.ArtifactMime, &s.ArtifactSHA256); err != nil {
			srcRows.Close()
			return err
		}
		if idx, ok := idxByID[jid]; ok {
			journals[idx].Sources = append(journals[idx].Sources, s)
		}
	}
	if err := srcRows.Err(); err != nil {
		srcRows.Close()
		return err
	}
	srcRows.Close()
	return nil
}

// ListJournals returns journals, newest first. status may be "" or "all" for
// everything, or draft/posted/rejected/reversed.
func (a *App) ListJournals(ctx context.Context, status string) ([]Journal, error) {
	query := `SELECT ` + journalCols + ` FROM journals`
	var args []any
	if status != "" && status != "all" {
		query += ` WHERE status = $1`
		args = append(args, status)
	}
	query += ` ORDER BY seq DESC`
	rows, err := a.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	out := []Journal{}
	for rows.Next() {
		j, err := scanJournalRow(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, j)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	// Close before issuing follow-up queries: the pool may hold a single connection.
	rows.Close()
	if err := attachJournalChildren(ctx, a.db, out); err != nil {
		return nil, err
	}
	for i := range out {
		a.decorateJournal(&out[i])
	}
	return out, nil
}

func nextSeq(ctx context.Context, q execer) (int, error) {
	var seq int
	if err := q.QueryRowContext(ctx, `SELECT COALESCE(MAX(seq), 0) + 1 FROM journals`).Scan(&seq); err != nil {
		return 0, err
	}
	return seq, nil
}

func journalID(seq int) string { return fmt.Sprintf("JR-%04d", seq) }

func insertLedgerLines(ctx context.Context, q execer, journalID string, lines []ledger.Line, postedAt string) error {
	for _, l := range lines {
		if _, err := q.ExecContext(ctx,
			`INSERT INTO ledger_lines (journal_id, account_code, debit, credit, posted_at) VALUES ($1, $2, $3, $4, $5)`,
			journalID, l.AccountCode, l.Debit, l.Credit, postedAt); err != nil {
			return fmt.Errorf("posting ke buku besar: %w", err)
		}
	}
	return nil
}

func insertJournalLine(ctx context.Context, q execer, journalID string, lineNo int, l ledger.Line) error {
	_, err := q.ExecContext(ctx, `INSERT INTO journal_lines (journal_id, line_no, account_code, debit, credit, memo) VALUES ($1, $2, $3, $4, $5, $6)`,
		journalID, lineNo, l.AccountCode, l.Debit, l.Credit, l.Memo)
	return err
}

func insertJournalSource(ctx context.Context, q execer, journalID, documentID, quote string) error {
	_, err := q.ExecContext(ctx, `INSERT INTO journal_sources (journal_id, document_id, quote) VALUES ($1, $2, $3)`, journalID, documentID, quote)
	return err
}

func truncateRunes(s string, max int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= max {
		return string(r)
	}
	return string(r[:max]) + "…"
}

// ---------------------------------------------------------------------------
// Agent-run persistence
// ---------------------------------------------------------------------------

type journalPlan struct {
	Item        SourceItem
	Draft       agent.Draft
	AutoPost    bool
	MatchStatus string // bank: matched|bank ; doc: matched|standalone
	ExtraSource *SourceItem
}

// createJournalTx inserts a journal with its lines and citations, posts it to
// the ledger when auto-posting applies, marks the source item processed and
// writes the audit trail — all inside the caller's transaction.
func createJournalTx(ctx context.Context, tx *sql.Tx, now string, p journalPlan) (string, error) {
	if err := validateLinesDB(ctx, tx, p.Draft.Lines); err != nil {
		return "", err
	}
	seq, err := nextSeq(ctx, tx)
	if err != nil {
		return "", err
	}
	id := journalID(seq)
	status := "draft"
	autoPosted := 0
	var postedAt any
	if p.AutoPost {
		status = "posted"
		autoPosted = 1
		postedAt = now
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO journals (id, seq, date, description, status, confidence, reasoning, auto_posted, source_item_id, created_at, posted_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
		id, seq, p.Draft.Date, p.Draft.Description, status, p.Draft.Confidence, p.Draft.Reasoning, autoPosted, p.Item.ID, now, postedAt); err != nil {
		return "", fmt.Errorf("simpan jurnal: %w", err)
	}
	for i, l := range p.Draft.Lines {
		if err := insertJournalLine(ctx, tx, id, i+1, l); err != nil {
			return "", fmt.Errorf("simpan baris jurnal: %w", err)
		}
	}
	if err := insertJournalSource(ctx, tx, id, p.Item.DocumentID, truncateRunes(p.Item.Raw, 400)); err != nil {
		return "", err
	}
	if p.ExtraSource != nil {
		if err := insertJournalSource(ctx, tx, id, p.ExtraSource.DocumentID, truncateRunes(p.ExtraSource.Raw, 400)); err != nil {
			return "", err
		}
		// The matched invoice/receipt is consumed by this journal: mark it
		// processed too so a later run never drafts it a second time.
		res, err := tx.ExecContext(ctx, `UPDATE source_items SET processed = 1, journal_id = $1, match_status = 'matched' WHERE id = $2`, id, p.ExtraSource.ID)
		if err != nil {
			return "", fmt.Errorf("tandai dokumen cocok diproses: %w", err)
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return "", fmt.Errorf("item sumber %d tidak ditemukan", p.ExtraSource.ID)
		}
	}
	if p.AutoPost {
		if err := insertLedgerLines(ctx, tx, id, p.Draft.Lines, now); err != nil {
			return "", err
		}
	}
	res, err := tx.ExecContext(ctx, `UPDATE source_items SET processed = 1, journal_id = $1, match_status = $2 WHERE id = $3`, id, p.MatchStatus, p.Item.ID)
	if err != nil {
		return "", fmt.Errorf("tandai item diproses: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return "", fmt.Errorf("item sumber %d tidak ditemukan", p.Item.ID)
	}
	amount := ledger.JournalAmount(p.Draft.Lines)
	if p.AutoPost {
		summary := fmt.Sprintf("Jurnal %s diposting otomatis: %s (%s, keyakinan %s)", id, p.Draft.Description, FormatIDR(amount), FormatPct(p.Draft.Confidence))
		if err := audit(ctx, tx, now, "agent", "journal.auto_posted", "journal", id, summary, map[string]any{
			"amount": amount, "confidence": p.Draft.Confidence, "reason": "di bawah batas persetujuan dan di atas ambang keyakinan",
		}); err != nil {
			return "", err
		}
	} else {
		summary := fmt.Sprintf("Draf jurnal %s menunggu persetujuan: %s (%s, keyakinan %s)", id, p.Draft.Description, FormatIDR(amount), FormatPct(p.Draft.Confidence))
		if err := audit(ctx, tx, now, "agent", "journal.drafted", "journal", id, summary, map[string]any{
			"amount": amount, "confidence": p.Draft.Confidence,
		}); err != nil {
			return "", err
		}
	}
	return id, nil
}

// ---------------------------------------------------------------------------
// Approve / reject / reverse (24h undo)
// ---------------------------------------------------------------------------

// ApproveJournal takes a draft, re-validates double-entry and posts it.
func (a *App) ApproveJournal(ctx context.Context, id string) (Journal, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := a.nowISO()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return Journal{}, err
	}
	defer rollback(tx)
	if err := ensureActivePeriodOpenTx(ctx, tx); err != nil {
		return Journal{}, err
	}

	j, err := loadJournal(ctx, tx, id)
	if err != nil {
		return Journal{}, err
	}
	if err := ensureDateOpenTx(ctx, tx, j.Date); err != nil {
		return Journal{}, err
	}
	if j.Status != "draft" {
		return Journal{}, fmt.Errorf("%w: jurnal %s berstatus %s, hanya draft yang bisa disetujui", ErrConflict, id, j.Status)
	}
	if err := validateLinesDB(ctx, tx, j.Lines); err != nil {
		return Journal{}, err
	}
	res, err := tx.ExecContext(ctx, `UPDATE journals SET status = 'posted', posted_at = $1, auto_posted = 0 WHERE id = $2 AND status = 'draft'`, now, id)
	if err != nil {
		return Journal{}, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return Journal{}, fmt.Errorf("%w: jurnal %s berubah status", ErrConflict, id)
	}
	if err := insertLedgerLines(ctx, tx, id, j.Lines, now); err != nil {
		return Journal{}, err
	}
	learnCounterpartyFromJournal(ctx, tx, j, now)
	amount := ledger.JournalAmount(j.Lines)
	if err := audit(ctx, tx, now, "user", "journal.approved", "journal", id,
		fmt.Sprintf("Jurnal %s disetujui dan diposting: %s (%s)", id, j.Description, FormatIDR(amount)),
		map[string]any{"amount": amount, "confidence": j.Confidence}); err != nil {
		return Journal{}, err
	}
	if err := tx.Commit(); err != nil {
		return Journal{}, err
	}
	return a.GetJournal(ctx, id)
}

// RejectJournal marks a draft as rejected with a reason; nothing is posted.
func (a *App) RejectJournal(ctx context.Context, id, reason string) (Journal, error) {
	reason = strings.TrimSpace(reason)
	if reason == "" {
		reason = "Ditolak oleh pengguna."
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	now := a.nowISO()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return Journal{}, err
	}
	defer rollback(tx)
	if err := ensureActivePeriodOpenTx(ctx, tx); err != nil {
		return Journal{}, err
	}

	j, err := loadJournal(ctx, tx, id)
	if err != nil {
		return Journal{}, err
	}
	if err := ensureDateOpenTx(ctx, tx, j.Date); err != nil {
		return Journal{}, err
	}
	if j.Status != "draft" {
		return Journal{}, fmt.Errorf("%w: jurnal %s berstatus %s, hanya draft yang bisa ditolak", ErrConflict, id, j.Status)
	}
	res, err := tx.ExecContext(ctx, `UPDATE journals SET status = 'rejected', rejected_at = $1, reject_reason = $2 WHERE id = $3 AND status = 'draft'`, now, reason, id)
	if err != nil {
		return Journal{}, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return Journal{}, fmt.Errorf("%w: jurnal %s berubah status", ErrConflict, id)
	}
	if err := audit(ctx, tx, now, "user", "journal.rejected", "journal", id,
		fmt.Sprintf("Jurnal %s ditolak: %s", id, reason), map[string]any{"reason": reason}); err != nil {
		return Journal{}, err
	}
	if err := tx.Commit(); err != nil {
		return Journal{}, err
	}
	return a.GetJournal(ctx, id)
}

// ReverseJournal implements the 24-hour undo. It never deletes: it posts an
// offsetting reversal journal, links the two, marks the original "reversed",
// and leaves the ledger append-only.
func (a *App) ReverseJournal(ctx context.Context, id string) (Journal, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return Journal{}, err
	}
	defer rollback(tx)
	if err := ensureActivePeriodOpenTx(ctx, tx); err != nil {
		return Journal{}, err
	}

	j, err := loadJournal(ctx, tx, id)
	if err != nil {
		return Journal{}, err
	}
	if err := ensureDateOpenTx(ctx, tx, j.Date); err != nil {
		return Journal{}, err
	}
	switch {
	case j.Status == "reversed" || j.ReversedBy != nil:
		return Journal{}, fmt.Errorf("%w: jurnal %s sudah dibatalkan", ErrConflict, id)
	case j.Status != "posted":
		return Journal{}, fmt.Errorf("%w: jurnal %s berstatus %s, hanya jurnal posted yang dapat dibatalkan", ErrConflict, id, j.Status)
	case j.ReverseOf != nil:
		return Journal{}, fmt.Errorf("%w: jurnal balik tidak dapat dibatalkan", ErrConflict)
	case j.PostedAt == nil:
		return Journal{}, fmt.Errorf("%w: jurnal %s tidak memiliki waktu posting", ErrConflict, id)
	}
	postedAt, err := time.Parse(time.RFC3339, *j.PostedAt)
	if err != nil {
		return Journal{}, fmt.Errorf("%w: waktu posting tidak terbaca", ErrInvalid)
	}
	nowTime := a.now()
	if nowTime.After(postedAt.Add(a.undoWindow)) {
		return Journal{}, ErrUndoExpired
	}
	lines := ledger.Reverse(j.Lines)
	if err := validateLinesDB(ctx, tx, lines); err != nil {
		return Journal{}, err
	}
	seq, err := nextSeq(ctx, tx)
	if err != nil {
		return Journal{}, err
	}
	revID := journalID(seq)
	now := nowTime.UTC().Format(time.RFC3339)
	// Book the reversal on the original entry's date so it nets out in the
	// same period as the journal it cancels.
	revDate := j.Date
	desc := "Pembatalan: " + j.Description
	reasoning := fmt.Sprintf("Jurnal balik untuk %s yang dibatalkan dalam batas %d jam.", j.ID, int(a.undoWindow.Hours()))
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO journals (id, seq, date, description, status, confidence, reasoning, auto_posted, source_item_id, created_at, posted_at, reverse_of) VALUES ($1, $2, $3, $4, 'posted', 1.0, $5, 0, NULL, $6, $7, $8)`,
		revID, seq, revDate, desc, reasoning, now, now, id); err != nil {
		return Journal{}, fmt.Errorf("simpan jurnal balik: %w", err)
	}
	for i, l := range lines {
		if err := insertJournalLine(ctx, tx, revID, i+1, l); err != nil {
			return Journal{}, err
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO journal_sources (journal_id, document_id, quote) SELECT $1, document_id, quote FROM journal_sources WHERE journal_id = $2`, revID, id); err != nil {
		return Journal{}, err
	}
	if err := insertLedgerLines(ctx, tx, revID, lines, now); err != nil {
		return Journal{}, err
	}
	res, err := tx.ExecContext(ctx, `UPDATE journals SET status = 'reversed', reversed_by = $1 WHERE id = $2 AND status = 'posted'`, revID, id)
	if err != nil {
		return Journal{}, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return Journal{}, fmt.Errorf("%w: jurnal %s berubah status", ErrConflict, id)
	}
	amount := ledger.JournalAmount(j.Lines)
	if err := audit(ctx, tx, now, "user", "journal.reversed", "journal", id,
		fmt.Sprintf("Jurnal %s dibatalkan dalam batas %d jam; dibuat jurnal balik %s (%s)", id, int(a.undoWindow.Hours()), revID, FormatIDR(amount)),
		map[string]any{"reversal_id": revID, "amount": amount}); err != nil {
		return Journal{}, err
	}
	if err := audit(ctx, tx, now, "agent", "journal.posted", "journal", revID,
		fmt.Sprintf("Jurnal balik %s diposting untuk membatalkan %s", revID, id),
		map[string]any{"reverse_of": id, "amount": amount}); err != nil {
		return Journal{}, err
	}
	if err := tx.Commit(); err != nil {
		return Journal{}, err
	}
	return a.GetJournal(ctx, id)
}
