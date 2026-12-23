package app

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"kenshi/internal/ledger"
)

func newTestApp(t *testing.T, opts ...Option) *App {
	t.Helper()
	a, err := Open(filepath.Join(t.TempDir(), "test.db"), opts...)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { a.Close() })
	return a
}

func TestSeedDemoProducesExpectedBooks(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	s, err := a.SeedDemo(ctx)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	if s.Documents != 9 || s.Journals != 31 || s.Pending != 3 || s.Reversed != 1 {
		t.Fatalf("unexpected seed summary: %+v", s)
	}
	if _, err := a.SeedDemo(ctx); !errors.Is(err, ErrAlreadySeeded) {
		t.Fatalf("second seed should return ErrAlreadySeeded, got %v", err)
	}

	ov, err := a.Overview(ctx)
	if err != nil {
		t.Fatalf("overview: %v", err)
	}
	if ov.Company.Name != SeedCompanyName {
		t.Fatalf("company name = %q", ov.Company.Name)
	}
	if ov.UnprocessedItems != 0 {
		t.Fatalf("unprocessed items after seed = %d, want 0", ov.UnprocessedItems)
	}
	if ov.PendingCount != 3 || ov.Reversed != 1 || ov.Journals != 31 {
		t.Fatalf("counts wrong: pending=%d reversed=%d journals=%d", ov.PendingCount, ov.Reversed, ov.Journals)
	}
	m := ov.Metrics
	if m.RevenueLatest != 88_000_000 || m.RevenuePrevious != 90_000_000 {
		t.Fatalf("revenue metrics wrong: %+v", m)
	}
	if m.BankBalance != 136_480_000 {
		t.Fatalf("bank balance = %d, want 136480000", m.BankBalance)
	}
	if m.GrossMarginLatest != 0.808 || m.GrossMarginPrior != 0.8493 || m.MarginDeltaPts != -4.13 {
		t.Fatalf("margin metrics wrong: %+v", m)
	}
	if len(ov.Months) != 2 {
		t.Fatalf("months = %d, want 2", len(ov.Months))
	}
	oct, nov := ov.Months[0], ov.Months[1]
	if oct.Month != "2026-10" || oct.Label != "Okt 2026" || oct.Revenue != 90_000_000 || oct.COGS != 13_560_000 || oct.Opex != 31_515_000 || oct.NetProfit != 44_925_000 {
		t.Fatalf("October P&L wrong: %+v", oct)
	}
	if nov.Month != "2026-11" || nov.Revenue != 88_000_000 || nov.COGS != 16_900_000 || nov.Opex != 24_545_000 || nov.NetProfit != 46_555_000 {
		t.Fatalf("November P&L wrong: %+v", nov)
	}

	// The three drafts left for the human reviewer.
	pending, err := a.ListJournals(ctx, "draft")
	if err != nil {
		t.Fatalf("list drafts: %v", err)
	}
	if len(pending) != 3 {
		t.Fatalf("drafts = %d, want 3", len(pending))
	}
	var sawAndi, sawRent, sawBill bool
	for _, j := range pending {
		switch {
		case strings.Contains(j.Description, "ANDI"):
			sawAndi = true
			if j.Confidence >= 0.8 {
				t.Fatalf("Andi draft should be low confidence, got %.2f", j.Confidence)
			}
		case strings.Contains(strings.ToLower(j.Description), "sewa ruko"):
			sawRent = true
			if j.Confidence < 0.9 {
				t.Fatalf("rent draft should be confident, got %.2f", j.Confidence)
			}
		case strings.Contains(strings.ToLower(j.Description), "kemasan cup"):
			sawBill = true
			if j.Amount != 1_850_000 {
				t.Fatalf("AP bill amount = %d", j.Amount)
			}
			// accrual: expense debit / payable credit
			if len(j.Lines) != 2 || j.Lines[1].AccountCode != ledger.AccountPayable || j.Lines[1].Credit != 1_850_000 {
				t.Fatalf("AP bill lines wrong: %+v", j.Lines)
			}
		}
	}
	if !sawAndi || !sawRent || !sawBill {
		t.Fatalf("missing expected drafts: andi=%v rent=%v bill=%v", sawAndi, sawRent, sawBill)
	}

	// Trial balance must balance (double-entry holds).
	tb, err := a.TrialBalance(ctx)
	if err != nil {
		t.Fatalf("trial balance: %v", err)
	}
	if !tb.Balanced || tb.TotalDebit != tb.TotalCredit {
		t.Fatalf("trial balance not balanced: %d vs %d", tb.TotalDebit, tb.TotalCredit)
	}

	// A second agent run must be a no-op: every item was consumed, including
	// the invoices matched to bank lines.
	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatalf("second run: %v", err)
	}
	if run.Processed != 0 || len(run.JournalIDs) != 0 {
		t.Fatalf("second run should process nothing, got %+v", run)
	}

	// Audit trail records the reversal and the agent runs.
	events, err := a.AuditEvents(ctx, 200)
	if err != nil {
		t.Fatalf("audit: %v", err)
	}
	actions := map[string]int{}
	for _, e := range events {
		actions[e.Action]++
	}
	for _, want := range []string{"journal.reversed", "journal.auto_posted", "journal.drafted", "journal.approved", "journal.opening", "agent.run", "settings.updated", "document.ingested"} {
		if actions[want] == 0 {
			t.Errorf("audit trail missing action %q", want)
		}
	}

	// The reversed journal has an offsetting reversal with the same amount and
	// the original is marked reversed (never deleted from the ledger).
	var reversed, reversal *Journal
	all, err := a.ListJournals(ctx, "")
	if err != nil {
		t.Fatalf("list all: %v", err)
	}
	for i := range all {
		j := all[i]
		if j.Status == "reversed" {
			reversed = &all[i]
		}
		if j.ReverseOf != nil {
			reversal = &all[i]
		}
	}
	if reversed == nil || reversal == nil {
		t.Fatalf("expected one reversed journal and one reversal journal")
	}
	if reversed.ReversedBy == nil || *reversed.ReversedBy != reversal.ID {
		t.Fatalf("reversed link wrong: %+v -> %v", reversed.ID, reversed.ReversedBy)
	}
	if reversal.ReverseOf == nil || *reversal.ReverseOf != reversed.ID || reversal.Amount != reversed.Amount {
		t.Fatalf("reversal link/amount wrong: %+v", reversal)
	}
}

