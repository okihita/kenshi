// Shared pure helpers for the "Tanya buku" assistant: page-context labels,
// suggestion chips, read-only guardrails, deep-link actions and the scope
// line. No React, no fetch — exercised directly by the node tests.
import type { AskAction, AskContext } from "./api";

export const DEFAULT_SUGGESTIONS: string[] = [
  "Kenapa margin bulan terakhir berubah?",
  "Ke mana uang pergi bulan ini?",
  "Berapa laba bersih bulan ini?",
  "Berapa saldo kas dan bank?",
];

const ROUTE_LABELS: Record<string, string> = {
  "/": "Ringkasan",
  "/box": "AI Box",
  "/review": "Persetujuan",
  "/ledger": "Buku besar",
  "/ask": "Tanya buku",
  "/audit": "Jejak audit",
  "/laporan": "Laporan keuangan",
  "/kepatuhan": "Kepatuhan",
  "/kepatuhan/tutup": "Tutup periode",
  "/transisi": "Transisi SAK EP",
  "/settings": "Pengaturan",
  "/roadmap": "Peta jalan",
};

const TAB_LABELS: Record<string, Record<string, string>> = {
  "/ledger": { pl: "Laba rugi", tb: "Neraca saldo", ledger: "Buku besar", tax: "PPN" },
  "/laporan": {
    profit_loss: "Laba rugi",
    financial_position: "Posisi keuangan",
    equity: "Perubahan ekuitas",
    cash_flow: "Arus kas",
    tax: "Rekonsiliasi fiskal",
  },
  "/kepatuhan": { ringkasan: "Ringkasan", catatan: "Catatan", kebijakan: "Kebijakan", pemetaan: "Pemetaan" },
};

function normalizePath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  const trimmed = pathname.replace(/\/+$/, "") || "/";
  return trimmed;
}

export function routeLabelForPath(pathname: string): string {
  return ROUTE_LABELS[normalizePath(pathname)] ?? "Halaman ini";
}

/**
 * The collapsed right-edge "Tanya buku" rail is shown on every desktop route
 * except /ask, where the full-page thread is already on screen.
 */
export function railVisibleForPath(pathname: string): boolean {
  return normalizePath(pathname) !== "/ask";
}

export function contextLabelForContext(context?: AskContext | null): string {
  const route = normalizePath(context?.route ?? "/");
  const base = context?.route_label?.trim() || routeLabelForPath(route);
  const tab = context?.tab ? TAB_LABELS[route]?.[context.tab] : undefined;
  return tab ? `${base} · ${tab}` : base;
}

/**
 * Suggestion chips for the current page. Every chip maps to an intent the
 * deterministic /api/ask engine already answers, so a suggestion never fails
 * with "belum ada" on the seeded demo data.
 */
export function suggestionsForContext(context?: AskContext | null): string[] {
  const route = normalizePath(context?.route ?? "/");
  switch (route) {
    case "/box":
    case "/review":
      return [
        "Berapa draf yang menunggu persetujuan?",
        "Berapa laba bersih bulan ini?",
        "Berapa saldo kas dan bank?",
      ];
    case "/ledger":
      switch (context?.tab) {
        case "tb":
          return ["Berapa saldo kas dan bank?", "Berapa utang dan piutang?", "Berapa draf yang menunggu persetujuan?"];
        case "ledger":
          return ["Berapa utang dan piutang?", "Berapa saldo kas dan bank?", "Berapa draf yang menunggu persetujuan?"];
        case "tax":
          return ["Berapa pajak bulan ini?", "Berapa saldo kas dan bank?", "Berapa draf yang menunggu persetujuan?"];
        default:
          return [
            "Kenapa margin bulan terakhir berubah?",
            "Ke mana uang pergi bulan ini?",
            "Berapa laba bersih bulan ini?",
            "Berapa draf yang menunggu persetujuan?",
          ];
      }
    case "/laporan":
      return ["Berapa laba bersih bulan ini?", "Berapa pajak bulan ini?", "Berapa saldo kas dan bank?"];
    case "/kepatuhan":
    case "/kepatuhan/tutup":
      return ["Berapa pajak bulan ini?", "Berapa draf yang menunggu persetujuan?", "Berapa laba bersih bulan ini?"];
    default:
      return DEFAULT_SUGGESTIONS;
  }
}

export interface GuardAnswer {
  intent: "guard_action" | "guard_scope";
  answer: string;
  actions: AskAction[];
}

const ACTION_VERBS =
  "buat|buatkan|membuat|tambah|tambahin|tambahkan|menambah|menambahkan|masukkan|memasukkan|input|unggah|upload|mengunggah|posting|memposting|postingkan|setujui|menyetujui|setujukan|approve|tolak|menolak|reject|batalkan|membatalkan|reverse|hapus|menghapus|delete|ubah|mengubah|ganti|mengganti|jalankan|menjalankan|reset|mereset|tutup|menutup|kunci|mengunci|close";

