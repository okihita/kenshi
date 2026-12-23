"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";
import AskThread from "@/components/AskThread";
import { JournalDrawer } from "@/components/JournalDetail";
import { useAssistant } from "@/components/AssistantProvider";
import { contextLabelForContext, railVisibleForPath, suggestionsForContext } from "@/lib/assistant";
import { cx } from "@/components/ui";

const ICON_BUTTON =
  "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line bg-card text-ink-soft transition-colors hover:bg-paper active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45";

/**
 * The global collapsible "Tanya buku" panel. Overlay drawer by default; a
 * pinned right rail only when the viewport is ≥1600px and the user pinned it
 * (see docs/ASK_PANEL.md §6.2 / §8 for the geometry behind the threshold).
 */
export default function AssistantPanel() {
  const {
    open,
    openPanel,
    panelPinned,
    pinned,
    setPinned,
    wideViewport,
    closePanel,
    messages,
    sending,
    ask,
    reset,
    context,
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
      <button
        type="button"
        aria-label="Buka Tanya buku"
        aria-controls="assistant-panel"
        aria-expanded={false}
        title="Tanya buku (⌘J)"
        onClick={openPanel}
        className="fixed inset-y-0 right-0 z-30 hidden w-11 cursor-pointer flex-col items-center gap-3 border-l border-line-strong bg-card pt-5 text-ink-soft transition-colors hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-forest/35 md:flex"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-forest text-lime">
          <Icon name="book" className="h-4 w-4" />
        </span>
        <span className="shrink-0 text-[11.5px] font-medium leading-none tracking-[0.01em] [writing-mode:vertical-rl]">
          Tanya buku
        </span>
        <span className="mt-auto flex flex-col items-center pb-5">
          <kbd className="rounded-[4px] border border-line-strong bg-paper px-1.5 py-1 font-mono text-[10px] leading-none text-muted">
            ⌘J
          </kbd>
        </span>
      </button>
    );
  }

  const contextLabel = contextLabelForContext(context);
  const suggestions = suggestionsForContext(context);
  const hasUserMessages = messages.some((m) => m.role === "user");

  return (
    <>
      {!panelPinned ? (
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
        aria-modal={panelPinned ? undefined : true}
        aria-label="Tanya buku"
        className={cx(
          "fixed inset-y-0 right-0 z-[45] flex w-full flex-col border-l border-line-strong bg-card",
          panelPinned
            ? "min-[1600px]:w-[380px]"
            : "animate-fade-in shadow-[-12px_0_36px_-18px_rgba(8,28,47,0.35)] sm:w-[400px]",
        )}
      >
        <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-forest text-lime">
            <Icon name="book" className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold leading-tight text-ink">Asisten buku besar</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
              <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-mint-ink" />
              <span className="truncate">Terhubung ke jurnal yang sudah diposting</span>
            </p>
          </div>
          {hasUserMessages ? (
            <button
              type="button"
              aria-label="Percakapan baru"
              title="Percakapan baru"
              onClick={reset}
              disabled={sending}
              className={ICON_BUTTON}
            >
              <Icon name="refresh" className="h-4 w-4" />
            </button>
          ) : null}
          <Link
            href="/ask"
            onClick={closePanel}
            aria-label="Buka halaman penuh"
            title="Buka halaman penuh"
            className={cx(ICON_BUTTON, "hidden sm:flex")}
          >
            <Icon name="arrow-up-right" className="h-4 w-4" />
          </Link>
          {wideViewport ? (
            <button
              type="button"
              aria-pressed={pinned}
              aria-label={pinned ? "Lepas sematan panel" : "Sematkan panel"}
              title={pinned ? "Lepas sematan panel" : "Sematkan panel di sisi kanan"}
              onClick={() => setPinned(!pinned)}
              className={cx(
                ICON_BUTTON,
                pinned ? "border-forest/30 bg-lime-soft text-forest" : "",
              )}
            >
              <Icon name="pin" className="h-4 w-4" />
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Tutup Tanya buku"
            title="Tutup panel (⌘J)"
            onClick={closePanel}
            className={ICON_BUTTON}
          >
            <Icon name="chevron-right" className="hidden h-4 w-4 md:block" />
            <Icon name="x" className="h-4 w-4 md:hidden" />
          </button>
        </header>

        {/* Context strip */}
        <div className="flex items-center justify-between gap-2 border-b border-line bg-paper/45 px-4 py-2 text-[11px] text-muted">
          <span className="flex min-w-0 items-center gap-1.5">
            <Icon name="lock" className="h-3 w-3 shrink-0" />
            <span className="truncate">
              Konteks: <span className="font-medium text-ink-soft">{contextLabel}</span>
            </span>
          </span>
          <kbd className="hidden shrink-0 rounded-[4px] border border-line-strong bg-card px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted sm:inline-block">
            ⌘J
          </kbd>
        </div>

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
      </aside>
      <JournalDrawer journalId={detailId} onClose={() => setDetailId(null)} />
    </>
  );
}
