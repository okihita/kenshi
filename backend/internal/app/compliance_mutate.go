package app

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"
)

func trimSpace(s string) string { return strings.TrimSpace(s) }

// ---------------------------------------------------------------- read endpoints

func (a *App) ComplianceOverview(ctx context.Context) (ComplianceOverview, error) {
	cs, snap, err := a.readCompliance(ctx)
	if err != nil {
		return ComplianceOverview{}, err
	}
	return buildOverview(cs, snap), nil
}

func (a *App) ComplianceStatements(ctx context.Context) (FinancialStatements, error) {
	cs, snap, err := a.readCompliance(ctx)
	if err != nil {
		return FinancialStatements{}, err
	}
	return buildStatements(cs, snap, a.nowISO()), nil
}

func (a *App) ComplianceTax(ctx context.Context) (TaxReconciliation, error) {
	cs, snap, err := a.readCompliance(ctx)
	if err != nil {
		return TaxReconciliation{}, err
	}
	return buildTax(cs, snap), nil
}

func (a *App) ComplianceDisclosures(ctx context.Context) (DisclosuresResponse, error) {
	cs, snap, err := a.readCompliance(ctx)
	if err != nil {
		return DisclosuresResponse{}, err
	}
	fw := cs.Profile.Framework
	profile := profileView(cs)
	all := buildDisclosuresView(cs, snap)
	out := make([]Disclosure, 0, len(all))
	for _, d := range all {
		if disclosureApplicable(d, fw) {
			out = append(out, d)
		}
	}
	return DisclosuresResponse{Framework: fw, FrameworkLabel: profile.FrameworkLabel, Period: cs.Period, Disclosures: out}, nil
}

func (a *App) CompliancePolicies(ctx context.Context) (PoliciesResponse, error) {
	cs, _, err := a.readCompliance(ctx)
	if err != nil {
		return PoliciesResponse{}, err
	}
	fw := cs.Profile.Framework
	out := make([]AccountingPolicy, 0, len(cs.Policies))
	for _, p := range cs.Policies {
		if policyApplicable(p, fw) {
			out = append(out, p)
		}
	}
	return PoliciesResponse{Framework: fw, FrameworkLabel: frameworkLabels[fw], Policies: out}, nil
}

func (a *App) ComplianceMapping(ctx context.Context) (MappingResponse, error) {
	cs, snap, err := a.readCompliance(ctx)
	if err != nil {
		return MappingResponse{}, err
	}
	return buildMapping(cs.Profile.Framework, snap.Accounts), nil
}

func (a *App) ComplianceTransition(ctx context.Context) (TransitionPlan, error) {
	cs, snap, err := a.readCompliance(ctx)
	if err != nil {
		return TransitionPlan{}, err
	}
	return buildTransitionPlan(cs, snap), nil
}

// ---------------------------------------------------------------- mutations

func findDisclosureState(cs *complianceState, id string) *Disclosure {
	for i := range cs.Disclosures {
		if cs.Disclosures[i].ID == id {
			return &cs.Disclosures[i]
		}
	}
	return nil
}

func findDisclosureByID(disclosures []Disclosure, id string) *Disclosure {
	for i := range disclosures {
		if disclosures[i].ID == id {
			return &disclosures[i]
		}
	}
	return nil
}

func ensurePeriodOpen(cs complianceState) error {
	if cs.Period.Status == "closed" {
		return fmt.Errorf("%w: periode %s sudah ditutup. Lanjut ke periode berikutnya atau buka kembali periode dengan alasan di halaman Tutup periode.", ErrConflict, cs.Period.Label)
	}
	return nil
}

func validMonthDay(mmdd string) bool {
	if len(mmdd) != 5 || mmdd[2] != '-' {
		return false
	}
	_, err := time.Parse("2006-01-02", "2024-"+mmdd)
	return err == nil
}

