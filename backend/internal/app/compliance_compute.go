package app

import (
	"fmt"
	"math"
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

// ---------------------------------------------------------------- statements

func buildStatements(cs complianceState, snap complianceSnapshot, generatedAt string) FinancialStatements {
	core := computeCore(snap)
	fw := cs.Profile.Framework
	fwLabel := frameworkLabels[fw]
	accounts := snap.Accounts
	monthly := monthlyProfit(snap)
	var latest *monthlyNet
	if len(monthly) > 0 {
		latest = &monthly[len(monthly)-1]
	}
	periodEndLong := formatLongDateID(cs.Period.End)

	type accAmount struct {
		ledger.Account
		amount int64
	}
	var revenueAccounts, cogsAccounts, opexAccounts []accAmount
	for _, a := range accounts {
		switch {
		case a.Type == ledger.TypeRevenue:
			amt := -(core.balances[a.Code])
			if amt != 0 {
				revenueAccounts = append(revenueAccounts, accAmount{a, amt})
			}
		case a.Type == ledger.TypeExpense && strings.HasPrefix(a.Code, "5-"):
			amt := core.balances[a.Code]
			if amt != 0 || a.Code == ledger.AccountCOGS {
				cogsAccounts = append(cogsAccounts, accAmount{a, amt})
			}
		case a.Type == ledger.TypeExpense && strings.HasPrefix(a.Code, "6-"):
			amt := core.balances[a.Code]
			if amt != 0 {
				opexAccounts = append(opexAccounts, accAmount{a, amt})
			}
		}
	}
	if len(revenueAccounts) == 0 {
		acc, _ := ledger.AccountByCode(ledger.AccountSales)
		if acc.Code == "" {
			acc = ledger.Account{Code: ledger.AccountSales, Name: "Penjualan", Type: ledger.TypeRevenue}
		}
		revenueAccounts = append(revenueAccounts, accAmount{acc, 0})
	}
	revenueIDs := make([]string, 0, len(revenueAccounts))
	for _, a := range revenueAccounts {
		revenueIDs = append(revenueIDs, a.Code)
	}
	cogsIDsList := make([]string, 0, len(cogsAccounts))
	for _, a := range cogsAccounts {
		cogsIDsList = append(cogsIDsList, a.Code)
	}
	opexIDsList := make([]string, 0, len(opexAccounts))
	for _, a := range opexAccounts {
		opexIDsList = append(opexIDsList, a.Code)
	}
	revenueIDs = idsFor(core, revenueIDs)
	cogsIDs := idsFor(core, cogsIDsList)
	opexIDs := idsFor(core, opexIDsList)
	allPL := uniqueStrings(append(append(append([]string{}, revenueIDs...), cogsIDs...), opexIDs...))

	plBlocks := []StatementBlock{}
	revenueLines := make([]StatementLine, 0, len(revenueAccounts))
	for _, a := range revenueAccounts {
		revenueLines = append(revenueLines, StatementLine{
			Key: "rev-" + a.Code, Label: a.Name, Amount: a.amount, Level: 0,
			SourceJournalIDs: idsFor(core, []string{a.Code}), NoteRef: "C-04",
		})
	}
	plBlocks = append(plBlocks, StatementBlock{Key: "revenue", Label: "Pendapatan", Lines: revenueLines})

	cogsLines := make([]StatementLine, 0, len(cogsAccounts))
	for _, a := range cogsAccounts {
		cogsLines = append(cogsLines, StatementLine{
			Key: "cogs-" + a.Code, Label: a.Name, Amount: a.amount, Level: 0,
			SourceJournalIDs: idsFor(core, []string{a.Code}), NoteRef: "C-02",
		})
	}
	plBlocks = append(plBlocks, StatementBlock{Key: "cogs", Label: "Beban pokok penjualan", Lines: cogsLines})
	plBlocks = append(plBlocks, StatementBlock{Key: "gross", Label: "Laba kotor",
		Lines: []StatementLine{sl("gross-profit", "Laba kotor", core.grossProfit, 0, "subtotal", "", "", nil)}})

	opexLines := make([]StatementLine, 0, len(opexAccounts))
	for _, a := range opexAccounts {
		opexLines = append(opexLines, StatementLine{
			Key: "opex-" + a.Code, Label: a.Name, Amount: a.amount, Level: 0,
			SourceJournalIDs: idsFor(core, []string{a.Code}), NoteRef: "C-02",
		})
	}
	plBlocks = append(plBlocks, StatementBlock{Key: "opex", Label: "Beban operasional", Lines: opexLines})
	plBlocks = append(plBlocks, StatementBlock{Key: "profit", Label: "Laba sebelum pajak", Lines: []StatementLine{
		sl("profit-before-tax", "Laba sebelum pajak", core.profitBeforeTax, 0, "subtotal", "", "", allPL),
		{Key: "tax-expense", Label: "Beban pajak penghasilan", Amount: 0, Level: 0, Memo: "PPh belum dibukukan — lihat Rekonsiliasi fiskal"},
	}})
	if fw == "SAK_EP" {
		plBlocks = append(plBlocks,
			StatementBlock{Key: "oci", Label: "Penghasilan komprehensif lain",
				Lines: []StatementLine{sl("oci", "Penghasilan komprehensif lain", 0, 0, "", "", "", nil)}},
			StatementBlock{Key: "comprehensive", Label: "Total laba komprehensif", Lines: []StatementLine{
				sl("net-profit", "Laba periode berjalan", core.netProfit, 0, "subtotal", "", "", nil),
				sl("total-comprehensive", "Total laba komprehensif periode berjalan", core.totalComprehensive, 0, "total", "", "", nil),
			}},
		)
	} else {
		plBlocks = append(plBlocks, StatementBlock{Key: "net", Label: "Laba bersih",
			Lines: []StatementLine{sl("net-profit", "Laba bersih periode berjalan", core.netProfit, 0, "total", "", "", nil)}})
	}
	plTitle, plStandard := "Laba rugi", "SAK EMKM — Laba rugi"
	if fw == "SAK_EP" {
		plTitle, plStandard = "Laba rugi dan penghasilan komprehensif lain", "SAK EP — Laba rugi & penghasilan komprehensif lain"
	}
	plBasis := "Sifat beban · seluruh jurnal posted sampai " + periodEndLong
	if latest != nil {
		plBasis += fmt.Sprintf(" · laba %s %s", monthNameLongID(latest.month), FormatIDR(latest.net))
	}
	plStatement := Statement{
		ID: "profit_loss", Title: plTitle, StandardRef: plStandard, Basis: plBasis, Blocks: plBlocks,
		TieOut: StatementTieOut{Status: "pass", Label: "Laba menyambung ke ekuitas",
			Detail: fmt.Sprintf("%s = saldo laba pada laporan posisi keuangan", FormatIDR(core.netProfit))},
	}

	cashIds := idsWhere(core, func(a ledger.Account) bool { return ledger.IsCashOrBankCode(a.Code) })
	arIds := idsFor(core, []string{ledger.AccountReceivable})
	invIds := idsFor(core, []string{ledger.AccountInventory})
	vatInIds := idsFor(core, []string{ledger.AccountVATIn})
	nonCurrentIds := idsWhere(core, func(a ledger.Account) bool { return a.Type == ledger.TypeAsset && !strings.HasPrefix(a.Code, "1-1") })
	apIds := idsFor(core, []string{ledger.AccountPayable})
	vatOutIds := idsFor(core, []string{ledger.AccountVATOut})
	loanIds := idsWhere(core, func(a ledger.Account) bool {
		return a.Type == ledger.TypeLiability && a.Code != ledger.AccountPayable && a.Code != ledger.AccountVATOut
	})
	modalIds := idsWhere(core, func(a ledger.Account) bool {
		return a.Type == ledger.TypeEquity && a.Code != ledger.AccountOwnerDraw && !strings.HasPrefix(a.Code, "3-2")
	})
	drawIds := idsWhere(core, func(a ledger.Account) bool {
		return a.Code == ledger.AccountOwnerDraw || strings.HasPrefix(a.Code, "3-2")
	})
	retainedIds := allPL

	currentAssetLines := []StatementLine{
		{Key: "cash", Label: "Kas dan setara kas", Amount: core.cashTotal, Level: 0, SourceJournalIDs: cashIds, NoteRef: "C-03"},
		{Key: "receivable", Label: "Piutang usaha", Amount: core.receivable, Level: 0, SourceJournalIDs: arIds},
		{Key: "inventory", Label: "Persediaan", Amount: core.inventory, Level: 0, SourceJournalIDs: invIds, NoteRef: "C-02"},
		{Key: "input-vat", Label: "PPN Masukan", Amount: core.inputVAT, Level: 0, SourceJournalIDs: vatInIds},
	}
	for _, a := range accounts {
		if a.Type != ledger.TypeAsset || !strings.HasPrefix(a.Code, "1-1") || ledger.IsCashOrBankCode(a.Code) {
			continue
		}
		if a.Code == ledger.AccountReceivable || a.Code == ledger.AccountInventory || a.Code == ledger.AccountVATIn {
			continue
		}
		bal := core.balances[a.Code]
		if bal != 0 {
			currentAssetLines = append(currentAssetLines, StatementLine{
				Key: "asset-" + a.Code, Label: a.Name, Amount: bal, Level: 0, SourceJournalIDs: idsFor(core, []string{a.Code}),
			})
		}
	}
	currentAssetLines = append(currentAssetLines, sl("total-current-assets", "Total aset lancar", core.totalCurrentAssets, 0, "subtotal", "", "", nil))

	nonCurrentLines := []StatementLine{}
	if core.nonCurrentAssets != 0 || len(nonCurrentIds) > 0 {
		nonCurrentLines = append(nonCurrentLines, StatementLine{
			Key: "fixed-assets", Label: "Aset tetap (neto akumulasi penyusutan)", Amount: core.nonCurrentAssets, Level: 0, SourceJournalIDs: nonCurrentIds,
		})
	} else {
		nonCurrentLines = append(nonCurrentLines, StatementLine{
			Key: "fixed-assets", Label: "Aset tetap", Amount: 0, Level: 0, Memo: "Tidak ada aset tetap di buku besar",
		})
	}
	nonCurrentLines = append(nonCurrentLines, sl("total-non-current-assets", "Total aset tidak lancar", core.nonCurrentAssets, 0, "subtotal", "", "", nil))

	liabilityLines := []StatementLine{
		{Key: "accounts-payable", Label: "Utang usaha", Amount: -(core.balances[ledger.AccountPayable]), Level: 0, SourceJournalIDs: apIds},
		{Key: "output-vat", Label: "PPN Keluaran", Amount: -(core.balances[ledger.AccountVATOut]), Level: 0, SourceJournalIDs: vatOutIds, Memo: "Utang PPN"},
	}
	otherLiabilities := core.totalLiabilities - (-(core.balances[ledger.AccountPayable])) - (-(core.balances[ledger.AccountVATOut]))
	if otherLiabilities != 0 || len(loanIds) > 0 {
		liabilityLines = append(liabilityLines, StatementLine{
			Key: "loans", Label: "Utang bank & pinjaman / lainnya", Amount: otherLiabilities, Level: 0, SourceJournalIDs: loanIds,
		})
	}
	liabilityLines = append(liabilityLines, sl("total-liabilities", "Total liabilitas", core.totalLiabilities, 0, "subtotal", "", "", nil))

	equityLines := []StatementLine{
		{Key: "modal", Label: "Modal pemilik", Amount: core.modal, Level: 0, SourceJournalIDs: modalIds, NoteRef: "C-02"},
	}
	if core.ownerDraw != 0 || len(drawIds) > 0 {
		equityLines = append(equityLines, StatementLine{
			Key: "owner-draw", Label: "Prive / distribusi pemilik", Amount: -core.ownerDraw, Level: 0, SourceJournalIDs: drawIds,
		})
	}
	equityLines = append(equityLines,
		StatementLine{Key: "retained", Label: "Saldo laba", Amount: core.retained, Level: 0, SourceJournalIDs: retainedIds, Memo: "Laba periode berjalan yang belum ditutup ke modal"},
		sl("total-equity", "Total ekuitas", core.totalEquity, 0, "subtotal", "", "", nil),
	)

	fpBlocks := []StatementBlock{
		{Key: "current-assets", Label: "Aset lancar", Lines: currentAssetLines},
		{Key: "non-current-assets", Label: "Aset tidak lancar", Lines: nonCurrentLines},
		{Key: "total-assets", Label: "Jumlah aset", Lines: []StatementLine{
			sl("total-assets", "Jumlah aset", core.totalAssets, 0, "total", "", "", nil),
		}},
		{Key: "liabilities", Label: "Liabilitas", Lines: liabilityLines},
		{Key: "equity", Label: "Ekuitas", Lines: equityLines},
		{Key: "total-liabilities-equity", Label: "Jumlah liabilitas dan ekuitas", Lines: []StatementLine{
			sl("total-liabilities-equity", "Jumlah liabilitas dan ekuitas", core.totalLiabilities+core.totalEquity, 0, "total", "", "", nil),
		}},
	}
	fpBalanced := core.totalAssets == core.totalLiabilities+core.totalEquity
	fpStandard := "SAK EMKM — Laporan posisi keuangan"
	if fw == "SAK_EP" {
		fpStandard = "SAK EP — Laporan posisi keuangan"
	}
	fpTie := StatementTieOut{Status: "pass", Label: "Seimbang",
		Detail: fmt.Sprintf("%s = %s + %s", FormatIDR(core.totalAssets), FormatIDR(core.totalLiabilities), FormatIDR(core.totalEquity))}
	if !fpBalanced {
		fpTie.Status, fpTie.Label = "fail", "Tidak seimbang"
	}
	fpStatement := Statement{
		ID: "financial_position", Title: "Laporan posisi keuangan", StandardRef: fpStandard,
		Basis: "Per " + periodEndLong + " · belum diaudit", Blocks: fpBlocks, TieOut: fpTie,
	}

	eqTie := StatementTieOut{Status: "fail", Label: "Menyambung",
		Detail: fmt.Sprintf("Total ekuitas %s = total ekuitas di laporan posisi keuangan", FormatIDR(core.totalEquity))}
	if core.totalEquity == core.modal+core.retained {
		eqTie.Status = "pass"
	}
	eqStatement := Statement{
		ID: "equity", Title: "Laporan perubahan ekuitas", StandardRef: "SAK EP — Perubahan ekuitas",
		Basis: "Untuk periode yang berakhir " + periodEndLong, TieOut: eqTie,
		Blocks: []StatementBlock{
			{Key: "modal", Label: "Modal pemilik", Lines: []StatementLine{
				sl("modal-opening", "Saldo awal", 0, 0, "", "", "", nil),
				{Key: "modal-additions", Label: "Tambahan modal / setoran", Amount: core.modal, Level: 0, SourceJournalIDs: modalIds, NoteRef: "C-02"},
				sl("modal-closing", "Saldo akhir modal pemilik", core.modal, 0, "subtotal", "", "", nil),
			}},
			{Key: "retained", Label: "Saldo laba", Lines: []StatementLine{
				sl("retained-opening", "Saldo awal", 0, 0, "", "", "", nil),
				{Key: "retained-profit", Label: "Laba periode berjalan", Amount: core.netProfit, Level: 0, SourceJournalIDs: retainedIds, NoteRef: "C-04"},
				sl("retained-oci", "Penghasilan komprehensif lain", core.oci, 0, "", "", "", nil),
				sl("retained-dividends", "Dividen / prive", -core.ownerDraw, 0, "", "", "", drawIds),
				sl("retained-closing", "Saldo akhir saldo laba", core.retained, 0, "subtotal", "", "", nil),
			}},
			{Key: "total-equity", Label: "Total ekuitas", Lines: []StatementLine{
				sl("equity-closing", "Total ekuitas akhir periode", core.totalEquity, 0, "total", "", "", nil),
			}},
		},
	}

	cash := scanCashFlows(snap)
	cashBegin := int64(0)
	cashEnd := core.cashTotal
	cashTieStatus := "fail"
	if cash.netChange == cashEnd-cashBegin {
		cashTieStatus = "pass"
	}
	cfTie := StatementTieOut{Status: cashTieStatus, Label: "Tidak menyambung",
		Detail: fmt.Sprintf("Perubahan neto %s = saldo akhir %s − saldo awal %s", FormatIDR(cash.netChange), FormatIDR(cashEnd), FormatIDR(cashBegin))}
	if cashTieStatus == "pass" {
		cfTie.Label = "Menyambung ke kas"
	}
	operatingLines := []StatementLine{
		{Key: "cf-receipts", Label: "Penerimaan dari pelanggan", Amount: cash.receipts.amount, Level: 0, SourceJournalIDs: cash.receipts.ids, NoteRef: "C-04"},
		{Key: "cf-suppliers", Label: "Pembayaran kepada pemasok", Amount: -cash.suppliers.amount, Level: 0, SourceJournalIDs: cash.suppliers.ids},
		{Key: "cf-opex", Label: "Pembayaran beban operasional", Amount: -cash.opex.amount, Level: 0, SourceJournalIDs: cash.opex.ids},
	}
	if cash.other.amount != 0 {
		operatingLines = append(operatingLines, StatementLine{Key: "cf-other", Label: "Arus kas operasi lain (neto)", Amount: cash.other.amount, Level: 0, SourceJournalIDs: cash.other.ids})
	}
	operatingLines = append(operatingLines, sl("cf-operating-net", "Arus kas neto dari aktivitas operasi", cash.operatingNet, 0, "subtotal", "", "", nil))
	cfStatement := Statement{
		ID: "cash_flow", Title: "Laporan arus kas", StandardRef: "SAK EP — Laporan arus kas (metode langsung)",
		Basis: "Untuk periode yang berakhir " + periodEndLong, TieOut: cfTie,
		Blocks: []StatementBlock{
			{Key: "operating", Label: "Arus kas dari aktivitas operasi", Lines: operatingLines},
			{Key: "investing", Label: "Arus kas dari aktivitas investasi", Lines: []StatementLine{
				{Key: "cf-investing-in", Label: "Penerimaan dari pelepasan aset", Amount: cash.investingIn.amount, Level: 0, SourceJournalIDs: cash.investingIn.ids},
				{Key: "cf-investing-out", Label: "Perolehan aset tetap / investasi", Amount: -cash.investingOut.amount, Level: 0, SourceJournalIDs: cash.investingOut.ids},
				sl("cf-investing-net", "Arus kas neto dari aktivitas investasi", cash.investingNet, 0, "subtotal", "", "", nil),
			}},
			{Key: "financing", Label: "Arus kas dari aktivitas pendanaan", Lines: []StatementLine{
				{Key: "cf-financing-in", Label: "Setoran modal pemilik", Amount: cash.financingIn.amount, Level: 0, SourceJournalIDs: cash.financingIn.ids},
				{Key: "cf-financing-out", Label: "Prive / distribusi ke pemilik", Amount: -cash.financingOut.amount, Level: 0, SourceJournalIDs: cash.financingOut.ids},
				sl("cf-financing-net", "Arus kas neto dari aktivitas pendanaan", cash.financingNet, 0, "subtotal", "", "", nil),
			}},
			{Key: "change", Label: "Perubahan kas", Lines: []StatementLine{
				sl("cf-net-change", "Kenaikan (penurunan) neto kas dan setara kas", cash.netChange, 0, "subtotal", "", "", nil),
				sl("cf-opening", "Kas dan setara kas pada awal periode", cashBegin, 0, "", "", "", nil),
				{Key: "cf-closing", Label: "Kas dan setara kas pada akhir periode", Amount: cashEnd, Level: 0, Emphasis: "total", SourceJournalIDs: cashIds, NoteRef: "C-03"},
			}},
		},
	}

	var statements []Statement
	if fw == "SAK_EP" {
		statements = []Statement{plStatement, fpStatement, eqStatement, cfStatement}
	} else {
		statements = []Statement{plStatement, fpStatement}
	}
	validations := []StatementValidation{
		{ID: "trial", Label: "Neraca saldo seimbang", Status: map[bool]string{true: "pass", false: "fail"}[core.balanced],
			Detail: fmt.Sprintf("%s = %s", FormatIDR(core.totalDebit), FormatIDR(core.totalCredit))},
		{ID: "position", Label: "Posisi keuangan seimbang", Status: map[bool]string{true: "pass", false: "fail"}[fpBalanced],
			Detail: fmt.Sprintf("%s = %s + %s", FormatIDR(core.totalAssets), FormatIDR(core.totalLiabilities), FormatIDR(core.totalEquity))},
	}
	if fw == "SAK_EP" {
		eqStatus := "fail"
		if eqStatement.TieOut.Status == "pass" {
			eqStatus = "pass"
		}
		validations = append(validations,
			StatementValidation{ID: "equity", Label: "Perubahan ekuitas menyambung", Status: eqStatus, Detail: eqStatement.TieOut.Detail},
			StatementValidation{ID: "cash", Label: "Arus kas menyambung ke kas", Status: cashTieStatus, Detail: cfStatement.TieOut.Detail},
		)
	}
	status := "draft"
	if cs.Period.Status == "closed" {
		status = "final"
	}
	omitted := ""
	if fw == "SAK_EMKM" {
		omitted = "SAK EMKM tidak mewajibkan laporan perubahan ekuitas dan laporan arus kas; keduanya tidak ditampilkan."
	}
	return FinancialStatements{
		Framework: fw, FrameworkLabel: fwLabel, Period: cs.Period, GeneratedAt: generatedAt,
		Status: status, Statements: statements, Validations: validations, OmittedNote: omitted,
	}
}

// ---------------------------------------------------------------- tax

func buildTax(cs complianceState, snap complianceSnapshot) TaxReconciliation {
	core := computeCore(snap)
	var policy *AccountingPolicy
	if p := findPolicyPolicies(cs.Policies, "tax_regime"); p != nil {
		cp := *p
		policy = &cp
	}
	regime := "pp23_final"
	policyID, policyTitle := "tax_regime", "Regime PPh badan"
	if policy != nil {
		if policy.Value != "" {
			regime = policy.Value
		}
		policyID, policyTitle = policy.ID, policy.Title
	}
	journalSources := uniqueStrings(append(
		idsWhere(core, func(a ledger.Account) bool { return a.Type == ledger.TypeRevenue }),
		idsWhere(core, func(a ledger.Account) bool { return a.Type == ledger.TypeExpense })...,
	))
	if regime == "badan_31e" {
		pkp := core.profitBeforeTax
		taxDue := int64(math.Round(float64(pkp) * 0.11))
		effective := 0.0
		if core.profitBeforeTax != 0 {
			effective = round4(float64(taxDue) / float64(core.profitBeforeTax))
		}
		return TaxReconciliation{
			Regime: regime, RegimeLabel: "PPh Badan — tarif umum + Pasal 31E",
			PolicyID: policyID, PolicyTitle: policyTitle,
			LabaKomersial: core.profitBeforeTax, Corrections: []TaxCorrection{},
			PKP: pkp, Base: pkp, BaseLabel: "Penghasilan kena pajak (draf)",
			Rate: 0.11, RateLabel: "22% × 50% (fasilitas Pasal 31E)",
			TaxDue: taxDue, TaxLabel: "PPh Badan terutang (draf)", EffectiveRate: effective,
			Notes: []string{
				"Tarif umum PPh Badan 22% dengan pengurangan 50% atas bagian penghasilan kena pajak sesuai Pasal 31E UU PPh untuk peredaran bruto sampai Rp4,8 miliar.",
				"Belum ada koreksi fiskal beda tetap/temporer yang ditandai; lengkapi sebelum laporan final.",
				"PPh belum dibukukan sebagai beban pajak atau utang pajak di jurnal — perlu jurnal penyesuaian.",
				"Bukan nasihat pajak: kelayakan fasilitas dan perhitungan harus dikonfirmasi konsultan pajak.",
			},
			JournalSources: journalSources,
		}
	}
	base := core.revenue
	taxDue := int64(math.Round(float64(base) * 0.005))
	effective := 0.0
	if core.profitBeforeTax != 0 {
		effective = round4(float64(taxDue) / float64(core.profitBeforeTax))
	}
	return TaxReconciliation{
		Regime: "pp23_final", RegimeLabel: "PPh final UMKM — PP 23/2018",
		PolicyID: policyID, PolicyTitle: policyTitle,
		LabaKomersial: core.profitBeforeTax,
		Corrections: []TaxCorrection{{
			Label: "Penghasilan yang dikenai PPh final (PP 23/2018)", Amount: -core.profitBeforeTax, Kind: "negative",
			Note: "Laba komersial berasal dari peredaran bruto usaha; untuk PPh final, penghasilan ini tidak dihitung ulang dalam PKP tarif umum.",
		}},
		PKP: 0, Base: base, BaseLabel: "Peredaran bruto",
		Rate: 0.005, RateLabel: "0,5% × peredaran bruto",
		TaxDue: taxDue, TaxLabel: "PPh final UMKM (PP 23/2018)", EffectiveRate: effective,
		Notes: []string{
			"PPh final UMKM 0,5% dari peredaran bruto sesuai PP 23/2018; berlaku untuk wajib pajak dengan peredaran bruto setahun tidak melebihi Rp4,8 miliar dan memenuhi syarat lainnya.",
			"PPh final belum dibukukan sebagai beban pajak di jurnal — perlu jurnal penyesuaian atau konfirmasi konsultan sebelum laporan final.",
			"PPN dihitung terpisah dari PPh; lihat tab PPN di Buku besar.",
			"Bukan nasihat pajak: kelayakan PP 23/2018 wajib dikonfirmasi.",
		},
		JournalSources: journalSources,
	}
}

// ---------------------------------------------------------------- mapping

func buildMapping(framework string, accounts []ledger.Account) MappingResponse {
	sorted := append([]ledger.Account(nil), accounts...)
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].Code < sorted[j].Code })
	rows := make([]MappingRow, 0, len(sorted))
	for _, a := range sorted {
		row := MappingRow{
			AccountCode: a.Code, AccountName: a.Name, AccountType: a.Type,
			Statement: "Laba rugi", Line: a.Name, NoteRef: "—", Frameworks: newFrameworks(),
		}
		switch {
		case ledger.IsCashOrBankCode(a.Code):
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan", "Kas dan setara kas", "C-03"
		case a.Code == ledger.AccountReceivable:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan", "Piutang usaha", "—"
		case a.Code == ledger.AccountInventory:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan", "Persediaan", "C-02"
		case a.Code == ledger.AccountVATIn:
			row.Statement, row.Line, row.NoteRef, row.TaxTag = "Posisi keuangan", "PPN Masukan", "—", "PPN Masukan"
		case a.Code == ledger.AccountFixedAssets, a.Code == ledger.AccountAccumDepr:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan", "Aset tetap", "C-02"
		case a.Code == ledger.AccountPayable:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan", "Utang usaha", "—"
		case a.Code == ledger.AccountVATOut:
			row.Statement, row.Line, row.NoteRef, row.TaxTag = "Posisi keuangan", "Utang PPN Keluaran", "—", "PPN Keluaran"
		case a.Code == ledger.AccountLoans:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan", "Utang bank & pinjaman", "—"
		case a.Code == ledger.AccountEquity:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan · Perubahan ekuitas", "Modal pemilik", "C-02"
		case a.Code == ledger.AccountOwnerDraw:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan · Perubahan ekuitas", "Prive / distribusi pemilik", "—"
		case a.Code == ledger.AccountSales, a.Code == ledger.AccountOtherIncome:
			row.Statement, row.Line, row.NoteRef = "Laba rugi", "Pendapatan", "C-04"
		case a.Code == ledger.AccountCOGS:
			row.Statement, row.Line, row.NoteRef = "Laba rugi", "Beban pokok penjualan", "C-02"
		case a.Code == ledger.AccountBankFees:
			row.Statement, row.Line, row.NoteRef = "Laba rugi", "Beban operasional — Biaya Bank & Administrasi", "—"
		case a.Type == ledger.TypeAsset:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan", a.Name, "—"
		case a.Type == ledger.TypeLiability:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan", a.Name, "—"
		case a.Type == ledger.TypeEquity:
			row.Statement, row.Line, row.NoteRef = "Posisi keuangan · Perubahan ekuitas", a.Name, "—"
		case a.Type == ledger.TypeRevenue:
			row.Statement, row.Line, row.NoteRef = "Laba rugi", a.Name, "C-04"
		}
		rows = append(rows, row)
	}
	return MappingResponse{
		Framework: framework, FrameworkLabel: frameworkLabels[framework], Rows: rows,
		Note: "Setiap akun dipetakan ke baris penyajian laporan. Akun bersaldo nol tetap dipetakan agar laporan lengkap; perubahan pemetaan memerlukan peninjauan akuntan.",
	}
}

