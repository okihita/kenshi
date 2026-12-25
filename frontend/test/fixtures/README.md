# AI Box intake fixtures

Small, committed documents used to prove AI Box ingestion across formats and to reproduce real-world
"hard to parse" office files without external services. Every binary here is fictional demo data
(*CV Kopi Lereng Merbabu* / *UD Biji Kopi Gayo* etc.).

## What each fixture exercises

| File | Format / source | Irregularity tested | Expected parse |
|---|---|---|---|
| `files/invoice-kusut.pdf` | Typst, text layer | Diagonal `SALINAN` watermark, rotated `LUNAS` stamp, borderless table, `Total` label and `Rp` / amount split across rows, labels without colons | invoice · 2026-12-05 · Rp10.050.000 · `INV-BBG-1205` · UD Biji Kopi Gayo · “Pembelian biji kopi Arabika Gayo 50 kg” |
| `files/mutasi-bank-tabel.pdf` | Typst, text layer | Stamp + watermark, paper fold lines, Unicode minus `−` in `Mutasi`, extra notes | bank_statement · 6 rows · in +4.500.000 / +1.250.000, out −9.900.000 / −7.500.000 / −250.000 / −15.000 |
| `files/faktur-ppn-miring.pdf` | Typst, text layer, content rotated −5° | Rotated text layer so pdf.js rows are scrambled (the deterministic parser must reject it); stamp; PPN `11%` | falls back to OCR → sales_invoice · 2026-12-02 · Rp27.500.000 · PPN Rp3.025.025 · `INV-KK-1202` · PT Kopi Kantor |
| `files/struk-scan-keriput.pdf` | Image-only PDF built from `struk-base.png` | No text layer, −2.2° tilt, fold/crease lines, coffee ring, faded `LUNAS` stamp | OCR → receipt · 2026-12-05 · Rp10.050.000 · `NOTA-1205` · Kedai Kopi Lereng |
| `files/struk-scan-keriput.png` / `.jpg` | Image from the scan PDF | Same scan uploaded directly as PNG and JPEG | OCR → same receipt as above |
| `files/mutasi-bank.xlsx` | SheetJS xlsx, one sheet with title rows | Header not on row 1; negative `Mutasi` strings | bank_statement · 6 rows |
| `files/tagihan-vendor.xls` | SheetJS legacy BIFF8 `.xls` | Key/value sheet, semicolon CSV under a `# Lembar:` comment, `PPN: Rp 0` | invoice · 2026-12-05 · Rp9.900.000 · `INV-BBG-1205` |
| `files/mutasi-bank.docx` | Hand-built OOXML table (`generate-docx-fixture.py`) | Word table → mammoth HTML table → tab-separated rows | bank_statement · 6 rows |
| `files/invoice-vendor.docx` | `textutil -convert docx` from `source/invoice-vendor.html` | Paragraphs, labels with colons | invoice · 2026-12-05 · Rp9.900.000 · `INV-BBG-1205` |
| `files/invoice-vendor.doc` | `textutil -convert doc` legacy Word | CR-only paragraph breaks (`\r`) from old Word | invoice · 2026-12-05 · Rp9.900.000 · `INV-BBG-1205` |

The same expected results are asserted in `frontend/test/intake.test.mts` for the extracted text shapes;
binary uploads are exercised through the real AI Box file input in browser QA (and covered by
`test/fixtures/README.md` reproduction commands). PDF text-layer parse results are additionally reproducible
with `pdfjs-dist/legacy/build/pdf.mjs` in Node.

## Library choices (why these)

