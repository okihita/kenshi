"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";
import AskThread from "@/components/AskThread";
import AssistantAvatar from "@/components/AssistantAvatar";
import GuidePanel from "@/components/GuidePanel";
import { JournalDrawer } from "@/components/JournalDetail";
import { useAssistant } from "@/components/AssistantProvider";
import { contextLabelForContext, railVisibleForPath, suggestionsForContext } from "@/lib/assistant";
import { ASSISTANT_PANEL_MIN_WIDTH } from "@/lib/assistant-panel";
import { Button } from "@/components/shadcn/button";
import { cx } from "@/components/ui";

const HEADER_BUTTON =
  "h-8 w-8 rounded-md border-0 bg-transparent px-0 text-muted shadow-none transition-colors hover:bg-paper hover:text-ink";

/**
 * Left-edge resize handle for the docked panel. Kept as its own component so
 * closing the panel (or dropping back to the overlay mode) unmounts it and
 * guarantees the body cursor / transition lock are released.
 */
function PanelResizer({
  width,
  maxWidth,
  onResize,
  onCommit,
  onReset,
}: {
  width: number;
  maxWidth: number;
  onResize: (width: number) => void;
  onCommit: () => void;
  onReset: () => void;
}) {
  const [resizing, setResizing] = useState(false);
  const dragRef = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);

  // While dragging, lock the cursor/text selection and pause the shell's
  // 240ms padding glide so the main column tracks the pointer immediately.
  useEffect(() => {
    if (!resizing) return;
    const root = document.documentElement;
    root.setAttribute("data-assistant-resizing", "1");
    const previousCursor = document.body.style.cursor;
    const previousSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    return () => {
      dragRef.current = null;
      root.removeAttribute("data-assistant-resizing");
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelect;
    };
  }, [resizing]);

  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startWidth: width };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // synthetic pointer events have no active capture
    }
    setResizing(true);
  };

  const moveResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    // The panel's left edge moves with the pointer: dragging left widens it.
    onResize(drag.startWidth + (drag.startX - e.clientX));
  };

  const finishResize = (e: ReactPointerEvent<HTMLDivElement>, persist: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore synthetic capture
    }
    setResizing(false);
    if (persist) onCommit();
  };

  const onLostResizeCapture = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setResizing(false);
    onCommit();
  };

  const onResizeKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 8 : 16;
    let next: number | null = null;
    if (e.key === "ArrowLeft") next = Math.min(width + step, maxWidth);
    else if (e.key === "ArrowRight") next = Math.max(width - step, ASSISTANT_PANEL_MIN_WIDTH);
    else if (e.key === "Home") next = ASSISTANT_PANEL_MIN_WIDTH;
    else if (e.key === "End") next = maxWidth;
    else return;
    e.preventDefault();
    // At a limit (including a stored wider width clamped by this viewport),
    // don't overwrite the saved preference.
    if (next === width) return;
    onResize(next);
    onCommit();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Atur lebar panel Tanya"
      aria-controls="assistant-panel"
      aria-valuenow={width}
      aria-valuemin={ASSISTANT_PANEL_MIN_WIDTH}
      aria-valuemax={maxWidth}
      aria-valuetext={`${width} piksel`}
      tabIndex={0}
      title="Tarik untuk mengatur lebar panel (klik dua kali untuk reset)"
      data-slot="assistant-resizer"
      data-dragging={resizing ? "true" : undefined}
      onPointerDown={startResize}
      onPointerMove={moveResize}
      onPointerUp={(e) => finishResize(e, true)}
      onPointerCancel={(e) => finishResize(e, true)}
      onLostPointerCapture={onLostResizeCapture}
      onKeyDown={onResizeKey}
      onDoubleClick={(e) => {
        e.preventDefault();
        onReset();
      }}
      className="group absolute inset-y-0 left-0 z-20 flex w-3 -translate-x-1/2 cursor-col-resize touch-none select-none items-stretch justify-center focus-visible:outline-none"
    >
      <span
        aria-hidden="true"
        className={cx(
          "w-[3px] rounded-full transition-colors",
          resizing
            ? "bg-forest/55"
            : "bg-transparent group-hover:bg-forest/35 group-focus-visible:bg-forest/55",
        )}
      />
    </div>
  );
}

/**
 * The global "Tanya buku" assistant surface.
 *
 * - Closed: a 44px collapsed rail at the right edge (desktop routes except /ask).
 * - Open at ≥1280px: **docked** — a 380px default side panel, user-resizable
 *   320–480px (saved in `kenshi.assistant.width.v1`), that pushes the main content
 *   inward (no backdrop, not modal) so the page stays readable beside it.
 * - Open below 1280px: overlay drawer (400px) / full-width mobile sheet with backdrop
 *   (fixed, never resizable — the saved width only applies when docked).
 *
 * Geometry and breakpoints: docs/ASK_PANEL.md §6.2 / §8.
 */