func TestIngestRunApproveReverseFlow(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.90); err != nil {
		t.Fatalf("settings: %v", err)
	}

	csv := "Tanggal,Keterangan,Mutasi\n" +
		"2026-10-02,SETTLEMENT GOFOOD,5000000\n" +
		"2026-10-08,TRANSFER KE UD BIJI KOPI GAYO 1127,-9360000\n"
	bankRes, err := a.IngestDocument(ctx, "bank.csv", csv)
	if err != nil {
		t.Fatalf("ingest bank: %v", err)
	}
	if bankRes.Document.Kind != "bank_statement" || len(bankRes.Items) != 2 {
		t.Fatalf("bank ingest unexpected: %+v", bankRes)
	}
	invoice := "vendor: UD Biji Kopi Gayo\ninvoice_no: INV-BBG-1127\ndate: 2026-10-07\ntotal: 9.360.000\ndescription: Pembelian biji kopi Arabika Gayo 60 kg\n"
	docRes, err := a.IngestDocument(ctx, "invoice.txt", invoice)
	if err != nil {
		t.Fatalf("ingest invoice: %v", err)
	}
	if docRes.Document.Kind != "invoice" {
		t.Fatalf("invoice kind = %q", docRes.Document.Kind)
	}

	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if run.Matched != 1 {
		t.Fatalf("matched = %d, want 1", run.Matched)
	}
	if run.DraftsCreated != 2 || run.AutoPosted != 0 || run.PendingApproval != 2 {
		t.Fatalf("run result unexpected: %+v", run)
	}
	if run.Processed != 3 {
		t.Fatalf("processed items = %d, want 3 (2 bank + 1 matched invoice)", run.Processed)
	}

	items, err := a.ListSourceItems(ctx, 50)
	if err != nil {
		t.Fatalf("list items: %v", err)
	}
	for _, it := range items {
		if !it.Processed {
			t.Errorf("item %d (%s) should be processed after run", it.ID, it.Description)
		}
	}

	journalID := run.JournalIDs[0]
	j, err := a.GetJournal(ctx, journalID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if j.Status != "draft" || j.CanReverse {
		t.Fatalf("new draft status wrong: %+v", j.Status)
	}
	// Matched bank journal cites both documents: bank statement + invoice.
	var matched *Journal
	all, _ := a.ListJournals(ctx, "draft")
	for i := range all {
		if len(all[i].Sources) == 2 {
			matched = &all[i]
		}
	}
	if matched == nil {
		t.Fatalf("expected matched journal with two sources, drafts: %+v", all)
	}
	if matched.Confidence < 0.97 || matched.Lines[0].AccountCode != ledger.AccountCOGS {
		t.Fatalf("matched journal unexpected: conf=%.2f lines=%+v", matched.Confidence, matched.Lines)
	}

	// Approve the first draft (GoFood revenue), then check ledger and trial balance.
	posted, err := a.ApproveJournal(ctx, journalID)
	if err != nil {
		t.Fatalf("approve: %v", err)
	}
	if posted.Status != "posted" || posted.PostedAt == nil || !posted.CanReverse {
		t.Fatalf("approval result wrong: status=%s postedAt=%v canReverse=%v", posted.Status, posted.PostedAt, posted.CanReverse)
	}
	tb, err := a.TrialBalance(ctx)
	if err != nil {
		t.Fatalf("tb: %v", err)
	}
	if !tb.Balanced || tb.TotalDebit != 5_000_000 {
		t.Fatalf("trial balance after approve wrong: %+v", tb)
	}
	// Approving again must conflict.
	if _, err := a.ApproveJournal(ctx, journalID); !errors.Is(err, ErrConflict) {
		t.Fatalf("re-approve should conflict, got %v", err)
	}

	// Reverse (24h undo): ledger nets to zero, both entries remain.
	reversed, err := a.ReverseJournal(ctx, journalID)
	if err != nil {
		t.Fatalf("reverse: %v", err)
	}
	if reversed.Status != "reversed" || reversed.ReversedBy == nil || reversed.CanReverse {
		t.Fatalf("reversal state wrong: %+v", reversed)
	}
	rev, err := a.GetJournal(ctx, *reversed.ReversedBy)
	if err != nil {
		t.Fatalf("get reversal: %v", err)
	}
	if rev.ReverseOf == nil || *rev.ReverseOf != journalID || rev.Amount != 5_000_000 || rev.Status != "posted" {
		t.Fatalf("reversal journal wrong: %+v", rev)
	}
	balances, err := a.ledgerBalances(ctx, a.db)
	if err != nil {
		t.Fatalf("balances: %v", err)
	}
	if balances[ledger.AccountBank] != 0 || balances[ledger.AccountSales] != 0 {
		t.Fatalf("ledger should net to zero after reversal: %+v", balances)
	}
	// Reversing again conflicts; reversing the reversal conflicts too.
	if _, err := a.ReverseJournal(ctx, journalID); !errors.Is(err, ErrConflict) {
		t.Fatalf("second reverse should conflict, got %v", err)
	}
	if _, err := a.ReverseJournal(ctx, rev.ID); !errors.Is(err, ErrConflict) {
		t.Fatalf("reversing a reversal should conflict, got %v", err)
	}
}

