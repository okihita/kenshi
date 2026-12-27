// Package httpapi exposes the Kenshi service over JSON/HTTP.
package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"kenshi/internal/app"
)

type uploadLimiter struct {
	mu        sync.Mutex
	buckets   map[string][]time.Time
	lastPrune time.Time
}

func newUploadLimiter() *uploadLimiter {
	return &uploadLimiter{buckets: make(map[string][]time.Time)}
}

func (l *uploadLimiter) allow(ip string, limit int, window time.Duration) (bool, int) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	cutoff := now.Add(-window)
	if now.Sub(l.lastPrune) > window*2 {
		for k, times := range l.buckets {
			fresh := times[:0]
			for _, t := range times {
				if t.After(cutoff) {
					fresh = append(fresh, t)
				}
			}
			if len(fresh) == 0 {
				delete(l.buckets, k)
			} else {
				l.buckets[k] = fresh
			}
		}
		l.lastPrune = now
	}
	hits := l.buckets[ip]
	kept := hits[:0]
	for _, t := range hits {
		if t.After(cutoff) {
			kept = append(kept, t)
		}
	}
	if len(kept) >= limit {
		l.buckets[ip] = kept
		wait := int(kept[0].Add(window).Sub(now).Seconds()) + 1
		if wait < 1 {
			wait = 1
		}
		return false, wait
	}
	l.buckets[ip] = append(kept, now)
	return true, 0
}

func clientIP(r *http.Request) string {
	if fwd := r.Header.Get("X-Forwarded-For"); fwd != "" {
		if first := strings.TrimSpace(strings.Split(fwd, ",")[0]); first != "" {
			return first
		}
	}
	return r.RemoteAddr
}

type api struct {
	app           *app.App
	uploadLimiter *uploadLimiter
}

// New builds the HTTP handler with all routes and middleware.
func New(a *app.App) http.Handler {
	h := &api{app: a, uploadLimiter: newUploadLimiter()}
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", h.health)
	mux.HandleFunc("POST /api/onboarding/setup", h.onboardingSetup)
	mux.HandleFunc("GET /api/overview", h.overview)
	mux.HandleFunc("GET /api/company", h.company)
	mux.HandleFunc("PATCH /api/company", h.updateCompany)
	mux.HandleFunc("GET /api/cash-accounts", h.cashAccounts)
	mux.HandleFunc("POST /api/cash-accounts", h.createCashAccount)
	mux.HandleFunc("PATCH /api/cash-accounts/{id}", h.updateCashAccount)
	mux.HandleFunc("GET /api/accounts", h.accounts)
	mux.HandleFunc("POST /api/accounts", h.createAccount)

	mux.HandleFunc("POST /api/documents", h.ingest)
	mux.HandleFunc("GET /api/documents", h.documents)
	mux.HandleFunc("POST /api/documents/{id}/artifact", h.uploadArtifact)
	mux.HandleFunc("GET /api/documents/{id}/artifact", h.downloadArtifact)
	mux.HandleFunc("GET /api/source-items", h.sourceItems)
	mux.HandleFunc("POST /api/agent/run", h.runAgent)

	mux.HandleFunc("GET /api/journals", h.journals)
	mux.HandleFunc("POST /api/journals", h.createManualJournal)
	mux.HandleFunc("POST /api/journals/manual", h.createManualIntentJournal)
	mux.HandleFunc("POST /api/journals/approve-batch", h.approveBatch)
	mux.HandleFunc("GET /api/manual/requirements", h.manualRequirements)
	mux.HandleFunc("GET /api/journals/{id}", h.journal)
	mux.HandleFunc("PATCH /api/journals/{id}", h.updateDraft)
	mux.HandleFunc("POST /api/journals/{id}/duplicate", h.duplicateJournal)
	mux.HandleFunc("POST /api/journals/{id}/evidence", h.uploadJournalEvidence)
	mux.HandleFunc("POST /api/journals/{id}/approve", h.approve)
	mux.HandleFunc("POST /api/journals/{id}/reject", h.reject)
	mux.HandleFunc("POST /api/journals/{id}/reverse", h.reverse)

	mux.HandleFunc("GET /api/ledger", h.ledger)
	mux.HandleFunc("GET /api/reconciliation", h.reconciliation)
	mux.HandleFunc("GET /api/reports/trial-balance", h.trialBalance)
	mux.HandleFunc("GET /api/reports/income-statement", h.incomeStatement)
	mux.HandleFunc("GET /api/reports/tax", h.taxReport)
	mux.HandleFunc("GET /api/reports/aging", h.agingReport)
	mux.HandleFunc("GET /api/reports/expense-breakdown", h.expenseBreakdown)
	mux.HandleFunc("GET /api/reports/export.pdf", h.exportReportPDF)
	mux.HandleFunc("GET /api/reports/export.csv", h.exportCSV)
	mux.HandleFunc("GET /api/audit", h.audit)
	mux.HandleFunc("POST /api/ask", h.ask)
	mux.HandleFunc("POST /api/demo/seed", h.seed)

	mux.HandleFunc("GET /api/compliance/overview", h.complianceOverview)
	mux.HandleFunc("GET /api/compliance/statements", h.complianceStatements)
	mux.HandleFunc("GET /api/compliance/tax", h.complianceTax)
	mux.HandleFunc("GET /api/compliance/disclosures", h.complianceDisclosures)
	mux.HandleFunc("GET /api/compliance/policies", h.compliancePolicies)
	mux.HandleFunc("GET /api/compliance/mapping", h.complianceMapping)
	mux.HandleFunc("GET /api/compliance/transition", h.complianceTransition)
	mux.HandleFunc("PATCH /api/compliance/profile", h.complianceProfilePatch)
	mux.HandleFunc("POST /api/compliance/policies/{id}", h.compliancePolicyUpdate)
	mux.HandleFunc("POST /api/compliance/disclosures/{id}/draft", h.complianceDisclosureDraft)
	mux.HandleFunc("POST /api/compliance/disclosures/{id}/confirm", h.complianceDisclosureConfirm)
	mux.HandleFunc("POST /api/compliance/disclosures/{id}/not-applicable", h.complianceDisclosureNotApplicable)
	mux.HandleFunc("POST /api/compliance/period/close", h.compliancePeriodClose)
	mux.HandleFunc("POST /api/compliance/period/rollover", h.compliancePeriodRollover)
	mux.HandleFunc("POST /api/compliance/period/reopen", h.compliancePeriodReopen)
	mux.HandleFunc("POST /api/compliance/transition/step", h.complianceTransitionStep)
	mux.HandleFunc("POST /api/compliance/ask", h.complianceAsk)

	return withCORS(withRecovery(withLogging(mux)))
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func (h *api) fail(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, app.ErrNotFound):
		status = http.StatusNotFound
	case errors.Is(err, app.ErrInvalid):
		status = http.StatusBadRequest
	case errors.Is(err, app.ErrConflict), errors.Is(err, app.ErrUndoExpired), errors.Is(err, app.ErrAlreadySeeded):
		status = http.StatusConflict
	}
	if status == http.StatusInternalServerError {
		log.Printf("api internal error: %v", err)
	}
	writeError(w, status, err.Error())
}

