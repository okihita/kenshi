// Command eval runs a deterministic golden dataset against Kenshi's
// classification, PPN-splitting, and double-entry drafting pipeline and
// prints accuracy, calibration, and invariant metrics.
package main

import (
	"fmt"
	"os"

	"kenshi/internal/agent"
	"kenshi/internal/ledger"
)

type evalCase struct {
	name            string
	direction       string
	description     string
	amount          int64
	matchedTax      int64
	wantAccount     string
	wantLowConf     bool // expects fallback confidence < 0.70 for human review
}

var goldenCases = []evalCase{
	// Revenue / inflows
	{"GoFood settlement", "in", "SETTLEMENT GOFOOD 05/12/2026 BATCH 8821", 9_900_000, 0, ledger.AccountSales, false},
	{"GrabFood payout", "in", "TRSF GRABFOOD MERBABU KOPI", 4_250_000, 0, ledger.AccountSales, false},
	{"ShopeeFood payout", "in", "CR SHOPEEFOOD SETTLEMENT NOV", 3_180_000, 0, ledger.AccountSales, false},
	{"QRIS batch settlement", "in", "SETTLEMENT QRIS BCA MERCHANT 1205", 6_740_000, 0, ledger.AccountSales, false},
	{"TikTok Shop payout", "in", "TIKTOK SHOP PAYOUT KOPI LERENG", 2_890_000, 0, ledger.AccountSales, false},
	{"Direct B2B sales with PPN", "in", "TRANSFER MASUK INV-2026-119 CAFE SENJA", 11_100_000, 1_100_000, ledger.AccountSales, false},
	{"Bank interest income", "in", "JASA GIRO BULAN NOVEMBER 2026", 145_000, 0, ledger.AccountOtherIncome, false},
	{"Supplier refund", "in", "REFUND PENGEMBALIAN DANA KEMASAN RUSAK", 320_000, 0, ledger.AccountOtherIncome, false},
	{"Ambiguous inflow fallback", "in", "CR 009182736455 MISC", 500_000, 0, ledger.AccountOtherIncome, true},

	// Expenses / outflows
	{"Barista payroll", "out", "GAJI KARYAWAN BARISTA NOVEMBER 2026", 14_500_000, 0, ledger.AccountSalary, false},
	{"Employee THR", "out", "TUNJANGAN THR TIM OPERASIONAL", 6_000_000, 0, ledger.AccountSalary, false},
	{"Green beans COGS with PPN", "out", "UD BIJI KOPI GAYO INV-1127 GREEN BEAN", 5_550_000, 550_000, ledger.AccountCOGS, false},
	{"Milk and syrup COGS", "out", "BELI SUSU UHT DAN SIRUP VANILA", 1_850_000, 0, ledger.AccountCOGS, false},
	{"Packaging cups and lids", "out", "CV KEMAS NUSANTARA CUP DAN SEDOTAN", 1_200_000, 0, ledger.AccountPackaging, false},
	{"Shopfront rent", "out", "SEWA RUKO JL MERBABU DES 2026", 8_000_000, 0, ledger.AccountRent, false},
	{"Electricity PLN", "out", "PEMBAYARAN LISTRIK PLN TOKEN OUTLET", 1_450_000, 0, ledger.AccountUtilities, false},
	{"Internet IndiHome", "out", "TAGIHAN INTERNET INDIHOME KAFE", 485_000, 0, ledger.AccountUtilities, false},
	{"Paid ads marketing", "out", "IKLAN PROMOSI INSTAGRAM ADS NOV", 950_000, 0, ledger.AccountMarketing, false},
	{"Courier GrabExpress", "out", "ONGKIR GRABEXPRESS KIRIM ROAST BEAN", 125_000, 0, ledger.AccountTransport, false},
	{"Espresso machine repair", "out", "SERVIS MESIN ESPRESSO KALIBRASI GROUP", 780_000, 0, ledger.AccountMaintenance, false},
	{"Bank admin fee", "out", "BIAYA ADMIN BANK BCA NOVEMBER", 25_000, 0, ledger.AccountBankFees, false},
	{"Tax remittance PPh/PPN", "out", "SETORAN PAJAK PPH FINAL UMKM NOV", 440_000, 0, ledger.AccountTax, false},
	{"Ambiguous transfer fallback", "out", "TRSF E-BANKING DB 990123 ANDI", 750_000, 0, ledger.AccountOtherExpense, true},
	{"Known edge: rent with bank fee", "out", "SEWA RUKO + MATERAI", 8_010_000, 0, ledger.AccountRent, false},
	{"Known edge: courier milk", "out", "KIRIM SUSU FRESH BARISTA", 420_000, 0, ledger.AccountCOGS, false},
}

