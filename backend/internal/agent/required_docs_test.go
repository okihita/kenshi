package agent

import (
	"strings"
	"testing"

	"kenshi/internal/ledger"
)

func TestRequiredDocsForRules(t *testing.T) {
	hasKey := func(docs []RequiredDoc, key string) bool {
		for _, d := range docs {
			if d.Key == key {
				return true
			}
		}
		return false
	}
	hasMemo := func(memos []string, sub string) bool {
		for _, m := range memos {
			if strings.Contains(m, sub) {
				return true
			}
		}
		return false
	}

	rent := RequiredDocsFor("out", ledger.AccountRent, 7_500_000, false)
	if !hasKey(rent.RequiredDocs, "rent_agreement") || !hasKey(rent.RequiredDocs, "payment_proof") {
		t.Fatalf("rent docs missing: %+v", rent)
	}
	if !hasMemo(rent.TaxMemos, "PPh Final 4(2)") || !hasMemo(rent.TaxMemos, "Bea Meterai") {
		t.Fatalf("rent memos missing: %+v", rent.TaxMemos)
	}

	cogsNonPKP := RequiredDocsFor("out", ledger.AccountCOGS, 1_000_000, false)
	if hasKey(cogsNonPKP.RequiredDocs, "efaktur_in") {
		t.Fatalf("non-PKP should not require efaktur_in: %+v", cogsNonPKP)
	}
	cogsPKP := RequiredDocsFor("out", ledger.AccountCOGS, 1_000_000, true)
	if !hasKey(cogsPKP.RequiredDocs, "efaktur_in") {
		t.Fatalf("PKP should require efaktur_in: %+v", cogsPKP)
	}

	salary := RequiredDocsFor("out", ledger.AccountSalary, 10_000_000, false)
	if !hasKey(salary.RequiredDocs, "payroll_sheet") || !hasMemo(salary.TaxMemos, "PPh 21") {
		t.Fatalf("salary rules mismatch: %+v", salary)
	}

	mkt := RequiredDocsFor("out", ledger.AccountMarketing, 2_000_000, false)
	if !hasMemo(mkt.TaxMemos, "PPh 23") {
		t.Fatalf("marketing missing PPh 23 memo: %+v", mkt)
	}

	transfer := RequiredDocsFor("transfer", ledger.AccountBank, 3_000_000, true)
	if len(transfer.RequiredDocs) != 1 || transfer.RequiredDocs[0].Key != "transfer_proof" || len(transfer.TaxMemos) != 0 {
		t.Fatalf("transfer rules mismatch: %+v", transfer)
	}

	smallOp := RequiredDocsFor("out", ledger.AccountUtilities, 250_000, false)
	if len(smallOp.RequiredDocs) != 1 || smallOp.RequiredDocs[0].Key != "receipt" || len(smallOp.TaxMemos) != 0 {
		t.Fatalf("small ops rules mismatch: %+v", smallOp)
	}

	salesPKP := RequiredDocsFor("in", ledger.AccountSales, 6_000_000, true)
	if !hasKey(salesPKP.RequiredDocs, "efaktur_out") || !hasMemo(salesPKP.TaxMemos, "Bea Meterai") {
		t.Fatalf("sales PKP rules mismatch: %+v", salesPKP)
	}

	exactThreshold := RequiredDocsFor("out", ledger.AccountUtilities, 5_000_000, false)
	if hasMemo(exactThreshold.TaxMemos, "Bea Meterai") {
		t.Fatalf("exact Rp5.000.000 should not trigger Bea Meterai memo (UU 10/2020 strictly > 5M): %+v", exactThreshold.TaxMemos)
	}
	overThreshold := RequiredDocsFor("out", ledger.AccountUtilities, 5_000_001, false)
	if !hasMemo(overThreshold.TaxMemos, "Bea Meterai") {
		t.Fatalf("Rp5.000.001 should trigger Bea Meterai memo: %+v", overThreshold.TaxMemos)
	}

	rentPKP := RequiredDocsFor("out", ledger.AccountRent, 10_000_000, true)
	if !hasKey(rentPKP.RequiredDocs, "efaktur_in") {
		t.Fatalf("PKP rent should list efaktur_in: %+v", rentPKP)
	}
	fixedPKP := RequiredDocsFor("out", ledger.AccountFixedAssets, 10_000_000, true)
	if !hasKey(fixedPKP.RequiredDocs, "efaktur_in") {
		t.Fatalf("PKP fixed asset should list efaktur_in: %+v", fixedPKP)
	}
	arIn := RequiredDocsFor("in", ledger.AccountReceivable, 2_000_000, false)
	if !hasKey(arIn.RequiredDocs, "sales_invoice") || !hasKey(arIn.RequiredDocs, "payment_proof") {
		t.Fatalf("AR settlement rules mismatch: %+v", arIn)
	}
	apOut := RequiredDocsFor("out", ledger.AccountPayable, 2_000_000, false)
	if !hasKey(apOut.RequiredDocs, "vendor_invoice") || !hasKey(apOut.RequiredDocs, "payment_proof") {
		t.Fatalf("AP settlement rules mismatch: %+v", apOut)
	}
	loanOut := RequiredDocsFor("out", ledger.AccountLoans, 5_000_000, false)
	if !hasMemo(loanOut.TaxMemos, "beban bunga terpisah") {
		t.Fatalf("loan repayment missing interest split memo: %+v", loanOut.TaxMemos)
	}
}
