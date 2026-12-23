// Client-side document intake for AI Box: turns binary office files, PDFs and
// images into text that the deterministic parser can read.
//
// - PDF: pdfjs-dist text layer; scanned/empty PDFs + images use the server-side
//   vision OCR bridge `/llm/ocr` (Command Code; key stays server-only).
// - DOCX: mammoth → HTML → tables kept as tab-separated rows.
// - XLS/XLSX: SheetJS → CSV per sheet (semicolon-separated, sheet headings).
// - DOC: @file-viewer/doc browser-native MS-DOC AST → paragraphs/tables.
// - CSV/TXT/JSON: UTF-8 text passed through unchanged.
//
// Every heavy parser is dynamically imported only when that file type is used.

import { reconstructPdfLines, type PdfTextItemLike } from "./pdf-layout";

export const DOCUMENT_ACCEPT = [
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".csv",
  ".txt",
  ".json",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/plain",
  "application/json",
  "image/png",
  "image/jpeg",
  "image/webp",
].join(",");

export const SUPPORTED_DOCUMENT_EXTENSIONS = [
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "csv",
  "txt",
  "json",
  "png",
  "jpg",
  "jpeg",
  "webp",
] as const;

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
const MAX_PDF_TEXT_PAGES = 25;
const MAX_PDF_OCR_PAGES = 4;
const MAX_OCR_IMAGE_EDGE = 1600;
const OCR_SESSION_KEY = "kenshi.llm.session";

export type ExtractionFormat = "text" | "pdf" | "pdf-ocr" | "docx" | "spreadsheet" | "doc" | "image-ocr";

export interface ExtractionResult {
  text: string;
  format: ExtractionFormat;
  ocr: boolean;
  pages?: number;
  warnings: string[];
}

export interface ExtractOptions {
  onStage?: (stage: string) => void;
  /** Skip text extraction for PDFs and read the rendered pages with OCR. */
  forceOcr?: boolean;
}

export function documentExtension(filename: string): string {
  return filename.toLowerCase().split(".").pop() ?? "";
}

export function isSupportedDocumentFilename(filename: string): boolean {
  return (SUPPORTED_DOCUMENT_EXTENSIONS as readonly string[]).includes(documentExtension(filename));
}

export function extractionFormatLabel(format: ExtractionFormat): string {
  switch (format) {
    case "pdf":
      return "PDF";
    case "pdf-ocr":
      return "PDF (OCR)";
    case "docx":
      return "Word (DOCX)";
    case "spreadsheet":
      return "Excel";
    case "doc":
      return "Word (DOC)";
    case "image-ocr":
      return "Gambar (OCR)";
    default:
      return "Teks";
  }
}

function ocrSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = window.sessionStorage.getItem(OCR_SESSION_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `kenshi-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.sessionStorage.setItem(OCR_SESSION_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

function ocrErrorMessage(status: number, code: string): string {
  if (status === 503 || code === "ocr_not_configured") {
    return "OCR belum tersedia di lingkungan ini. Unggah PDF dengan lapisan teks, Word, Excel, atau file teks.";
  }
  switch (code) {
    case "ocr_timeout":
    case "ocr_unreachable":
      return "Layanan OCR tidak bisa dihubungi. Coba lagi sebentar lagi.";
    case "ocr_upstream_error":
      return "Layanan OCR sedang menolak permintaan. Coba lagi atau unggah file dengan teks yang bisa dipilih.";
    case "ocr_empty":
    case "ocr_invalid_response":
      return "Tidak ada teks yang bisa dibaca dari gambar ini. Coba foto yang lebih terang dan tegak.";
    default:
      return "Gagal membaca gambar dengan OCR.";
  }
}

async function callOcr(images: string[], filename: string): Promise<string> {
  const res = await fetch("/llm/ocr", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(95_000),
    body: JSON.stringify({ images, filename, session_id: ocrSessionId() }),
  });
  let data: { text?: unknown; error?: unknown } = {};
  try {
    data = (await res.json()) as { text?: unknown; error?: unknown };
  } catch {
    data = {};
  }
  if (!res.ok) {
    const code = typeof data.error === "string" ? data.error : "";
    throw new Error(ocrErrorMessage(res.status, code));
  }
  if (typeof data.text !== "string" || !data.text.trim()) {
    throw new Error(ocrErrorMessage(200, "ocr_empty"));
  }
  return data.text.replace(/^```[^\n]*\n?/, "").replace(/```\s*$/, "").trim();
}

async function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Gambar tidak bisa dibuka. Pastikan format PNG, JPG, atau WebP."));
      img.src = url;
    });
    return img;
  } finally {
    // The image data stays usable after revoke; clean the object URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

async function imageBlobToOcrDataUrl(blob: Blob): Promise<string> {
  const img = await loadImageElement(blob);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) throw new Error("Ukuran gambar tidak valid.");
  const scale = Math.min(1, MAX_OCR_IMAGE_EDGE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Browser tidak bisa menyiapkan gambar untuk OCR.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.86);
}

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;
async function loadPdfJs(): Promise<typeof import("pdfjs-dist")> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

async function openPdf(file: File): Promise<{ pdf: Awaited<ReturnType<typeof import("pdfjs-dist")["getDocument"]>["promise"]>; destroy: () => Promise<void> }> {
  const pdfjs = await loadPdfJs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data: bytes });
  try {
    const pdf = await loadingTask.promise;
    return {
      pdf,
      destroy: async () => {
        await loadingTask.destroy();
      },
    };
  } catch (e) {
    await loadingTask.destroy().catch(() => undefined);
    const name = e instanceof Error ? e.name : "";
    if (/password/i.test(name) || /password/i.test(e instanceof Error ? e.message : "")) {
      throw new Error("PDF dilindungi kata sandi. Buka kuncinya terlebih dahulu, lalu unggah ulang.");
    }
    throw new Error("PDF rusak atau tidak bisa dibuka.");
  }
}

async function ocrPdfPages(file: File, options: ExtractOptions, warnings: string[]): Promise<string> {
  const { pdf, destroy } = await openPdf(file);
  const count = Math.min(pdf.numPages, MAX_PDF_OCR_PAGES);
  if (pdf.numPages > count) {
    warnings.push(`OCR membaca ${count} dari ${pdf.numPages} halaman pertama.`);
  }
  const images: string[] = [];
  for (let pageNumber = 1; pageNumber <= count; pageNumber++) {
    options.onStage?.(`Menyiapkan halaman ${pageNumber}/${count} untuk OCR…`);
    const page = await pdf.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2.4, MAX_OCR_IMAGE_EDGE / Math.max(1, base.width));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Browser tidak bisa menyiapkan halaman PDF untuk OCR.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport }).promise;
    images.push(canvas.toDataURL("image/jpeg", 0.84));
    page.cleanup();
  }
  options.onStage?.(`Menjalankan OCR pada ${images.length} halaman…`);
  const text = await callOcr(images, file.name);
  await destroy();
  return text;
}

async function extractPdf(file: File, options: ExtractOptions): Promise<ExtractionResult> {
  if (options.forceOcr) {
    options.onStage?.("Menyiapkan halaman PDF untuk OCR…");
    const warnings: string[] = [];
    const text = await ocrPdfPages(file, options, warnings);
    return { text, format: "pdf-ocr", ocr: true, warnings };
  }
  options.onStage?.("Mengambil teks PDF…");
  const { pdf, destroy } = await openPdf(file);
  const totalPages = pdf.numPages;
  const pageCount = Math.min(totalPages, MAX_PDF_TEXT_PAGES);
  const warnings: string[] = [];
  if (totalPages > pageCount) warnings.push(`Hanya ${pageCount} dari ${totalPages} halaman pertama yang dibaca.`);
  const lines: string[] = [];
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const items: PdfTextItemLike[] = [];
    for (const item of content.items) {
      if ("str" in item) {
        items.push({
          str: item.str,
          transform: item.transform.map((value) => Number(value)),
          width: item.width,
          height: item.height,
        });
      }
    }
    const pageText = reconstructPdfLines(items);
    if (pageText.trim()) lines.push(pageText);
    page.cleanup();
  }
  await destroy();
  const text = lines.join("\n").trim();
  if (text.replace(/\s+/g, "").length < 30) {
    // Scanned/image-only PDF: read rendered pages with OCR.
    warnings.push("PDF tidak memiliki teks yang bisa dipilih; halaman dibaca dengan OCR.");
    const ocrText = await ocrPdfPages(file, options, warnings);
    return { text: ocrText, format: "pdf-ocr", ocr: true, pages: Math.min(totalPages, MAX_PDF_OCR_PAGES), warnings };
  }
  return { text, format: "pdf", ocr: false, pages: totalPages, warnings };
}

function htmlToStructuredText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks: string[] = [];
  const clean = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();
  for (const child of Array.from(doc.body.children)) {
    if (child.tagName === "TABLE") {
      for (const tr of Array.from(child.querySelectorAll("tr"))) {
        const cells = Array.from(tr.children).map((cell) => clean(cell.textContent));
        if (cells.some(Boolean)) blocks.push(cells.join("\t"));
      }
    } else if (child.querySelector("table")) {
      for (const node of Array.from(child.children)) {
        if (node.tagName === "TABLE") {
          for (const tr of Array.from(node.querySelectorAll("tr"))) {
            const cells = Array.from(tr.children).map((cell) => clean(cell.textContent));
            if (cells.some(Boolean)) blocks.push(cells.join("\t"));
          }
        } else {
          const text = clean(node.textContent);
          if (text) blocks.push(text);
        }
      }
    } else {
      const text = clean(child.textContent);
      if (text) blocks.push(text);
    }
  }
  return blocks.join("\n").trim();
}

async function extractDocx(file: File, options: ExtractOptions): Promise<ExtractionResult> {
  options.onStage?.("Membaca dokumen Word…");
  try {
    const mod = await import("mammoth");
    const mammoth = (mod as unknown as { default?: typeof mod }).default ?? mod;
    const arrayBuffer = await file.arrayBuffer();
    // Browser build reads `arrayBuffer`, Node build reads `buffer`; pass both
    // so the same code works under Turbopack/webpack and in direct tests.
    const input = { arrayBuffer, buffer: new Uint8Array(arrayBuffer) } as unknown as Parameters<
      typeof mammoth.convertToHtml
    >[0];
    const result = await mammoth.convertToHtml(input);
    const text = htmlToStructuredText(result.value ?? "");
    if (!text) throw new Error("Dokumen Word tidak berisi teks yang bisa dibaca.");
    return {
      text,
      format: "docx",
      ocr: false,
      warnings: result.messages.filter((m) => m.type === "warning").map((m) => m.message).slice(0, 3),
    };
  } catch (e) {
    if (e instanceof Error && e.message.includes("tidak berisi teks")) throw e;
    throw new Error("Dokumen .docx rusak atau tidak bisa dibaca.");
  }
}

async function extractSpreadsheet(file: File, options: ExtractOptions): Promise<ExtractionResult> {
  options.onStage?.("Membaca lembar kerja Excel…");
  try {
    const mod = await import("xlsx");
    const XLSX = (mod as unknown as { default?: typeof mod }).default ?? mod;
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    if (!workbook.SheetNames.length) throw new Error("Workbook tidak memiliki lembar kerja.");
    const parts: string[] = [];
    for (const name of workbook.SheetNames) {
      const sheet = workbook.Sheets[name];
      if (!sheet) continue;
      const csv = XLSX.utils.sheet_to_csv(sheet, {
        FS: ";",
        RS: "\n",
        blankrows: false,
        dateNF: "yyyy-mm-dd",
      }).trim();
      if (csv) parts.push(`# Lembar: ${name}\n${csv}`);
    }
    const text = parts.join("\n").trim();
    if (!text) throw new Error("Lembar kerja kosong.");
    return {
      text,
      format: "spreadsheet",
      ocr: false,
      warnings: workbook.SheetNames.length > 1 ? [`${workbook.SheetNames.length} lembar kerja dibaca; tabel dengan baris transaksi terbanyak dipakai.`] : [],
    };
  } catch (e) {
    if (e instanceof Error && (e.message.includes("kosong") || e.message.includes("tidak memiliki lembar"))) throw e;
    throw new Error("File Excel rusak atau tidak bisa dibaca.");
  }
}