func badRequest(w http.ResponseWriter, err error) {
	writeError(w, http.StatusBadRequest, err.Error())
}

func decodeJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(io.LimitReader(r.Body, 4<<20))
	if err := dec.Decode(dst); err != nil {
		return fmt.Errorf("body JSON tidak valid: %v", err)
	}
	return nil
}

func queryInt(r *http.Request, key string, def int) int {
	v := strings.TrimSpace(r.URL.Query().Get(key))
	if v == "" {
		return def
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return def
	}
	return n
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

func withLogging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		if strings.HasPrefix(r.URL.Path, "/api/") {
			log.Printf("%s %s → %d (%s)", r.Method, r.URL.Path, rec.status, time.Since(start).Round(time.Millisecond))
		}
	})
}

func withRecovery(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if rec := recover(); rec != nil {
				log.Printf("panic: %v", rec)
				writeError(w, http.StatusInternalServerError, "terjadi kesalahan internal")
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

func (h *api) health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "service": "kenshi-api"})
}

func (h *api) onboardingSetup(w http.ResponseWriter, r *http.Request) {
	var body app.OnboardingSetupRequest
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	res, err := h.app.SetupOnboarding(r.Context(), body)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) uploadArtifact(w http.ResponseWriter, r *http.Request) {
	if ok, retrySec := h.uploadLimiter.allow(clientIP(r), 10, time.Minute); !ok {
		w.Header().Set("Retry-After", strconv.Itoa(retrySec))
		writeError(w, http.StatusTooManyRequests, "terlalu banyak unggahan file; coba lagi sebentar")
		return
	}
	docID := r.PathValue("id")
	r.Body = http.MaxBytesReader(w, r.Body, app.MaxArtifactBytes+(1<<20))
	if err := r.ParseMultipartForm(app.MaxArtifactBytes + (1 << 20)); err != nil {
		badRequest(w, fmt.Errorf("gagal membaca unggahan artefak: %v", err))
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		badRequest(w, fmt.Errorf("field 'file' wajib diisi"))
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, app.MaxArtifactBytes+1))
	if err != nil {
		badRequest(w, fmt.Errorf("gagal membaca file: %v", err))
		return
	}
	if len(data) > app.MaxArtifactBytes {
		badRequest(w, fmt.Errorf("ukuran file melebihi 5 MB"))
		return
	}
	rawMime := header.Header.Get("Content-Type")
	if rawMime == "" || rawMime == "application/octet-stream" {
		rawMime = http.DetectContentType(data)
	}
	doc, err := h.app.SaveArtifact(r.Context(), docID, header.Filename, rawMime, data)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, doc)
}

