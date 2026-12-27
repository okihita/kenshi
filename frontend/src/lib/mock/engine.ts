// Browser-only mock backend for the Kenshi UI prototype.
// It keeps a full, deterministic state in localStorage and implements the same
// endpoints the real Go API exposes, including a client-side version of the
// agent pipeline (parse → classify → reconcile → draft → approve → ledger →
// reverse → grounded Q&A). No network, no server, no LLM.
import type {
  AnswerSource,
  AskContext,
  AskResult,
  AuditEvent,
  Company,
  ComplianceProfile,
  ComplianceProfilePatch,
  DayPL,
  Document,
  IngestResult,
  Journal,
  LedgerRow,
  MonthPL,
  Overview,
  RunResult,
  SourceItem,
  TaxReport,
  TrialBalance,
  TrialBalanceRow,
} from "../api";
import { formatIDR, formatPct, jakartaMonthKey } from "../format";
import { actionsForIntent, formatScopeLabel, guardQuestion } from "../assistant";
import { ACCOUNTS, SEED_VERSION, UNDO_WINDOW_HOURS } from "./catalog";
import {
  askReport,
  buildDisclosuresView,
  buildMapping,
  buildOverview as buildComplianceOverview,
  buildStatements,
  buildTax,
  buildTransitionPlan,
  closePeriod,
  confirmDisclosure,
  draftDisclosure,
  notApplicableDisclosure,
  profileView,
  reopenPeriod,
  rolloverPeriod,
  setTransitionStep,
  updateComplianceProfile,
  updatePolicy,
  type ComplianceAudit,
  type ComplianceSnapshot,
} from "./compliance";
import {
  buildBankDraft,
  buildStandaloneDraft,
  classify,
  classifySalesInvoice,
  matchInvoices,
  matchNote,
  parseDocument,
  type Draft,
  type MatchCandidate,
  type ParsedItem,
  type Suggestion,
} from "./pipeline";
import { buildSeedState, type SeedState } from "./seed";

const STORAGE_KEY = `kenshi.mock.state.v${SEED_VERSION}`;
const UNDO_MS = UNDO_WINDOW_HOURS * 3_600_000;

let state: SeedState | null = null;

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const pad4 = (n: number) => String(n).padStart(4, "0");
const round = (n: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function load(): SeedState {
  if (state) return state;
  if (isBrowser()) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SeedState;
        if (
          parsed &&
          parsed.version === SEED_VERSION &&
          parsed.company &&
          Array.isArray(parsed.journals) &&
          parsed.compliance &&
          Array.isArray(parsed.compliance.policies)
        ) {
          state = parsed;
          return state;
        }
      }
    } catch {
      // corrupt local state → reseed below
    }
  }
  state = buildSeedState();
  save();
  return state;
}

function save(): void {
  if (!state || !isBrowser()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage full / private mode: keep working in memory
  }
}

/** Reset the demo to its freshly seeded state (settings page action). */
export function resetMockState(): void {
  state = buildSeedState();
  save();
}

/** Attach binary artifact metadata onto a mock document so /review and /box stay in sync. */
export function attachMockArtifact(
  docId: string,
  artifactUrl: string,
  artifactMime: string,
  artifactSha256: string,
): Document | null {
  const s = load();
  const doc = s.documents.find((d) => d.id === docId);
  if (!doc) return null;
  doc.artifact_url = artifactUrl;
  doc.artifact_mime = artifactMime;
  doc.artifact_sha256 = artifactSha256;
  for (const j of s.journals) {
    for (const src of j.sources) {
      if (src.document_id === docId) {
        src.artifact_url = artifactUrl;
        src.artifact_mime = artifactMime;
        src.artifact_sha256 = artifactSha256;
      }
    }
  }
  save();
  return { ...doc };
}

function pushAudit(
  s: SeedState,
  at: string,
  actor: AuditEvent["actor"],
  action: string,
  entity: string,
  entityId: string,
  summary: string,
  detail?: unknown,
): void {
  s.seq.audit += 1;
  s.audit.push({ id: s.seq.audit, at, actor, action, entity, entity_id: entityId, summary, detail });
}

function complianceSnapshot(s: SeedState): ComplianceSnapshot {
  return { journals: s.journals, accounts: s.accounts, company_name: s.company.name };
}

function recordComplianceAudit(s: SeedState, audit: ComplianceAudit): void {
  pushAudit(s, new Date().toISOString(), audit.actor, audit.action, audit.entity, audit.entity_id, audit.summary, audit.detail);
}

const kindLabel = (kind: string): string => {
  switch (kind) {
    case "bank_statement":
      return "mutasi bank";
    case "invoice":
      return "tagihan vendor";
    case "sales_invoice":
      return "faktur penjualan";
    case "receipt":
      return "struk";
    default:
      return kind;
  }
};

