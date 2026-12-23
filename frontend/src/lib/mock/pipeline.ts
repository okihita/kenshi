// Browser-side port of the Go agent pipeline (parsing, classification,
// reconciliation, drafting). Used only by the mock backend so the demo works
// end-to-end without a server — same shapes, same rules, smaller code.
import type { Direction, JournalLine } from "../api";
import { ACCOUNTS } from "./catalog";

export interface ParsedItem {
  kind: "bank" | "doc";
  date: string; // YYYY-MM-DD
  description: string;
  counterparty: string;
  reference: string;
  amount: number; // positive rupiah (incl. PPN when stated)
  taxAmount: number;
  direction: Direction;
  raw: string;
}

export interface ParsedDocument {
  docKind: "bank_statement" | "invoice" | "sales_invoice" | "receipt";
  items: ParsedItem[];
}

export interface Suggestion {
  accountCode: string;
  label: string;
  confidence: number;
  reasoning: string;
  source: "rule";
}

export interface MatchCandidate {
  date: string;
  amount: number;
  direction: Direction;
  text: string;
  reference: string;
}

export interface Match {
  bankIndex: number;
  docIndex: number;
  score: number;
  dayGap: number;
}

export interface Draft {
  date: string;
  description: string;
  lines: JournalLine[];
  confidence: number;
  reasoning: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, januari: 1, feb: 2, february: 2, februari: 2, pebruari: 2,
  mar: 3, march: 3, maret: 3, apr: 4, april: 4, may: 5, mei: 5, jun: 6, june: 6, juni: 6,
  jul: 7, july: 7, juli: 7, aug: 8, august: 8, agu: 8, agt: 8, ags: 8, agustus: 8,
  sep: 9, sept: 9, september: 9, oct: 10, oktober: 10, okt: 10, nov: 11, november: 11,
  dec: 12, desember: 12, des: 12,
};

function fmtDate(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/** Accepts ISO, DD/MM/YYYY, "12 Okt 2026", "Oct 12, 2026". */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return fmtDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return fmtDate(Number(m[3]), Number(m[2]), Number(m[1]));
  m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase()];
    return mo ? fmtDate(Number(m[3]), mo, Number(m[1])) : null;
  }
  m = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) {
    const mo = MONTHS[m[1].toLowerCase()];
    return mo ? fmtDate(Number(m[3]), mo, Number(m[2])) : null;
  }
  return null;
}

