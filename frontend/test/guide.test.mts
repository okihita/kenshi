import test from "node:test";
import assert from "node:assert/strict";
import {
  GUIDE_STEPS,
  GUIDE_STORAGE_KEY,
  GUIDE_STEP_ACTIONS,
  createGuideStore,
  dismissGuideSummary,
  guideStepForPath,
  isGuideStepComplete,
  markGuideAutoOpened,
  markGuideVisited,
  parseGuideStore,
  resolveGuide,
  restartGuide,
} from "../src/lib/guide.ts";

const at = (id: number, action: string) => ({ id, action });

test("guide steps are the five calm onboarding steps in order", () => {
  assert.equal(GUIDE_STEPS.length, 5);
  assert.deepEqual(
    GUIDE_STEPS.map((s) => s.id),
    ["document", "agent", "review", "report", "ask"],
  );
  assert.deepEqual(
    GUIDE_STEPS.map((s) => s.ordinal),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    GUIDE_STEPS.map((s) => s.href),
    ["/box", "/box", "/review", "/ledger", "/ask"],
  );
  assert.equal(GUIDE_STEPS[4].cta, "Tanya sekarang");
  assert.match(GUIDE_STORAGE_KEY, /^kenshi\.guide\./);
});

test("createGuideStore captures the baseline id so seeded activity does not pre-tick steps", () => {
  const seeded = [
    at(1, "document.ingested"),
    at(2, "agent.run"),
    at(3, "journal.approved"),
    at(4, "question.asked"),
    at(10, "period.closed"),
  ];
  const store = createGuideStore(seeded, "2026-12-23T08:00:00.000Z");
  assert.equal(store.version, 1);
  assert.equal(store.baseline_event_id, 10);
  assert.deepEqual(store.visited, []);
  assert.equal(store.auto_opened, false);
  assert.equal(store.summary_dismissed, false);

  const view = resolveGuide(store, seeded);
  assert.equal(view.completed, 0);
  assert.equal(view.total, 5);
  assert.equal(view.allDone, false);
  assert.equal(view.activeStep?.id, "document");
  assert.equal(view.nextStep?.id, "document");
  assert.equal(view.steps[0].state, "active");
  assert.deepEqual(
    view.steps.map((s) => s.state),
    ["active", "upcoming", "upcoming", "upcoming", "upcoming"],
  );
  // Even though the seeded audit contains these actions, their ids are ≤ baseline.
  for (const id of ["document", "agent", "review", "ask"] as const) {
    assert.equal(isGuideStepComplete(id, store, seeded), false);
  }
});

test("guide advances on real audit events after the baseline, not on earlier ones", () => {
  const seeded = [at(50, "document.ingested"), at(51, "agent.run")];
  const store = createGuideStore(seeded, "2026-12-23T08:00:00.000Z");
  const events = [...seeded];

  // A new document ingest (id > 51) completes step 1 and makes step 2 active.
  events.push(at(52, "document.ingested"));
  let view = resolveGuide(store, events);
  assert.equal(view.completed, 1);
  assert.equal(view.steps[0].complete, true);
  assert.equal(view.steps[1].state, "active");
  assert.equal(view.activeStep?.id, "agent");

  // Rejected drafts also count as reviewing a draft (human decision).
  events.push(at(53, "agent.run"), at(54, "journal.rejected"));
  view = resolveGuide(store, events);
  assert.equal(view.completed, 3);
  assert.equal(view.activeStep?.id, "report");
  assert.equal(view.steps[2].complete, true);

  // Report step is visit-driven, not audit-driven.
  assert.equal(isGuideStepComplete("report", store, events), false);
  const visited = markGuideVisited(store, "report");
  view = resolveGuide(visited, events);
  assert.equal(view.completed, 4);
  assert.equal(view.activeStep?.id, "ask");

  // Asking in either the panel or the full report/tanya drawer completes step 5.
  events.push(at(55, "report.question_asked"));
  view = resolveGuide(visited, events);
  assert.equal(view.allDone, true);
  assert.equal(view.completed, 5);
  assert.equal(view.activeStep, null);
  assert.equal(view.nextStep, null);
  assert.ok(view.steps.every((s) => s.state === "done"));

  // Event ids at or below the baseline never count.
  const stale = resolveGuide(store, [at(50, "document.ingested"), at(51, "agent.run"), at(45, "question.asked")]);
  assert.equal(stale.completed, 0);
});

