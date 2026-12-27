package httpapi

import (
	"fmt"
	"net/http"
	"strconv"

	"kenshi/internal/app"
)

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
