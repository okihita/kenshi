import test from "node:test";
import assert from "node:assert/strict";
import {
  actionsForIntent,
  contextLabelForContext,
  DEFAULT_SUGGESTIONS,
  formatScopeLabel,
  guardQuestion,
  railVisibleForPath,
  routeLabelForPath,
  suggestionsForContext,
} from "../src/lib/assistant.ts";
import { buildAnswer, buildChatSnapshot, mockGet, mockSend, resetMockState } from "../src/lib/mock/engine.ts";
import { buildSeedState } from "../src/lib/mock/seed.ts";
import type { AskContext, AskResult, AuditEvent } from "../src/lib/api.ts";

const TODAY = "2026-12";

// ----------------------------------------------------------- context + chips

test("route labels and context labels", () => {
  assert.equal(routeLabelForPath("/"), "Ringkasan");
  assert.equal(routeLabelForPath("/box"), "AI Box");
  assert.equal(routeLabelForPath("/ledger/"), "Buku besar");
  assert.equal(routeLabelForPath("/kepatuhan/tutup"), "Tutup periode");
  assert.equal(routeLabelForPath("/tidak-ada"), "Halaman ini");
  assert.equal(railVisibleForPath("/"), true);
  assert.equal(railVisibleForPath("/ledger"), true);
  assert.equal(railVisibleForPath("/ask"), false);
  assert.equal(railVisibleForPath("/ask/"), false);

  assert.equal(contextLabelForContext(null), "Ringkasan");
  assert.equal(contextLabelForContext({ route: "/review", route_label: "Persetujuan" }), "Persetujuan");
  assert.equal(
    contextLabelForContext({ route: "/ledger", route_label: "Buku besar", tab: "tax" }),
    "Buku besar · PPN",
  );
  assert.equal(
    contextLabelForContext({ route: "/laporan", route_label: "Laporan keuangan", tab: "tax" }),
    "Laporan keuangan · Rekonsiliasi fiskal",
  );
  assert.equal(contextLabelForContext({ route: "/kepatuhan/tutup", tab: "ringkasan" }), "Tutup periode");
});

test("suggestions are bounded and context aware", () => {
  const routes = ["/", "/box", "/review", "/ledger", "/laporan", "/kepatuhan", "/kepatuhan/tutup", "/settings"];
  for (const route of routes) {
    const suggestions = suggestionsForContext({ route });
    assert.ok(suggestions.length >= 3 && suggestions.length <= 4, `count for ${route}`);
    assert.ok(suggestions.every((q) => q.trim().length > 0), `non-empty for ${route}`);
  }
  assert.deepEqual(suggestionsForContext({ route: "/tidak-ada" }), DEFAULT_SUGGESTIONS);
  assert.deepEqual(suggestionsForContext(null), DEFAULT_SUGGESTIONS);

  const pl = suggestionsForContext({ route: "/ledger", tab: "pl" });
  const tb = suggestionsForContext({ route: "/ledger", tab: "tb" });
  const tax = suggestionsForContext({ route: "/ledger", tab: "tax" });
  assert.notDeepEqual(pl, tb);
  assert.notDeepEqual(pl, tax);
  assert.ok(tax.includes("Berapa pajak bulan ini?"));
  assert.ok(tb.includes("Berapa saldo kas dan bank?"));
});

// ------------------------------------------------------------------- guards

test("guard: write requests are refused with the right destination", () => {
  const cases: Array<{ q: string; href: string | null }> = [
    { q: "Tolong setujui draf JR-0083", href: "/review" },
    { q: "Setujui draf JR-0083", href: "/review" },
    { q: "tolong tolak draf ini", href: "/review" },
    { q: "Bisa kamu memposting jurnal ini?", href: "/review" },
    { q: "saya ingin setujui draf", href: "/review" },
    { q: "batalkan jurnal JR-0040", href: "/review" },
    { q: "buatkan jurnal untuk sewa", href: "/box" },
    { q: "Tolong unggah dokumen ini", href: "/box" },
    { q: "jalankan agen sekarang", href: "/box" },
    { q: "tutup periode sekarang", href: "/kepatuhan/tutup" },
    { q: "reset data demo", href: "/settings" },
  ];
  for (const c of cases) {
    const guard = guardQuestion(c.q);
    assert.ok(guard, `expected guard for: ${c.q}`);
    assert.equal(guard.intent, "guard_action", c.q);
    assert.match(guard.answer, /hanya membaca buku besar/);
    assert.ok(guard.actions.length <= 3, `at most 3 actions for: ${c.q}`);
    assert.equal(new Set(guard.actions.map((a) => a.href)).size, guard.actions.length, `unique actions: ${c.q}`);
    if (c.href) {
      assert.ok(
        guard.actions.some((a) => a.href === c.href),
        `expected action ${c.href} for: ${c.q} (got ${JSON.stringify(guard.actions)})`,
      );
    }
  }
  // A request with no obvious destination still refuses, without inventing one.
  const unknown = guardQuestion("hapus jurnal yang salah");
  assert.ok(unknown);
  assert.equal(unknown.intent, "guard_action");
});