| Format | Library | Why |
|---|---|---|
| PDF text + page render | `pdfjs-dist` 6.5.438 (Mozilla) | Reference browser PDF engine: real text layer with coordinates (custom `pdf-layout.ts` rebuilder groups rows/tabs and drops rotated stamps), and `page.render()` to rasterise scanned pages for OCR. Worker loaded from the package asset. |
| DOCX | `mammoth` 1.13.1 | Semantic HTML conversion in the browser, preserves Word tables (joined as TSV rows for the parser), no server or Office dependency. Both `arrayBuffer` (browser build) and `buffer` (Node build) are passed so the same code works in direct Node tests. |
| XLSX / XLS | `xlsx` 0.20.3 (SheetJS) | Reads modern `.xlsx` and legacy BIFF8 `.xls` without native code; `sheet_to_csv` grouped per sheet with `# Lembar:` headings. |
| Legacy `.doc` | `@file-viewer/doc` 3.4.2 | Browser-native OLE/MS-DOC parser returning an AST (paragraphs/tables) and raw text; mammoth only handles `.docx`. Handles CR-only Word paragraph breaks. |
| Images / scanned PDFs / rotated PDF fallback | Command Code vision model through server-only `POST /llm/ocr` | The configured DeepSeek model (`deepseek/deepseek-v4.1-flash-fast`) does vision; an OCR prompt asks for faithful transcription (semicolon tables / `Label: value`), the browser sends JPEG/PNG data URLs and the route retries once on empty/5xx. No Tesseract dependency; no key → clear Indonesian error and text formats keep working. |

The API key lives only in gitignored `frontend/.env.local` (`KENSHI_LLM_API_KEY`); the browser never sees it.
The route does not persist images or OCR text. Limits: 25 MB per file, 25 text-PDF pages, 4 OCR pages per PDF,
5 images per OCR call, 45 s per OCR attempt.

## Regenerating the binaries

Prerequisites: `typst`, `pdftoppm` (poppler), `sips` (macOS), Node with frontend `npm install`, Python 3.
Run from `frontend/`:

```bash
# Typst text-layer PDFs
typst compile test/fixtures/typst/invoice-kusut.typ test/fixtures/files/invoice-kusut.pdf
typst compile test/fixtures/typst/mutasi-bank-tabel.typ test/fixtures/files/mutasi-bank-tabel.pdf
typst compile test/fixtures/typst/faktur-ppn-miring.typ test/fixtures/files/faktur-ppn-miring.pdf

# Receipt raster → crumpled image-only PDF → PNG / JPG
typst compile test/fixtures/typst/struk-sumber.typ /tmp/struk-sumber.pdf
pdftoppm -png -r 190 -singlefile /tmp/struk-sumber.pdf test/fixtures/typst/struk-base
typst compile test/fixtures/typst/struk-scan-keriput.typ test/fixtures/files/struk-scan-keriput.pdf
pdftoppm -png -r 150 -singlefile test/fixtures/files/struk-scan-keriput.pdf test/fixtures/files/struk-scan-keriput
sips -s format jpeg test/fixtures/files/struk-scan-keriput.png --out test/fixtures/files/struk-scan-keriput.jpg

# Spreadsheets, OOXML docx, HTML-derived docx/doc
node test/fixtures/generate-office-fixtures.mjs
python3 test/fixtures/generate-docx-fixture.py
textutil -convert docx test/fixtures/source/invoice-vendor.html -output test/fixtures/files/invoice-vendor.docx
textutil -convert doc test/fixtures/source/invoice-vendor.html -output test/fixtures/files/invoice-vendor.doc
```

`typst/struk-base.png` is committed because `struk-scan-keriput.typ` embeds it; `/tmp/struk-sumber.pdf` is
intermediate only. The in-app "Coba contoh" chips under the AI Box dropzone serve copies from `frontend/public/samples/`
(keep them in sync — `test/intake.test.mts` asserts byte equality with these fixtures):

```bash
cp test/fixtures/files/invoice-kusut.pdf test/fixtures/files/mutasi-bank-tabel.pdf \
   test/fixtures/files/struk-scan-keriput.pdf test/fixtures/files/faktur-ppn-miring.pdf \
   test/fixtures/files/struk-scan-keriput.jpg public/samples/
```

## Browser QA notes

- The image-only/rotated PDF path renders pages with pdf.js, which schedules work through
  `requestAnimationFrame`. The Hermes headless harness suspends rAF, so browser probes override
  `requestAnimationFrame` with `setTimeout`; real browsers need no shim.
- OCR tests need a working `KENSHI_LLM_API_KEY` in `.env.local` and network access to Command Code. Without it,
  image/scan uploads return 503 and the UI shows the localized "OCR belum dikonfigurasi…" message.
- With no `.env.local`, CSV, TXT, JSON, PDF with text, DOCX, DOC, XLS and XLSX uploads still work fully offline
  (all extraction is browser-side).
