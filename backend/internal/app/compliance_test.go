package app

import (
	"context"
	"errors"
	"strings"
	"testing"
)

func seededApp(t *testing.T) (*App, context.Context) {
	t.Helper()
	a := newTestApp(t)
	ctx := context.Background()
	if _, err := a.SeedDemo(ctx); err != nil {
		t.Fatalf("seed: %v", err)
	}
	return a, ctx
}

func TestSeedDemoResetsComplianceDecisions(t *testing.T) {
	a := newTestApp(t)
	ctx := context.Background()
	if _, err := a.UpdateAccountingPolicy(ctx, "inventory", "fifo"); err != nil {
		t.Fatalf("mutate policy before seed: %v", err)
	}
	if _, err := a.UpdateComplianceProfile(ctx, ComplianceProfilePatch{Framework: strPtr("SAK_EMKM")}); err != nil {
		t.Fatalf("mutate profile before seed: %v", err)
	}
	if _, err := a.SeedDemo(ctx); err != nil {
		t.Fatalf("seed: %v", err)
	}
	policies, err := a.CompliancePolicies(ctx)
	if err != nil {
		t.Fatalf("policies: %v", err)
	}
	if policies.Framework != "SAK_EP" || policies.Policies[0].Value != "weighted_average" {
		t.Fatalf("seed did not reset compliance decisions: %+v", policies)
	}
	overview, err := a.ComplianceOverview(ctx)
	if err != nil {
		t.Fatalf("overview: %v", err)
	}
	if overview.Status.Blockers != 2 || overview.Status.Closed || overview.Profile.Framework != "SAK_EP" {
		t.Fatalf("seed compliance overview = %+v", overview.Status)
	}
}

