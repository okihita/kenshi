package httpapi

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"kenshi/internal/app"
)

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