test("guard: read-only questions mentioning the same verbs are not refused", () => {
  const allowed = [
    "Berapa draf yang menunggu persetujuan?",
    "Apakah saya harus setujui draf ini?",
    "Apakah saya perlu menyetujui draf ini?",
    "Siapa yang menyetujui draf JR-0083?",
    "Berapa jurnal yang diposting?",
    "Berapa pajak bulan ini?",
    "Boleh minta ringkasan November?",
    "Bisa jelaskan margin November?",
    "Kenapa laba November turun?",
    "Berapa saldo kas dan bank?",
  ];
  for (const q of allowed) {
    assert.equal(guardQuestion(q), null, `should not be guarded: ${q}`);
  }
});

test("guard: unrelated topics are out of scope", () => {
  for (const q of ["Buatkan caption instagram untuk promo kopi", "Tulis puisi tentang kopi", "Bagaimana cuaca besok?", "siapa pemenang pertandingan film itu?"]) {
    const guard = guardQuestion(q);
    assert.ok(guard, q);
    assert.equal(guard.intent, "guard_scope", q);
    assert.deepEqual(guard.actions, [{ label: "Buka ringkasan", href: "/" }]);
    assert.match(guard.answer, /hanya menjawab pertanyaan tentang \*{0,2}pembukuan/);
  }
  for (const q of ["Berapa pajak bulan ini?", "Berapa saldo kas dan bank?", "Buatkan ringkasan kondisi bisnis"]) {
    const guard = guardQuestion(q);
    assert.ok(!guard || guard.intent !== "guard_scope", q);
  }
});

// ------------------------------------------------------------------ actions

test("actions per intent", () => {
  assert.deepEqual(actionsForIntent("margin", 3), [{ label: "Buka laba rugi", href: "/ledger?tab=pl" }]);
  assert.deepEqual(actionsForIntent("expenses", 3), [{ label: "Buka laba rugi", href: "/ledger?tab=pl" }]);
  assert.deepEqual(actionsForIntent("revenue", 3), [{ label: "Buka laba rugi", href: "/ledger?tab=pl" }]);
  assert.deepEqual(actionsForIntent("profit", 3), [{ label: "Buka laba rugi", href: "/ledger?tab=pl" }]);
  assert.deepEqual(actionsForIntent("cash", 3), [{ label: "Buka neraca saldo", href: "/ledger?tab=tb" }]);
  assert.deepEqual(actionsForIntent("receivables_payables", 3), [{ label: "Buka neraca saldo", href: "/ledger?tab=tb" }]);
  assert.deepEqual(actionsForIntent("tax", 3), [{ label: "Buka PPN", href: "/ledger?tab=tax" }]);
  assert.deepEqual(actionsForIntent("summary", 3), [{ label: "Buka buku besar", href: "/ledger" }]);
  assert.deepEqual(actionsForIntent("pending", 3), [{ label: "Tinjau 3 draf", href: "/review" }]);
  assert.deepEqual(actionsForIntent("pending", 0), [{ label: "Buka persetujuan", href: "/review" }]);
  assert.deepEqual(actionsForIntent("guard_action", 3), []);
  assert.deepEqual(actionsForIntent("tidak_dikenal", 3), []);
});

test("scope label formatting", () => {
  assert.equal(
    formatScopeLabel(38, ["Jun 2026", "Jul 2026", "Nov 2026"]),
    "Dihitung dari 38 jurnal posted · Jun 2026–Nov 2026",
  );
  assert.equal(formatScopeLabel(10, ["Nov 2026"]), "Dihitung dari 10 jurnal posted · Nov 2026");
  assert.equal(formatScopeLabel(5, ["Jun 2026", "Jun 2026"]), "Dihitung dari 5 jurnal posted · Jun 2026");
  assert.equal(formatScopeLabel(0, []), "Belum ada jurnal posted");
});

