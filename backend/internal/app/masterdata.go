package app

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"kenshi/internal/ledger"
)

var customAccountCodeRE = regexp.MustCompile(`^[1-6]-\d{4}$`)

func queryCashAccounts(ctx context.Context, q execer) ([]CashAccount, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT id, name, kind, account_code, last4, opening_balance, active, created_at FROM cash_accounts ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []CashAccount{}
	for rows.Next() {
		var acc CashAccount
		var active int
		if err := rows.Scan(&acc.ID, &acc.Name, &acc.Kind, &acc.AccountCode, &acc.Last4, &acc.OpeningBalance, &active, &acc.CreatedAt); err != nil {
			return nil, err
		}
		acc.Active = active != 0
		out = append(out, acc)
	}
	return out, rows.Err()
}

func validateLinesDB(ctx context.Context, q execer, lines []ledger.Line) error {
	rows, err := q.QueryContext(ctx, `SELECT code, name, type FROM accounts`)
	if err != nil {
		return err
	}
	defer rows.Close()
	byCode := map[string]ledger.Account{}
	for rows.Next() {
		var a ledger.Account
		if err := rows.Scan(&a.Code, &a.Name, &a.Type); err != nil {
			return err
		}
		byCode[a.Code] = a
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return ledger.ValidateLinesWithLookup(lines, func(code string) (ledger.Account, bool) {
		a, ok := byCode[code]
		return a, ok
	})
}

func nextCashOrBankCode(ctx context.Context, q execer, kind string) (string, error) {
	prefix := "1-11"
	base := "1-1100"
	if kind == "cash" {
		prefix = "1-10"
		base = "1-1000"
	}
	rows, err := q.QueryContext(ctx, `SELECT account_code FROM cash_accounts WHERE kind = $1`, kind)
	if err != nil {
		return "", err
	}
	used := map[string]bool{}
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err != nil {
			rows.Close()
			return "", err
		}
		used[code] = true
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return "", err
	}
	rows.Close()
	if !used[base] {
		return base, nil
	}
	for i := 1; i <= 99; i++ {
		cand := fmt.Sprintf("%s%02d", prefix, i)
		if !used[cand] {
			var exists int
			if err := q.QueryRowContext(ctx, `SELECT COUNT(*) FROM accounts WHERE code = $1`, cand).Scan(&exists); err != nil {
				return "", err
			}
			if exists == 0 {
				return cand, nil
			}
		}
	}
	return "", fmt.Errorf("%w: batas jumlah sub-akun %s tercapai", ErrConflict, kind)
}

func cashAccountGLName(kind, name, last4 string) string {
	name = strings.TrimSpace(name)
	if kind == "bank" && last4 != "" {
		return fmt.Sprintf("%s (•••• %s)", name, last4)
	}
	return name
}

func upsertAccountTx(ctx context.Context, q execer, code, name, accType string) error {
	_, err := q.ExecContext(ctx,
		`INSERT INTO accounts (code, name, type) VALUES ($1, $2, $3)
		 ON CONFLICT (code) DO UPDATE SET name = excluded.name`,
		code, name, accType)
	return err
}

// ListCashAccounts returns all registered cash and bank accounts.
func (a *App) ListCashAccounts(ctx context.Context) ([]CashAccount, error) {
	return queryCashAccounts(ctx, a.db)
}

