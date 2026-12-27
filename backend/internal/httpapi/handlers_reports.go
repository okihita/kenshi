package httpapi

import (
	"net/http"

	"kenshi/internal/app"
)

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