// ------------------------------------------------------- deterministic answers

test("buildAnswer: intents carry scope, sources and actions on the seed", () => {
  const seed = buildSeedState();
  const drafts = seed.journals.filter((j) => j.status === "draft");
  const postedCount = seed.journals.filter((j) => j.status === "posted" || j.status === "reversed").length;
  const scopePrefix = `Dihitung dari ${postedCount} jurnal posted · `;

  const cases: Array<{ q: string; intent: string; href: string }> = [
    { q: "Kenapa margin November turun?", intent: "margin", href: "/ledger?tab=pl" },
    { q: "Ke mana uang pergi bulan ini?", intent: "expenses", href: "/ledger?tab=pl" },
    { q: "Berapa laba bersih November?", intent: "profit", href: "/ledger?tab=pl" },
    { q: "Berapa penjualan bulan ini?", intent: "revenue", href: "/ledger?tab=pl" },
    { q: "Berapa pajak bulan ini?", intent: "tax", href: "/ledger?tab=tax" },
    { q: "Berapa saldo kas dan bank?", intent: "cash", href: "/ledger?tab=tb" },
    { q: "Berapa utang dan piutang?", intent: "receivables_payables", href: "/ledger?tab=tb" },
    { q: "Berikan ringkasan kondisi bisnis", intent: "summary", href: "/ledger" },
    { q: "Berapa draf yang menunggu persetujuan?", intent: "pending", href: "/review" },
  ];
  for (const c of cases) {
    const res = buildAnswer(seed, c.q, TODAY);
    assert.equal(res.intent, c.intent, c.q);
    assert.ok(res.scope_label?.startsWith(scopePrefix), `${c.q}: ${res.scope_label}`);
    assert.ok(res.scope_label?.includes("Nov 2026"), `${c.q}: scope range`);
    assert.ok(res.answer.length > 30, `${c.q}: answer length`);
    assert.ok(res.actions?.some((a) => a.href === c.href), `${c.q}: action ${c.href}`);
    for (const s of res.sources) {
      assert.match(s.journal_id, /^JR-\d{4}$/, `${c.q}: source id`);
      assert.ok(s.label.length > 0, `${c.q}: source label`);
    }
  }

  // Margin answer is computed from the seed, not a canned string.
  const margin = buildAnswer(seed, "Kenapa margin November turun?", TODAY);
  assert.match(margin.answer, /Margin kotor Nov 2026 (turun|naik|stabil) dari/);
  assert.ok(margin.sources.length > 0, "margin cites journals");
  assert.ok(margin.sources.every((s) => s.journal_id.length === 7));

  // Cash answer now cites its bank/cash journals.
  const cash = buildAnswer(seed, "Berapa saldo kas dan bank?", TODAY);
  assert.match(cash.answer, /Total kas & bank: Rp/);

  // Profit answer includes the pending-draft caveat when drafts exist.
  const profit = buildAnswer(seed, "Berapa laba bersih November?", TODAY);
  assert.match(profit.answer, /Laba bersih Nov 2026 sebesar Rp/);
  if (drafts.length > 0) assert.match(profit.answer, new RegExp(`${drafts.length} draf senilai Rp`));

  // Read-only question about drafts lands on the pending intent, not the guard.
  const pendingRead = buildAnswer(seed, "Apakah saya harus setujui draf ini?", TODAY);
  assert.equal(pendingRead.intent, "pending");
});

test("buildAnswer: pending intent lists drafts and links to Persetujuan", () => {
  const seed = buildSeedState();
  const drafts = seed.journals.filter((j) => j.status === "draft");
  const res = buildAnswer(seed, "Berapa draf yang menunggu persetujuan?", TODAY);
  assert.equal(res.intent, "pending");
  assert.equal(res.sources.length, 0);
  assert.deepEqual(res.actions, [{ label: `Tinjau ${drafts.length} draf`, href: "/review" }]);
  assert.ok(res.answer.includes(`Ada ${drafts.length} draf senilai Rp`));
  for (const d of drafts.slice(0, 3)) {
    assert.ok(res.answer.includes(`• ${d.id} — ${d.description}`), `lists ${d.id}`);
  }
  if (drafts.length > 3) assert.ok(res.answer.includes(`…dan ${drafts.length - 3} draf lain.`));

  // Empty queue path.
  const cleared = buildSeedState();
  cleared.journals = cleared.journals.filter((j) => j.status !== "draft");
  const empty = buildAnswer(cleared, "Berapa draf yang menunggu persetujuan?", TODAY);
  assert.equal(empty.intent, "pending");
  assert.match(empty.answer, /Tidak ada draf yang menunggu persetujuan/);
  assert.deepEqual(empty.actions, [{ label: "Buka persetujuan", href: "/review" }]);
});

