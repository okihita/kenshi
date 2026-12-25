import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { findDateInText, parseDocument } from "../src/lib/mock/pipeline.ts";
import { reconstructPdfLines } from "../src/lib/pdf-layout.ts";

const OCR_RECEIPT = `KEDAI KOPI LERENG
Jl. Braga No. 12, Bandung
Telp 022-555-0123

STRUK PEMBELIAN
Kasir: Rani
Shift: Pagi
Meja: 04
Toko: Kedai Kopi Lereng
Tanggal: 05 Des 2026
No. Nota: NOTA-1205

2x Biji Kopi Arabika Gayo 50 kg Rp 9.900.000
1x Kemasan Cup 100 pcs Rp 150.000

Subtotal: Rp 10.050.000
Total: Rp 10.050.000
Tunai: Rp 10.100.000
Kembali: Rp 50.000
LUNAS`;

test("freeform PDF invoice text without colons still parses", () => {
  const text = [
    "UD BIJI KOPI GAYO",
    "TAGIHAN VENDOR",
    "No. Invoice INV-BBG-1205",
    "Tanggal 05 Des 2026",
    "Jatuh tempo 20 Des 2026",
    "Kepada",
    "PT Kopi Lereng Merbabu",
    "Dari",
    "UD Biji Kopi Gayo",
    "Deskripsi",
    "Pembelian biji kopi Arabika Gayo 50 kg",
    "Total tagihan",
    "Rp 10.050.000",
  ].join("\n");
  const parsed = parseDocument("invoice-kusut.pdf", text);
  assert.equal(parsed.docKind, "invoice");
  assert.equal(parsed.items.length, 1);
  const item = parsed.items[0];
  assert.equal(item.date, "2026-12-05");
  assert.equal(item.amount, 10_050_000);
  assert.equal(item.direction, "out");
  assert.equal(item.reference, "INV-BBG-1205");
  assert.equal(item.counterparty, "UD Biji Kopi Gayo");
  assert.match(item.description, /biji kopi/i);
});

test("rotated sales invoice OCR text keeps PPN, customer and sales kind", () => {
  const text = `Kopi Lereng Merbabu
FAKTUR PENJUALAN
Invoice No: INV-KK-1202
Tanggal 02/12/2026
Jatuh tempo 16/12/2026
Kepada: PT Kopi Kantor
Dari: Kopi Lereng Merbabu
Paket kopi kantor Desember 20 kg
PPN 11% Rp 3.025.025
Total Rp 27.500.000,-`;
  const parsed = parseDocument("faktur-ppn-miring.pdf", text);
  assert.equal(parsed.docKind, "sales_invoice");
  const item = parsed.items[0];
  assert.equal(item.date, "2026-12-02");
  assert.equal(item.amount, 27_500_000);
  assert.equal(item.taxAmount, 3_025_025);
  assert.equal(item.direction, "in");
  assert.equal(item.counterparty, "PT Kopi Kantor");
  assert.equal(item.reference, "INV-KK-1202");
  assert.match(item.description, /paket kopi kantor/i);
  assert.doesNotMatch(item.description, /jatuh tempo/i);
});

test("loose tab, markdown pipe and semicolon bank tables parse identically", () => {
  const header = "Tanggal\tKeterangan\tMutasi";
  const rows = [
    "05 Des 2026\tSETTLEMENT GOFOOD 1201\t4.500.000",
    "05 Des 2026\tTRANSFER KE UD BIJI KOPI GAYO 1205\t-9.900.000",
    "09 Des 2026\tSEWA RUKO JL BRAGA DES\t-7.500.000",
  ];
  const tabbed = parseDocument("mutasi.pdf", ["BANK NUSANTARA", header, ...rows, "Saldo awal Rp 45.000.000"].join("\n"));
  assert.equal(tabbed.docKind, "bank_statement");
  assert.equal(tabbed.items.length, 3);
  assert.deepEqual(
    tabbed.items.map((i) => [i.date, i.amount, i.direction, i.description]),
    [
      ["2026-12-05", 4_500_000, "in", "SETTLEMENT GOFOOD 1201"],
      ["2026-12-05", 9_900_000, "out", "TRANSFER KE UD BIJI KOPI GAYO 1205"],
      ["2026-12-09", 7_500_000, "out", "SEWA RUKO JL BRAGA DES"],
    ],
  );

  const pipes = parseDocument(
    "mutasi-ocr.txt",
    [
      "| Tanggal | Keterangan | Mutasi |",
      "| --- | --- | --- |",
      "| 05 Des 2026 | SETTLEMENT GOFOOD 1201 | 4.500.000 |",
      "| 05 Des 2026 | TRANSFER KE UD BIJI KOPI GAYO 1205 | -9.900.000 |",
    ].join("\n"),
  );
  assert.equal(pipes.items.length, 2);
  assert.equal(pipes.items[1].direction, "out");

  const sheet = parseDocument(
    "mutasi-bank.xlsx",
    [
      "# Lembar: Mutasi Bank",
      "Tanggal;Keterangan;Debit;Kredit",
      "05 Des 2026;SETTLEMENT GOFOOD 1201;;4.500.000",
      "05 Des 2026;TRANSFER KE UD BIJI KOPI GAYO 1205;9.900.000;",
    ].join("\n"),
  );
  assert.equal(sheet.items.length, 2);
  assert.deepEqual(sheet.items.map((i) => [i.direction, i.amount]), [
    ["in", 4_500_000],
    ["out", 9_900_000],
  ]);
  // Repeated multi-page header is skipped.
  const repeated = parseDocument(
    "mutasi-2-halaman.pdf",
    [header, rows[0], "Tanggal\tKeterangan\tMutasi", rows[1]].join("\n"),
  );
  assert.equal(repeated.items.length, 2);
});

