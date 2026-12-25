// Package ledger holds the accounting domain: the chart of accounts and the
// invariants every journal must satisfy before it can reach the ledger.
package ledger

import (
	"errors"
	"fmt"
	"math"
	"strings"
)

// Account types.
const (
	TypeAsset     = "asset"
	TypeLiability = "liability"
	TypeEquity    = "equity"
	TypeRevenue   = "revenue"
	TypeExpense   = "expense"
)

// Chart of accounts codes. Small, SAK-EP-flavoured chart for an Indonesian
// micro/small business.
const (
	AccountCash         = "1-1000"
	AccountBank         = "1-1100"
	AccountReceivable   = "1-1200"
	AccountInventory    = "1-1300"
	AccountVATIn        = "1-1400" // PPN Masukan (input VAT, an asset)
	AccountPayable      = "2-1000"
	AccountVATOut       = "2-2000" // PPN Keluaran (output VAT, a liability)
	AccountEquity       = "3-1000"
	AccountSales        = "4-1000"
	AccountOtherIncome  = "4-9000"
	AccountCOGS         = "5-1000"
	AccountRent         = "6-1000"
	AccountSalary       = "6-2000"
	AccountUtilities    = "6-3000"
	AccountMarketing    = "6-4000"
	AccountTransport    = "6-5000"
	AccountPackaging    = "6-6000"
	AccountMaintenance  = "6-7000"
	AccountBankFees     = "6-8000"
	AccountTax          = "6-8100"
	AccountOtherExpense = "6-9000"
)

// Account is a line in the chart of accounts.
type Account struct {
	Code string `json:"code"`
	Name string `json:"name"`
	Type string `json:"type"`
}

// ErrInvalid is wrapped by every validation failure so callers can map it to
// a 4xx response without string matching.
var ErrInvalid = errors.New("jurnal tidak valid")

var chart = []Account{
	{AccountCash, "Kas", TypeAsset},
	{AccountBank, "Bank BCA", TypeAsset},
	{AccountReceivable, "Piutang Usaha", TypeAsset},
	{AccountInventory, "Persediaan", TypeAsset},
	{AccountVATIn, "PPN Masukan", TypeAsset},
	{AccountPayable, "Utang Usaha", TypeLiability},
	{AccountVATOut, "PPN Keluaran", TypeLiability},
	{AccountEquity, "Modal Pemilik", TypeEquity},
	{AccountSales, "Penjualan", TypeRevenue},
	{AccountOtherIncome, "Pendapatan Lain-lain", TypeRevenue},
	{AccountCOGS, "HPP Bahan Baku", TypeExpense},
	{AccountRent, "Sewa", TypeExpense},
	{AccountSalary, "Gaji & Tunjangan", TypeExpense},
	{AccountUtilities, "Listrik & Internet", TypeExpense},
	{AccountMarketing, "Pemasaran", TypeExpense},
	{AccountTransport, "Transportasi & Pengiriman", TypeExpense},
	{AccountPackaging, "Kemasan & Perlengkapan", TypeExpense},
	{AccountMaintenance, "Perawatan & Peralatan", TypeExpense},
	{AccountBankFees, "Biaya Bank & Administrasi", TypeExpense},
	{AccountTax, "Pajak & Retribusi", TypeExpense},
	{AccountOtherExpense, "Biaya Lain-lain", TypeExpense},
}

var accountByCode = func() map[string]Account {
	m := make(map[string]Account, len(chart))
	for _, a := range chart {
		m[a.Code] = a
	}
	return m
}()

// Accounts returns a copy of the chart of accounts.
func Accounts() []Account {
	out := make([]Account, len(chart))
	copy(out, chart)
	return out
}

// AccountByCode looks up an account in the chart.
func AccountByCode(code string) (Account, bool) {
	a, ok := accountByCode[code]
	return a, ok
}

// IsCOGS reports whether the account belongs to the cost-of-goods bucket
// (5-xxxx). Used by the income statement to split HPP from operating expenses.
func IsCOGS(code string) bool {
	return strings.HasPrefix(code, "5-")
}

// Line is one debit or credit leg of a journal. Exactly one of Debit/Credit
// is non-zero for a valid line.
type Line struct {
	AccountCode string `json:"account_code"`
	Debit       int64  `json:"debit"`
	Credit      int64  `json:"credit"`
	Memo        string `json:"memo,omitempty"`
}

// ValidateLines enforces double-entry: at least two lines, known accounts,
// non-negative integer rupiah, one-sided lines, and total debits == credits.
func ValidateLines(lines []Line) error {
	if len(lines) < 2 {
		return fmt.Errorf("%w: jurnal harus memiliki minimal dua baris", ErrInvalid)
	}
	var debit, credit int64
	for i, l := range lines {
		if _, ok := accountByCode[l.AccountCode]; !ok {
			return fmt.Errorf("%w: baris %d: akun %q tidak dikenal", ErrInvalid, i+1, l.AccountCode)
		}
		if l.Debit < 0 || l.Credit < 0 {
			return fmt.Errorf("%w: baris %d: nilai tidak boleh negatif", ErrInvalid, i+1)
		}
		if (l.Debit > 0) == (l.Credit > 0) {
			return fmt.Errorf("%w: baris %d: isi tepat satu sisi (debit atau kredit)", ErrInvalid, i+1)
		}
		if l.Debit > math.MaxInt64-debit || l.Credit > math.MaxInt64-credit {
			return fmt.Errorf("%w: total nominal melebihi batas maksimum", ErrInvalid)
		}
		debit += l.Debit
		credit += l.Credit
	}
	if debit != credit {
		return fmt.Errorf("%w: total debit (%d) tidak sama dengan total kredit (%d)", ErrInvalid, debit, credit)
	}
	if debit == 0 {
		return fmt.Errorf("%w: nilai jurnal nol", ErrInvalid)
	}
	return nil
}

// JournalAmount returns the journal's value (total debit side), saturating at MaxInt64.
func JournalAmount(lines []Line) int64 {
	var total int64
	for _, l := range lines {
		if l.Debit > math.MaxInt64-total {
			return math.MaxInt64
		}
		total += l.Debit
	}
	return total
}

// Reverse returns the offsetting lines for a journal: debits and credits
// swapped. Used for the 24-hour undo (reversal entry, never deletion).
func Reverse(lines []Line) []Line {
	out := make([]Line, len(lines))
	for i, l := range lines {
		out[i] = Line{AccountCode: l.AccountCode, Debit: l.Credit, Credit: l.Debit, Memo: l.Memo}
	}
	return out
}