func (a *App) UpdateComplianceProfile(ctx context.Context, patch ComplianceProfilePatch) (ComplianceProfile, error) {
	cs, _, err := a.mutateCompliance(ctx, func(cs *complianceState, _ complianceSnapshot) (*complianceAudit, bool, error) {
		if err := ensurePeriodOpen(*cs); err != nil {
			return nil, false, err
		}
		prev := cs.Profile
		next := prev
		if patch.Framework != nil {
			if _, ok := frameworkLabels[*patch.Framework]; !ok {
				return nil, false, fmt.Errorf("%w: kerangka akuntansi tidak dikenal. Pilih SAK EP atau SAK EMKM.", ErrInvalid)
			}
			next.Framework = *patch.Framework
		}
		if patch.Purpose != nil {
			if _, ok := purposeLabels[*patch.Purpose]; !ok {
				return nil, false, fmt.Errorf("%w: tujuan pelaporan tidak dikenal.", ErrInvalid)
			}
			next.Purpose = *patch.Purpose
		}
		if patch.TransitionDate != nil {
			if !validDateString(*patch.TransitionDate) {
				return nil, false, fmt.Errorf("%w: format tanggal transisi harus YYYY-MM-DD.", ErrInvalid)
			}
			next.TransitionDate = *patch.TransitionDate
		}
		if patch.YearEnd != nil {
			if !validMonthDay(*patch.YearEnd) {
				return nil, false, fmt.Errorf("%w: format akhir tahun buku harus MM-DD (contoh: 12-31, 03-31, 06-30, 09-30).", ErrInvalid)
			}
			next.YearEnd = *patch.YearEnd
		}
		if patch.Preparer != nil {
			next.Preparer = trimSpace(*patch.Preparer)
		}
		if patch.Approver != nil {
			next.Approver = trimSpace(*patch.Approver)
		}
		if patch.FirstTimeAdoption != nil {
			next.FirstTimeAdoption = *patch.FirstTimeAdoption
		}
		if next.Preparer == "" || next.Approver == "" {
			return nil, false, fmt.Errorf("%w: nama penyusun dan penanggung jawab wajib diisi.", ErrInvalid)
		}
		if next == prev {
			cs.Profile = prev
			return nil, false, nil
		}
		at := a.nowISO()
		next.UpdatedAt = at
		next.UpdatedBy = "Pemilik"
		cs.Profile = next
		fwChanged := next.Framework != prev.Framework
		summary := fmt.Sprintf("Kerangka pelaporan diperbarui: %s · %s · penyusun %s",
			frameworkLabels[next.Framework], purposeLabels[next.Purpose], next.Preparer)
		if fwChanged {
			summary = fmt.Sprintf("Kerangka pelaporan menjadi %s (sebelumnya %s); tujuan %s",
				frameworkLabels[next.Framework], frameworkLabels[prev.Framework], purposeLabels[next.Purpose])
		}
		return &complianceAudit{
			Actor: "user", Action: "compliance.profile_updated", Entity: "compliance_profile", EntityID: "profile",
			Summary: summary,
			Detail: map[string]any{
				"framework": next.Framework, "prev_framework": prev.Framework, "purpose": next.Purpose,
				"transition_date": next.TransitionDate, "first_time_adoption": next.FirstTimeAdoption,
				"preparer": next.Preparer, "approver": next.Approver,
			},
		}, true, nil
	})
	if err != nil {
		return ComplianceProfile{}, err
	}
	return profileView(cs), nil
}

