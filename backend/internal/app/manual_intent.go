package app

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"kenshi/internal/agent"
	"kenshi/internal/ledger"
)

var validDocTypeRE = regexp.MustCompile(`^[a-z0-9_]{1,40}$`)

func deleteGCSObject(ctx context.Context, bucket, objectName string) {
	tok, err := gcsAccessToken(ctx)
	if err != nil {
		return
	}
	endpoint := fmt.Sprintf("https://storage.googleapis.com/storage/v1/b/%s/o/%s",
		url.PathEscape(bucket), url.PathEscape(objectName))
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, endpoint, nil)
	if err != nil {
		return
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	c := &http.Client{Timeout: 10 * time.Second}
	if resp, err := c.Do(req); err == nil {
		_ = resp.Body.Close()
	}
}

func deleteEvidenceBlob(ctx context.Context, docID, mime string) {
	if b := gcsBucket(); b != "" {
		deleteGCSObject(ctx, b, objectNameFor(docID, mime))
		return
	}
	if ext := allowedArtifactMimes[mime]; ext != "" {
		_ = os.Remove(filepath.Join(artifactDir(), "artifacts", docID+ext))
	}
}

// ManualRequirements returns the deterministic document checklist and tax memos
// for the given intent/category/amount using the company's PKP flag from PostgreSQL.
func (a *App) ManualRequirements(ctx context.Context, intent, accountCode string, amount int64) (ManualRequirementsResponse, error) {
	normIntent := strings.ToLower(strings.TrimSpace(intent))
	if normIntent != "out" && normIntent != "in" && normIntent != "transfer" {
		return ManualRequirementsResponse{}, fmt.Errorf("%w: intent harus out, in, atau transfer", ErrInvalid)
	}
	if amount < 0 {
		return ManualRequirementsResponse{}, fmt.Errorf("%w: nominal tidak boleh negatif", ErrInvalid)
	}
	comp, err := a.GetCompany(ctx)
	if err != nil {
		return ManualRequirementsResponse{}, err
	}
	code := strings.TrimSpace(accountCode)
	reqs := agent.RequiredDocsFor(normIntent, code, amount, comp.PKP)
	return ManualRequirementsResponse{
		Intent:       normIntent,
		AccountCode:  code,
		Amount:       amount,
		PKP:          comp.PKP,
		RequiredDocs: reqs.RequiredDocs,
		TaxMemos:     reqs.TaxMemos,
	}, nil
}

func lookupAccountNameDB(ctx context.Context, q execer, code string) (ledger.Account, bool, error) {
	var acc ledger.Account
	err := q.QueryRowContext(ctx, `SELECT code, name, type FROM accounts WHERE code = $1`, code).Scan(&acc.Code, &acc.Name, &acc.Type)
	if errors.Is(err, sql.ErrNoRows) {
		return ledger.Account{}, false, nil
	}
	if err != nil {
		return ledger.Account{}, false, err
	}
	return acc, true, nil
}

func isDisallowedManualCategory(code string) bool {
	return ledger.IsCashOrBankCode(code) || code == ledger.AccountVATIn || code == ledger.AccountVATOut || code == ledger.AccountAccumDepr
}