func TestComplianceReadModelsOnSeededBooks(t *testing.T) {
	a, ctx := seededApp(t)

	ov, err := a.ComplianceOverview(ctx)
	if err != nil {
		t.Fatalf("overview: %v", err)
	}
	if ov.Framework != "SAK_EP" || ov.Profile.TransitionDate != ComplianceTransition || ov.Period.Label != CompliancePeriodLabel {
		t.Fatalf("unexpected profile/period: %+v %+v", ov.Profile, ov.Period)
	}
	if len(ov.Checks) != 9 {
		t.Fatalf("checks = %d, want 9", len(ov.Checks))
	}
	if ov.Status.Blockers != 2 || ov.Status.DisclosuresPending != 2 || ov.Status.ChecksPass != 5 || ov.Status.ChecksWarn != 4 || ov.Status.ReadyToClose {
		t.Fatalf("unexpected status: %+v", ov.Status)
	}
	if len(ov.PendingDisclosureTitles) != 2 || len(ov.Attention) != 5 {
		t.Fatalf("pending=%d attention=%d", len(ov.PendingDisclosureTitles), len(ov.Attention))
	}
	if ov.Attention[0].Href != "/kepatuhan?tab=catatan&item=kebijakan-akuntansi" || ov.Attention[0].Severity != "blocking" {
		t.Fatalf("first attention = %+v", ov.Attention[0])
	}

	statements, err := a.ComplianceStatements(ctx)
	if err != nil {
		t.Fatalf("statements: %v", err)
	}
	if len(statements.Statements) != 4 || statements.Status != "draft" || statements.FrameworkLabel != "SAK EP" {
		t.Fatalf("unexpected statements: %+v", statements)
	}
	for _, s := range statements.Statements {
		if s.TieOut.Status != "pass" {
			t.Errorf("%s tie-out = %+v", s.ID, s.TieOut)
		}
	}
	if len(statements.Validations) != 4 {
		t.Fatalf("validations = %d", len(statements.Validations))
	}
	for _, v := range statements.Validations {
		if v.Status != "pass" {
			t.Errorf("validation %s = %+v", v.ID, v)
		}
	}
	pl := statements.Statements[0]
	if !strings.Contains(pl.Basis, "laba November Rp46.555.000") {
		t.Fatalf("PL basis = %q", pl.Basis)
	}
	fp := statements.Statements[1]
	if fp.TieOut.Detail != "Rp136.480.000 = Rp0 + Rp136.480.000" {
		t.Fatalf("position tie-out = %q", fp.TieOut.Detail)
	}

	tax, err := a.ComplianceTax(ctx)
	if err != nil {
		t.Fatalf("tax: %v", err)
	}
	if tax.Regime != "pp23_final" || tax.Base != 178_000_000 || tax.TaxDue != 890_000 || len(tax.Corrections) != 1 || len(tax.JournalSources) == 0 {
		t.Fatalf("unexpected tax: %+v", tax)
	}
	// Switching the tax policy to PPh Badan Pasal 31E recomputes the reconciliation
	// without changing the commercial profit or invalidating C-02.
	if _, err := a.UpdateAccountingPolicy(ctx, "tax_regime", "badan_31e"); err != nil {
		t.Fatalf("switch tax regime: %v", err)
	}
	badan, err := a.ComplianceTax(ctx)
	if err != nil {
		t.Fatalf("tax badan: %v", err)
	}
	if badan.Regime != "badan_31e" || badan.PKP != 91_480_000 || badan.TaxDue != 10_062_800 || badan.Rate != 0.11 || len(badan.Corrections) != 0 {
		t.Fatalf("unexpected PPh Badan tax: %+v", badan)
	}

	disc, err := a.ComplianceDisclosures(ctx)
	if err != nil {
		t.Fatalf("disclosures: %v", err)
	}
	if len(disc.Disclosures) != 6 {
		t.Fatalf("disclosures = %d", len(disc.Disclosures))
	}
	byID := map[string]Disclosure{}
	for _, d := range disc.Disclosures {
		byID[d.ID] = d
	}
	if byID["kebijakan-akuntansi"].Status != "needs_human" || len(byID["kebijakan-akuntansi"].Facts) != 5 {
		t.Fatalf("C-02 = %+v", byID["kebijakan-akuntansi"])
	}
	if byID["kas-setara-kas"].Text == nil || !strings.Contains(*byID["kas-setara-kas"].Text, "Kas dan setara kas per 30 November 2026 sebesar Rp136.480.000") {
		t.Fatalf("C-03 text = %+v", byID["kas-setara-kas"])
	}

	policies, err := a.CompliancePolicies(ctx)
	if err != nil {
		t.Fatalf("policies: %v", err)
	}
	if len(policies.Policies) != 5 || policies.Policies[0].Value != "weighted_average" || policies.Policies[4].AffectsDisclosure {
		t.Fatalf("unexpected policies: %+v", policies.Policies)
	}

	mapping, err := a.ComplianceMapping(ctx)
	if err != nil {
		t.Fatalf("mapping: %v", err)
	}
	if len(mapping.Rows) != 28 || mapping.Rows[0].NoteRef != "C-03" {
		t.Fatalf("mapping = len=%d first=%+v", len(mapping.Rows), mapping.Rows[0])
	}
	foundTaxTag := false
	for _, r := range mapping.Rows {
		if r.AccountCode == "1-1400" && r.TaxTag == "PPN Masukan" {
			foundTaxTag = true
		}
	}
	if !foundTaxTag {
		t.Fatal("mapping missing PPN Masukan tag")
	}

	plan, err := a.ComplianceTransition(ctx)
	if err != nil {
		t.Fatalf("transition: %v", err)
	}
	if plan.Mode != "first_time" || plan.Status != "in_progress" || len(plan.Steps) != 6 {
		t.Fatalf("plan = %+v", plan)
	}
	if plan.Reconciliation[0].Amount != 45_000_000 || plan.Reconciliation[5].Amount != 45_000_000 {
		t.Fatalf("reconciliation = %+v", plan.Reconciliation)
	}
	if plan.Steps[3].ID != "kebijakan-akuntansi" || plan.Steps[3].Status != "active" {
		t.Fatalf("active step = %+v", plan.Steps[3])
	}
}

