package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"kenshi/internal/app"
	"kenshi/internal/reportpdf"
)

var safeFilenameRE = regexp.MustCompile(`[^a-zA-Z0-9_-]+`)

// decodeOptionalJSON decodes a JSON body when present; an empty body is valid
// for POST actions that carry no payload (draft, close period).
func decodeOptionalJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
	if err := dec.Decode(dst); err != nil {
		if errors.Is(err, io.EOF) {
			return nil
		}
		return fmt.Errorf("body JSON tidak valid: %v", err)
	}
	return nil
}

func (h *api) complianceOverview(w http.ResponseWriter, r *http.Request) {
	ov, err := h.app.ComplianceOverview(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, ov)
}

func (h *api) complianceStatements(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.ComplianceStatements(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceTax(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.ComplianceTax(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceDisclosures(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.ComplianceDisclosures(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) compliancePolicies(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.CompliancePolicies(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceMapping(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.ComplianceMapping(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceTransition(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.ComplianceTransition(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceProfilePatch(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Framework         *string `json:"framework"`
		Purpose           *string `json:"purpose"`
		YearEnd           *string `json:"year_end"`
		TransitionDate    *string `json:"transition_date"`
		Preparer          *string `json:"preparer"`
		Approver          *string `json:"approver"`
		FirstTimeAdoption *bool   `json:"first_time_adoption"`
	}
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	res, err := h.app.UpdateComplianceProfile(r.Context(), app.ComplianceProfilePatch{
		Framework: body.Framework, Purpose: body.Purpose, YearEnd: body.YearEnd, TransitionDate: body.TransitionDate,
		Preparer: body.Preparer, Approver: body.Approver, FirstTimeAdoption: body.FirstTimeAdoption,
	})
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) compliancePolicyUpdate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Value string `json:"value"`
	}
	if err := decodeJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	res, err := h.app.UpdateAccountingPolicy(r.Context(), r.PathValue("id"), body.Value)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceDisclosureDraft(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.DraftDisclosure(r.Context(), r.PathValue("id"))
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceDisclosureConfirm(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Text *string `json:"text"`
	}
	if err := decodeOptionalJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	res, err := h.app.ConfirmDisclosure(r.Context(), r.PathValue("id"), body.Text)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceDisclosureNotApplicable(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Reason string `json:"reason"`
	}
	if err := decodeOptionalJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	res, err := h.app.MarkDisclosureNotApplicable(r.Context(), r.PathValue("id"), body.Reason)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) compliancePeriodClose(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.CloseCompliancePeriod(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) compliancePeriodRollover(w http.ResponseWriter, r *http.Request) {
	res, err := h.app.RolloverCompliancePeriod(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) compliancePeriodReopen(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Reason string `json:"reason"`
	}
	if err := decodeOptionalJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	res, err := h.app.ReopenCompliancePeriod(r.Context(), body.Reason)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceTransitionStep(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID   string `json:"id"`
		Done bool   `json:"done"`
	}
	if err := decodeOptionalJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	res, err := h.app.SetTransitionStep(r.Context(), body.ID, body.Done)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) complianceAsk(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Question string `json:"question"`
	}
	if err := decodeOptionalJSON(r, &body); err != nil {
		badRequest(w, err)
		return
	}
	if body.Question == "" {
		h.fail(w, fmt.Errorf("%w: pertanyaan wajib diisi.", app.ErrInvalid))
		return
	}
	res, err := h.app.AskComplianceReport(r.Context(), body.Question)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *api) exportReportPDF(w http.ResponseWriter, r *http.Request) {
	if ok, retryAfter := h.uploadLimiter.allow(clientIP(r), 10, time.Minute); !ok {
		w.Header().Set("Retry-After", fmt.Sprintf("%d", retryAfter))
		writeError(w, http.StatusTooManyRequests, "terlalu banyak permintaan ekspor, coba sebentar lagi")
		return
	}
	payload, periodKey, err := h.app.ExportReportPayload(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	safePeriod := safeFilenameRE.ReplaceAllString(strings.TrimSpace(periodKey), "-")
	if safePeriod == "" {
		safePeriod = "terbaru"
	}

	if r.URL.Query().Get("format") == "typ" {
		src, err := reportpdf.RenderTypstSource(payload)
		if err != nil {
			h.fail(w, err)
			return
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="laporan-keuangan-%s.typ"`, safePeriod))
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(src))
		return
	}

	pdfBytes, err := reportpdf.RenderPDF(r.Context(), payload)
	if errors.Is(err, reportpdf.ErrUnavailable) {
		writeError(w, http.StatusServiceUnavailable, "Ekspor PDF belum tersedia di server ini (binary typst tidak terpasang).")
		return
	}
	if err != nil {
		h.fail(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="laporan-keuangan-%s.pdf"`, safePeriod))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(pdfBytes)
}