/** "Rp 9.360.000,00" / "9,360,000" / "-350.000" → integer rupiah. */
export function parseAmount(input: string): number | null {
  const raw = input.trim();
  if (!raw) return null;
  let neg = false;
  // Typst/PDF and OCR often emit U+2212 / en-dash / em-dash instead of "-".
  let t = raw.replace(/[\u2212\u2013\u2014]/g, "-");
  if (t.startsWith("(") && t.endsWith(")")) {
    neg = true;
    t = t.slice(1, -1);
  }
  let up = t.toUpperCase().replace(/RP\.?|IDR|\s|\u00a0/g, "");
  if (up.endsWith(",-")) up = up.slice(0, -2);
  if (up.startsWith("-")) {
    neg = !neg;
    up = up.slice(1);
  }
  if (up.startsWith("+")) up = up.slice(1);
  if (!up || /[^0-9.,]/.test(up)) return null;

  const thousandsOrDecimal = (s: string, sep: string): string => {
    const parts = s.split(sep);
    if (parts.length >= 2) {
      let ok = parts[0].length >= 1 && parts[0].length <= 3;
      for (let i = 1; i < parts.length; i++) if (parts[i].length !== 3) ok = false;
      if (ok) return parts.join("");
    }
    return parts[0];
  };

  const lastDot = up.lastIndexOf(".");
  const lastComma = up.lastIndexOf(",");
  let intPart: string;
  if (lastDot >= 0 && lastComma >= 0) {
    intPart = lastComma > lastDot
      ? up.slice(0, lastComma).replace(/\./g, "")
      : up.slice(0, lastDot).replace(/,/g, "");
  } else if (lastDot >= 0) {
    intPart = thousandsOrDecimal(up, ".");
  } else if (lastComma >= 0) {
    intPart = thousandsOrDecimal(up, ",");
  } else {
    intPart = up;
  }
  if (!/^\d+$/.test(intPart)) return null;
  const n = Number(intPart);
  if (!Number.isSafeInteger(n)) return null;
  return neg ? -n : n;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const headerAliases = {
  date: ["tanggal", "tgl", "date", "transactiondate", "tanggaltransaksi", "postingdate", "valuta"],
  desc: ["keterangan", "uraian", "deskripsi", "description", "memo", "remarks", "remark", "narasi"],
  amount: ["mutasi", "amount", "jumlah", "nominal", "nilai", "value"],
  debit: ["debit", "debet", "keluar", "pengeluaran", "moneyout", "db"],
  credit: ["credit", "kredit", "masuk", "pemasukan", "moneyin", "cr"],
  direction: ["tipe", "type", "arah", "dk"],
  reference: ["referensi", "ref", "nomorreferensi", "noreferensi", "refno"],
};

function hasAlias(h: string, aliases: string[]): boolean {
  return aliases.includes(h);
}

interface BankCols {
  date: number;
  desc: number;
  amount: number;
  debit: number;
  credit: number;
  direction: number;
  reference: number;
}

function matchHeader(row: string[]): BankCols | null {
  const c: BankCols = { date: -1, desc: -1, amount: -1, debit: -1, credit: -1, direction: -1, reference: -1 };
  row.forEach((cell, i) => {
    const h = norm(cell);
    if (c.date < 0 && hasAlias(h, headerAliases.date)) c.date = i;
    else if (c.desc < 0 && hasAlias(h, headerAliases.desc)) c.desc = i;
    else if (c.amount < 0 && hasAlias(h, headerAliases.amount)) c.amount = i;
    else if (c.debit < 0 && hasAlias(h, headerAliases.debit)) c.debit = i;
    else if (c.credit < 0 && hasAlias(h, headerAliases.credit)) c.credit = i;
    else if (c.direction < 0 && hasAlias(h, headerAliases.direction)) c.direction = i;
    else if (c.reference < 0 && hasAlias(h, headerAliases.reference)) c.reference = i;
  });
  if (c.date < 0 || (c.amount < 0 && c.debit < 0 && c.credit < 0)) return null;
  return c;
}

function splitCSV(content: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

/** Like parseDate but finds the first date inside a longer string (PDF/OCR lines). */
export function findDateInText(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const direct = parseDate(raw);
  if (direct) return direct;
  const patterns = [
    /\b(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})\b/,
    /\b(\d{1,2}[-/.]\d{1,2}[-/.]\d{4})\b/,
    /\b(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/,
    /\b([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})\b/,
  ];
  for (const pattern of patterns) {
    const match = raw.match(pattern);
    if (match) {
      const date = parseDate(match[1]);
      if (date) return date;
    }
  }
  return null;
}

function cell(row: string[], i: number): string {
  return i >= 0 && i < row.length ? row[i].trim() : "";
}

function parseDirectionText(s: string): Direction | "" {
  const v = s.trim().toUpperCase();
  if (["DB", "D", "DR", "DEBIT", "DEBET", "OUT", "KELUAR", "PENGELUARAN"].includes(v)) return "out";
  if (["CR", "C", "CREDIT", "KREDIT", "IN", "MASUK", "PEMASUKAN"].includes(v)) return "in";
  return "";
}

function parseBankRow(row: string[], cols: BankCols, rawLine?: string): ParsedItem | null {
  const date = parseDate(cell(row, cols.date)) ?? findDateInText(cell(row, cols.date));
  if (!date) return null;
  const desc = cell(row, cols.desc);
  const ref = cell(row, cols.reference);
  let amount = 0;
  let direction: Direction | "" = "";
  if (cols.amount >= 0) {
    const v = parseAmount(cell(row, cols.amount));
    if (v !== null) {
      if (v < 0) {
        amount = -v;
        direction = "out";
      } else if (v > 0) {
        amount = v;
        direction = "in";
      }
    }
  } else {
    const dv = parseAmount(cell(row, cols.debit));
    const cv = parseAmount(cell(row, cols.credit));
    if (dv) {
      amount = Math.abs(dv);
      direction = "out";
    } else if (cv) {
      amount = Math.abs(cv);
      direction = "in";
    }
  }
  if (cols.direction >= 0) {
    const d = parseDirectionText(cell(row, cols.direction));
    if (d) direction = d;
  }
  if (!amount || !direction) return null;
  const raw = rawLine?.trim() || row.map((c) => c.trim()).filter(Boolean).join(" | ");
  return {
    kind: "bank",
    date,
    description: desc || raw,
    counterparty: "",
    reference: ref,
    amount,
    taxAmount: 0,
    direction,
    raw,
  };
}

function firstDataLine(content: string): string {
  return (
    content
      .replace(/\r/g, "")
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith("#") && !l.startsWith("//")) ?? ""
  );
}

function parseBankCSV(content: string): ParsedItem[] {
  const first = firstDataLine(content);
  const delim = (first.split(";").length - 1) > (first.split(",").length - 1) ? ";" : ",";
  const rows = splitCSV(content, delim);
  let headerIdx = -1;
  let cols: BankCols | null = null;
  for (let i = 0; i < rows.length && i < 40; i++) {
    const c = matchHeader(rows[i]);
    if (c) {
      headerIdx = i;
      cols = c;
      break;
    }
  }
  if (headerIdx < 0 || !cols) {
    throw new Error("Header mutasi bank tidak dikenali (butuh kolom tanggal dan nominal/debit/kredit).");
  }
  const items: ParsedItem[] = [];
  for (const row of rows.slice(headerIdx + 1)) {
    if (matchHeader(row)) continue;
    const it = parseBankRow(
      row,
      cols,
      row
        .map((c) => c.trim())
        .filter(Boolean)
        .join(" | "),
    );
    if (it) items.push(it);
  }
  if (items.length === 0) throw new Error("Tidak ada baris mutasi yang valid di dokumen.");
  return items;
}

/** Split a loose text table row (tabs, markdown pipes, semicolons or 2+ spaces). */
function tableCells(line: string): string[] | null {
  const t = line.trim();
  if (!t || t.startsWith("#") || t.startsWith("//")) return null;
  if (t.includes("\t")) {
    const cells = t.split(/\t+/).map((c) => c.trim());
    if (cells.some(Boolean) && cells.length >= 2) return cells;
  }
  if ((t.match(/\|/g) ?? []).length >= 2) {
    const cells = t
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());
    if (cells.length >= 2) return cells;
  }
  if (t.includes(";")) {
    const cells = splitCSV(t, ";")[0]?.map((c) => c.trim()) ?? [];
    if (cells.length >= 2) return cells;
  }
  if (/\s{2,}/.test(t)) {
    const cells = t.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
    if (cells.length >= 2) return cells;
  }
  return null;
}

/**
 * Find the richest bank table inside extracted PDF/DOCX/XLSX/OCR text,
 * independent of how the columns were rendered. Multiple sheets/sections are
 * considered; the table with the most valid transaction rows wins.
 */