func (h *api) downloadArtifact(w http.ResponseWriter, r *http.Request) {
	docID := r.PathValue("id")
	art, err := h.app.LoadArtifact(r.Context(), docID)
	if err != nil {
		h.fail(w, err)
		return
	}
	if art.RedirectURL != "" {
		http.Redirect(w, r, art.RedirectURL, http.StatusFound)
		return
	}
	safeName := strings.NewReplacer("\"", "", "\r", "", "\n", "").Replace(art.Filename)
	w.Header().Set("Content-Type", art.Mime)
	w.Header().Set("Content-Disposition", fmt.Sprintf(`inline; filename="%s"`, safeName))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "SAMEORIGIN")
	if art.Mime != "application/pdf" {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	}
	w.Header().Set("Cache-Control", "private, max-age=3600")
	if art.SHA256 != "" {
		w.Header().Set("ETag", `"`+art.SHA256+`"`)
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(art.Data)
}

func (h *api) overview(w http.ResponseWriter, r *http.Request) {
	ov, err := h.app.Overview(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, ov)
}

func (h *api) company(w http.ResponseWriter, r *http.Request) {
	c, err := h.app.GetCompany(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, c)
}

func (h *api) updateCompany(w http.ResponseWriter, r *http.Request) {
	var body app.CompanyPatch
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	c, err := h.app.UpdateCompany(r.Context(), body)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, c)
}

func (h *api) cashAccounts(w http.ResponseWriter, r *http.Request) {
	accs, err := h.app.ListCashAccounts(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"accounts": accs})
}

func (h *api) createCashAccount(w http.ResponseWriter, r *http.Request) {
	var body app.OnboardingAccountInput
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	acc, err := h.app.CreateCashAccount(r.Context(), body)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, acc)
}

func (h *api) updateCashAccount(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		badRequest(w, fmt.Errorf("id akun kas/bank tidak valid"))
		return
	}
	var body app.CashAccountPatch
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	acc, err := h.app.UpdateCashAccount(r.Context(), id, body)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, acc)
}

func (h *api) accounts(w http.ResponseWriter, r *http.Request) {
	accs, err := h.app.Accounts(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"accounts": accs})
}

func (h *api) createAccount(w http.ResponseWriter, r *http.Request) {
	var body app.CreateAccountRequest
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	acc, err := h.app.CreateAccount(r.Context(), body)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, acc)
}

func (h *api) createManualJournal(w http.ResponseWriter, r *http.Request) {
	var body app.ManualJournalRequest
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	j, err := h.app.CreateManualJournal(r.Context(), body)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, j)
}

func (h *api) manualRequirements(w http.ResponseWriter, r *http.Request) {
	intent := strings.TrimSpace(r.URL.Query().Get("intent"))
	accountCode := strings.TrimSpace(r.URL.Query().Get("account_code"))
	rawAmount := strings.TrimSpace(r.URL.Query().Get("amount"))
	var amount int64
	if rawAmount != "" {
		n, err := strconv.ParseInt(rawAmount, 10, 64)
		if err != nil || n < 0 {
			badRequest(w, fmt.Errorf("nominal harus berupa angka bulat non-negatif"))
			return
		}
		amount = n
	}
	res, err := h.app.ManualRequirements(r.Context(), intent, accountCode, amount)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) createManualIntentJournal(w http.ResponseWriter, r *http.Request) {
	var body app.ManualIntentRequest
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	j, err := h.app.CreateManualIntentJournal(r.Context(), body)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, j)
}

func (h *api) uploadJournalEvidence(w http.ResponseWriter, r *http.Request) {
	if ok, retrySec := h.uploadLimiter.allow(clientIP(r), 10, time.Minute); !ok {
		w.Header().Set("Retry-After", strconv.Itoa(retrySec))
		writeError(w, http.StatusTooManyRequests, "terlalu banyak unggahan bukti; coba lagi sebentar")
		return
	}
	jID := r.PathValue("id")
	r.Body = http.MaxBytesReader(w, r.Body, app.MaxArtifactBytes+(1<<20))
	if err := r.ParseMultipartForm(app.MaxArtifactBytes + (1 << 20)); err != nil {
		badRequest(w, fmt.Errorf("gagal membaca unggahan bukti: %v", err))
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		badRequest(w, fmt.Errorf("field 'file' wajib diisi"))
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, app.MaxArtifactBytes+1))
	if err != nil {
		badRequest(w, fmt.Errorf("gagal membaca file bukti: %v", err))
		return
	}
	if len(data) > app.MaxArtifactBytes {
		badRequest(w, fmt.Errorf("ukuran file melebihi 5 MB"))
		return
	}
	rawMime := header.Header.Get("Content-Type")
	if rawMime == "" || rawMime == "application/octet-stream" {
		rawMime = http.DetectContentType(data)
	}
	docType := r.FormValue("doc_type")
	j, err := h.app.AttachJournalEvidence(r.Context(), jID, docType, header.Filename, rawMime, data)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, j)
}

