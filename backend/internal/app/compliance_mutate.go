package app

import (
	"context"
	"fmt"
	"sort"
	"time"
)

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
