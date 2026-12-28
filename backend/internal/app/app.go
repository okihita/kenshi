// Package app wires the agent and ledger to storage: ingestion, the agent
// run, approval/rejection, posting, the 24-hour undo, reports and the demo
// seed. All money is integer rupiah; posted ledger lines are append-only.
package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"kenshi/internal/agent"
	"kenshi/internal/ledger"
	"kenshi/internal/store"
)

const (
	// DefaultCompanyName is used until the demo seed (or a settings call) names it.
	DefaultCompanyName        = "Perusahaan Saya"
	DefaultApprovalLimit      = int64(1_000_000)
	DefaultAutoPostConfidence = 0.90
	DefaultUndoWindow         = 24 * time.Hour
	DefaultMatchWindowDays    = 7
)

var (
	ErrNotFound      = errors.New("data tidak ditemukan")
	ErrInvalid       = errors.New("permintaan tidak valid")
	ErrConflict      = errors.New("operasi tidak diizinkan untuk status data ini")
	ErrUndoExpired   = errors.New("batas waktu pembatalan 24 jam sudah lewat")
	ErrAlreadySeeded = errors.New("basis data sudah berisi data; seed dilewati")
)

// App is the service layer. One instance per process; mu serialises mutating
// operations so multi-step checks and writes stay deterministic even though
// PostgreSQL accepts concurrent connections.
type App struct {
	db         *sql.DB
	llm        *agent.LLM
	artifacts  ArtifactStore
	now        func() time.Time
	undoWindow time.Duration
	mu         sync.Mutex
}

// Option configures Open.
type Option func(*App)

// WithLLM enables the optional LLM categoriser.
func WithLLM(l *agent.LLM) Option { return func(a *App) { a.llm = l } }

// WithArtifactStore injects the binary artifact backend (GCS, local disk, or test fake).
func WithArtifactStore(s ArtifactStore) Option {
	return func(a *App) {
		if s != nil {
			a.artifacts = s
		}
	}
}

// WithClock injects a deterministic clock (tests).
func WithClock(now func() time.Time) Option {
	return func(a *App) {
		if now != nil {
			a.now = now
		}
	}
}

// WithUndoWindow changes the reversal window (tests).
func WithUndoWindow(d time.Duration) Option {
	return func(a *App) {
		if d > 0 {
			a.undoWindow = d
		}
	}
}

// Open opens the PostgreSQL DSN, applies the schema and bootstraps the company
// row and chart of accounts. An empty dsn uses the local development default.
func Open(dsn string, opts ...Option) (*App, error) {
	if strings.TrimSpace(dsn) == "" {
		dsn = store.DefaultDSN
	}
	db, err := store.Open(dsn)
	if err != nil {
		return nil, err
	}
	a := &App{
		db:         db,
		artifacts:  defaultArtifactStore(),
		now:        time.Now,
		undoWindow: DefaultUndoWindow,
	}
	for _, opt := range opts {
		opt(a)
	}
	if err := a.bootstrap(context.Background()); err != nil {
		db.Close()
		return nil, err
	}
	return a, nil
}

// Close releases the database.
func (a *App) Close() error { return a.db.Close() }

// DB exposes the underlying handle for tests.
func (a *App) DB() *sql.DB { return a.db }

func (a *App) bootstrap(ctx context.Context) error {
	now := a.now().UTC().Format(time.RFC3339)
	if _, err := a.db.ExecContext(ctx,
		`INSERT INTO company (id, name, currency, approval_limit, auto_post_confidence, created_at) VALUES (1, $1, 'IDR', $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
		DefaultCompanyName, DefaultApprovalLimit, DefaultAutoPostConfidence, now); err != nil {
		return fmt.Errorf("bootstrap company: %w", err)
	}
	for _, acc := range ledger.Accounts() {
		if _, err := a.db.ExecContext(ctx, `INSERT INTO accounts (code, name, type) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING`,
			acc.Code, acc.Name, acc.Type); err != nil {
			return fmt.Errorf("bootstrap akun %s: %w", acc.Code, err)
		}
	}
	defaults, err := json.Marshal(blankComplianceState(a.now()))
	if err != nil {
		return fmt.Errorf("bootstrap compliance: %w", err)
	}
	if _, err := a.db.ExecContext(ctx,
		`INSERT INTO compliance_state (id, data, updated_at) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING`, string(defaults), now); err != nil {
		return fmt.Errorf("bootstrap compliance: %w", err)
	}
	return nil
}

func (a *App) nowISO() string { return a.now().UTC().Format(time.RFC3339) }

// execer is satisfied by both *sql.DB and *sql.Tx.
type execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func audit(ctx context.Context, q execer, at, actor, action, entity, entityID, summary string, detail any) error {
	dj := "{}"
	if detail != nil {
		if b, err := json.Marshal(detail); err == nil {
			dj = string(b)
		}
	}
	_, err := q.ExecContext(ctx,
		`INSERT INTO audit_events (at, actor, action, entity, entity_id, summary, detail) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		at, actor, action, entity, entityID, summary, dj)
	if err != nil {
		return fmt.Errorf("tulis audit: %w", err)
	}
	return nil
}

func rollback(tx *sql.Tx) {
	if tx != nil {
		_ = tx.Rollback()
	}
}

// ---------------------------------------------------------------------------
// Company & settings
// ---------------------------------------------------------------------------

const companyCols = `name, currency, approval_limit, auto_post_confidence, created_at, onboarding_completed, pkp`

func scanCompany(sc interface{ Scan(...any) error }) (Company, error) {
	var c Company
	var done, pkp int
	err := sc.Scan(&c.Name, &c.Currency, &c.ApprovalLimit, &c.AutoPostConfidence, &c.CreatedAt, &done, &pkp)
	c.OnboardingCompleted = done != 0
	c.PKP = pkp != 0
	return c, err
}

