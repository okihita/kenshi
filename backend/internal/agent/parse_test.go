package agent

import (
	"errors"
	"strings"
	"testing"
)

func TestParseDate(t *testing.T) {
	ok := map[string]string{
		"2026-10-12":          "2026-10-12",
		"12/10/2026":          "2026-10-12",
		"12-10-2026":          "2026-10-12",
		"2026/10/08":          "2026-10-08",
		"12 Okt 2026":         "2026-10-12",
		"5 Januari 2026":      "2026-01-05",
		"  8 des 2026  ":      "2026-12-08",
		"1 September 2026":    "2026-09-01",
		"2026-10-12T09:30:00": "2026-10-12",
	}
	for in, want := range ok {
		got, err := ParseDate(in)
		if err != nil {
			t.Fatalf("ParseDate(%q) error: %v", in, err)
		}
		if got != want {
			t.Fatalf("ParseDate(%q) = %q, want %q", in, got, want)
		}
	}
	for _, bad := range []string{"", "besok", "32/01/2026"} {
		if _, err := ParseDate(bad); err == nil {
			t.Fatalf("ParseDate(%q) should fail", bad)
		}
	}
}

func TestParseAmount(t *testing.T) {
	cases := map[string]int64{
		"9.360.000":       9_360_000,
		"Rp 9.360.000,00": 9_360_000,
		"Rp9.360.000":     9_360_000,
		"9,360,000":       9_360_000,
		"9360000":         9_360_000,
		"Rp 15.000,-":     15_000,
		"-350.000":        -350_000,
		"(15.000)":        -15_000,
		"1234.56":         1234,
		"12,5":            12,
		"0":               0,
	}
	for in, want := range cases {
		got, err := ParseAmount(in)
		if err != nil {
			t.Fatalf("ParseAmount(%q) error: %v", in, err)
		}
		if got != want {
			t.Fatalf("ParseAmount(%q) = %d, want %d", in, got, want)
		}
	}
	for _, bad := range []string{"", "abc", "Rp", "1.2.3.4.5x"} {
		if _, err := ParseAmount(bad); err == nil {
			t.Fatalf("ParseAmount(%q) should fail", bad)
		}
	}
}

const sampleBankCSV = "\ufeffTanggal;Keterangan;Mutasi;Saldo\n" +
	"2026-10-01;SALDO AWAL;0;45.000.000\n" +
	"2026-10-02;SETTLEMENT GOFOD 0110;38.400.000;83.400.000\n" +
	"2026-10-08;TRANSFER KE UD BIJI KOPI GAYO 1127;-9.360.000;74.040.000\n" +
	"2026-10-28;BIAYA ADMIN BANK;-15.000;74.025.000\n"

func TestParseBankCSV(t *testing.T) {
	kind, items, err := ParseDocument("mutasi-okt.csv", sampleBankCSV)
	if err != nil {
		t.Fatalf("ParseDocument error: %v", err)
	}
	if kind != DocKindBankStatement {
		t.Fatalf("kind = %q", kind)
	}
	if len(items) != 3 {
		t.Fatalf("got %d items, want 3 (saldo awal row must be skipped): %+v", len(items), items)
	}
	if items[0].Direction != "in" || items[0].Amount != 38_400_000 || items[0].Date != "2026-10-02" {
		t.Fatalf("unexpected item[0]: %+v", items[0])
	}
	if items[1].Direction != "out" || items[1].Amount != 9_360_000 {
		t.Fatalf("unexpected item[1]: %+v", items[1])
	}
	if items[2].Amount != 15_000 || items[2].Direction != "out" {
		t.Fatalf("unexpected item[2]: %+v", items[2])
	}
	for _, it := range items {
		if it.Kind != ItemKindBank {
			t.Fatalf("item kind = %q, want bank", it.Kind)
		}
	}
}

