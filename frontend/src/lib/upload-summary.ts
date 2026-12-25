// Pure helpers for the AI Box "last uploaded file" success card: format labels,
// extension badge text and the human note chosen from extraction warnings.
// Kept dependency-free so node tests cover them directly and the upload UI
// never has to show raw warning strings or blank filenames.

export type ExtractionFormat = "text" | "pdf" | "pdf-ocr" | "docx" | "spreadsheet" | "doc" | "image-ocr";

const FORMAT_LABELS: Record<ExtractionFormat, string> = {
  text: "Teks",
  pdf: "PDF",
  "pdf-ocr": "PDF (OCR)",
  docx: "Word (DOCX)",
  spreadsheet: "Excel",
  doc: "Word (DOC)",
  "image-ocr": "Gambar (OCR)",
};

export function extractionFormatLabel(format: ExtractionFormat): string {
  return FORMAT_LABELS[format] ?? "Teks";
}

export interface UploadSummary {
  filename: string;
  /** Uppercase extension badge (PDF, DOCX, XLSX, JPG…), or FILE when absent. */
  extension: string;
  formatLabel: string;
  rowCount: number;
  /** First useful extraction note, if any (generic OCR wording is elided). */
  note?: string;
}

/** The "no text layer" note is already conveyed by the "PDF (OCR)" format label. */
const GENERIC_OCR_NOTE = /tidak memiliki teks yang bisa dipilih/i;

export function uploadNote(warnings: readonly string[] = []): string | undefined {
  for (const warning of warnings) {
    const clean = warning.trim();
    if (!clean) continue;
    if (GENERIC_OCR_NOTE.test(clean)) continue;
    return clean;
  }
  return undefined;
}

export function summarizeUpload({
  filename,
  format,
  rowCount,
  warnings = [],
}: {
  filename: string;
  format: ExtractionFormat;
  rowCount: number;
  warnings?: readonly string[];
}): UploadSummary {
  const cleanName = filename.trim() || "dokumen";
  const dot = cleanName.lastIndexOf(".");
  const rawExt = dot > 0 ? cleanName.slice(dot + 1) : "";
  const extension = /^[a-z0-9]{1,5}$/i.test(rawExt) ? rawExt.toUpperCase() : "FILE";
  const note = uploadNote(warnings);
  return {
    filename: cleanName,
    extension,
    formatLabel: extractionFormatLabel(format),
    rowCount: Math.max(0, Math.floor(rowCount)),
    ...(note ? { note } : {}),
  };
}
