// Package testdb provisions isolated PostgreSQL schemas for tests. Tests run
// against a disposable local PostgreSQL (see scripts/test-go.sh) or any
// KENSHI_TEST_DATABASE_URL connection; each test gets its own schema and drops
// it on cleanup so tests never see each other's rows.
package testdb

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"sync/atomic"
	"testing"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

// DefaultTestDSN matches scripts/test-go.sh (docker postgres on :55432).
const DefaultTestDSN = "postgres://kenshi:kenshi@127.0.0.1:55432/kenshi_test?sslmode=disable"

var seq atomic.Uint64

func baseDSN() string {
	if v := os.Getenv("KENSHI_TEST_DATABASE_URL"); v != "" {
		return v
	}
	return DefaultTestDSN
}

// DSN creates a fresh schema and returns a connection string whose sessions
// use that schema via PostgreSQL's options parameter. The schema is dropped
// when the test finishes.
func DSN(t testing.TB) string {
	t.Helper()
	base := baseDSN()
	schema := fmt.Sprintf("test_%d_%d", os.Getpid(), seq.Add(1))

	admin, err := sql.Open("pgx", base)
	if err != nil {
		t.Fatalf("testdb: open admin: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if _, err := admin.ExecContext(ctx,
		fmt.Sprintf("DROP SCHEMA IF EXISTS %[1]s CASCADE; CREATE SCHEMA %[1]s", schema)); err != nil {
		admin.Close()
		t.Fatalf("testdb: create schema %s: %v (is PostgreSQL running? KENSHI_TEST_DATABASE_URL=%q; run scripts/test-go.sh or make test-db-up)", schema, err, maskDSN(base))
	}
	admin.Close()

	u, err := url.Parse(base)
	if err != nil {
		t.Fatalf("testdb: parse dsn: %v", err)
	}
	q := u.Query()
	opts := q.Get("options")
	if opts != "" {
		opts += " "
	}
	q.Set("options", opts+"-csearch_path="+schema)
	u.RawQuery = q.Encode()

	t.Cleanup(func() {
		db, err := sql.Open("pgx", base)
		if err != nil {
			return
		}
		defer db.Close()
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		_, _ = db.ExecContext(ctx, "DROP SCHEMA IF EXISTS "+schema+" CASCADE")
	})
	return u.String()
}

func maskDSN(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return "<invalid>"
	}
	return fmt.Sprintf("%s@%s%s", u.User.Username(), u.Host, u.Path)
}