func (a *App) UpdateAccountingPolicy(ctx context.Context, id, value string) (AccountingPolicy, error) {
	cs, _, err := a.mutateCompliance(ctx, func(cs *complianceState, _ complianceSnapshot) (*complianceAudit, bool, error) {
		if err := ensurePeriodOpen(*cs); err != nil {
			return nil, false, err
		}
		policy := findPolicyState(cs, id)
		if policy == nil {
			return nil, false, fmt.Errorf("%w: kebijakan %s tidak ditemukan.", ErrNotFound, id)
		}
		if !policyApplicable(*policy, cs.Profile.Framework) {
			return nil, false, fmt.Errorf("%w: kebijakan ini tidak berlaku untuk kerangka yang dipilih.", ErrConflict)
		}
		option := policyOption(*policy, value)
		if option == nil {
			return nil, false, fmt.Errorf("%w: pilihan kebijakan tidak dikenal.", ErrInvalid)
		}
		if policy.Value == value {
			return nil, false, fmt.Errorf("%w: kebijakan sudah memakai pilihan tersebut.", ErrConflict)
		}
		previousLabel := policyLabel(*policy)
		policy.Value = value
		policy.UpdatedAt = a.nowISO()
		policy.UpdatedBy = "Pemilik"
		invalidated := ""
		if policy.AffectsDisclosure {
			for i := range cs.Disclosures {
				note := &cs.Disclosures[i]
				if note.ID == "kebijakan-akuntansi" && (note.Status == "confirmed" || note.Status == "ai_draft") {
					note.Status = "needs_human"
					note.Origin = "template"
					note.Draft = nil
					note.Text = nil
					note.AiMeta = nil
					note.ConfirmedAt = nil
					note.ConfirmedBy = nil
					note.Reason = nil
					invalidated = note.ID
				}
			}
		}
		summary := fmt.Sprintf("%s: %s → %s", policy.Title, previousLabel, option.Label)
		if invalidated != "" {
			summary += " · catatan C-02 perlu ditinjau ulang"
		}
		return &complianceAudit{
			Actor: "user", Action: "policy.updated", Entity: "accounting_policy", EntityID: id, Summary: summary,
			Detail: map[string]any{"policy_id": id, "from": previousLabel, "to": option.Label, "invalidated_disclosure": invalidated},
		}, true, nil
	})
	if err != nil {
		return AccountingPolicy{}, err
	}
	policy := findPolicyState(&cs, id)
	if policy == nil {
		return AccountingPolicy{}, fmt.Errorf("%w: kebijakan %s tidak ditemukan.", ErrNotFound, id)
	}
	return *policy, nil
}

func buildDraftText(cs complianceState, snap complianceSnapshot, d Disclosure) string {
	profile := profileView(cs)
	core := computeCore(snap)
	applicable := make([]AccountingPolicy, 0, len(cs.Policies))
	for _, p := range cs.Policies {
		if policyApplicable(p, cs.Profile.Framework) {
			applicable = append(applicable, p)
		}
	}
	switch d.ID {
	case "kebijakan-akuntansi":
		lines := make([]string, 0, len(applicable))
		for _, p := range applicable {
			lines = append(lines, fmt.Sprintf("• %s: %s — %s", p.Area, policyLabel(p), policySummary(p)))
		}
		return fmt.Sprintf("Kebijakan akuntansi signifikan yang diterapkan pada laporan periode %s:\n%s\n\nKebijakan dipilih manajemen dan diterapkan secara konsisten selama periode penyajian.",
			cs.Period.Label, strings.Join(lines, "\n"))
	case "pihak-berelasi":
		return fmt.Sprintf("Berdasarkan penelusuran buku besar periode %s, tidak terdapat transaksi atau saldo signifikan dengan pihak berelasi yang memerlukan pengungkapan selain hubungan kepemilikan dan kepengurusan. %s berperan sebagai penyusun laporan dan %s sebagai penanggung jawab.",
			cs.Period.Label, profile.Preparer, profile.Approver)
	case "peristiwa-setelah-periode":
		return "Tidak terdapat peristiwa setelah tanggal pelaporan yang memerlukan penyesuaian atau pengungkapan tambahan berdasarkan informasi yang tersedia hingga tanggal penyusunan laporan ini."
	}
	facts := d.Facts
	if len(facts) == 0 {
		facts = []string{"Total aset " + FormatIDR(core.totalAssets), "Laba periode " + FormatIDR(core.netProfit)}
	}
	return fmt.Sprintf("%s: %s.", d.Title, strings.Join(facts, "; "))
}