async function extractLegacyDoc(file: File, options: ExtractOptions): Promise<ExtractionResult> {
  options.onStage?.("Membaca dokumen Word (.doc)…");
  try {
    const { parseMsDoc } = await import("@file-viewer/doc");
    const parsed = parseMsDoc(await file.arrayBuffer());
    const lines: string[] = [];
    const clean = (value: string) => value.replace(/\s+/g, " ").trim();
    const blockLines = (block: (typeof parsed.blocks)[number]): string[] => {
      if (block.type === "paragraph") return block.text.trim() ? [block.text] : [];
      if (block.type === "table") {
        const out: string[] = [];
        for (const row of block.rows) {
          const cells = row.cells.map((cell) => {
            const parts = [
              ...cell.paragraphs.map((paragraph) => clean(paragraph.text)),
              ...(cell.blocks ?? []).flatMap((child) => blockLines(child)),
            ];
            return parts.filter(Boolean).join(" ").trim();
          });
          if (cells.some(Boolean)) out.push(cells.join("\t"));
        }
        return out;
      }
      return [];
    };
    for (const block of parsed.blocks) lines.push(...blockLines(block));
    const text = lines.join("\n").trim();
    if (!text) throw new Error("Dokumen .doc tidak berisi teks yang bisa dibaca.");
    return {
      text,
      format: "doc",
      ocr: false,
      warnings: parsed.warnings.slice(0, 3).map((warning) => warning.message),
    };
  } catch (e) {
    if (e instanceof Error && e.message.includes("tidak berisi teks")) throw e;
    throw new Error("Dokumen .doc rusak atau tidak bisa dibaca.");
  }
}

