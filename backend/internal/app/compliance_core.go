package app

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"kenshi/internal/ledger"
)

// ---------------------------------------------------------------- formatting

var shortMonthsID = []string{"Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"}
var longMonthsID = []string{"Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"}

// FormatDateID converts "2026-10-01" into "1 Okt 2026".
func FormatDateID(dateStr string) string {
	if len(dateStr) < 10 {
		return dateStr
	}
	t, err := time.Parse("2006-01-02", dateStr[:10])
	if err != nil {
		return dateStr
	}
	return fmt.Sprintf("%d %s %d", t.Day(), shortMonthsID[int(t.Month())-1], t.Year())
}

func formatLongDateID(dateStr string) string {
	if len(dateStr) < 10 {
		return dateStr
	}
	t, err := time.Parse("2006-01-02", dateStr[:10])
	if err != nil {
		return dateStr
	}
	return fmt.Sprintf("%d %s %d", t.Day(), longMonthsID[int(t.Month())-1], t.Year())
}

func monthNameLongID(month string) string {
	t, err := time.Parse("2006-01", month)
	if err != nil {
		return month
	}
	return longMonthsID[int(t.Month())-1]
}

// ---------------------------------------------------------------- core figures

type coreFigures struct {
	postedCount        int
	totalDebit         int64
	totalCredit        int64
	balanced           bool
	bank               int64
	cash               int64
	cashTotal          int64
	receivable         int64
	inventory          int64
	inputVAT           int64
	totalCurrentAssets int64
	nonCurrentAssets   int64
	totalAssets        int64
	loans              int64
	totalLiabilities   int64
	modal              int64
	ownerDraw          int64
	retained           int64
	totalEquity        int64
	revenue            int64
	cogs               int64
	grossProfit        int64
	opex               int64
	profitBeforeTax    int64
	netProfit          int64
	oci                int64
	totalComprehensive int64
	idsByAccount       map[string][]string
	balances           map[string]int64
	accountsByCode     map[string]ledger.Account
}

func compliancePosted(journals []Journal) []Journal {
	out := make([]Journal, 0, len(journals))
	for _, j := range journals {
		if j.Status == "posted" || j.Status == "reversed" {
			out = append(out, j)
		}
	}
	return out
}

