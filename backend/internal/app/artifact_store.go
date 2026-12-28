package app

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// ArtifactStore abstracts binary document persistence behind two methods so
// GCS, local disk, and in-memory test fakes are interchangeable.
type ArtifactStore interface {
	Put(ctx context.Context, objectName, mime string, data []byte) error
	Get(ctx context.Context, objectName string) ([]byte, error)
}

type localArtifactStore struct {
	baseDir string
}

func (s localArtifactStore) resolvePath(objectName string) string {
	// objectName is "artifacts/<docID><ext>". Keep compatibility with existing
	// local layout "<baseDir>/artifacts/<docID><ext>".
	return filepath.Join(s.baseDir, filepath.FromSlash(strings.TrimPrefix(objectName, "/")))
}

func (s localArtifactStore) Put(_ context.Context, objectName, _ string, data []byte) error {
	target := s.resolvePath(objectName)
	if err := os.MkdirAll(filepath.Dir(target), 0o750); err != nil {
		return fmt.Errorf("buat direktori artefak: %w", err)
	}
	if err := os.WriteFile(target, data, 0o640); err != nil {
		return fmt.Errorf("tulis artefak: %w", err)
	}
	return nil
}

func (s localArtifactStore) Get(_ context.Context, objectName string) ([]byte, error) {
	data, err := os.ReadFile(s.resolvePath(objectName))
	if errors.Is(err, os.ErrNotExist) {
		return nil, fmt.Errorf("%w: file asli %s tidak ditemukan", ErrNotFound, filepath.Base(objectName))
	}
	if err != nil {
		return nil, err
	}
	return data, nil
}

type gcsArtifactStore struct {
	bucket string
}

func (s gcsArtifactStore) Put(ctx context.Context, objectName, mime string, data []byte) error {
	if err := putGCSObject(ctx, s.bucket, objectName, mime, data); err != nil {
		return fmt.Errorf("simpan artefak GCS: %w", err)
	}
	return nil
}

func (s gcsArtifactStore) Get(ctx context.Context, objectName string) ([]byte, error) {
	return getGCSObject(ctx, s.bucket, objectName)
}

func defaultArtifactStore() ArtifactStore {
	if b := gcsBucket(); b != "" {
		return gcsArtifactStore{bucket: b}
	}
	return localArtifactStore{baseDir: artifactDir()}
}
