package httpapi

import (
	"net/http"

	"kenshi/internal/app"
)

func (h *api) counterparties(w http.ResponseWriter, r *http.Request) {
	list, err := h.app.ListCounterparties(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"counterparties": list, "count": len(list)})
}

func (h *api) createCounterparty(w http.ResponseWriter, r *http.Request) {
	var in app.CounterpartyInput
	if err := decodeJSON(r, &in); err != nil {
		badRequest(w, err)
		return
	}
	cp, err := h.app.CreateCounterparty(r.Context(), in)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, cp)
}

func (h *api) updateCounterparty(w http.ResponseWriter, r *http.Request) {
	var patch app.CounterpartyPatch
	if err := decodeJSON(r, &patch); err != nil {
		badRequest(w, err)
		return
	}
	cp, err := h.app.UpdateCounterparty(r.Context(), r.PathValue("id"), patch)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, cp)
}

func (h *api) deleteCounterparty(w http.ResponseWriter, r *http.Request) {
	if err := h.app.DeleteCounterparty(r.Context(), r.PathValue("id")); err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true, "id": r.PathValue("id")})
}
