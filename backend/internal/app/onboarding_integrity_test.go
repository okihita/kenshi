package app

import (
	"context"
	"errors"
	"strings"
	"testing"

	"kenshi/internal/ledger"
)

func TestBlankComplianceHasNoDemoLeaksAndGatesEMKM(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)

	ov, err := a.ComplianceOverview(ctx)
	if err != nil {
		t.Fatalf("overview: %v", err)
	}
	if ov.Framework != "SAK_EMKM" {
		t.Fatalf("expected blank framework SAK_EMKM, got %s", ov.Framework)
	}
	if ov.Period.Label == CompliancePeriodLabel {
		t.Fatalf("blank period leaked demo label %q", ov.Period.Label)
	}
	for _, c := range ov.Checks {
		if c.ID == "transition" {
			t.Fatalf("SAK_EMKM blank workspace should not emit transition check: %+v", c)
		}
	}

	disc, err := a.ComplianceDisclosures(ctx)
	if err != nil {
		t.Fatalf("disclosures: %v", err)
	}
	for _, d := range disc.Disclosures {
		if d.Status != "needs_human" || d.ConfirmedAt != nil || d.ConfirmedBy != nil {
			t.Fatalf("blank disclosure leaked confirmed state: %+v", d)
		}
	}
}

func TestOnboardingMultiBankSubAccountsAndYearEnd(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)

	pkp := true
	limit := int64(0)
	conf := 0.95
	res, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName:        "PT Solusi Awan",
		Framework:          "SAK_EMKM",
		StartDate:          "2026-12-01",
		YearEnd:            "03-31",
		Purpose:            "investor",
		Preparer:           "Sinta",
		Approver:           "Raka",
		TaxRegime:          "badan_31e",
		PKP:                &pkp,
		ApprovalLimit:      &limit,
		AutoPostConfidence: &conf,
		Accounts: []OnboardingAccountInput{
			{Name: "Kas Kantor", Kind: "cash", OpeningBalance: 1_000_000},
			{Name: "Bank Mandiri", Kind: "bank", Last4: "1122", OpeningBalance: 20_000_000},
			{Name: "Bank BRI", Kind: "bank", Last4: "3344", OpeningBalance: 5_000_000},
		},
	})
	if err != nil {
		t.Fatalf("onboarding: %v", err)
	}
	if res.Accounts[0].AccountCode != "1-1000" || res.Accounts[1].AccountCode != "1-1100" || res.Accounts[2].AccountCode != "1-1101" {
		t.Fatalf("expected distinct GL sub-accounts, got %+v", res.Accounts)
	}
	if !res.Company.PKP || res.Company.ApprovalLimit != 0 {
		t.Fatalf("expected PKP=true and limit=0, got %+v", res.Company)
	}

	ov, err := a.ComplianceOverview(ctx)
	if err != nil {
		t.Fatalf("compliance overview: %v", err)
	}
	if ov.Profile.YearEnd != "03-31" || ov.Profile.YearEndLabel != "31 Maret" {
		t.Fatalf("year_end formatting broken: %+v", ov.Profile)
	}
	if ov.Profile.Purpose != "investor" || ov.Profile.Preparer != "Sinta" || ov.Profile.Approver != "Raka" {
		t.Fatalf("profile fields not persisted: %+v", ov.Profile)
	}

	disc, err := a.ComplianceDisclosures(ctx)
	if err != nil {
		t.Fatalf("disclosures: %v", err)
	}
	for _, d := range disc.Disclosures {
		if d.ID == "kas-setara-kas" && d.Text != nil {
			if strings.Contains(*d.Text, "Bank BCA") {
				t.Fatalf("C-03 leaked Bank BCA: %s", *d.Text)
			}
			if !strings.Contains(*d.Text, "Bank Mandiri") || !strings.Contains(*d.Text, "Bank BRI") {
				t.Fatalf("C-03 missing registered banks: %s", *d.Text)
			}
		}
		if d.ConfirmedAt != nil {
			t.Fatalf("disclosure %s remained pre-confirmed after onboarding", d.ID)
		}
	}

	cashAns, err := a.AskWithContext(ctx, "Berapa saldo kas dan bank?", AskContext{})
	if err != nil {
		t.Fatalf("ask cash: %v", err)
	}
	if strings.Contains(cashAns.Answer, "Bank BCA") || !strings.Contains(cashAns.Answer, "Bank Mandiri") || !strings.Contains(cashAns.Answer, "Bank BRI") {
		t.Fatalf("cash answer leaked/omitted bank names: %s", cashAns.Answer)
	}
}