func (a *App) DraftDisclosure(ctx context.Context, id string) (Disclosure, error) {
	cs, snap, err := a.mutateCompliance(ctx, func(cs *complianceState, snap complianceSnapshot) (*complianceAudit, bool, error) {
		if err := ensurePeriodOpen(*cs); err != nil {
			return nil, false, err
		}
		view := buildDisclosuresView(*cs, snap)
		current := findDisclosureByID(view, id)
		if current == nil {
			return nil, false, fmt.Errorf("%w: catatan %s tidak ditemukan.", ErrNotFound, id)
		}
		if !disclosureApplicable(*current, cs.Profile.Framework) {
			return nil, false, fmt.Errorf("%w: catatan ini tidak berlaku untuk kerangka yang dipilih.", ErrConflict)
		}
		if current.Status == "confirmed" || current.Status == "not_applicable" {
			return nil, false, fmt.Errorf("%w: catatan ini sudah diputuskan; perubahan kebijakan akan membuka kembali catatan terkait. Catatan terkonfirmasi tidak dapat ditimpa draf AI.", ErrConflict)
		}
		stored := findDisclosureState(cs, id)
		if stored == nil {
			return nil, false, fmt.Errorf("%w: catatan %s tidak ditemukan.", ErrNotFound, id)
		}
		text := buildDraftText(*cs, snap, *current)
		facts := append([]string{}, current.Facts...)
		at := a.nowISO()
		meta := &DisclosureAiMeta{Model: "kenshi-compliance-drafter (server)", PromptVersion: "sakep-notes-v1", GeneratedAt: at, FactCount: len(facts)}
		stored.Status = "ai_draft"
		stored.Origin = "ai"
		stored.Draft = &text
		stored.Text = nil
		stored.AiMeta = meta
		stored.ConfirmedAt = nil
		stored.ConfirmedBy = nil
		stored.Reason = nil
		return &complianceAudit{
			Actor: "agent", Action: "disclosure.ai_drafted", Entity: "disclosure", EntityID: id,
			Summary: fmt.Sprintf("Draf AI untuk catatan %s %s dibuat — perlu konfirmasi Anda", stored.Ref, stored.Title),
			Detail: map[string]any{
				"disclosure_id": id, "ref": stored.Ref, "model": meta.Model,
				"prompt_version": meta.PromptVersion, "fact_count": len(facts), "facts": facts,
			},
		}, true, nil
	})
	if err != nil {
		return Disclosure{}, err
	}
	return findDisclosureView(cs, snap, id)
}

func findDisclosureView(cs complianceState, snap complianceSnapshot, id string) (Disclosure, error) {
	found := findDisclosureByID(buildDisclosuresView(cs, snap), id)
	if found == nil {
		return Disclosure{}, fmt.Errorf("%w: catatan %s tidak ditemukan.", ErrNotFound, id)
	}
	if !disclosureApplicable(*found, cs.Profile.Framework) {
		return Disclosure{}, fmt.Errorf("%w: catatan %s tidak berlaku untuk kerangka yang dipilih.", ErrNotFound, id)
	}
	return *found, nil
}

func (a *App) ConfirmDisclosure(ctx context.Context, id string, inputText *string) (Disclosure, error) {
	cs, snap, err := a.mutateCompliance(ctx, func(cs *complianceState, snap complianceSnapshot) (*complianceAudit, bool, error) {
		if err := ensurePeriodOpen(*cs); err != nil {
			return nil, false, err
		}
		view := buildDisclosuresView(*cs, snap)
		found := findDisclosureByID(view, id)
		if found == nil {
			return nil, false, fmt.Errorf("%w: catatan %s tidak ditemukan.", ErrNotFound, id)
		}
		if !disclosureApplicable(*found, cs.Profile.Framework) {
			return nil, false, fmt.Errorf("%w: catatan ini tidak berlaku untuk kerangka yang dipilih.", ErrConflict)
		}
		if found.Status == "not_applicable" {
			return nil, false, fmt.Errorf("%w: catatan ditandai tidak relevan; tandai ulang sebagai perlu konfirmasi melalui reset demo.", ErrConflict)
		}
		stored := findDisclosureState(cs, id)
		if stored == nil {
			return nil, false, fmt.Errorf("%w: catatan %s tidak ditemukan.", ErrNotFound, id)
		}
		if stored.Status == "confirmed" && inputText == nil {
			return nil, false, fmt.Errorf("%w: catatan ini sudah terkonfirmasi.", ErrConflict)
		}
		source := ""
		if inputText != nil {
			source = *inputText
		} else if stored.Draft != nil {
			source = *stored.Draft
		} else if stored.Text != nil {
			source = *stored.Text
		} else if found.Text != nil {
			source = *found.Text
		}
		text := trimSpace(source)
		if len([]rune(text)) < 20 {
			return nil, false, fmt.Errorf("%w: teks catatan terlalu pendek — minimal 20 karakter.", ErrInvalid)
		}
		usedAiDraft := stored.Draft != nil && text == trimSpace(*stored.Draft)
		wasLedger := stored.Origin == "ledger"
		stored.Text = &text
		stored.Status = "confirmed"
		switch {
		case usedAiDraft:
			stored.Origin = "ai"
		case wasLedger:
			stored.Origin = "ledger"
		default:
			stored.Origin = "human"
		}
		stored.Draft = nil
		at := a.nowISO()
		stored.ConfirmedAt = &at
		by := "Pemilik"
		stored.ConfirmedBy = &by
		stored.Reason = nil
		summary := fmt.Sprintf("Catatan %s %s dikonfirmasi", stored.Ref, stored.Title)
		if usedAiDraft {
			summary += " dari draf AI"
		}
		var model any
		if usedAiDraft && stored.AiMeta != nil {
			model = stored.AiMeta.Model
		}
		return &complianceAudit{
			Actor: "user", Action: "disclosure.confirmed", Entity: "disclosure", EntityID: id, Summary: summary,
			Detail: map[string]any{
				"disclosure_id": id, "ref": stored.Ref, "origin": stored.Origin,
				"from_ai": usedAiDraft, "model": model, "confirmed_by": by,
			},
		}, true, nil
	})
	if err != nil {
		return Disclosure{}, err
	}
	return findDisclosureView(cs, snap, id)
}

