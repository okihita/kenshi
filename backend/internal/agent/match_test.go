package agent

import "testing"

func TestMatchInvoicesPairsBankWithInvoice(t *testing.T) {
	banks := []MatchCandidate{
		{Date: "2026-10-08", Amount: 9_360_000, Direction: "out", Text: "TRANSFER KE UD BIJI KOPI GAYO 1127"},
		{Date: "2026-10-12", Amount: 4_200_000, Direction: "out", Text: "PEMBELIAN SUSU CV SUSU SEGAR LEMBANG"},
		{Date: "2026-10-20", Amount: 18_000_000, Direction: "out", Text: "GAJI KARYAWAN OKT"},
	}
	docs := []MatchCandidate{
		{Date: "2026-10-07", Amount: 9_360_000, Direction: "out", Text: "Pembelian biji kopi Arabika Gayo 60 kg UD Biji Kopi Gayo", Reference: "INV-BBG-1127"},
		{Date: "2026-10-11", Amount: 4_200_000, Direction: "out", Text: "Pembelian susu segar 140 liter CV Susu Segar Lembang", Reference: "INV-SSL-2210"},
		{Date: "2026-10-05", Amount: 29_100_000, Direction: "in", Text: "Paket kopi kantor PT Kopi Kantor", Reference: "INV-KK-1001"},
	}
	matches := MatchInvoices(banks, docs, 7)
	if len(matches) != 2 {
		t.Fatalf("got %d matches, want 2: %+v", len(matches), matches)
	}
	byBank := map[int]Match{}
	for _, m := range matches {
		byBank[m.BankIndex] = m
	}
	if m, ok := byBank[0]; !ok || m.DocIndex != 0 {
		t.Fatalf("bank[0] should match doc[0]: %+v", matches)
	}
	if m, ok := byBank[1]; !ok || m.DocIndex != 1 {
		t.Fatalf("bank[1] should match doc[1]: %+v", matches)
	}
	if _, ok := byBank[2]; ok {
		t.Fatalf("salary line should not match any doc: %+v", matches)
	}
}

func TestMatchRequiresSameDirectionAmountAndWindow(t *testing.T) {
	banks := []MatchCandidate{
		{Date: "2026-10-08", Amount: 9_360_000, Direction: "out", Text: "TRANSFER KE UD BIJI KOPI GAYO"},
		{Date: "2026-10-08", Amount: 1_000_000, Direction: "out", Text: "TRANSFER KE UD BIJI KOPI GAYO"},
		{Date: "2026-10-25", Amount: 9_360_000, Direction: "out", Text: "TRANSFER KE UD BIJI KOPI GAYO"},
	}
	docs := []MatchCandidate{
		{Date: "2026-10-07", Amount: 9_360_000, Direction: "out", Text: "UD Biji Kopi Gayo", Reference: "INV-BBG-1127"},
		{Date: "2026-10-07", Amount: 9_360_000, Direction: "in", Text: "UD Biji Kopi Gayo", Reference: "INV-BBG-1127"},
		{Date: "2026-10-07", Amount: 9_990_000, Direction: "out", Text: "UD Biji Kopi Gayo", Reference: "INV-BBG-9999"},
	}
	matches := MatchInvoices(banks, docs, 7)
	if len(matches) != 1 || matches[0].BankIndex != 0 || matches[0].DocIndex != 0 {
		t.Fatalf("only bank[0] should match doc[0] (others: wrong amount/direction/date): %+v", matches)
	}
}

func TestMatchIsOneToOneGreedy(t *testing.T) {
	banks := []MatchCandidate{
		{Date: "2026-10-08", Amount: 500_000, Direction: "out", Text: "TRANSFER KE TOKO MAJU"},
		{Date: "2026-10-09", Amount: 500_000, Direction: "out", Text: "TRANSFER KE TOKO MAJU"},
	}
	docs := []MatchCandidate{
		{Date: "2026-10-08", Amount: 500_000, Direction: "out", Text: "Toko Maju", Reference: "INV-001"},
	}
	matches := MatchInvoices(banks, docs, 7)
	if len(matches) != 1 {
		t.Fatalf("one document must match at most one bank line, got %+v", matches)
	}
}

func TestMatchReferenceOnlyOverlap(t *testing.T) {
	banks := []MatchCandidate{{Date: "2026-10-08", Amount: 77_000, Direction: "out", Text: "QR 8821-9931 BIAYA"}}
	docs := []MatchCandidate{{Date: "2026-10-08", Amount: 77_000, Direction: "out", Text: "Pembelian", Reference: "INV-8821"}}
	if m := MatchInvoices(banks, docs, 7); len(m) != 1 {
		t.Fatalf("shared invoice token should be enough, got %+v", m)
	}
}