function parseBankTableText(content: string): ParsedItem[] {
  const entries = content
    .replace(/\r/g, "")
    .split("\n")
    .map((line): { raw: string; cells: string[] | null; section: boolean } => {
      const t = line.trim();
      if (!t) return { raw: "", cells: null, section: false };
      if (t.startsWith("#") || t.startsWith("//")) return { raw: t, cells: null, section: true };
      return { raw: t, cells: tableCells(t), section: false };
    });

  let best: ParsedItem[] = [];
  for (let i = 0; i < entries.length; i++) {
    const header = entries[i];
    if (!header.cells) continue;
    const cols = matchHeader(header.cells);
    if (!cols) continue;
    const items: ParsedItem[] = [];
    for (let j = i + 1; j < entries.length; j++) {
      const next = entries[j];
      if (next.section) break;
      if (!next.cells) continue;
      const nextHeader = matchHeader(next.cells);
      if (nextHeader) {
        // A repeated header (multi-page statement) continues the same table;
        // a different header starts a new table.
        if (JSON.stringify(nextHeader) === JSON.stringify(cols)) continue;
        break;
      }
      const item = parseBankRow(next.cells, cols, next.raw);
      if (item) items.push(item);
    }
    if (items.length > best.length) best = items;
  }
  return best;
}

function parseTax(raw: string, total: number): number {
  if (!raw.trim()) return 0;
  const v = parseAmount(raw);
  if (v === null) throw new Error(`Nominal PPN "${raw}" tidak dikenali.`);
  const tax = Math.abs(v);
  if (tax >= total) throw new Error("Nominal PPN harus lebih kecil dari total dokumen.");
  return tax;
}

const KV = {
  date: ["tanggal", "tgl", "date", "invoicedate", "tanggalinvoice", "transactiondate"],
  total: ["total", "amount", "jumlah", "nominal", "harga", "nilai", "totaltagihan"],
  ppn: ["ppn", "tax", "pajak", "jumlahppn", "nominalppn", "ppnamount", "ppnrp", "taxamount"],
  vendor: ["vendor", "merchant", "supplier", "penjual", "toko", "namavendor", "namasupplier", "dari"],
  customer: ["customer", "pelanggan", "pembeli", "kepada", "buyer", "client", "namapelanggan"],
  desc: ["description", "deskripsi", "keterangan", "memo", "uraian", "rincian", "item", "produk"],
  ref: ["invoice", "invoiceno", "invoicenumber", "nofaktur", "nomorinvoice", "ref", "referensi", "noreferensi", "nonota", "nomortnota", "nomornota", "nota", "receiptno", "noreceipt"],
  type: ["type", "tipe", "jenis", "doctype", "jenisdokumen"],
  direction: ["direction", "arah"],
};

function pick(fields: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    const v = fields[k];
    if (v !== undefined && v.trim() !== "") return v.trim();
  }
  return "";
}

function docKindFromText(v: string): "" | "invoice" | "sales_invoice" | "receipt" {
  const s = v.toLowerCase();
  if (!s) return "";
  if (s.includes("sales") || s.includes("penjualan") || s.includes("jual")) return "sales_invoice";
  if (s.includes("receipt") || s.includes("struk") || s.includes("kwitansi") || s.includes("nota")) return "receipt";
  if (s.includes("invoice") || s.includes("tagihan") || s.includes("faktur") || s.includes("bill")) return "invoice";
  return "";
}

function parseKeyValue(filename: string, content: string): ParsedDocument {
  const fields: Record<string, string> = {};
  const rawLines = content.replace(/\r/g, "").split("\n");
  for (let i = 0; i < rawLines.length; i++) {
    const l = rawLines[i].trim();
    if (!l || l.startsWith("#") || l.startsWith("//")) continue;
    const m = l.match(/^([^:=;]+)[:=;](.*)$/);
    if (!m) continue;
    const key = norm(m[1]);
    let val = m[2].trim();
    if (!val) {
      // OCR/PDF often puts the value on the line below a label ("Kepada:").
      for (let j = i + 1; j < rawLines.length; j++) {
        const next = rawLines[j].trim();
        if (!next) continue;
        if (/^[^:=;]+[:=;]/.test(next)) break;
        val = next;
        break;
      }
    }
    if (key && val) fields[key] = val;
    // "PPN 11%: Rp 3.025.025" (common in OCR) should feed the same "ppn" field.
    const withoutPercent = norm(m[1].replace(/\d+(?:[.,]\d+)?\s*%/g, ""));
    if (withoutPercent && val && !(withoutPercent in fields)) fields[withoutPercent] = val;
  }
  if (Object.keys(fields).length === 0) {
    throw new Error("Format dokumen tidak dikenali. Gunakan CSV mutasi bank atau dokumen 'kunci: nilai'.");
  }
  const totalRaw = pick(fields, KV.total);
  if (!totalRaw) throw new Error("Dokumen tidak memiliki nominal (total/amount).");
  const date = parseDate(pick(fields, KV.date));
  if (!date) throw new Error("Tanggal dokumen tidak dikenali.");
  const totalParsed = parseAmount(totalRaw);
  if (totalParsed === null) throw new Error(`Nominal "${totalRaw}" tidak dikenali.`);
  const amount = Math.abs(totalParsed);
  if (!amount) throw new Error("Nominal dokumen nol.");
  const taxAmount = parseTax(pick(fields, KV.ppn), amount);
  const vendor = pick(fields, KV.vendor);
  const customer = pick(fields, KV.customer);
  let docKind = docKindFromText(pick(fields, KV.type));
  if (!docKind) {
    const head = content.split(/\r?\n/).slice(0, 12).join(" ").toLowerCase();
    if (/kwitansi|struk|receipt/.test(head)) docKind = "receipt";
    else if (/faktur\s+penjualan|sales\s+invoice/.test(head)) docKind = "sales_invoice";
  }
  if (!docKind) docKind = customer && !vendor ? "sales_invoice" : "invoice";
  let direction: Direction = docKind === "sales_invoice" ? "in" : "out";
  const dir = parseDirectionText(pick(fields, KV.direction));
  if (dir) direction = dir;
  const counterparty = docKind === "sales_invoice" ? customer || vendor : vendor || customer;
  let description = pick(fields, KV.desc);
  if (!description) {
    const productLine = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(
        (line) =>
          /(?:pembelian|penjualan|paket|jasa|sewa|bahan|barang|produk|\d+\s*(?:kg|pcs|unit|liter|botol|buah))/i.test(line) &&
          !/(?:total|subtotal|ppn|tanggal|tgl|invoice|faktur|tagihan|vendor|customer|kepada|npwp|rekening|kasir|shift|meja|toko|^struk\b|^nota\b|^kwitansi\b)/i.test(
            line,
          ),
      );
    if (productLine) description = stripTrailingAmount(productLine);
  }
  if (!description) {
    description =
      docKind === "sales_invoice"
        ? `Penjualan kepada ${counterparty || filename}`
        : `Pembelian dari ${counterparty || filename}`;
  }
  const reference = pick(fields, KV.ref);
  return {
    docKind,
    items: [{
      kind: "doc", date, description, counterparty, reference, amount, taxAmount, direction, raw: content.trim(),
    }],
  };
}

