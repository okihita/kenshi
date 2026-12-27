package app

import (
	"testing"

	"kenshi/internal/ledger"
)

func TestNormalizeCounterpartyName(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"  UD Biji Kopi Gayo! ", "ud biji kopi gayo"},
		{"PT. Kopi-Kantor (Jakarta)", "pt kopi kantor jakarta"},
		{"CV/Susu_Segar   Lembang", "cv susu segar lembang"},
		{"   ", ""},
	}
	for _, tc := range cases {
		if got := normalizeCounterpartyName(tc.in); got != tc.want {
			t.Fatalf("normalizeCounterpartyName(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestLookupCounterpartyInList(t *testing.T) {
	list := []Counterparty{
		{
			ID:                 "cp_1",
			Name:               "UD Biji Kopi Gayo",
			NormalizedName:     "ud biji kopi gayo",
			Aliases:            []string{"Biji Kopi Gayo", "Gayo Roastery"},
			DefaultAccountCode: "5-1000",
			DefaultDirection:   "out",
			HitCount:           4,
		},
	}
	if cp, ok := lookupCounterpartyInList(list, "UD. Biji Kopi Gayo"); !ok || cp.ID != "cp_1" {
		t.Fatalf("expected primary match, got ok=%v cp=%+v", ok, cp)
	}
	if cp, ok := lookupCounterpartyInList(list, "gayo roastery!"); !ok || cp.ID != "cp_1" {
		t.Fatalf("expected alias match, got ok=%v cp=%+v", ok, cp)
	}
	if _, ok := lookupCounterpartyInList(list, "Unknown Vendor"); ok {
		t.Fatalf("expected no match for unknown vendor")
	}
}

func TestPrimaryJournalCategory(t *testing.T) {
	j := Journal{
		Lines: []ledger.Line{
			{AccountCode: "5-1000", Debit: 2_000_000},
			{AccountCode: "1-1400", Debit: 220_000},
			{AccountCode: "2-1000", Credit: 2_220_000},
		},
	}
	dir, code, ok := primaryJournalCategory(j)
	if !ok || dir != "out" || code != "5-1000" {
		t.Fatalf("got (%v, %q, %q), want (true, out, 5-1000)", ok, dir, code)
	}
	revID := "JR-1"
	rev := Journal{ReverseOf: &revID, Lines: j.Lines}
	if _, _, ok := primaryJournalCategory(rev); ok {
		t.Fatalf("expected reversal journal to be skipped")
	}
}
