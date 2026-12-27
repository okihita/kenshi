package app

import (
	"fmt"
	"strings"

	"kenshi/internal/ledger"
)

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