func uniqueStrings(in []string) []string {
	if len(in) == 0 {
		return []string{}
	}
	seen := make(map[string]bool, len(in))
	out := make([]string, 0, len(in))
	for _, s := range in {
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	sort.Strings(out)
	return out
}

func computeCore(snap complianceSnapshot) coreFigures {
	accountsByCode := make(map[string]ledger.Account, len(snap.Accounts))
	for _, a := range snap.Accounts {
		accountsByCode[a.Code] = a
	}
	balances := map[string]int64{}
	idsRaw := map[string][]string{}
	posted := compliancePosted(snap.Journals)
	var totalDebit, totalCredit int64
	for _, j := range posted {
		for _, l := range j.Lines {
			balances[l.AccountCode] += l.Debit - l.Credit
			idsRaw[l.AccountCode] = append(idsRaw[l.AccountCode], j.ID)
			totalDebit += l.Debit
			totalCredit += l.Credit
		}
	}
	idsByAccount := make(map[string][]string, len(idsRaw))
	for code, ids := range idsRaw {
		idsByAccount[code] = uniqueStrings(ids)
	}
	raw := func(code string) int64 { return balances[code] }
	credit := func(code string) int64 { return -balances[code] }

	var bank, cash, totalCurrentAssets, nonCurrentAssets, loans, totalLiabilities, modal, ownerDraw int64
	for code, bal := range balances {
		if ledger.IsBankCode(code) {
			bank += bal
		}
		if ledger.IsCashCode(code) {
			cash += bal
		}
		acc, ok := accountsByCode[code]
		if !ok {
			continue
		}
		switch acc.Type {
		case ledger.TypeAsset:
			if strings.HasPrefix(code, "1-1") {
				totalCurrentAssets += bal
			} else {
				nonCurrentAssets += bal
			}
		case ledger.TypeLiability:
			totalLiabilities += -bal
			if code == ledger.AccountLoans || strings.HasPrefix(code, "2-3") {
				loans += -bal
			}
		case ledger.TypeEquity:
			if code == ledger.AccountOwnerDraw || strings.HasPrefix(code, "3-2") {
				ownerDraw += bal
			} else {
				modal += -bal
			}
		}
	}
	cashTotal := bank + cash
	receivable := raw(ledger.AccountReceivable)
	inventory := raw(ledger.AccountInventory)
	inputVAT := raw(ledger.AccountVATIn)
	totalAssets := totalCurrentAssets + nonCurrentAssets

	var revenue, cogs, opex int64
	for _, acc := range snap.Accounts {
		switch acc.Type {
		case ledger.TypeRevenue:
			revenue += credit(acc.Code)
		case ledger.TypeExpense:
			amt := raw(acc.Code)
			if strings.HasPrefix(acc.Code, "5-") {
				cogs += amt
			} else {
				opex += amt
			}
		}
	}
	grossProfit := revenue - cogs
	profitBeforeTax := grossProfit - opex
	netProfit := profitBeforeTax
	oci := int64(0)
	totalComprehensive := netProfit + oci
	retained := netProfit - ownerDraw
	totalEquity := modal + retained

	return coreFigures{
		postedCount: len(posted), totalDebit: totalDebit, totalCredit: totalCredit,
		balanced: totalDebit == totalCredit, bank: bank, cash: cash, cashTotal: cashTotal,
		receivable: receivable, inventory: inventory, inputVAT: inputVAT,
		totalCurrentAssets: totalCurrentAssets, nonCurrentAssets: nonCurrentAssets, totalAssets: totalAssets,
		loans: loans, totalLiabilities: totalLiabilities, modal: modal, ownerDraw: ownerDraw, retained: retained, totalEquity: totalEquity,
		revenue: revenue, cogs: cogs, grossProfit: grossProfit, opex: opex,
		profitBeforeTax: profitBeforeTax, netProfit: netProfit, oci: oci,
		totalComprehensive: totalComprehensive, idsByAccount: idsByAccount,
		balances: balances, accountsByCode: accountsByCode,
	}
}

func idsFor(core coreFigures, codes []string) []string {
	var out []string
	for _, code := range codes {
		out = append(out, core.idsByAccount[code]...)
	}
	return uniqueStrings(out)
}

func idsWhere(core coreFigures, predicate func(ledger.Account) bool) []string {
	codes := make([]string, 0, len(core.accountsByCode))
	for _, acc := range core.accountsByCode {
		if predicate(acc) {
			codes = append(codes, acc.Code)
		}
	}
	return idsFor(core, codes)
}

// ---------------------------------------------------------------- cash flows

type cashBucket struct {
	amount int64
	ids    []string
}

func (b *cashBucket) add(amount int64, id string) {
	b.amount += amount
	b.ids = append(b.ids, id)
}

func (b cashBucket) final() cashBucket {
	return cashBucket{amount: b.amount, ids: uniqueStrings(b.ids)}
}

type cashFlowScan struct {
	receipts, suppliers, opex, other         cashBucket
	investingIn, investingOut                cashBucket
	financingIn, financingOut                cashBucket
	operatingNet, investingNet, financingNet int64
	netChange                                int64
}

func scanCashFlows(snap complianceSnapshot) cashFlowScan {
	buckets := map[string]*cashBucket{}
	add := func(key string, amount int64, id string) {
		b := buckets[key]
		if b == nil {
			b = &cashBucket{}
			buckets[key] = b
		}
		b.add(amount, id)
	}
	for _, j := range compliancePosted(snap.Journals) {
		var net int64
		touched := map[string]bool{}
		for _, l := range j.Lines {
			touched[l.AccountCode] = true
			if ledger.IsCashOrBankCode(l.AccountCode) {
				net += l.Debit - l.Credit
			}
		}
		if net == 0 {
			continue
		}
		var touchesEquity, touchesLoan, touchesFixedAsset, touchesSupplier, touchesOpex, touchesRevenue bool
		for code := range touched {
			switch {
			case strings.HasPrefix(code, "3-"):
				touchesEquity = true
			case code == ledger.AccountLoans || strings.HasPrefix(code, "2-3"):
				touchesLoan = true
			case strings.HasPrefix(code, "1-2"):
				touchesFixedAsset = true
			case strings.HasPrefix(code, "5-"):
				touchesSupplier = true
			case strings.HasPrefix(code, "6-"):
				touchesOpex = true
			case strings.HasPrefix(code, "4-"):
				touchesRevenue = true
			}
		}
		if net > 0 {
			switch {
			case touchesEquity || touchesLoan:
				add("financing_in", net, j.ID)
			case touchesFixedAsset:
				add("investing_in", net, j.ID)
			case touchesSupplier:
				add("operating_suppliers", -net, j.ID)
			case touchesOpex:
				add("operating_opex", -net, j.ID)
			default:
				add("operating_receipts", net, j.ID)
			}
		} else {
			out := -net
			switch {
			case touchesEquity || touchesLoan:
				add("financing_out", out, j.ID)
			case touchesFixedAsset:
				add("investing_out", out, j.ID)
			case touchesSupplier:
				add("operating_suppliers", out, j.ID)
			case touchesOpex:
				add("operating_opex", out, j.ID)
			case touchesRevenue:
				add("operating_receipts", -out, j.ID)
			default:
				// Outflows reduce operatingNet (= receipts - suppliers - opex + other).
				add("operating_other", -out, j.ID)
			}
		}
	}
	get := func(key string) cashBucket {
		if b := buckets[key]; b != nil {
			return b.final()
		}
		return cashBucket{ids: []string{}}
	}
	receipts, suppliers, opex, other := get("operating_receipts"), get("operating_suppliers"), get("operating_opex"), get("operating_other")
	financingIn, financingOut := get("financing_in"), get("financing_out")
	investingIn, investingOut := get("investing_in"), get("investing_out")
	operatingNet := receipts.amount - suppliers.amount - opex.amount + other.amount
	investingNet := investingIn.amount - investingOut.amount
	financingNet := financingIn.amount - financingOut.amount
	return cashFlowScan{
		receipts: receipts, suppliers: suppliers, opex: opex, other: other,
		investingIn: investingIn, investingOut: investingOut,
		financingIn: financingIn, financingOut: financingOut,
		operatingNet: operatingNet, investingNet: investingNet, financingNet: financingNet,
		netChange: operatingNet + investingNet + financingNet,
	}
}

// ---------------------------------------------------------------- monthly profit

type monthlyNet struct {
	month   string
	revenue int64
	cogs    int64
	opex    int64
	net     int64
}

func monthlyProfit(snap complianceSnapshot) []monthlyNet {
	accountsByCode := make(map[string]ledger.Account, len(snap.Accounts))
	for _, a := range snap.Accounts {
		accountsByCode[a.Code] = a
	}
	type agg struct{ revenue, cogs, opex int64 }
	byMonth := map[string]*agg{}
	for _, j := range compliancePosted(snap.Journals) {
		month := j.Date
		if len(month) >= 7 {
			month = month[:7]
		}
		a := byMonth[month]
		if a == nil {
			a = &agg{}
			byMonth[month] = a
		}
		for _, l := range j.Lines {
			acc, ok := accountsByCode[l.AccountCode]
			if !ok {
				continue
			}
			switch acc.Type {
			case ledger.TypeRevenue:
				a.revenue += l.Credit - l.Debit
			case ledger.TypeExpense:
				v := l.Debit - l.Credit
				if strings.HasPrefix(l.AccountCode, "5-") {
					a.cogs += v
				} else {
					a.opex += v
				}
			}
		}
	}
	months := make([]string, 0, len(byMonth))
	for month := range byMonth {
		months = append(months, month)
	}
	sort.Strings(months)
	out := make([]monthlyNet, 0, len(months))
	for _, month := range months {
		a := byMonth[month]
		if a.revenue == 0 && a.cogs == 0 && a.opex == 0 {
			continue
		}
		out = append(out, monthlyNet{month: month, revenue: a.revenue, cogs: a.cogs, opex: a.opex, net: a.revenue - a.cogs - a.opex})
	}
	return out
}

// ---------------------------------------------------------------- helpers

func sl(key, label string, amount int64, level int, emphasis, memo, noteRef string, sourceIDs []string) StatementLine {
	return StatementLine{
		Key: key, Label: label, Amount: amount, Level: level,
		Emphasis: emphasis, Memo: memo, NoteRef: noteRef, SourceJournalIDs: sourceIDs,
	}
}

func policyApplicable(p AccountingPolicy, framework string) bool {
	for _, fw := range p.AppliesTo {
		if fw == framework {
			return true
		}
	}
	return false
}

func disclosureApplicable(d Disclosure, framework string) bool {
	for _, fw := range d.AppliesTo {
		if fw == framework {
			return true
		}
	}
	return false
}

func policyOption(p AccountingPolicy, value string) *PolicyOption {
	for i := range p.Options {
		if p.Options[i].Value == value {
			return &p.Options[i]
		}
	}
	return nil
}

func policyLabel(p AccountingPolicy) string {
	if o := policyOption(p, p.Value); o != nil {
		return o.Label
	}
	return p.Value
}

func policySummary(p AccountingPolicy) string {
	if o := policyOption(p, p.Value); o != nil {
		return o.Summary
	}
	return ""
}

func findPolicyPolicies(policies []AccountingPolicy, id string) *AccountingPolicy {
	for i := range policies {
		if policies[i].ID == id {
			return &policies[i]
		}
	}
	return nil
}

func findPolicyState(cs *complianceState, id string) *AccountingPolicy {
	return findPolicyPolicies(cs.Policies, id)
}
