"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { sendJSON, type AnswerSource, type AskAction, type AskContext, type AskResult, type AuditEvent } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { refineGroundedAnswer } from "@/lib/llm";
import { railVisibleForPath, routeLabelForPath } from "@/lib/assistant";
import {
  ASSISTANT_PANEL_DEFAULT_WIDTH,
  ASSISTANT_PANEL_WIDTH_STORAGE_KEY,
  clampAssistantPanelWidth,
  maxAssistantPanelWidth,
  parseStoredAssistantPanelWidth,
} from "@/lib/assistant-panel";
import {
  createGuideStore,
  dismissGuideSummary as dismissGuideSummaryState,
  guideStepForPath,
  markGuideAutoOpened,
  markGuideVisited,
  readGuideStore,
  resolveGuide,
  restartGuide as restartGuideState,
  writeGuideStore,
  type GuideStore,
  type GuideView,
} from "@/lib/guide";

export type AssistantPanelMode = "ask" | "guide";

export interface AssistantMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  intent?: string;
  sources?: AnswerSource[];
  actions?: AskAction[];
  scopeLabel?: string;
  animate?: boolean;
  error?: boolean;
  provider?: "commandcode";
  model?: string;
}

export const ASSISTANT_GREETING =
  "Tanya apa saja soal **pembukuan** usaha Anda.\n\n- Dihitung ulang dari jurnal yang *sudah diposting*.\n- Draf yang belum disetujui tidak ikut dihitung.\n- Setiap angka selalu menyertakan sumber jurnalnya.";

/**
 * At ≥1280px the panel is docked: it pushes the main column inward
 * (`--assistant-width`, 380px default, user-resizable 320–480px) instead of
 * covering it. Below 1280 it is an overlay drawer/sheet (see docs/ASK_PANEL.md §6.2 / §8).
 */
export const ASSISTANT_DOCK_QUERY = "(min-width: 1280px)";
const ASSISTANT_OPEN_STORAGE_KEY = "kenshi.assistant.open";

function persistAssistantOpen(next: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ASSISTANT_OPEN_STORAGE_KEY, next ? "1" : "0");
  } catch {
    // private mode / storage disabled: keep in-memory state
  }
}

function persistAssistantPanelWidth(width: number) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ASSISTANT_PANEL_WIDTH_STORAGE_KEY, String(width));
  } catch {
    // private mode / storage disabled: keep the in-memory width
  }
}

interface AssistantValue {
  messages: AssistantMessage[];
  sending: boolean;
  ask: (question: string) => Promise<void>;
  reset: () => void;
  open: boolean;
  openPanel: () => void;
  openGuide: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  /** true at ≥1280px: the open panel docks beside the content, never on top of it */
  dockedViewport: boolean;
  /** Effective docked width in px (stored preference clamped to this viewport) */
  panelWidth: number;
  /** Largest allowed width at the current viewport so the main column stays usable */
  panelMaxWidth: number;
  /** Update the docked width; optionally persist it to localStorage */
  setPanelWidth: (width: number, persist?: boolean) => void;
  /** Persist the current width preference (called on pointer release) */
  commitPanelWidth: () => void;
  /** Reset the width to the 380px default and persist it */
  resetPanelWidth: () => void;
  context: AskContext;
  setPageContext: (patch: Partial<AskContext> | null) => void;
  /** "ask" = grounded chat, "guide" = deterministic onboarding steps */
  panelMode: AssistantPanelMode;
  setPanelMode: (mode: AssistantPanelMode) => void;
  guide: GuideView | null;
  guideLoading: boolean;
  guideError: string | null;
  reloadGuide: () => void;
  restartGuide: () => void;
  dismissGuideSummary: () => void;
}

const AssistantCtx = createContext<AssistantValue | null>(null);

