package app

import (
	"context"
	"errors"
	"strings"
	"testing"

	"kenshi/internal/ledger"
)

func TestManualIntentCreateEvidenceAndComplianceCheck(t *testing.T) {
	ctx := context.Background()
	a := newTestApp(t)

	pkp := true
	if _, err := a.SetupOnboarding(ctx, OnboardingSetupRequest{
		CompanyName: "PT Dua Jalur",
		Framework:   "SAK_EMKM",
		StartDate:   "2026-12-01",
		PKP:         &pkp,
		Accounts: []OnboardingAccountInput{
			{Name: "Kas Tunai", Kind: "cash", OpeningBalance: 2_000_000},
			{Name: "Bank Mandiri", Kind: "bank", Last4: "1122", OpeningBalance: 20_000_000},
			{Name: "Bank BRI", Kind: "bank", Last4: "3344", OpeningBalance: 5_000_000},
		},
	}); err != nil {
		t.Fatalf("onboarding: %v", err)
	}

	// Requirements reflect PKP status from DB.
	reqCOGS, err := a.ManualRequirements(ctx, "out", ledger.AccountCOGS, 6_000_000)
	if err != nil {
		t.Fatalf("ManualRequirements: %v", err)
	}
	if !reqCOGS.PKP || len(reqCOGS.RequiredDocs) != 3 {
		t.Fatalf("expected PKP 3 required docs for COGS, got %+v", reqCOGS)
	}

	// Validation guards.
	bad := []ManualIntentRequest{
		{Intent: "bad", Date: "2026-12-02", Amount: 100_000, FromAccountCode: "1-1100", CategoryAccountCode: "6-1000", Description: "x"},
		{Intent: "transfer", Date: "2026-12-02", Amount: 100_000, FromAccountCode: "1-1100", ToAccountCode: "1-1100", Description: "same"},
		{Intent: "transfer", Date: "2026-12-02", Amount: 100_000, FromAccountCode: "1-1100", ToAccountCode: "6-1000", Description: "non-cash"},
		{Intent: "out", Date: "2026-12-02", Amount: 0, FromAccountCode: "1-1100", CategoryAccountCode: "6-1000", Description: "zero"},
		{Intent: "out", Date: "2026-12-02", Amount: -10, FromAccountCode: "1-1100", CategoryAccountCode: "6-1000", Description: "neg"},
		{Intent: "out", Date: "2026-13-02", Amount: 1000, FromAccountCode: "1-1100", CategoryAccountCode: "6-1000", Description: "bad date"},
		{Intent: "out", Date: "2026-12-02", Amount: 1000, FromAccountCode: "1-1100", CategoryAccountCode: "1-1000", Description: "cash cat"},
		{Intent: "out", Date: "2026-12-02", Amount: 1000, FromAccountCode: "1-1100", CategoryAccountCode: "1-1400", Description: "vat cat"},
		{Intent: "out", Date: "2026-12-02", Amount: 1000, FromAccountCode: "1-1100", CategoryAccountCode: "6-1000", Description: strings.Repeat("a", 180), Counterparty: strings.Repeat("b", 40)},
	}
	for _, tc := range bad {
		if _, err := a.CreateManualIntentJournal(ctx, tc); !errors.Is(err, ErrInvalid) {
			t.Errorf("%+v expected ErrInvalid, got %v", tc, err)
		}
	}

	// Outflow on sub-account 1-1101 (Bank BRI) must validate via DB and stay draft-only.
	jOut, err := a.CreateManualIntentJournal(ctx, ManualIntentRequest{
		Intent:              "out",
		Date:                "2026-12-05",
		Amount:              7_500_000,
		FromAccountCode:     "1-1101",
		CategoryAccountCode: ledger.AccountRent,
		Description:         "Sewa ruko Desember",
		Counterparty:        "Pak Hendra",
	})
	if err != nil {
		t.Fatalf("create out draft: %v", err)
	}
	if jOut.Status != "draft" || jOut.AutoPosted || jOut.EntryMode != "manual" || jOut.Intent != "out" {
		t.Fatalf("unexpected draft metadata: %+v", jOut)
	}
	if len(jOut.RequiredDocs) != 3 || len(jOut.MissingDocs) != 3 || jOut.HasEvidence || jOut.Sources == nil {
		t.Fatalf("expected 3 missing docs and non-nil empty sources before attach (PKP rent), got req=%d miss=%d has=%t sourcesNil=%t", len(jOut.RequiredDocs), len(jOut.MissingDocs), jOut.HasEvidence, jOut.Sources == nil)
	}
	if err := validateLinesDB(ctx, a.db, jOut.Lines); err != nil {
		t.Fatalf("draft unbalanced: %v", err)
	}

	// Compliance overview emits conditional warning while manual evidence is missing.
	cov, err := a.ComplianceOverview(ctx)
	if err != nil {
		t.Fatalf("compliance overview: %v", err)
	}
	foundWarn := false
	for _, c := range cov.Checks {
		if c.ID == "manual-evidence" && c.Status == "warn" && !c.Blocking {
			foundWarn = true
		}
	}
	if !foundWarn {
		t.Fatalf("expected non-blocking manual-evidence warning, checks=%+v", cov.Checks)
	}

	// Spoofed PDF bytes and invalid doc_type rejected before creating document row.
	if _, err := a.AttachJournalEvidence(ctx, jOut.ID, "rent_agreement", "fake.pdf", "application/pdf", []byte("<html>no</html>")); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid on spoofed pdf, got %v", err)
	}
	if _, err := a.AttachJournalEvidence(ctx, jOut.ID, "bad/type!", "ok.pdf", "application/pdf", []byte("%PDF-1.4\n%%EOF\n")); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid on bad doc_type, got %v", err)
	}

	// Attach valid PDF for both required doc keys; zero source_items created.
	pdfBytes := []byte("%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n")
	j1, err := a.AttachJournalEvidence(ctx, jOut.ID, "rent_agreement", "kontrak-sewa.pdf", "application/pdf", pdfBytes)
	if err != nil {
		t.Fatalf("attach rent_agreement: %v", err)
	}
	if !j1.HasEvidence || len(j1.MissingDocs) != 2 || j1.MissingDocs[0].Key != "payment_proof" {
		t.Fatalf("expected 2 missing docs remaining, got %+v", j1.MissingDocs)
	}
	if _, err := a.AttachJournalEvidence(ctx, jOut.ID, "payment_proof", "bukti-transfer.pdf", "application/pdf", pdfBytes); err != nil {
		t.Fatalf("attach payment_proof: %v", err)
	}
	j3, err := a.AttachJournalEvidence(ctx, jOut.ID, "efaktur_in", "efaktur-sewa.pdf", "application/pdf", pdfBytes)
	if err != nil {
		t.Fatalf("attach efaktur_in: %v", err)
	}
	if len(j3.MissingDocs) != 0 || len(j3.Sources) != 3 || !strings.HasPrefix(j3.Sources[0].ArtifactURL, "/api/documents/") {
		t.Fatalf("expected 0 missing docs and 3 artifact sources, got miss=%d srcs=%+v", len(j3.MissingDocs), j3.Sources)
	}

	// Evidence rows must not appear in AI Box document list or count.
	docsList, err := a.ListDocuments(ctx)
	if err != nil || len(docsList) != 0 {
		t.Fatalf("expected 0 AI Box documents after evidence attach, got %+v err=%v", docsList, err)
	}
	ovDocs, _ := a.Overview(ctx)
	if ovDocs.Documents != 0 {
		t.Fatalf("expected Overview.Documents=0, got %d", ovDocs.Documents)
	}

	// Verify RunAgent never treats attached evidence as unprocessed source items.
	if runRes, err := a.RunAgent(ctx); err != nil || runRes.Processed != 0 {
		t.Fatalf("expected 0 unprocessed items from evidence attachment, got %+v err=%v", runRes, err)
	}

	// Compliance warning disappears once all required docs are attached.
	cov2, _ := a.ComplianceOverview(ctx)
	for _, c := range cov2.Checks {
		if c.ID == "manual-evidence" {
			t.Fatalf("manual-evidence warning should clear when complete: %+v", c)
		}
	}

	// Inflow and transfer intents also create balanced drafts.
	if jIn, err := a.CreateManualIntentJournal(ctx, ManualIntentRequest{
		Intent: "in", Date: "2026-12-06", Amount: 3_000_000, ToAccountCode: "1-1100",
		CategoryAccountCode: ledger.AccountSales, Description: "Penjualan langsung",
	}); err != nil || jIn.Status != "draft" {
		t.Fatalf("inflow draft failed: %+v err=%v", jIn, err)
	}
	jTr, err := a.CreateManualIntentJournal(ctx, ManualIntentRequest{
		Intent: "transfer", Date: "2026-12-07", Amount: 500_000, FromAccountCode: "1-1100", ToAccountCode: "1-1000",
		Description: "Isi ulang kas kecil",
	})
	if err != nil || jTr.Status != "draft" {
		t.Fatalf("transfer draft failed: %+v err=%v", jTr, err)
	}
	if _, err := a.RejectJournal(ctx, jTr.ID, "Salah input"); err != nil {
		t.Fatalf("reject transfer: %v", err)
	}
	if _, err := a.AttachJournalEvidence(ctx, jTr.ID, "transfer_proof", "ok.pdf", "application/pdf", pdfBytes); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected ErrConflict attaching evidence to rejected journal, got %v", err)
	}
}