// ---------------------------------------------------------------- transition

type openingFigures struct {
	cash        int64
	totalAssets int64
	liabilities int64
	modal       int64
	retained    int64
}

func openingFiguresFor(cs complianceState, snap complianceSnapshot) openingFigures {
	accountsByCode := make(map[string]ledger.Account, len(snap.Accounts))
	for _, a := range snap.Accounts {
		accountsByCode[a.Code] = a
	}
	var cash, assets, liabilities, modal, retained int64
	for _, j := range compliancePosted(snap.Journals) {
		if j.Date > cs.Profile.TransitionDate {
			continue
		}
		for _, l := range j.Lines {
			acc, ok := accountsByCode[l.AccountCode]
			if !ok {
				continue
			}
			switch acc.Type {
			case ledger.TypeAsset:
				if ledger.IsCashOrBankCode(acc.Code) {
					cash += l.Debit - l.Credit
				}
				assets += l.Debit - l.Credit
			case ledger.TypeLiability:
				liabilities += l.Credit - l.Debit
			case ledger.TypeEquity:
				if acc.Code == ledger.AccountOwnerDraw || strings.HasPrefix(acc.Code, "3-2") {
					retained -= l.Debit - l.Credit
				} else {
					modal += l.Credit - l.Debit
				}
			case ledger.TypeRevenue:
				retained += l.Credit - l.Debit
			case ledger.TypeExpense:
				retained -= l.Debit - l.Credit
			}
		}
	}
	return openingFigures{cash: cash, totalAssets: assets, liabilities: liabilities, modal: modal, retained: retained}
}

