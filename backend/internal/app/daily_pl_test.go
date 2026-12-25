package app

import (
	"context"
	"testing"

	"kenshi/internal/ledger"
)

func TestDailyPLZeroFillsAndExcludesDrafts(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)
	// Create a posted revenue journal on 2026-12-05 and a posted expense on 2026-12-12.
	if _, err := a.CreateManualJournal(ctx, ManualJournalRequest{
		Date:        "2026-12-05",
		Description: "Penjualan tunai",
		Lines: []ledger.Line{
			{AccountCode: ledger.AccountBank, Debit: 1_500_000},
			{AccountCode: ledger.AccountSales, Credit: 1_500_000},
		},
	}); err != nil {
		t.Fatalf("create rev: %v", err)
	}
	if _, err := a.CreateManualJournal(ctx, ManualJournalRequest{
		Date:        "2026-12-12",
		Description: "Beli bahan baku",
		Lines: []ledger.Line{
			{AccountCode: ledger.AccountCOGS, Debit: 400_000},
			{AccountCode: ledger.AccountBank, Credit: 400_000},
		},
	}); err != nil {
		t.Fatalf("create cogs: %v", err)
	}
	// Draft manual intent journal on 2026-12-20 must NOT affect DailyPL.
	if _, err := a.CreateManualIntentJournal(ctx, ManualIntentRequest{
		Intent:              "out",
		Date:                "2026-12-20",
		Amount:              900_000,
		FromAccountCode:     ledger.AccountBank,
		CategoryAccountCode: ledger.AccountRent,
		Description:         "Draf sewa belum diposting",
	}); err != nil {
		t.Fatalf("create draft: %v", err)
	}

	days, err := a.DailyPL(ctx, "2026-12")
	if err != nil {
		t.Fatalf("DailyPL: %v", err)
	}
	if len(days) != 31 {
		t.Fatalf("expected 31 days for 2026-12, got %d", len(days))
	}
	if days[4].Date != "2026-12-05" || days[4].Revenue != 1_500_000 || days[4].NetProfit != 1_500_000 {
		t.Fatalf("unexpected day 5: %+v", days[4])
	}
	if days[11].Date != "2026-12-12" || days[11].COGS != 400_000 || days[11].NetProfit != -400_000 {
		t.Fatalf("unexpected day 12: %+v", days[11])
	}
	if days[19].Opex != 0 || days[19].NetProfit != 0 {
		t.Fatalf("draft leaked into day 20: %+v", days[19])
	}
	// Verify Overview populates DailyMonth + DailyPL cleanly.
	ov, err := a.Overview(ctx)
	if err != nil {
		t.Fatalf("Overview: %v", err)
	}
	if ov.DailyMonth != "2026-12" || len(ov.DailyPL) != 31 {
		t.Fatalf("unexpected overview daily_month=%q len=%d", ov.DailyMonth, len(ov.DailyPL))
	}
}