func TestComplianceDisclosureLifecycleAndClose(t *testing.T) {
	a, ctx := seededApp(t)

	if _, err := a.CloseCompliancePeriod(ctx); !errors.Is(err, ErrConflict) {
		t.Fatalf("close with blockers should be ErrConflict, got %v", err)
	}

	drafted, err := a.DraftDisclosure(ctx, "kebijakan-akuntansi")
	if err != nil {
		t.Fatalf("draft: %v", err)
	}
	if drafted.Status != "ai_draft" || drafted.Origin != "ai" || drafted.Draft == nil || drafted.AiMeta == nil {
		t.Fatalf("drafted = %+v", drafted)
	}
	if drafted.AiMeta.Model != "kenshi-compliance-drafter (server)" || drafted.AiMeta.FactCount != 5 {
		t.Fatalf("ai_meta = %+v", drafted.AiMeta)
	}
	if _, err := a.DraftDisclosure(ctx, "dasar-penyusunan"); !errors.Is(err, ErrConflict) {
		t.Fatalf("drafting confirmed note should be ErrConflict, got %v", err)
	}
	confirmedAI, err := a.ConfirmDisclosure(ctx, "kebijakan-akuntansi", drafted.Draft)
	if err != nil {
		t.Fatalf("confirm AI draft: %v", err)
	}
	if confirmedAI.Status != "confirmed" || confirmedAI.Origin != "ai" || confirmedAI.Text == nil {
		t.Fatalf("confirmed AI = %+v", confirmedAI)
	}
	if _, err := a.ConfirmDisclosure(ctx, "kebijakan-akuntansi", nil); !errors.Is(err, ErrConflict) {
		t.Fatalf("reconfirm without text should be ErrConflict, got %v", err)
	}

	// A policy change invalidates the confirmed accounting policy note.
	updated, err := a.UpdateAccountingPolicy(ctx, "inventory", "fifo")
	if err != nil {
		t.Fatalf("update policy: %v", err)
	}
	if updated.Value != "fifo" || updated.UpdatedBy != "Pemilik" {
		t.Fatalf("updated policy = %+v", updated)
	}
	if _, err := a.UpdateAccountingPolicy(ctx, "inventory", "fifo"); !errors.Is(err, ErrConflict) {
		t.Fatalf("same value should be ErrConflict, got %v", err)
	}
	if _, err := a.UpdateAccountingPolicy(ctx, "inventory", "nope"); !errors.Is(err, ErrInvalid) {
		t.Fatalf("unknown option should be ErrInvalid, got %v", err)
	}
	if _, err := a.UpdateAccountingPolicy(ctx, "missing", "x"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing policy should be ErrNotFound, got %v", err)
	}
	disc, err := a.ComplianceDisclosures(ctx)
	if err != nil {
		t.Fatalf("disclosures after policy: %v", err)
	}
	for _, d := range disc.Disclosures {
		if d.ID == "kebijakan-akuntansi" && (d.Status != "needs_human" || d.Origin != "template" || d.AiMeta != nil) {
			t.Fatalf("C-02 was not invalidated: %+v", d)
		}
	}
	if _, err := a.MarkDisclosureNotApplicable(ctx, "pihak-berelasi", "x"); !errors.Is(err, ErrInvalid) {
		t.Fatalf("short reason should be ErrInvalid, got %v", err)
	}
	na, err := a.MarkDisclosureNotApplicable(ctx, "pihak-berelasi", "Tidak ada transaksi pihak berelasi.")
	if err != nil {
		t.Fatalf("mark NA: %v", err)
	}
	if na.Status != "not_applicable" || na.Origin != "human" || na.Reason == nil {
		t.Fatalf("NA = %+v", na)
	}
	if _, err := a.ConfirmDisclosure(ctx, "pihak-berelasi", strPtr("Teks cukup panjang untuk dikonfirmasi.")); !errors.Is(err, ErrConflict) {
		t.Fatalf("confirm NA note should be ErrConflict, got %v", err)
	}
	if _, err := a.CloseCompliancePeriod(ctx); !errors.Is(err, ErrConflict) {
		t.Fatalf("close with remaining blocker should be ErrConflict, got %v", err)
	}
	text := "Kebijakan akuntansi signifikan yang dipilih manajemen: persediaan FIFO; diterapkan konsisten."
	human, err := a.ConfirmDisclosure(ctx, "kebijakan-akuntansi", &text)
	if err != nil {
		t.Fatalf("confirm human text: %v", err)
	}
	if human.Origin != "human" || human.Text == nil || *human.Text != text {
		t.Fatalf("human confirm = %+v", human)
	}
	if _, err := a.ConfirmDisclosure(ctx, "kebijakan-akuntansi", strPtr("terlalu")); !errors.Is(err, ErrInvalid) {
		t.Fatalf("short text should be ErrInvalid, got %v", err)
	}

	closed, err := a.CloseCompliancePeriod(ctx)
	if err != nil {
		t.Fatalf("close: %v", err)
	}
	if closed.Period.Status != "closed" || closed.Period.ClosedBy != "Pemilik" || !closed.Status.Closed || closed.Status.ReadyToClose {
		t.Fatalf("closed overview = %+v %+v", closed.Period, closed.Status)
	}
	if _, err := a.CloseCompliancePeriod(ctx); !errors.Is(err, ErrConflict) {
		t.Fatalf("double close should be ErrConflict, got %v", err)
	}
	if _, err := a.UpdateAccountingPolicy(ctx, "inventory", "weighted_average"); !errors.Is(err, ErrConflict) {
		t.Fatalf("policy after close should be ErrConflict, got %v", err)
	}
	statements, err := a.ComplianceStatements(ctx)
	if err != nil {
		t.Fatalf("statements: %v", err)
	}
	if statements.Status != "final" {
		t.Fatalf("statements status = %s, want final", statements.Status)
	}

	events, err := a.AuditEvents(ctx, 500)
	if err != nil {
		t.Fatalf("audit: %v", err)
	}
	actions := map[string]bool{}
	for _, e := range events {
		actions[e.Action] = true
	}
	for _, want := range []string{
		"disclosure.ai_drafted", "disclosure.confirmed", "policy.updated",
		"disclosure.not_applicable", "period.closed",
	} {
		if !actions[want] {
			t.Errorf("audit missing action %s", want)
		}
	}
}

