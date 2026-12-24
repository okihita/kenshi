import test from "node:test";
import assert from "node:assert/strict";
import {
  extractionFormatLabel,
  summarizeUpload,
  uploadNote,
} from "../src/lib/upload-summary.ts";

test("summarizeUpload builds filename, extension badge, label and row count", () => {
  assert.deepEqual(summarizeUpload({ filename: "invoice-kusut.pdf", format: "pdf", rowCount: 1 }), {
    filename: "invoice-kusut.pdf",
    extension: "PDF",
    formatLabel: "PDF",
    rowCount: 1,
  });
  const docx = summarizeUpload({ filename: "mutasi-bank.docx", format: "docx", rowCount: 6 });
  assert.equal(docx.extension, "DOCX");
  assert.equal(docx.formatLabel, "Word (DOCX)");
  assert.equal(docx.rowCount, 6);
  assert.deepEqual(
    ["text", "pdf", "pdf-ocr", "docx", "spreadsheet", "doc", "image-ocr"].map((f) =>
      extractionFormatLabel(f as Parameters<typeof extractionFormatLabel>[0]),
    ),
    ["Teks", "PDF", "PDF (OCR)", "Word (DOCX)", "Excel", "Word (DOC)", "Gambar (OCR)"],
  );
});

test("generic OCR note is elided; useful warning becomes the card note", () => {
  assert.equal(
    uploadNote([
      "PDF tidak memiliki teks yang bisa dipilih; halaman dibaca dengan OCR.",
      "",
      "OCR membaca 4 dari 5 halaman pertama.",
    ]),
    "OCR membaca 4 dari 5 halaman pertama.",
  );
  const scan = summarizeUpload({
    filename: "struk-scan-keriput.pdf",
    format: "pdf-ocr",
    rowCount: 1,
    warnings: ["PDF tidak memiliki teks yang bisa dipilih; halaman dibaca dengan OCR."],
  });
  assert.equal(scan.formatLabel, "PDF (OCR)");
  assert.equal(scan.note, undefined);
  const sheet = summarizeUpload({
    filename: "mutasi-bank.xlsx",
    format: "spreadsheet",
    rowCount: 6,
    warnings: ["2 lembar kerja dibaca; tabel dengan baris transaksi terbanyak dipakai."],
  });
  assert.equal(sheet.note, "2 lembar kerja dibaca; tabel dengan baris transaksi terbanyak dipakai.");
});

test("summarizeUpload falls back safely on missing extension and negative rows", () => {
  const summary = summarizeUpload({ filename: "  laporan  ", format: "text", rowCount: -3 });
  assert.deepEqual(summary, {
    filename: "laporan",
    extension: "FILE",
    formatLabel: "Teks",
    rowCount: 0,
  });
  assert.equal(summarizeUpload({ filename: "foto.webp", format: "image-ocr", rowCount: 1 }).extension, "WEBP");
  assert.equal(summarizeUpload({ filename: "   ", format: "pdf", rowCount: 1 }).filename, "dokumen");
});