// ----------------------------------------------------- freeform text fields
// PDF/DOCX/OCR text often omits the strict "key: value" shape: labels have no
// separator, values sit beside or below them, and dates/amounts are embedded in
// sentences. These helpers stay deterministic and conservative: when a date or
// total cannot be found the document is rejected instead of guessing a number.

const RE_TOTAL_PRIMARY =
  /\b(?:grand\s*total|total\s*(?:tagihan|bayar|harga|amount)?)\b/i;
const RE_TOTAL_FALLBACK = /\b(?:jumlah\s*(?:tagihan|bayar)?|amount|nominal|nilai)\b/i;
const RE_DUE_LINE = /jatuh\s*tempo|\bdue\b|\btempo\b/i;
const RE_TOTAL_EXCLUDE = /^(?:ppn|pajak|tax|vat)\b|^total\s+(?:ppn|pajak|tax|vat)\b/i;
const LABEL_ONLY_CELL =
  /^(?:tanggal(?:\s+invoice)?|tgl\.?|date|invoice(?:\s*no\.?)?|no\.?\s*(?:invoice|faktur|nota|rekening|dokumen)|faktur(?:\s*no\.?)?|vendor|supplier|penjual|dari|kepada|customer|pelanggan|pembeli|deskripsi|keterangan|uraian|rincian|item|produk|total(?:\s+(?:tagihan|bayar|harga))?|jumlah(?:\s+(?:tagihan|bayar))?|subtotal|dpp|ppn|pajak|tax|vat|jatuh\s+tempo|tempo|kasir|shift|meja|toko|type|tipe|jenis(?:\s+dokumen)?|ref(?:erensi)?|no\.?\s*nota)(?:\s*[:=;])?$/i;

function freeformLines(content: string): string[] {
  const rows = content
    .replace(/\r/g, "")
    .split("\n")
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((raw) =>
      raw.includes("\t")
        ? raw
            .split(/\t+/)
            .map((cell) => cell.trim().replace(/\s+/g, " "))
            .filter(Boolean)
        : [raw.replace(/\s+/g, " ")],
    );

  const lines: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i];
    const next = rows[i + 1];
    // A row of label-only cells followed by a same-width row of values is a
    // two-column invoice layout ("Kepada\tDari" / "PT …\tUD …"); pair columns
    // back into "Label: value" logical lines.
    if (
      cells.length > 1 &&
      next &&
      next.length === cells.length &&
      cells.every((cell) => LABEL_ONLY_CELL.test(cell)) &&
      next.every(Boolean)
    ) {
      for (let j = 0; j < cells.length; j++) {
        lines.push(`${cells[j].replace(/\s*[:=;]\s*$/, "")}: ${next[j]}`);
      }
      i++;
      continue;
    }
    for (const cell of cells) {
      if (cell.startsWith("#") || cell.startsWith("//")) continue;
      lines.push(cell);
    }
  }
  return lines;
}

function looksLikeFieldLabel(line: string): boolean {
  return (
    /^[A-Za-z][A-Za-z0-9 .()/_-]{0,32}\s*[:=;]/.test(line) ||
    /^(?:total|subtotal|dpp|ppn|pajak|tanggal|tgl|invoice|faktur|vendor|customer|kepada|dari|deskripsi|keterangan|jumlah|amount|nominal|type|tipe|jenis|ref|referensi)\b/i.test(
      line,
    ) ||
    /^no\.?\s+(?:invoice|faktur|nota|ref(?:erensi)?|dokumen)\b/i.test(line)
  );
}

/** Remove a trailing "Rp 9.900.000" (and stray ":" / punctuation) OCR/table rows append to product cells. */
function stripTrailingAmount(line: string): string {
  return line
    .replace(/\s+(?:Rp\.?\s*)?\(?-?\d[\d.,]*(?:\s*,-)?\)?\s*$/i, "")
    .replace(/[\s:;–—|]+$/, "")
    .trim();
}

/** Text after a field label at the start of a logical line (same line or next line). */
function fieldValue(lines: string[], label: RegExp, exclude: RegExp[] = []): string {
  const re = new RegExp(`^[^A-Za-z0-9]*(?:${label.source})`, label.flags.replace("g", ""));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (exclude.some((ex) => ex.test(line))) continue;
    const match = line.match(re);
    if (!match) continue;
    let rest = line.slice((match.index ?? 0) + match[0].length);
    rest = rest.replace(/^[\s:;=.\-–—|]+/, "").trim();
    if (rest) return rest;
    const next = lines[i + 1];
    if (next && !looksLikeFieldLabel(next)) return next;
  }
  return "";
}