func TestRejectDraft(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.90); err != nil {
		t.Fatal(err)
	}
	_, err := a.IngestDocument(ctx, "bank.csv", "Tanggal,Keterangan,Mutasi\n2026-10-10,SEWA RUKO JL BRAGA,−7500000\n")
	if err == nil {
		t.Fatal("expected error for invalid minus sign (unicode)")
	}
	_, err = a.IngestDocument(ctx, "bank.csv", "Tanggal,Keterangan,Mutasi\n2026-10-10,SEWA RUKO JL BRAGA,-7500000\n")
	if err != nil {
		t.Fatalf("ingest: %v", err)
	}
	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	id := run.JournalIDs[0]
	rejected, err := a.RejectJournal(ctx, id, "Sewa sudah dibayar di muka")
	if err != nil {
		t.Fatalf("reject: %v", err)
	}
	if rejected.Status != "rejected" || rejected.RejectReason != "Sewa sudah dibayar di muka" || rejected.RejectedAt == nil {
		t.Fatalf("reject result wrong: %+v", rejected)
	}
	if _, err := a.ApproveJournal(ctx, id); !errors.Is(err, ErrConflict) {
		t.Fatalf("approve after reject should conflict, got %v", err)
	}
	if _, err := a.RejectJournal(ctx, id, "lagi"); !errors.Is(err, ErrConflict) {
		t.Fatalf("reject twice should conflict, got %v", err)
	}
	lines, err := a.Ledger(ctx, 50)
	if err != nil {
		t.Fatal(err)
	}
	if len(lines) != 0 {
		t.Fatalf("rejected draft must not reach the ledger, got %d lines", len(lines))
	}
}

