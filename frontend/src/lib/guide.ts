/**
 * Deterministic "Panduan" onboarding guide.
 *
 * Every step is checked against real activity: new audit events after the
 * guide's baseline event id (documents, agent runs, review decisions,
 * questions) or a recorded visit to the ledger/report pages. Nothing here
 * calls an LLM, and a seeded demo starts uncompleted because the baseline is
 * captured when the guide is first created.
 */

export type GuideStepId = "document" | "agent" | "review" | "report" | "ask";

export interface GuideAuditEvent {
  id: number;
  action: string;
}

export interface GuideStepDef {
  id: GuideStepId;
  ordinal: number;
  title: string;
  description: string;
  href: string;
  cta: string;
}

export interface GuideStepState extends GuideStepDef {
  complete: boolean;
  state: "done" | "active" | "upcoming";
}

export interface GuideStore {
  version: 1;
  started_at: string;
  baseline_event_id: number;
  visited: GuideStepId[];
  auto_opened: boolean;
  summary_dismissed: boolean;
}

export interface GuideView {
  store: GuideStore;
  steps: GuideStepState[];
  completed: number;
  total: number;
  activeStep: GuideStepState | null;
  nextStep: GuideStepState | null;
  allDone: boolean;
}

export const GUIDE_STORAGE_KEY = "kenshi.guide.v1";

export const GUIDE_STEPS: readonly GuideStepDef[] = [
  {
    id: "document",
    ordinal: 1,
    title: "Masukkan dokumen pertama",
    description:
      "Buka AI Box, pilih salah satu contoh nyata (invoice PDF, mutasi PDF, faktur PPN, atau foto struk), atau unggah dokumen sendiri.",
    href: "/box",
    cta: "Buka AI Box",
  },
  {
    id: "agent",
    ordinal: 2,
    title: "Jalankan agen",
    description:
      "Di AI Box, tekan Jalankan agen. Baris dokumen dibaca, dicocokkan, dan disusun menjadi draf jurnal seimbang.",
    href: "/box",
    cta: "Jalankan agen",
  },
  {
    id: "review",
    ordinal: 3,
    title: "Tinjau satu draf",
    description:
      "Buka Persetujuan, periksa satu draf beserta sumbernya, lalu setujui untuk memposting atau tolak dengan alasan.",
    href: "/review",
    cta: "Buka Persetujuan",
  },
  {
    id: "report",
    ordinal: 4,
    title: "Lihat angka di Buku besar",
    description:
      "Buka Buku besar atau Laporan keuangan untuk melihat jurnal posted dan laporan yang dihitung darinya.",
    href: "/ledger",
    cta: "Buka Buku besar",
  },
  {
    id: "ask",
    ordinal: 5,
    title: "Tanyakan sesuatu",
    description:
      "Pakai Tanya buku untuk bertanya tentang angka yang baru Anda lihat — jawabannya menyebut sumber jurnal.",
    href: "/ask",
    cta: "Tanya sekarang",
  },
] as const;

/** Audit actions that complete each write-driven step (compared against the baseline id). */
export const GUIDE_STEP_ACTIONS: Record<Exclude<GuideStepId, "report">, readonly string[]> = {
  document: ["document.ingested"],
  agent: ["agent.run"],
  review: ["journal.approved", "journal.rejected"],
  ask: ["question.asked", "report.question_asked"],
};

const STEP_IDS: GuideStepId[] = ["document", "agent", "review", "report", "ask"];

function maxEventId(events: readonly GuideAuditEvent[]): number {
  let max = 0;
  for (const event of events) {
    if (Number.isFinite(event.id) && event.id > max) max = event.id;
  }
  return max;
}

export function createGuideStore(events: readonly GuideAuditEvent[], nowIso: string): GuideStore {
  return {
    version: 1,
    started_at: nowIso,
    baseline_event_id: maxEventId(events),
    visited: [],
    auto_opened: false,
    summary_dismissed: false,
  };
}

export function isGuideStepComplete(
  stepId: GuideStepId,
  store: GuideStore,
  events: readonly GuideAuditEvent[],
): boolean {
  if (stepId === "report") return store.visited.includes("report");
  const actions = GUIDE_STEP_ACTIONS[stepId];
  return events.some((event) => event.id > store.baseline_event_id && actions.includes(event.action));
}

export function resolveGuide(store: GuideStore, events: readonly GuideAuditEvent[]): GuideView {
  let activeTaken = false;
  const steps: GuideStepState[] = GUIDE_STEPS.map((step) => {
    const complete = isGuideStepComplete(step.id, store, events);
    const state: GuideStepState["state"] = complete ? "done" : activeTaken ? "upcoming" : "active";
    if (!complete) activeTaken = true;
    return { ...step, complete, state };
  });
  const completed = steps.filter((step) => step.complete).length;
  const activeStep = steps.find((step) => step.state === "active") ?? null;
  return {
    store,
    steps,
    completed,
    total: steps.length,
    activeStep,
    nextStep: activeStep,
    allDone: completed === steps.length,
  };
}

/** The only reading step currently tracked by pathname is the ledger/report visit. */
export function guideStepForPath(pathname: string): GuideStepId | null {
  if (pathname === "/ledger" || pathname.startsWith("/ledger/")) return "report";
  if (pathname === "/laporan" || pathname.startsWith("/laporan/")) return "report";
  return null;
}

export function markGuideVisited(store: GuideStore, stepId: GuideStepId): GuideStore {
  if (store.visited.includes(stepId)) return store;
  return { ...store, visited: [...store.visited, stepId] };
}

export function markGuideAutoOpened(store: GuideStore): GuideStore {
  return store.auto_opened ? store : { ...store, auto_opened: true };
}

export function dismissGuideSummary(store: GuideStore): GuideStore {
  return store.summary_dismissed ? store : { ...store, summary_dismissed: true };
}

/**
 * "Ulangi panduan": capture a fresh baseline at the current activity, clear
 * visited steps and re-show the Ringkasan card. `auto_opened` stays true so a
 * restart never surprises the user by auto-opening the panel again.
 */
export function restartGuide(store: GuideStore, events: readonly GuideAuditEvent[], nowIso: string): GuideStore {
  return {
    version: 1,
    started_at: nowIso,
    baseline_event_id: maxEventId(events),
    visited: [],
    auto_opened: true,
    summary_dismissed: false,
  };
}

export function parseGuideStore(input: unknown): GuideStore | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  if (raw.version !== 1) return null;
  if (typeof raw.started_at !== "string" || raw.started_at.length === 0) return null;
  if (typeof raw.baseline_event_id !== "number" || !Number.isFinite(raw.baseline_event_id) || raw.baseline_event_id < 0) {
    return null;
  }
  if (!Array.isArray(raw.visited) || !raw.visited.every((v): v is GuideStepId => STEP_IDS.includes(v as GuideStepId))) {
    return null;
  }
  if (typeof raw.auto_opened !== "boolean") return null;
  return {
    version: 1,
    started_at: raw.started_at,
    baseline_event_id: raw.baseline_event_id,
    visited: [...new Set(raw.visited as GuideStepId[])],
    auto_opened: raw.auto_opened,
    summary_dismissed: raw.summary_dismissed === true,
  };
}

// ------------------------------------------------------- browser persistence

export function readGuideStore(): GuideStore | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(GUIDE_STORAGE_KEY);
    if (!raw) return null;
    return parseGuideStore(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeGuideStore(store: GuideStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GUIDE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage might be full or blocked; the guide keeps working in memory.
  }
}

export function clearGuideStore(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(GUIDE_STORAGE_KEY);
  } catch {
    // ignore
  }
}