test("buildAnswer: guards answer before intent routing", () => {
  const seed = buildSeedState();
  const action = buildAnswer(seed, "Tolong setujui draf JR-0083", TODAY);
  assert.equal(action.intent, "guard_action");
  assert.match(action.answer, /Saya hanya membaca buku besar/);
  assert.equal(action.sources.length, 0);
  assert.ok(action.actions?.some((a) => a.href === "/review"));
  assert.ok(action.scope_label?.startsWith("Dihitung dari "));

  const scope = buildAnswer(seed, "Buatkan caption instagram untuk promo kopi", TODAY);
  assert.equal(scope.intent, "guard_scope");
  assert.deepEqual(scope.actions, [{ label: "Buka ringkasan", href: "/" }]);
  assert.equal(scope.sources.length, 0);
});

// ----------------------------------------------------------- mock API audit

test("POST /api/ask records sanitized context in the audit trail", async () => {
  resetMockState();
  const context: AskContext & { ignored?: string } = {
    route: "/ledger",
    route_label: "Buku besar",
    tab: "tax",
    ignored: "never-copied",
  };
  const res = await mockSend<AskResult>("/api/ask", "POST", {
    question: "Berapa pajak bulan ini?",
    context: { ...context, month: "   ", journal_id: "JR-0070" },
  });
  assert.equal(res.intent, "tax");
  assert.match(res.scope_label ?? "", /^Dihitung dari \d+ jurnal posted · /);
  assert.deepEqual(res.actions, [{ label: "Buka PPN", href: "/ledger?tab=tax" }]);

  const audit = await mockGet<{ events: AuditEvent[] }>("/api/audit?limit=1");
  const latest = audit.events[0];
  const detail = latest.detail as Record<string, unknown>;
  assert.equal(latest.action, "question.asked");
  assert.equal(latest.entity_id, "tax");
  assert.match(latest.summary, /Pertanyaan dijawab \(tax · \/ledger \(tax\)\)/);
  assert.equal(detail.intent, "tax");
  assert.equal(detail.route, "/ledger");
  assert.equal(detail.tab, "tax");
  assert.equal(detail.journal_id, "JR-0070");
  assert.ok(!("month" in detail), "blank month is dropped");
  assert.ok(!("ignored" in detail), "unknown keys are dropped");
});

// ----------------------------------------------------------- LLM snapshot

test("buildChatSnapshot exposes compact grounded ledger facts for the optional LLM bridge", () => {
  resetMockState();
  const snap = buildChatSnapshot();
  assert.equal(snap.data_source, "mock");
  assert.equal(snap.company, "CV Kopi Lereng Merbabu");
  assert.equal(snap.currency, "IDR");
  assert.ok(snap.months.length >= 6, "monthly P&L rows included");
  const nov = snap.months.find((m) => m.month === "2026-11");
  assert.ok(nov, "Nov 2026 P&L present");
  assert.equal(nov?.revenue, 88000000);
  assert.equal(nov?.net_profit, 46555000);
  assert.equal(nov?.gross_margin, 0.808);

  const bank = snap.balances.find((b) => b.code === "1-1100");
  assert.equal(bank?.name, "Bank BCA");
  assert.equal(bank?.balance, 278870000);
  assert.equal(snap.posted_journals, 80);
  assert.ok(snap.recent_posted_journals.length > 0 && snap.recent_posted_journals.length <= 18);
  assert.ok(snap.recent_posted_journals.every((j) => /^JR-\d{4}$/.test(j.id) && j.lines.length >= 2));
  assert.equal(snap.pending_drafts.length, 3);
  assert.equal(snap.totals.pending_count, 3);
  assert.equal(snap.totals.pending_total, 9700000);
  assert.equal(typeof snap.vat.payable, "number");
  assert.ok(snap.vat.output_vat >= 0 && snap.vat.input_vat >= 0);
  assert.ok(!JSON.stringify(snap).includes("kenshi.mock.state"), "no raw localStorage key leaks into snapshot");
});
