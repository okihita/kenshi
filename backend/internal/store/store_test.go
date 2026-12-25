package store

import (
	"testing"

	"kenshi/internal/testdb"
)

func TestOpenCreatesSchemaAndIsIdempotent(t *testing.T) {
	dsn := testdb.DSN(t)
	db, err := Open(dsn)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	var n int
	if err := db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'journals'`).Scan(&n); err != nil {
		t.Fatalf("query: %v", err)
	}
	if n != 1 {
		t.Fatalf("journals table missing")
	}
	db.Close()

	// Opening the same database again must not fail (CREATE TABLE IF NOT EXISTS).
	db2, err := Open(dsn)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	defer db2.Close()
}