/** First plausible money amount inside a longer line (skips percentages/years). */
function findAmountIn(text: string): number | null {
  const s = text.trim();
  if (!s) return null;
  const direct = parseAmount(s);
  if (direct !== null) return direct;
  const re = /(?:Rp\.?\s*)?\(?-?\d[\d.,]*(?:\s*,-)?\)?/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(s))) {
    const raw = match[0].replace(/[.,]+$/, "");
    if (!/\d/.test(raw)) continue;
    const after = s.slice(match.index + match[0].length, match.index + match[0].length + 2);
    if (/^\s*%/.test(after)) continue;
    const hasCurrency = /rp/i.test(raw);
    const digits = raw.replace(/[^0-9]/g, "");
    if (!hasCurrency && !raw.includes(",") && !raw.includes(".") && /^(19|20)\d{2}$/.test(digits)) continue;
    const value = parseAmount(raw);
    if (value !== null) return value;
  }
  return null;
}

function labeledAmount(lines: string[], label: RegExp, exclude: RegExp[] = []): number | null {
  const re = new RegExp(`^[^A-Za-z0-9]*(?:${label.source})`, label.flags.replace("g", ""));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (exclude.some((ex) => ex.test(line))) continue;
    if (!re.test(line)) continue;
    const sameLine = findAmountIn(line);
    if (sameLine !== null) return sameLine;
    // PDF tables often split "Total tagihan  Rp  10.050.000" over adjacent
    // rows; scan a few non-label lines ahead until the amount appears.
    for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
      const next = lines[j];
      if (looksLikeFieldLabel(next)) break;
      const nextLine = findAmountIn(next);
      if (nextLine !== null) return nextLine;
    }
  }
  return null;
}

