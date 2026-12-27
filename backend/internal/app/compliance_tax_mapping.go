package app

import (
	"fmt"
	"math"
	"sort"
	"strings"

	"kenshi/internal/ledger"
)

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
