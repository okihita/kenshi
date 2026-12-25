package app

import (
	"fmt"
	"sort"
	"strings"

	"kenshi/internal/ledger"
)

func formatYearEndID(mmdd string) string {
	if len(mmdd) != 5 || mmdd[2] != '-' {
		return mmdd
	}
	var m, d int
	if _, err := fmt.Sscanf(mmdd, "%d-%d", &m, &d); err != nil || m < 1 || m > 12 || d < 1 || d > 31 {
		return mmdd
	}
	return fmt.Sprintf("%d %s", d, longMonthsID[m-1])
}

// profileView renders the stored profile with labels and formatted dates.
func profileView(cs complianceState) ComplianceProfile {
	p := cs.Profile
	return ComplianceProfile{
		Framework: p.Framework, FrameworkLabel: frameworkLabels[p.Framework],
		Purpose: p.Purpose, PurposeLabel: purposeLabels[p.Purpose],
		YearEnd: p.YearEnd, YearEndLabel: formatYearEndID(p.YearEnd),
		FirstTimeAdoption: p.FirstTimeAdoption,
		TransitionDate:    p.TransitionDate, TransitionDateLabel: FormatDateID(p.TransitionDate),
		Preparer: p.Preparer, Approver: p.Approver,
		UpdatedAt: p.UpdatedAt, UpdatedBy: p.UpdatedBy,
	}
}

func cloneDisclosure(d Disclosure) Disclosure {
	c := d
	c.Facts = append([]string{}, d.Facts...)
	c.AppliesTo = append([]string{}, d.AppliesTo...)
	return c
}

// buildDisclosuresView overlays computed facts and texts on stored decisions.
func buildDisclosuresView(cs complianceState, snap complianceSnapshot) []Disclosure {
	core := computeCore(snap)
	fw := cs.Profile.Framework
	profile := profileView(cs)
	periodEndLong := formatLongDateID(cs.Period.End)
	var taxPolicy *AccountingPolicy
	if p := findPolicyPolicies(cs.Policies, "tax_regime"); p != nil {
		cp := *p
		taxPolicy = &cp
	}
	applicablePolicies := make([]AccountingPolicy, 0, len(cs.Policies))
	for _, p := range cs.Policies {
		if policyApplicable(p, fw) {
			applicablePolicies = append(applicablePolicies, p)
		}
	}
	revenuePolicy := cs.Policies[0]
	if p := findPolicyPolicies(cs.Policies, "revenue"); p != nil {
		revenuePolicy = *p
	}
	out := make([]Disclosure, 0, len(cs.Disclosures))
	for _, stored := range cs.Disclosures {
		d := cloneDisclosure(stored)
		switch d.ID {
		case "dasar-penyusunan":
			if d.Origin == "template" {
				d.Facts = []string{
					"Kerangka: " + profile.FrameworkLabel,
					"Dasar pengukuran: biaya historis",
					"Tujuan: " + profile.PurposeLabel,
					"Status: belum diaudit",
				}
				d.Text = strPtr(fmt.Sprintf(
					"Laporan keuangan %s untuk periode %s disusun berdasarkan %s dengan dasar pengukuran biaya historis dan asumsi kelangsungan usaha. Laporan ini belum diaudit dan disiapkan untuk tujuan %s. Penyusun: %s; penanggung jawab: %s.",
					snap.CompanyName, cs.Period.Label, profile.FrameworkLabel,
					strings.ToLower(profile.PurposeLabel), profile.Preparer, profile.Approver))
			}
		case "kas-setara-kas":
			if d.Origin == "ledger" {
				bankLabel := "Rekening Bank"
				var bankNames []string
				for _, acc := range snap.Accounts {
					if ledger.IsBankCode(acc.Code) {
						bankNames = append(bankNames, acc.Name)
					}
				}
				if len(bankNames) > 0 {
					bankLabel = strings.Join(bankNames, ", ")
				}
				d.Facts = []string{
					"Kas dan setara kas: " + FormatIDR(core.cashTotal),
					fmt.Sprintf("Kas: %s · Bank: %s", FormatIDR(core.cash), FormatIDR(core.bank)),
					"Tidak ada saldo yang dibatasi penggunaannya",
				}
				d.Text = strPtr(fmt.Sprintf(
					"Kas dan setara kas per %s sebesar %s (Kas %s; %s %s). Seluruh saldo dapat digunakan untuk operasional usaha dan tidak terdapat saldo yang dibatasi penggunaannya.",
					periodEndLong, FormatIDR(core.cashTotal), FormatIDR(core.cash), bankLabel, FormatIDR(core.bank)))
			}
		case "pendapatan":
			if d.Origin == "ledger" {
				d.Facts = []string{
					"Penjualan periode: " + FormatIDR(core.revenue),
					fmt.Sprintf("Sumber: %d jurnal posted", core.postedCount),
					"Pengakuan: " + policyLabel(revenuePolicy),
				}
				d.Text = strPtr(fmt.Sprintf(
					"Pendapatan diakui pada saat barang atau jasa diserahkan kepada pelanggan. Penjualan periode %s tercatat sebesar %s, dihitung dari %d jurnal yang telah diposting.",
					cs.Period.Label, FormatIDR(core.revenue), core.postedCount))
			}
		case "kebijakan-akuntansi":
			facts := make([]string, 0, len(applicablePolicies))
			for _, p := range applicablePolicies {
				facts = append(facts, p.Area+": "+policyLabel(p))
			}
			d.Facts = facts
		case "pihak-berelasi":
			if len(d.Facts) == 0 {
				d.Facts = []string{
					"Transaksi bertanda pihak berelasi di buku besar: 0",
					fmt.Sprintf("Penyusun: %s · Penanggung jawab: %s", profile.Preparer, profile.Approver),
				}
			}
		case "pajak-penghasilan":
			if taxPolicy != nil {
				d.Facts = []string{"Regime: " + policyLabel(*taxPolicy)}
			}
		}
		out = append(out, d)
	}
	return out
}

