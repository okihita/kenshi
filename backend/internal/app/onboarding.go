package app

import (
	"context"
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"kenshi/internal/ledger"
)

var (
	onboardingDateRE  = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
	onboardingLast4RE = regexp.MustCompile(`^(\d{4})?$`)
)

// OnboardingAccountInput describes one cash or bank account registered during setup.
type OnboardingAccountInput struct {
	Name           string `json:"name"`
	Kind           string `json:"kind"` // cash | bank
	Last4          string `json:"last4,omitempty"`
	OpeningBalance int64  `json:"opening_balance"`
}

// OnboardingSetupRequest configures a blank company and posts its opening balance journal.
type OnboardingSetupRequest struct {
	CompanyName        string                   `json:"company_name"`
	Framework          string                   `json:"framework"`            // SAK_EMKM | SAK_EP
	StartDate          string                   `json:"start_date"`           // optional YYYY-MM-DD
	YearEnd            string                   `json:"year_end"`             // optional MM-DD (default 12-31)
	Purpose            string                   `json:"purpose"`              // optional bank|investor|internal|tax
	Preparer           string                   `json:"preparer"`             // optional
	Approver           string                   `json:"approver"`             // optional
	TaxRegime          string                   `json:"tax_regime"`           // optional pp23_final|badan_31e
	PKP                *bool                    `json:"pkp"`                  // optional
	ApprovalLimit      *int64                   `json:"approval_limit"`       // optional
	AutoPostConfidence *float64                 `json:"auto_post_confidence"` // optional
	Accounts           []OnboardingAccountInput `json:"accounts"`
}

// OnboardingSetupResult summarizes the completed onboarding transaction.
type OnboardingSetupResult struct {
	Company          Company       `json:"company"`
	Framework        string        `json:"framework"`
	OpeningJournalID string        `json:"opening_journal_id,omitempty"`
	OpeningTotal     int64         `json:"opening_total"`
	Accounts         []CashAccount `json:"accounts"`
}

func (a *App) listCashAccounts(ctx context.Context, q execer) ([]CashAccount, error) {
	return queryCashAccounts(ctx, q)
}

