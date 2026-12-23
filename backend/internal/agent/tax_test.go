package agent

import (
	"errors"
	"strings"
	"testing"

	"kenshi/internal/ledger"
)

func TestParseKeyValuePPN(t *testing.T) {
	doc := `customer: PT Kopi Kantor
invoice_no: INV-KK-1210
tanggal: 2026-12-01
total: 16.650.000
ppn: Rp 1.650.000
deskripsi: Paket kopi kantor Desember
`
	kind, items, err := ParseDocument("faktur-ppn.txt", doc)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if kind != DocKindSalesInvoice || len(items) != 1 {
		t.Fatalf("unexpected result: kind=%s items=%d", kind, len(items))
	}
	if items[0].Amount != 16_650_000 || items[0].TaxAmount != 1_650_000 {
		t.Fatalf("amount/tax wrong: %+v", items[0])
	}
}

func TestParseRejectsInvalidPPN(t *testing.T) {
	cases := []string{
		"vendor: X\ndate: 2026-12-01\ntotal: 1.000.000\nppn: 1.000.000\n", // tax == total
		"vendor: X\ndate: 2026-12-01\ntotal: 1.000.000\nppn: 2.000.000\n", // tax > total
		"vendor: X\ndate: 2026-12-01\ntotal: 1.000.000\nppn: abc\n",       // not a number
	}
	for _, doc := range cases {
		if _, _, err := ParseDocument("bad-ppn.txt", doc); !errors.Is(err, ErrUnreadableDocument) {
			t.Errorf("expected ErrUnreadableDocument for %q, got %v", doc, err)
		}
	}
}

func TestParseJSONPPN(t *testing.T) {
	doc := `{"type":"sales_invoice","customer":"PT Kopi Kantor","invoice_no":"INV-KK-1299","date":"2026-12-10","total":11100000,"ppn":1100000,"description":"Paket kopi"}`
	_, items, err := ParseDocument("docs.json", doc)
	if err != nil {
		t.Fatalf("parse json: %v", err)
	}
	if items[0].TaxAmount != 1_100_000 || items[0].Amount != 11_100_000 {
		t.Fatalf("json tax wrong: %+v", items[0])
	}
}

func TestBuildBankDraftWithMatchedPPN(t *testing.T) {
	// Outgoing payment matched to a vendor invoice that includes PPN.
	out := ParsedItem{Kind: ItemKindBank, Date: "2026-12-05", Description: "TRANSFER KE UD BIJI KOPI GAYO 1205", Amount: 11_100_000, Direction: "out"}
	sugg := Classify("out", out.Description)
	d, err := BuildBankDraft(BankDraftInput{
		Item: out, Suggestion: sugg, MatchedDescription: "Pembelian biji kopi", MatchNote: MatchNote("INV-BBG-1205", "UD Biji Kopi Gayo", 1), MatchedTax: 1_100_000,
	})
	if err != nil {
		t.Fatalf("draft: %v", err)
	}
	if len(d.Lines) != 3 {
		t.Fatalf("want 3 lines, got %+v", d.Lines)
	}
	if err := ledger.ValidateLines(d.Lines); err != nil {
		t.Fatalf("unbalanced draft: %v", err)
	}
	if d.Lines[0].AccountCode != ledger.AccountCOGS || d.Lines[0].Debit != 10_000_000 {
		t.Fatalf("base debit wrong: %+v", d.Lines[0])
	}
	if d.Lines[1].AccountCode != ledger.AccountVATIn || d.Lines[1].Debit != 1_100_000 {
		t.Fatalf("input VAT debit wrong: %+v", d.Lines[1])
	}
	if d.Lines[2].AccountCode != ledger.AccountBank || d.Lines[2].Credit != 11_100_000 {
		t.Fatalf("bank credit wrong: %+v", d.Lines[2])
	}
	if !strings.Contains(d.Reasoning, "PPN Masukan") || !strings.Contains(d.Reasoning, "Rp1.100.000") {
		t.Fatalf("reasoning should mention PPN: %q", d.Reasoning)
	}

	// Incoming settlement matched to a sales invoice that includes PPN.
	in := ParsedItem{Kind: ItemKindBank, Date: "2026-12-02", Description: "TRANSFER MASUK DARI PT KOPI KANTOR", Amount: 16_650_000, Direction: "in"}
	d2, err := BuildBankDraft(BankDraftInput{
		Item: in, Suggestion: ClassifySalesInvoice(), MatchedDescription: "Paket kopi kantor", MatchNote: MatchNote("INV-KK-1210", "PT Kopi Kantor", 1), MatchedTax: 1_650_000,
	})
	if err != nil {
		t.Fatalf("draft: %v", err)
	}
	if err := ledger.ValidateLines(d2.Lines); err != nil {
		t.Fatalf("unbalanced: %v", err)
	}
	if d2.Lines[0].Debit != 16_650_000 || d2.Lines[1].Credit != 15_000_000 || d2.Lines[2].AccountCode != ledger.AccountVATOut || d2.Lines[2].Credit != 1_650_000 {
		t.Fatalf("incoming PPN lines wrong: %+v", d2.Lines)
	}
}

func TestBuildStandaloneDraftWithPPN(t *testing.T) {
	vendor := ParsedItem{Kind: ItemKindDoc, Date: "2026-12-06", Description: "Kemasan cup", Counterparty: "CV Kemas Nusantara", Amount: 2_220_000, TaxAmount: 220_000, Direction: "out"}
	d, err := BuildStandaloneDraft(DocDraftInput{Item: vendor, Suggestion: Classify("out", vendor.Description)})
	if err != nil {
		t.Fatalf("draft: %v", err)
	}
	if err := ledger.ValidateLines(d.Lines); err != nil {
		t.Fatalf("unbalanced: %v", err)
	}
	if d.Lines[0].Debit != 2_000_000 || d.Lines[1].AccountCode != ledger.AccountVATIn || d.Lines[1].Debit != 220_000 || d.Lines[2].AccountCode != ledger.AccountPayable || d.Lines[2].Credit != 2_220_000 {
		t.Fatalf("vendor PPN lines wrong: %+v", d.Lines)
	}

	sales := ParsedItem{Kind: ItemKindDoc, Date: "2026-12-01", Description: "Paket kopi", Counterparty: "PT Kopi Kantor", Amount: 16_650_000, TaxAmount: 1_650_000, Direction: "in"}
	d2, err := BuildStandaloneDraft(DocDraftInput{Item: sales, Suggestion: ClassifySalesInvoice()})
	if err != nil {
		t.Fatalf("draft: %v", err)
	}
	if d2.Lines[0].AccountCode != ledger.AccountReceivable || d2.Lines[0].Debit != 16_650_000 || d2.Lines[1].Credit != 15_000_000 || d2.Lines[2].AccountCode != ledger.AccountVATOut || d2.Lines[2].Credit != 1_650_000 {
		t.Fatalf("sales PPN lines wrong: %+v", d2.Lines)
	}
}

func TestBuildDraftRejectsTaxAtOrAboveTotal(t *testing.T) {
	item := ParsedItem{Kind: ItemKindDoc, Date: "2026-12-01", Description: "x", Amount: 1000, TaxAmount: 1000, Direction: "out"}
	if _, err := BuildStandaloneDraft(DocDraftInput{Item: item, Suggestion: Classify("out", "x")}); err == nil {
		t.Fatal("tax equal to total must be rejected")
	}
}