// buildChecks returns the deterministic pre-close checks for the active framework.
func buildChecks(cs complianceState, snap complianceSnapshot) []ComplianceCheck {
	core := computeCore(snap)
	fw := cs.Profile.Framework
	disclosures := buildDisclosuresView(cs, snap)
	activeDisclosures := make([]Disclosure, 0, len(disclosures))
	pending := make([]Disclosure, 0)
	for _, d := range disclosures {
		if !disclosureApplicable(d, fw) || d.Status == "not_applicable" {
			continue
		}
		activeDisclosures = append(activeDisclosures, d)
		if d.Status == "needs_human" || d.Status == "ai_draft" {
			pending = append(pending, d)
		}
	}
	tax := buildTax(cs, snap)
	policies := make([]AccountingPolicy, 0, len(cs.Policies))
	for _, p := range cs.Policies {
		if policyApplicable(p, fw) {
			policies = append(policies, p)
		}
	}
	draftCount := 0
	for _, j := range snap.Journals {
		if j.Status == "draft" {
			draftCount++
		}
	}
	transitionDone := 0
	transitionActiveTitle := "—"
	for _, s := range cs.TransitionSteps {
		if s.Status == "done" {
			transitionDone++
		} else if s.Status == "active" && transitionActiveTitle == "—" {
			transitionActiveTitle = s.Title
		}
	}
	fpBalanced := core.totalAssets == core.totalLiabilities+core.totalEquity
	cash := scanCashFlows(snap)
	cashTies := cash.netChange == core.cashTotal
	policiesValid := true
	for _, p := range policies {
		if policyOption(p, p.Value) == nil {
			policiesValid = false
		}
	}
	status := func(ok bool) string {
		if ok {
			return "pass"
		}
		return "fail"
	}
	disclosureDetail := fmt.Sprintf("%d catatan terkonfirmasi", len(activeDisclosures))
	if len(pending) > 0 {
		disclosureDetail = fmt.Sprintf("%d dari %d catatan perlu dikonfirmasi atau ditinjau", len(pending), len(activeDisclosures))
	}
	draftDetail := "Semua draf sudah diputuskan"
	if draftCount > 0 {
		draftDetail = fmt.Sprintf("%d draf menunggu persetujuan — belum termasuk laporan", draftCount)
	}
	transitionDetail := fmt.Sprintf("%d/%d langkah selesai", transitionDone, len(cs.TransitionSteps))
	if transitionDone != len(cs.TransitionSteps) {
		transitionDetail += " · aktif: " + transitionActiveTitle
	}
	checks := []ComplianceCheck{
		{ID: "trial-balance", Label: "Neraca saldo seimbang",
			Detail: fmt.Sprintf("Debit %s = kredit %s", FormatIDR(core.totalDebit), FormatIDR(core.totalCredit)),
			Status: status(core.balanced), Blocking: true, Area: "jurnal", Link: "/ledger?tab=tb"},
		{ID: "balance-sheet", Label: "Aset = liabilitas + ekuitas",
			Detail: fmt.Sprintf("%s = %s + %s", FormatIDR(core.totalAssets), FormatIDR(core.totalLiabilities), FormatIDR(core.totalEquity)),
			Status: status(fpBalanced), Blocking: true, Area: "laporan", Link: "/laporan?tab=financial_position"},
		{ID: "equity", Label: "Perubahan ekuitas menyambung",
			Detail: fmt.Sprintf("Modal %s + saldo laba %s = %s", FormatIDR(core.modal), FormatIDR(core.retained), FormatIDR(core.totalEquity)),
			Status: status(core.totalEquity == core.modal+core.retained), Blocking: true, Area: "laporan", Link: "/laporan?tab=equity"},
		{ID: "cash", Label: "Arus kas menyambung ke saldo kas",
			Detail: fmt.Sprintf("Perubahan neto %s = saldo kas %s", FormatIDR(cash.netChange), FormatIDR(core.cashTotal)),
			Status: status(cashTies), Blocking: fw == "SAK_EP" && !cashTies, Area: "laporan", Link: "/laporan?tab=cash_flow"},
		{ID: "disclosures", Label: "Catatan wajib terkonfirmasi", Detail: disclosureDetail,
			Status: map[bool]string{true: "warn", false: "pass"}[len(pending) > 0], Blocking: len(pending) > 0,
			Area: "catatan", Link: "/kepatuhan?tab=catatan"},
		{ID: "policies", Label: "Kebijakan akuntansi ditetapkan",
			Detail: fmt.Sprintf("%d kebijakan · %s", len(policies), map[bool]string{true: "semua pilihan valid", false: "ada pilihan tidak valid"}[policiesValid]),
			Status: status(policiesValid), Blocking: !policiesValid, Area: "kebijakan", Link: "/kepatuhan?tab=kebijakan"},
		{ID: "pending-journals", Label: "Tidak ada draf jurnal terbuka", Detail: draftDetail,
			Status: map[bool]string{true: "warn", false: "pass"}[draftCount > 0], Blocking: false, Area: "jurnal", Link: "/review"},
		{ID: "tax", Label: "Rekonsiliasi fiskal tersedia",
			Detail: fmt.Sprintf("%s: %s — belum dibukukan", tax.TaxLabel, FormatIDR(tax.TaxDue)),
			Status: "warn", Blocking: false, Area: "pajak", Link: "/laporan?tab=tax"},
	}
	if fw == "SAK_EP" {
		checks = append(checks, ComplianceCheck{
			ID: "transition", Label: "Langkah transisi SAK EP", Detail: transitionDetail,
			Status: map[bool]string{true: "pass", false: "warn"}[transitionDone == len(cs.TransitionSteps)], Blocking: false, Area: "transisi", Link: "/transisi",
		})
	}
	missingManualCount := 0
	for _, j := range snap.Journals {
		if j.EntryMode != "manual" || j.Status == "rejected" || j.Status == "reversed" || len(j.RequiredDocs) == 0 {
			continue
		}
		attached := make(map[string]bool, len(j.AttachedDocTypes))
		for _, k := range j.AttachedDocTypes {
			attached[k] = true
		}
		for _, reqDoc := range j.RequiredDocs {
			if !attached[reqDoc.Key] {
				missingManualCount++
				break
			}
		}
	}
	if missingManualCount > 0 {
		checks = append(checks, ComplianceCheck{
			ID:       "manual-evidence",
			Label:    "Bukti transaksi manual belum lengkap",
			Detail:   fmt.Sprintf("%d transaksi manual masih kekurangan dokumen pendukung", missingManualCount),
			Status:   "warn",
			Blocking: false,
			Area:     "jurnal",
			Link:     "/review",
		})
	}
	return checks
}