// SetupOnboarding atomically configures a blank workspace: updates company name,
// stores the chosen reporting framework, registers cash/bank accounts, posts one
// balanced opening journal (when total opening balance > 0), and records an audit event.
// Returns ErrConflict if the company is already initialized or contains data.
func (a *App) SetupOnboarding(ctx context.Context, req OnboardingSetupRequest) (OnboardingSetupResult, error) {
	name := strings.TrimSpace(req.CompanyName)
	if name == "" {
		return OnboardingSetupResult{}, fmt.Errorf("%w: nama usaha wajib diisi", ErrInvalid)
	}
	if utf8.RuneCountInString(name) > 120 {
		return OnboardingSetupResult{}, fmt.Errorf("%w: nama usaha terlalu panjang (maks 120 karakter)", ErrInvalid)
	}
	fw := strings.ToUpper(strings.TrimSpace(req.Framework))
	if fw == "" {
		fw = "SAK_EMKM"
	}
	if _, ok := frameworkLabels[fw]; !ok {
		return OnboardingSetupResult{}, fmt.Errorf("%w: kerangka pelaporan harus SAK_EMKM atau SAK_EP", ErrInvalid)
	}
	startDate := strings.TrimSpace(req.StartDate)
	if startDate == "" {
		startDate = a.now().UTC().Format("2006-01-02")
	}
	if !onboardingDateRE.MatchString(startDate) {
		return OnboardingSetupResult{}, fmt.Errorf("%w: format tanggal mulai harus YYYY-MM-DD", ErrInvalid)
	}
	if _, err := time.Parse("2006-01-02", startDate); err != nil {
		return OnboardingSetupResult{}, fmt.Errorf("%w: tanggal mulai tidak valid", ErrInvalid)
	}
	yearEnd := strings.TrimSpace(req.YearEnd)
	if yearEnd == "" {
		yearEnd = "12-31"
	}
	if !validMonthDay(yearEnd) {
		return OnboardingSetupResult{}, fmt.Errorf("%w: format akhir tahun buku harus MM-DD (contoh: 12-31)", ErrInvalid)
	}
	purpose := strings.ToLower(strings.TrimSpace(req.Purpose))
	if purpose == "" {
		purpose = "internal"
	}
	if _, ok := purposeLabels[purpose]; !ok {
		return OnboardingSetupResult{}, fmt.Errorf("%w: tujuan pelaporan tidak dikenal", ErrInvalid)
	}
	preparer := strings.TrimSpace(req.Preparer)
	if preparer == "" {
		preparer = "Pemilik"
	}
	approver := strings.TrimSpace(req.Approver)
	if approver == "" {
		approver = preparer
	}
	taxRegime := strings.ToLower(strings.TrimSpace(req.TaxRegime))
	if taxRegime == "" {
		taxRegime = "pp23_final"
	}
	if taxRegime != "pp23_final" && taxRegime != "badan_31e" {
		return OnboardingSetupResult{}, fmt.Errorf("%w: regime pajak harus pp23_final atau badan_31e", ErrInvalid)
	}
	pkp := 0
	if req.PKP != nil && *req.PKP {
		pkp = 1
	}
	approvalLimit := DefaultApprovalLimit
	if req.ApprovalLimit != nil {
		if *req.ApprovalLimit < 0 {
			return OnboardingSetupResult{}, fmt.Errorf("%w: batas persetujuan tidak boleh negatif", ErrInvalid)
		}
		approvalLimit = *req.ApprovalLimit
	}
	autoPostConf := DefaultAutoPostConfidence
	if req.AutoPostConfidence != nil {
		if *req.AutoPostConfidence < 0 || *req.AutoPostConfidence > 1 {
			return OnboardingSetupResult{}, fmt.Errorf("%w: ambang keyakinan harus di antara 0 dan 1", ErrInvalid)
		}
		autoPostConf = *req.AutoPostConfidence
	}
	if len(req.Accounts) == 0 {
		return OnboardingSetupResult{}, fmt.Errorf("%w: minimal satu akun kas atau bank wajib didaftarkan", ErrInvalid)
	}
	if len(req.Accounts) > 20 {
		return OnboardingSetupResult{}, fmt.Errorf("%w: maksimal 20 akun kas/bank pada setup awal", ErrInvalid)
	}

	cleaned := make([]OnboardingAccountInput, 0, len(req.Accounts))
	seenNames := make(map[string]bool, len(req.Accounts))
	var totalOpening int64
	for i, raw := range req.Accounts {
		accName := strings.TrimSpace(raw.Name)
		if accName == "" {
			return OnboardingSetupResult{}, fmt.Errorf("%w: nama akun ke-%d wajib diisi", ErrInvalid, i+1)
		}
		if utf8.RuneCountInString(accName) > 80 {
			return OnboardingSetupResult{}, fmt.Errorf("%w: nama akun ke-%d terlalu panjang", ErrInvalid, i+1)
		}
		normName := strings.ToLower(accName)
		if seenNames[normName] {
			return OnboardingSetupResult{}, fmt.Errorf("%w: nama akun %q duplikat; gunakan nama yang berbeda", ErrInvalid, accName)
		}
		seenNames[normName] = true
		kind := strings.ToLower(strings.TrimSpace(raw.Kind))
		if kind != "cash" && kind != "bank" {
			return OnboardingSetupResult{}, fmt.Errorf("%w: jenis akun ke-%d harus cash atau bank", ErrInvalid, i+1)
		}
		last4 := strings.TrimSpace(raw.Last4)
		if kind == "cash" {
			last4 = ""
		} else if !onboardingLast4RE.MatchString(last4) {
			return OnboardingSetupResult{}, fmt.Errorf("%w: 4 digit rekening pada akun ke-%d tidak valid", ErrInvalid, i+1)
		}
		if raw.OpeningBalance < 0 {
			return OnboardingSetupResult{}, fmt.Errorf("%w: saldo awal akun %q tidak boleh negatif", ErrInvalid, accName)
		}
		if raw.OpeningBalance > math.MaxInt64-totalOpening {
			return OnboardingSetupResult{}, fmt.Errorf("%w: total saldo awal melebihi batas maksimum", ErrInvalid)
		}
		cleaned = append(cleaned, OnboardingAccountInput{
			Name:           accName,
			Kind:           kind,
			Last4:          last4,
			OpeningBalance: raw.OpeningBalance,
		})
		totalOpening += raw.OpeningBalance
	}

	a.mu.Lock()
	defer a.mu.Unlock()

	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return OnboardingSetupResult{}, err
	}
	defer rollback(tx)

	var done int
	if err := tx.QueryRowContext(ctx, `SELECT onboarding_completed FROM company WHERE id = 1 FOR UPDATE`).Scan(&done); err != nil {
		return OnboardingSetupResult{}, err
	}
	var docCount, journalCount, cashCount int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM documents`).Scan(&docCount); err != nil {
		return OnboardingSetupResult{}, err
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM journals`).Scan(&journalCount); err != nil {
		return OnboardingSetupResult{}, err
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM cash_accounts`).Scan(&cashCount); err != nil {
		return OnboardingSetupResult{}, err
	}
	if done != 0 || docCount > 0 || journalCount > 0 || cashCount > 0 {
		return OnboardingSetupResult{}, fmt.Errorf("%w: perusahaan sudah diinisialisasi", ErrConflict)
	}

	now := a.nowISO()
	if _, err := tx.ExecContext(ctx,
		`UPDATE company SET name = $1, onboarding_completed = 1, pkp = $2, approval_limit = $3, auto_post_confidence = $4 WHERE id = 1`,
		name, pkp, approvalLimit, autoPostConf); err != nil {
		return OnboardingSetupResult{}, fmt.Errorf("simpan profil perusahaan: %w", err)
	}

	// Build a clean blank compliance state — never inherit pre-confirmed demo disclosures.
	parsedStart, _ := time.Parse("2006-01-02", startDate)
	cs := blankComplianceState(parsedStart)
	cs.Profile.Framework = fw
	cs.Profile.Purpose = purpose
	cs.Profile.YearEnd = yearEnd
	cs.Profile.FirstTimeAdoption = fw == "SAK_EP"
	cs.Profile.TransitionDate = startDate
	cs.Profile.Preparer = preparer
	cs.Profile.Approver = approver
	cs.Profile.UpdatedAt = now
	cs.Profile.UpdatedBy = preparer
	cs.Period = monthPeriod(parsedStart)
	for i := range cs.Policies {
		if cs.Policies[i].ID == "tax_regime" {
			cs.Policies[i].Value = taxRegime
			cs.Policies[i].UpdatedAt = now
			cs.Policies[i].UpdatedBy = preparer
		}
	}
	for i := range cs.TransitionSteps {
		st := &cs.TransitionSteps[i]
		switch st.ID {
		case "profil-standar":
			st.Status = "done"
			st.Evidence = fmt.Sprintf("%s · %s · akhir tahun %s · penyusun: %s", frameworkLabels[fw], purposeLabels[purpose], formatYearEndID(yearEnd), preparer)
			st.UpdatedAt = now
		case "tanggal-transisi":
			st.Status = "done"
			st.Evidence = "Tanggal transisi " + FormatDateID(startDate)
			st.UpdatedAt = now
		case "posisi-keuangan-awal":
			if totalOpening > 0 {
				st.Status = "done"
				st.Evidence = fmt.Sprintf("Aset %s = Modal pemilik %s · liabilitas %s",
					FormatIDR(totalOpening), FormatIDR(totalOpening), FormatIDR(0))
			} else {
				st.Status = "active"
				st.Evidence = "Saldo awal Rp0 — belum ada jurnal pembuka."
			}
			st.UpdatedAt = now
		case "kebijakan-akuntansi":
			if totalOpening > 0 {
				st.Status = "active"
			} else {
				st.Status = "todo"
			}
		default:
			st.Status = "todo"
		}
	}
	if err := saveComplianceState(ctx, tx, cs, now); err != nil {
		return OnboardingSetupResult{}, fmt.Errorf("simpan kerangka kepatuhan: %w", err)
	}

	savedAccounts := make([]CashAccount, 0, len(cleaned))
	var lines []ledger.Line
	for _, acc := range cleaned {
		code, err := nextCashOrBankCode(ctx, tx, acc.Kind)
		if err != nil {
			return OnboardingSetupResult{}, err
		}
		glName := cashAccountGLName(acc.Kind, acc.Name, acc.Last4)
		if err := upsertAccountTx(ctx, tx, code, glName, ledger.TypeAsset); err != nil {
			return OnboardingSetupResult{}, fmt.Errorf("simpan sub-akun buku besar: %w", err)
		}
		var id int64
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO cash_accounts (name, kind, account_code, last4, opening_balance, active, created_at)
			 VALUES ($1, $2, $3, $4, $5, 1, $6) RETURNING id`,
			acc.Name, acc.Kind, code, acc.Last4, acc.OpeningBalance, now).Scan(&id); err != nil {
			return OnboardingSetupResult{}, fmt.Errorf("simpan akun kas/bank: %w", err)
		}
		savedAccounts = append(savedAccounts, CashAccount{
			ID:             id,
			Name:           acc.Name,
			Kind:           acc.Kind,
			AccountCode:    code,
			Last4:          acc.Last4,
			OpeningBalance: acc.OpeningBalance,
			Active:         true,
			CreatedAt:      now,
		})
		if acc.OpeningBalance > 0 {
			lines = append(lines, ledger.Line{
				AccountCode: code,
				Debit:       acc.OpeningBalance,
				Memo:        "Saldo awal — " + glName,
			})
		}
	}

	var openingJournalID string
	if totalOpening > 0 {
		lines = append(lines, ledger.Line{
			AccountCode: ledger.AccountEquity,
			Credit:      totalOpening,
			Memo:        "Saldo awal — modal pemilik",
		})
		if err := validateLinesDB(ctx, tx, lines); err != nil {
			return OnboardingSetupResult{}, err
		}
		seq, err := nextSeq(ctx, tx)
		if err != nil {
			return OnboardingSetupResult{}, err
		}
		openingJournalID = journalID(seq)
		desc := fmt.Sprintf("Saldo awal kas & bank — %s", name)
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO journals (id, seq, date, description, status, confidence, reasoning, auto_posted, source_item_id, created_at, posted_at)
			 VALUES ($1, $2, $3, $4, 'posted', 1.0, $5, 0, NULL, $6, $7)`,
			openingJournalID, seq, startDate, desc, "Jurnal pembuka otomatis dari onboarding awal.", now, now); err != nil {
			return OnboardingSetupResult{}, fmt.Errorf("buat jurnal pembuka: %w", err)
		}
		for i, l := range lines {
			if err := insertJournalLine(ctx, tx, openingJournalID, i+1, l); err != nil {
				return OnboardingSetupResult{}, err
			}
		}
		if err := insertLedgerLines(ctx, tx, openingJournalID, lines, now); err != nil {
			return OnboardingSetupResult{}, err
		}
	}

	summary := fmt.Sprintf("Onboarding selesai untuk %s (%s): %d akun kas/bank, saldo awal %s",
		name, frameworkLabels[fw], len(savedAccounts), FormatIDR(totalOpening))
	if err := audit(ctx, tx, now, "user", "onboarding.completed", "company", "1", summary, map[string]any{
		"company_name":       name,
		"framework":          fw,
		"start_date":         startDate,
		"account_count":      len(savedAccounts),
		"opening_total":      totalOpening,
		"opening_journal_id": openingJournalID,
	}); err != nil {
		return OnboardingSetupResult{}, err
	}
	if err := tx.Commit(); err != nil {
		return OnboardingSetupResult{}, err
	}

	company, err := a.GetCompany(ctx)
	if err != nil {
		return OnboardingSetupResult{}, err
	}
	return OnboardingSetupResult{
		Company:          company,
		Framework:        fw,
		OpeningJournalID: openingJournalID,
		OpeningTotal:     totalOpening,
		Accounts:         savedAccounts,
	}, nil
}