// CreateCashAccount registers a new cash or bank account with its own GL sub-account
// and optionally posts a balanced opening balance journal against Modal Pemilik.
func (a *App) CreateCashAccount(ctx context.Context, in OnboardingAccountInput) (CashAccount, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > 80 {
		return CashAccount{}, fmt.Errorf("%w: nama akun wajib diisi (maks 80 karakter)", ErrInvalid)
	}
	kind := strings.ToLower(strings.TrimSpace(in.Kind))
	if kind != "cash" && kind != "bank" {
		return CashAccount{}, fmt.Errorf("%w: jenis akun harus cash atau bank", ErrInvalid)
	}
	last4 := strings.TrimSpace(in.Last4)
	if kind == "cash" {
		last4 = ""
	} else if !onboardingLast4RE.MatchString(last4) {
		return CashAccount{}, fmt.Errorf("%w: 4 digit rekening tidak valid", ErrInvalid)
	}
	if in.OpeningBalance < 0 {
		return CashAccount{}, fmt.Errorf("%w: saldo awal tidak boleh negatif", ErrInvalid)
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return CashAccount{}, err
	}
	defer rollback(tx)
	if in.OpeningBalance > 0 {
		cs, err := loadComplianceState(ctx, tx)
		if err != nil {
			return CashAccount{}, err
		}
		if err := ensurePeriodOpen(cs); err != nil {
			return CashAccount{}, err
		}
		postingDate := a.now().UTC().Format("2006-01-02")
		if cs.Period.Start != "" && postingDate < cs.Period.Start {
			postingDate = cs.Period.Start
		} else if cs.Period.End != "" && postingDate > cs.Period.End {
			postingDate = cs.Period.Start
		}
		_ = postingDate
	}
	var dupCount int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM cash_accounts WHERE LOWER(TRIM(name)) = LOWER($1)`, name).Scan(&dupCount); err != nil {
		return CashAccount{}, err
	}
	if dupCount > 0 {
		return CashAccount{}, fmt.Errorf("%w: nama akun %q sudah digunakan", ErrConflict, name)
	}
	code, err := nextCashOrBankCode(ctx, tx, kind)
	if err != nil {
		return CashAccount{}, err
	}
	glName := cashAccountGLName(kind, name, last4)
	if err := upsertAccountTx(ctx, tx, code, glName, ledger.TypeAsset); err != nil {
		return CashAccount{}, err
	}
	now := a.nowISO()
	var id int64
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO cash_accounts (name, kind, account_code, last4, opening_balance, active, created_at)
		 VALUES ($1, $2, $3, $4, $5, 1, $6) RETURNING id`,
		name, kind, code, last4, in.OpeningBalance, now).Scan(&id); err != nil {
		return CashAccount{}, err
	}
	if in.OpeningBalance > 0 {
		postingDate := a.now().UTC().Format("2006-01-02")
		if cs, cerr := loadComplianceState(ctx, tx); cerr == nil && cs.Period.Start != "" {
			if postingDate < cs.Period.Start || (cs.Period.End != "" && postingDate > cs.Period.End) {
				postingDate = cs.Period.Start
			}
		}
		if err := ensureDateOpenTx(ctx, tx, postingDate); err != nil {
			return CashAccount{}, err
		}
		lines := []ledger.Line{
			{AccountCode: code, Debit: in.OpeningBalance, Memo: "Saldo awal — " + glName},
			{AccountCode: ledger.AccountEquity, Credit: in.OpeningBalance, Memo: "Saldo awal — modal pemilik"},
		}
		if err := validateLinesDB(ctx, tx, lines); err != nil {
			return CashAccount{}, err
		}
		seq, err := nextSeq(ctx, tx)
		if err != nil {
			return CashAccount{}, err
		}
		jid := journalID(seq)
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO journals (id, seq, date, description, status, confidence, reasoning, auto_posted, source_item_id, created_at, posted_at)
			 VALUES ($1, $2, $3, $4, 'posted', 1.0, $5, 0, NULL, $6, $7)`,
			jid, seq, postingDate, "Saldo awal — "+glName, "Jurnal pembuka akun kas/bank baru.", now, now); err != nil {
			return CashAccount{}, err
		}
		for i, l := range lines {
			if err := insertJournalLine(ctx, tx, jid, i+1, l); err != nil {
				return CashAccount{}, err
			}
		}
		if err := insertLedgerLines(ctx, tx, jid, lines, now); err != nil {
			return CashAccount{}, err
		}
	}
	if err := audit(ctx, tx, now, "user", "cash_account.created", "cash_account", strconv.FormatInt(id, 10),
		fmt.Sprintf("Akun %s (%s) ditambahkan", glName, code), map[string]any{
			"code": code, "kind": kind, "opening_balance": in.OpeningBalance,
		}); err != nil {
		return CashAccount{}, err
	}
	if err := tx.Commit(); err != nil {
		return CashAccount{}, err
	}
	return CashAccount{
		ID: id, Name: name, Kind: kind, AccountCode: code, Last4: last4,
		OpeningBalance: in.OpeningBalance, Active: true, CreatedAt: now,
	}, nil
}

// UpdateCashAccount edits name, last4 digits, or active status of a cash/bank account.
func (a *App) UpdateCashAccount(ctx context.Context, id int64, patch CashAccountPatch) (CashAccount, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return CashAccount{}, err
	}
	defer rollback(tx)

	var acc CashAccount
	var activeInt int
	err = tx.QueryRowContext(ctx,
		`SELECT id, name, kind, account_code, last4, opening_balance, active, created_at FROM cash_accounts WHERE id = $1`, id).
		Scan(&acc.ID, &acc.Name, &acc.Kind, &acc.AccountCode, &acc.Last4, &acc.OpeningBalance, &activeInt, &acc.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return CashAccount{}, fmt.Errorf("%w: akun kas/bank tidak ditemukan", ErrNotFound)
	}
	if err != nil {
		return CashAccount{}, err
	}
	acc.Active = activeInt != 0

	if patch.Name != nil {
		n := strings.TrimSpace(*patch.Name)
		if n == "" || utf8.RuneCountInString(n) > 80 {
			return CashAccount{}, fmt.Errorf("%w: nama akun wajib diisi (maks 80 karakter)", ErrInvalid)
		}
		var dupCount int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM cash_accounts WHERE LOWER(TRIM(name)) = LOWER($1) AND id <> $2`, n, id).Scan(&dupCount); err != nil {
			return CashAccount{}, err
		}
		if dupCount > 0 {
			return CashAccount{}, fmt.Errorf("%w: nama akun %q sudah digunakan", ErrConflict, n)
		}
		acc.Name = n
	}
	if patch.Last4 != nil {
		if acc.Kind == "cash" {
			acc.Last4 = ""
		} else {
			l4 := strings.TrimSpace(*patch.Last4)
			if !onboardingLast4RE.MatchString(l4) {
				return CashAccount{}, fmt.Errorf("%w: 4 digit rekening tidak valid", ErrInvalid)
			}
			acc.Last4 = l4
		}
	}
	if patch.Active != nil {
		acc.Active = *patch.Active
	}
	newActive := 0
	if acc.Active {
		newActive = 1
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE cash_accounts SET name = $1, last4 = $2, active = $3 WHERE id = $4`,
		acc.Name, acc.Last4, newActive, id); err != nil {
		return CashAccount{}, err
	}
	glName := cashAccountGLName(acc.Kind, acc.Name, acc.Last4)
	if _, err := tx.ExecContext(ctx, `UPDATE accounts SET name = $1 WHERE code = $2`, glName, acc.AccountCode); err != nil {
		return CashAccount{}, err
	}
	now := a.nowISO()
	if err := audit(ctx, tx, now, "user", "cash_account.updated", "cash_account", strconv.FormatInt(id, 10),
		fmt.Sprintf("Akun %s (%s) diperbarui (aktif: %t)", glName, acc.AccountCode, acc.Active),
		map[string]any{"code": acc.AccountCode, "active": acc.Active}); err != nil {
		return CashAccount{}, err
	}
	if err := tx.Commit(); err != nil {
		return CashAccount{}, err
	}
	return acc, nil
}

// CreateAccount adds a custom entry to the Chart of Accounts.
func (a *App) CreateAccount(ctx context.Context, req CreateAccountRequest) (ledger.Account, error) {
	code := strings.TrimSpace(req.Code)
	name := strings.TrimSpace(req.Name)
	accType := strings.ToLower(strings.TrimSpace(req.Type))
	if !customAccountCodeRE.MatchString(code) {
		return ledger.Account{}, fmt.Errorf("%w: kode akun harus berformat X-XXXX (contoh: 6-9400)", ErrInvalid)
	}
	if name == "" || utf8.RuneCountInString(name) > 80 {
		return ledger.Account{}, fmt.Errorf("%w: nama akun wajib diisi (maks 80 karakter)", ErrInvalid)
	}
	validTypes := map[string]bool{
		ledger.TypeAsset: true, ledger.TypeLiability: true, ledger.TypeEquity: true,
		ledger.TypeRevenue: true, ledger.TypeExpense: true,
	}
	if !validTypes[accType] {
		return ledger.Account{}, fmt.Errorf("%w: jenis akun tidak dikenal", ErrInvalid)
	}
	wantTypeByPrefix := map[byte]string{
		'1': ledger.TypeAsset,
		'2': ledger.TypeLiability,
		'3': ledger.TypeEquity,
		'4': ledger.TypeRevenue,
		'5': ledger.TypeExpense,
		'6': ledger.TypeExpense,
	}
	if wantTypeByPrefix[code[0]] != accType {
		return ledger.Account{}, fmt.Errorf("%w: kode %s tidak sesuai tipe %s (1=asset, 2=liability, 3=equity, 4=revenue, 5/6=expense)", ErrInvalid, code, accType)
	}
	if ledger.IsCashOrBankCode(code) {
		return ledger.Account{}, fmt.Errorf("%w: kode 1-10xx/1-11xx khusus akun kas & bank; tambahkan melalui menu Kas & rekening bank", ErrInvalid)
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return ledger.Account{}, err
	}
	defer rollback(tx)
	var exists int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM accounts WHERE code = $1`, code).Scan(&exists); err != nil {
		return ledger.Account{}, err
	}
	if exists > 0 {
		return ledger.Account{}, fmt.Errorf("%w: kode akun %s sudah ada", ErrConflict, code)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO accounts (code, name, type) VALUES ($1, $2, $3)`, code, name, accType); err != nil {
		return ledger.Account{}, err
	}
	now := a.nowISO()
	if err := audit(ctx, tx, now, "user", "account.created", "account", code,
		fmt.Sprintf("Akun baru ditambahkan: %s %s (%s)", code, name, accType),
		map[string]any{"code": code, "name": name, "type": accType}); err != nil {
		return ledger.Account{}, err
	}
	if err := tx.Commit(); err != nil {
		return ledger.Account{}, err
	}
	return ledger.Account{Code: code, Name: name, Type: accType}, nil
}

// CreateManualJournal creates a balanced double-entry journal directly — enabling
// opening balances for AR, AP, inventory, loans, fixed assets, and adjusting entries.
func (a *App) CreateManualJournal(ctx context.Context, req ManualJournalRequest) (Journal, error) {
	date := strings.TrimSpace(req.Date)
	if !validDateString(date) {
		return Journal{}, fmt.Errorf("%w: tanggal jurnal harus berformat YYYY-MM-DD", ErrInvalid)
	}
	desc := strings.TrimSpace(req.Description)
	if desc == "" || utf8.RuneCountInString(desc) > 200 {
		return Journal{}, fmt.Errorf("%w: deskripsi jurnal wajib diisi (maks 200 karakter)", ErrInvalid)
	}
	post := true
	if req.Post != nil {
		post = *req.Post
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return Journal{}, err
	}
	defer rollback(tx)
	if err := ensureDateOpenTx(ctx, tx, date); err != nil {
		return Journal{}, err
	}
	if err := validateLinesDB(ctx, tx, req.Lines); err != nil {
		return Journal{}, err
	}
	seq, err := nextSeq(ctx, tx)
	if err != nil {
		return Journal{}, err
	}
	id := journalID(seq)
	now := a.nowISO()
	status := "draft"
	var postedAt any
	if post {
		status = "posted"
		postedAt = now
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO journals (id, seq, date, description, status, confidence, reasoning, auto_posted, source_item_id, created_at, posted_at)
		 VALUES ($1, $2, $3, $4, $5, 1.0, $6, 0, NULL, $7, $8)`,
		id, seq, date, desc, status, "Jurnal manual yang diinput pengguna.", now, postedAt); err != nil {
		return Journal{}, fmt.Errorf("simpan jurnal manual: %w", err)
	}
	for i, l := range req.Lines {
		if err := insertJournalLine(ctx, tx, id, i+1, l); err != nil {
			return Journal{}, err
		}
	}
	if post {
		if err := insertLedgerLines(ctx, tx, id, req.Lines, now); err != nil {
			return Journal{}, err
		}
	}
	amount := ledger.JournalAmount(req.Lines)
	if err := audit(ctx, tx, now, "user", "journal.manual_created", "journal", id,
		fmt.Sprintf("Jurnal manual %s (%s): %s (%s)", id, status, desc, FormatIDR(amount)),
		map[string]any{"status": status, "amount": amount, "date": date}); err != nil {
		return Journal{}, err
	}
	if err := tx.Commit(); err != nil {
		return Journal{}, err
	}
	return a.GetJournal(ctx, id)
}
