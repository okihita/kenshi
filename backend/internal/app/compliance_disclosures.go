package app

import (
	"context"
	"fmt"
	"strings"
)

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
