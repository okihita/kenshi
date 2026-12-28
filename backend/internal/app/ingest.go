package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"kenshi/internal/agent"
	"kenshi/internal/ledger"
)

func newDocumentID() string {
	b := make([]byte, 4)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("DOC-%d", time.Now().UnixNano())
	}
	return "DOC-" + strings.ToUpper(hex.EncodeToString(b))
}

const itemCols = `si.id, si.document_id, COALESCE(d.filename, ''), COALESCE(d.kind, ''), si.kind, si.date, si.description, si.counterparty, si.reference, si.amount, si.tax_amount, si.direction, si.raw, si.processed, si.match_status, si.journal_id`

func scanSourceItem(sc interface{ Scan(...any) error }) (SourceItem, error) {
	var it SourceItem
	var processed int
	err := sc.Scan(&it.ID, &it.DocumentID, &it.Filename, &it.DocumentKind, &it.Kind, &it.Date, &it.Description, &it.Counterparty,
		&it.Reference, &it.Amount, &it.TaxAmount, &it.Direction, &it.Raw, &processed, &it.MatchStatus, &it.JournalID)
	it.Processed = processed != 0
	return it, err
}

func queryItems(ctx context.Context, q execer, where string, args ...any) ([]SourceItem, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+itemCols+` FROM source_items si LEFT JOIN documents d ON d.id = si.document_id `+where, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SourceItem
	for rows.Next() {
		it, err := scanSourceItem(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func kindLabel(kind string) string {
	switch kind {
	case agent.DocKindBankStatement:
		return "mutasi bank"
	case agent.DocKindInvoice:
		return "tagihan vendor"
	case agent.DocKindSalesInvoice:
		return "faktur penjualan"
	case agent.DocKindReceipt:
		return "struk/kuitansi"
	}
	return kind
}

// IngestDocument parses a file, stores it and its normalised source items.
// It does not create journals; call RunAgent for that.
func (a *App) IngestDocument(ctx context.Context, filename, content string) (IngestResult, error) {
	filename = strings.TrimSpace(filepath.Base(strings.ReplaceAll(filename, "\\", "/")))
	if filename == "" || filename == "." || filename == "/" {
		return IngestResult{}, fmt.Errorf("%w: nama file wajib diisi", ErrInvalid)
	}
	if strings.TrimSpace(content) == "" {
		return IngestResult{}, fmt.Errorf("%w: isi dokumen kosong", ErrInvalid)
	}
	docKind, parsed, err := agent.ParseDocument(filename, content)
	if err != nil {
		return IngestResult{}, fmt.Errorf("%w: %v", ErrInvalid, err)
	}
	if len(parsed) == 0 {
		return IngestResult{}, fmt.Errorf("%w: dokumen tidak berisi baris transaksi", ErrInvalid)
	}
	for i, p := range parsed {
		if p.Amount <= 0 {
			return IngestResult{}, fmt.Errorf("%w: baris %d bernominal tidak valid", ErrInvalid, i+1)
		}
		if p.TaxAmount < 0 || p.TaxAmount >= p.Amount {
			return IngestResult{}, fmt.Errorf("%w: baris %d memiliki nominal PPN tidak valid", ErrInvalid, i+1)
		}
		if p.Direction != "in" && p.Direction != "out" {
			return IngestResult{}, fmt.Errorf("%w: baris %d memiliki arah tidak dikenal", ErrInvalid, i+1)
		}
		if p.Kind != agent.ItemKindBank && p.Kind != agent.ItemKindDoc {
			return IngestResult{}, fmt.Errorf("%w: baris %d memiliki jenis tidak dikenal", ErrInvalid, i+1)
		}
	}
	doc := Document{
		ID:         newDocumentID(),
		Kind:       docKind,
		Filename:   filename,
		UploadedAt: a.nowISO(),
		ItemCount:  len(parsed),
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return IngestResult{}, err
	}
	defer rollback(tx)
	if err := ensureActivePeriodOpenTx(ctx, tx); err != nil {
		return IngestResult{}, err
	}
	var dupID, dupName string
	if err := tx.QueryRowContext(ctx,
		`SELECT id, filename FROM documents WHERE content = $1 ORDER BY uploaded_at ASC LIMIT 1`,
		content,
	).Scan(&dupID, &dupName); err == nil {
		return IngestResult{}, fmt.Errorf("%w: dokumen identik sudah pernah diunggah (%s · %s)", ErrConflict, dupID, dupName)
	}
	for _, p := range parsed {
		if err := ensureDateOpenTx(ctx, tx, p.Date); err != nil {
			return IngestResult{}, err
		}
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO documents (id, kind, filename, content, uploaded_at, item_count) VALUES ($1, $2, $3, $4, $5, $6)`,
		doc.ID, doc.Kind, doc.Filename, content, doc.UploadedAt, doc.ItemCount); err != nil {
		return IngestResult{}, fmt.Errorf("simpan dokumen: %w", err)
	}
	for _, p := range parsed {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO source_items (document_id, kind, date, description, counterparty, reference, amount, tax_amount, direction, raw) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			doc.ID, p.Kind, p.Date, p.Description, p.Counterparty, p.Reference, p.Amount, p.TaxAmount, p.Direction, p.Raw); err != nil {
			return IngestResult{}, fmt.Errorf("simpan baris dokumen: %w", err)
		}
	}
	summary := fmt.Sprintf("Dokumen %s masuk ke AI Box: %d baris (%s)", doc.Filename, len(parsed), kindLabel(docKind))
	if err := audit(ctx, tx, doc.UploadedAt, "user", "document.ingested", "document", doc.ID, summary, map[string]any{
		"kind": docKind, "filename": doc.Filename, "items": len(parsed),
	}); err != nil {
		return IngestResult{}, err
	}
	if err := tx.Commit(); err != nil {
		return IngestResult{}, err
	}
	items, err := queryItems(ctx, a.db, `WHERE si.document_id = $1 ORDER BY si.id`, doc.ID)
	if err != nil {
		return IngestResult{}, err
	}
	return IngestResult{Document: doc, Items: items}, nil
}

// ListDocuments returns ingested AI Box documents newest first (excluding journal-only evidence blobs).
func (a *App) ListDocuments(ctx context.Context) ([]Document, error) {
	rows, err := a.db.QueryContext(ctx, `SELECT id, kind, filename, uploaded_at, item_count, artifact_url, artifact_mime, artifact_sha256 FROM documents WHERE kind <> 'evidence' ORDER BY uploaded_at DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Document{}
	for rows.Next() {
		var d Document
		if err := rows.Scan(&d.ID, &d.Kind, &d.Filename, &d.UploadedAt, &d.ItemCount, &d.ArtifactURL, &d.ArtifactMime, &d.ArtifactSHA256); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

// ListSourceItems returns the parsed source items, newest first.
func (a *App) ListSourceItems(ctx context.Context, limit int) ([]SourceItem, error) {
	if limit <= 0 || limit > 1000 {
		limit = 200
	}
	return queryItems(ctx, a.db, `ORDER BY si.id DESC LIMIT $1`, limit)
}

func shouldAutoPost(c Company, d agent.Draft) bool {
	return ledger.JournalAmount(d.Lines) <= c.ApprovalLimit && d.Confidence >= c.AutoPostConfidence
}

func parsedItem(it SourceItem) agent.ParsedItem {
	p := agent.ParsedItem{
		Kind: it.Kind, Date: it.Date, Description: it.Description, Counterparty: it.Counterparty,
		Reference: it.Reference, Amount: it.Amount, TaxAmount: it.TaxAmount, Direction: it.Direction, Raw: it.Raw,
	}
	if it.Kind == agent.ItemKindDoc && it.Raw != "" {
		if _, reparsed, err := agent.ParseDocument(it.Filename, it.Raw); err == nil && len(reparsed) == 1 && len(reparsed[0].LineItems) >= 2 {
			p.LineItems = reparsed[0].LineItems
		}
	}
	return p
}

// RunAgent is the production line's core: for every unprocessed source item it
// classifies, matches bank lines with invoices, drafts a balanced journal with
// citations and confidence, then either auto-posts (within the approval limit
// and above the confidence threshold) or leaves a draft for human approval.
func (a *App) RunAgent(ctx context.Context) (RunResult, error) {
	a.mu.Lock()
	defer a.mu.Unlock()

	company, err := a.GetCompany(ctx)
	if err != nil {
		return RunResult{}, err
	}
	if err := ensureActivePeriodOpenTx(ctx, a.db); err != nil {
		return RunResult{}, err
	}
	items, err := queryItems(ctx, a.db, `WHERE si.processed = 0 ORDER BY si.date, si.id`)
	if err != nil {
		return RunResult{}, err
	}
	if len(items) == 0 {
		return RunResult{JournalIDs: []string{}}, nil
	}

	var bankItems, docItems []SourceItem
	for _, it := range items {
		if it.Kind == agent.ItemKindBank {
			bankItems = append(bankItems, it)
		} else {
			docItems = append(docItems, it)
		}
	}

	// Phase 1: read-only planning (matching, classification, drafting). LLM
	// calls happen here, before the write transaction opens.
	bankCands := make([]agent.MatchCandidate, len(bankItems))
	for i, it := range bankItems {
		bankCands[i] = agent.MatchCandidate{
			Date: it.Date, Amount: it.Amount, Direction: it.Direction,
			Text: strings.TrimSpace(it.Description + " " + it.Reference), Reference: it.Reference,
		}
	}
	docCands := make([]agent.MatchCandidate, len(docItems))
	for i, it := range docItems {
		docCands[i] = agent.MatchCandidate{
			Date: it.Date, Amount: it.Amount, Direction: it.Direction,
			Text: strings.TrimSpace(it.Description + " " + it.Counterparty), Reference: it.Reference,
		}
	}
	matches := agent.MatchInvoices(bankCands, docCands, DefaultMatchWindowDays)
	bankMatch := make(map[int]agent.Match, len(matches))
	docUsed := make(map[int]bool, len(matches))
	for _, m := range matches {
		bankMatch[m.BankIndex] = m
		docUsed[m.DocIndex] = true
	}

	var plans []journalPlan
	knownCounterparties, _ := a.ListCounterparties(ctx)

	classifyWithLLM := func(direction, counterparty, text string) agent.Suggestion {
		if cp, ok := lookupCounterpartyInList(knownCounterparties, counterparty); ok && cp.DefaultDirection == direction {
			return suggestionFromCounterparty(cp)
		}
		sugg := agent.Classify(direction, text)
		if a.llm != nil && sugg.Confidence < 0.80 {
			if s2, err := a.llm.Classify(ctx, direction, text, ledger.Accounts()); err == nil && s2.Confidence > sugg.Confidence {
				return s2
			}
		}
		return sugg
	}

	for bi, it := range bankItems {
		text := strings.TrimSpace(it.Description + " " + it.Counterparty)
		sugg := classifyWithLLM(it.Direction, it.Counterparty, text)
		in := agent.BankDraftInput{Item: parsedItem(it), Suggestion: sugg}
		matchStatus := "bank"
		var extra *SourceItem
		if m, ok := bankMatch[bi]; ok {
			d := docItems[m.DocIndex]
			in.MatchNote = agent.MatchNote(d.Reference, d.Counterparty, m.DayGap)
			in.MatchedDescription = d.Description
			in.MatchedTax = d.TaxAmount
			matchStatus = "matched"
			dd := d
			extra = &dd
		}
		draft, err := agent.BuildBankDraft(in)
		if err != nil {
			return RunResult{}, fmt.Errorf("draf untuk %q: %w", it.Description, err)
		}
		plans = append(plans, journalPlan{
			Item: it, Draft: draft, AutoPost: shouldAutoPost(company, draft),
			MatchStatus: matchStatus, ExtraSource: extra,
		})
	}
	for di, it := range docItems {
		if docUsed[di] {
			continue
		}
		text := strings.TrimSpace(it.Description + " " + it.Counterparty)
		var sugg agent.Suggestion
		if it.Direction == "in" {
			sugg = agent.ClassifySalesInvoice()
		} else {
			sugg = classifyWithLLM(it.Direction, it.Counterparty, text)
		}
		draft, err := agent.BuildStandaloneDraft(agent.DocDraftInput{Item: parsedItem(it), Suggestion: sugg})
		if err != nil {
			return RunResult{}, fmt.Errorf("draf dokumen %q: %w", it.Description, err)
		}
		plans = append(plans, journalPlan{
			Item: it, Draft: draft, AutoPost: shouldAutoPost(company, draft), MatchStatus: "standalone",
		})
	}

	// Phase 2: persist atomically.
	now := a.nowISO()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return RunResult{}, err
	}
	defer rollback(tx)
	if err := ensureActivePeriodOpenTx(ctx, tx); err != nil {
		return RunResult{}, err
	}
	for _, p := range plans {
		if err := ensureDateOpenTx(ctx, tx, p.Draft.Date); err != nil {
			return RunResult{}, err
		}
	}

	res := RunResult{JournalIDs: make([]string, 0, len(plans))}
	for _, p := range plans {
		id, err := createJournalTx(ctx, tx, now, p)
		if err != nil {
			return RunResult{}, err
		}
		res.JournalIDs = append(res.JournalIDs, id)
		res.Processed++
		if p.ExtraSource != nil {
			res.Processed++ // the matched invoice/receipt is consumed too
		}
		res.DraftsCreated++
		if p.AutoPost {
			res.AutoPosted++
		} else {
			res.PendingApproval++
		}
		if p.MatchStatus == "matched" {
			res.Matched++
		}
	}
	summary := fmt.Sprintf("Agen memproses %d item: %d jurnal dibuat (%d diposting otomatis, %d menunggu persetujuan), %d dicocokkan dengan dokumen",
		res.Processed, res.DraftsCreated, res.AutoPosted, res.PendingApproval, res.Matched)
	if err := audit(ctx, tx, now, "agent", "agent.run", "agent", "run", summary, map[string]any{
		"processed": res.Processed, "journals": res.DraftsCreated, "auto_posted": res.AutoPosted,
		"pending": res.PendingApproval, "matched": res.Matched,
	}); err != nil {
		return RunResult{}, err
	}
	if err := tx.Commit(); err != nil {
		return RunResult{}, err
	}
	return res, nil
}
