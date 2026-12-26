package app

import (
	"context"
	"errors"
	"strings"
	"testing"

	"kenshi/internal/ledger"
)

func TestPowerFeaturesEndToEnd(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)

	// 1. Onboarding with 2 liquid accounts -> Overview.CashBalances reports both.
	if _, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName: "PT Power Test",
		Framework:   "SAK_EMKM",
		StartDate:   "2026-12-01",
		Accounts: []OnboardingAccountInput{
			{Name: "Kas Kecil", Kind: "cash", OpeningBalance: 2_000_000},
			{Name: "Bank BCA", Kind: "bank", Last4: "4455", OpeningBalance: 20_000_000},
		},
	}); err != nil {
		t.Fatalf("onboarding: %v", err)
	}
	ov, err := a.Overview(ctx)
	if err != nil {
		t.Fatalf("overview: %v", err)
	}
	if len(ov.CashBalances) != 2 || ov.CashBalances[0].Balance != 2_000_000 || ov.CashBalances[1].Balance != 20_000_000 {
		t.Fatalf("unexpected CashBalances: %+v", ov.CashBalances)
	}

	// 2. Split loan repayment (Pokok + Bunga) builds balanced 3-line draft.
	loanDraft, err := a.CreateManualIntentJournal(ctx, ManualIntentRequest{
		Intent:              "out",
		Date:                "2026-12-05",
		Amount:              5_000_000,
		InterestAmount:      500_000,
		FromAccountCode:     "1-1100",
		CategoryAccountCode: ledger.AccountLoans,
		Description:         "Cicilan KUR Desember",
	})
	if err != nil {
		t.Fatalf("split loan create: %v", err)
	}
	if len(loanDraft.Lines) != 3 || loanDraft.Amount != 5_500_000 {
		t.Fatalf("expected 3-line 5.5M loan draft, got %+v", loanDraft)
	}
	if _, err := a.CreateManualIntentJournal(ctx, ManualIntentRequest{
		Intent:              "out",
		Date:                "2026-12-05",
		Amount:              5_000_000,
		InterestAmount:      -100,
		FromAccountCode:     "1-1100",
		CategoryAccountCode: ledger.AccountLoans,
		Description:         "Negative interest",
	}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid on negative interest, got %v", err)
	}

	// 3. Inline edit draft before approving.
	edited, err := a.UpdateDraftJournal(ctx, loanDraft.ID, UpdateDraftRequest{
		Date:        "2026-12-06",
		Description: "Cicilan KUR Desember (koreksi)",
		Lines: []ledger.Line{
			{AccountCode: ledger.AccountLoans, Debit: 5_000_000, Memo: "Pokok"},
			{AccountCode: ledger.AccountBankFees, Debit: 500_000, Memo: "Bunga"},
			{AccountCode: "1-1100", Credit: 5_500_000, Memo: "Bank BCA"},
		},
	})
	if err != nil {
		t.Fatalf("UpdateDraftJournal: %v", err)
	}
	if edited.Date != "2026-12-06" || edited.Description != "Cicilan KUR Desember (koreksi)" {
		t.Fatalf("draft edit did not persist: %+v", edited)
	}
	// Reject unbalanced draft update.
	if _, err := a.UpdateDraftJournal(ctx, loanDraft.ID, UpdateDraftRequest{
		Date:        "2026-12-06",
		Description: "Unbalanced",
		Lines: []ledger.Line{
			{AccountCode: ledger.AccountLoans, Debit: 5_000_000},
			{AccountCode: "1-1100", Credit: 4_000_000},
		},
	}); !errors.Is(err, ledger.ErrInvalid) {
		t.Fatalf("expected ledger.ErrInvalid on unbalanced edit, got %v", err)
	}

	// 4. Batch approve skips manual draft missing required proof.
	batchRes, err := a.BatchApproveDrafts(ctx, 0.95)
	if err != nil {
		t.Fatalf("BatchApproveDrafts: %v", err)
	}
	if batchRes.ApprovedCount != 0 || batchRes.SkippedCount != 1 {
		t.Fatalf("expected manual draft missing proof to be skipped, got %+v", batchRes)
	}

	// 5. Duplicate creates a fresh draft dated today and never auto-posts.
	dup, err := a.DuplicateJournal(ctx, edited.ID)
	if err != nil {
		t.Fatalf("DuplicateJournal: %v", err)
	}
	if dup.ID == edited.ID || dup.Status != "draft" || dup.Amount != 5_500_000 {
		t.Fatalf("unexpected duplicate: %+v", dup)
	}

	// Editing a posted journal must fail with ErrConflict.
	posted, err := a.ApproveJournal(ctx, edited.ID)
	if err != nil {
		t.Fatalf("approve edited: %v", err)
	}
	if _, err := a.UpdateDraftJournal(ctx, posted.ID, UpdateDraftRequest{
		Date:        "2026-12-06",
		Description: "Should fail",
		Lines:       posted.Lines,
	}); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected ErrConflict editing posted journal, got %v", err)
	}

	// 6. ExportCSV handles all 3 kinds and neutralizes formula injection.
	if sanitizeCSVCell("=SUM(A1)") != "'=SUM(A1)" {
		t.Fatalf("formula injection not sanitized")
	}
	for _, kind := range []string{"ledger", "trial-balance", "income-statement"} {
		csvBytes, fname, err := a.ExportCSV(ctx, kind)
		if err != nil || len(csvBytes) == 0 || !strings.HasSuffix(fname, ".csv") {
			t.Fatalf("ExportCSV(%s) failed: err=%v len=%d fname=%s", kind, err, len(csvBytes), fname)
		}
	}

	// 7. Reconciliation returns non-nil empty list on clean DB.
	recon, err := a.Reconciliation(ctx)
	if err != nil || recon.Items == nil {
		t.Fatalf("Reconciliation failed: err=%v items=%v", err, recon.Items)
	}
}