func TestPeriodLockEnforcementRolloverAndReopen(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)

	if _, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName: "PT Test Tutup",
		Framework:   "SAK_EMKM",
		StartDate:   "2026-12-01",
		Accounts:    []OnboardingAccountInput{{Name: "Bank Mandiri", Kind: "bank", OpeningBalance: 10_000_000}},
	}); err != nil {
		t.Fatalf("onboarding: %v", err)
	}
	disc, err := a.ComplianceDisclosures(ctx)
	if err != nil {
		t.Fatalf("disclosures: %v", err)
	}
	noteText := "Catatan sudah ditinjau dan disetujui oleh penanggung jawab usaha."
	for _, d := range disc.Disclosures {
		if _, err := a.ConfirmDisclosure(ctx, d.ID, &noteText); err != nil {
			t.Fatalf("confirm %s: %v", d.ID, err)
		}
	}

	closed, err := a.CloseCompliancePeriod(ctx)
	if err != nil {
		t.Fatalf("close period: %v", err)
	}
	if closed.Period.Status != "closed" {
		t.Fatalf("expected closed period, got %+v", closed.Period)
	}

	// Closed period must block ingest, agent run, manual journal, and posting mutations.
	if _, err := a.IngestDocument(ctx, "bank.csv", "Tanggal,Keterangan,Mutasi\n2026-12-05,BIAYA ADMIN,-15000\n"); !errors.Is(err, ErrConflict) {
		t.Fatalf("IngestDocument on closed period expected ErrConflict, got %v", err)
	}
	if _, err := a.RunAgent(ctx); !errors.Is(err, ErrConflict) {
		t.Fatalf("RunAgent on closed period expected ErrConflict, got %v", err)
	}
	if _, err := a.CreateManualJournal(ctx, ManualJournalRequest{
		Date: "2026-12-10", Description: "Jurnal ilegal",
		Lines: []ledger.Line{
			{AccountCode: ledger.AccountSoftware, Debit: 100_000},
			{AccountCode: ledger.AccountBank, Credit: 100_000},
		},
	}); !errors.Is(err, ErrConflict) {
		t.Fatalf("CreateManualJournal on closed period expected ErrConflict, got %v", err)
	}

	// Reopen requires reason >= 5 chars.
	if _, err := a.ReopenCompliancePeriod(ctx, "abc"); !errors.Is(err, ErrInvalid) {
		t.Fatalf("short reopen reason expected ErrInvalid, got %v", err)
	}
	reopened, err := a.ReopenCompliancePeriod(ctx, "Koreksi saldo piutang awal.")
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	if reopened.Period.Status != "open" {
		t.Fatalf("expected reopened period open, got %+v", reopened.Period)
	}

	// Close again, then rollover to Jan 2027.
	if _, err := a.CloseCompliancePeriod(ctx); err != nil {
		t.Fatalf("re-close: %v", err)
	}
	next, err := a.RolloverCompliancePeriod(ctx)
	if err != nil {
		t.Fatalf("rollover: %v", err)
	}
	if next.Period.Key != "2027-01" || next.Period.Status != "open" || len(next.ClosedPeriods) != 1 {
		t.Fatalf("unexpected rollover result: period=%+v closed=%+v", next.Period, next.ClosedPeriods)
	}
}

func TestMasterDataCRUDAndManualOpeningBalances(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)

	// Rename company and toggle PKP.
	pkp := true
	updated, err := a.UpdateCompany(ctx, CompanyPatch{Name: strPtr("CV Awan Digital"), PKP: &pkp})
	if err != nil {
		t.Fatalf("UpdateCompany: %v", err)
	}
	if updated.Name != "CV Awan Digital" || !updated.PKP {
		t.Fatalf("unexpected updated company: %+v", updated)
	}

	// Add cash account with opening balance and custom expense account.
	bank, err := a.CreateCashAccount(ctx, OnboardingAccountInput{Name: "Bank BNI", Kind: "bank", Last4: "7788", OpeningBalance: 15_000_000})
	if err != nil {
		t.Fatalf("CreateCashAccount: %v", err)
	}
	if bank.AccountCode != "1-1100" || !bank.Active {
		t.Fatalf("unexpected bank account: %+v", bank)
	}
	inactive := false
	if _, err := a.UpdateCashAccount(ctx, bank.ID, CashAccountPatch{Name: strPtr("Bank BNI Bisnis"), Active: &inactive}); err != nil {
		t.Fatalf("UpdateCashAccount: %v", err)
	}
	if _, err := a.CreateAccount(ctx, CreateAccountRequest{Code: "6-9400", Name: "Langganan AI & API", Type: ledger.TypeExpense}); err != nil {
		t.Fatalf("CreateAccount: %v", err)
	}

	// Manual journal using custom account + fixed asset + loan.
	j, err := a.CreateManualJournal(ctx, ManualJournalRequest{
		Date:        "2026-12-01",
		Description: "Saldo awal aset tetap, pinjaman, dan piutang",
		Lines: []ledger.Line{
			{AccountCode: ledger.AccountFixedAssets, Debit: 50_000_000},
			{AccountCode: ledger.AccountReceivable, Debit: 10_000_000},
			{AccountCode: ledger.AccountLoans, Credit: 20_000_000},
			{AccountCode: ledger.AccountEquity, Credit: 40_000_000},
		},
	})
	if err != nil {
		t.Fatalf("CreateManualJournal: %v", err)
	}
	if j.Status != "posted" {
		t.Fatalf("expected posted manual journal, got %s", j.Status)
	}
	if _, err := a.CreateManualJournal(ctx, ManualJournalRequest{
		Date:        "2026-12-02",
		Description: "Biaya API custom account",
		Lines: []ledger.Line{
			{AccountCode: "6-9400", Debit: 500_000},
			{AccountCode: "1-1100", Credit: 500_000},
		},
	}); err != nil {
		t.Fatalf("custom account journal failed: %v", err)
	}

	stmts, err := a.ComplianceStatements(ctx)
	if err != nil {
		t.Fatalf("ComplianceStatements: %v", err)
	}
	for _, v := range stmts.Validations {
		if v.Status != "pass" {
			t.Fatalf("validation %s failed after manual journals: %+v", v.ID, v)
		}
	}
}

