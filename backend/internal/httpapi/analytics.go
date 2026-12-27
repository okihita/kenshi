package httpapi

import "net/http"

func (h *api) agingReport(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.AgingReport(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) expenseBreakdown(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.ExpenseBreakdown(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}