async function extractImage(file: File, options: ExtractOptions): Promise<ExtractionResult> {
  options.onStage?.("Menyiapkan gambar untuk OCR…");
  const dataUrl = await imageBlobToOcrDataUrl(file);
  options.onStage?.("Menjalankan OCR pada gambar…");
  const text = await callOcr([dataUrl], file.name);
  return { text, format: "image-ocr", ocr: true, pages: 1, warnings: [] };
}

/** Extract readable text from a supported file. Throws Error with an Indonesian user-facing message. */
export async function extractDocumentFile(file: File, options: ExtractOptions = {}): Promise<ExtractionResult> {
  const name = file.name || "dokumen";
  const ext = documentExtension(name);
  if (!isSupportedDocumentFilename(name)) {
    throw new Error("Format belum didukung. Gunakan PDF, DOC/DOCX, XLS/XLSX, gambar PNG/JPG/WebP, CSV, TXT, atau JSON.");
  }
  if (file.size === 0) throw new Error("File kosong.");
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error("Ukuran file melebihi 25 MB. Pecah dokumen atau kompres file lebih dulu.");

  if (["csv", "txt", "json"].includes(ext)) {
    options.onStage?.("Membaca file teks…");
    const text = (await file.text()).replace(/^\uFEFF/, "");
    if (!text.trim()) throw new Error("Isi dokumen kosong.");
    return { text, format: "text", ocr: false, warnings: [] };
  }
  if (ext === "pdf") return extractPdf(file, options);
  if (ext === "docx") return extractDocx(file, options);
  if (ext === "doc") return extractLegacyDoc(file, options);
  if (ext === "xls" || ext === "xlsx") return extractSpreadsheet(file, options);
  if (["png", "jpg", "jpeg", "webp"].includes(ext)) return extractImage(file, options);
  throw new Error("Format belum didukung.");
}
