package agent

import (
	"testing"

	"kenshi/internal/ledger"
)

func TestBuildBankDraftOutgoingBalanced(t *testing.T) {
	item := ParsedItem{Kind: ItemKindBank, Date: "2026-10-08", Description: "TRANSFER KE UD BIJI KOPI GAYO 1127", Amount: 9_360_000, Direction: "out"}
	sugg := Classify("out", item.Description)
	if sugg.AccountCode != ledger.AccountCOGS {
		t.Fatalf("expected COGS suggestion, got %+v", sugg)
	}
	d, err := BuildBankDraft(BankDraftInput{Item: item, Suggestion: sugg})
	if err != nil {
		t.Fatalf("draft error: %v", err)
	}
	if err := ledger.ValidateLines(d.Lines); err != nil {
		t.Fatalf("invalid draft: %v", err)
	}
	if d.Lines[0].AccountCode != ledger.AccountCOGS || d.Lines[0].Debit != 9_360_000 {
		t.Fatalf("debit leg wrong: %+v", d.Lines[0])
	}
	if d.Lines[1].AccountCode != ledger.AccountBank || d.Lines[1].Credit != 9_360_000 {
		t.Fatalf("credit leg wrong: %+v", d.Lines[1])
	}
	if d.Confidence >= 0.97 {
		t.Fatalf("unmatched confidence should stay at rule confidence, got %.2f", d.Confidence)
	}
}

func TestBuildBankDraftIncomingAndMatchedBoost(t *testing.T) {
	item := ParsedItem{Kind: ItemKindBank, Date: "2026-10-05", Description: "TRANSFER MASUK DARI PT KOPI KANTOR", Amount: 29_100_000, Direction: "in"}
	sugg := Classify("in", item.Description)
	d, err := BuildBankDraft(BankDraftInput{
		Item:               item,
		Suggestion:         sugg,
		MatchedDescription: "Paket kopi kantor Oktober",
		MatchNote:          MatchNote("INV-KK-1001", "PT Kopi Kantor", 1),
	})
	if err != nil {
		t.Fatalf("draft error: %v", err)
	}
	if err := ledger.ValidateLines(d.Lines); err != nil {
		t.Fatalf("invalid draft: %v", err)
	}
	if d.Lines[0].AccountCode != ledger.AccountBank || d.Lines[0].Debit != 29_100_000 {
		t.Fatalf("bank debit wrong: %+v", d.Lines[0])
	}
	if d.Lines[1].AccountCode != ledger.AccountSales {
		t.Fatalf("revenue credit wrong: %+v", d.Lines[1])
	}
	if d.Confidence < 0.97 {
		t.Fatalf("matched draft confidence should be >= 0.97, got %.2f", d.Confidence)
	}
	if d.Description != "Paket kopi kantor Oktober" {
		t.Fatalf("description should come from the matched invoice, got %q", d.Description)
	}
	if d.Reasoning == "" {
		t.Fatal("draft should carry reasoning")
	}
}

func TestBuildBankDraftRejectsBadAmount(t *testing.T) {
	item := ParsedItem{Date: "2026-10-08", Description: "x", Amount: 0, Direction: "out"}
	if _, err := BuildBankDraft(BankDraftInput{Item: item, Suggestion: Classify("out", "x")}); err == nil {
		t.Fatal("zero amount must be rejected")
	}
}

func TestBuildStandaloneDraftVendorBill(t *testing.T) {
	item := ParsedItem{
		Kind: ItemKindDoc, Date: "2026-11-28", Description: "Kemasan cup 12 oz & label",
		Counterparty: "CV Kemas Nusantara", Reference: "INV-KN-3390", Amount: 1_850_000, Direction: "out", Raw: "...",
	}
	sugg := Classify("out", item.Description)
	d, err := BuildStandaloneDraft(DocDraftInput{Item: item, Suggestion: sugg})
	if err != nil {
		t.Fatalf("draft error: %v", err)
	}
	if err := ledger.ValidateLines(d.Lines); err != nil {
		t.Fatalf("invalid draft: %v", err)
	}
	if d.Lines[0].AccountCode != ledger.AccountPackaging || d.Lines[0].Debit != 1_850_000 {
		t.Fatalf("expense debit wrong: %+v", d.Lines[0])
	}
	if d.Lines[1].AccountCode != ledger.AccountPayable || d.Lines[1].Credit != 1_850_000 {
		t.Fatalf("payable credit wrong: %+v", d.Lines[1])
	}
	if d.Confidence > 0.88 {
		t.Fatalf("accrual confidence should be discounted, got %.2f", d.Confidence)
	}
}

func TestBuildStandaloneDraftSalesInvoice(t *testing.T) {
	item := ParsedItem{
		Kind: ItemKindDoc, Date: "2026-11-04", Description: "Paket kopi kantor November",
		Counterparty: "PT Kopi Kantor", Reference: "INV-KK-1012", Amount: 29_900_000, Direction: "in",
	}
	d, err := BuildStandaloneDraft(DocDraftInput{Item: item, Suggestion: ClassifySalesInvoice()})
	if err != nil {
		t.Fatalf("draft error: %v", err)
	}
	if err := ledger.ValidateLines(d.Lines); err != nil {
		t.Fatalf("invalid draft: %v", err)
	}
	if d.Lines[0].AccountCode != ledger.AccountReceivable || d.Lines[0].Debit != 29_900_000 {
		t.Fatalf("receivable debit wrong: %+v", d.Lines[0])
	}
	if d.Lines[1].AccountCode != ledger.AccountSales || d.Lines[1].Credit != 29_900_000 {
		t.Fatalf("revenue credit wrong: %+v", d.Lines[1])
	}
}
