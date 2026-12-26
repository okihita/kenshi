package app

import (
	"context"
	"fmt"
	"time"

	"kenshi/internal/reportpdf"
)

func jakartaDateLabel(t time.Time) string {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	local := t.In(loc)
	monthIdx := int(local.Month()) - 1
	shortMonth := "Des"
	if monthIdx >= 0 && monthIdx < len(shortMonthsID) {
		shortMonth = shortMonthsID[monthIdx]
	}
	return fmt.Sprintf("%d %s %d", local.Day(), shortMonth, local.Year())
}

// ExportReportPayload aggregates the exact read models rendered on /laporan
// into a single JSON-serializable payload for Typst PDF compilation.
func (a *App) ExportReportPayload(ctx context.Context) (reportpdf.Payload, string, error) {
	ov, err := a.ComplianceOverview(ctx)
	if err != nil {
		return reportpdf.Payload{}, "", err
	}
	company, err := a.GetCompany(ctx)
	if err != nil {
		return reportpdf.Payload{}, "", err
	}
	stmts, err := a.ComplianceStatements(ctx)
	if err != nil {
		return reportpdf.Payload{}, "", err
	}
	tax, err := a.ComplianceTax(ctx)
	if err != nil {
		return reportpdf.Payload{}, "", err
	}
	disc, err := a.ComplianceDisclosures(ctx)
	if err != nil {
		return reportpdf.Payload{}, "", err
	}
	dash, err := a.Overview(ctx)
	if err != nil {
		return reportpdf.Payload{}, "", err
	}

	var totalRev, totalNet, totalAssets int64
	for _, m := range dash.Months {
		totalRev += m.Revenue
		totalNet += m.NetProfit
	}
	for _, st := range stmts.Statements {
		if st.ID == "financial_position" {
			for _, blk := range st.Blocks {
				for _, ln := range blk.Lines {
					if ln.Key == "total-assets" || ln.Key == "assets-total" || (ln.Emphasis == "total" && blk.Key == "assets") {
						totalAssets = ln.Amount
					}
				}
			}
		}
	}
	if totalAssets == 0 {
		totalAssets = dash.Metrics.CashBalance + dash.Metrics.BankBalance
	}

	status := "open"
	if ov.Period.Status == "closed" {
		status = "closed"
	}

	now := time.Now().UTC()
	payload := reportpdf.Payload{
		CompanyName:    company.Name,
		Framework:      ov.Framework,
		FrameworkLabel: ov.FrameworkLabel,
		Status:         status,
		GeneratedAt:    now.Format(time.RFC3339),
		GeneratedLabel: jakartaDateLabel(now),
		Profile:        ov.Profile,
		Period:         ov.Period,
		Summary: reportpdf.SummaryKPIs{
			Revenue:     totalRev,
			NetProfit:   totalNet,
			TotalAssets: totalAssets,
			CashAndBank: dash.Metrics.CashBalance + dash.Metrics.BankBalance,
		},
		Statements:  stmts.Statements,
		Validations: stmts.Validations,
		Tax:         tax,
		Disclosures: disc.Disclosures,
	}
	return payload, ov.Period.Key, nil
}
