package httpapi

import (
	"fmt"
	"net/http"

	"kenshi/internal/app"
)

func (h *api) updateDraft(w http.ResponseWriter, r *http.Request) {
	var body app.UpdateDraftRequest
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	res, err := h.app.UpdateDraftJournal(r.Context(), r.PathValue("id"), body)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) duplicateJournal(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.DuplicateJournal(r.Context(), r.PathValue("id"))
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, res)
}

func (h *api) approveBatch(w http.ResponseWriter, r *http.Request) {
	var body app.BatchApproveRequest
	if err := decodeOptionalJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	if body.MinConfidence == 0 {
		body.MinConfidence = 0.95
	}
	res, err := h.app.BatchApproveDrafts(r.Context(), body.MinConfidence)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) reconciliation(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.Reconciliation(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) exportCSV(w http.ResponseWriter, r *http.Request) {
	kind := r.URL.Query().Get("kind")
	data, filename, err := h.app.ExportCSV(r.Context(), kind)
	if err != nil {
		h.fail(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}
