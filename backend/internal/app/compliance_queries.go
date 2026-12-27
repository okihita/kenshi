package app

import (
	"context"
	"strings"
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