const IMPERATIVE_RE = new RegExp(
  `^(tolong|silakan|silahkan|coba|mohon|segera|langsung)?\\s*(kamu\\s+)?(${ACTION_VERBS})\\b`,
  "i",
);

const REQUEST_RE = new RegExp(
  `\\b(bisa|bisakah|boleh|dapat|mau|ingin|hendak|pingin|pengen)\\b[^.?!\\n]*\\b(${ACTION_VERBS})\\b`,
  "i",
);

const OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  /\bcaption\b/i,
  /\binstagram\b/i,
  /\bpuisi\b/i,
  /\bpantun\b/i,
  /\bsajak\b/i,
  /\bresep\b/i,
  /\bmasakan\b/i,
  /\bcuaca\b/i,
  /\bberita\b/i,
  /\bterjemah(kan)?\b/i,
  /\blagu\b/i,
  /\blirik\b/i,
  /\blelucon\b/i,
  /\bcurhat\b/i,
  /\bcoding\b/i,
  /\bpython\b/i,
  /\bjavascript\b/i,
  /\bpolitik\b/i,
  /\bolahraga\b/i,
  /\bfilm\b/i,
  /\bgame\b/i,
  /\bkripto\b/i,
  /\bbitcoin\b/i,
  /\bcrypto\b/i,
];

const GUARD_ACTION_ANSWER =
  "Saya hanya membaca buku besar — saya tidak bisa membuat, mengubah, menyetujui, menolak, membatalkan, atau memposting jurnal. Gunakan halaman yang sesuai: AI Box untuk dokumen baru, Persetujuan untuk draf, dan Tutup periode untuk mengunci periode.";

const GUARD_SCOPE_ANSWER =
  "Saya hanya menjawab pertanyaan tentang pembukuan dan angka di buku besar — misalnya margin, penjualan, saldo kas, pajak, atau draf yang menunggu persetujuan. Saya tidak bisa membantu topik lain.";

function guardActionsFor(question: string): AskAction[] {
  const actions: AskAction[] = [];
  const push = (label: string, href: string) => {
    if (!actions.some((a) => a.href === href)) actions.push({ label, href });
  };
  if (/\b(setujui|menyetujui|setujukan|approve|tolak|menolak|reject|batalkan|membatalkan|reverse|balik|posting|memposting|postingkan)\b/i.test(question)) {
    push("Buka Persetujuan", "/review");
  }
  if (/\b(buat|buatkan|membuat|tambah|tambahin|tambahkan|menambah|menambahkan|masukkan|memasukkan|input|unggah|upload|mengunggah|jalankan|menjalankan)\b/i.test(question)) {
    push("Masuk ke AI Box", "/box");
  }
  if (/\b(tutup|menutup|kunci|mengunci|close)\b/i.test(question)) {
    push("Tutup periode", "/kepatuhan/tutup");
  }
  if (/\b(reset|mereset)\b/i.test(question)) {
    push("Pengaturan", "/settings");
  }
  return actions.slice(0, 3);
}

/**
 * Read-only guard. Returns a refusal for write requests and clearly unrelated
 * topics; returns null for normal ledger questions (including read-only
 * questions that merely mention "setujui", "diposting", "draf" …).
 */
export function guardQuestion(raw: string): GuardAnswer | null {
  const question = raw.trim();
  if (!question) return null;
  if (OUT_OF_SCOPE_PATTERNS.some((re) => re.test(question))) {
    return {
      intent: "guard_scope",
      answer: GUARD_SCOPE_ANSWER,
      actions: [{ label: "Buka ringkasan", href: "/" }],
    };
  }
  if (IMPERATIVE_RE.test(question) || REQUEST_RE.test(question)) {
    return { intent: "guard_action", answer: GUARD_ACTION_ANSWER, actions: guardActionsFor(question) };
  }
  return null;
}

export function actionsForIntent(intent: string, pendingCount: number): AskAction[] {
  switch (intent) {
    case "margin":
    case "expenses":
    case "revenue":
    case "profit":
      return [{ label: "Buka laba rugi", href: "/ledger?tab=pl" }];
    case "cash":
    case "receivables_payables":
      return [{ label: "Buka neraca saldo", href: "/ledger?tab=tb" }];
    case "tax":
      return [{ label: "Buka PPN", href: "/ledger?tab=tax" }];
    case "pending":
      return [{ label: pendingCount > 0 ? `Tinjau ${pendingCount} draf` : "Buka persetujuan", href: "/review" }];
    case "summary":
      return [{ label: "Buka buku besar", href: "/ledger" }];
    default:
      return [];
  }
}

export function formatScopeLabel(postedCount: number, monthLabels: string[]): string {
  const unique = [...new Set(monthLabels.filter((label) => label.trim() !== ""))];
  if (unique.length === 0) return "Belum ada jurnal posted";
  const range = unique.length === 1 ? unique[0] : `${unique[0]}–${unique[unique.length - 1]}`;
  return `Dihitung dari ${postedCount} jurnal posted · ${range}`;
}
