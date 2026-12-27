// Package httpapi exposes the Kenshi service over JSON/HTTP.
package httpapi

import (
	"net/http"

	"kenshi/internal/app"
)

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
	mux.HandleFunc("GET /api/counterparties", h.counterparties)
	mux.HandleFunc("POST /api/counterparties", h.createCounterparty)
	mux.HandleFunc("PATCH /api/counterparties/{id}", h.updateCounterparty)
	mux.HandleFunc("DELETE /api/counterparties/{id}", h.deleteCounterparty)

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

func (h *api) health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "service": "kenshi-api"})
}

func (h *api) seed(w http.ResponseWriter, r *http.Request) {
	s, err := h.app.SeedDemo(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, s)
}