func (a *App) MarkDisclosureNotApplicable(ctx context.Context, id, reason string) (Disclosure, error) {
	cs, snap, err := a.mutateCompliance(ctx, func(cs *complianceState, snap complianceSnapshot) (*complianceAudit, bool, error) {
		if err := ensurePeriodOpen(*cs); err != nil {
			return nil, false, err
		}
		view := buildDisclosuresView(*cs, snap)
		found := findDisclosureByID(view, id)
		if found == nil {
			return nil, false, fmt.Errorf("%w: catatan %s tidak ditemukan.", ErrNotFound, id)
		}
		if !disclosureApplicable(*found, cs.Profile.Framework) {
			return nil, false, fmt.Errorf("%w: catatan ini tidak berlaku untuk kerangka yang dipilih.", ErrConflict)
		}
		trimmed := trimSpace(reason)
		if len([]rune(trimmed)) < 5 {
			return nil, false, fmt.Errorf("%w: alasan tidak relevan wajib diisi (minimal 5 karakter).", ErrInvalid)
		}
		stored := findDisclosureState(cs, id)
		if stored == nil {
			return nil, false, fmt.Errorf("%w: catatan %s tidak ditemukan.", ErrNotFound, id)
		}
		stored.Status = "not_applicable"
		stored.Origin = "human"
		stored.Reason = &trimmed
		stored.Text = nil
		stored.Draft = nil
		stored.AiMeta = nil
		at := a.nowISO()
		stored.ConfirmedAt = &at
		by := "Pemilik"
		stored.ConfirmedBy = &by
		return &complianceAudit{
			Actor: "user", Action: "disclosure.not_applicable", Entity: "disclosure", EntityID: id,
			Summary: fmt.Sprintf("Catatan %s %s ditandai tidak relevan", stored.Ref, stored.Title),
			Detail:  map[string]any{"disclosure_id": id, "ref": stored.Ref, "reason": trimmed},
		}, true, nil
	})
	if err != nil {
		return Disclosure{}, err
	}
	return findDisclosureView(cs, snap, id)
}

func (a *App) CloseCompliancePeriod(ctx context.Context) (ComplianceOverview, error) {
	cs, snap, err := a.mutateCompliance(ctx, func(cs *complianceState, snap complianceSnapshot) (*complianceAudit, bool, error) {
		if cs.Period.Status == "closed" {
			return nil, false, fmt.Errorf("%w: periode sudah ditutup.", ErrConflict)
		}
		overview := buildOverview(*cs, snap)
		if overview.Status.Blockers > 0 {
			return nil, false, fmt.Errorf("%w: periode belum dapat ditutup: %d hal perlu diselesaikan (catatan atau pemeriksaan penghambat).", ErrConflict, overview.Status.Blockers)
		}
		at := a.nowISO()
		by := "Pemilik"
		cs.Period.Status = "closed"
		cs.Period.ClosedAt = at
		cs.Period.ClosedBy = by
		return &complianceAudit{
			Actor: "user", Action: "period.closed", Entity: "compliance_period", EntityID: cs.Period.Key,
			Summary: fmt.Sprintf("Periode %s ditutup · laporan berstatus final · %s", cs.Period.Label, overview.Profile.FrameworkLabel),
			Detail: map[string]any{
				"period": cs.Period.Key, "framework": cs.Profile.Framework,
				"disclosures_confirmed": overview.Status.DisclosuresConfirmed,
				"checks_pass":           overview.Status.ChecksPass, "warnings": overview.Status.Warnings,
			},
		}, true, nil
	})
	if err != nil {
		return ComplianceOverview{}, err
	}
	return buildOverview(cs, snap), nil
}

