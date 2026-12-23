package app

import (
	"context"
	"errors"
	"strings"
	"testing"

	"kenshi/internal/ledger"
)

func TestSalesInvoiceWithPPNCreatesThreeLineDraftAndTaxReport(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.90); err != nil {
		t.Fatal(err)
	}
	inv := "customer: PT Kopi Kantor\ninvoice_no: INV-KK-1210\ntanggal: 2026-12-01\ntotal: 16.650.000\nppn: Rp 1.650.000\ndeskripsi: Paket kopi kantor Desember\n"
	res, err := a.IngestDocument(ctx, "faktur-ppn.txt", inv)
	if err != nil {
		t.Fatalf("ingest: %v", err)
	}
	if len(res.Items) != 1 || res.Items[0].TaxAmount != 1_650_000 {
		t.Fatalf("tax_amount not persisted: %+v", res.Items)
	}
	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if run.DraftsCreated != 1 || run.PendingApproval != 1 || run.AutoPosted != 0 {
		t.Fatalf("run result unexpected: %+v", run)
	}
	j, err := a.GetJournal(ctx, run.JournalIDs[0])
	if err != nil {
		t.Fatal(err)
	}
	if j.Amount != 16_650_000 || len(j.Lines) != 3 {
		t.Fatalf("journal amount/lines wrong: amount=%d lines=%+v", j.Amount, j.Lines)
	}
	if err := ledger.ValidateLines(j.Lines); err != nil {
		t.Fatalf("journal must remain balanced: %v", err)
	}
	if j.Lines[0].AccountCode != ledger.AccountReceivable || j.Lines[0].Debit != 16_650_000 {
		t.Fatalf("receivable line wrong: %+v", j.Lines[0])
	}
	if j.Lines[1].AccountCode != ledger.AccountSales || j.Lines[1].Credit != 15_000_000 {
		t.Fatalf("sales line should be the base without PPN: %+v", j.Lines[1])
	}
	if j.Lines[2].AccountCode != ledger.AccountVATOut || j.Lines[2].Credit != 1_650_000 {
		t.Fatalf("PPN Keluaran credit wrong: %+v", j.Lines[2])
	}
	if !strings.Contains(j.Reasoning, "PPN Keluaran") {
		t.Fatalf("reasoning should mention PPN Keluaran: %q", j.Reasoning)
	}

	// Nothing is in the tax report until the draft is approved and posted.
	rep, err := a.TaxReport(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if rep.OutputVAT != 0 || rep.InputVAT != 0 {
		t.Fatalf("draft must not appear in tax report yet: %+v", rep)
	}

	if _, err := a.ApproveJournal(ctx, j.ID); err != nil {
		t.Fatalf("approve: %v", err)
	}
	rep, err = a.TaxReport(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if rep.OutputVAT != 1_650_000 || rep.InputVAT != 0 || rep.Payable != 1_650_000 {
		t.Fatalf("tax report wrong after posting: %+v", rep)
	}
	if len(rep.OutputSources) != 1 || rep.OutputSources[0].JournalID != j.ID || rep.OutputSources[0].Amount != 1_650_000 {
		t.Fatalf("output sources wrong: %+v", rep.OutputSources)
	}

	ans, err := a.Ask(ctx, "Berapa pajak bulan ini?")
	if err != nil {
		t.Fatalf("ask: %v", err)
	}
	if ans.Intent != "tax" {
		t.Fatalf("intent = %s, want tax", ans.Intent)
	}
	for _, want := range []string{"PPN Keluaran Rp1.650.000", "PPN Masukan Rp0", "kurang bayar Rp1.650.000"} {
		if !strings.Contains(ans.Answer, want) {
			t.Errorf("tax answer missing %q:\n%s", want, ans.Answer)
		}
	}
	if len(ans.Sources) == 0 || ans.Sources[0].JournalID != j.ID {
		t.Fatalf("tax answer should cite the journal: %+v", ans.Sources)
	}
}

func TestMatchedVendorInvoiceWithPPNSplitsInputVAT(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	if _, err := a.UpdateSettings(ctx, 1_000_000, 0.90); err != nil {
		t.Fatal(err)
	}
	csv := "Tanggal,Keterangan,Mutasi\n2026-12-05,TRANSFER KE UD BIJI KOPI GAYO 1205,-11.100.000\n"
	if _, err := a.IngestDocument(ctx, "bank-des.csv", csv); err != nil {
		t.Fatal(err)
	}
	inv := "vendor: UD Biji Kopi Gayo\ninvoice_no: INV-BBG-1205\ndate: 2026-12-04\ntotal: Rp 11.100.000\nppn: Rp 1.100.000\ndescription: Pembelian biji kopi Arabika Gayo 60 kg\n"
	if _, err := a.IngestDocument(ctx, "invoice-biji-kopi-1205.txt", inv); err != nil {
		t.Fatal(err)
	}
	run, err := a.RunAgent(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if run.Matched != 1 || run.DraftsCreated != 1 || run.PendingApproval != 1 {
		t.Fatalf("run result unexpected: %+v", run)
	}
	j, err := a.GetJournal(ctx, run.JournalIDs[0])
	if err != nil {
		t.Fatal(err)
	}
	if j.Confidence < 0.97 {
		t.Fatalf("matched journal should be confident, got %.2f", j.Confidence)
	}
	if len(j.Lines) != 3 || j.Lines[0].AccountCode != ledger.AccountCOGS || j.Lines[0].Debit != 10_000_000 ||
		j.Lines[1].AccountCode != ledger.AccountVATIn || j.Lines[1].Debit != 1_100_000 ||
		j.Lines[2].AccountCode != ledger.AccountBank || j.Lines[2].Credit != 11_100_000 {
		t.Fatalf("matched PPN lines wrong: %+v", j.Lines)
	}
	if len(j.Sources) != 2 {
		t.Fatalf("matched journal should cite both documents: %+v", j.Sources)
	}
	if _, err := a.ApproveJournal(ctx, j.ID); err != nil {
		t.Fatal(err)
	}
	rep, err := a.TaxReport(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if rep.InputVAT != 1_100_000 || rep.OutputVAT != 0 || rep.Payable != -1_100_000 {
		t.Fatalf("tax report wrong: %+v", rep)
	}
	if len(rep.InputSources) != 1 || rep.InputSources[0].JournalID != j.ID {
		t.Fatalf("input sources wrong: %+v", rep.InputSources)
	}
	// Trial balance still balances with the VAT accounts in play.
	tb, err := a.TrialBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !tb.Balanced || tb.TotalDebit != tb.TotalCredit {
		t.Fatalf("trial balance unbalanced: %+v", tb)
	}
	// Reversal of the journal also removes its effect from the tax recap.
	if _, err := a.ReverseJournal(ctx, j.ID); err != nil {
		t.Fatalf("reverse: %v", err)
	}
	rep, err = a.TaxReport(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if rep.InputVAT != 0 || rep.Payable != 0 {
		t.Fatalf("reversed journal must net out of the tax report: %+v", rep)
	}
}

func TestIngestRejectsInvalidPPNAtAPILevel(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	// "ppn" larger than the stated total can only slip through a malformed
	// document; the parser rejects it, which surfaces as ErrInvalid.
	bad := "vendor: X\ndate: 2026-12-01\ntotal: 100.000\nppn: 500.000\n"
	if _, err := a.IngestDocument(ctx, "bad.txt", bad); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid, got %v", err)
	}
}