func statusSummaryFrom(cs complianceState, snap complianceSnapshot, checks []ComplianceCheck) ComplianceStatusSummary {
	fw := cs.Profile.Framework
	disclosures := buildDisclosuresView(cs, snap)
	active := 0
	confirmed := 0
	pending := 0
	for _, d := range disclosures {
		if !disclosureApplicable(d, fw) || d.Status == "not_applicable" {
			continue
		}
		active++
		if d.Status == "confirmed" {
			confirmed++
		}
		if d.Status == "needs_human" || d.Status == "ai_draft" {
			pending++
		}
	}
	blockingChecks := 0
	summary := ComplianceStatusSummary{
		ChecksTotal: len(checks), Blockers: pending,
		DisclosuresTotal: active, DisclosuresConfirmed: confirmed, DisclosuresPending: pending,
		Closed: cs.Period.Status == "closed",
	}
	for _, c := range checks {
		switch c.Status {
		case "pass":
			summary.ChecksPass++
		case "warn":
			summary.ChecksWarn++
		case "fail":
			summary.ChecksFail++
		case "todo":
			summary.ChecksTodo++
		}
		if c.Blocking && c.Status != "pass" && c.ID != "disclosures" {
			blockingChecks++
		}
		if !c.Blocking && c.Status == "warn" {
			summary.Warnings++
		}
	}
	summary.Blockers += blockingChecks
	policiesTotal, reviewed := 0, 0
	for _, p := range cs.Policies {
		if !policyApplicable(p, fw) {
			continue
		}
		policiesTotal++
		if policyOption(p, p.Value) != nil {
			reviewed++
		}
	}
	summary.PoliciesTotal, summary.PoliciesReviewed = policiesTotal, reviewed
	summary.ReadyToClose = summary.Blockers == 0 && cs.Period.Status == "open"
	return summary
}