func TestAutoPostRequiresLimitAndConfidence(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.95); err != nil {
		t.Fatal(err)
	}
	csv := "Tanggal,Keterangan,Mutasi\n" +
		"2026-10-23,INTERNET INDIHOME,-800000\n" + // conf 0.95, 800k <= limit → auto
		"2026-10-28,BIAYA ADMIN BANK,-15000\n" //   conf 0.90 < 0.95 → draft
	_, err := a.IngestDocument(ctx, "bank.csv", csv)
	if err != nil {
		t.Fatal(err)
	}
	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if run.AutoPosted != 1 || run.PendingApproval != 1 {
		t.Fatalf("want 1 auto and 1 pending, got %+v", run)
	}
	all, _ := a.ListJournals(ctx, "")
	for _, j := range all {
		if strings.Contains(j.Description, "INTERNET") && (j.Status != "posted" || !j.AutoPosted) {
			t.Fatalf("internet should be auto-posted: %+v", j)
		}
		if strings.Contains(j.Description, "ADMIN") && j.Status != "draft" {
			t.Fatalf("admin (conf below threshold) should stay draft: %+v", j)
		}
	}
	// Raising the limit lets a previously-too-large item auto-post.
	if _, err := a.UpdateSettings(ctx, 1_000_000_000, 0.90); err != nil {
		t.Fatal(err)
	}
	_, err = a.IngestDocument(ctx, "bank2.csv", "Tanggal,Keterangan,Mutasi\n2026-11-15,GAJI KARYAWAN NOV,-18000000\n")
	if err != nil {
		t.Fatal(err)
	}
	run2, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if run2.AutoPosted != 1 || run2.PendingApproval != 0 {
		t.Fatalf("with a huge limit the salary should auto-post: %+v", run2)
	}
}

func TestReversalExpiresAfter24Hours(t *testing.T) {
	ctx := context.Background()
	current := time.Date(2026, 12, 23, 1, 0, 0, 0, time.UTC)
	a := newTestApp(t, WithClock(func() time.Time { return current }))
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.90); err != nil {
		t.Fatal(err)
	}
	_, err := a.IngestDocument(ctx, "bank.csv", "Tanggal,Keterangan,Mutasi\n2026-12-01,BIAYA ADMIN BANK,-15000\n")
	if err != nil {
		t.Fatal(err)
	}
	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if run.AutoPosted != 1 {
		t.Fatalf("expected auto-post, got %+v", run)
	}
	id := run.JournalIDs[0]
	j, err := a.GetJournal(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if !j.CanReverse || j.ReversibleTill == nil {
		t.Fatalf("journal should be reversible right after posting: %+v", j)
	}

	current = current.Add(24*time.Hour + time.Second)
	j, err = a.GetJournal(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if j.CanReverse {
		t.Fatal("journal should no longer be reversible after 24h")
	}
	if _, err := a.ReverseJournal(ctx, id); !errors.Is(err, ErrUndoExpired) {
		t.Fatalf("expected ErrUndoExpired, got %v", err)
	}
}

func TestIngestRejectsBadInput(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	cases := []struct{ filename, content string }{
		{"", "x"},
		{"a.txt", ""},
		{"a.txt", "halo tanpa format"},
		{"a.csv", "Tanggal,Keterangan,Mutasi\nbukan tanggal,abc,xx\n"},
	}
	for _, tc := range cases {
		if _, err := a.IngestDocument(ctx, tc.filename, tc.content); !errors.Is(err, ErrInvalid) {
			t.Errorf("IngestDocument(%q) expected ErrInvalid, got %v", tc.filename, err)
		}
	}
}

func TestUpdateSettingsValidation(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.UpdateSettings(ctx, -1, 0.9); !errors.Is(err, ErrInvalid) {
		t.Errorf("negative limit should be invalid, got %v", err)
	}
	if _, err := a.UpdateSettings(ctx, 1000, 1.5); !errors.Is(err, ErrInvalid) {
		t.Errorf("confidence > 1 should be invalid, got %v", err)
	}
	c, err := a.UpdateSettings(ctx, 2_500_000, 0.8)
	if err != nil {
		t.Fatalf("valid update: %v", err)
	}
	if c.ApprovalLimit != 2_500_000 || c.AutoPostConfidence != 0.8 {
		t.Fatalf("settings not saved: %+v", c)
	}
}

func TestOpeningBalanceJournalBalances(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if err := a.insertOpeningBalance(ctx, "2026-10-01", 45_000_000); err != nil {
		t.Fatalf("opening: %v", err)
	}
	tb, err := a.TrialBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !tb.Balanced || tb.TotalDebit != 45_000_000 {
		t.Fatalf("opening journal should keep the trial balance balanced: %+v", tb)
	}
}