test("approved drafts and question.asked complete their steps; paths map to the report step", () => {
  const store = createGuideStore([], "2026-12-23T08:00:00.000Z");
  const view = resolveGuide(store, [at(1, "journal.approved"), at(2, "question.asked")]);
  assert.equal(view.steps[2].complete, true);
  assert.equal(view.steps[4].complete, true);
  assert.equal(GUIDE_STEP_ACTIONS.review.includes("journal.approved"), true);
  assert.equal(GUIDE_STEP_ACTIONS.ask.includes("question.asked"), true);

  assert.equal(guideStepForPath("/ledger"), "report");
  assert.equal(guideStepForPath("/ledger/"), "report");
  assert.equal(guideStepForPath("/laporan"), "report");
  assert.equal(guideStepForPath("/laporan/"), "report");
  assert.equal(guideStepForPath("/"), null);
  assert.equal(guideStepForPath("/box"), null);
  assert.equal(guideStepForPath("/ask"), null);
  assert.equal(guideStepForPath("/settings"), null);

  // Visiting twice is idempotent (same array, no duplicate "report").
  const once = markGuideVisited(store, "report");
  const twice = markGuideVisited(once, "report");
  assert.equal(twice, once);
  assert.deepEqual(twice.visited, ["report"]);
});

test("restart resets progress against current activity while keeping auto-open spent", () => {
  const store = markGuideAutoOpened(createGuideStore([at(5, "document.ingested")], "2026-12-23T08:00:00.000Z"));
  const visited = markGuideVisited(store, "report");
  const current = [at(5, "document.ingested"), at(11, "document.ingested"), at(12, "agent.run")];
  assert.equal(resolveGuide(visited, current).completed, 3);

  const restarted = restartGuide(visited, current, "2026-12-24T08:00:00.000Z");
  assert.equal(restarted.baseline_event_id, 12);
  assert.equal(restarted.started_at, "2026-12-24T08:00:00.000Z");
  assert.deepEqual(restarted.visited, []);
  assert.equal(restarted.auto_opened, true);
  assert.equal(restarted.summary_dismissed, false);
  const view = resolveGuide(restarted, current);
  assert.equal(view.completed, 0);
  assert.equal(view.activeStep?.id, "document");
});

test("dismissing the summary hides only the Ringkasan card and persists in the parsed store", () => {
  const store = markGuideAutoOpened(createGuideStore([], "2026-12-23T08:00:00.000Z"));
  const dismissed = dismissGuideSummary(store);
  assert.equal(dismissed.summary_dismissed, true);
  assert.equal(dismissed.auto_opened, true);
  assert.equal(dismissGuideSummary(dismissed), dismissed);
  assert.deepEqual(parseGuideStore(JSON.parse(JSON.stringify(dismissed))), dismissed);
  // Restarting brings the Ringkasan card back.
  assert.equal(restartGuide(dismissed, [], "2026-12-23T09:00:00.000Z").summary_dismissed, false);
});

test("parseGuideStore rejects malformed or stale guide data", () => {
  const valid = createGuideStore([], "2026-12-23T08:00:00.000Z");
  assert.deepEqual(parseGuideStore(valid), valid);

  assert.equal(parseGuideStore(null), null);
  assert.equal(parseGuideStore([]), null);
  assert.equal(parseGuideStore({ ...valid, version: 2 }), null);
  assert.equal(parseGuideStore({ ...valid, started_at: "" }), null);
  assert.equal(parseGuideStore({ ...valid, baseline_event_id: -1 }), null);
  assert.equal(parseGuideStore({ ...valid, baseline_event_id: "10" }), null);
  assert.equal(parseGuideStore({ ...valid, visited: ["unknown"] }), null);
  assert.equal(parseGuideStore({ ...valid, auto_opened: "yes" }), null);
  // Missing summary_dismissed on older/partial data defaults to false rather than failing.
  const withoutFlag = { ...valid, summary_dismissed: undefined };
  assert.equal(parseGuideStore(withoutFlag)?.summary_dismissed, false);
  // Duplicate visited ids are deduplicated.
  assert.deepEqual(parseGuideStore({ ...valid, visited: ["report", "report"] })?.visited, ["report"]);
});