func TestParseInvoiceKusutMultiLine(t *testing.T) {
	ocrText := "UD BIJI KOPI GAYO\n" +
		"Jl. Braga No. 12, Bandung\n" +
		"NPWP 01.234.567.8-000\n" +
		"rekening: 123-456-7890\n\n" +
		"TAGIHAN VENDOR\n" +
		"No. Invoice: INV-BBG-1205\n" +
		"Tanggal: 05 Des 2026\n" +
		"Jatuh tempo: 20 Des 2026\n\n" +
		"Kepada: PT Kopi Lereng Merbabu\n" +
		"Jl. Merbabu No. 8, Bandung\n\n" +
		"Dari: UD Biji Kopi Gayo\n" +
		"Bagian Penagihan\n\n" +
		"Deskripsi: Pembelian biji kopi Arabika Gayo 50 kg\n" +
		"Jumlah: Rp 9.900.000\n\n" +
		"Deskripsi: Ongkos kirim\n" +
		"Jumlah: Rp 150.000\n\n" +
		"Total tagihan: Rp 10.050.000\n"

	kind, items, err := ParseDocument("invoice-kusut.pdf", ocrText)
	if err != nil {
		t.Fatalf("ParseDocument error: %v", err)
	}
	if kind != DocKindInvoice {
		t.Fatalf("kind = %q, want invoice", kind)
	}
	if len(items) != 1 {
		t.Fatalf("len(items) = %d, want 1", len(items))
	}
	it := items[0]
	if it.Amount != 10_050_000 {
		t.Fatalf("amount = %d, want 10050000", it.Amount)
	}
	if it.Date != "2026-12-05" || it.Reference != "INV-BBG-1205" || it.Counterparty != "UD Biji Kopi Gayo" {
		t.Fatalf("unexpected header fields: %+v", it)
	}
	if len(it.LineItems) != 2 {
		t.Fatalf("len(line_items) = %d, want 2: %+v", len(it.LineItems), it.LineItems)
	}
	if it.LineItems[0].Amount != 9_900_000 || it.LineItems[1].Amount != 150_000 {
		t.Fatalf("unexpected line items: %+v", it.LineItems)
	}
	draft, err := BuildStandaloneDraft(DocDraftInput{
		Item:       it,
		Suggestion: Classify(it.Description, it.Direction),
	})
	if err != nil {
		t.Fatalf("BuildStandaloneDraft error: %v", err)
	}
	if len(draft.Lines) != 3 {
		t.Fatalf("len(draft.Lines) = %d, want 3: %+v", len(draft.Lines), draft.Lines)
	}
	if draft.Lines[0].Debit != 9_900_000 || draft.Lines[1].Debit != 150_000 || draft.Lines[2].Credit != 10_050_000 {
		t.Fatalf("unexpected draft lines: %+v", draft.Lines)
	}
}

func TestParseBankCSVWithDebitCreditColumns(t *testing.T) {
	csv := "Transaction Date,Description,Debit,Credit,Type\n" +
		"12/10/2026,TRANSFER KE UD BIJI KOPI GAYO,9360000,0,DB\n" +
		"13/10/2026,SETTLEMENT GOFOD,0,38400000,CR\n"
	kind, items, err := ParseDocument("bank.csv", csv)
	if err != nil || kind != DocKindBankStatement {
		t.Fatalf("kind=%q err=%v", kind, err)
	}
	if len(items) != 2 {
		t.Fatalf("got %d items", len(items))
	}
	if items[0].Direction != "out" || items[0].Amount != 9_360_000 {
		t.Fatalf("debit row: %+v", items[0])
	}
	if items[1].Direction != "in" || items[1].Amount != 38_400_000 {
		t.Fatalf("credit row: %+v", items[1])
	}
}

func TestParseBankCSVRejectsNonStatement(t *testing.T) {
	if _, _, err := ParseDocument("random.csv", "foo,bar\n1,2\n"); !errors.Is(err, ErrUnreadableDocument) {
		t.Fatalf("expected ErrUnreadableDocument, got %v", err)
	}
}

