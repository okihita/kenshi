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
import { sendJSON, type AnswerSource, type AskAction, type AskContext, type AskResult } from "@/lib/api";
import { refineGroundedAnswer } from "@/lib/llm";
import { railVisibleForPath, routeLabelForPath } from "@/lib/assistant";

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
  "Tanya apa saja tentang pembukuan CV Kopi Lereng Merbabu. Jawaban dihitung ulang dari jurnal yang sudah diposting — draf yang belum disetujui tidak ikut dihitung, dan setiap angka menyebut sumbernya.";

/**
 * At ≥1280px the panel is docked: it pushes the main column inward
 * (`padding-right: 380px`) instead of covering it. Below 1280 it is an overlay
 * drawer/sheet (see docs/ASK_PANEL.md §6.2 / §8).
 */
export const ASSISTANT_DOCK_QUERY = "(min-width: 1280px)";

interface AssistantValue {
  messages: AssistantMessage[];
  sending: boolean;
  ask: (question: string) => Promise<void>;
  reset: () => void;
  open: boolean;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  /** true at ≥1280px: the open panel docks beside the content, never on top of it */
  dockedViewport: boolean;
  context: AskContext;
  setPageContext: (patch: Partial<AskContext> | null) => void;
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
  const [dockedViewport, setDockedViewport] = useState(false);
  const [pagePatch, setPagePatch] = useState<Partial<AskContext> | null>(null);

  // Track the dock threshold (1280px) — above it the panel pushes the content.
  useEffect(() => {
    const mq = window.matchMedia(ASSISTANT_DOCK_QUERY);
    const apply = () => setDockedViewport(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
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
    [context],
  );

  const reset = useCallback(() => {
    if (sendingRef.current) return;
    setMessages([{ id: nextId.current++, role: "assistant", text: ASSISTANT_GREETING }]);
  }, []);

  const openPanel = useCallback(() => {
    // On /ask the full-page thread is already on screen; do not stack a duplicate.
    if (!railVisibleForPath(pathname)) return;
    setOpen(true);
  }, [pathname]);

  const closePanel = useCallback(() => setOpen(false), []);

  const togglePanel = useCallback(() => {
    setOpen((prev) => {
      if (prev) return false;
      if (!railVisibleForPath(pathname)) return false;
      return true;
    });
  }, [pathname]);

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
    if (!dockedViewport || !railVisibleForPath(pathname)) setOpen(false);
  }, [pathname, dockedViewport]);

  const value = useMemo<AssistantValue>(
    () => ({
      messages,
      sending,
      ask,
      reset,
      open,
      openPanel,
      closePanel,
      togglePanel,
      dockedViewport,
      context,
      setPageContext,
    }),
    [messages, sending, ask, reset, open, openPanel, closePanel, togglePanel, dockedViewport, context, setPageContext],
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