func TestComplianceProfileFrameworkSwitch(t *testing.T) {
	a, ctx := seededApp(t)

	profile, err := a.UpdateComplianceProfile(ctx, ComplianceProfilePatch{
		Framework: strPtr("SAK_EMKM"), Purpose: strPtr("internal"),
		Preparer: strPtr("Rina"), Approver: strPtr("Budi"),
	})
	if err != nil {
		t.Fatalf("switch EMKM: %v", err)
	}
	if profile.Framework != "SAK_EMKM" || profile.FrameworkLabel != "SAK EMKM" || profile.PurposeLabel != "Internal / manajemen" {
		t.Fatalf("profile = %+v", profile)
	}
	if profile.UpdatedBy != "Pemilik" || profile.UpdatedAt == "" {
		t.Fatalf("profile metadata = %+v", profile)
	}
	statements, err := a.ComplianceStatements(ctx)
	if err != nil {
		t.Fatalf("statements: %v", err)
	}
	if statements.Framework != "SAK_EMKM" || len(statements.Statements) != 2 || len(statements.Validations) != 2 {
		t.Fatalf("EMKM statements = %+v", statements)
	}
	if !strings.Contains(statements.OmittedNote, "tidak mewajibkan") {
		t.Fatalf("omitted note = %q", statements.OmittedNote)
	}
	if statements.Statements[0].ID != "profit_loss" || statements.Statements[1].ID != "financial_position" {
		t.Fatalf("wrong EMKM statements: %+v", statements.Statements)
	}
	plan, err := a.ComplianceTransition(ctx)
	if err != nil {
		t.Fatalf("transition: %v", err)
	}
	if plan.Mode != "upgrade" || plan.ModeLabel != "Peningkatan dari SAK EMKM ke SAK EP" {
		t.Fatalf("plan = %+v", plan)
	}
	disc, err := a.ComplianceDisclosures(ctx)
	if err != nil {
		t.Fatalf("disclosures: %v", err)
	}
	if len(disc.Disclosures) != 5 {
		t.Fatalf("EMKM disclosures = %d, want 5 (C-06 only applies SAK EP)", len(disc.Disclosures))
	}

	if _, err := a.UpdateComplianceProfile(ctx, ComplianceProfilePatch{Framework: strPtr("SAK_LAMA")}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("unknown framework should be ErrInvalid, got %v", err)
	}
	if _, err := a.UpdateComplianceProfile(ctx, ComplianceProfilePatch{Purpose: strPtr("nope")}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("unknown purpose should be ErrInvalid, got %v", err)
	}
	if _, err := a.UpdateComplianceProfile(ctx, ComplianceProfilePatch{TransitionDate: strPtr("2026-13-01")}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("invalid date should be ErrInvalid, got %v", err)
	}
	if _, err := a.UpdateComplianceProfile(ctx, ComplianceProfilePatch{Preparer: strPtr("  ")}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("blank preparer should be ErrInvalid, got %v", err)
	}
	eventsBefore, _ := a.AuditEvents(ctx, 500)
	unchanged, err := a.UpdateComplianceProfile(ctx, ComplianceProfilePatch{
		Framework: strPtr("SAK_EMKM"), Purpose: strPtr("internal"), Preparer: strPtr("Rina"), Approver: strPtr("Budi"),
	})
	if err != nil {
		t.Fatalf("unchanged patch: %v", err)
	}
	if unchanged.UpdatedAt != profile.UpdatedAt {
		t.Fatalf("unchanged patch should keep updated_at: %s vs %s", unchanged.UpdatedAt, profile.UpdatedAt)
	}
	eventsAfter, _ := a.AuditEvents(ctx, 500)
	if len(eventsAfter) != len(eventsBefore) {
		t.Fatalf("unchanged patch wrote an audit event: %d -> %d", len(eventsBefore), len(eventsAfter))
	}
}