// RolloverCompliancePeriod archives the current closed period and opens the
// next calendar month so day-to-day operations can continue.
func (a *App) RolloverCompliancePeriod(ctx context.Context) (ComplianceOverview, error) {
	cs, snap, err := a.mutateCompliance(ctx, func(cs *complianceState, snap complianceSnapshot) (*complianceAudit, bool, error) {
		if cs.Period.Status != "closed" {
			return nil, false, fmt.Errorf("%w: tutup periode %s terlebih dahulu sebelum lanjut ke periode berikutnya.", ErrConflict, cs.Period.Label)
		}
		prev := cs.Period
		endTime, err := time.Parse("2006-01-02", prev.End)
		if err != nil {
			endTime = a.now().UTC()
		}
		nextStart := time.Date(endTime.Year(), endTime.Month()+1, 1, 0, 0, 0, 0, time.UTC)
		cs.ClosedPeriods = append(cs.ClosedPeriods, prev)
		cs.Period = monthPeriod(nextStart)
		for i := range cs.Disclosures {
			d := &cs.Disclosures[i]
			d.Status = "needs_human"
			if d.ID != "kas-setara-kas" && d.ID != "pendapatan" {
				d.Origin = "template"
			}
			d.Text = nil
			d.Draft = nil
			d.AiMeta = nil
			d.ConfirmedAt = nil
			d.ConfirmedBy = nil
			d.Reason = nil
		}
		return &complianceAudit{
			Actor: "user", Action: "period.rolled_over", Entity: "compliance_period", EntityID: cs.Period.Key,
			Summary: fmt.Sprintf("Periode %s diarsipkan; periode baru %s dibuka", prev.Label, cs.Period.Label),
			Detail:  map[string]any{"closed_period": prev.Key, "new_period": cs.Period.Key},
		}, true, nil
	})
	if err != nil {
		return ComplianceOverview{}, err
	}
	return buildOverview(cs, snap), nil
}

// ReopenCompliancePeriod unlocks a closed period with a mandatory audit reason.
func (a *App) ReopenCompliancePeriod(ctx context.Context, reason string) (ComplianceOverview, error) {
	trimmed := trimSpace(reason)
	if len([]rune(trimmed)) < 5 {
		return ComplianceOverview{}, fmt.Errorf("%w: alasan membuka kembali periode wajib diisi (minimal 5 karakter).", ErrInvalid)
	}
	cs, snap, err := a.mutateCompliance(ctx, func(cs *complianceState, snap complianceSnapshot) (*complianceAudit, bool, error) {
		if cs.Period.Status != "closed" {
			return nil, false, fmt.Errorf("%w: periode %s masih terbuka.", ErrConflict, cs.Period.Label)
		}
		cs.Period.Status = "open"
		cs.Period.ClosedAt = ""
		cs.Period.ClosedBy = ""
		return &complianceAudit{
			Actor: "user", Action: "period.reopened", Entity: "compliance_period", EntityID: cs.Period.Key,
			Summary: fmt.Sprintf("Periode %s dibuka kembali: %s", cs.Period.Label, trimmed),
			Detail:  map[string]any{"period": cs.Period.Key, "reason": trimmed},
		}, true, nil
	})
	if err != nil {
		return ComplianceOverview{}, err
	}
	return buildOverview(cs, snap), nil
}

