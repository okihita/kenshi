// Package store opens the SQLite database and owns its schema.
package store

import (
	"database/sql"
	"fmt"
	"strings"

	_ "modernc.org/sqlite"
)

const DefaultDBPath = "kenshi.db"

var migrations = []string{
	`CREATE TABLE IF NOT EXISTS company (
		id INTEGER PRIMARY KEY CHECK (id = 1),
		name TEXT NOT NULL,
		currency TEXT NOT NULL DEFAULT 'IDR',
		approval_limit INTEGER NOT NULL DEFAULT 1000000,
		auto_post_confidence REAL NOT NULL DEFAULT 0.90,
		created_at TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS accounts (
		code TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		type TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS documents (
		id TEXT PRIMARY KEY,
		kind TEXT NOT NULL,
		filename TEXT NOT NULL,
		content TEXT NOT NULL DEFAULT '',
		uploaded_at TEXT NOT NULL,
		item_count INTEGER NOT NULL DEFAULT 0
	)`,
	`CREATE TABLE IF NOT EXISTS source_items (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
		kind TEXT NOT NULL DEFAULT 'bank',
		date TEXT NOT NULL,
		description TEXT NOT NULL,
		counterparty TEXT NOT NULL DEFAULT '',
		reference TEXT NOT NULL DEFAULT '',
		amount INTEGER NOT NULL,
		tax_amount INTEGER NOT NULL DEFAULT 0,
		direction TEXT NOT NULL CHECK (direction IN ('in','out')),
		raw TEXT NOT NULL DEFAULT '',
		processed INTEGER NOT NULL DEFAULT 0,
		match_status TEXT NOT NULL DEFAULT '',
		journal_id TEXT NOT NULL DEFAULT ''
	)`,
	`CREATE INDEX IF NOT EXISTS idx_source_items_pending ON source_items(processed, date, id)`,
	`CREATE TABLE IF NOT EXISTS journals (
		id TEXT PRIMARY KEY,
		seq INTEGER NOT NULL UNIQUE,
		date TEXT NOT NULL,
		description TEXT NOT NULL,
		status TEXT NOT NULL CHECK (status IN ('draft','posted','rejected','reversed')),
		confidence REAL NOT NULL DEFAULT 0,
		reasoning TEXT NOT NULL DEFAULT '',
		auto_posted INTEGER NOT NULL DEFAULT 0,
		source_item_id INTEGER,
		created_at TEXT NOT NULL,
		posted_at TEXT,
		rejected_at TEXT,
		reject_reason TEXT NOT NULL DEFAULT '',
		reverse_of TEXT,
		reversed_by TEXT
	)`,
	`CREATE TABLE IF NOT EXISTS journal_lines (
		journal_id TEXT NOT NULL REFERENCES journals(id) ON DELETE CASCADE,
		line_no INTEGER NOT NULL,
		account_code TEXT NOT NULL,
		debit INTEGER NOT NULL DEFAULT 0,
		credit INTEGER NOT NULL DEFAULT 0,
		memo TEXT NOT NULL DEFAULT '',
		PRIMARY KEY (journal_id, line_no)
	)`,
	`CREATE TABLE IF NOT EXISTS journal_sources (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		journal_id TEXT NOT NULL REFERENCES journals(id) ON DELETE CASCADE,
		document_id TEXT NOT NULL,
		quote TEXT NOT NULL DEFAULT ''
	)`,
	`CREATE INDEX IF NOT EXISTS idx_journal_sources_journal ON journal_sources(journal_id)`,
	`CREATE TABLE IF NOT EXISTS ledger_lines (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		journal_id TEXT NOT NULL,
		account_code TEXT NOT NULL,
		debit INTEGER NOT NULL DEFAULT 0,
		credit INTEGER NOT NULL DEFAULT 0,
		posted_at TEXT NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS idx_ledger_lines_account ON ledger_lines(account_code)`,
	`CREATE TABLE IF NOT EXISTS audit_events (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		at TEXT NOT NULL,
		actor TEXT NOT NULL DEFAULT 'system',
		action TEXT NOT NULL,
		entity TEXT NOT NULL,
		entity_id TEXT NOT NULL,
		summary TEXT NOT NULL,
		detail TEXT NOT NULL DEFAULT '{}'
	)`,
	`CREATE TABLE IF NOT EXISTS compliance_state (
		id INTEGER PRIMARY KEY CHECK (id = 1),
		data TEXT NOT NULL,
		updated_at TEXT NOT NULL
	)`,
}

// Open opens (and creates if needed) the SQLite database at path and applies
// the schema. Connections are serialized (MaxOpenConns=1) so every
// transaction sees a single consistent writer, which is all a single-tenant
// demo needs and avoids SQLITE_BUSY surprises.
func Open(path string) (*sql.DB, error) {
	dsn := path
	if !strings.HasPrefix(path, "file:") {
		dsn = "file:" + path
	}
	sep := "?"
	if strings.Contains(dsn, "?") {
		sep = "&"
	}
	dsn += sep + "_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)"

	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	db.SetMaxOpenConns(1)
	for _, m := range migrations {
		if _, err := db.Exec(m); err != nil {
			db.Close()
			return nil, fmt.Errorf("migrate: %w", err)
		}
	}
	return db, nil
}