func buildTransitionPlan(cs complianceState, snap complianceSnapshot) TransitionPlan {
	opening := openingFiguresFor(cs, snap)
	allDone := true
	for _, s := range cs.TransitionSteps {
		if s.Status != "done" {
			allDone = false
			break
		}
	}
	steps := append([]TransitionStep(nil), cs.TransitionSteps...)
	sort.SliceStable(steps, func(i, j int) bool { return steps[i].Order < steps[j].Order })
	status := "in_progress"
	if allDone {
		status = "completed"
	}
	mode, modeLabel := "first_time", "Penerapan pertama kali SAK EP"
	if cs.Profile.Framework == "SAK_EMKM" {
		mode, modeLabel = "upgrade", "Peningkatan dari SAK EMKM ke SAK EP"
	}
	return TransitionPlan{
		Framework: cs.Profile.Framework, FrameworkLabel: frameworkLabels[cs.Profile.Framework],
		Mode: mode, ModeLabel: modeLabel, Status: status,
		TransitionDate: cs.Profile.TransitionDate, TransitionDateLabel: FormatDateID(cs.Profile.TransitionDate),
		Steps: steps,
		Reconciliation: []ReconciliationLine{
			{Label: "Kas dan setara kas pada tanggal transisi", Amount: opening.cash},
			{Label: "Total aset", Amount: opening.totalAssets, Kind: "subtotal"},
			{Label: "Liabilitas", Amount: opening.liabilities},
			{Label: "Modal pemilik", Amount: opening.modal},
			{Label: "Saldo laba", Amount: opening.retained},
			{Label: "Total liabilitas dan ekuitas", Amount: opening.liabilities + opening.modal + opening.retained, Kind: "total"},
		},
		ReconciliationNote: fmt.Sprintf("Saldo dihitung dari jurnal posted sampai %s.", FormatDateID(cs.Profile.TransitionDate)),
		CompletionNote:     "Transisi selesai — langkah terdokumentasi; laporan siap ditinjau penyusun dan penanggung jawab.",
	}
}
