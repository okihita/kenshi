package agent

import (
	"fmt"
	"strings"

	"kenshi/internal/ledger"
)

// Suggestion is the agent's proposal for how to categorise one transaction.
type Suggestion struct {
	AccountCode string  `json:"account_code"`
	Label       string  `json:"label"`
	Confidence  float64 `json:"confidence"`
	Reasoning   string  `json:"reasoning"`
	Source      string  `json:"source"` // rule | llm
}

type rule struct {
	account    string
	keywords   []string
	confidence float64
}

// outRules are checked in order; first keyword hit wins. Keywords are matched
// case-insensitively as substrings against the transaction text.
var outRules = []rule{
	{ledger.AccountSalary, []string{"gaji", "payroll", "upah", "thr", "tunjangan", "bonus karyawan"}, 0.97},
	{ledger.AccountCOGS, []string{"biji kopi", "green bean", "kopi", "susu", "bahan baku", "bahan", "sirup", "gula", "es batu", "matcha", "coklat", "cokelat"}, 0.93},
	{ledger.AccountPackaging, []string{"kemasan", "packaging", "cup", "gelas", "sedotan", "kardus", "label", "stiker", "tisu", "kantong"}, 0.92},
	{ledger.AccountRent, []string{"sewa", "rent", "ruko"}, 0.96},
	{ledger.AccountUtilities, []string{"listrik", "pln", "token", "internet", "indihome", "wifi", "telkom", "pulsa", "kuota"}, 0.95},
	{ledger.AccountMarketing, []string{"iklan", "ads", "promosi", "marketing", "brosur", "sponsor", "endorse"}, 0.92},
	{ledger.AccountTransport, []string{"ojek", "ojol", "grab", "gojek", "bensin", "pertamax", "pertalite", "kurir", "pengiriman", "ongkos kirim", "ongkir", "biaya kirim", "parkir", "tol", "transport", "ekspedisi", "grabexpress"}, 0.90},
	{ledger.AccountMaintenance, []string{"servis", "service", "perbaikan", "maintenance", "reparasi", "tukang", "peralatan", "mesin"}, 0.88},
	{ledger.AccountSoftware, []string{"saas", "software", "hosting", "cloud", "aws", "gcp", "vercel", "cloudflare", "domain", "notion", "slack", "zoom", "adobe", "google workspace", "microsoft 365", "langganan software", "langganan cloud", "subscription"}, 0.90},
	{ledger.AccountProfessional, []string{"notaris", "akuntan", "konsultan", "advokat", "pengacara", "jasa hukum", "jasa legal", "jasa audit"}, 0.89},
	{ledger.AccountDepreciation, []string{"penyusutan", "depresiasi"}, 0.91},
	{ledger.AccountBankFees, []string{"biaya admin", "admin bank", "biaya administrasi", "administrasi bank", "biaya transfer", "biaya bulanan", "bunga pinjaman", "materai"}, 0.90},
	{ledger.AccountTax, []string{"pajak", "ppn", "pph", "retribusi", "pbb"}, 0.90},
}

var inRules = []rule{
	{ledger.AccountOtherIncome, []string{"bunga", "jasa giro", "refund", "cashback", "pengembalian dana"}, 0.85},
	{ledger.AccountSales, []string{"gofood", "grabfood", "grab food", "shopeefood", "shopee food", "qris", "settlement", "penjualan", "omzet", "sales", "setoran", "tiktok shop", "tokopedia", "shopee", "lazada", "blibli", "midtrans", "xendit", "stripe"}, 0.93},
	{ledger.AccountSales, []string{"transfer masuk", "dana masuk", "penerimaan"}, 0.87},
}

const (
	defaultOutAccount = ledger.AccountOtherExpense
	defaultInAccount  = ledger.AccountOtherIncome
)

// Classify proposes an account for a transaction using the deterministic
// keyword rules. direction is "in" (money into the bank) or "out".
func Classify(direction, text string) Suggestion {
	text = strings.ToLower(strings.TrimSpace(text))
	if direction == "in" {
		return classifyWith(inRules, text, defaultInAccount, 0.55, "Pemasukan belum dapat dikategorikan; perlu ditinjau.")
	}
	return classifyWith(outRules, text, defaultOutAccount, 0.55, "Belum ada kata kunci yang cukup kuat; perlu ditinjau.")
}

// ClassifySalesInvoice returns the fixed suggestion for a sales invoice
// (faktur penjualan): revenue, no keyword guessing needed.
func ClassifySalesInvoice() Suggestion {
	return Suggestion{
		AccountCode: ledger.AccountSales,
		Label:       "Penjualan",
		Confidence:  0.93,
		Reasoning:   "Faktur penjualan kepada pelanggan.",
		Source:      "rule",
	}
}

func isWordChar(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= '0' && b <= '9')
}

func matchesKeyword(text, kw string) bool {
	if len(kw) <= 3 && !strings.Contains(kw, " ") {
		offset := 0
		for {
			idx := strings.Index(text[offset:], kw)
			if idx < 0 {
				return false
			}
			pos := offset + idx
			end := pos + len(kw)
			leftOK := pos == 0 || !isWordChar(text[pos-1])
			rightOK := end == len(text) || !isWordChar(text[end])
			if leftOK && rightOK {
				return true
			}
			offset = pos + 1
		}
	}
	return strings.Contains(text, kw)
}

func classifyWith(rules []rule, text, fallbackAccount string, fallbackConf float64, fallbackReason string) Suggestion {
	for _, r := range rules {
		for _, kw := range r.keywords {
			if matchesKeyword(text, kw) {
				return suggestionFor(r.account, r.confidence, fmt.Sprintf("Kata kunci %q cocok dengan kategori %s.", kw, accountName(r.account)), "rule")
			}
		}
	}
	return suggestionFor(fallbackAccount, fallbackConf, fallbackReason, "rule")
}

func suggestionFor(code string, conf float64, reasoning, source string) Suggestion {
	return Suggestion{AccountCode: code, Label: accountName(code), Confidence: conf, Reasoning: reasoning, Source: source}
}

func accountName(code string) string {
	if a, ok := ledger.AccountByCode(code); ok {
		return a.Name
	}
	return code
}

// ValidForDirection reports whether an account exists and is plausible for
// the money direction: outflows hit expense/asset accounts, inflows hit
// revenue/liability accounts.
func ValidForDirection(accountCode, direction string) bool {
	a, ok := ledger.AccountByCode(accountCode)
	if !ok {
		return false
	}
	switch direction {
	case "out":
		return a.Type == ledger.TypeExpense || a.Type == ledger.TypeAsset
	case "in":
		return a.Type == ledger.TypeRevenue || a.Type == ledger.TypeLiability
	default:
		return false
	}
}