// CreateManualIntentJournal builds a balanced double-entry draft from guided
// user intent (out | in | transfer). It never auto-posts; every entry goes to /review.
func (a *App) CreateManualIntentJournal(ctx context.Context, req ManualIntentRequest) (Journal, error) {
	intent := strings.ToLower(strings.TrimSpace(req.Intent))
	if intent != "out" && intent != "in" && intent != "transfer" {
		return Journal{}, fmt.Errorf("%w: intent harus out, in, atau transfer", ErrInvalid)
	}
	date := strings.TrimSpace(req.Date)
	if !onboardingDateRE.MatchString(date) {
		return Journal{}, fmt.Errorf("%w: format tanggal harus YYYY-MM-DD", ErrInvalid)
	}
	if _, err := time.Parse("2006-01-02", date); err != nil {
		return Journal{}, fmt.Errorf("%w: tanggal tidak valid", ErrInvalid)
	}
	if req.Amount <= 0 {
		return Journal{}, fmt.Errorf("%w: nominal harus lebih besar dari Rp0", ErrInvalid)
	}
	desc := strings.TrimSpace(req.Description)
	if desc == "" || utf8.RuneCountInString(desc) > 200 {
		return Journal{}, fmt.Errorf("%w: deskripsi wajib diisi (maks 200 karakter)", ErrInvalid)
	}
	cp := strings.TrimSpace(req.Counterparty)
	if cp != "" {
		if utf8.RuneCountInString(cp) > 100 {
			return Journal{}, fmt.Errorf("%w: nama rekanan terlalu panjang (maks 100 karakter)", ErrInvalid)
		}
		if !strings.Contains(strings.ToLower(desc), strings.ToLower(cp)) {
			desc = desc + " — " + cp
		}
	}
	if utf8.RuneCountInString(desc) > 200 {
		return Journal{}, fmt.Errorf("%w: gabungan deskripsi dan rekanan melebihi 200 karakter", ErrInvalid)
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return Journal{}, err
	}
	defer rollback(tx)

	if err := ensureDateOpenTx(ctx, tx, date); err != nil {
		return Journal{}, err
	}
	comp, err := scanCompany(tx.QueryRowContext(ctx, `SELECT `+companyCols+` FROM company WHERE id = 1`))
	if err != nil {
		return Journal{}, err
	}

	fromCode := strings.TrimSpace(req.FromAccountCode)
	toCode := strings.TrimSpace(req.ToAccountCode)
	catCode := strings.TrimSpace(req.CategoryAccountCode)

	var lines []ledger.Line
	var reqCode string
	var reasoning string

	switch intent {
	case "out":
		if fromCode == "" || catCode == "" {
			return Journal{}, fmt.Errorf("%w: akun kas/bank asal dan kategori wajib dipilih", ErrInvalid)
		}
		if !ledger.IsCashOrBankCode(fromCode) {
			return Journal{}, fmt.Errorf("%w: akun asal harus berupa akun kas atau bank (1-10xx/1-11xx)", ErrInvalid)
		}
		if isDisallowedManualCategory(catCode) {
			return Journal{}, fmt.Errorf("%w: akun %s tidak boleh dipakai sebagai kategori uang keluar (gunakan Pindah saldo untuk transfer kas/bank)", ErrInvalid, catCode)
		}
		catAcc, ok, err := lookupAccountNameDB(ctx, tx, catCode)
		if err != nil {
			return Journal{}, err
		}
		if !ok {
			return Journal{}, fmt.Errorf("%w: akun kategori %q tidak dikenal", ErrInvalid, catCode)
		}
		if catAcc.Type != ledger.TypeExpense && catAcc.Type != ledger.TypeAsset && catAcc.Type != ledger.TypeLiability && catAcc.Type != ledger.TypeEquity {
			return Journal{}, fmt.Errorf("%w: kategori %q tidak valid untuk uang keluar", ErrInvalid, catCode)
		}
		if fromCode == catCode {
			return Journal{}, fmt.Errorf("%w: akun asal dan kategori tidak boleh sama", ErrInvalid)
		}
		if req.InterestAmount < 0 {
			return Journal{}, fmt.Errorf("%w: nominal bunga tidak boleh negatif", ErrInvalid)
		}
		if req.InterestAmount > 0 && catCode != ledger.AccountLoans {
			return Journal{}, fmt.Errorf("%w: pemisahan bunga hanya berlaku untuk kategori Utang Bank & Pinjaman (2-3000)", ErrInvalid)
		}
		if req.InterestAmount > 0 && math.MaxInt64-req.Amount < req.InterestAmount {
			return Journal{}, fmt.Errorf("%w: gabungan pokok dan bunga melebihi batas angka", ErrInvalid)
		}
		reqCode = catCode
		if req.InterestAmount > 0 {
			totalOut := req.Amount + req.InterestAmount
			lines = []ledger.Line{
				{AccountCode: ledger.AccountLoans, Debit: req.Amount, Memo: "Pokok pinjaman — " + desc},
				{AccountCode: ledger.AccountBankFees, Debit: req.InterestAmount, Memo: "Bunga pinjaman — " + desc},
				{AccountCode: fromCode, Credit: totalOut, Memo: "Cicilan pinjaman — " + desc},
			}
			reasoning = fmt.Sprintf("Dicatat manual sebagai cicilan pinjaman (%s → pokok %s + bunga %s).", fromCode, ledger.AccountLoans, ledger.AccountBankFees)
		} else {
			lines = []ledger.Line{
				{AccountCode: catCode, Debit: req.Amount, Memo: desc},
				{AccountCode: fromCode, Credit: req.Amount, Memo: "Uang keluar — " + desc},
			}
			reasoning = fmt.Sprintf("Dicatat manual sebagai uang keluar (%s → %s).", fromCode, catAcc.Name)
		}

	case "in":
		if toCode == "" || catCode == "" {
			return Journal{}, fmt.Errorf("%w: akun kas/bank tujuan dan kategori wajib dipilih", ErrInvalid)
		}
		if !ledger.IsCashOrBankCode(toCode) {
			return Journal{}, fmt.Errorf("%w: akun tujuan harus berupa akun kas atau bank (1-10xx/1-11xx)", ErrInvalid)
		}
		if isDisallowedManualCategory(catCode) {
			return Journal{}, fmt.Errorf("%w: akun %s tidak boleh dipakai sebagai kategori uang masuk (gunakan Pindah saldo untuk transfer kas/bank)", ErrInvalid, catCode)
		}
		catAcc, ok, err := lookupAccountNameDB(ctx, tx, catCode)
		if err != nil {
			return Journal{}, err
		}
		if !ok {
			return Journal{}, fmt.Errorf("%w: akun kategori %q tidak dikenal", ErrInvalid, catCode)
		}
		if catAcc.Type != ledger.TypeRevenue && catAcc.Type != ledger.TypeLiability && catAcc.Type != ledger.TypeEquity && catAcc.Type != ledger.TypeAsset {
			return Journal{}, fmt.Errorf("%w: kategori %q tidak valid untuk uang masuk", ErrInvalid, catCode)
		}
		if toCode == catCode {
			return Journal{}, fmt.Errorf("%w: akun tujuan dan kategori tidak boleh sama", ErrInvalid)
		}
		reqCode = catCode
		lines = []ledger.Line{
			{AccountCode: toCode, Debit: req.Amount, Memo: "Uang masuk — " + desc},
			{AccountCode: catCode, Credit: req.Amount, Memo: desc},
		}
		reasoning = fmt.Sprintf("Dicatat manual sebagai uang masuk (%s → %s).", catAcc.Name, toCode)

	case "transfer":
		if fromCode == "" || toCode == "" {
			return Journal{}, fmt.Errorf("%w: akun asal dan tujuan wajib dipilih", ErrInvalid)
		}
		if !ledger.IsCashOrBankCode(fromCode) || !ledger.IsCashOrBankCode(toCode) {
			return Journal{}, fmt.Errorf("%w: pindah saldo hanya boleh antar akun kas/bank", ErrInvalid)
		}
		if fromCode == toCode {
			return Journal{}, fmt.Errorf("%w: akun asal dan tujuan tidak boleh sama", ErrInvalid)
		}
		reqCode = toCode
		lines = []ledger.Line{
			{AccountCode: toCode, Debit: req.Amount, Memo: "Terima transfer — " + desc},
			{AccountCode: fromCode, Credit: req.Amount, Memo: "Kirim transfer — " + desc},
		}
		reasoning = fmt.Sprintf("Dicatat manual sebagai pindah saldo (%s → %s).", fromCode, toCode)
	}

	if err := validateLinesDB(ctx, tx, lines); err != nil {
		return Journal{}, err
	}
	reqAmount := req.Amount
	if intent == "out" && catCode == ledger.AccountLoans && req.InterestAmount > 0 {
		reqAmount = req.Amount + req.InterestAmount
	}
	reqs := agent.RequiredDocsFor(intent, reqCode, reqAmount, comp.PKP)
	reqDocsJSON, _ := json.Marshal(reqs.RequiredDocs)
	taxMemosJSON, _ := json.Marshal(reqs.TaxMemos)

	seq, err := nextSeq(ctx, tx)
	if err != nil {
		return Journal{}, err
	}
	id := journalID(seq)
	now := a.nowISO()
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO journals (id, seq, date, description, status, confidence, reasoning, auto_posted, source_item_id, created_at, entry_mode, intent, required_docs, tax_memos, attached_doc_types)
		 VALUES ($1, $2, $3, $4, 'draft', 1.0, $5, 0, NULL, $6, 'manual', $7, $8, $9, '[]')`,
		id, seq, date, desc, reasoning, now, intent, string(reqDocsJSON), string(taxMemosJSON)); err != nil {
		return Journal{}, fmt.Errorf("simpan jurnal manual: %w", err)
	}
	for i, l := range lines {
		if err := insertJournalLine(ctx, tx, id, i+1, l); err != nil {
			return Journal{}, err
		}
	}
	summary := fmt.Sprintf("Draf manual %s (%s): %s (%s) — menunggu persetujuan", id, intent, desc, FormatIDR(req.Amount))
	if err := audit(ctx, tx, now, "user", "journal.manual_created", "journal", id, summary, map[string]any{
		"entry_mode":          "manual",
		"intent":              intent,
		"amount":              req.Amount,
		"required_docs_count": len(reqs.RequiredDocs),
	}); err != nil {
		return Journal{}, err
	}
	if err := tx.Commit(); err != nil {
		return Journal{}, err
	}
	return a.GetJournal(ctx, id)
}

// AttachJournalEvidence stores a binary evidence file directly on a journal without
// running document text parsing or creating source_items (so RunAgent never double-drafts it).
func (a *App) AttachJournalEvidence(ctx context.Context, jID, docType, filename, rawMime string, data []byte) (Journal, error) {
	filename = strings.TrimSpace(filepath.Base(strings.ReplaceAll(filename, "\\", "/")))
	if filename == "" || filename == "." || filename == "/" {
		return Journal{}, fmt.Errorf("%w: nama file bukti wajib diisi", ErrInvalid)
	}
	if len(data) == 0 {
		return Journal{}, fmt.Errorf("%w: file bukti kosong", ErrInvalid)
	}
	if len(data) > MaxArtifactBytes {
		return Journal{}, fmt.Errorf("%w: ukuran file melebihi 5 MB", ErrInvalid)
	}
	mime := normalizeMime(rawMime, filename)
	if !AllowedArtifactMime(mime) {
		return Journal{}, fmt.Errorf("%w: format file tidak didukung (gunakan PDF, JPG, PNG, WebP, DOCX, XLSX)", ErrInvalid)
	}
	if !validateMagicBytes(mime, data) {
		return Journal{}, fmt.Errorf("%w: isi file tidak cocok dengan format %s", ErrInvalid, mime)
	}
	tag := strings.TrimSpace(docType)
	if tag == "" {
		tag = "general"
	}
	if !validDocTypeRE.MatchString(tag) {
		return Journal{}, fmt.Errorf("%w: jenis dokumen bukti tidak valid", ErrInvalid)
	}

	// Verify journal, status, and period state before writing bytes to GCS/disk.
	a.mu.Lock()
	jCheck, err := loadJournal(ctx, a.db, jID)
	if err != nil {
		a.mu.Unlock()
		return Journal{}, err
	}
	if jCheck.Status == "rejected" || jCheck.Status == "reversed" {
		a.mu.Unlock()
		return Journal{}, fmt.Errorf("%w: tidak dapat melampirkan bukti pada jurnal berstatus %s", ErrConflict, jCheck.Status)
	}
	if err := ensureDateOpenTx(ctx, a.db, jCheck.Date); err != nil {
		a.mu.Unlock()
		return Journal{}, err
	}
	a.mu.Unlock()

	docID := newDocumentID()
	sum := sha256.Sum256(data)
	shaHex := hex.EncodeToString(sum[:])
	obj := objectNameFor(docID, mime)
	if b := gcsBucket(); b != "" {
		if err := putGCSObject(ctx, b, obj, mime, data); err != nil {
			return Journal{}, fmt.Errorf("simpan bukti GCS: %w", err)
		}
	} else {
		dir := filepath.Join(artifactDir(), "artifacts")
		if err := os.MkdirAll(dir, 0o750); err != nil {
			return Journal{}, fmt.Errorf("buat direktori bukti: %w", err)
		}
		ext := allowedArtifactMimes[mime]
		if err := os.WriteFile(filepath.Join(dir, docID+ext), data, 0o640); err != nil {
			return Journal{}, fmt.Errorf("tulis bukti: %w", err)
		}
	}

	cleanupBlob := true
	defer func() {
		if cleanupBlob {
			deleteEvidenceBlob(context.Background(), docID, mime)
		}
	}()

	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return Journal{}, err
	}
	defer rollback(tx)

	j, err := loadJournal(ctx, tx, jID)
	if err != nil {
		return Journal{}, err
	}
	if j.Status == "rejected" || j.Status == "reversed" {
		return Journal{}, fmt.Errorf("%w: tidak dapat melampirkan bukti pada jurnal berstatus %s", ErrConflict, j.Status)
	}
	if err := ensureDateOpenTx(ctx, tx, j.Date); err != nil {
		return Journal{}, err
	}
	now := a.nowISO()
	artURL := "/api/documents/" + docID + "/artifact"
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO documents (id, kind, filename, content, uploaded_at, item_count, artifact_url, artifact_mime, artifact_sha256)
		 VALUES ($1, 'evidence', $2, '', $3, 0, $4, $5, $6)`,
		docID, filename, now, artURL, mime, shaHex); err != nil {
		return Journal{}, fmt.Errorf("simpan dokumen bukti: %w", err)
	}
	quoteLabel := fmt.Sprintf("Bukti lampiran manual (%s) — %s", tag, filename)
	if err := insertJournalSource(ctx, tx, jID, docID, quoteLabel); err != nil {
		return Journal{}, err
	}

	attached := append([]string{}, j.AttachedDocTypes...)
	seen := false
	for _, existing := range attached {
		if existing == tag {
			seen = true
			break
		}
	}
	if !seen {
		attached = append(attached, tag)
	}
	attachedJSON, _ := json.Marshal(attached)
	if _, err := tx.ExecContext(ctx, `UPDATE journals SET attached_doc_types = $1 WHERE id = $2`, string(attachedJSON), jID); err != nil {
		return Journal{}, err
	}
	if err := audit(ctx, tx, now, "user", "journal.evidence_attached", "journal", jID,
		fmt.Sprintf("Bukti pendukung dilampirkan pada %s: %s (%s)", jID, filename, tag),
		map[string]any{"document_id": docID, "doc_type": tag, "sha256": shaHex}); err != nil {
		return Journal{}, err
	}
	if err := tx.Commit(); err != nil {
		return Journal{}, err
	}
	cleanupBlob = false
	return a.GetJournal(ctx, jID)
}