export function AssistantProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const nextId = useRef(1);
  const sendingRef = useRef(false);
  const [messages, setMessages] = useState<AssistantMessage[]>(() => [
    { id: 0, role: "assistant", text: ASSISTANT_GREETING },
  ]);
  const [sending, setSending] = useState(false);
  const [open, setOpen] = useState(false);
  const [panelMode, setPanelModeState] = useState<AssistantPanelMode>("ask");
  const [dockedViewport, setDockedViewport] = useState(false);
  const [pagePatch, setPagePatch] = useState<Partial<AskContext> | null>(null);
  const [panelWidthPreference, setPanelWidthPreference] = useState(ASSISTANT_PANEL_DEFAULT_WIDTH);
  const panelWidthPreferenceRef = useRef(ASSISTANT_PANEL_DEFAULT_WIDTH);
  const [viewportWidth, setViewportWidth] = useState(0);
  const viewportWidthRef = useRef(0);
  const panelWidth = clampAssistantPanelWidth(panelWidthPreference, viewportWidth);
  const panelMaxWidth = maxAssistantPanelWidth(viewportWidth);

  // Guide state lives here so the Ringkasan card, the panel tab and auto-open
  // all share one view derived from real audit events (no LLM involved).
  const auditApi = useApi<{ events: AuditEvent[] }>("/api/audit?limit=400");
  const reloadGuide = auditApi.reload;
  const guideEvents = auditApi.data?.events ?? null;
  const [guideStore, setGuideStore] = useState<GuideStore | null>(null);
  const [guideHydrated, setGuideHydrated] = useState(false);
  const skipGuideVisitRef = useRef<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setGuideStore(readGuideStore());
      setGuideHydrated(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  // First visit on this browser: capture the baseline audit id so seeded
  // activity never pre-ticks the guide, then persist.
  useEffect(() => {
    if (!guideHydrated || guideEvents === null || guideStore) return;
    const id = window.setTimeout(() => {
      const fresh = createGuideStore(guideEvents, new Date().toISOString());
      writeGuideStore(fresh);
      setGuideStore(fresh);
    }, 0);
    return () => window.clearTimeout(id);
  }, [guideHydrated, guideEvents, guideStore]);

  // Auto-open the guide once on a fresh demo, but only on Ringkasan. Closing
  // it persists `auto_opened` so it never pops open again.
  useEffect(() => {
    if (!guideHydrated || guideEvents === null || !guideStore) return;
    if (guideStore.auto_opened) return;
    if (pathname !== "/" || !railVisibleForPath(pathname)) return;
    const id = window.setTimeout(() => {
      const next = markGuideAutoOpened(guideStore);
      writeGuideStore(next);
      setGuideStore(next);
      setPanelModeState("guide");
      setOpen(true);
    }, 600);
    return () => window.clearTimeout(id);
  }, [guideHydrated, guideEvents, guideStore, pathname]);

  // Reading step: visiting Buku besar or Laporan keuangan completes step 4.
  useEffect(() => {
    if (!guideHydrated || !guideStore) return;
    if (skipGuideVisitRef.current !== null) {
      // "Ulangi panduan" while standing on the read step's page must not
      // immediately re-complete it; only a fresh visit after restart counts.
      const skipPath = skipGuideVisitRef.current;
      skipGuideVisitRef.current = null;
      if (skipPath === pathname) return;
    }
    const stepId = guideStepForPath(pathname);
    if (!stepId || guideStore.visited.includes(stepId)) return;
    const id = window.setTimeout(() => {
      const next = markGuideVisited(guideStore, stepId);
      writeGuideStore(next);
      setGuideStore(next);
    }, 0);
    return () => window.clearTimeout(id);
  }, [pathname, guideHydrated, guideStore]);

  const guide = useMemo<GuideView | null>(
    () => (guideStore && guideEvents ? resolveGuide(guideStore, guideEvents) : null),
    [guideStore, guideEvents],
  );
  const guideLoading = !guideHydrated || (guideEvents === null && auditApi.loading);
  const guideError = guideEvents === null && auditApi.error ? auditApi.error : null;

  // Restore the saved docked panel width and keep the viewport clamp current.
  // The panel is closed on load, so there is no pre-paint width flash to pin.
  useEffect(() => {
    const readViewport = () => {
      const next = window.innerWidth;
      viewportWidthRef.current = next;
      setDockedViewport(window.matchMedia(ASSISTANT_DOCK_QUERY).matches);
      setViewportWidth((prev) => (prev === next ? prev : next));
    };
    readViewport();
    window.addEventListener("resize", readViewport);
    const id = window.setTimeout(() => {
      let stored: number | null = null;
      try {
        stored = parseStoredAssistantPanelWidth(window.localStorage.getItem(ASSISTANT_PANEL_WIDTH_STORAGE_KEY));
      } catch {
        // storage disabled: fall back to the default width
      }
      const next = stored ?? ASSISTANT_PANEL_DEFAULT_WIDTH;
      panelWidthPreferenceRef.current = next;
      setPanelWidthPreference(next);
      try {
        const savedOpen = window.localStorage.getItem(ASSISTANT_OPEN_STORAGE_KEY) === "1";
        if (savedOpen && window.matchMedia(ASSISTANT_DOCK_QUERY).matches && railVisibleForPath(pathname)) {
          setOpen(true);
        }
      } catch {
        // storage disabled: stay closed
      }
    }, 0);
    return () => {
      window.removeEventListener("resize", readViewport);
      window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Track the dock threshold (1280px) — above it the panel pushes the content.
  useEffect(() => {
    const mq = window.matchMedia(ASSISTANT_DOCK_QUERY);
    const apply = () => setDockedViewport(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const setPanelWidth = useCallback((width: number, persist = false) => {
    const next = clampAssistantPanelWidth(width, viewportWidthRef.current);
    panelWidthPreferenceRef.current = next;
    setPanelWidthPreference(next);
    if (persist) persistAssistantPanelWidth(next);
  }, []);

  const commitPanelWidth = useCallback(() => {
    persistAssistantPanelWidth(panelWidthPreferenceRef.current);
  }, []);

  const resetPanelWidth = useCallback(() => {
    const next = clampAssistantPanelWidth(ASSISTANT_PANEL_DEFAULT_WIDTH, viewportWidthRef.current);
    panelWidthPreferenceRef.current = next;
    setPanelWidthPreference(next);
    persistAssistantPanelWidth(next);
  }, []);

  const setPageContext = useCallback((patch: Partial<AskContext> | null) => {
    setPagePatch(patch);
  }, []);

  const context = useMemo<AskContext>(() => {
    const base: AskContext = { route: pathname, route_label: routeLabelForPath(pathname) };
    if (!pagePatch) return base;
    return { ...base, ...pagePatch, route: pathname, route_label: base.route_label };
  }, [pathname, pagePatch]);

  const ask = useCallback(
    async (raw: string) => {
      const question = raw.trim();
      if (!question || sendingRef.current) return;
      sendingRef.current = true;
      setSending(true);
      setMessages((prev) => [...prev, { id: nextId.current++, role: "user", text: question }]);
      try {
        const res = await sendJSON<AskResult>("/api/ask", "POST", { question, context });
        // A finished question is an audit event; refresh the guide view too.
        reloadGuide();
        // Guard refusals stay verbatim; everything else can be phrased by Command Code
        // against the official deterministic answer + ledger snapshot (falls back on error).
        const refined = res.intent.startsWith("guard_")
          ? null
          : await refineGroundedAnswer({
              mode: "ledger",
              question,
              official: res.answer,
              details: {
                intent: res.intent,
                sources: res.sources,
                actions: res.actions,
                scope_label: res.scope_label,
                context,
              },
              context,
            });
        const id = nextId.current++;
        setMessages((prev) => [
          ...prev,
          {
            id,
            role: "assistant",
            text: refined?.answer ?? res.answer,
            intent: res.intent,
            sources: res.sources,
            actions: res.actions,
            scopeLabel: res.scope_label,
            animate: true,
            provider: refined?.provider,
            model: refined?.model,
          },
        ]);
      } catch (e) {
        const id = nextId.current++;
        setMessages((prev) => [
          ...prev,
          {
            id,
            role: "assistant",
            text: `Maaf, pertanyaan belum bisa dijawab. ${e instanceof Error ? e.message : "Terjadi kesalahan."}`,
            error: true,
          },
        ]);
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [context, reloadGuide],
  );

  const reset = useCallback(() => {
    if (sendingRef.current) return;
    setMessages([{ id: nextId.current++, role: "assistant", text: ASSISTANT_GREETING }]);
  }, []);

  const openPanel = useCallback(() => {
    // On /ask the full-page thread is already on screen; do not stack a duplicate.
    if (!railVisibleForPath(pathname)) return;
    setPanelModeState("ask");
    setOpen(true);
    persistAssistantOpen(true);
  }, [pathname]);

  const openGuide = useCallback(() => {
    if (!railVisibleForPath(pathname)) return;
    setPanelModeState("guide");
    setOpen(true);
    persistAssistantOpen(true);
  }, [pathname]);

  const closePanel = useCallback(() => {
    setOpen(false);
    setPanelModeState("ask");
    persistAssistantOpen(false);
  }, []);

  const togglePanel = useCallback(() => {
    if (open) {
      setOpen(false);
      setPanelModeState("ask");
      persistAssistantOpen(false);
      return;
    }
    if (!railVisibleForPath(pathname)) return;
    setPanelModeState("ask");
    setOpen(true);
    persistAssistantOpen(true);
  }, [open, pathname]);

  const setPanelMode = useCallback((mode: AssistantPanelMode) => setPanelModeState(mode), []);

  const restartGuide = useCallback(() => {
    if (!guideStore || !guideEvents) return;
    const next = restartGuideState(guideStore, guideEvents, new Date().toISOString());
    writeGuideStore(next);
    setGuideStore(next);
    if (guideStepForPath(pathname)) skipGuideVisitRef.current = pathname;
    setPanelModeState("guide");
    if (railVisibleForPath(pathname)) setOpen(true);
  }, [guideStore, guideEvents, pathname]);

  const dismissGuideSummary = useCallback(() => {
    if (!guideStore) return;
    const next = dismissGuideSummaryState(guideStore);
    writeGuideStore(next);
    setGuideStore(next);
  }, [guideStore]);

  // Global shortcut: ⌘J / Ctrl+J toggles the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        togglePanel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePanel]);

  // Navigation closes an overlay panel. A docked panel (≥1280) stays open as the
  // user moves between pages — except /ask, where the full-page thread takes over.
  const prevPathname = useRef(pathname);
  useEffect(() => {
    if (prevPathname.current === pathname) return;
    prevPathname.current = pathname;
    if (!dockedViewport || !railVisibleForPath(pathname)) {
      setOpen(false);
      setPanelModeState("ask");
    }
  }, [pathname, dockedViewport]);

  const value = useMemo<AssistantValue>(
    () => ({
      messages,
      sending,
      ask,
      reset,
      open,
      openPanel,
      openGuide,
      closePanel,
      togglePanel,
      dockedViewport,
      panelWidth,
      panelMaxWidth,
      setPanelWidth,
      commitPanelWidth,
      resetPanelWidth,
      context,
      setPageContext,
      panelMode,
      setPanelMode,
      guide,
      guideLoading,
      guideError,
      reloadGuide,
      restartGuide,
      dismissGuideSummary,
    }),
    [
      messages,
      sending,
      ask,
      reset,
      open,
      openPanel,
      openGuide,
      closePanel,
      togglePanel,
      dockedViewport,
      panelWidth,
      panelMaxWidth,
      setPanelWidth,
      commitPanelWidth,
      resetPanelWidth,
      context,
      setPageContext,
      panelMode,
      setPanelMode,
      guide,
      guideLoading,
      guideError,
      reloadGuide,
      restartGuide,
      dismissGuideSummary,
    ],
  );

  return <AssistantCtx.Provider value={value}>{children}</AssistantCtx.Provider>;
}

export function useAssistant(): AssistantValue {
  const ctx = useContext(AssistantCtx);
  if (!ctx) throw new Error("useAssistant must be used inside AssistantProvider");
  return ctx;
}

/**
 * Pages publish their ask context (ledger tab, report tab …) so suggestion
 * chips and the panel's context line match what the user is looking at. Pass
 * a memoized object (or null) — its content identity drives the effect, and
 * the patch is cleared when the page unmounts or the patch changes.
 */
export function usePageAskContext(patch: Partial<AskContext> | null): void {
  const ctx = useContext(AssistantCtx);
  const setPageContext = ctx?.setPageContext;

  useEffect(() => {
    if (!setPageContext) return;
    setPageContext(patch);
    return () => setPageContext(null);
  }, [patch, setPageContext]);
}