func TestComplianceTransitionSequence(t *testing.T) {
	a, ctx := seededApp(t)

	if _, err := a.SetTransitionStep(ctx, "kebijakan-akuntansi", true); err != nil {
		t.Fatalf("complete step 4: %v", err)
	}
	plan, err := a.SetTransitionStep(ctx, "profil-standar", true)
	if err == nil || !errors.Is(err, ErrConflict) {
		t.Fatalf("out-of-order step should be ErrConflict, got %v %+v", err, plan)
	}
	plan, err = a.ComplianceTransition(ctx)
	if err != nil {
		t.Fatalf("transition: %v", err)
	}
	if plan.Steps[3].Status != "done" || plan.Steps[4].Status != "active" {
		t.Fatalf("after step 4 = %+v", plan.Steps[3:5])
	}
	if plan.Steps[3].Evidence != "5 kebijakan dicatat · catatan C-02 dikonfirmasi penyusun" {
		t.Fatalf("step 4 evidence = %q", plan.Steps[3].Evidence)
	}
	if _, err := a.SetTransitionStep(ctx, "kebijakan-akuntansi", false); err != nil {
		t.Fatalf("reopen step 4: %v", err)
	}
	plan, _ = a.ComplianceTransition(ctx)
	if plan.Steps[3].Status != "active" || plan.Steps[4].Status != "todo" || plan.Status != "in_progress" {
		t.Fatalf("after reopen = %+v", plan.Steps[3:5])
	}
	if _, err := a.SetTransitionStep(ctx, "rekonsiliasi-ekuitas", true); !errors.Is(err, ErrConflict) {
		t.Fatalf("completing non-active should be ErrConflict, got %v", err)
	}
	if _, err := a.SetTransitionStep(ctx, "missing", true); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing step should be ErrNotFound, got %v", err)
	}
	for _, id := range []string{"kebijakan-akuntansi", "rekonsiliasi-ekuitas", "persetujuan-penyusun"} {
		plan, err = a.SetTransitionStep(ctx, id, true)
		if err != nil {
			t.Fatalf("complete %s: %v", id, err)
		}
	}
	if plan.Status != "completed" {
		t.Fatalf("plan should be completed: %+v", plan)
	}
	if _, err := a.SetTransitionStep(ctx, "persetujuan-penyusun", true); !errors.Is(err, ErrConflict) {
		t.Fatalf("completing after all done should be ErrConflict, got %v", err)
	}
}

