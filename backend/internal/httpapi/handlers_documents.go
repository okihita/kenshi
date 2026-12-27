package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"kenshi/internal/app"
)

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