func (a *App) SetTransitionStep(ctx context.Context, stepID string, done bool) (TransitionPlan, error) {
	cs, snap, err := a.mutateCompliance(ctx, func(cs *complianceState, snap complianceSnapshot) (*complianceAudit, bool, error) {
		if err := ensurePeriodOpen(*cs); err != nil {
			return nil, false, err
		}
		idx := -1
		for i := range cs.TransitionSteps {
			if cs.TransitionSteps[i].ID == stepID {
				idx = i
				break
			}
		}
		if idx < 0 {
			return nil, false, fmt.Errorf("%w: langkah transisi %s tidak ditemukan.", ErrNotFound, stepID)
		}
		sort.SliceStable(cs.TransitionSteps, func(i, j int) bool { return cs.TransitionSteps[i].Order < cs.TransitionSteps[j].Order })
		steps := append([]TransitionStep(nil), cs.TransitionSteps...)
		// Recompute idx after sorting by order.
		idx = -1
		for i := range steps {
			if steps[i].ID == stepID {
				idx = i
				break
			}
		}
		at := a.nowISO()
		var entry *complianceAudit
		if done {
			firstNotDone := -1
			for i := range steps {
				if steps[i].Status != "done" {
					firstNotDone = i
					break
				}
			}
			if firstNotDone < 0 {
				return nil, false, fmt.Errorf("%w: semua langkah transisi sudah selesai.", ErrConflict)
			}
			if idx != firstNotDone {
				return nil, false, fmt.Errorf("%w: langkah harus diselesaikan berurutan. Langkah aktif: %s.", ErrConflict, steps[firstNotDone].Title)
			}
			for i := range steps {
				switch {
				case i <= idx:
					steps[i].Status = "done"
					if i == idx {
						steps[i].UpdatedAt = at
					}
				case i == idx+1:
					steps[i].Status = "active"
				default:
					steps[i].Status = "todo"
				}
			}
			if stepID == "kebijakan-akuntansi" {
				steps[idx].Evidence = "5 kebijakan dicatat · catatan C-02 dikonfirmasi penyusun"
			} else {
				steps[idx].Evidence = "Diselesaikan " + FormatDateID(at[:10])
			}
			cs.TransitionSteps = steps
			allDone := true
			for _, s := range steps {
				if s.Status != "done" {
					allDone = false
					break
				}
			}
			completed := 0
			for _, s := range steps {
				if s.Status == "done" {
					completed++
				}
			}
			summary := "Langkah transisi selesai: " + steps[idx].Title
			if allDone {
				summary += " — transisi lengkap"
			}
			entry = &complianceAudit{
				Actor: "user", Action: "transition.step_completed", Entity: "transition", EntityID: stepID,
				Summary: summary,
				Detail:  map[string]any{"step_id": stepID, "order": steps[idx].Order, "completed": completed},
			}
		} else {
			step := steps[idx]
			if step.Status != "done" {
				return nil, false, fmt.Errorf("%w: hanya langkah yang sudah selesai yang dapat dibuka kembali.", ErrConflict)
			}
			for i := range steps {
				switch {
				case i < idx:
					steps[i].Status = "done"
				case i == idx:
					steps[i].Status = "active"
				default:
					steps[i].Status = "todo"
				}
			}
			steps[idx].UpdatedAt = at
			cs.TransitionSteps = steps
			entry = &complianceAudit{
				Actor: "user", Action: "transition.step_reopened", Entity: "transition", EntityID: stepID,
				Summary: "Langkah transisi dibuka kembali: " + step.Title,
				Detail:  map[string]any{"step_id": stepID, "order": step.Order},
			}
		}
		return entry, true, nil
	})
	if err != nil {
		return TransitionPlan{}, err
	}
	return buildTransitionPlan(cs, snap), nil
}

func (a *App) AskComplianceReport(ctx context.Context, question string) (ReportQuestionResult, error) {
	question = trimSpace(question)
	if question == "" {
		return ReportQuestionResult{}, fmt.Errorf("%w: pertanyaan wajib diisi.", ErrInvalid)
	}
	cs, snap, err := a.readCompliance(ctx)
	if err != nil {
		return ReportQuestionResult{}, err
	}
	result, entry := askComplianceReport(cs, snap, question)
	if err := audit(ctx, a.db, a.nowISO(), entry.ActorOrDefault(), entry.Action, entry.Entity, entry.EntityID, entry.Summary, entry.Detail); err != nil {
		return ReportQuestionResult{}, err
	}
	return result, nil
}

func (e complianceAudit) ActorOrDefault() string {
	if e.Actor == "" {
		return "user"
	}
	return e.Actor
}

func validDateString(s string) bool {
	if len(s) != 10 {
		return false
	}
	_, err := time.Parse("2006-01-02", s)
	return err == nil
}
