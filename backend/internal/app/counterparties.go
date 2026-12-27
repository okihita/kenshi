package app

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode"

	"kenshi/internal/agent"
)

var nonAlnumRe = regexp.MustCompile(`[^a-z0-9]+`)

// Counterparty stores learned classification memory for recurring vendors and customers.
type Counterparty struct {
	ID                 string   `json:"id"`
	Name               string   `json:"name"`
	NormalizedName     string   `json:"normalized_name"`
	Aliases            []string `json:"aliases"`
	DefaultAccountCode string   `json:"default_account_code"`
	DefaultAccountName string   `json:"default_account_name,omitempty"`
	DefaultDirection   string   `json:"default_direction"`
	TaxPKP             *bool    `json:"tax_pkp"`
	HitCount           int      `json:"hit_count"`
	LastSeenAt         string   `json:"last_seen_at"`
	UpdatedAt          string   `json:"updated_at"`
}

// CounterpartyInput creates a counterparty memory row.
type CounterpartyInput struct {
	Name               string   `json:"name"`
	Aliases            []string `json:"aliases"`
	DefaultAccountCode string   `json:"default_account_code"`
	DefaultDirection   string   `json:"default_direction"`
	TaxPKP             *bool    `json:"tax_pkp"`
}

// CounterpartyPatch updates editable fields of a counterparty.
type CounterpartyPatch struct {
	Name               *string  `json:"name"`
	Aliases            []string `json:"aliases"`
	DefaultAccountCode *string  `json:"default_account_code"`
	DefaultDirection   *string  `json:"default_direction"`
	TaxPKP             *bool    `json:"tax_pkp"`
	ClearTaxPKP        bool     `json:"clear_tax_pkp"`
}

func normalizeCounterpartyName(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	if s == "" {
		return ""
	}
	var b strings.Builder
	for _, r := range s {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.IsSpace(r) {
			b.WriteRune(r)
		} else {
			b.WriteByte(' ')
		}
	}
	return strings.Trim(nonAlnumRe.ReplaceAllString(b.String(), " "), " ")
}

func normalizeAliases(in []string, primaryNorm string) []string {
	seen := map[string]bool{}
	if primaryNorm != "" {
		seen[primaryNorm] = true
	}
	out := make([]string, 0, len(in))
	for _, raw := range in {
		trimmed := strings.TrimSpace(raw)
		norm := normalizeCounterpartyName(trimmed)
		if norm == "" || seen[norm] {
			continue
		}
		seen[norm] = true
		out = append(out, trimmed)
	}
	return out
}

func newCounterpartyID() string {
	var b [4]byte
	_, _ = rand.Read(b[:])
	return "cp_" + hex.EncodeToString(b[:])
}

func boolToNullInt(v *bool) sql.NullInt64 {
	if v == nil {
		return sql.NullInt64{}
	}
	if *v {
		return sql.NullInt64{Int64: 1, Valid: true}
	}
	return sql.NullInt64{Int64: 0, Valid: true}
}

func nullIntToBool(v sql.NullInt64) *bool {
	if !v.Valid {
		return nil
	}
	b := v.Int64 != 0
	return &b
}

func scanCounterparty(sc interface{ Scan(...any) error }) (Counterparty, error) {
	var cp Counterparty
	var aliasesRaw string
	var tax sql.NullInt64
	if err := sc.Scan(
		&cp.ID, &cp.Name, &cp.NormalizedName, &aliasesRaw,
		&cp.DefaultAccountCode, &cp.DefaultAccountName,
		&cp.DefaultDirection, &tax, &cp.HitCount, &cp.LastSeenAt, &cp.UpdatedAt,
	); err != nil {
		return Counterparty{}, err
	}
	cp.TaxPKP = nullIntToBool(tax)
	if err := json.Unmarshal([]byte(aliasesRaw), &cp.Aliases); err != nil || cp.Aliases == nil {
		cp.Aliases = []string{}
	}
	return cp, nil
}

const counterpartySelect = `
	SELECT c.id, c.name, c.normalized_name, c.aliases,
	       c.default_account_code, COALESCE(a.name, ''),
	       c.default_direction, c.tax_pkp, c.hit_count, c.last_seen_at, c.updated_at
	FROM counterparties c
	LEFT JOIN accounts a ON a.code = c.default_account_code
`