function pickInvoiceReference(lines: string[], content: string): string {
  const prefixed = content.match(
    /\b((?:INV|FAK|FKT|BILL|NOTA|TRX|PO|SO)[-_/]?[A-Z0-9][A-Z0-9._/-]*\d[A-Z0-9._/-]*)\b/i,
  );
  if (prefixed) return prefixed[1].replace(/[.,;:]+$/, "");
  for (const line of lines) {
    if (!/\b(?:invoice|faktur|nota|receipt|ref(?:erensi)?|nomor|no\.?)\b/i.test(line)) continue;
    if (/\b(?:total|tanggal|tgl|jumlah|ppn|pajak)\b/i.test(line)) continue;
    const rest = line
      .replace(/^.*?\b(?:invoice|faktur|nota|receipt|ref(?:erensi)?|nomor|no\.?)\b\s*(?:no\.?|number|#)?/i, "")
      .replace(/^[\s:;=.\-–—|]+/, "")
      .trim();
    for (const token of rest.split(/[\s·•|,;]+/)) {
      const clean = token.replace(/[.:;)]+$/, "");
      if (clean.length < 3 || !/[A-Za-z0-9]/.test(clean)) continue;
      if (!/\d/.test(clean)) continue;
      if (/^(19|20)\d{2}$/.test(clean)) continue;
      return clean;
    }
  }
  return "";
}

function orgFromLines(lines: string[]): string {
  for (const line of lines.slice(0, 18)) {
    if (/(?:total|ppn|tanggal|tgl|invoice|faktur|tagihan|lunas|tempo|rekening|npwp)/i.test(line)) continue;
    const match = line.match(/\b(?:PT|CV|UD|Toko|Koperasi|Perusahaan)\b[\w&.,' -]{2,60}/i);
    if (match) return match[0].trim().replace(/[,;:]+$/, "");
  }
  return "";
}

function parseFreeformDocument(filename: string, content: string): ParsedDocument | null {
  const lines = freeformLines(content);
  if (lines.length === 0) return null;

  const dateText = fieldValue(
    lines,
    /\b(?:tanggal|tgl|date)\b\.?(?:\s*(?:invoice|faktur|transaksi))?/i,
    [RE_DUE_LINE],
  );
  let date = dateText ? findDateInText(dateText) : null;
  if (!date) {
    for (const line of lines) {
      if (RE_DUE_LINE.test(line)) continue;
      date = findDateInText(line);
      if (date) break;
    }
  }

  const totalSigned =
    labeledAmount(lines, RE_TOTAL_PRIMARY, [RE_TOTAL_EXCLUDE]) ??
    labeledAmount(lines, RE_TOTAL_FALLBACK, [RE_TOTAL_EXCLUDE]);
  if (!date || totalSigned === null || totalSigned === 0) return null;
  const amount = Math.abs(totalSigned);

  let taxAmount = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/\b(?:ppn|pajak|tax|vat)\b/i.test(line)) continue;
    if (/termasuk\s+ppn|incl(?:uding)?\s+(?:ppn|tax)|sudah\s+termasuk/i.test(line)) continue;
    if (/\btotal\b/i.test(line) && /\b(?:ppn|pajak|tax|vat)\b/i.test(line)) continue;
    let candidate = findAmountIn(line);
    if (candidate === null) {
      const next = lines[i + 1];
      if (next && !looksLikeFieldLabel(next)) candidate = findAmountIn(next);
    }
    if (candidate === null) continue;
    const tax = Math.abs(candidate);
    if (tax === 0 || tax === amount) continue;
    taxAmount = parseTax(String(tax), amount);
    break;
  }

  const explicitType = fieldValue(lines, /\b(?:type|tipe|jenis(?:\s+dokumen)?|dokumen)\b/i);
  let docKind = docKindFromText(explicitType);
  if (!docKind) {
    const head = lines.slice(0, 14).join("\n");
    if (/faktur\s+penjualan|sales\s+invoice|invoice\s+penjualan/i.test(head)) docKind = "sales_invoice";
    else if (/kwitansi|struk|receipt/i.test(head)) docKind = "receipt";
    else if (/faktur|invoice|tagihan|bill/i.test(head)) docKind = "invoice";
  }

  const vendor = fieldValue(
    lines,
    /\b(?:vendor|supplier|penjual|merchant|toko|diterbitkan\s+oleh|dari)\b/i,
    [/\btotal\b/i, /\btanggal\b/i, /\binvoice\b/i],
  );
  const customer = fieldValue(
    lines,
    /\b(?:customer|pelanggan|pembeli|kepada|buyer|client|ditagihkan\s+kepada)\b/i,
    [/\btotal\b/i, /\btanggal\b/i, /\binvoice\b/i],
  );
  if (!docKind) docKind = customer && !vendor ? "sales_invoice" : "invoice";
  const fallbackOrg = !vendor && !customer ? orgFromLines(lines) : "";
  const effectiveCustomer = customer || (docKind === "sales_invoice" ? fallbackOrg : "");
  const effectiveVendor = vendor || (docKind !== "sales_invoice" ? fallbackOrg : "");

  let direction: Direction = docKind === "sales_invoice" ? "in" : "out";
  const explicitDir = parseDirectionText(fieldValue(lines, /\b(?:direction|arah)\b/i));
  if (explicitDir) direction = explicitDir;

  const counterparty =
    docKind === "sales_invoice"
      ? effectiveCustomer || effectiveVendor
      : effectiveVendor || effectiveCustomer;
  const fallbackDescription =
    docKind === "sales_invoice"
      ? `Penjualan kepada ${counterparty || filename}`
      : `Pembelian dari ${counterparty || filename}`;
  let description = fieldValue(
    lines,
    /\b(?:deskripsi|keterangan|uraian|rincian|item|produk|untuk(?:\s+pembayaran)?)\b/i,
    [/\btotal\b/i, /\btanggal\b/i, /\bppn\b/i],
  );
  if (!description) {
    const productLine = lines.find(
      (line) =>
        /(?:pembelian|penjualan|paket|jasa|sewa|bahan|barang|produk|\d+\s*(?:kg|pcs|unit|liter|botol|buah))/i.test(line) &&
        !/(?:total|ppn|tanggal|tgl|invoice|faktur|tagihan|vendor|customer|kepada|npwp|rekening|^struk\b|^nota\b|^kwitansi\b)/i.test(line),
    );
    if (productLine) description = stripTrailingAmount(productLine);
  }
  const reference = pickInvoiceReference(lines, content);

  return {
    docKind,
    items: [
      {
        kind: "doc",
        date,
        description: description || fallbackDescription,
        counterparty,
        reference,
        amount,
        taxAmount,
        direction,
        raw: content.trim(),
      },
    ],
  };
}

function parseJSONDoc(content: string): ParsedDocument {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    throw new Error("JSON tidak valid.");
  }
  const list: Array<Record<string, unknown>> = [];
  if (Array.isArray(raw)) {
    for (const e of raw) if (e && typeof e === "object") list.push(e as Record<string, unknown>);
  } else if (raw && typeof raw === "object") {
    list.push(raw as Record<string, unknown>);
  }
  if (list.length === 0) throw new Error("JSON tidak berisi dokumen.");
  const val = (o: Record<string, unknown>, keys: string[]): string => {
    for (const k of keys) {
      const v = o[k];
      if (typeof v === "string" && v.trim() !== "") return v.trim();
      if (typeof v === "number") return String(v);
    }
    return "";
  };
  let docKind: ParsedDocument["docKind"] = "invoice";
  const items: ParsedItem[] = [];
  list.forEach((o, i) => {
    const date = parseDate(val(o, ["date", "tanggal", "tgl", "transaction_date", "invoice_date"]));
    if (!date) throw new Error(`Objek ${i + 1}: tanggal tidak dikenali.`);
    const amountParsed = parseAmount(val(o, ["amount", "total", "jumlah", "nominal", "nilai"]));
    if (amountParsed === null) throw new Error(`Objek ${i + 1}: nominal tidak dikenali.`);
    const amount = Math.abs(amountParsed);
    if (!amount) throw new Error(`Objek ${i + 1}: nominal nol.`);
    const taxAmount = parseTax(val(o, ["ppn", "tax", "pajak", "tax_amount", "jumlah_ppn"]), amount);
    const vendor = val(o, ["vendor", "merchant", "supplier", "penjual", "toko"]);
    const customer = val(o, ["customer", "pelanggan", "pembeli", "kepada", "buyer", "client"]);
    let kind = docKindFromText(val(o, ["type", "tipe", "jenis", "doc_type", "kind"]));
    if (!kind) kind = customer && !vendor ? "sales_invoice" : "invoice";
    let direction: Direction = kind === "sales_invoice" ? "in" : "out";
    const dir = parseDirectionText(val(o, ["direction", "arah"]));
    if (dir) direction = dir;
    const counterparty = val(o, ["counterparty"]) || (kind === "sales_invoice" ? customer : vendor) || customer;
    const description = val(o, ["description", "deskripsi", "keterangan", "memo", "uraian", "item"]) || `Transaksi ${counterparty || "tanpa nama"}`;
    const reference = val(o, ["reference", "invoice_no", "invoice", "no_faktur", "ref", "referensi"]);
    if (i === 0) docKind = kind;
    else if (docKind !== kind) docKind = "invoice";
    items.push({
      kind: "doc", date, description, counterparty, reference, amount, taxAmount, direction,
      raw: JSON.stringify(o),
    });
  });
  return { docKind, items };
}

/** Parse a pasted/uploaded document (or extracted PDF/DOCX/XLSX/OCR text). Throws Error with a friendly message. */
export function parseDocument(filename: string, contentInput: string): ParsedDocument {
  // Legacy .doc parsers emit CR-only paragraph breaks; normalize all line
  // endings before any parser sees the text.
  const content = contentInput.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const trimmed = content.trim();
  if (!trimmed) throw new Error("Dokumen kosong.");
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (ext === "json" || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return parseJSONDoc(trimmed);
  }
  const first = firstDataLine(trimmed);
  const before = trimmed.split("\n").filter((l) => l.trim() !== "");
  if (ext === "csv") {
    return { docKind: "bank_statement", items: parseBankCSV(trimmed) };
  }
  if ((first.includes(",") || first.includes(";")) && before.length > 1) {
    const delim = (first.split(";").length - 1) > (first.split(",").length - 1) ? ";" : ",";
    if (matchHeader(splitCSV(first, delim)[0])) {
      return { docKind: "bank_statement", items: parseBankCSV(trimmed) };
    }
  }
  // Loose tables from PDF/DOCX/XLSX/OCR text (tabs, markdown pipes, semicolons
  // under sheet headings, or gap-aligned columns).
  const looseBank = parseBankTableText(trimmed);
  if (looseBank.length > 0) {
    return { docKind: "bank_statement", items: looseBank };
  }
  let kvError: unknown = null;
  try {
    return parseKeyValue(filename, content);
  } catch (e) {
    kvError = e;
  }
  const freeform = parseFreeformDocument(filename, content);
  if (freeform) return freeform;
  if (kvError instanceof Error) throw kvError;
  throw new Error("Format dokumen tidak dikenali. Gunakan CSV mutasi bank atau dokumen dengan tanggal dan total.");
}