func TestComplianceReportAsk(t *testing.T) {
	a, ctx := seededApp(t)

	cash, err := a.AskComplianceReport(ctx, "Berapa saldo kas dan bank?")
	if err != nil {
		t.Fatalf("ask cash: %v", err)
	}
	if cash.Intent != "cash" || len(cash.Citations) != 2 || !strings.Contains(cash.Answer, "Rp136.480.000") || !strings.Contains(cash.Disclaimer, "Bukan nasihat pajak") {
		t.Fatalf("cash report answer = %+v", cash)
	}
	tax, err := a.AskComplianceReport(ctx, "Bagaimana pajak periode ini?")
	if err != nil {
		t.Fatalf("ask tax: %v", err)
	}
	if tax.Intent != "tax" || !strings.Contains(tax.Answer, "PP 23/2018") || len(tax.Citations) != 2 {
		t.Fatalf("tax report answer = %+v", tax)
	}
	disc, err := a.AskComplianceReport(ctx, "Catatan apa yang perlu dikonfirmasi?")
	if err != nil {
		t.Fatalf("ask disclosures: %v", err)
	}
	if disc.Intent != "disclosures" || len(disc.Citations) != 2 {
		t.Fatalf("disclosure report answer = %+v", disc)
	}
	unknown, err := a.AskComplianceReport(ctx, "Siapa presiden?")
	if err != nil {
		t.Fatalf("ask unknown: %v", err)
	}
	if unknown.Intent != "unknown" || len(unknown.Citations) != 0 {
		t.Fatalf("unknown report answer = %+v", unknown)
	}
	if _, err := a.AskComplianceReport(ctx, "   "); !errors.Is(err, ErrInvalid) {
		t.Fatalf("empty report question should be ErrInvalid, got %v", err)
	}
	events, _ := a.AuditEvents(ctx, 10)
	if len(events) == 0 || events[0].Action != "report.question_asked" {
		t.Fatalf("report ask did not audit: %+v", events)
	}
}

func TestAskWithContextGuardActionsAndScope(t *testing.T) {
	a, ctx := seededApp(t)

	guard, err := a.AskWithContext(ctx, "Tolong batalkan jurnal terakhir", AskContext{Route: "/review", Tab: "posted"})
	if err != nil {
		t.Fatalf("guard: %v", err)
	}
	if guard.Intent != "guard_action" || len(guard.Actions) == 0 || guard.Actions[0].Href != "/review" {
		t.Fatalf("guard result = %+v", guard)
	}
	scope, err := a.AskWithContext(ctx, "Buatkan caption instagram", AskContext{})
	if err != nil {
		t.Fatalf("scope guard: %v", err)
	}
	if scope.Intent != "guard_scope" || len(scope.Actions) != 1 || scope.Actions[0].Href != "/" {
		t.Fatalf("scope guard = %+v", scope)
	}
	pending, err := a.AskWithContext(ctx, "Berapa draf yang menunggu persetujuan?", AskContext{Route: "/review"})
	if err != nil {
		t.Fatalf("pending: %v", err)
	}
	if pending.Intent != "pending" || !strings.Contains(pending.Answer, "3 draf") || pending.Actions[0].Label != "Tinjau 3 draf" {
		t.Fatalf("pending result = %+v", pending)
	}
	if !strings.Contains(pending.ScopeLabel, "jurnal posted") || !strings.Contains(pending.ScopeLabel, "Okt 2026–Nov 2026") {
		t.Fatalf("scope label = %q", pending.ScopeLabel)
	}
	margin, err := a.AskWithContext(ctx, "Kenapa margin turun?", AskContext{Route: "/ledger", Tab: "pl", Month: "2026-11"})
	if err != nil {
		t.Fatalf("margin: %v", err)
	}
	if margin.Intent != "margin" || len(margin.Actions) != 1 || margin.Actions[0].Href != "/ledger?tab=pl" {
		t.Fatalf("margin result = %+v", margin)
	}
	events, err := a.AuditEvents(ctx, 5)
	if err != nil {
		t.Fatalf("audit: %v", err)
	}
	detail, _ := events[0].Detail.(map[string]any)
	if events[0].Action != "question.asked" || detail["route"] != "/ledger" || detail["tab"] != "pl" || detail["month"] != "2026-11" {
		t.Fatalf("ask audit detail = %+v", events[0])
	}
}