const sampleInvoice = `vendor: UD Biji Kopi Gayo
invoice_no: INV-BBG-1127
date: 2026-10-07
total: Rp 9.360.000
description: Pembelian biji kopi Arabika Gayo 60 kg
`

func TestParseKeyValueInvoice(t *testing.T) {
	kind, items, err := ParseDocument("invoice-biji-kopi.txt", sampleInvoice)
	if err != nil {
		t.Fatalf("ParseDocument error: %v", err)
	}
	if kind != DocKindInvoice {
		t.Fatalf("kind = %q, want invoice", kind)
	}
	if len(items) != 1 {
		t.Fatalf("got %d items", len(items))
	}
	it := items[0]
	if it.Kind != ItemKindDoc || it.Direction != "out" || it.Amount != 9_360_000 || it.Date != "2026-10-07" {
		t.Fatalf("unexpected item: %+v", it)
	}
	if it.Counterparty != "UD Biji Kopi Gayo" || it.Reference != "INV-BBG-1127" {
		t.Fatalf("counterparty/reference wrong: %+v", it)
	}
	if !strings.Contains(it.Description, "biji kopi") {
		t.Fatalf("description wrong: %q", it.Description)
	}
}

func TestParseKeyValueSalesInvoice(t *testing.T) {
	doc := `customer: PT Kopi Kantor
invoice_no: INV-KK-1001
tanggal: 4 Oktober 2026
total: 29.100.000
deskripsi: Paket kopi kantor Oktober
`
	kind, items, err := ParseDocument("faktur-kk.txt", doc)
	if err != nil {
		t.Fatalf("error: %v", err)
	}
	if kind != DocKindSalesInvoice {
		t.Fatalf("kind = %q, want sales_invoice", kind)
	}
	it := items[0]
	if it.Direction != "in" || it.Amount != 29_100_000 || it.Date != "2026-10-04" || it.Counterparty != "PT Kopi Kantor" {
		t.Fatalf("unexpected item: %+v", it)
	}
}

func TestParseKeyValueErrors(t *testing.T) {
	if _, _, err := ParseDocument("note.txt", "halo dunia tanpa format"); !errors.Is(err, ErrUnreadableDocument) {
		t.Fatalf("expected ErrUnreadableDocument, got %v", err)
	}
	if _, _, err := ParseDocument("inv.txt", "vendor: X\ndate: 2026-10-01\n"); !errors.Is(err, ErrUnreadableDocument) {
		t.Fatalf("missing total should fail, got %v", err)
	}
	if _, _, err := ParseDocument("empty.txt", "  \n "); !errors.Is(err, ErrUnreadableDocument) {
		t.Fatalf("empty doc should fail, got %v", err)
	}
}

func TestParseJSONDocuments(t *testing.T) {
	doc := `[
		{"type":"invoice","vendor":"CV Susu Segar Lembang","invoice_no":"INV-SSL-2210","date":"2026-10-11","amount":4200000,"description":"Pembelian susu segar 140 liter"},
		{"type":"sales_invoice","customer":"PT Kopi Kantor","reference":"INV-KK-1001","date":"2026-10-04","total":"29.100.000","description":"Paket kopi kantor"}
	]`
	kind, items, err := ParseDocument("docs.json", doc)
	if err != nil {
		t.Fatalf("error: %v", err)
	}
	if len(items) != 2 {
		t.Fatalf("got %d items", len(items))
	}
	if items[0].Direction != "out" || items[0].Amount != 4_200_000 || items[0].Counterparty != "CV Susu Segar Lembang" {
		t.Fatalf("unexpected item[0]: %+v", items[0])
	}
	if items[1].Direction != "in" || items[1].Amount != 29_100_000 || items[1].Reference != "INV-KK-1001" {
		t.Fatalf("unexpected item[1]: %+v", items[1])
	}
	_ = kind
}