test("spreadsheet key/value sheets with semicolons parse as vendor bills", () => {
  const parsed = parseDocument(
    "tagihan-vendor.xls",
    [
      "# Lembar: Tagihan",
      "TAGIHAN VENDOR",
      "Invoice No;INV-BBG-1205",
      "Tanggal;05 Des 2026",
      "Vendor;UD Biji Kopi Gayo",
      "Customer;PT Kopi Lereng Merbabu",
      "Deskripsi;Pembelian biji kopi Arabika Gayo 50 kg",
      "PPN;Rp 0",
      "Total;Rp 9.900.000",
    ].join("\n"),
  );
  assert.equal(parsed.docKind, "invoice");
  assert.equal(parsed.items[0].amount, 9_900_000);
  assert.equal(parsed.items[0].taxAmount, 0);
  assert.equal(parsed.items[0].reference, "INV-BBG-1205");
  assert.equal(parsed.items[0].counterparty, "UD Biji Kopi Gayo");
});

test("OCR receipt text is classified as receipt with the right total and reference", () => {
  const parsed = parseDocument("struk-scan-keriput.pdf", OCR_RECEIPT);
  assert.equal(parsed.docKind, "receipt");
  const item = parsed.items[0];
  assert.equal(item.date, "2026-12-05");
  assert.equal(item.amount, 10_050_000);
  assert.equal(item.direction, "out");
  assert.equal(item.reference, "NOTA-1205");
  assert.equal(item.counterparty, "Kedai Kopi Lereng");
  assert.match(item.description, /Biji Kopi/);
  assert.doesNotMatch(item.description, /Rp|:$/);
});

test("key-value OCR text with PPN percentage label parses tax", () => {
  const parsed = parseDocument(
    "faktur-ocr.txt",
    [
      "FAKTUR PENJUALAN",
      "Invoice No: INV-KK-1202",
      "Tanggal: 02/12/2026",
      "Kepada: PT Kopi Kantor",
      "Dari: Kopi Lereng Merbabu",
      "Deskripsi: Paket kopi kantor Desember 20 kg",
      "Jumlah: Rp 24.775.000",
      "PPN 11%: Rp 3.025.025",
      "Total: Rp 27.500.000,-",
    ].join("\n"),
  );
  assert.equal(parsed.docKind, "sales_invoice");
  assert.equal(parsed.items[0].amount, 27_500_000);
  assert.equal(parsed.items[0].taxAmount, 3_025_025);
  assert.equal(parsed.items[0].counterparty, "PT Kopi Kantor");
  assert.equal(parsed.items[0].description, "Paket kopi kantor Desember 20 kg");
});

test("OCR key-value text with label-only lines (value below) keeps counterparty", () => {
  const parsed = parseDocument(
    "faktur-ocr.txt",
    [
      "FAKTUR PENJUALAN",
      "Invoice No: INV-KK-1202",
      "Tanggal: 02/12/2026",
      "Kepada:",
      "PT Kopi Kantor",
      "Jl. Asia Afrika No. 5, Bandung",
      "Dari:",
      "Kopi Lereng Merbabu",
      "Deskripsi: Paket kopi kantor Desember 20 kg",
      "PPN 11%: Rp 3.025.025",
      "Total: Rp 27.500.000,-",
    ].join("\n"),
  );
  assert.equal(parsed.docKind, "sales_invoice");
  assert.equal(parsed.items[0].counterparty, "PT Kopi Kantor");
  assert.equal(parsed.items[0].taxAmount, 3_025_025);
});