// --------------------------------------------------------------- classify

interface Rule {
  account: string;
  keywords: string[];
  confidence: number;
}

const outRules: Rule[] = [
  { account: "6-2000", keywords: ["gaji", "payroll", "upah", "thr", "tunjangan", "bonus karyawan"], confidence: 0.97 },
  { account: "5-1000", keywords: ["biji kopi", "green bean", "kopi", "susu", "bahan baku", "bahan", "sirup", "gula", "es batu", "matcha", "coklat", "cokelat"], confidence: 0.93 },
  { account: "6-6000", keywords: ["kemasan", "packaging", "cup", "gelas", "sedotan", "kardus", "label", "stiker", "tisu", "kantong"], confidence: 0.92 },
  { account: "6-1000", keywords: ["sewa", "rent", "ruko"], confidence: 0.96 },
  { account: "6-3000", keywords: ["listrik", "pln", "token", "internet", "indihome", "wifi", "telkom", "pulsa", "kuota"], confidence: 0.95 },
  { account: "6-4000", keywords: ["iklan", "ads", "promosi", "marketing", "brosur", "sponsor", "endorse"], confidence: 0.92 },
  { account: "6-5000", keywords: ["ojek", "ojol", "grab", "gojek", "bensin", "pertamax", "pertalite", "kurir", "pengiriman", "parkir", "tol", "transport", "ekspedisi", "grabexpress"], confidence: 0.9 },
  { account: "6-7000", keywords: ["servis", "service", "perbaikan", "maintenance", "reparasi", "tukang", "peralatan", "mesin"], confidence: 0.88 },
  { account: "6-8000", keywords: ["biaya admin", "admin bank", "biaya administrasi", "administrasi bank", "biaya bulanan", "bunga pinjaman", "materai"], confidence: 0.9 },
  { account: "6-8100", keywords: ["pajak", "ppn", "pph", "retribusi", "pbb"], confidence: 0.9 },
];

const inRules: Rule[] = [
  { account: "4-1000", keywords: ["gofood", "grabfood", "grab food", "shopeefood", "shopee food", "qris", "settlement", "penjualan", "omzet", "sales", "setoran", "tiktok shop"], confidence: 0.93 },
  { account: "4-1000", keywords: ["transfer masuk", "dana masuk", "penerimaan"], confidence: 0.87 },
  { account: "4-9000", keywords: ["bunga", "jasa giro", "refund", "cashback", "pengembalian dana"], confidence: 0.85 },
];

const labelOf = (code: string) => ACCOUNTS.find((a) => a.code === code)?.name ?? code;

function suggestionFor(account: string, confidence: number, reasoning: string): Suggestion {
  return { accountCode: account, label: labelOf(account), confidence, reasoning, source: "rule" };
}

export function classify(direction: Direction, text: string): Suggestion {
  const hay = text.toLowerCase();
  if (direction === "in") {
    for (const r of inRules) {
      for (const kw of r.keywords) {
        if (hay.includes(kw)) {
          return suggestionFor(r.account, r.confidence, `Kata kunci "${kw}" cocok dengan kategori ${labelOf(r.account)}.`);
        }
      }
    }
    return suggestionFor("4-9000", 0.55, "Pemasukan belum dapat dikategorikan; perlu ditinjau.");
  }
  for (const r of outRules) {
    for (const kw of r.keywords) {
      if (hay.includes(kw)) {
        return suggestionFor(r.account, r.confidence, `Kata kunci "${kw}" cocok dengan kategori ${labelOf(r.account)}.`);
      }
    }
  }
  return suggestionFor("6-9000", 0.55, "Belum ada kata kunci yang cukup kuat; perlu ditinjau.");
}

export function classifySalesInvoice(): Suggestion {
  return suggestionFor("4-1000", 0.93, "Faktur penjualan kepada pelanggan.");
}

// ------------------------------------------------------------------ match

const STOP_TOKENS = new Set([
  "pt", "cv", "ud", "tbk", "perseroan", "terbatas", "transfer", "trf", "dari", "ke", "kepada", "untuk",
  "pembayaran", "bayar", "masuk", "keluar", "bank", "bca", "indonesia", "dan", "the", "of", "and", "inv",
  "invoice", "faktur", "nomor", "no", "atas", "nama", "dengan",
]);

function tokenize(s: string): Set<string> {
  const out = new Set<string>();
  for (const t of s.toLowerCase().split(/[^a-z0-9]+/)) {
    if (t.length < 3) continue;
    if (STOP_TOKENS.has(t)) continue;
    out.add(t);
  }
  return out;
}

function overlapCount(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return n;
}

function dayGap(a: string, b: string): number | null {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return null;
  return Math.round(Math.abs(ta - tb) / 86_400_000);
}

