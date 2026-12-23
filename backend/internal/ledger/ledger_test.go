package ledger

import (
	"errors"
	"testing"
)

func TestChartOfAccountsIsWellFormed(t *testing.T) {
	seen := map[string]bool{}
	for _, a := range Accounts() {
		if a.Code == "" || a.Name == "" || a.Type == "" {
			t.Fatalf("incomplete account: %+v", a)
		}
		if seen[a.Code] {
			t.Fatalf("duplicate account code %q", a.Code)
		}
		seen[a.Code] = true
		switch a.Type {
		case TypeAsset, TypeLiability, TypeEquity, TypeRevenue, TypeExpense:
		default:
			t.Fatalf("account %s has unknown type %q", a.Code, a.Type)
		}
	}
	if !seen[AccountBank] || !seen[AccountCOGS] || !seen[AccountPayable] {
		t.Fatal("core accounts missing from chart")
	}
}

func TestValidateLines(t *testing.T) {
	valid := []Line{
		{AccountCode: AccountCOGS, Debit: 9_360_000, Memo: "Biji kopi"},
		{AccountCode: AccountBank, Credit: 9_360_000, Memo: "Biji kopi"},
	}
	if err := ValidateLines(valid); err != nil {
		t.Fatalf("expected valid journal, got %v", err)
	}

	cases := []struct {
		name  string
		lines []Line
	}{
		{"too few lines", []Line{{AccountCode: AccountBank, Debit: 1}}},
		{"unknown account", []Line{{AccountCode: "9-9999", Debit: 1}, {AccountCode: AccountBank, Credit: 1}}},
		{"both sides", []Line{{AccountCode: AccountCOGS, Debit: 1, Credit: 1}, {AccountCode: AccountBank, Credit: 1}}},
		{"neither side", []Line{{AccountCode: AccountCOGS}, {AccountCode: AccountBank, Credit: 1}}},
		{"negative", []Line{{AccountCode: AccountCOGS, Debit: -1}, {AccountCode: AccountBank, Credit: -1}}},
		{"unbalanced", []Line{{AccountCode: AccountCOGS, Debit: 2}, {AccountCode: AccountBank, Credit: 1}}},
		{"zero", []Line{{AccountCode: AccountCOGS, Debit: 0}, {AccountCode: AccountBank, Credit: 0}}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateLines(tc.lines)
			if err == nil {
				t.Fatalf("expected error for %s", tc.name)
			}
			if !errors.Is(err, ErrInvalid) {
				t.Fatalf("expected ErrInvalid, got %v", err)
			}
		})
	}
}

func TestReverseKeepsBalanceAndAmount(t *testing.T) {
	lines := []Line{
		{AccountCode: AccountSales, Debit: 38_400_000},
		{AccountCode: AccountBank, Credit: 38_400_000},
	}
	rev := Reverse(lines)
	if err := ValidateLines(rev); err != nil {
		t.Fatalf("reversal must be valid: %v", err)
	}
	if got, want := JournalAmount(rev), JournalAmount(lines); got != want {
		t.Fatalf("amount changed: got %d want %d", got, want)
	}
	if rev[0].Credit != lines[0].Debit || rev[1].Debit != lines[1].Credit {
		t.Fatalf("reversal did not swap sides: %+v", rev)
	}
}

func TestIsCOGS(t *testing.T) {
	if !IsCOGS(AccountCOGS) {
		t.Fatal("5-1000 should be COGS")
	}
	if IsCOGS(AccountRent) {
		t.Fatal("6-1000 is not COGS")
	}
}
