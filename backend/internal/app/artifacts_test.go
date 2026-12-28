package app

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"path/filepath"
	"testing"
)

func TestArtifactsSaveLoadAndRejectUnsafeMime(t *testing.T) {
	t.Setenv("KENSHI_GCS_BUCKET", "")
	t.Setenv("KENSHI_ARTIFACT_DIR", filepath.Join(t.TempDir(), "artifacts"))

	ctx := context.Background()
	a := newTestApp(t)
	res, err := a.IngestDocument(ctx, "tagihan-test.pdf", "vendor: CV Test\ninvoice_no: INV-1\ndate: 2026-12-01\ntotal: Rp 500.000\ndescription: Kertas\n")
	if err != nil {
		t.Fatalf("ingest: %v", err)
	}

	// Reject SVG/HTML (XSS risk) and spoofed Content-Type headers (magic bytes mismatch).
	if _, err := a.SaveArtifact(ctx, res.Document.ID, "evil.svg", "image/svg+xml", []byte("<svg onload=alert(1)>")); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid for svg, got %v", err)
	}
	if _, err := a.SaveArtifact(ctx, res.Document.ID, "evil.html", "text/html", []byte("<script>alert(1)</script>")); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid for html, got %v", err)
	}
	if _, err := a.SaveArtifact(ctx, res.Document.ID, "spoof.pdf", "application/pdf", []byte("<html><script>alert(1)</script></html>")); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid for spoofed HTML claiming application/pdf, got %v", err)
	}
	if !validateMagicBytes("image/jpeg", []byte{0xFF, 0xD8, 0xFF, 0xE0}) {
		t.Fatal("expected valid JPEG magic bytes")
	}
	if !validateMagicBytes("application/vnd.openxmlformats-officedocument.wordprocessingml.document", []byte{'P', 'K', 0x03, 0x04, 0x14}) {
		t.Fatal("expected valid DOCX/ZIP magic bytes")
	}

	pdfBytes := []byte("%PDF-1.4\n%kenshi-test\n")
	wantSum := sha256.Sum256(pdfBytes)
	wantHex := hex.EncodeToString(wantSum[:])

	updated, err := a.SaveArtifact(ctx, res.Document.ID, "tagihan-test.pdf", "application/pdf", pdfBytes)
	if err != nil {
		t.Fatalf("SaveArtifact: %v", err)
	}
	if updated.ArtifactSHA256 != wantHex {
		t.Fatalf("sha mismatch: got %s want %s", updated.ArtifactSHA256, wantHex)
	}
	if updated.ArtifactURL != "/api/documents/"+res.Document.ID+"/artifact" {
		t.Fatalf("unexpected artifact_url: %s", updated.ArtifactURL)
	}

	loaded, err := a.LoadArtifact(ctx, res.Document.ID)
	if err != nil {
		t.Fatalf("LoadArtifact: %v", err)
	}
	if !bytes.Equal(loaded.Data, pdfBytes) || loaded.Mime != "application/pdf" || loaded.SHA256 != wantHex {
		t.Fatalf("loaded artifact mismatch: mime=%s sha=%s len=%d", loaded.Mime, loaded.SHA256, len(loaded.Data))
	}
}

func TestBackfillSeedArtifactsUpgradesLegacyRows(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.db.ExecContext(ctx,
		`INSERT INTO documents (id, kind, filename, content, uploaded_at, item_count) VALUES ('DOC-LEGACY1', 'invoice', 'tagihan-kemas-nusantara.txt', 'vendor: CV Kemas Nusantara', '2026-11-28T00:00:00Z', 1)`); err != nil {
		t.Fatalf("insert legacy row: %v", err)
	}
	if err := a.BackfillSeedArtifacts(ctx); err != nil {
		t.Fatalf("BackfillSeedArtifacts: %v", err)
	}
	var filename, url, mime string
	if err := a.db.QueryRowContext(ctx, `SELECT filename, artifact_url, artifact_mime FROM documents WHERE id = 'DOC-LEGACY1'`).Scan(&filename, &url, &mime); err != nil {
		t.Fatalf("query backfilled row: %v", err)
	}
	if filename != "tagihan-kemas-nusantara.docx" || url != "/samples/seed/tagihan-kemas-nusantara.docx" || mime == "" {
		t.Fatalf("unexpected backfill result: filename=%s url=%s mime=%s", filename, url, mime)
	}
}

func TestLocalArtifactStoreRoundTrip(t *testing.T) {
	s := localArtifactStore{baseDir: t.TempDir()}
	ctx := context.Background()
	want := []byte("%PDF-1.4 sample")
	if err := s.Put(ctx, "artifacts/DOC-1.pdf", "application/pdf", want); err != nil {
		t.Fatalf("Put failed: %v", err)
	}
	got, err := s.Get(ctx, "artifacts/DOC-1.pdf")
	if err != nil {
		t.Fatalf("Get failed: %v", err)
	}
	if string(got) != string(want) {
		t.Fatalf("got %q, want %q", got, want)
	}
	if _, err := s.Get(ctx, "artifacts/MISSING.pdf"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}