const maxUploadBytes = 8 << 20

func (h *api) ingest(w http.ResponseWriter, r *http.Request) {
	ct := r.Header.Get("Content-Type")
	var filename, content string
	if strings.HasPrefix(ct, "multipart/form-data") {
		if err := r.ParseMultipartForm(maxUploadBytes); err != nil {
			badRequest(w, fmt.Errorf("gagal membaca form unggahan: %v", err))
			return
		}
		file, header, err := r.FormFile("file")
		if err != nil {
			badRequest(w, fmt.Errorf("field 'file' wajib diisi"))
			return
		}
		defer file.Close()
		data, err := io.ReadAll(io.LimitReader(file, maxUploadBytes+1))
		if err != nil {
			badRequest(w, fmt.Errorf("gagal membaca file: %v", err))
			return
		}
		if len(data) > maxUploadBytes {
			badRequest(w, fmt.Errorf("ukuran file melebihi 8 MB"))
			return
		}
		filename, content = header.Filename, string(data)
	} else {
		var body struct {
			Filename string `json:"filename"`
			Content  string `json:"content"`
		}
		if err := decodeJSON(r, &body); err != nil {
			badRequest(w, err)
			return
		}
		filename, content = body.Filename, body.Content
	}
	res, err := h.app.IngestDocument(r.Context(), filename, content)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, res)
}

func (h *api) documents(w http.ResponseWriter, r *http.Request) {
	docs, err := h.app.ListDocuments(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"documents": docs})
}

func (h *api) sourceItems(w http.ResponseWriter, r *http.Request) {
	items, err := h.app.ListSourceItems(r.Context(), queryInt(r, "limit", 200))
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *api) runAgent(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.RunAgent(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) journals(w http.ResponseWriter, r *http.Request) {
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	js, err := h.app.ListJournals(r.Context(), status)
	if err != nil {
		h.fail(w, err)
		return
	}
	if js == nil {
		js = []app.Journal{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"journals": js, "count": len(js)})
}

func (h *api) journal(w http.ResponseWriter, r *http.Request) {
	j, err := h.app.GetJournal(r.Context(), r.PathValue("id"))
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, j)
}

func (h *api) approve(w http.ResponseWriter, r *http.Request) {
	j, err := h.app.ApproveJournal(r.Context(), r.PathValue("id"))
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, j)
}

func (h *api) reject(w http.ResponseWriter, r *http.Request) {
	reason := ""
	if r.Body != nil {
		var body struct {
			Reason string `json:"reason"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err == nil {
			reason = body.Reason
		}
	}
	j, err := h.app.RejectJournal(r.Context(), r.PathValue("id"), reason)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, j)
}

func (h *api) reverse(w http.ResponseWriter, r *http.Request) {
	j, err := h.app.ReverseJournal(r.Context(), r.PathValue("id"))
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, j)
}

func (h *api) ledger(w http.ResponseWriter, r *http.Request) {
	rows, err := h.app.Ledger(r.Context(), queryInt(r, "limit", 300))
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lines": rows})
}

func (h *api) trialBalance(w http.ResponseWriter, r *http.Request) {
	tb, err := h.app.TrialBalance(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, tb)
}

func (h *api) incomeStatement(w http.ResponseWriter, r *http.Request) {
	months, err := h.app.MonthlyPL(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	if months == nil {
		months = []app.MonthPL{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"months": months})
}

func (h *api) taxReport(w http.ResponseWriter, r *http.Request) {
	rep, err := h.app.TaxReport(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, rep)
}

func (h *api) audit(w http.ResponseWriter, r *http.Request) {
	events, err := h.app.AuditEvents(r.Context(), queryInt(r, "limit", 100))
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"events": events})
}

func (h *api) ask(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Question string         `json:"question"`
		Context  app.AskContext `json:"context"`
	}
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	res, err := h.app.AskWithContext(r.Context(), body.Question, body.Context)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) seed(w http.ResponseWriter, r *http.Request) {
	s, err := h.app.SeedDemo(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, s)
}