// ListCounterparties returns all learned counterparties ordered by hit_count desc, name asc.
func (a *App) ListCounterparties(ctx context.Context) ([]Counterparty, error) {
	rows, err := a.db.QueryContext(ctx, counterpartySelect+` ORDER BY c.hit_count DESC, c.name ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Counterparty, 0)
	for rows.Next() {
		cp, err := scanCounterparty(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, cp)
	}
	return out, rows.Err()
}

// CreateCounterparty validates and persists a counterparty memory record.
func (a *App) CreateCounterparty(ctx context.Context, in CounterpartyInput) (Counterparty, error) {
	name := strings.TrimSpace(in.Name)
	norm := normalizeCounterpartyName(name)
	if norm == "" {
		return Counterparty{}, fmt.Errorf("%w: nama vendor/pelanggan wajib diisi", ErrInvalid)
	}
	dir := strings.ToLower(strings.TrimSpace(in.DefaultDirection))
	if dir != "in" && dir != "out" {
		return Counterparty{}, fmt.Errorf("%w: arah default harus 'in' atau 'out'", ErrInvalid)
	}
	code := strings.TrimSpace(in.DefaultAccountCode)
	if code == "" {
		return Counterparty{}, fmt.Errorf("%w: akun default wajib dipilih", ErrInvalid)
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	var exists int
	if err := a.db.QueryRowContext(ctx, `SELECT 1 FROM accounts WHERE code = $1`, code).Scan(&exists); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Counterparty{}, fmt.Errorf("%w: kode akun %s tidak ditemukan", ErrInvalid, code)
		}
		return Counterparty{}, err
	}
	aliases := normalizeAliases(in.Aliases, norm)
	aj, _ := json.Marshal(aliases)
	id := newCounterpartyID()
	now := a.nowISO()
	if _, err := a.db.ExecContext(ctx, `
		INSERT INTO counterparties (id, name, normalized_name, aliases, default_account_code, default_direction, tax_pkp, hit_count, last_seen_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8, $8)
	`, id, name, norm, string(aj), code, dir, boolToNullInt(in.TaxPKP), now); err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "unique") || strings.Contains(strings.ToLower(err.Error()), "duplicate") {
			return Counterparty{}, fmt.Errorf("%w: vendor/pelanggan %q sudah terdaftar", ErrConflict, name)
		}
		return Counterparty{}, err
	}
	_ = audit(ctx, a.db, now, "user", "counterparty.created", "counterparty", id,
		fmt.Sprintf("Memori vendor ditambahkan: %s -> %s", name, code),
		map[string]any{"default_account_code": code, "default_direction": dir})
	return scanCounterparty(a.db.QueryRowContext(ctx, counterpartySelect+` WHERE c.id = $1`, id))
}

// UpdateCounterparty patches editable fields on a counterparty memory row.
func (a *App) UpdateCounterparty(ctx context.Context, id string, patch CounterpartyPatch) (Counterparty, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	cur, err := scanCounterparty(a.db.QueryRowContext(ctx, counterpartySelect+` WHERE c.id = $1`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return Counterparty{}, ErrNotFound
	}
	if err != nil {
		return Counterparty{}, err
	}
	name := cur.Name
	norm := cur.NormalizedName
	if patch.Name != nil {
		name = strings.TrimSpace(*patch.Name)
		norm = normalizeCounterpartyName(name)
		if norm == "" {
			return Counterparty{}, fmt.Errorf("%w: nama vendor/pelanggan wajib diisi", ErrInvalid)
		}
	}
	dir := cur.DefaultDirection
	if patch.DefaultDirection != nil {
		d := strings.ToLower(strings.TrimSpace(*patch.DefaultDirection))
		if d != "in" && d != "out" {
			return Counterparty{}, fmt.Errorf("%w: arah default harus 'in' atau 'out'", ErrInvalid)
		}
		dir = d
	}
	code := cur.DefaultAccountCode
	if patch.DefaultAccountCode != nil {
		c := strings.TrimSpace(*patch.DefaultAccountCode)
		if c == "" {
			return Counterparty{}, fmt.Errorf("%w: akun default wajib dipilih", ErrInvalid)
		}
		var exists int
		if err := a.db.QueryRowContext(ctx, `SELECT 1 FROM accounts WHERE code = $1`, c).Scan(&exists); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return Counterparty{}, fmt.Errorf("%w: kode akun %s tidak ditemukan", ErrInvalid, c)
			}
			return Counterparty{}, err
		}
		code = c
	}
	aliases := cur.Aliases
	if patch.Aliases != nil {
		aliases = normalizeAliases(patch.Aliases, norm)
	}
	tax := cur.TaxPKP
	if patch.ClearTaxPKP {
		tax = nil
	} else if patch.TaxPKP != nil {
		tax = patch.TaxPKP
	}
	aj, _ := json.Marshal(aliases)
	now := a.nowISO()
	if _, err := a.db.ExecContext(ctx, `
		UPDATE counterparties
		SET name = $1, normalized_name = $2, aliases = $3, default_account_code = $4,
		    default_direction = $5, tax_pkp = $6, updated_at = $7
		WHERE id = $8
	`, name, norm, string(aj), code, dir, boolToNullInt(tax), now, id); err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "unique") || strings.Contains(strings.ToLower(err.Error()), "duplicate") {
			return Counterparty{}, fmt.Errorf("%w: nama %q sudah dipakai vendor lain", ErrConflict, name)
		}
		return Counterparty{}, err
	}
	_ = audit(ctx, a.db, now, "user", "counterparty.updated", "counterparty", id,
		fmt.Sprintf("Memori vendor diperbarui: %s -> %s", name, code),
		map[string]any{"default_account_code": code, "default_direction": dir})
	return scanCounterparty(a.db.QueryRowContext(ctx, counterpartySelect+` WHERE c.id = $1`, id))
}

// DeleteCounterparty removes a counterparty memory row.
func (a *App) DeleteCounterparty(ctx context.Context, id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	res, err := a.db.ExecContext(ctx, `DELETE FROM counterparties WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_ = audit(ctx, a.db, a.nowISO(), "user", "counterparty.deleted", "counterparty", id,
		fmt.Sprintf("Memori vendor %s dihapus", id), nil)
	return nil
}

// lookupCounterparty finds a counterparty by normalized name or alias.
func lookupCounterpartyInList(list []Counterparty, rawName string) (Counterparty, bool) {
	norm := normalizeCounterpartyName(rawName)
	if norm == "" {
		return Counterparty{}, false
	}
	for _, cp := range list {
		if cp.NormalizedName == norm {
			return cp, true
		}
		for _, alias := range cp.Aliases {
			if normalizeCounterpartyName(alias) == norm {
				return cp, true
			}
		}
	}
	return Counterparty{}, false
}

func suggestionFromCounterparty(cp Counterparty) agent.Suggestion {
	conf := 0.96
	if cp.HitCount >= 3 {
		conf = 0.98
	}
	return agent.Suggestion{
		AccountCode: cp.DefaultAccountCode,
		Label:       cp.DefaultAccountName,
		Confidence:  conf,
		Reasoning:   fmt.Sprintf("Cocok dengan memori vendor: %s (%dx disetujui).", cp.Name, cp.HitCount),
		Source:      "rule",
	}
}

// primaryJournalCategory extracts the main non-cash, non-tax P&L/balance account and direction.
func primaryJournalCategory(j Journal) (direction string, accountCode string, ok bool) {
	if j.ReverseOf != nil && *j.ReverseOf != "" {
		return "", "", false
	}
	var bestAmt int64
	var bestCode string
	var bestDir string
	for _, l := range j.Lines {
		// Skip cash/bank, PPN, and generic AR/AP control lines when learning default category.
		if strings.HasPrefix(l.AccountCode, "1-10") ||
			strings.HasPrefix(l.AccountCode, "1-11") ||
			l.AccountCode == "1-1400" ||
			l.AccountCode == "2-2000" ||
			l.AccountCode == "1-1200" ||
			l.AccountCode == "2-1000" {
			continue
		}
		amt := l.Debit
		dir := "out"
		if l.Credit > l.Debit {
			amt = l.Credit
			dir = "in"
		}
		if amt > bestAmt {
			bestAmt = amt
			bestCode = l.AccountCode
			bestDir = dir
		}
	}
	if bestCode == "" {
		return "", "", false
	}
	return bestDir, bestCode, true
}

// learnCounterpartyFromJournal records or reinforces counterparty memory on human approval.
func learnCounterpartyFromJournal(ctx context.Context, q execer, j Journal, now string) {
	var rawName string
	err := q.QueryRowContext(ctx,
		`SELECT counterparty FROM source_items WHERE journal_id = $1 AND counterparty <> '' ORDER BY id LIMIT 1`,
		j.ID,
	).Scan(&rawName)
	if err != nil {
		return
	}
	norm := normalizeCounterpartyName(rawName)
	if norm == "" {
		return
	}
	dir, code, ok := primaryJournalCategory(j)
	if !ok {
		return
	}
	id := newCounterpartyID()
	_, _ = q.ExecContext(ctx, `
		INSERT INTO counterparties (id, name, normalized_name, aliases, default_account_code, default_direction, tax_pkp, hit_count, last_seen_at, updated_at)
		VALUES ($1, $2, $3, '[]', $4, $5, NULL, 1, $6, $6)
		ON CONFLICT (normalized_name) DO UPDATE SET
			default_account_code = EXCLUDED.default_account_code,
			default_direction    = EXCLUDED.default_direction,
			hit_count            = counterparties.hit_count + 1,
			last_seen_at         = EXCLUDED.last_seen_at,
			updated_at           = EXCLUDED.updated_at
	`, id, rawName, norm, code, dir, now)
}