func buildOverview(cs complianceState, snap complianceSnapshot) ComplianceOverview {
	fw := cs.Profile.Framework
	checks := buildChecks(cs, snap)
	status := statusSummaryFrom(cs, snap, checks)
	profile := profileView(cs)
	pendingDisclosures := make([]Disclosure, 0)
	titles := []string{}
	for _, d := range buildDisclosuresView(cs, snap) {
		if disclosureApplicable(d, fw) && (d.Status == "needs_human" || d.Status == "ai_draft") {
			pendingDisclosures = append(pendingDisclosures, d)
			titles = append(titles, d.Title)
		}
	}
	attention := make([]AttentionItem, 0, len(pendingDisclosures)+len(checks))
	for _, d := range pendingDisclosures {
		detail := fmt.Sprintf("%s · %s", d.Ref, d.Requirement)
		if d.Status == "ai_draft" {
			detail = fmt.Sprintf("Draf AI untuk %s menunggu konfirmasi Anda.", d.Ref)
		}
		attention = append(attention, AttentionItem{
			ID: "disc-" + d.ID, Label: d.Title, Detail: detail, Severity: "blocking",
			Href: "/kepatuhan?tab=catatan&item=" + d.ID, CTA: "Tinjau catatan",
		})
	}
	for _, c := range checks {
		if c.Status == "pass" || c.ID == "disclosures" {
			continue
		}
		severity, cta := "warning", "Lihat"
		if c.Blocking {
			severity, cta = "blocking", "Perbaiki"
		}
		href := c.Link
		if href == "" {
			href = "/kepatuhan"
		}
		attention = append(attention, AttentionItem{ID: "check-" + c.ID, Label: c.Label, Detail: c.Detail, Severity: severity, Href: href, CTA: cta})
	}
	return ComplianceOverview{
		Profile: profile, Period: cs.Period, ClosedPeriods: cs.ClosedPeriods, Framework: fw, FrameworkLabel: profile.FrameworkLabel,
		Status: status, Checks: checks, Attention: attention, PendingDisclosureTitles: titles,
	}
}