func main() {
	var (
		exactCorrect     int
		validDir         int
		balancedDrafts   int
		vatSplitChecked  int
		vatSplitCorrect  int
		lowConfExpected  int
		lowConfMatched   int
		failures         []string
	)

	for _, tc := range goldenCases {
		s := agent.Classify(tc.direction, tc.description)
		if agent.ValidForDirection(s.AccountCode, tc.direction) {
			validDir++
		}
		if s.AccountCode == tc.wantAccount {
			exactCorrect++
		} else {
			failures = append(failures, fmt.Sprintf("  MISS [%s]: got %s (conf=%.2f), want %s", tc.name, s.AccountCode, s.Confidence, tc.wantAccount))
		}
		if tc.wantLowConf {
			lowConfExpected++
			if s.Confidence < 0.70 {
				lowConfMatched++
			} else {
				failures = append(failures, fmt.Sprintf("  CONF [%s]: expected <0.70 fallback, got %.2f", tc.name, s.Confidence))
			}
		}

		draft, err := agent.BuildBankDraft(agent.BankDraftInput{
			Item: agent.ParsedItem{
				Date:        "2026-12-05",
				Description: tc.description,
				Amount:      tc.amount,
				Direction:   tc.direction,
			},
			Suggestion: s,
			MatchedTax: tc.matchedTax,
		})
		if err == nil && ledger.ValidateLines(draft.Lines) == nil {
			balancedDrafts++
		} else {
			failures = append(failures, fmt.Sprintf("  BAL  [%s]: draft validation failed: %v", tc.name, err))
		}

		if tc.matchedTax > 0 {
			vatSplitChecked++
			wantVAT := ledger.AccountVATIn
			if tc.direction == "in" {
				wantVAT = ledger.AccountVATOut
			}
			var found bool
			for _, l := range draft.Lines {
				if l.AccountCode == wantVAT && (l.Debit == tc.matchedTax || l.Credit == tc.matchedTax) {
					found = true
				}
			}
			if found {
				vatSplitCorrect++
			} else {
				failures = append(failures, fmt.Sprintf("  VAT  [%s]: expected %s for %d", tc.name, wantVAT, tc.matchedTax))
			}
		}
	}

	// Manual intent supporting-doc rule table invariants (deterministic, zero LLM).
	type docCase struct {
		name     string
		intent   string
		code     string
		amount   int64
		pkp      bool
		wantDocs int
		wantKey  string
	}
	docCases := []docCase{
		{"Rent proof", "out", ledger.AccountRent, 7_500_000, false, 2, "rent_agreement"},
		{"COGS non-PKP", "out", ledger.AccountCOGS, 1_000_000, false, 2, "vendor_invoice"},
		{"COGS PKP", "out", ledger.AccountCOGS, 1_000_000, true, 3, "efaktur_in"},
		{"Payroll proof", "out", ledger.AccountSalary, 10_000_000, false, 2, "payroll_sheet"},
		{"Transfer proof", "transfer", ledger.AccountBank, 2_000_000, true, 1, "transfer_proof"},
		{"Small ops receipt", "out", ledger.AccountUtilities, 200_000, false, 1, "receipt"},
		{"Sales PKP", "in", ledger.AccountSales, 6_000_000, true, 3, "efaktur_out"},
	}
	docPassed := 0
	for _, dc := range docCases {
		res := agent.RequiredDocsFor(dc.intent, dc.code, dc.amount, dc.pkp)
		found := false
		for _, d := range res.RequiredDocs {
			if d.Key == dc.wantKey {
				found = true
			}
		}
		if len(res.RequiredDocs) == dc.wantDocs && found {
			docPassed++
		} else {
			failures = append(failures, fmt.Sprintf("  DOC  [%s]: got %d docs (%+v), want %d containing %s", dc.name, len(res.RequiredDocs), res.RequiredDocs, dc.wantDocs, dc.wantKey))
		}
	}

	n := len(goldenCases)
	fmt.Printf("Kenshi Reconciliation Eval (%d golden cases)\n", n)
	fmt.Printf("  Classification accuracy : %d/%d (%.1f%%)\n", exactCorrect, n, float64(exactCorrect)*100/float64(n))
	fmt.Printf("  Direction-valid accounts: %d/%d (%.1f%%)\n", validDir, n, float64(validDir)*100/float64(n))
	fmt.Printf("  Balanced journal drafts : %d/%d (%.1f%%)\n", balancedDrafts, n, float64(balancedDrafts)*100/float64(n))
	fmt.Printf("  PPN split accuracy      : %d/%d (%.1f%%)\n", vatSplitCorrect, vatSplitChecked, float64(vatSplitCorrect)*100/float64(vatSplitChecked))
	fmt.Printf("  Low-conf review fallback: %d/%d (%.1f%%)\n", lowConfMatched, lowConfExpected, float64(lowConfMatched)*100/float64(lowConfExpected))
	fmt.Printf("  Required-doc rules      : %d/%d (%.1f%%)\n", docPassed, len(docCases), float64(docPassed)*100/float64(len(docCases)))

	if len(failures) > 0 {
		fmt.Println("\nFindings:")
		for _, f := range failures {
			fmt.Println(f)
		}
	}
	if balancedDrafts != n || validDir != n || vatSplitCorrect != vatSplitChecked || docPassed != len(docCases) {
		os.Exit(1)
	}
}