export function matchInvoices(banks: MatchCandidate[], docs: MatchCandidate[], maxDays = 7): Match[] {
  const pairs: Match[] = [];
  banks.forEach((b, bi) => {
    if (!b.direction) return;
    const bt = tokenize(b.text);
    docs.forEach((d, di) => {
      if (d.direction !== b.direction || d.amount !== b.amount || b.amount <= 0) return;
      const gap = dayGap(b.date, d.date);
      if (gap === null || gap > maxDays) return;
      const overlap = overlapCount(bt, tokenize(d.text));
      const refOverlap = d.reference ? overlapCount(bt, tokenize(d.reference)) : 0;
      if (overlap === 0 && refOverlap === 0) return;
      const score = overlap + 2 * refOverlap + (1 - gap / (maxDays + 1)) * 0.5;
      pairs.push({ bankIndex: bi, docIndex: di, score, dayGap: gap });
    });
  });
  pairs.sort((a, b) => b.score - a.score || a.dayGap - b.dayGap || a.bankIndex - b.bankIndex || a.docIndex - b.docIndex);
  const usedBank = new Set<number>();
  const usedDoc = new Set<number>();
  const out: Match[] = [];
  for (const p of pairs) {
    if (usedBank.has(p.bankIndex) || usedDoc.has(p.docIndex)) continue;
    usedBank.add(p.bankIndex);
    usedDoc.add(p.docIndex);
    out.push(p);
  }
  return out;
}

function rupiah(n: number): string {
  const neg = n < 0;
  const s = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}Rp${s}`;
}

export function matchNote(reference: string, counterparty: string, gap: number): string {
  let label = counterparty.trim();
  if (reference && label) label = `${reference} · ${label}`;
  else if (reference) label = reference;
  return `${label} · selisih ${gap} hari`;
}

export function buildBankDraft(input: {
  item: ParsedItem;
  suggestion: Suggestion;
  matchedDescription?: string;
  matchNote?: string;
  matchedTax?: number;
}): Draft {
  const { item, suggestion } = input;
  if (item.amount <= 0) throw new Error("Nominal transaksi harus positif.");
  const desc = input.matchedDescription || item.description;
  let conf = suggestion.confidence;
  let reasoning = suggestion.reasoning;
  if (input.matchNote) {
    conf = Math.max(conf, 0.97);
    reasoning = `${reasoning} Dicocokkan dengan ${input.matchNote} (nominal sama).`.trim();
  }
  const tax = input.matchedTax ?? 0;
  const lines: JournalLine[] = [];
  if (tax > 0 && tax < item.amount) {
    const base = item.amount - tax;
    if (item.direction === "in") {
      lines.push(
        { account_code: "1-1100", debit: item.amount, credit: 0, memo: desc },
        { account_code: suggestion.accountCode, debit: 0, credit: base, memo: desc },
        { account_code: "2-2000", debit: 0, credit: tax, memo: `PPN Keluaran · ${desc}` },
      );
      reasoning += ` Dokumen mencantumkan PPN ${rupiah(tax)} yang dipisahkan sebagai PPN Keluaran (2-2000).`;
    } else {
      lines.push(
        { account_code: suggestion.accountCode, debit: base, credit: 0, memo: desc },
        { account_code: "1-1400", debit: tax, credit: 0, memo: `PPN Masukan · ${desc}` },
        { account_code: "1-1100", debit: 0, credit: item.amount, memo: desc },
      );
      reasoning += ` Dokumen mencantumkan PPN ${rupiah(tax)} yang dipisahkan sebagai PPN Masukan (1-1400).`;
    }
  } else if (item.direction === "in") {
    lines.push(
      { account_code: "1-1100", debit: item.amount, credit: 0, memo: desc },
      { account_code: suggestion.accountCode, debit: 0, credit: item.amount, memo: desc },
    );
  } else {
    lines.push(
      { account_code: suggestion.accountCode, debit: item.amount, credit: 0, memo: desc },
      { account_code: "1-1100", debit: 0, credit: item.amount, memo: desc },
    );
  }
  return { date: item.date, description: desc, lines, confidence: conf, reasoning: reasoning.trim() };
}

export function buildStandaloneDraft(input: { item: ParsedItem; suggestion: Suggestion }): Draft {
  const { item, suggestion } = input;
  if (item.amount <= 0) throw new Error("Nominal dokumen harus positif.");
  const desc = item.description;
  const conf = Math.min(suggestion.confidence * 0.95, 0.88);
  let reasoning = `${suggestion.reasoning} Dokumen belum cocok dengan mutasi bank; dibuat draf akrual.`.trim();
  const tax = item.taxAmount;
  const lines: JournalLine[] = [];
  if (tax > 0 && tax < item.amount) {
    const base = item.amount - tax;
    if (item.direction === "in") {
      lines.push(
        { account_code: "1-1200", debit: item.amount, credit: 0, memo: desc },
        { account_code: suggestion.accountCode, debit: 0, credit: base, memo: desc },
        { account_code: "2-2000", debit: 0, credit: tax, memo: `PPN Keluaran · ${desc}` },
      );
      reasoning += ` PPN ${rupiah(tax)} dipisahkan sebagai PPN Keluaran (2-2000).`;
    } else {
      lines.push(
        { account_code: suggestion.accountCode, debit: base, credit: 0, memo: desc },
        { account_code: "1-1400", debit: tax, credit: 0, memo: `PPN Masukan · ${desc}` },
        { account_code: "2-1000", debit: 0, credit: item.amount, memo: desc },
      );
      reasoning += ` PPN ${rupiah(tax)} dipisahkan sebagai PPN Masukan (1-1400).`;
    }
  } else if (item.direction === "in") {
    lines.push(
      { account_code: "1-1200", debit: item.amount, credit: 0, memo: desc },
      { account_code: suggestion.accountCode, debit: 0, credit: item.amount, memo: desc },
    );
  } else {
    lines.push(
      { account_code: suggestion.accountCode, debit: item.amount, credit: 0, memo: desc },
      { account_code: "2-1000", debit: 0, credit: item.amount, memo: desc },
    );
  }
  return { date: item.date, description: desc, lines, confidence: conf, reasoning: reasoning.trim() };
}