const truncate = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n)}…`);

function posted(s: SeedState): Journal[] {
  return s.journals.filter((j) => j.status === "posted" || j.status === "reversed");
}

function decorate(s: SeedState, j: Journal): Journal {
  const lines = j.lines ?? [];
  const amount = lines.reduce((sum, l) => sum + l.debit, 0);
  let canReverse = false;
  let reversibleUntil: string | undefined;
  if (j.status === "posted" && j.posted_at && !j.reverse_of && !j.reversed_by) {
    const postedMs = new Date(j.posted_at).getTime();
    const end = postedMs + UNDO_MS;
    if (Date.now() >= postedMs && Date.now() < end) {
      canReverse = true;
      reversibleUntil = new Date(end).toISOString();
    }
  }
  return { ...j, amount, can_reverse: canReverse, reversible_until: reversibleUntil };
}

function findJournal(s: SeedState, id: string): Journal {
  const j = s.journals.find((x) => x.id === id);
  if (!j) throw new Error(`data tidak ditemukan: jurnal ${id}`);
  return j;
}

function parsedOf(it: SourceItem): ParsedItem {
  return {
    kind: it.kind === "bank" ? "bank" : "doc",
    date: it.date,
    description: it.description,
    counterparty: it.counterparty ?? "",
    reference: it.reference ?? "",
    amount: it.amount,
    taxAmount: it.tax_amount ?? 0,
    direction: it.direction,
    raw: it.raw,
  };
}

function autoPost(company: Company, draft: Draft): boolean {
  const amount = draft.lines.reduce((sum, l) => sum + l.debit, 0);
  return amount <= company.approval_limit && draft.confidence >= company.auto_post_confidence;
}

// ------------------------------------------------------------- read models

function ledgerBalances(s: SeedState): Map<string, number> {
  const out = new Map<string, number>();
  for (const j of posted(s)) {
    for (const l of j.lines) {
      out.set(l.account_code, (out.get(l.account_code) ?? 0) + l.debit - l.credit);
    }
  }
  return out;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return `${names[m - 1]} ${y}`;
}

function monthlyPL(s: SeedState): MonthPL[] {
  const byMonth = new Map<string, { revenue: number; cogs: number; opex: number }>();
  for (const j of posted(s)) {
    const month = j.date.slice(0, 7);
    const agg = byMonth.get(month) ?? { revenue: 0, cogs: 0, opex: 0 };
    for (const l of j.lines) {
      const acc = ACCOUNTS.find((a) => a.code === l.account_code);
      if (!acc) continue;
      if (acc.type === "revenue") agg.revenue += l.credit - l.debit;
      else if (acc.type === "expense") {
        const v = l.debit - l.credit;
        if (l.account_code.startsWith("5-")) agg.cogs += v;
        else agg.opex += v;
      }
    }
    byMonth.set(month, agg);
  }
  return [...byMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, agg]) => {
      const gross = agg.revenue - agg.cogs;
      const net = gross - agg.opex;
      return {
        month,
        label: monthLabel(month),
        revenue: agg.revenue,
        cogs: agg.cogs,
        opex: agg.opex,
        gross_profit: gross,
        net_profit: net,
        gross_margin: agg.revenue ? round(gross / agg.revenue, 4) : 0,
        net_margin: agg.revenue ? round(net / agg.revenue, 4) : 0,
      };
    })
    // Months whose activity nets to zero (e.g. a journal and its reversal)
    // are not interesting as reporting periods.
    .filter((m) => m.revenue !== 0 || m.cogs !== 0 || m.opex !== 0);
}

function trialBalance(s: SeedState): TrialBalance {
  const totals = new Map<string, { debit: number; credit: number }>();
  for (const j of posted(s)) {
    for (const l of j.lines) {
      const t = totals.get(l.account_code) ?? { debit: 0, credit: 0 };
      t.debit += l.debit;
      t.credit += l.credit;
      totals.set(l.account_code, t);
    }
  }
  const rows: TrialBalanceRow[] = ACCOUNTS.map((acc) => {
    const t = totals.get(acc.code) ?? { debit: 0, credit: 0 };
    return { code: acc.code, name: acc.name, type: acc.type, debit: t.debit, credit: t.credit, balance: t.debit - t.credit };
  });
  const totalDebit = rows.reduce((sum, r) => sum + r.debit, 0);
  const totalCredit = rows.reduce((sum, r) => sum + r.credit, 0);
  return { rows, total_debit: totalDebit, total_credit: totalCredit, balanced: totalDebit === totalCredit };
}

function ledgerRows(s: SeedState, limit: number): LedgerRow[] {
  const all: Array<{ postedAt: string; seq: number; line: number; row: LedgerRow }> = [];
  let id = 0;
  for (const j of posted(s)) {
    if (!j.posted_at) continue;
    j.lines.forEach((l, li) => {
      id += 1;
      all.push({
        postedAt: j.posted_at as string,
        seq: j.seq,
        line: li,
        row: {
          id,
          journal_id: j.id,
          date: j.date,
          description: j.description,
          account_code: l.account_code,
          account_name: ACCOUNTS.find((a) => a.code === l.account_code)?.name ?? "",
          debit: l.debit,
          credit: l.credit,
          posted_at: j.posted_at as string,
        },
      });
    });
  }
  all.sort((a, b) => a.postedAt.localeCompare(b.postedAt) || a.seq - b.seq || a.line - b.line);
  const rows = all.map((x) => x.row);
  return rows.reverse().slice(0, limit);
}

// ------------------------------------------------------------------ Q&A

interface CategoryTotal {
  code: string;
  name: string;
  amount: number;
}

function categoryTotals(s: SeedState, month: string): CategoryTotal[] {
  const sums = new Map<string, number>();
  for (const j of posted(s)) {
    if (j.date.slice(0, 7) !== month) continue;
    for (const l of j.lines) {
      const acc = ACCOUNTS.find((a) => a.code === l.account_code);
      if (!acc || acc.type !== "expense") continue;
      sums.set(l.account_code, (sums.get(l.account_code) ?? 0) + l.debit - l.credit);
    }
  }
  return [...sums.entries()]
    .filter(([, v]) => v > 0)
    .map(([code, amount]) => ({ code, name: ACCOUNTS.find((a) => a.code === code)?.name ?? code, amount }))
    .sort((a, b) => b.amount - a.amount);
}

function accountMonthJournals(s: SeedState, month: string, accountCode: string, limit: number): AnswerSource[] {
  const sums = new Map<string, { label: string; amount: number }>();
  for (const j of posted(s)) {
    if (j.date.slice(0, 7) !== month) continue;
    for (const l of j.lines) {
      if (l.account_code !== accountCode) continue;
      const prev = sums.get(j.id) ?? { label: j.description, amount: 0 };
      prev.amount += l.debit - l.credit;
      sums.set(j.id, prev);
    }
  }
  return [...sums.entries()]
    .filter(([, v]) => v.amount > 0)
    .sort((a, b) => b[1].amount - a[1].amount)
    .slice(0, limit)
    .map(([id, v]) => ({ journal_id: id, label: v.label, amount: v.amount }));
}

function revenueMonthJournals(s: SeedState, month: string, limit: number): AnswerSource[] {
  const sums = new Map<string, { label: string; amount: number }>();
  for (const j of posted(s)) {
    if (j.date.slice(0, 7) !== month) continue;
    for (const l of j.lines) {
      const acc = ACCOUNTS.find((a) => a.code === l.account_code);
      if (!acc || acc.type !== "revenue") continue;
      const prev = sums.get(j.id) ?? { label: j.description, amount: 0 };
      prev.amount += l.credit - l.debit;
      sums.set(j.id, prev);
    }
  }
  return [...sums.entries()]
    .filter(([, v]) => v.amount > 0)
    .sort((a, b) => b[1].amount - a[1].amount)
    .slice(0, limit)
    .map(([id, v]) => ({ journal_id: id, label: v.label, amount: v.amount }));
}

function journalsOnAccounts(s: SeedState, accounts: string[], limit: number): AnswerSource[] {
  const sums = new Map<string, { label: string; date: string; balance: number }>();
  for (const j of posted(s)) {
    for (const l of j.lines) {
      if (!accounts.includes(l.account_code)) continue;
      const prev = sums.get(j.id) ?? { label: j.description, date: j.date, balance: 0 };
      prev.balance += l.debit - l.credit;
      sums.set(j.id, prev);
    }
  }
  return [...sums.entries()]
    .filter(([, v]) => v.balance !== 0)
    .sort((a, b) => b[1].date.localeCompare(a[1].date))
    .slice(0, limit)
    .map(([id, v]) => ({ journal_id: id, label: v.label, amount: Math.abs(v.balance) }));
}

function pendingInfo(s: SeedState): { count: number; total: number } {
  const drafts = s.journals.filter((j) => j.status === "draft");
  return { count: drafts.length, total: drafts.reduce((sum, j) => sum + j.lines.reduce((a, l) => a + l.debit, 0), 0) };
}

function pendingNote(s: SeedState): string {
  const p = pendingInfo(s);
  if (p.count === 0) return "";
  return ` Catatan: ${p.count} draf senilai ${formatIDR(p.total)} masih menunggu persetujuan dan belum masuk buku besar.`;
}

function taxReport(s: SeedState): TaxReport {
  const b = ledgerBalances(s);
  const output = -(b.get("2-2000") ?? 0);
  const input = b.get("1-1400") ?? 0;
  return {
    output_vat: output,
    input_vat: input,
    payable: output - input,
    output_sources: journalsOnAccounts(s, ["2-2000"], 5),
    input_sources: journalsOnAccounts(s, ["1-1400"], 5),
  };
}

const containsAny = (hay: string, subs: string[]): boolean => subs.some((x) => hay.includes(x));
const containsWord = (hay: string, word: string): boolean =>
  hay.split(/[^a-z0-9]+/).some((w) => w === word);

function noDataAnswer(): string {
  return "Belum ada data yang diposting ke buku besar. Masukkan dokumen ke AI Box dan jalankan agen terlebih dahulu.";
}

export function buildAnswer(s: SeedState, question: string, todayMonth: string = jakartaMonthKey()): AskResult {
  const q = question.toLowerCase();
  const currentMonth = todayMonth;
  const allMonths = monthlyPL(s);
  const touch = pendingInfo(s);
  const scopeLabel = formatScopeLabel(posted(s).length, allMonths.map((m) => m.label));
  // Read-only guard first: write requests and unrelated topics never reach intent routing.
  const guard = guardQuestion(question);
  if (guard) {
    return {
      question,
      intent: guard.intent,
      answer: guard.answer,
      sources: [],
      scope_label: scopeLabel,
      actions: guard.actions,
    };
  }
  // Comparisons use closed months; the running month is mentioned as a note.
  const closedMonths = allMonths.filter((m) => m.month < currentMonth);
  const months = closedMonths.length > 0 ? closedMonths : allMonths;
  const openMonth = allMonths.filter((m) => m.month >= currentMonth).at(-1);
  const note =
    pendingNote(s) +
    (openMonth ? ` Catatan: ${openMonth.label} masih berjalan; angkanya bisa berubah sampai bulan ditutup.` : "");
  const finish = (intent: string, answer: string, sources: AnswerSource[] = []): AskResult => ({
    question,
    intent,
    answer,
    sources,
    scope_label: scopeLabel,
    actions: actionsForIntent(intent, touch.count),
  });

  if (containsAny(q, ["draf", "menunggu", "persetujuan", "pending", "antrean", "antrian", "approval", "setujui", "disetujui"])) {
    if (touch.count === 0) {
      return finish(
        "pending",
        `Tidak ada draf yang menunggu persetujuan. Antrean bersih, semua dokumen sudah diposting ke buku besar.${
          openMonth ? ` Catatan: ${openMonth.label} masih berjalan; angkanya bisa berubah sampai bulan ditutup.` : ""
        }`,
      );
    }
    const drafts = s.journals.filter((j) => j.status === "draft");
    const lines = drafts
      .slice(0, 3)
      .map((j) => `• ${j.id} — ${j.description} — ${formatIDR(j.amount)} (keyakinan ${Math.round(j.confidence * 100)}%)`);
    const more = drafts.length > 3 ? `\n…dan ${drafts.length - 3} draf lain.` : "";
    return finish(
      "pending",
      `Ada ${touch.count} draf senilai ${formatIDR(touch.total)} yang menunggu persetujuan dan belum masuk buku besar:\n${lines.join(
        "\n",
      )}${more}\nBuka halaman Persetujuan untuk menyetujui atau menolak draf.`,
    );
  }

  if (containsAny(q, ["ringkas", "ringkasan", "kondisi bisnis", "overview", "summary", "gambaran umum"])) {
    if (months.length === 0) return finish("summary", noDataAnswer());
    const latest = months[months.length - 1];
    const prev = months.length > 1 ? months[months.length - 2] : null;
    let text = `Ringkasan ${latest.label}: penjualan ${formatIDR(latest.revenue)}; laba kotor ${formatIDR(latest.gross_profit)} (margin kotor ${formatPct(latest.gross_margin)}); laba bersih ${formatIDR(latest.net_profit)}.`;
    if (prev) {
      const delta = latest.revenue - prev.revenue;
      text += ` Penjualan ${delta < 0 ? "turun" : "naik"} ${formatIDR(Math.abs(delta))} dibanding ${prev.label}.`;
    }
    text += `${note} Anda bisa bertanya misalnya: "Kenapa margin turun?", "Ke mana uang pergi bulan ini?", atau "Berapa laba bersih November?"`;
    return finish("summary", text, revenueMonthJournals(s, latest.month, 2));
  }

  if (containsAny(q, ["margin", "laba kotor"])) {
    if (months.length < 2) {
      return finish("margin", "Belum cukup data bulanan untuk membandingkan margin. Dibutuhkan minimal *dua bulan* yang sudah diposting.");
    }
    const latest = months[months.length - 1];
    const prev = months[months.length - 2];
    const word = latest.gross_margin < prev.gross_margin ? "turun" : latest.gross_margin > prev.gross_margin ? "naik" : "stabil";
    let text = `Margin kotor ${latest.label} ${word} dari ${formatPct(prev.gross_margin)} (${prev.label}) menjadi ${formatPct(latest.gross_margin)} (${latest.label}).`;
    const catsL = categoryTotals(s, latest.month);
    const catsP = categoryTotals(s, prev.month);
    const prevMap = new Map(catsP.map((c) => [c.code, c.amount]));
    const latestMap = new Map(catsL.map((c) => [c.code, c.amount]));
    const deltas = catsL
      .map((c) => ({ ...c, delta: c.amount - (prevMap.get(c.code) ?? 0) }))
      .filter((c) => c.delta > 0)
      .sort((a, b) => b.delta - a.delta);
    const reasons: string[] = [];
    for (const d of deltas) {
      if (reasons.length === 2) break;
      const p = prevMap.get(d.code) ?? 0;
      const chg = p > 0 ? ` (+${formatPct(d.delta / p)})` : "";
      reasons.push(`${d.name} naik ${formatIDR(d.delta)}${chg} menjadi ${formatIDR(latestMap.get(d.code) ?? d.amount)}`);
    }
    if (reasons.length > 0) text += ` Penyebab utama: ${reasons.join("; ")}.`;
    if (prev.revenue > 0 && latest.revenue !== prev.revenue) {
      const delta = latest.revenue - prev.revenue;
      text += ` Penjualan ${delta < 0 ? "turun" : "naik"} ${formatIDR(Math.abs(delta))} (${formatPct(Math.abs(delta) / prev.revenue)}) menjadi ${formatIDR(latest.revenue)}.`;
    }
    text += note;
    const sources = deltas.length > 0 ? accountMonthJournals(s, latest.month, deltas[0].code, 2) : [];
    return finish("margin", text, sources.length > 0 ? sources : revenueMonthJournals(s, latest.month, 2));
  }

  if (containsAny(q, ["pajak", "ppn", "pph", "e-faktur", "faktur pajak"])) {
    const rep = taxReport(s);
    if (rep.output_vat === 0 && rep.input_vat === 0) {
      return finish(
        "tax",
        "Belum ada PPN Keluaran maupun PPN Masukan yang diposting di buku besar. Prototipe ini belum menghitung tarif PPN/PPh atau membuat e-Faktur; dokumen boleh mencantumkan nominal PPN (baris 'ppn:') agar dicatat sebagai PPN Keluaran (2-2000) atau PPN Masukan (1-1400)." + note,
      );
    }
    let posisi: string;
    if (rep.payable > 0) posisi = `kurang bayar ${formatIDR(rep.payable)}.`;
    else if (rep.payable < 0) posisi = `lebih bayar ${formatIDR(-rep.payable)}.`;
    else posisi = "posisi impas.";
    const text = `Rekap PPN di buku besar: PPN Keluaran ${formatIDR(rep.output_vat)}, PPN Masukan ${formatIDR(rep.input_vat)}, ${posisi} Prototipe ini mencatat PPN yang tertulis di dokumen; perhitungan tarif PPN/PPh dan e-Faktur belum otomatis.${note}`;
    return finish("tax", text, [...rep.output_sources, ...rep.input_sources].slice(0, 4));
  }

  if (containsAny(q, ["utang", "hutang", "piutang", "tagihan", "receivable", "payable"])) {
    const b = ledgerBalances(s);
    const ap = -(b.get("2-1000") ?? 0);
    const ar = b.get("1-1200") ?? 0;
    const text =
      (ap === 0 && ar === 0
        ? "Belum ada saldo Utang Usaha atau Piutang Usaha di buku besar. Semua transaksi yang diposting tercatat *lunas*."
        : `Saldo Utang Usaha (2-1000): ${formatIDR(ap)}. Saldo Piutang Usaha (1-1200): ${formatIDR(ar)}.`) + note;
    return finish("receivables_payables", text, journalsOnAccounts(s, ["2-1000", "1-1200"], 3));
  }

  if (containsAny(q, ["ke mana uang", "kemana uang", "uang pergi", "ke mana saja", "pengeluaran terbesar", "biaya terbesar", "pengeluaran", "habis", "spending"])) {
    if (months.length === 0) return finish("expenses", noDataAnswer());
    const latest = months[months.length - 1];
    const cats = categoryTotals(s, latest.month);
    if (cats.length === 0) return finish("expenses", `Tidak ada pengeluaran yang diposting pada ${latest.label}.${note}`);
    const total = cats.reduce((sum, c) => sum + c.amount, 0);
    const lines = cats.slice(0, 5).map((c, i) => `${i + 1}. ${c.name} — ${formatIDR(c.amount)} (${formatPct(c.amount / total)} dari total)`);
    const text = `Total pengeluaran ${latest.label} yang sudah diposting: ${formatIDR(total)}. Terbesar:\n${lines.join("\n")}${note}`;
    const sources: AnswerSource[] = [];
    for (const c of cats) {
      if (sources.length >= 3) break;
      for (const src of accountMonthJournals(s, latest.month, c.code, 2)) {
        if (sources.length >= 3) break;
        sources.push(src);
      }
    }
    return finish("expenses", text, sources);
  }

  if (containsAny(q, ["penjualan", "omzet", "pendapatan", "revenue", "sales"])) {
    if (months.length === 0) return finish("revenue", noDataAnswer());
    const latest = months[months.length - 1];
    let text = `Penjualan ${latest.label} sebesar ${formatIDR(latest.revenue)}.`;
    if (months.length > 1) {
      const prev = months[months.length - 2];
      const delta = latest.revenue - prev.revenue;
      const pct = prev.revenue > 0 ? ` (${formatPct(Math.abs(delta) / prev.revenue)})` : "";
      text += ` Penjualan ${delta < 0 ? "turun" : "naik"} ${formatIDR(Math.abs(delta))}${pct} dibanding ${prev.label} (${formatIDR(prev.revenue)}).`;
    }
    if (months.length > 2) {
      text += ` Rincian bulanan: ${months.map((m) => `${m.label} ${formatIDR(m.revenue)}`).join("; ")}.`;
    }
    return finish("revenue", text + note, revenueMonthJournals(s, latest.month, 3));
  }

  if (containsAny(q, ["laba bersih", "laba", "untung", "profit", "keuntungan"])) {
    if (months.length === 0) return finish("profit", noDataAnswer());
    const latest = months[months.length - 1];
    let text = `Laba bersih ${latest.label} sebesar ${formatIDR(latest.net_profit)} (margin bersih ${formatPct(latest.net_margin)}): penjualan ${formatIDR(latest.revenue)} dikurangi HPP ${formatIDR(latest.cogs)} dan biaya operasional ${formatIDR(latest.opex)}. Margin kotor ${formatPct(latest.gross_margin)}.`;
    if (months.length > 1) {
      const prev = months[months.length - 2];
      text += ` Bulan sebelumnya (${prev.label}): laba bersih ${formatIDR(prev.net_profit)}.`;
    }
    const sources = [...revenueMonthJournals(s, latest.month, 2), ...accountMonthJournals(s, latest.month, "5-1000", 1)];
    return finish("profit", text + note, sources);
  }

  if (containsAny(q, ["saldo", "bank", "cash"]) || containsWord(q, "kas")) {
    const b = ledgerBalances(s);
    const bank = b.get("1-1100") ?? 0;
    const cash = b.get("1-1000") ?? 0;
    return finish(
      "cash",
      `Saldo kas (1-1000): ${formatIDR(cash)}. Saldo Bank BCA (1-1100): ${formatIDR(bank)}. Total kas & bank: ${formatIDR(cash + bank)}.${note}`,
      journalsOnAccounts(s, ["1-1000", "1-1100"], 3),
    );
  }

  if (months.length === 0) return finish("summary", noDataAnswer());
  const latest = months[months.length - 1];
  const b = ledgerBalances(s);
  const text = `Ringkasan ${latest.label}: penjualan ${formatIDR(latest.revenue)}; laba kotor ${formatIDR(latest.gross_profit)} (margin kotor ${formatPct(latest.gross_margin)}); laba bersih ${formatIDR(latest.net_profit)}. Saldo kas & bank ${formatIDR((b.get("1-1100") ?? 0) + (b.get("1-1000") ?? 0))}.${note}`;
  return finish("summary", text, revenueMonthJournals(s, latest.month, 2));
}

// ------------------------------------------------ LLM grounding snapshot

/**
 * Compact, JSON-safe view of the in-browser ledger used by the optional
 * Command Code chat refinement (`/llm/chat`). Never leaves the demo except to
 * the same-origin server route, which holds the API key.
 */
export interface LedgerChatSnapshot {
  data_source: "mock";
  company: string;
  currency: string;
  months: Array<{
    month: string;
    label: string;
    revenue: number;
    cogs: number;
    opex: number;
    gross_profit: number;
    net_profit: number;
    gross_margin: number;
    net_margin: number;
  }>;
  balances: Array<{ code: string; name: string; type: string; balance: number }>;
  vat: { output_vat: number; input_vat: number; payable: number };
  posted_journals: number;
  recent_posted_journals: Array<{
    id: string;
    date: string;
    description: string;
    amount: number;
    lines: Array<{ account_code: string; account_name: string; debit: number; credit: number }>;
  }>;
  pending_drafts: Array<{
    id: string;
    date: string;
    description: string;
    amount: number;
    confidence: number;
  }>;
  totals: { documents: number; unprocessed_items: number; pending_count: number; pending_total: number };
  notes: { running_month?: string };
}

const journalAmount = (j: Journal): number => j.lines.reduce((sum, l) => sum + l.debit, 0);

export function buildChatSnapshot(): LedgerChatSnapshot {
  const s = load();
  const months = monthlyPL(s);
  const balances = [...ledgerBalances(s).entries()].map(([code, balance]) => {
    const acc = ACCOUNTS.find((a) => a.code === code);
    return { code, name: acc?.name ?? code, type: acc?.type ?? "unknown", balance };
  });
  const vat = taxReport(s);
  const recent = [...posted(s)]
    .sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq)
    .slice(0, 18)
    .map((j) => ({
      id: j.id,
      date: j.date,
      description: j.description,
      amount: journalAmount(j),
      lines: j.lines.map((l) => ({
        account_code: l.account_code,
        account_name: ACCOUNTS.find((a) => a.code === l.account_code)?.name ?? "",
        debit: l.debit,
        credit: l.credit,
      })),
    }));
  const drafts = s.journals
    .filter((j) => j.status === "draft")
    .slice(0, 12)
    .map((j) => ({
      id: j.id,
      date: j.date,
      description: j.description,
      amount: journalAmount(j),
      confidence: j.confidence,
    }));
  const pending = pendingInfo(s);
  const currentMonth = jakartaMonthKey();
  const openMonth = months.find((m) => m.month >= currentMonth);
  return {
    data_source: "mock",
    company: s.company.name,
    currency: s.company.currency,
    months: months.map((m) => ({
      month: m.month,
      label: m.label,
      revenue: m.revenue,
      cogs: m.cogs,
      opex: m.opex,
      gross_profit: m.gross_profit,
      net_profit: m.net_profit,
      gross_margin: m.gross_margin,
      net_margin: m.net_margin,
    })),
    balances,
    vat: { output_vat: vat.output_vat, input_vat: vat.input_vat, payable: vat.payable },
    posted_journals: posted(s).length,
    recent_posted_journals: recent,
    pending_drafts: drafts,
    totals: {
      documents: s.documents.length,
      unprocessed_items: s.sourceItems.filter((it) => !it.processed).length,
      pending_count: pending.count,
      pending_total: pending.total,
    },
    notes: openMonth ? { running_month: `${openMonth.label} masih berjalan` } : {},
  };
}

// --------------------------------------------------------------- mutations

async function ingest({ filename: filenameInput, content }: { filename: string; content: string }): Promise<IngestResult> {
  const s = load();
  const filename = (filenameInput ?? "").replace(/\\/g, "/").split("/").pop()?.trim() ?? "";
  if (!filename || filename === ".") throw new Error("Nama file wajib diisi.");
  if (!content || !content.trim()) throw new Error("Isi dokumen kosong.");
  const parsed = parseDocument(filename, content);
  for (const p of parsed.items) {
    if (p.amount <= 0) throw new Error("Baris dokumen memiliki nominal tidak valid.");
    if (p.taxAmount < 0 || p.taxAmount >= p.amount) throw new Error("Baris dokumen memiliki nominal PPN tidak valid.");
  }
  const now = new Date().toISOString();
  s.seq.doc += 1;
  const doc: Document = { id: `DOC-${pad4(s.seq.doc)}`, kind: parsed.docKind, filename, uploaded_at: now, item_count: parsed.items.length };
  s.documents.push(doc);
  const items: SourceItem[] = [];
  for (const p of parsed.items) {
    s.seq.item += 1;
    const it: SourceItem = {
      id: s.seq.item,
      document_id: doc.id,
      filename: doc.filename,
      document_kind: doc.kind,
      kind: p.kind,
      date: p.date,
      description: p.description,
      counterparty: p.counterparty,
      reference: p.reference,
      amount: p.amount,
      tax_amount: p.taxAmount || undefined,
      direction: p.direction,
      raw: truncate(p.raw, 400),
      processed: false,
      match_status: "",
      journal_id: "",
    };
    s.sourceItems.push(it);
    items.push(it);
  }
  pushAudit(s, now, "user", "document.ingested", "document", doc.id, `Dokumen ${filename} masuk ke AI Box: ${parsed.items.length} baris (${kindLabel(parsed.docKind)})`, {
    kind: parsed.docKind, filename, items: parsed.items.length,
  });
  save();
  await delay(320);
  return { document: doc, items };
}

async function runAgent(): Promise<RunResult> {
  const s = load();
  const company = s.company;
  const unprocessed = s.sourceItems
    .filter((it) => !it.processed)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  if (unprocessed.length === 0) {
    await delay(350);
    return { processed_items: 0, drafts_created: 0, auto_posted: 0, pending_approval: 0, matched: 0, journal_ids: [] };
  }
  const bankItems = unprocessed.filter((it) => it.kind === "bank");
  const docItems = unprocessed.filter((it) => it.kind !== "bank");

  const bankCands: MatchCandidate[] = bankItems.map((it) => ({
    date: it.date, amount: it.amount, direction: it.direction,
    text: `${it.description} ${it.reference ?? ""}`.trim(), reference: it.reference ?? "",
  }));
  const docCands: MatchCandidate[] = docItems.map((it) => ({
    date: it.date, amount: it.amount, direction: it.direction,
    text: `${it.description} ${it.counterparty ?? ""}`.trim(), reference: it.reference ?? "",
  }));
  const matches = matchInvoices(bankCands, docCands, 7);
  const bankMatch = new Map<number, (typeof matches)[number]>();
  const usedDoc = new Set<number>();
  for (const m of matches) {
    bankMatch.set(m.bankIndex, m);
    usedDoc.add(m.docIndex);
  }

  interface Plan {
    item: SourceItem;
    draft: Draft;
    auto: boolean;
    matchStatus: string;
    extra?: SourceItem;
  }
  const plans: Plan[] = [];

  bankItems.forEach((it, bi) => {
    const text = `${it.description} ${it.counterparty ?? ""}`.trim();
    const sugg: Suggestion = classify(it.direction, text);
    const m = bankMatch.get(bi);
    let matchedDescription: string | undefined;
    let note: string | undefined;
    let matchedTax = 0;
    let extra: SourceItem | undefined;
    let matchStatus = "bank";
    if (m) {
      const d = docItems[m.docIndex];
      note = matchNote(d.reference ?? "", d.counterparty ?? "", m.dayGap);
      matchedDescription = d.description;
      matchedTax = d.tax_amount ?? 0;
      extra = d;
      matchStatus = "matched";
    }
    const draft = buildBankDraft({ item: parsedOf(it), suggestion: sugg, matchedDescription, matchNote: note, matchedTax });
    plans.push({ item: it, draft, auto: autoPost(company, draft), matchStatus, extra });
  });
  docItems.forEach((it, di) => {
    if (usedDoc.has(di)) return;
    const text = `${it.description} ${it.counterparty ?? ""}`.trim();
    const sugg = it.direction === "in" ? classifySalesInvoice() : classify(it.direction, text);
    const draft = buildStandaloneDraft({ item: parsedOf(it), suggestion: sugg });
    plans.push({ item: it, draft, auto: autoPost(company, draft), matchStatus: "standalone" });
  });

  const now = new Date().toISOString();
  const result: RunResult = { processed_items: 0, drafts_created: 0, auto_posted: 0, pending_approval: 0, matched: 0, journal_ids: [] };

  for (const p of plans) {
    s.seq.journal += 1;
    const id = `JR-${pad4(s.seq.journal)}`;
    const amount = p.draft.lines.reduce((sum, l) => sum + l.debit, 0);
    const mkSrc = (it: SourceItem) => {
      const doc = s.documents.find((d) => d.id === it.document_id);
      return {
        document_id: it.document_id,
        filename: it.filename,
        quote: truncate(it.raw, 400),
        ...(doc?.artifact_url ? { artifact_url: doc.artifact_url } : {}),
        ...(doc?.artifact_mime ? { artifact_mime: doc.artifact_mime } : {}),
        ...(doc?.artifact_sha256 ? { artifact_sha256: doc.artifact_sha256 } : {}),
      };
    };
    const sources = [mkSrc(p.item)];
    if (p.extra) sources.push(mkSrc(p.extra));
    const j: Journal = {
      id,
      seq: s.seq.journal,
      date: p.draft.date,
      description: p.draft.description,
      status: p.auto ? "posted" : "draft",
      confidence: round(p.draft.confidence, 4),
      reasoning: p.draft.reasoning,
      auto_posted: p.auto,
      source_item_id: p.item.id,
      created_at: now,
      posted_at: p.auto ? now : undefined,
      can_reverse: false,
      amount,
      lines: p.draft.lines,
      sources,
    };
    s.journals.push(j);
    p.item.processed = true;
    p.item.journal_id = id;
    p.item.match_status = p.matchStatus;
    if (p.extra) {
      p.extra.processed = true;
      p.extra.journal_id = id;
      p.extra.match_status = "matched";
    }
    result.journal_ids.push(id);
    result.drafts_created += 1;
    result.processed_items += 1;
    if (p.extra) result.processed_items += 1;
    if (p.auto) {
      result.auto_posted += 1;
      pushAudit(s, now, "agent", "journal.auto_posted", "journal", id, `Jurnal ${id} diposting otomatis: ${j.description} (${formatIDR(amount)}, keyakinan ${Math.round(j.confidence * 100)}%)`, {
        amount, confidence: j.confidence,
      });
    } else {
      result.pending_approval += 1;
      pushAudit(s, now, "agent", "journal.drafted", "journal", id, `Draf jurnal ${id} menunggu persetujuan: ${j.description} (${formatIDR(amount)}, keyakinan ${Math.round(j.confidence * 100)}%)`, {
        amount, confidence: j.confidence,
      });
    }
    if (p.matchStatus === "matched") result.matched += 1;
  }
  pushAudit(s, now, "agent", "agent.run", "agent", "run", `Agen memproses ${result.processed_items} item: ${result.drafts_created} jurnal dibuat (${result.auto_posted} diposting otomatis, ${result.pending_approval} menunggu persetujuan), ${result.matched} dicocokkan dengan dokumen`, {
    processed: result.processed_items, journals: result.drafts_created, auto_posted: result.auto_posted, pending: result.pending_approval, matched: result.matched,
  });
  save();
  await delay(750);
  return result;
}

async function approve(id: string): Promise<Journal> {
  const s = load();
  const j = findJournal(s, id);
  if (j.status !== "draft") {
    throw new Error(`Operasi tidak diizinkan: jurnal ${id} berstatus ${j.status}, hanya draf yang bisa disetujui.`);
  }
  const now = new Date().toISOString();
  j.status = "posted";
  j.posted_at = now;
  j.auto_posted = false;
  const amount = j.lines.reduce((sum, l) => sum + l.debit, 0);
  pushAudit(s, now, "user", "journal.approved", "journal", id, `Jurnal ${id} disetujui dan diposting: ${j.description} (${formatIDR(amount)})`, {
    amount, confidence: j.confidence,
  });
  save();
  await delay(260);
  return decorate(s, j);
}

async function reject(id: string, reasonInput?: string): Promise<Journal> {
  const s = load();
  const j = findJournal(s, id);
  if (j.status !== "draft") {
    throw new Error(`Operasi tidak diizinkan: jurnal ${id} berstatus ${j.status}, hanya draf yang bisa ditolak.`);
  }
  const reason = (reasonInput ?? "").trim() || "Ditolak oleh pengguna.";
  const now = new Date().toISOString();
  j.status = "rejected";
  j.rejected_at = now;
  j.reject_reason = reason;
  pushAudit(s, now, "user", "journal.rejected", "journal", id, `Jurnal ${id} ditolak: ${reason}`, { reason });
  save();
  await delay(220);
  return decorate(s, j);
}

async function reverse(id: string): Promise<Journal> {
  const s = load();
  const j = findJournal(s, id);
  if (j.status === "reversed" || j.reversed_by) throw new Error(`Jurnal ${id} sudah dibatalkan.`);
  if (j.status !== "posted") throw new Error(`Hanya jurnal posted yang dapat dibatalkan (status ${j.status}).`);
  if (j.reverse_of) throw new Error("Jurnal balik tidak dapat dibatalkan.");
  if (!j.posted_at) throw new Error("Jurnal tidak memiliki waktu posting.");
  const postedMs = new Date(j.posted_at).getTime();
  if (Date.now() > postedMs + UNDO_MS) throw new Error("Batas waktu pembatalan 24 jam sudah lewat.");
  const now = new Date().toISOString();
  s.seq.journal += 1;
  const revSeq = s.seq.journal;
  const revId = `JR-${pad4(revSeq)}`;
  const rev: Journal = {
    id: revId,
    seq: revSeq,
    date: j.date,
    description: `Pembatalan: ${j.description}`,
    status: "posted",
    confidence: 1,
    reasoning: `Jurnal balik untuk ${j.id} yang dibatalkan dalam batas 24 jam.`,
    auto_posted: false,
    created_at: now,
    posted_at: now,
    can_reverse: false,
    amount: j.lines.reduce((sum, l) => sum + l.debit, 0),
    lines: j.lines.map((l) => ({ account_code: l.account_code, debit: l.credit, credit: l.debit, memo: l.memo })),
    sources: j.sources.map((src) => ({ ...src })),
    reverse_of: j.id,
  };
  s.journals.push(rev);
  j.status = "reversed";
  j.reversed_by = revId;
  const amount = rev.amount;
  pushAudit(s, now, "user", "journal.reversed", "journal", id, `Jurnal ${id} dibatalkan dalam batas 24 jam; dibuat jurnal balik ${revId} (${formatIDR(amount)})`, {
    reversal_id: revId, amount,
  });
  pushAudit(s, now, "agent", "journal.posted", "journal", revId, `Jurnal balik ${revId} diposting untuk membatalkan ${id}`, {
    reverse_of: id, amount,
  });
  save();
  await delay(280);
  return decorate(s, j);
}

async function updateSettings(patch: { approval_limit?: number; auto_post_confidence?: number }): Promise<Company> {
  const s = load();
  const limit = patch.approval_limit ?? s.company.approval_limit;
  const conf = patch.auto_post_confidence ?? s.company.auto_post_confidence;
  if (!Number.isFinite(limit) || limit < 0) throw new Error("Permintaan tidak valid: batas persetujuan tidak boleh negatif.");
  if (!Number.isFinite(conf) || conf < 0 || conf > 1) throw new Error("Permintaan tidak valid: ambang keyakinan harus di antara 0 dan 1.");
  s.company = { ...s.company, approval_limit: Math.round(limit), auto_post_confidence: round(conf, 4) };
  pushAudit(s, new Date().toISOString(), "user", "settings.updated", "company", "1", `Batas persetujuan menjadi ${formatIDR(s.company.approval_limit)}; ambang keyakinan ${Math.round(s.company.auto_post_confidence * 100)}%`, {
    approval_limit: s.company.approval_limit, auto_post_confidence: s.company.auto_post_confidence,
  });
  save();
  await delay(180);
  return { ...s.company };
}

function dailyPL(s: SeedState, month: string): DayPL[] {
  if (!/^\d{4}-\d{2}$/.test(month)) return [];
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const byDate = new Map<string, { revenue: number; cogs: number; opex: number }>();
  for (const j of posted(s)) {
    if (j.date.slice(0, 7) !== month) continue;
    const agg = byDate.get(j.date) ?? { revenue: 0, cogs: 0, opex: 0 };
    for (const l of j.lines) {
      const acc = ACCOUNTS.find((a) => a.code === l.account_code);
      if (!acc) continue;
      if (acc.type === "revenue") agg.revenue += l.credit - l.debit;
      else if (acc.type === "expense") {
        const v = l.debit - l.credit;
        if (l.account_code.startsWith("5-")) agg.cogs += v;
        else agg.opex += v;
      }
    }
    byDate.set(j.date, agg);
  }
  const out: DayPL[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const agg = byDate.get(date) ?? { revenue: 0, cogs: 0, opex: 0 };
    out.push({
      date,
      day,
      revenue: agg.revenue,
      cogs: agg.cogs,
      opex: agg.opex,
      net_profit: agg.revenue - agg.cogs - agg.opex,
    });
  }
  return out;
}

function buildOverview(s: SeedState): Overview {
  const months = monthlyPL(s);
  const dailyMonth = months.length > 0 ? months[months.length - 1].month : "";
  const daily = dailyMonth ? dailyPL(s, dailyMonth) : [];
  const balances = ledgerBalances(s);
  const pendingAll = s.journals.filter((j) => j.status === "draft").map((j) => decorate(s, j)).sort((a, b) => b.seq - a.seq);
  const recent = [...s.audit].sort((a, b) => b.id - a.id).slice(0, 10);
  const currentMonth = jakartaMonthKey();
  const closedMonths = months.filter((m) => m.month < currentMonth);
  const basis = closedMonths.length > 0 ? closedMonths : months;
  const latest = basis[basis.length - 1];
  const prev = basis.length > 1 ? basis[basis.length - 2] : undefined;
  return {
    company: { ...s.company },
    metrics: {
      bank_balance: balances.get("1-1100") ?? 0,
      cash_balance: balances.get("1-1000") ?? 0,
      latest_month: latest?.month ?? "",
      latest_label: latest?.label ?? "",
      revenue_latest: latest?.revenue ?? 0,
      revenue_previous: prev?.revenue ?? 0,
      revenue_change_pct: latest && prev && prev.revenue > 0 ? round((latest.revenue - prev.revenue) / prev.revenue, 4) : 0,
      net_profit_latest: latest?.net_profit ?? 0,
      gross_margin_latest: latest?.gross_margin ?? 0,
      gross_margin_prior: prev?.gross_margin ?? 0,
      margin_delta_pts: latest && prev ? round((latest.gross_margin - prev.gross_margin) * 100, 2) : 0,
    },
    months,
    daily_month: dailyMonth,
    daily_pl: daily,
    pending: pendingAll.slice(0, 6),
    recent_audit: recent,
    documents: s.documents.length,
    journals: s.journals.length,
    posted: s.journals.filter((j) => j.status === "posted" || j.status === "reversed").length,
    reversed: s.journals.filter((j) => j.status === "reversed").length,
    pending_count: pendingAll.length,
    unprocessed_items: s.sourceItems.filter((it) => !it.processed).length,
  };
}

// ------------------------------------------------------------- API routing

type Method = "GET" | "POST" | "PATCH" | "DELETE";

const ASK_CONTEXT_KEYS = ["route", "route_label", "tab", "month", "journal_id", "draft_id"] as const;

/** Whitelist + trim the optional ask context before it reaches buildAnswer/audit. */
function sanitizeAskContext(raw: unknown): AskContext {
  const out: AskContext = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const record = raw as Record<string, unknown>;
  for (const key of ASK_CONTEXT_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") out[key] = value.trim().slice(0, 64);
  }
  return out;
}

function query(pathWithQuery: string): { path: string; params: URLSearchParams } {
  const [path, qs = ""] = pathWithQuery.split("?");
  return { path, params: new URLSearchParams(qs) };
}

export async function mockGet<T>(pathWithQuery: string): Promise<T> {
  const s = load();
  const { path, params } = query(pathWithQuery);
  await delay(70 + Math.random() * 90);

  if (path === "/api/health") return { status: "ok", service: "kenshi-mock" } as T;
  if (path === "/api/overview") return buildOverview(s) as T;
  if (path === "/api/company") return { ...s.company } as T;
  if (path === "/api/accounts") return { accounts: ACCOUNTS } as T;
  if (path === "/api/counterparties") {
    const list = readMockCounterparties();
    return { counterparties: list, count: list.length } as T;
  }
  if (path === "/api/documents") {
    const documents = [...s.documents].sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at) || b.id.localeCompare(a.id));
    return { documents } as T;
  }
  if (path === "/api/source-items") {
    const limit = Number(params.get("limit") ?? "200") || 200;
    const items = [...s.sourceItems].sort((a, b) => b.id - a.id).slice(0, limit);
    return { items } as T;
  }
  if (path === "/api/journals") {
    const status = params.get("status") ?? "";
    const journals = s.journals
      .filter((j) => !status || status === "all" || j.status === status)
      .slice()
      .sort((a, b) => b.seq - a.seq)
      .map((j) => decorate(s, j));
    return { journals, count: journals.length } as T;
  }
  if (path.startsWith("/api/journals/")) {
    const id = decodeURIComponent(path.slice("/api/journals/".length));
    return decorate(s, findJournal(s, id)) as T;
  }
  if (path === "/api/ledger") {
    const limit = Number(params.get("limit") ?? "300") || 300;
    return { lines: ledgerRows(s, limit) } as T;
  }
  if (path === "/api/reconciliation") {
    const items = s.sourceItems
      .filter((it) => it.kind === "bank")
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
      .map((it) => {
        const j = it.journal_id ? s.journals.find((x) => x.id === it.journal_id) : undefined;
        const isMatched = Boolean(it.journal_id) && j?.status !== "rejected";
        return {
          source_item_id: it.id,
          document_id: it.document_id,
          date: it.date,
          description: it.description,
          amount: it.amount,
          direction: it.direction,
          reference: it.reference || undefined,
          match_status: isMatched ? it.match_status || "matched" : "unmatched",
          journal_id: it.journal_id || undefined,
          journal_status: j?.status,
        };
      });
    const matchedCount = items.filter((it) => it.match_status !== "unmatched").length;
    const unmatchedItems = items.filter((it) => it.match_status === "unmatched");
    const unmatchedTotal = unmatchedItems.reduce((sum, it) => sum + it.amount, 0);
    return {
      total_count: items.length,
      matched_count: matchedCount,
      unmatched_count: unmatchedItems.length,
      unmatched_total: unmatchedTotal,
      items,
    } as T;
  }
  if (path === "/api/reports/trial-balance") return trialBalance(s) as T;
  if (path === "/api/reports/income-statement") return { months: monthlyPL(s) } as T;
  if (path === "/api/reports/tax") return taxReport(s) as T;
  if (path === "/api/reports/aging") {
    const todayStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
    const bucketFor = (days: number) =>
      days <= 30 ? "0-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : ">90";
    const defs = [
      { key: "0-30", label: "0-30 hari" },
      { key: "31-60", label: "31-60 hari" },
      { key: "61-90", label: "61-90 hari" },
      { key: ">90", label: ">90 hari" },
    ];
    const buckets = defs.map((d) => ({
      bucket: d.key,
      label: d.label,
      ar_total: 0,
      ar_count: 0,
      ap_total: 0,
      ap_count: 0,
    }));
    const arRaw: Array<{ journal_id: string; date: string; description: string; account_code: string; side: "ar" | "ap"; amount: number; days_old: number; bucket: "0-30" | "31-60" | "61-90" | ">90" }> = [];
    const apRaw: typeof arRaw = [];
    let arCred = 0;
    let apDeb = 0;
    const sorted = [...posted(s)].sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
    for (const j of sorted) {
      const days = Math.max(0, Math.floor((todayMs - new Date(`${j.date}T00:00:00Z`).getTime()) / 86_400_000));
      for (const l of j.lines) {
        if (l.account_code === "1-1200") {
          if (l.debit > l.credit) {
            arRaw.push({ journal_id: j.id, date: j.date, description: j.description, account_code: l.account_code, side: "ar", amount: l.debit - l.credit, days_old: days, bucket: bucketFor(days) as "0-30" });
          } else if (l.credit > l.debit) {
            arCred += l.credit - l.debit;
          }
        } else if (l.account_code === "2-1000") {
          if (l.credit > l.debit) {
            apRaw.push({ journal_id: j.id, date: j.date, description: j.description, account_code: l.account_code, side: "ap", amount: l.credit - l.debit, days_old: days, bucket: bucketFor(days) as "0-30" });
          } else if (l.debit > l.credit) {
            apDeb += l.debit - l.credit;
          }
        }
      }
    }
    const fifo = (list: typeof arRaw, paid: number) => {
      let rem = paid;
      const out: typeof arRaw = [];
      for (const it of list) {
        let amt = it.amount;
        if (rem > 0) {
          if (rem >= amt) {
            rem -= amt;
            continue;
          }
          amt -= rem;
          rem = 0;
        }
        if (amt > 0) out.push({ ...it, amount: amt });
      }
      return out;
    };
    const arItems = fifo(arRaw, arCred);
    const apItems = fifo(apRaw, apDeb);
    let arTotal = 0;
    let apTotal = 0;
    for (const it of arItems) {
      arTotal += it.amount;
      const b = buckets.find((x) => x.bucket === it.bucket);
      if (b) {
        b.ar_total += it.amount;
        b.ar_count += 1;
      }
    }
    for (const it of apItems) {
      apTotal += it.amount;
      const b = buckets.find((x) => x.bucket === it.bucket);
      if (b) {
        b.ap_total += it.amount;
        b.ap_count += 1;
      }
    }
    return { as_of_date: todayStr, ar_total: arTotal, ap_total: apTotal, buckets, ar_items: arItems, ap_items: apItems } as T;
  }
  if (path === "/api/reports/expense-breakdown") {
    const months = monthlyPL(s);
    if (months.length === 0) {
      return { latest_month: "", latest_label: "", total_latest: 0, total_previous: 0, rows: [] } as T;
    }
    const latest = months[months.length - 1];
    const prev = months.length > 1 ? months[months.length - 2] : null;
    const map = new Map<string, { name: string; latest: number; previous: number }>();
    for (const j of posted(s)) {
      const m = j.date.slice(0, 7);
      if (m !== latest.month && m !== prev?.month) continue;
      for (const l of j.lines) {
        const acc = ACCOUNTS.find((a) => a.code === l.account_code);
        if (!acc || acc.type !== "expense") continue;
        const cur = map.get(acc.code) ?? { name: acc.name, latest: 0, previous: 0 };
        if (m === latest.month) cur.latest += l.debit - l.credit;
        else cur.previous += l.debit - l.credit;
        map.set(acc.code, cur);
      }
    }
    let totalLatest = 0;
    let totalPrevious = 0;
    const rows = [...map.entries()]
      .filter(([, v]) => v.latest !== 0 || v.previous !== 0)
      .map(([code, v]) => {
        totalLatest += v.latest;
        totalPrevious += v.previous;
        const delta = v.latest - v.previous;
        return {
          account_code: code,
          account_name: v.name,
          latest: v.latest,
          previous: v.previous,
          delta,
          change_pct: v.previous > 0 ? round(delta / v.previous, 4) : 0,
          share_pct: 0,
        };
      })
      .sort((a, b) => b.latest - a.latest || a.account_code.localeCompare(b.account_code));
    for (const r of rows) r.share_pct = totalLatest > 0 ? round(r.latest / totalLatest, 4) : 0;
    return {
      latest_month: latest.month,
      latest_label: latest.label,
      previous_month: prev?.month,
      previous_label: prev?.label,
      total_latest: totalLatest,
      total_previous: totalPrevious,
      rows,
    } as T;
  }
  if (path === "/api/compliance/overview") return buildComplianceOverview(s.compliance, complianceSnapshot(s)) as T;
  if (path === "/api/compliance/statements") return buildStatements(s.compliance, complianceSnapshot(s)) as T;
  if (path === "/api/compliance/tax") return buildTax(s.compliance, complianceSnapshot(s)) as T;
  if (path === "/api/compliance/disclosures") {
    const snap = complianceSnapshot(s);
    const fw = s.compliance.profile.framework;
    const profile = profileView(s.compliance);
    return {
      framework: fw,
      framework_label: profile.framework_label,
      period: s.compliance.period,
      disclosures: buildDisclosuresView(s.compliance, snap).filter((d) => d.applies_to.includes(fw)),
    } as T;
  }
  if (path === "/api/compliance/policies") {
    const fw = s.compliance.profile.framework;
    const profile = profileView(s.compliance);
    return {
      framework: fw,
      framework_label: profile.framework_label,
      policies: s.compliance.policies.filter((p) => p.applies_to.includes(fw)),
    } as T;
  }
  if (path === "/api/compliance/mapping") {
    return buildMapping(s.compliance.profile.framework, s.accounts) as T;
  }
  if (path === "/api/compliance/transition") {
    return buildTransitionPlan(s.compliance, complianceSnapshot(s)) as T;
  }
  if (path === "/api/manual/requirements") {
    const intent = (params.get("intent") ?? "out") as "out" | "in" | "transfer";
    const accountCode = params.get("account_code") ?? "";
    const amount = Number(params.get("amount") ?? "0") || 0;
    const reqs =
      intent === "transfer"
        ? [{ key: "transfer_proof", label: "Bukti transfer / slip setoran antar rekening" }]
        : accountCode === "6-1000"
          ? [
              { key: "rent_agreement", label: "Perjanjian / kuitansi sewa" },
              { key: "payment_proof", label: "Bukti transfer / pembayaran sewa" },
            ]
          : accountCode === "6-2000"
            ? [
                { key: "payroll_sheet", label: "Slip gaji / rekap payroll" },
                { key: "payment_proof", label: "Bukti transfer gaji" },
              ]
            : [{ key: "receipt", label: "Struk / nota / kuitansi" }];
    const memos: string[] = [];
    if (intent === "out" && accountCode === "6-1000") {
      memos.push("PPh Final 4(2) 10% berlaku bila menyewa tanah/bangunan di Indonesia.");
    }
    if (amount > 5_000_000) {
      memos.push("Nominal > Rp5.000.000: cek ketentuan Bea Meterai Rp10.000.");
    }
    return {
      intent,
      account_code: accountCode,
      amount,
      pkp: false,
      required_docs: reqs,
      tax_memos: memos,
    } as T;
  }
  if (path === "/api/audit") {
    const limit = Number(params.get("limit") ?? "100") || 100;
    const events = [...s.audit].sort((a, b) => b.id - a.id).slice(0, limit);
    return { events } as T;
  }
  throw new Error(`Endpoint mock tidak dikenal: GET ${path}`);
}

export async function mockSend<T>(pathWithQuery: string, method: Method, bodyInput?: unknown): Promise<T> {
  const s = load();
  const { path } = query(pathWithQuery);
  const body = (bodyInput ?? {}) as Record<string, unknown>;

  if (method === "POST" && path === "/api/documents") {
    return (await ingest({ filename: String(body.filename ?? ""), content: String(body.content ?? "") })) as T;
  }
  if (method === "POST" && path === "/api/agent/run") return (await runAgent()) as T;
  if (method === "PATCH" && path === "/api/company") {
    return (await updateSettings({
      approval_limit: typeof body.approval_limit === "number" ? body.approval_limit : undefined,
      auto_post_confidence: typeof body.auto_post_confidence === "number" ? body.auto_post_confidence : undefined,
    })) as T;
  }
  if (method === "PATCH" && path === "/api/compliance/profile") {
    const patch: ComplianceProfilePatch = {
      framework: body.framework === "SAK_EP" || body.framework === "SAK_EMKM" ? body.framework : undefined,
      purpose:
        body.purpose === "bank" || body.purpose === "investor" || body.purpose === "internal" || body.purpose === "tax"
          ? (body.purpose as ComplianceProfilePatch["purpose"])
          : undefined,
      year_end: typeof body.year_end === "string" ? body.year_end : undefined,
      transition_date: typeof body.transition_date === "string" ? body.transition_date : undefined,
      preparer: typeof body.preparer === "string" ? body.preparer : undefined,
      approver: typeof body.approver === "string" ? body.approver : undefined,
      first_time_adoption: typeof body.first_time_adoption === "boolean" ? body.first_time_adoption : undefined,
    };
    const { audit } = updateComplianceProfile(s.compliance, patch);
    if (audit) recordComplianceAudit(s, audit);
    save();
    await delay(180);
    return profileView(s.compliance) as ComplianceProfile as T;
  }
  const policyAction = path.match(/^\/api\/compliance\/policies\/([^/]+)$/);
  if (method === "POST" && policyAction) {
    const id = decodeURIComponent(policyAction[1]);
    const audit = updatePolicy(s.compliance, id, String(body.value ?? ""));
    recordComplianceAudit(s, audit);
    save();
    await delay(160);
    return { ...s.compliance.policies.find((p) => p.id === id) } as T;
  }
  const disclosureAction = path.match(/^\/api\/compliance\/disclosures\/([^/]+)\/(draft|confirm|not-applicable)$/);
  if (method === "POST" && disclosureAction) {
    const id = decodeURIComponent(disclosureAction[1]);
    const action = disclosureAction[2];
    const snap = complianceSnapshot(s);
    let audit: ComplianceAudit;
    if (action === "draft") {
      audit = draftDisclosure(s.compliance, snap, id);
      recordComplianceAudit(s, audit);
      save();
      await delay(480 + Math.random() * 220);
    } else if (action === "confirm") {
      audit = confirmDisclosure(s.compliance, snap, id, typeof body.text === "string" ? body.text : undefined);
      recordComplianceAudit(s, audit);
      save();
      await delay(240);
    } else {
      audit = notApplicableDisclosure(s.compliance, snap, id, String(body.reason ?? ""));
      recordComplianceAudit(s, audit);
      save();
      await delay(180);
    }
    const fw = s.compliance.profile.framework;
    const updated = buildDisclosuresView(s.compliance, snap).find((d) => d.id === id);
    if (!updated || !updated.applies_to.includes(fw)) {
      throw new Error("Catatan tidak ditemukan setelah perubahan.");
    }
    return { ...updated } as T;
  }
  if (method === "POST" && path === "/api/compliance/period/close") {
    recordComplianceAudit(s, closePeriod(s.compliance, complianceSnapshot(s)));
    save();
    await delay(380);
    return buildComplianceOverview(s.compliance, complianceSnapshot(s)) as T;
  }
  if (method === "POST" && path === "/api/compliance/period/rollover") {
    recordComplianceAudit(s, rolloverPeriod(s.compliance));
    save();
    await delay(200);
    return buildComplianceOverview(s.compliance, complianceSnapshot(s)) as T;
  }
  if (method === "POST" && path === "/api/compliance/period/reopen") {
    recordComplianceAudit(s, reopenPeriod(s.compliance, String(body.reason ?? "")));
    save();
    await delay(200);
    return buildComplianceOverview(s.compliance, complianceSnapshot(s)) as T;
  }
  if (method === "POST" && path === "/api/journals/manual") {
    const intent = String(body.intent ?? "out") as "out" | "in" | "transfer";
    const date = String(body.date ?? "").trim();
    const amount = Number(body.amount ?? 0);
    const fromCode = String(body.from_account_code ?? "").trim();
    const toCode = String(body.to_account_code ?? "").trim();
    const catCode = String(body.category_account_code ?? "").trim();
    const desc = String(body.description ?? "").trim();
    if (s.compliance.period.status === "closed") {
      throw new Error(`Periode ${s.compliance.period.label} sudah ditutup.`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isSafeInteger(amount) || amount <= 0 || !desc) {
      throw new Error("Lengkapi tanggal, nominal bulat > 0, dan deskripsi.");
    }
    if (intent === "transfer" && fromCode === toCode) {
      throw new Error("Akun asal dan tujuan tidak boleh sama.");
    }
    const lines =
      intent === "out"
        ? [
            { account_code: catCode, debit: amount, credit: 0, memo: desc },
            { account_code: fromCode, debit: 0, credit: amount, memo: `Uang keluar — ${desc}` },
          ]
        : intent === "in"
          ? [
              { account_code: toCode, debit: amount, credit: 0, memo: `Uang masuk — ${desc}` },
              { account_code: catCode, debit: 0, credit: amount, memo: desc },
            ]
          : [
              { account_code: toCode, debit: amount, credit: 0, memo: `Terima transfer — ${desc}` },
              { account_code: fromCode, debit: 0, credit: amount, memo: `Kirim transfer — ${desc}` },
            ];
    const reqDocs =
      intent === "transfer"
        ? [{ key: "transfer_proof", label: "Bukti transfer / slip setoran antar rekening" }]
        : catCode === "6-1000"
          ? [
              { key: "rent_agreement", label: "Perjanjian / kuitansi sewa" },
              { key: "payment_proof", label: "Bukti transfer / pembayaran sewa" },
            ]
          : [{ key: "receipt", label: "Struk / nota / kuitansi" }];
    const seq = s.journals.reduce((max, j) => Math.max(max, j.seq), 0) + 1;
    const id = `JR-${pad4(seq)}`;
    const now = new Date().toISOString();
    const journal: Journal = {
      id,
      seq,
      date,
      description: desc,
      status: "draft",
      confidence: 1,
      reasoning: `Dicatat manual (${intent}) dalam mode demo.`,
      auto_posted: false,
      created_at: now,
      can_reverse: false,
      amount,
      entry_mode: "manual",
      intent,
      required_docs: reqDocs,
      attached_doc_types: [],
      missing_docs: reqDocs,
      has_evidence: false,
      lines,
      sources: [],
    };
    s.journals.push(journal);
    pushAudit(s, now, "user", "journal.manual_created", "journal", id, `Draf manual ${id} (${intent}): ${desc}`);
    save();
    await delay(180);
    return journal as T;
  }
  const evidenceAction = path.match(/^\/api\/journals\/([^/]+)\/evidence$/);
  if (method === "POST" && evidenceAction) {
    const id = decodeURIComponent(evidenceAction[1]);
    const j = s.journals.find((x) => x.id === id);
    if (!j) throw new Error(`Jurnal ${id} tidak ditemukan.`);
    if (j.status === "rejected" || j.status === "reversed") {
      throw new Error(`Tidak dapat melampirkan bukti pada jurnal berstatus ${j.status}.`);
    }
    if (s.compliance.period.status === "closed") {
      throw new Error(`Periode ${s.compliance.period.label} sudah ditutup.`);
    }
    const docId = String(body.document_id ?? `DOC-EV-${Date.now()}`);
    const filename = String(body.filename ?? "bukti.pdf");
    const mime = String(body.mime ?? "application/pdf");
    const sha = String(body.sha256 ?? "");
    const docType = String(body.doc_type ?? "general");
    j.sources = [
      ...(j.sources ?? []),
      {
        document_id: docId,
        filename,
        quote: `Bukti lampiran manual (${docType}) — ${filename}`,
        artifact_url: `indexeddb://${docId}`,
        artifact_mime: mime,
        artifact_sha256: sha,
      },
    ];
    const attached = new Set(j.attached_doc_types ?? []);
    attached.add(docType);
    j.attached_doc_types = [...attached];
    j.has_evidence = true;
    j.missing_docs = (j.required_docs ?? []).filter((d) => !attached.has(d.key));
    pushAudit(s, new Date().toISOString(), "user", "journal.evidence_attached", "journal", id, `Bukti pendukung dilampirkan pada ${id}: ${filename} (${docType})`);
    save();
    await delay(160);
    return { ...j } as T;
  }
  if (method === "POST" && path === "/api/journals") {
    if (s.compliance.period.status === "closed") {
      throw new Error(`Periode ${s.compliance.period.label} sudah ditutup.`);
    }
    const date = String(body.date ?? "").trim();
    const description = String(body.description ?? "").trim();
    const rawLines = Array.isArray(body.lines) ? body.lines : [];
    const post = body.post !== false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !description || rawLines.length < 2) {
      throw new Error("Jurnal tidak valid: lengkapi tanggal, deskripsi, dan minimal dua baris.");
    }
    const lines = rawLines.map((rl) => {
      const l = rl as Record<string, unknown>;
      const debit = Number(l.debit ?? 0);
      const credit = Number(l.credit ?? 0);
      if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit) || debit < 0 || credit < 0) {
        throw new Error("Nominal debit/kredit harus bilangan bulat tidak negatif.");
      }
      if (debit > 0 && credit > 0) {
        throw new Error("Satu baris jurnal tidak boleh memiliki debit dan kredit sekaligus.");
      }
      return {
        account_code: String(l.account_code ?? ""),
        debit,
        credit,
        memo: String(l.memo ?? ""),
      };
    });
    const deb = lines.reduce((sum, l) => sum + l.debit, 0);
    const cred = lines.reduce((sum, l) => sum + l.credit, 0);
    if (deb <= 0 || deb !== cred) {
      throw new Error("Jurnal tidak seimbang: total debit harus sama dengan total kredit.");
    }
    const seq = s.journals.reduce((max, j) => Math.max(max, j.seq), 0) + 1;
    const id = `JR-${pad4(seq)}`;
    const now = new Date().toISOString();
    const journal: Journal = {
      id,
      seq,
      date,
      description,
      status: post ? "posted" : "draft",
      confidence: 1,
      reasoning: "Jurnal manual yang diinput pengguna (mode demo).",
      auto_posted: false,
      created_at: now,
      ...(post ? { posted_at: now } : {}),
      can_reverse: false,
      amount: deb,
      lines,
      sources: [],
    };
    s.journals.push(journal);
    pushAudit(s, now, "user", "journal.manual_created", "journal", id, `Jurnal manual ${id} (${journal.status}): ${description}`);
    save();
    await delay(180);
    return journal as T;
  }
  if (method === "POST" && path === "/api/compliance/transition/step") {
    const id = String(body.id ?? "");
    const audit = setTransitionStep(s.compliance, id, Boolean(body.done));
    recordComplianceAudit(s, audit);
    save();
    await delay(180);
    return buildTransitionPlan(s.compliance, complianceSnapshot(s)) as T;
  }
  if (method === "POST" && path === "/api/compliance/ask") {
    const question = String(body.question ?? "").trim();
    if (!question) throw new Error("Permintaan tidak valid: pertanyaan wajib diisi.");
    const { result, audit } = askReport(s.compliance, complianceSnapshot(s), question);
    recordComplianceAudit(s, audit);
    save();
    await delay(380 + Math.random() * 180);
    return result as T;
  }
  const journalPatch = path.match(/^\/api\/journals\/([^/]+)$/);
  if (method === "PATCH" && journalPatch) {
    const id = decodeURIComponent(journalPatch[1]);
    const j = findJournal(s, id);
    if (j.status !== "draft") {
      throw new Error(`Hanya draf yang dapat diubah (status saat ini: ${j.status}).`);
    }
    if (s.compliance.period.status === "closed") {
      throw new Error(`Periode ${s.compliance.period.label} sudah ditutup.`);
    }
    const date = String(body.date ?? "").trim();
    const description = String(body.description ?? "").trim();
    const rawLines = Array.isArray(body.lines) ? body.lines : [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !description || rawLines.length < 2) {
      throw new Error("Lengkapi tanggal, deskripsi, dan minimal dua baris.");
    }
    const lines = rawLines.map((rl) => {
      const l = rl as Record<string, unknown>;
      const debit = Number(l.debit ?? 0);
      const credit = Number(l.credit ?? 0);
      if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit) || debit < 0 || credit < 0) {
        throw new Error("Nominal debit/kredit harus bilangan bulat tidak negatif.");
      }
      if (debit > 0 && credit > 0) {
        throw new Error("Satu baris jurnal tidak boleh memiliki debit dan kredit sekaligus.");
      }
      return {
        account_code: String(l.account_code ?? ""),
        debit,
        credit,
        memo: String(l.memo ?? ""),
      };
    });
    const deb = lines.reduce((sum, l) => sum + l.debit, 0);
    const cred = lines.reduce((sum, l) => sum + l.credit, 0);
    if (deb <= 0 || deb !== cred) {
      throw new Error("Jurnal tidak seimbang: total debit harus sama dengan total kredit.");
    }
    j.date = date;
    j.description = description;
    j.lines = lines;
    j.amount = deb;
    pushAudit(s, new Date().toISOString(), "user", "journal.draft_updated", "journal", id, `Draf ${id} diperbarui: ${description}`);
    save();
    await delay(140);
    return decorate(s, j) as T;
  }
  const journalDup = path.match(/^\/api\/journals\/([^/]+)\/duplicate$/);
  if (method === "POST" && journalDup) {
    const id = decodeURIComponent(journalDup[1]);
    const src = findJournal(s, id);
    if (s.compliance.period.status === "closed") {
      throw new Error(`Periode ${s.compliance.period.label} sudah ditutup.`);
    }
    const seq = s.journals.reduce((max, x) => Math.max(max, x.seq), 0) + 1;
    const newId = `JR-${pad4(seq)}`;
    const now = new Date().toISOString();
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const dup: Journal = {
      id: newId,
      seq,
      date: today,
      description: src.description,
      status: "draft",
      confidence: 1,
      reasoning: `Duplikat dari ${src.id} (mode demo).`,
      auto_posted: false,
      created_at: now,
      can_reverse: false,
      amount: src.lines.reduce((sum, l) => sum + l.debit, 0),
      entry_mode: "manual",
      intent: src.intent,
      lines: src.lines.map((l) => ({ ...l })),
      sources: [],
    };
    s.journals.push(dup);
    pushAudit(s, now, "user", "journal.duplicated", "journal", newId, `Duplikat ${src.id} → draf ${newId}`);
    save();
    await delay(140);
    return decorate(s, dup) as T;
  }
  if (method === "POST" && path === "/api/journals/approve-batch") {
    if (s.compliance.period.status === "closed") {
      throw new Error(`Periode ${s.compliance.period.label} sudah ditutup.`);
    }
    const minConfidence = typeof body.min_confidence === "number" ? body.min_confidence : 0.95;
    const drafts = s.journals.filter((j) => j.status === "draft");
    const approvedIds: string[] = [];
    const skippedIds: string[] = [];
    for (const d of drafts) {
      if (d.confidence < minConfidence || (d.entry_mode === "manual" && d.missing_docs && d.missing_docs.length > 0)) {
        skippedIds.push(d.id);
        continue;
      }
      await approve(d.id);
      approvedIds.push(d.id);
    }
    return {
      approved_count: approvedIds.length,
      approved_ids: approvedIds,
      skipped_count: skippedIds.length,
      skipped_ids: skippedIds,
    } as T;
  }
  const journalAction = path.match(/^\/api\/journals\/([^/]+)\/(approve|reject|reverse)$/);
  if (method === "POST" && journalAction) {
    const id = decodeURIComponent(journalAction[1]);
    const action = journalAction[2];
    if (action === "approve") return (await approve(id)) as T;
    if (action === "reject") return (await reject(id, typeof body.reason === "string" ? body.reason : undefined)) as T;
    return (await reverse(id)) as T;
  }
  if (method === "POST" && path === "/api/ask") {
    const question = String(body.question ?? "").trim();
    if (!question) throw new Error("Permintaan tidak valid: pertanyaan wajib diisi.");
    await delay(520 + Math.random() * 260);
    const result = buildAnswer(s, question);
    const context = sanitizeAskContext(body.context);
    const detail: Record<string, unknown> = { intent: result.intent };
    if (context.route) detail.route = context.route;
    if (context.tab) detail.tab = context.tab;
    if (context.month) detail.month = context.month;
    if (context.journal_id) detail.journal_id = context.journal_id;
    if (context.draft_id) detail.draft_id = context.draft_id;
    const where = context.route ? ` · ${context.route}${context.tab ? ` (${context.tab})` : ""}` : "";
    pushAudit(s, new Date().toISOString(), "user", "question.asked", "question", result.intent, `Pertanyaan dijawab (${result.intent}${where}): ${truncate(question, 120)}`, detail);
    save();
    return result as T;
  }
  if (method === "POST" && path === "/api/onboarding/setup") {
    throw new Error("Perusahaan sudah diinisialisasi pada mode demo.");
  }
  if (method === "POST" && path === "/api/counterparties") {
    const name = String(body.name ?? "").trim();
    const norm = normalizeMockName(name);
    if (!norm) throw new Error("Nama vendor/pelanggan wajib diisi.");
    const dir = String(body.default_direction ?? "out") === "in" ? "in" : "out";
    const code = String(body.default_account_code ?? "").trim();
    const acc = ACCOUNTS.find((a) => a.code === code);
    if (!acc) throw new Error("Kode akun tidak ditemukan.");
    const list = readMockCounterparties();
    if (list.some((c) => c.normalized_name === norm)) throw new Error(`Vendor/pelanggan "${name}" sudah terdaftar.`);
    const now = new Date().toISOString();
    const cp: MockCounterparty = {
      id: `cp_${Date.now().toString(36)}`,
      name,
      normalized_name: norm,
      aliases: Array.isArray(body.aliases) ? body.aliases.map((x) => String(x).trim()).filter(Boolean) : [],
      default_account_code: code,
      default_account_name: acc.name,
      default_direction: dir,
      tax_pkp: typeof body.tax_pkp === "boolean" ? body.tax_pkp : null,
      hit_count: 1,
      last_seen_at: now,
      updated_at: now,
    };
    writeMockCounterparties([cp, ...list]);
    return cp as T;
  }
  const cpMatch = path.match(/^\/api\/counterparties\/([^/]+)$/);
  if (cpMatch && method === "PATCH") {
    const id = decodeURIComponent(cpMatch[1]);
    const list = readMockCounterparties();
    const idx = list.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error("Data tidak ditemukan.");
    const cur = { ...list[idx] };
    if (typeof body.name === "string") {
      cur.name = body.name.trim();
      cur.normalized_name = normalizeMockName(cur.name);
    }
    if (Array.isArray(body.aliases)) {
      cur.aliases = body.aliases.map((x) => String(x).trim()).filter(Boolean);
    }
    if (typeof body.default_account_code === "string") {
      const acc = ACCOUNTS.find((a) => a.code === body.default_account_code);
      if (!acc) throw new Error("Kode akun tidak ditemukan.");
      cur.default_account_code = acc.code;
      cur.default_account_name = acc.name;
    }
    if (body.default_direction === "in" || body.default_direction === "out") {
      cur.default_direction = body.default_direction;
    }
    if (body.clear_tax_pkp) cur.tax_pkp = null;
    else if (typeof body.tax_pkp === "boolean") cur.tax_pkp = body.tax_pkp;
    cur.updated_at = new Date().toISOString();
    list[idx] = cur;
    writeMockCounterparties(list);
    return cur as T;
  }
  if (cpMatch && method === "DELETE") {
    const id = decodeURIComponent(cpMatch[1]);
    const list = readMockCounterparties();
    const next = list.filter((c) => c.id !== id);
    if (next.length === list.length) throw new Error("Data tidak ditemukan.");
    writeMockCounterparties(next);
    return { deleted: true, id } as T;
  }
  if (method === "POST" && path === "/api/demo/seed") {
    if (s.documents.length > 0) throw new Error("Basis data sudah berisi data; seed dilewati.");
    return buildOverview(s) as unknown as T;
  }
  throw new Error(`Endpoint mock tidak dikenal: ${method} ${path}`);
}

interface MockCounterparty {
  id: string;
  name: string;
  normalized_name: string;
  aliases: string[];
  default_account_code: string;
  default_account_name: string;
  default_direction: "in" | "out";
  tax_pkp: boolean | null;
  hit_count: number;
  last_seen_at: string;
  updated_at: string;
}

const MOCK_CP_KEY = "kenshi:counterparties:v1";
const normalizeMockName = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function readMockCounterparties(): MockCounterparty[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MOCK_CP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeMockCounterparties(list: MockCounterparty[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MOCK_CP_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}
