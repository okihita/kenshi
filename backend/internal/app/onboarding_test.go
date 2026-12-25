package app

import (
	"context"
	"errors"
	"testing"

	"kenshi/internal/ledger"
)

func TestSetupOnboardingHappyPathAndConflict(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)

	ovBefore, err := a.Overview(ctx)
	if err != nil {
		t.Fatalf("overview before: %v", err)
	}
	if !ovBefore.NeedsOnboarding {
		t.Fatal("expected blank DB to have NeedsOnboarding=true")
	}

	res, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName: "Warung Kopi Nusantara",
		Framework:   "SAK_EMKM",
		StartDate:   "2026-12-01",
		Accounts: []OnboardingAccountInput{
			{Name: "Kas Tunai", Kind: "cash", OpeningBalance: 2_500_000},
			{Name: "Bank BCA", Kind: "bank", Last4: "4821", OpeningBalance: 25_000_000},
			{Name: "Bank Mandiri", Kind: "bank", Last4: "9012", OpeningBalance: 10_000_000},
		},
	})
	if err != nil {
		t.Fatalf("SetupOnboarding: %v", err)
	}
	if res.OpeningTotal != 37_500_000 || res.OpeningJournalID == "" {
		t.Fatalf("unexpected opening result: total=%d journal=%s", res.OpeningTotal, res.OpeningJournalID)
	}
	if len(res.Accounts) != 3 {
		t.Fatalf("expected 3 accounts, got %d", len(res.Accounts))
	}

	// Verify balanced opening journal (Dr Kas + Dr Bank = Cr Modal Pemilik).
	j, err := a.GetJournal(ctx, res.OpeningJournalID)
	if err != nil {
		t.Fatalf("GetJournal: %v", err)
	}
	if err := ledger.ValidateLines(j.Lines); err != nil {
		t.Fatalf("opening journal unbalanced: %v", err)
	}

	ovAfter, err := a.Overview(ctx)
	if err != nil {
		t.Fatalf("overview after: %v", err)
	}
	if ovAfter.NeedsOnboarding {
		t.Fatal("expected NeedsOnboarding=false after onboarding")
	}
	if ovAfter.Metrics.CashBalance != 2_500_000 || ovAfter.Metrics.BankBalance != 35_000_000 {
		t.Fatalf("unexpected balances: cash=%d bank=%d", ovAfter.Metrics.CashBalance, ovAfter.Metrics.BankBalance)
	}

	// Second call must return 409 Conflict.
	if _, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName: "Duplicate Corp",
		Framework:   "SAK_EP",
		Accounts:    []OnboardingAccountInput{{Name: "Kas", Kind: "cash", OpeningBalance: 0}},
	}); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected ErrConflict on duplicate onboarding, got %v", err)
	}
}

func TestSetupOnboardingZeroBalanceAndValidation(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)

	badCases := []struct {
		name string
		req  OnboardingSetupRequest
	}{
		{"empty name", OnboardingSetupRequest{Framework: "SAK_EMKM", Accounts: []OnboardingAccountInput{{Name: "Kas", Kind: "cash", OpeningBalance: 0}}}},
		{"bad framework", OnboardingSetupRequest{CompanyName: "PT A", Framework: "IFRS", Accounts: []OnboardingAccountInput{{Name: "Kas", Kind: "cash", OpeningBalance: 0}}}},
		{"empty accounts", OnboardingSetupRequest{CompanyName: "PT A", Framework: "SAK_EP", Accounts: nil}},
		{"bad kind", OnboardingSetupRequest{CompanyName: "PT A", Framework: "SAK_EP", Accounts: []OnboardingAccountInput{{Name: "Kripto", Kind: "crypto", OpeningBalance: 0}}}},
		{"negative balance", OnboardingSetupRequest{CompanyName: "PT A", Framework: "SAK_EP", Accounts: []OnboardingAccountInput{{Name: "Kas", Kind: "cash", OpeningBalance: -1}}}},
		{"bad last4", OnboardingSetupRequest{CompanyName: "PT A", Framework: "SAK_EP", Accounts: []OnboardingAccountInput{{Name: "BCA", Kind: "bank", Last4: "12ab", OpeningBalance: 0}}}},
		{"bad date", OnboardingSetupRequest{CompanyName: "PT A", Framework: "SAK_EP", StartDate: "2026-13-99", Accounts: []OnboardingAccountInput{{Name: "Kas", Kind: "cash", OpeningBalance: 0}}}},
		{"int64 overflow", OnboardingSetupRequest{CompanyName: "PT A", Framework: "SAK_EP", Accounts: []OnboardingAccountInput{
			{Name: "Bank A", Kind: "bank", OpeningBalance: 5_000_000_000_000_000_000},
			{Name: "Bank B", Kind: "bank", OpeningBalance: 5_000_000_000_000_000_000},
		}}},
	}
	for _, tc := range badCases {
		if _, err := a.SetupOnboarding(ctx, tc.req); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: expected ErrInvalid, got %v", tc.name, err)
		}
	}

	// Zero-balance onboarding succeeds without creating an empty journal.
	res, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName: "Studio Baru",
		Framework:   "SAK_EP",
		Accounts:    []OnboardingAccountInput{{Name: "Bank BCA", Kind: "bank", Last4: "0001", OpeningBalance: 0}},
	})
	if err != nil {
		t.Fatalf("zero-balance onboarding: %v", err)
	}
	if res.OpeningJournalID != "" {
		t.Fatalf("expected no opening journal for zero total, got %s", res.OpeningJournalID)
	}
	ov, err := a.Overview(ctx)
	if err != nil {
		t.Fatalf("overview: %v", err)
	}
	if ov.NeedsOnboarding {
		t.Fatal("expected NeedsOnboarding=false after zero-balance setup")
	}
}
