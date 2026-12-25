package app

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var validDocIDRE = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`)

// MaxArtifactBytes bounds uploaded binary artifacts (5 MB).
const MaxArtifactBytes = 5 << 20

var allowedArtifactMimes = map[string]string{
	"application/pdf":                                                       ".pdf",
	"image/jpeg":                                                            ".jpg",
	"image/png":                                                             ".png",
	"image/webp":                                                            ".webp",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":       ".xlsx",
}

// AllowedArtifactMime reports whether mime is a safe, previewable document format.
func AllowedArtifactMime(mime string) bool {
	mime = strings.ToLower(strings.TrimSpace(strings.Split(mime, ";")[0]))
	_, ok := allowedArtifactMimes[mime]
	return ok
}

func normalizeMime(mime, filename string) string {
	mime = strings.ToLower(strings.TrimSpace(strings.Split(mime, ";")[0]))
	if AllowedArtifactMime(mime) {
		return mime
	}
	switch strings.ToLower(filepath.Ext(filename)) {
	case ".pdf":
		return "application/pdf"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".docx":
		return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	case ".xlsx":
		return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	}
	return mime
}

type seedArtifactMeta struct {
	OldFilename string
	NewFilename string
	URL         string
	Mime        string
	SHA256      string
}

var seedArtifacts = []seedArtifactMeta{
	{"mutasi-bca-okt-2026.csv", "mutasi-bca-okt-2026.pdf", "/samples/seed/mutasi-bca-okt-2026.pdf", "application/pdf", "5ce133cbeeecf2f2c4675f35ac25aa23aa99465213bceffc9a765a9cdb6d79dd"},
	{"mutasi-bca-nov-2026.csv", "mutasi-bca-nov-2026.pdf", "/samples/seed/mutasi-bca-nov-2026.pdf", "application/pdf", "04350ea1393d8e3adbe64b98544c46b6facb17731f96383effcff63cb55928d6"},
	{"invoice-biji-kopi-1127.txt", "invoice-biji-kopi-1127.pdf", "/samples/seed/invoice-biji-kopi-1127.pdf", "application/pdf", "2dcf587a6760e1f0d7fe95165cb1c136a61a27e9b5288f1556a1452f3df0b0f7"},
	{"invoice-biji-kopi-1142.txt", "invoice-biji-kopi-1142.pdf", "/samples/seed/invoice-biji-kopi-1142.pdf", "application/pdf", "c2bbf0ebb84150a0ad5a64f46529792521fa1abb6f6569f47147ca29e99dd717"},
	{"invoice-susu-2210.txt", "nota-susu-2210.jpg", "/samples/seed/nota-susu-2210.jpg", "image/jpeg", "c9cc7230cd3e24d1ac4ff0ba62e5996cb94cb66aed4e6f53b4200461162d8b55"},
	{"invoice-susu-2211.txt", "nota-susu-2211.jpg", "/samples/seed/nota-susu-2211.jpg", "image/jpeg", "518cdc59829ac6b86c3de7813bc5d13b201a513c6b787f9662ffb92807f1ede0"},
	{"faktur-kopi-kantor-1001.txt", "faktur-kopi-kantor-1001.pdf", "/samples/seed/faktur-kopi-kantor-1001.pdf", "application/pdf", "9adaf1934adf6c88576b2465dd787c5802403e726b180293960c939aad34cb38"},
	{"faktur-kopi-kantor-1012.txt", "faktur-kopi-kantor-1012.pdf", "/samples/seed/faktur-kopi-kantor-1012.pdf", "application/pdf", "d891555fd93747637704be9c367de16071686d4e92bdbdf11ea1f016fed888a8"},
	{"tagihan-kemas-nusantara.txt", "tagihan-kemas-nusantara.docx", "/samples/seed/tagihan-kemas-nusantara.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "f799b960e1729e5f5787ac93526227e9f9b8ebb7b07395e97cc5619f6c601218"},
}

func seedMetaFor(filename string) (seedArtifactMeta, bool) {
	for _, m := range seedArtifacts {
		if m.NewFilename == filename || m.OldFilename == filename {
			return m, true
		}
	}
	return seedArtifactMeta{}, false
}

// BackfillSeedArtifacts idempotently upgrades legacy seeded .csv/.txt document
// rows in PostgreSQL to realistic .pdf/.jpg/.docx names and links them to the
// generated static artifacts under /samples/seed/.
func (a *App) BackfillSeedArtifacts(ctx context.Context) error {
	for _, m := range seedArtifacts {
		if _, err := a.db.ExecContext(ctx,
			`UPDATE documents
			 SET filename = $1, artifact_url = $2, artifact_mime = $3, artifact_sha256 = $4
			 WHERE (filename = $5 OR filename = $1)
			   AND (artifact_url = '' OR filename = $5)`,
			m.NewFilename, m.URL, m.Mime, m.SHA256, m.OldFilename); err != nil {
			return fmt.Errorf("backfill artifact %s: %w", m.NewFilename, err)
		}
	}
	return nil
}

func artifactDir() string {
	if d := strings.TrimSpace(os.Getenv("KENSHI_ARTIFACT_DIR")); d != "" {
		return d
	}
	return filepath.Join(os.TempDir(), "kenshi-artifacts")
}

func gcsBucket() string {
	return strings.TrimSpace(os.Getenv("KENSHI_GCS_BUCKET"))
}

func gcsAccessToken(ctx context.Context) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		"http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Metadata-Flavor", "Google")
	c := &http.Client{Timeout: 5 * time.Second}
	resp, err := c.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("metadata token status %d", resp.StatusCode)
	}
	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&tok); err != nil {
		return "", err
	}
	if tok.AccessToken == "" {
		return "", errors.New("metadata token kosong")
	}
	return tok.AccessToken, nil
}

func putGCSObject(ctx context.Context, bucket, objectName, mime string, data []byte) error {
	tok, err := gcsAccessToken(ctx)
	if err != nil {
		return err
	}
	endpoint := fmt.Sprintf("https://storage.googleapis.com/upload/storage/v1/b/%s/o?uploadType=media&name=%s",
		url.PathEscape(bucket), url.QueryEscape(objectName))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", mime)
	c := &http.Client{Timeout: 20 * time.Second}
	resp, err := c.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("gcs upload failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

func getGCSObject(ctx context.Context, bucket, objectName string) ([]byte, error) {
	tok, err := gcsAccessToken(ctx)
	if err != nil {
		return nil, err
	}
	endpoint := fmt.Sprintf("https://storage.googleapis.com/storage/v1/b/%s/o/%s?alt=media",
		url.PathEscape(bucket), url.PathEscape(objectName))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	c := &http.Client{Timeout: 20 * time.Second}
	resp, err := c.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, ErrNotFound
	}
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("gcs download failed (%d)", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, MaxArtifactBytes+1))
}

func validateMagicBytes(mime string, data []byte) bool {
	switch mime {
	case "application/pdf":
		return bytes.HasPrefix(data, []byte("%PDF-"))
	case "image/jpeg":
		return len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF
	case "image/png":
		return bytes.HasPrefix(data, []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A})
	case "image/webp":
		return len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP"
	case "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
		return len(data) >= 4 && data[0] == 'P' && data[1] == 'K' && data[2] == 0x03 && data[3] == 0x04
	default:
		return false
	}
}

func objectNameFor(docID, mime string) string {
	ext := allowedArtifactMimes[mime]
	return "artifacts/" + docID + ext
}

// SaveArtifact stores a validated binary artifact for an existing document
// (GCS when KENSHI_GCS_BUCKET is set, otherwise local filesystem fallback) and
// records its URL, MIME type and SHA-256 checksum on the document row.
func (a *App) SaveArtifact(ctx context.Context, docID, filename, rawMime string, data []byte) (Document, error) {
	if !validDocIDRE.MatchString(docID) {
		return Document{}, fmt.Errorf("%w: id dokumen tidak valid", ErrInvalid)
	}
	if len(data) == 0 {
		return Document{}, fmt.Errorf("%w: file dokumen kosong", ErrInvalid)
	}
	if len(data) > MaxArtifactBytes {
		return Document{}, fmt.Errorf("%w: ukuran file melebihi 5 MB", ErrInvalid)
	}
	mime := normalizeMime(rawMime, filename)
	if !AllowedArtifactMime(mime) {
		return Document{}, fmt.Errorf("%w: format file tidak didukung untuk pratinjau", ErrInvalid)
	}
	if !validateMagicBytes(mime, data) {
		return Document{}, fmt.Errorf("%w: isi file tidak cocok dengan format %s", ErrInvalid, mime)
	}
	// Verify document exists before persisting bytes.
	var doc Document
	err := a.db.QueryRowContext(ctx,
		`SELECT id, kind, filename, uploaded_at, item_count, artifact_url, artifact_mime, artifact_sha256 FROM documents WHERE id = $1`,
		docID).Scan(&doc.ID, &doc.Kind, &doc.Filename, &doc.UploadedAt, &doc.ItemCount, &doc.ArtifactURL, &doc.ArtifactMime, &doc.ArtifactSHA256)
	if errors.Is(err, sql.ErrNoRows) {
		return Document{}, fmt.Errorf("%w: dokumen %s", ErrNotFound, docID)
	}
	if err != nil {
		return Document{}, err
	}

	sum := sha256.Sum256(data)
	shaHex := hex.EncodeToString(sum[:])
	obj := objectNameFor(docID, mime)
	if b := gcsBucket(); b != "" {
		if err := putGCSObject(ctx, b, obj, mime, data); err != nil {
			return Document{}, fmt.Errorf("simpan artefak GCS: %w", err)
		}
	} else {
		dir := filepath.Join(artifactDir(), "artifacts")
		if err := os.MkdirAll(dir, 0o750); err != nil {
			return Document{}, fmt.Errorf("buat direktori artefak: %w", err)
		}
		ext := allowedArtifactMimes[mime]
		if err := os.WriteFile(filepath.Join(dir, docID+ext), data, 0o640); err != nil {
			return Document{}, fmt.Errorf("tulis artefak: %w", err)
		}
	}

	artURL := "/api/documents/" + docID + "/artifact"
	if _, err := a.db.ExecContext(ctx,
		`UPDATE documents SET artifact_url = $1, artifact_mime = $2, artifact_sha256 = $3 WHERE id = $4`,
		artURL, mime, shaHex, docID); err != nil {
		return Document{}, err
	}
	doc.ArtifactURL = artURL
	doc.ArtifactMime = mime
	doc.ArtifactSHA256 = shaHex
	return doc, nil
}

// ArtifactPayload holds a resolved artifact either as a static redirect URL
// (for seeded demo files under /samples/seed/) or raw bytes.
type ArtifactPayload struct {
	Filename    string
	Mime        string
	SHA256      string
	RedirectURL string
	Data        []byte
}

// LoadArtifact resolves the original binary document for docID.
func (a *App) LoadArtifact(ctx context.Context, docID string) (ArtifactPayload, error) {
	if !validDocIDRE.MatchString(docID) {
		return ArtifactPayload{}, fmt.Errorf("%w: id dokumen tidak valid", ErrInvalid)
	}
	var filename, artURL, mime, sha string
	err := a.db.QueryRowContext(ctx,
		`SELECT filename, artifact_url, artifact_mime, artifact_sha256 FROM documents WHERE id = $1`,
		docID).Scan(&filename, &artURL, &mime, &sha)
	if errors.Is(err, sql.ErrNoRows) {
		return ArtifactPayload{}, fmt.Errorf("%w: dokumen %s", ErrNotFound, docID)
	}
	if err != nil {
		return ArtifactPayload{}, err
	}
	if artURL == "" || mime == "" {
		return ArtifactPayload{}, fmt.Errorf("%w: dokumen %s tidak memiliki file asli", ErrNotFound, docID)
	}
	if strings.HasPrefix(artURL, "/samples/seed/") {
		return ArtifactPayload{Filename: filename, Mime: mime, SHA256: sha, RedirectURL: artURL}, nil
	}
	obj := objectNameFor(docID, mime)
	if b := gcsBucket(); b != "" {
		data, err := getGCSObject(ctx, b, obj)
		if err != nil {
			return ArtifactPayload{}, err
		}
		return ArtifactPayload{Filename: filename, Mime: mime, SHA256: sha, Data: data}, nil
	}
	ext := allowedArtifactMimes[mime]
	data, err := os.ReadFile(filepath.Join(artifactDir(), "artifacts", docID+ext))
	if errors.Is(err, os.ErrNotExist) {
		return ArtifactPayload{}, fmt.Errorf("%w: file asli %s tidak ditemukan", ErrNotFound, docID)
	}
	if err != nil {
		return ArtifactPayload{}, err
	}
	return ArtifactPayload{Filename: filename, Mime: mime, SHA256: sha, Data: data}, nil
}