func TestQARegressionsPeriodArchiveCashFlowEquityAndGuards(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)

	// 1. Setup under SAK_EP so equity and cash_flow validations actively execute.
	if _, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName: "PT Uji Akuntansi",
		Framework:   "SAK_EP",
		StartDate:   "2026-12-01",
		Accounts:    []OnboardingAccountInput{{Name: "Bank Mandiri", Kind: "bank", Last4: "1234", OpeningBalance: 100_000_000}},
	}); err != nil {
		t.Fatalf("onboarding: %v", err)
	}

	// 2. Prefix/type mismatch and reserved cash/bank prefix rejected.
	if _, err := a.CreateAccount(ctx, CreateAccountRequest{Code: "1-9500", Name: "Salah Tipe", Type: ledger.TypeExpense}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid for prefix/type mismatch, got %v", err)
	}
	if _, err := a.CreateAccount(ctx, CreateAccountRequest{Code: "1-1199", Name: "Bank Palsu", Type: ledger.TypeAsset}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid for reserved bank prefix, got %v", err)
	}
	// Valid custom current asset 1-1500 appears in balance sheet statements.
	if _, err := a.CreateAccount(ctx, CreateAccountRequest{Code: "1-1500", Name: "Biaya Dibayar Dimuka", Type: ledger.TypeAsset}); err != nil {
		t.Fatalf("CreateAccount 1-1500: %v", err)
	}

	// 3. Cash fixed-asset purchase (1-2000), cash loan proceeds (2-3000), loan repayment, owner draw (3-2000), prepaid asset (1-1500).
	entries := []ManualJournalRequest{
		{Date: "2026-12-02", Description: "Beli laptop", Lines: []ledger.Line{
			{AccountCode: ledger.AccountFixedAssets, Debit: 20_000_000},
			{AccountCode: ledger.AccountBank, Credit: 20_000_000},
		}},
		{Date: "2026-12-03", Description: "Terima pinjaman", Lines: []ledger.Line{
			{AccountCode: ledger.AccountBank, Debit: 30_000_000},
			{AccountCode: ledger.AccountLoans, Credit: 30_000_000},
		}},
		{Date: "2026-12-04", Description: "Cicilan pokok pinjaman", Lines: []ledger.Line{
			{AccountCode: ledger.AccountLoans, Debit: 5_000_000},
			{AccountCode: ledger.AccountBank, Credit: 5_000_000},
		}},
		{Date: "2026-12-05", Description: "Prive pemilik", Lines: []ledger.Line{
			{AccountCode: ledger.AccountOwnerDraw, Debit: 2_000_000},
			{AccountCode: ledger.AccountBank, Credit: 2_000_000},
		}},
		{Date: "2026-12-06", Description: "Bayar sewa dimuka", Lines: []ledger.Line{
			{AccountCode: "1-1500", Debit: 3_000_000},
			{AccountCode: ledger.AccountBank, Credit: 3_000_000},
		}},
	}
	for _, e := range entries {
		if _, err := a.CreateManualJournal(ctx, e); err != nil {
			t.Fatalf("%s failed: %v", e.Description, err)
		}
	}

	stmts, err := a.ComplianceStatements(ctx)
	if err != nil {
		t.Fatalf("ComplianceStatements: %v", err)
	}
	for _, v := range stmts.Validations {
		if v.Status != "pass" {
			t.Fatalf("SAK_EP validation %s failed: %+v", v.ID, v)
		}
	}
	// Verify custom current asset 1-1500 rendered in current-assets block.
	var foundPrepaid bool
	for _, s := range stmts.Statements {
		if s.ID == "financial_position" {
			for _, b := range s.Blocks {
				if b.Key == "current-assets" {
					for _, l := range b.Lines {
						if l.Key == "asset-1-1500" && l.Amount == 3_000_000 {
							foundPrepaid = true
						}
					}
				}
			}
		}
		if s.ID == "equity" {
			// Verify Saldo laba block foots: 0 + 0 - 2M = -2M.
			for _, b := range s.Blocks {
				if b.Key == "retained" {
					last := b.Lines[len(b.Lines)-1]
					if last.Amount != -2_000_000 {
						t.Fatalf("retained-closing = %d, want -2000000", last.Amount)
					}
				}
			}
		}
	}
	if !foundPrepaid {
		t.Fatal("custom current asset 1-1500 missing from financial_position current-assets block")
	}

	// Equity Q&A must mention ownerDraw when > 0.
	eqAns, err := a.AskComplianceReport(ctx, "Berapa total ekuitas?")
	if err != nil {
		t.Fatalf("AskComplianceReport equity: %v", err)
	}
	if strings.Contains(eqAns.Answer, "Tidak ada dividen/prive") {
		t.Fatalf("equity answer falsely claims no ownerDraw: %s", eqAns.Answer)
	}

	// 4. Close 2026-12, rollover to 2027-01, verify ALL disclosures reset and backdated mutations rejected.
	disc, _ := a.ComplianceDisclosures(ctx)
	txt := "Catatan telah ditinjau dan disetujui sepenuhnya untuk periode ini."
	for _, d := range disc.Disclosures {
		if _, err := a.ConfirmDisclosure(ctx, d.ID, &txt); err != nil {
			t.Fatalf("confirm %s: %v", d.ID, err)
		}
	}
	if _, err := a.CloseCompliancePeriod(ctx); err != nil {
		t.Fatalf("close 2026-12: %v", err)
	}
	next, err := a.RolloverCompliancePeriod(ctx)
	if err != nil {
		t.Fatalf("rollover: %v", err)
	}
	if next.Status.ReadyToClose || next.Status.DisclosuresConfirmed != 0 {
		t.Fatalf("rollover did not reset disclosures: %+v", next.Status)
	}
	if _, err := a.CreateManualJournal(ctx, ManualJournalRequest{
		Date: "2026-12-15", Description: "Backdated mutation",
		Lines: []ledger.Line{
			{AccountCode: ledger.AccountSoftware, Debit: 100_000},
			{AccountCode: ledger.AccountBank, Credit: 100_000},
		},
	}); !errors.Is(err, ErrConflict) {
		t.Fatalf("backdated manual journal into archived closed period should be ErrConflict, got %v", err)
	}
	if _, err := a.IngestDocument(ctx, "bank.csv", "Tanggal,Keterangan,Mutasi\n2026-12-15,ADMIN,-10000\n"); !errors.Is(err, ErrConflict) {
		t.Fatalf("backdated ingest into archived closed period should be ErrConflict, got %v", err)
	}

	// 5. Strict 4-digit last4 validation.
	if _, err := a.CreateCashAccount(ctx, OnboardingAccountInput{Name: "BCA Pendek", Kind: "bank", Last4: "12"}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid for 2-digit last4, got %v", err)
	}
}

func TestOnboardingBlockedWhenCashAccountExists(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.CreateCashAccount(ctx, OnboardingAccountInput{Name: "Kas Awal", Kind: "cash", OpeningBalance: 0}); err != nil {
		t.Fatalf("CreateCashAccount: %v", err)
	}
	if _, err := a.CreateCashAccount(ctx, OnboardingAccountInput{Name: "kas awal", Kind: "cash", OpeningBalance: 0}); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected ErrConflict for duplicate cash account name, got %v", err)
	}
	if _, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName: "PT Konflik", Framework: "SAK_EMKM",
		Accounts: []OnboardingAccountInput{{Name: "Bank Baru", Kind: "bank", OpeningBalance: 0}},
	}); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected ErrConflict when cash_accounts already populated, got %v", err)
	}
}

func TestOnboardingRejectsDuplicateAccountNames(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName: "PT Duplikat", Framework: "SAK_EMKM",
		Accounts: []OnboardingAccountInput{
			{Name: "Kas Kecil", Kind: "cash", OpeningBalance: 0},
			{Name: "kas kecil", Kind: "cash", OpeningBalance: 0},
		},
	}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid for duplicate account names, got %v", err)
	}
}