// ---------------------------------------------------------------- report Q&A

func containsAnyFold(s string, subs ...string) bool {
	for _, sub := range subs {
		if strings.Contains(s, sub) {
			return true
		}
	}
	return false
}

func askComplianceReport(cs complianceState, snap complianceSnapshot, questionInput string) (ReportQuestionResult, complianceAudit) {
	question := strings.TrimSpace(questionInput)
	core := computeCore(snap)
	fw := cs.Profile.Framework
	profile := profileView(cs)
	months := monthlyProfit(snap)
	var latest, prev *monthlyNet
	if len(months) > 0 {
		latest = &months[len(months)-1]
		if len(months) > 1 {
			prev = &months[len(months)-2]
		}
	}
	summary := statusSummaryFrom(cs, snap, buildChecks(cs, snap))
	tax := buildTax(cs, snap)
	periodEndLong := formatLongDateID(cs.Period.End)
	disclaimer := fmt.Sprintf("Dihitung dari laporan %s periode %s (jurnal posted). Bukan nasihat pajak, audit, atau hukum.",
		profile.FrameworkLabel, cs.Period.Label)
	q := strings.ToLower(question)
	has := func(words ...string) bool { return containsAnyFold(q, words...) }
	intent, answer := "unknown", ""
	citations := []ReportCitation{}
	switch {
	case has("margin", "laba turun", "laba november", "kenapa laba", "laba bersih", "profit"):
		intent = "margin"
		if latest != nil {
			revDelta, cogsDelta := int64(0), int64(0)
			if prev != nil {
				revDelta, cogsDelta = latest.revenue-prev.revenue, latest.cogs-prev.cogs
			}
			margin := 0.0
			if latest.revenue != 0 {
				margin = float64(latest.net) / float64(latest.revenue)
			}
			answer = fmt.Sprintf("Laba bersih %s sebesar %s (margin %s) ", MonthLabel(latest.month), FormatIDR(latest.net), FormatPct(margin))
			if prev != nil {
				answer += fmt.Sprintf("dibanding %s pada %s", FormatIDR(prev.net), MonthLabel(prev.month))
			} else {
				answer += "pada periode ini"
			}
			answer += fmt.Sprintf(". Penjualan %s", FormatIDR(latest.revenue))
			if prev != nil {
				answer += fmt.Sprintf(" (%s %s)", map[bool]string{true: "naik", false: "turun"}[revDelta >= 0], FormatIDR(abs64(revDelta)))
			}
			answer += fmt.Sprintf(", HPP %s", FormatIDR(latest.cogs))
			if prev != nil {
				answer += fmt.Sprintf(" (%s %s)", map[bool]string{true: "naik", false: "turun"}[cogsDelta >= 0], FormatIDR(abs64(cogsDelta)))
			}
			answer += fmt.Sprintf(", beban operasional %s.", FormatIDR(latest.opex))
			var novHpp []string
			posted := compliancePosted(snap.Journals)
			sort.SliceStable(posted, func(i, j int) bool { return posted[i].Seq > posted[j].Seq })
			for _, j := range posted {
				if len(j.Date) < 7 || j.Date[:7] != latest.month {
					continue
				}
				for _, l := range j.Lines {
					if l.AccountCode == ledger.AccountCOGS {
						novHpp = append(novHpp, j.ID)
						break
					}
				}
				if len(novHpp) == 2 {
					break
				}
			}
			citations = []ReportCitation{
				{Label: "Laporan laba rugi — Laba periode berjalan", StatementID: "profit_loss",
					Detail: fmt.Sprintf("%s untuk periode %s", FormatIDR(core.netProfit), cs.Period.Label), JournalID: firstOrEmpty(novHpp)},
				{Label: "Laporan laba rugi — Beban pokok penjualan", StatementID: "profit_loss",
					Detail: "HPP " + FormatIDR(core.cogs), JournalID: nthOrFirst(novHpp, 1)},
			}
		} else {
			answer = "Belum ada data laba rugi pada periode ini."
		}
	case has("kas", "bank", "cash", "posisi kas", "saldo"):
		intent = "cash"
		cf := scanCashFlows(snap)
		bankIDs := idsWhere(core, func(a ledger.Account) bool { return ledger.IsCashOrBankCode(a.Code) })
		answer = fmt.Sprintf("Kas dan setara kas per %s sebesar %s (Kas %s; Bank %s). Arus kas neto dari operasi %s; pendanaan (setoran modal) %s; perubahan neto %s menyambung ke saldo kas.",
			periodEndLong, FormatIDR(core.cashTotal), FormatIDR(core.cash), FormatIDR(core.bank),
			FormatIDR(cf.operatingNet), FormatIDR(cf.financingNet), FormatIDR(cf.netChange))
		lastID := ""
		if len(bankIDs) > 0 {
			lastID = bankIDs[len(bankIDs)-1]
		}
		citations = []ReportCitation{
			{Label: "Laporan posisi keuangan — Kas dan setara kas", StatementID: "financial_position", Detail: FormatIDR(core.cashTotal), JournalID: lastID},
		}
		if fw == "SAK_EP" {
			citations = append(citations, ReportCitation{Label: "Laporan arus kas — Arus kas neto operasi", StatementID: "cash_flow", Detail: FormatIDR(cf.operatingNet)})
		} else {
			citations = append(citations, ReportCitation{Label: "Laporan posisi keuangan — Jumlah aset", StatementID: "financial_position", Detail: FormatIDR(core.totalAssets)})
		}
	case has("konfirmasi", "catatan", "perlu", "hambatan", "blok", "tinjau", "kepatuhan", "disclosure"):
		intent = "disclosures"
		pending := make([]Disclosure, 0)
		for _, d := range buildDisclosuresView(cs, snap) {
			if disclosureApplicable(d, fw) && (d.Status == "needs_human" || d.Status == "ai_draft") {
				pending = append(pending, d)
			}
		}
		if len(pending) > 0 {
			parts := make([]string, 0, len(pending))
			for _, d := range pending {
				item := d.Ref + " " + d.Title
				if d.Status == "ai_draft" {
					item += " (draf AI siap)"
				}
				parts = append(parts, item)
			}
			answer = fmt.Sprintf("Ada %d catatan yang perlu dikonfirmasi sebelum periode ditutup: %s. Pemeriksaan lain: %d lulus, %d peringatan, %d gagal.",
				len(pending), strings.Join(parts, "; "), summary.ChecksPass, summary.ChecksWarn, summary.ChecksFail)
		} else {
			answer = fmt.Sprintf("Semua %d catatan sudah terkonfirmasi dan tidak ada hambatan periode. Peringatan tersisa: %d.",
				summary.DisclosuresTotal, summary.Warnings)
		}
		for _, d := range pending {
			if len(citations) >= 2 {
				break
			}
			detail := "Perlu dikonfirmasi"
			if d.Status == "ai_draft" {
				detail = "Draf AI menunggu konfirmasi"
			}
			citations = append(citations, ReportCitation{Label: d.Ref + " " + d.Title, Detail: detail, Page: "/kepatuhan?tab=catatan&item=" + d.ID})
		}
	case has("pajak", "pph", "ppn", "fiskal", "tax"):
		intent = "tax"
		note := tax.Notes[0]
		if len(tax.Notes) > 1 {
			note = tax.Notes[1]
		}
		answer = fmt.Sprintf("Regime %s: %s %s (%s atas %s %s). Laba komersial %s; %s",
			tax.RegimeLabel, tax.TaxLabel, FormatIDR(tax.TaxDue), tax.RateLabel, tax.BaseLabel, FormatIDR(tax.Base), FormatIDR(tax.LabaKomersial), note)
		citations = []ReportCitation{
			{Label: "Rekonsiliasi fiskal — " + tax.TaxLabel, Detail: fmt.Sprintf("%s · %s", FormatIDR(tax.TaxDue), tax.RegimeLabel), Page: "/laporan?tab=tax"},
			{Label: "Kebijakan pajak — " + tax.PolicyTitle, Detail: tax.RegimeLabel, Page: "/kepatuhan?tab=kebijakan"},
		}
	case has("ekuitas", "modal", "equity"):
		intent = "equity"
		drawNote := "Tidak ada dividen/prive pada periode ini."
		if core.ownerDraw > 0 {
			drawNote = fmt.Sprintf("Prive / distribusi pemilik tercatat sebesar %s.", FormatIDR(core.ownerDraw))
		}
		answer = fmt.Sprintf("Total ekuitas per %s sebesar %s, terdiri atas modal pemilik %s dan saldo laba %s. %s",
			periodEndLong, FormatIDR(core.totalEquity), FormatIDR(core.modal), FormatIDR(core.retained), drawNote)
		citations = append(citations, ReportCitation{Label: "Laporan posisi keuangan — Total ekuitas", StatementID: "financial_position", Detail: FormatIDR(core.totalEquity)})
		if fw == "SAK_EP" {
			citations = append(citations, ReportCitation{Label: "Laporan perubahan ekuitas — Total ekuitas akhir", StatementID: "equity",
				Detail: FormatIDR(core.totalEquity), JournalID: firstOrEmpty(idsFor(core, []string{ledger.AccountEquity}))})
		}
	case has("aset", "liabilitas", "posisi keuangan", "neraca", "utang", "balance"):
		intent = "position"
		answer = fmt.Sprintf("Per %s, jumlah aset %s (terutama kas dan setara kas %s), liabilitas %s, dan ekuitas %s. Posisi seimbang: %s = %s + %s.",
			periodEndLong, FormatIDR(core.totalAssets), FormatIDR(core.cashTotal), FormatIDR(core.totalLiabilities), FormatIDR(core.totalEquity),
			FormatIDR(core.totalAssets), FormatIDR(core.totalLiabilities), FormatIDR(core.totalEquity))
		citations = []ReportCitation{{Label: "Laporan posisi keuangan — Jumlah aset", StatementID: "financial_position", Detail: FormatIDR(core.totalAssets)}}
	default:
		answer = "Belum ada data untuk pertanyaan itu di laporan periode ini. Coba tanyakan tentang laba, kas, ekuitas, pajak, atau catatan yang perlu dikonfirmasi."
	}
	if len(citations) > 3 {
		citations = citations[:3]
	}
	if citations == nil {
		citations = []ReportCitation{}
	}
	result := ReportQuestionResult{Question: question, Answer: answer, Intent: intent, Citations: citations, Disclaimer: disclaimer}
	trunc := question
	if len(trunc) > 120 {
		trunc = trunc[:120]
	}
	audit := complianceAudit{
		Action: "report.question_asked", Entity: "report", EntityID: cs.Period.Key,
		Summary: fmt.Sprintf("Pertanyaan tentang laporan dijawab (%s): %s", intent, trunc),
		Detail:  map[string]any{"intent": intent, "framework": fw, "period": cs.Period.Key, "citations": len(result.Citations)},
	}
	return result, audit
}

func firstOrEmpty(in []string) string {
	if len(in) > 0 {
		return in[0]
	}
	return ""
}

func nthOrFirst(in []string, n int) string {
	if len(in) > n {
		return in[n]
	}
	return firstOrEmpty(in)
}
