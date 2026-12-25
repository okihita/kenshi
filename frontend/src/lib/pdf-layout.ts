// Reconstruct readable rows from pdf.js text-content items. PDFs store glyphs
// in content-stream order with absolute coordinates; table columns are not
// separate lines unless we group by Y and join by X gaps. Rotated text (stamps,
// watermarks) is skipped so it doesn't corrupt table rows.

export interface PdfTextItemLike {
  str: string;
  transform: number[];
  width?: number;
  height?: number;
}

interface Glyph {
  text: string;
  x: number;
  end: number;
  size: number;
}

interface Row {
  y: number;
  size: number;
  glyphs: Glyph[];
}

const isWhitespace = (s: string) => s.trim() === "";

/**
 * Group horizontal text items into rows (top → bottom) and cells with tabs.
 * A large horizontal gap becomes "\t" so downstream table parsing can split
 * columns reliably; a tiny gap becomes a space; tight kerning stays joined.
 */
export function reconstructPdfLines(items: readonly PdfTextItemLike[]): string {
  const rows: Row[] = [];
  for (const item of items) {
    if (!item || typeof item.str !== "string" || isWhitespace(item.str)) continue;
    const t = item.transform;
    if (!Array.isArray(t) || t.length < 6) continue;
    const a = Number(t[0]) || 0;
    const b = Number(t[1]) || 0;
    const d = Number(t[3]) || 0;
    const x = Number(t[4]) || 0;
    const y = Number(t[5]) || 0;
    const angle = Math.atan2(b, a);
    // Stamps/watermarks are often rotated a few degrees; skip them.
    if (Math.abs(angle) > 0.12) continue;
    const size = Math.hypot(a, b) || Math.abs(d) || Number(item.height) || 10;
    const width = Number.isFinite(Number(item.width)) ? Number(item.width) : item.str.length * size * 0.5;
    const glyph: Glyph = { text: item.str, x, end: x + Math.max(width, size * 0.25), size };
    const tolerance = Math.max(2.2, size * 0.35);
    let row = rows.find((candidate) => Math.abs(candidate.y - y) <= tolerance);
    if (!row) {
      row = { y, size, glyphs: [] };
      rows.push(row);
    }
    row.glyphs.push(glyph);
  }
  rows.sort((r1, r2) => r2.y - r1.y);

  const lines: string[] = [];
  for (const row of rows) {
    row.glyphs.sort((g1, g2) => g1.x - g2.x);
    let line = "";
    let previousEnd: number | null = null;
    let previousSize = row.size;
    for (const glyph of row.glyphs) {
      if (previousEnd !== null) {
        const gap = glyph.x - previousEnd;
        const wide = Math.max(10, previousSize * 1.35);
        if (gap > wide) line += "\t";
        else if (gap > Math.max(0.8, previousSize * 0.14)) line += " ";
      }
      line += glyph.text;
      previousEnd = Math.max(previousEnd ?? glyph.end, glyph.end);
      previousSize = glyph.size;
    }
    const trimmed = line.replace(/[ \t]+$/g, "").trim();
    if (trimmed) lines.push(trimmed);
  }
  return lines.join("\n");
}
