package app

import (
	"context"
	"errors"
	"strings"
	"testing"
)

func TestAskIntentsOnSeededBooks(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.SeedDemo(ctx); err != nil {
		t.Fatalf("seed: %v", err)
	}
	cases := []struct {
		question string
		intent   string
		contains []string
		sources  bool
	}{
		{"Kenapa margin November turun?", "margin", []string{"80,8%", "84,9%", "HPP Bahan Baku", "Rp3.340.000"}, true},
		{"Ke mana uang pergi bulan ini?", "expenses", []string{"Gaji & Tunjangan", "Rp18.000.000", "HPP Bahan Baku"}, true},
		{"Berapa laba bersih November?", "profit", []string{"Rp46.555.000", "Laba bersih Nov 2026"}, true},
		{"Berapa penjualan November?", "revenue", []string{"Rp88.000.000", "turun Rp2.000.000"}, true},
		{"Berapa utang usaha saat ini?", "receivables_payables", []string{"Utang Usaha"}, false},
		{"Berapa saldo kas dan bank?", "cash", []string{"Rp136.480.000", "Bank BCA"}, false},
		{"Berapa pajak bulan ini?", "tax", []string{"PPN"}, false},
		{"Ringkas kondisi bisnis", "summary", []string{"penjualan Rp88.000.000", "laba bersih Rp46.555.000"}, true},
		{"halo", "summary", []string{"Ringkasan"}, true},
	}
	for _, tc := range cases {
		res, err := a.Ask(ctx, tc.question)
		if err != nil {
			t.Errorf("Ask(%q): %v", tc.question, err)
			continue
		}
		if res.Intent != tc.intent {
			t.Errorf("Ask(%q) intent = %s, want %s (answer: %s)", tc.question, res.Intent, tc.intent, res.Answer)
		}
		for _, sub := range tc.contains {
			if !strings.Contains(res.Answer, sub) {
				t.Errorf("Ask(%q) answer missing %q:\n%s", tc.question, sub, res.Answer)
			}
		}
		if tc.sources && len(res.Sources) == 0 {
			t.Errorf("Ask(%q) should cite sources", tc.question)
		}
		for _, s := range res.Sources {
			if !strings.HasPrefix(s.JournalID, "JR-") || s.Label == "" || s.Amount <= 0 {
				t.Errorf("Ask(%q) has malformed source: %+v", tc.question, s)
			}
		}
	}
}

func TestAskRequiresQuestion(t *testing.T) {
	a := newTestApp(t)
	if _, err := a.Ask(context.Background(), "   "); !errors.Is(err, ErrInvalid) {
		t.Fatalf("empty question should be ErrInvalid, got %v", err)
	}
}

func TestAskOnEmptyBooks(t *testing.T) {
	a := newTestApp(t)
	res, err := a.Ask(context.Background(), "Kenapa margin turun?")
	if err != nil {
		t.Fatalf("ask: %v", err)
	}
	if res.Intent != "margin" || !strings.Contains(res.Answer, "Belum cukup data") {
		t.Fatalf("unexpected empty-books answer: %+v", res)
	}
	res, err = a.Ask(context.Background(), "Berapa saldo kas dan bank?")
	if err != nil {
		t.Fatalf("ask: %v", err)
	}
	if res.Intent != "cash" || !strings.Contains(res.Answer, "Rp0") {
		t.Fatalf("unexpected cash answer: %+v", res)
	}
}

func TestAskRecordsAuditEvent(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.SeedDemo(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := a.Ask(ctx, "Berapa laba bersih November?"); err != nil {
		t.Fatal(err)
	}
	events, err := a.AuditEvents(ctx, 1)
	if err != nil {
		t.Fatal(err)
	}
	if len(events) == 0 || events[0].Action != "question.asked" {
		t.Fatalf("latest audit event should be the question, got %+v", events)
	}
}
