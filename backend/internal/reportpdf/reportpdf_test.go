package reportpdf

import (
	"bytes"
	"context"
	"strings"
	"testing"
)

func samplePayload(companyName, status string) Payload {
	return Payload{
		CompanyName:    companyName,
		Framework:      "SAK_EMKM",
		FrameworkLabel: "SAK EMKM",
		Status:         status,
		GeneratedAt:    "2026-12-26T00:00:00Z",
		GeneratedLabel: "26 Des 2026",
		Profile: map[string]any{
			"purpose_label": "Internal / manajemen",
			"preparer":      "Budi Santoso",
			"approver":      "Sari Dewi",
		},
		Period: map[string]any{
			"key":   "2026-11",
			"label": "Okt–Nov 2026",
			"start": "2026-10-01",
			"end":   "2026-11-30",
		},
		Summary: SummaryKPIs{
			Revenue:     178_000_000,
			NetProfit:   91_480_000,
			TotalAssets: 136_480_000,
			CashAndBank: 136_480_000,
		},
		Statements: []map[string]any{
			{
				"id":           "profit_loss",
				"title":        "Laporan Laba Rugi",
				"standard_ref": "SAK EMKM Bab 5",
				"basis":        "Akrual",
				"blocks": []map[string]any{
					{
						"key":   "rev",
						"label": "Pendapatan",
						"lines": []map[string]any{
							{"key": "sales", "label": "Pendapatan usaha", "amount": 178_000_000, "level": 0, "note_ref": "3"},
						},
					},
					{
						"key":   "net",
						"label": "Ringkasan",
						"lines": []map[string]any{
							{"key": "np", "label": "Laba bersih", "amount": 91_480_000, "level": 0, "emphasis": "total"},
						},
					},
				},
				"tie_out": map[string]any{
					"status": "pass",
					"label":  "Seimbang",
					"detail": "Sesuai buku besar.",
				},
			},
		},
		Validations: []map[string]any{
			{"id": "tb", "label": "Neraca saldo seimbang", "status": "pass", "detail": "Debit = Kredit"},
		},
		Tax: map[string]any{
			"regime_label":   "PP 23/2018 (0,5%)",
			"laba_komersial": 91_480_000,
			"corrections":    []map[string]any{},
			"base_label":     "Peredaran bruto",
			"base":           178_000_000,
			"rate_label":     "0,5%",
			"rate":           0.005,
			"tax_label":      "PPh final UMKM",
			"tax_due":        890_000,
			"notes":          []string{"Disetor paling lambat tanggal 15 bulan berikutnya."},
		},
		Disclosures: []map[string]any{
			{
				"ref":         "Catatan 1",
				"title":       "Umum & Dasar Penyusunan",
				"status":      "confirmed",
				"requirement": "Wajib",
				"text":        "Laporan disusun berdasarkan SAK EMKM.",
				"facts":       []string{},
			},
		},
	}
}

func TestRenderPDFDraftClosedAndInjectionSafe(t *testing.T) {
	if typstBin() == "" {
		t.Skip("typst not installed")
	}

	pdf, err := RenderPDF(context.Background(), samplePayload("CV Kopi Nusantara", "open"))
	if err != nil {
		t.Fatalf("RenderPDF open: %v", err)
	}
	if !bytes.HasPrefix(pdf, []byte("%PDF-")) || len(pdf) < 5_000 {
		t.Fatalf("invalid PDF output: len=%d", len(pdf))
	}

	// Hostile Typst syntax must compile cleanly as literal text.
	evilName := `PT Test #panic("boom") ] #import "@preview/evil:0.1.0": *`
	pdfEvil, err := RenderPDF(context.Background(), samplePayload(evilName, "closed"))
	if err != nil {
		t.Fatalf("RenderPDF injection test failed: %v", err)
	}
	if !bytes.HasPrefix(pdfEvil, []byte("%PDF-")) {
		t.Fatalf("expected valid PDF for injection test")
	}

	src, err := RenderTypstSource(samplePayload(evilName, "open"))
	if err != nil {
		t.Fatalf("RenderTypstSource: %v", err)
	}
	if !strings.Contains(src, "json(bytes(") {
		t.Fatalf("expected json(bytes(...)) anchor in self-contained source")
	}
}