export default function AssistantPanel() {
  const {
    open,
    openPanel,
    dockedViewport,
    closePanel,
    messages,
    sending,
    ask,
    reset,
    context,
    panelMode,
    setPanelMode,
    guide,
    panelWidth,
    panelMaxWidth,
    setPanelWidth,
    commitPanelWidth,
    resetPanelWidth,
  } = useAssistant();
  const pathname = usePathname() ?? "/";
  const [detailId, setDetailId] = useState<string | null>(null);

  // Esc closes the panel unless another dialog (journal drawer, modal, palette) is stacked above it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelectorAll('[role="dialog"]').length > 1) return;
      closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closePanel]);

  // Return focus to the element that opened the panel.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => previous?.focus?.();
  }, [open]);

  if (!open) {
    // Persistent collapsed rail: the panel is always discoverable on desktop
    // routes (hidden on /ask, where the full-page thread is already visible).
    if (!railVisibleForPath(pathname)) return null;
    return (
      <Button
        variant="ghost"
        size="lg"
        aria-label="Buka Tanya buku"
        aria-controls="assistant-panel"
        aria-expanded={false}
        title="Tanya buku (⌘J)"
        onClick={openPanel}
        className="fixed inset-y-0 right-0 z-30 hidden h-auto w-11 cursor-pointer flex-col items-center gap-3 rounded-none border-y-0 border-r-0 border-l border-line-strong bg-card px-0 pt-5 text-ink-soft transition-colors hover:bg-paper focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-forest/35 active:translate-y-0 md:flex"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-forest text-lime">
          <Icon name="sparkles" className="size-4" />
        </span>
        <span className="shrink-0 text-[11.5px] font-medium leading-none tracking-[0.01em] [writing-mode:vertical-rl]">
          Tanya buku
        </span>
        <span className="mt-auto flex flex-col items-center pb-5">
          <kbd className="rounded-[4px] border border-line-strong bg-paper px-1.5 py-1 font-mono text-[10px] leading-none text-muted">
            ⌘J
          </kbd>
        </span>
      </Button>
    );
  }

  const contextLabel = contextLabelForContext(context);
  const suggestions = suggestionsForContext(context);
  const hasUserMessages = messages.some((m) => m.role === "user");
  const docked = dockedViewport;

  return (
    <>
      {!docked ? (
        <button
          type="button"
          aria-label="Tutup Tanya buku"
          tabIndex={-1}
          onClick={closePanel}
          className="fixed inset-0 z-[44] cursor-default animate-fade-in bg-ink/40"
        />
      ) : null}
      <aside
        id="assistant-panel"
        role="dialog"
        aria-modal={docked ? undefined : true}
        aria-label="Tanya buku"
        data-docked={docked ? "true" : undefined}
        className={cx(
          "fixed inset-y-0 right-0 z-[45] flex flex-col border-l border-line-strong bg-card",
          docked
            ? "assistant-panel-docked"
            : "w-full animate-fade-in shadow-[-12px_0_36px_-18px_rgba(8,28,47,0.35)] sm:w-[400px]",
        )}
      >
        {docked ? (
          <PanelResizer
            width={panelWidth}
            maxWidth={panelMaxWidth}
            onResize={(width) => setPanelWidth(width)}
            onCommit={commitPanelWidth}
            onReset={resetPanelWidth}
          />
        ) : null}
        <header className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
          <AssistantAvatar size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold leading-tight text-ink">
              {panelMode === "guide" ? "Panduan awal" : "Asisten buku besar"}
            </p>
            <p className="mt-0.5 truncate text-[11px] leading-tight text-muted">
              {panelMode === "guide"
                ? guide
                  ? `${guide.completed}/${guide.total} langkah selesai`
                  : "Langkah mulai cepat"
                : `Konteks: ${contextLabel}`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={panelMode === "guide" ? "Kembali ke Tanya" : "Buka Panduan awal"}
              aria-pressed={panelMode === "guide"}
              title={panelMode === "guide" ? "Kembali ke Tanya" : "Panduan awal"}
              onClick={() => setPanelMode(panelMode === "guide" ? "ask" : "guide")}
              className={cx(
                HEADER_BUTTON,
                panelMode === "guide" && "bg-paper text-forest",
              )}
            >
              <Icon name="book" className="size-4" />
            </Button>
            {panelMode === "ask" && hasUserMessages ? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Percakapan baru"
                title="Percakapan baru"
                onClick={reset}
                disabled={sending}
                className={HEADER_BUTTON}
              >
                <Icon name="refresh" className="size-3.5" />
              </Button>
            ) : null}
            {panelMode === "ask" ? (
              <Button
                asChild
                variant="ghost"
                size="icon-sm"
                aria-label="Buka halaman penuh"
                title="Buka halaman penuh"
                className={cx(HEADER_BUTTON, "hidden sm:inline-flex")}
              >
                <Link href="/ask" onClick={closePanel}>
                  <Icon name="arrow-up-right" className="size-4" />
                </Link>
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Tutup Tanya buku"
              title="Ciutkan ke tab kanan (⌘J)"
              onClick={closePanel}
              className={HEADER_BUTTON}
            >
              <Icon name="chevron-right" className="hidden size-4 md:block" />
              <Icon name="x" className="size-4 md:hidden" />
            </Button>
          </div>
        </header>

        {panelMode === "guide" ? (
          <GuidePanel />
        ) : (
          <AskThread
            messages={messages}
            sending={sending}
            suggestions={suggestions}
            onAsk={(q) => {
              void ask(q);
            }}
            onOpenJournal={setDetailId}
            variant="panel"
          />
        )}
      </aside>
      <JournalDrawer journalId={detailId} onClose={() => setDetailId(null)} />
    </>
  );
}
