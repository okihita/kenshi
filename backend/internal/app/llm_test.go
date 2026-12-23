package app

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"kenshi/internal/agent"
)

func TestAmbiguousItemUsesLLMWhenConfigured(t *testing.T) {
	ctx := context.Background()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test-key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, _ = fmt.Fprint(w, `{"choices":[{"message":{"content":"{\"account_code\":\"6-7000\",\"confidence\":0.83,\"reasoning\":\"Pembelian perlengkapan perawatan mesin.\"}"}}]}`)
	}))
	defer srv.Close()

	a := newTestApp(t, WithLLM(agent.NewLLM(srv.URL, "test-key", "test-model")))
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.90); err != nil {
		t.Fatal(err)
	}
	// The keyword rules cannot place this transaction (0.55), so the LLM is asked.
	if _, err := a.IngestDocument(ctx, "bank.csv", "Tanggal,Keterangan,Mutasi\n2026-12-03,TRANSFER KE ANDI 0921,-350000\n"); err != nil {
		t.Fatal(err)
	}
	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	j, err := a.GetJournal(ctx, run.JournalIDs[0])
	if err != nil {
		t.Fatal(err)
	}
	if j.Lines[0].AccountCode != "6-7000" {
		t.Fatalf("expected LLM account 6-7000, got %s", j.Lines[0].AccountCode)
	}
	if !strings.Contains(j.Reasoning, "perlengkapan perawatan") {
		t.Fatalf("LLM reasoning should be carried into the draft: %q", j.Reasoning)
	}
	if j.Confidence != 0.83 {
		t.Fatalf("confidence = %.2f, want LLM's 0.83", j.Confidence)
	}
	// 0.83 is below the 0.90 threshold, so even under the amount limit it waits for a human.
	if j.Status != "draft" {
		t.Fatalf("LLM suggestion below the confidence threshold must stay draft, got %s", j.Status)
	}
	if !strings.Contains(j.Reasoning, "Dicocokkan") && len(j.Sources) == 0 {
		t.Fatal("draft should still cite its source document")
	}
	if len(j.Sources) == 0 {
		t.Fatal("draft should cite the bank row")
	}
}

func TestLLMFailureFallsBackToDeterministicRule(t *testing.T) {
	ctx := context.Background()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error":"boom"}`))
	}))
	defer srv.Close()

	a := newTestApp(t, WithLLM(agent.NewLLM(srv.URL, "test-key", "test-model")))
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.90); err != nil {
		t.Fatal(err)
	}
	if _, err := a.IngestDocument(ctx, "bank.csv", "Tanggal,Keterangan,Mutasi\n2026-12-03,TRANSFER KE ANDI 0921,-350000\n"); err != nil {
		t.Fatal(err)
	}
	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatalf("a failing LLM must not fail the agent run: %v", err)
	}
	j, err := a.GetJournal(ctx, run.JournalIDs[0])
	if err != nil {
		t.Fatal(err)
	}
	if j.Lines[0].AccountCode != "6-9000" || j.Status != "draft" {
		t.Fatalf("fallback should keep the conservative rule suggestion as a draft, got account=%s status=%s", j.Lines[0].AccountCode, j.Status)
	}
}

func TestConfidentRuleDoesNotCallLLM(t *testing.T) {
	ctx := context.Background()
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		_, _ = fmt.Fprint(w, `{"choices":[{"message":{"content":"{\"account_code\":\"6-7000\",\"confidence\":0.99,\"reasoning\":\"x\"}"}}]}`)
	}))
	defer srv.Close()

	a := newTestApp(t, WithLLM(agent.NewLLM(srv.URL, "test-key", "test-model")))
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.90); err != nil {
		t.Fatal(err)
	}
	// "SEWA RUKO" matches the rent rule at 0.96 — the LLM must stay untouched.
	if _, err := a.IngestDocument(ctx, "bank.csv", "Tanggal,Keterangan,Mutasi\n2026-12-09,SEWA RUKO JL BRAGA,-7500000\n"); err != nil {
		t.Fatal(err)
	}
	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatal(err)
	}
	j, err := a.GetJournal(ctx, run.JournalIDs[0])
	if err != nil {
		t.Fatal(err)
	}
	if calls != 0 {
		t.Fatalf("LLM should not be called for confident rule matches, got %d calls", calls)
	}
	if j.Lines[0].AccountCode != "6-1000" {
		t.Fatalf("expected rent account, got %s", j.Lines[0].AccountCode)
	}
}