test("embedded dates and amounts skip due dates and percentages", () => {
  assert.equal(findDateInText("Dicetak 23 Des 2026 di Bandung"), "2026-12-23");
  assert.equal(findDateInText("Jatuh tempo 20 Des 2026"), "2026-12-20");
  assert.equal(findDateInText("tidak ada tanggal"), null);
  const parsed = parseDocument(
    "faktur.txt",
    "FAKTUR PENJUALAN\nTanggal 02/12/2026\nJatuh tempo 16/12/2026\nPPN 11% Rp 3.025.000\nTotal Rp 27.500.000\nKepada: PT Kopi Kantor",
  );
  assert.equal(parsed.items[0].date, "2026-12-02");
  assert.equal(parsed.items[0].taxAmount, 3_025_000);
});

test("reconstructPdfLines groups rows, inserts column tabs and skips rotated stamps", () => {
  const item = (str: string, x: number, y: number, width: number, angle = 0) => ({
    str,
    transform: [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), x, y],
    width,
    height: 10,
  });
  const content = reconstructPdfLines([
    item("Tanggal", 40, 700, 48),
    item("Keterangan", 220, 700, 68),
    item("Mutasi", 500, 700, 45),
    item("05 Des 2026", 40, 680, 68),
    item("SETTLEMENT GOFOOD", 220, 680, 118),
    item("4.500.000", 500, 680, 58),
    item("LUNAS", 500, 600, 40, -0.18), // rotated stamp: skipped
  ]);
  const lines = content.split("\n");
  assert.equal(lines.length, 2);
  assert.equal(lines[0], "Tanggal\tKeterangan\tMutasi");
  assert.equal(lines[1], "05 Des 2026\tSETTLEMENT GOFOOD\t4.500.000");
  assert.doesNotMatch(content, /LUNAS/);
});

async function pdfFixtureText(name: string): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const fixture = path.join(import.meta.dirname, "fixtures", "files", name);
  const data = new Uint8Array(fs.readFileSync(fixture));
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const items = content.items
      .filter((item) => "str" in item)
      .map((item) => ({
        str: item.str,
        transform: item.transform.map((value: unknown) => Number(value)),
        width: item.width,
        height: item.height,
      }));
    pages.push(reconstructPdfLines(items));
  }
  await loadingTask.destroy();
  return pages.join("\n");
}

test("Typst text-layer PDF fixtures (invoice + bank table) parse end to end", async () => {
  const invoice = parseDocument("invoice-kusut.pdf", await pdfFixtureText("invoice-kusut.pdf"));
  assert.equal(invoice.docKind, "invoice");
  assert.equal(invoice.items[0].date, "2026-12-05");
  assert.equal(invoice.items[0].amount, 10_050_000);
  assert.equal(invoice.items[0].reference, "INV-BBG-1205");
  assert.equal(invoice.items[0].counterparty, "UD Biji Kopi Gayo");

  const bank = parseDocument("mutasi-bank-tabel.pdf", await pdfFixtureText("mutasi-bank-tabel.pdf"));
  assert.equal(bank.docKind, "bank_statement");
  assert.equal(bank.items.length, 6);
  assert.deepEqual(
    bank.items.map((item) => [item.direction, item.amount]),
    [
      ["in", 4_500_000],
      ["out", 9_900_000],
      ["out", 7_500_000],
      ["out", 250_000],
      ["in", 1_250_000],
      ["out", 15_000],
    ],
  );
});

test("rotated Typst invoice text layer is rejected so intake falls back to OCR", async () => {
  const text = await pdfFixtureText("faktur-ppn-miring.pdf");
  assert.match(text, /FAKTUR PENJUALAN/);
  assert.throws(() => parseDocument("faktur-ppn-miring.pdf", text), /nominal \(total\/amount\)/);
});

test("in-app sample PDFs/JPG stay byte-identical to committed fixtures", () => {
  for (const name of [
    "invoice-kusut.pdf",
    "mutasi-bank-tabel.pdf",
    "struk-scan-keriput.pdf",
    "faktur-ppn-miring.pdf",
    "struk-scan-keriput.jpg",
  ]) {
    const fixture = fs.readFileSync(path.join(import.meta.dirname, "fixtures", "files", name));
    const sample = fs.readFileSync(path.join(import.meta.dirname, "..", "public", "samples", name));
    assert.ok(fixture.equals(sample), `${name} in public/samples is stale`);
  }
});
