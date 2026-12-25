package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"kenshi/internal/ledger"
)

// ---------------------------------------------------------------- persistence

func loadComplianceState(ctx context.Context, q execer) (complianceState, error) {
	var data string
	err := q.QueryRowContext(ctx, `SELECT data FROM compliance_state WHERE id = 1`).Scan(&data)
	if errors.Is(err, sql.ErrNoRows) {
		return defaultComplianceState(), nil
	}
	if err != nil {
		return complianceState{}, fmt.Errorf("baca compliance state: %w", err)
	}
	var cs complianceState
	if err := json.Unmarshal([]byte(data), &cs); err != nil {
		return complianceState{}, fmt.Errorf("parse compliance state: %w", err)
	}
	if cs.Profile.Framework == "" {
		cs.Profile.Framework = "SAK_EP"
	}
	if len(cs.Policies) == 0 || len(cs.Disclosures) == 0 || len(cs.TransitionSteps) == 0 {
		return complianceState{}, fmt.Errorf("%w: state kepatuhan tidak lengkap", ErrInvalid)
	}
	return cs, nil
}

func saveComplianceState(ctx context.Context, q execer, cs complianceState, at string) error {
	data, err := json.Marshal(cs)
	if err != nil {
		return fmt.Errorf("marshal compliance state: %w", err)
	}
	if _, err := q.ExecContext(ctx,
		`INSERT INTO compliance_state (id, data, updated_at) VALUES (1, $1, $2)
		 ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
		string(data), at); err != nil {
		return fmt.Errorf("simpan compliance state: %w", err)
	}
	return nil
}

func loadComplianceSnapshot(ctx context.Context, q execer, cs complianceState) (complianceSnapshot, error) {
	company, err := scanCompany(q.QueryRowContext(ctx, `SELECT `+companyCols+` FROM company WHERE id = 1`))
	if err != nil {
		return complianceSnapshot{}, err
	}
	accRows, err := q.QueryContext(ctx, `SELECT code, name, type FROM accounts ORDER BY code`)
	if err != nil {
		return complianceSnapshot{}, err
	}
	accounts := []ledger.Account{}
	for accRows.Next() {
		var a ledger.Account
		if err := accRows.Scan(&a.Code, &a.Name, &a.Type); err != nil {
			accRows.Close()
			return complianceSnapshot{}, err
		}
		accounts = append(accounts, a)
	}
	if err := accRows.Err(); err != nil {
		accRows.Close()
		return complianceSnapshot{}, err
	}
	accRows.Close()

	jRows, err := q.QueryContext(ctx, `SELECT `+journalCols+` FROM journals ORDER BY seq DESC`)
	if err != nil {
		return complianceSnapshot{}, err
	}
	journals := []Journal{}
	for jRows.Next() {
		j, err := scanJournalRow(jRows)
		if err != nil {
			jRows.Close()
			return complianceSnapshot{}, err
		}
		journals = append(journals, j)
	}
	if err := jRows.Err(); err != nil {
		jRows.Close()
		return complianceSnapshot{}, err
	}
	jRows.Close()
	for i := range journals {
		if journals[i].Lines, err = loadJournalLines(ctx, q, journals[i].ID); err != nil {
			return complianceSnapshot{}, err
		}
		if journals[i].Sources, err = loadJournalSources(ctx, q, journals[i].ID); err != nil {
			return complianceSnapshot{}, err
		}
	}
	return complianceSnapshot{Journals: journals, Accounts: accounts, CompanyName: company.Name}, nil
}

// mutateCompliance serialises one decision change: load → mutate → persist →
// append audit, all inside one transaction. The closure returns whether the
// state must be saved and an optional audit entry.
func (a *App) mutateCompliance(
	ctx context.Context,
	fn func(cs *complianceState, snap complianceSnapshot) (*complianceAudit, bool, error),
) (complianceState, complianceSnapshot, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return complianceState{}, complianceSnapshot{}, err
	}
	defer rollback(tx)
	cs, err := loadComplianceState(ctx, tx)
	if err != nil {
		return complianceState{}, complianceSnapshot{}, err
	}
	snap, err := loadComplianceSnapshot(ctx, tx, cs)
	if err != nil {
		return complianceState{}, complianceSnapshot{}, err
	}
	auditEntry, save, err := fn(&cs, snap)
	if err != nil {
		return complianceState{}, complianceSnapshot{}, err
	}
	now := a.nowISO()
	if save {
		if err := saveComplianceState(ctx, tx, cs, now); err != nil {
			return complianceState{}, complianceSnapshot{}, err
		}
	}
	if auditEntry != nil {
		actor := auditEntry.Actor
		if actor == "" {
			actor = "user"
		}
		if err := audit(ctx, tx, now, actor, auditEntry.Action, auditEntry.Entity, auditEntry.EntityID, auditEntry.Summary, auditEntry.Detail); err != nil {
			return complianceState{}, complianceSnapshot{}, err
		}
	}
	if err := tx.Commit(); err != nil {
		return complianceState{}, complianceSnapshot{}, err
	}
	return cs, snap, nil
}

func (a *App) readCompliance(ctx context.Context) (complianceState, complianceSnapshot, error) {
	cs, err := loadComplianceState(ctx, a.db)
	if err != nil {
		return complianceState{}, complianceSnapshot{}, err
	}
	snap, err := loadComplianceSnapshot(ctx, a.db, cs)
	if err != nil {
		return complianceState{}, complianceSnapshot{}, err
	}
	return cs, snap, nil
}

// resetComplianceState returns decisions to their initial demo values. Called
// when the demo seed is loaded into an empty database.
func (a *App) resetComplianceState(ctx context.Context, q execer, at string) error {
	return saveComplianceState(ctx, q, defaultComplianceState(), at)
}