// GetCompany returns the single company profile, settings, and registered cash/bank accounts.
func (a *App) GetCompany(ctx context.Context) (Company, error) {
	c, err := scanCompany(a.db.QueryRowContext(ctx, `SELECT `+companyCols+` FROM company WHERE id = 1`))
	if errors.Is(err, sql.ErrNoRows) {
		return Company{}, ErrNotFound
	}
	if err != nil {
		return Company{}, err
	}
	accs, err := a.listCashAccounts(ctx, a.db)
	if err != nil {
		return Company{}, err
	}
	c.CashAccounts = accs
	return c, nil
}

// UpdateSettings changes the auto-post approval limit and confidence threshold.
func (a *App) UpdateSettings(ctx context.Context, limit int64, conf float64) (Company, error) {
	return a.UpdateCompany(ctx, CompanyPatch{ApprovalLimit: &limit, AutoPostConfidence: &conf})
}

// UpdateCompany updates company name, PKP status, and/or agent approval rules atomically.
func (a *App) UpdateCompany(ctx context.Context, patch CompanyPatch) (Company, error) {
	a.mu.Lock()
	defer a.mu.Unlock()

	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return Company{}, err
	}
	defer rollback(tx)

	cur, err := scanCompany(tx.QueryRowContext(ctx, `SELECT `+companyCols+` FROM company WHERE id = 1 FOR UPDATE`))
	if errors.Is(err, sql.ErrNoRows) {
		return Company{}, ErrNotFound
	}
	if err != nil {
		return Company{}, err
	}
	name := cur.Name
	if patch.Name != nil {
		name = strings.TrimSpace(*patch.Name)
		if name == "" {
			return Company{}, fmt.Errorf("%w: nama usaha wajib diisi", ErrInvalid)
		}
		if len([]rune(name)) > 120 {
			return Company{}, fmt.Errorf("%w: nama usaha terlalu panjang (maks 120 karakter)", ErrInvalid)
		}
	}
	pkp := cur.PKP
	if patch.PKP != nil {
		pkp = *patch.PKP
	}
	limit := cur.ApprovalLimit
	if patch.ApprovalLimit != nil {
		limit = *patch.ApprovalLimit
	}
	conf := cur.AutoPostConfidence
	if patch.AutoPostConfidence != nil {
		conf = *patch.AutoPostConfidence
	}
	if limit < 0 {
		return Company{}, fmt.Errorf("%w: batas persetujuan tidak boleh negatif", ErrInvalid)
	}
	if conf < 0 || conf > 1 {
		return Company{}, fmt.Errorf("%w: ambang keyakinan harus di antara 0 dan 1", ErrInvalid)
	}
	if patch.Name == nil && patch.PKP == nil && patch.ApprovalLimit == nil && patch.AutoPostConfidence == nil {
		return a.GetCompany(ctx)
	}
	pkpInt := 0
	if pkp {
		pkpInt = 1
	}
	now := a.nowISO()
	if _, err := tx.ExecContext(ctx,
		`UPDATE company SET name = $1, pkp = $2, approval_limit = $3, auto_post_confidence = $4 WHERE id = 1`,
		name, pkpInt, limit, conf); err != nil {
		return Company{}, err
	}
	summary := fmt.Sprintf("Profil diperbarui: %s · batas persetujuan %s · ambang keyakinan %.0f%%", name, FormatIDR(limit), conf*100)
	if err := audit(ctx, tx, now, "user", "settings.updated", "company", "1", summary, map[string]any{
		"name": name, "pkp": pkp, "approval_limit": limit, "auto_post_confidence": conf,
	}); err != nil {
		return Company{}, err
	}
	if err := tx.Commit(); err != nil {
		return Company{}, err
	}
	return a.GetCompany(ctx)
}

// Accounts lists the chart of accounts from the database.
func (a *App) Accounts(ctx context.Context) ([]ledger.Account, error) {
	rows, err := a.db.QueryContext(ctx, `SELECT code, name, type FROM accounts ORDER BY code`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ledger.Account
	for rows.Next() {
		var acc ledger.Account
		if err := rows.Scan(&acc.Code, &acc.Name, &acc.Type); err != nil {
			return nil, err
		}
		out = append(out, acc)
	}
	return out, rows.Err()
}

// ---------------------------------------------------------------------------
// Formatting helpers (used in audit summaries and answers)
// ---------------------------------------------------------------------------

// FormatIDR renders integer rupiah as "Rp9.360.000" (negative: "-Rp9.360.000").
func FormatIDR(n int64) string {
	neg := n < 0
	if neg {
		n = -n
	}
	s := strconv.FormatInt(n, 10)
	var b strings.Builder
	first := len(s) % 3
	if first == 0 {
		first = 3
	}
	b.WriteString(s[:first])
	for i := first; i < len(s); i += 3 {
		b.WriteByte('.')
		b.WriteString(s[i : i+3])
	}
	if neg {
		return "-Rp" + b.String()
	}
	return "Rp" + b.String()
}

// FormatPct renders a ratio (0.849) as "84,9%".
func FormatPct(v float64) string {
	return strings.Replace(strconv.FormatFloat(v*100, 'f', 1, 64), ".", ",", 1) + "%"
}

// MonthLabel converts "2026-10" into "Okt 2026".
func MonthLabel(month string) string {
	t, err := time.Parse("2006-01", month)
	if err != nil {
		return month
	}
	names := []string{"Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"}
	return names[int(t.Month())-1] + " " + strconv.Itoa(t.Year())
}
