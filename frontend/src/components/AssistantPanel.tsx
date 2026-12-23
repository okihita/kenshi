"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";
import AskThread from "@/components/AskThread";
import AssistantAvatar from "@/components/AssistantAvatar";
import GuidePanel from "@/components/GuidePanel";
import { JournalDrawer } from "@/components/JournalDetail";
import { useAssistant } from "@/components/AssistantProvider";
import { contextLabelForContext, railVisibleForPath, suggestionsForContext } from "@/lib/assistant";
import { Marker, MarkerContent, MarkerIcon } from "@/components/shadcn/marker";
import { Button } from "@/components/shadcn/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/shadcn/tabs";
import { cx } from "@/components/ui";

const HEADER_BUTTON =
  "w-9 rounded-lg border-line bg-card px-0 text-ink-soft shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(13,33,55,0.06)] hover:border-forest/40 hover:bg-[#fbfcfd]";

/**
 * The global "Tanya buku" assistant surface.
 *
 * - Closed: a 44px collapsed rail at the right edge (desktop routes except /ask).
 * - Open at ≥1280px: **docked** — a 380px side panel that pushes the main content
 *   inward (no backdrop, not modal) so the page stays readable beside it.
 * - Open below 1280px: overlay drawer (400px) / full-width mobile sheet with backdrop.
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
          <Icon name="book" className="size-4" />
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
        className={cx(
          "fixed inset-y-0 right-0 z-[45] flex flex-col border-l border-line-strong bg-card",
          docked
            ? "w-[380px] assistant-panel-docked"
            : "w-full animate-fade-in shadow-[-12px_0_36px_-18px_rgba(8,28,47,0.35)] sm:w-[400px]",
        )}
      >
        <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <AssistantAvatar />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold leading-tight text-ink">Asisten buku besar</p>
            <Marker className="mt-0.5 min-h-0 gap-1.5 text-[11.5px] text-muted">
              <MarkerIcon className="h-3 w-3">
                <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-mint-ink" />
              </MarkerIcon>
              <MarkerContent className="truncate">
                {panelMode === "guide"
                  ? "Panduan · dihitung dari aktivitas nyata"
                  : "Terhubung ke jurnal yang sudah diposting"}
              </MarkerContent>
            </Marker>
          </div>
          {panelMode === "ask" && hasUserMessages ? (
            <Button
              variant="outline"
              size="lg"
              aria-label="Percakapan baru"
              title="Percakapan baru"
              onClick={reset}
              disabled={sending}
              className={HEADER_BUTTON}
            >
              <Icon name="refresh" className="size-4" />
            </Button>
          ) : null}
          {panelMode === "ask" ? (
            <Button
              asChild
              variant="outline"
              size="lg"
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
            variant="outline"
            size="lg"
            aria-label="Tutup Tanya buku"
            title="Ciutkan ke tab kanan (⌘J)"
            onClick={closePanel}
            className={HEADER_BUTTON}
          >
            <Icon name="chevron-right" className="hidden size-4 md:block" />
            <Icon name="x" className="size-4 md:hidden" />
          </Button>
        </header>

        {/* Mode switch + context / progress strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper/45 px-4 py-2">
          <Tabs value={panelMode} onValueChange={(value) => setPanelMode(value as "ask" | "guide")}>
            <TabsList
              aria-label="Mode asisten"
              className="h-8 gap-0.5 rounded-lg border border-line bg-card p-0.5"
            >
              <TabsTrigger
                value="ask"
                className="h-7 rounded-md px-2.5 text-[11.5px] font-medium text-muted hover:text-ink data-[state=active]:bg-paper data-[state=active]:text-ink data-[state=active]:shadow-[0_1px_2px_rgba(13,33,55,0.06)]"
              >
                Tanya
              </TabsTrigger>
              <TabsTrigger
                value="guide"
                className="h-7 rounded-md px-2.5 text-[11.5px] font-medium text-muted hover:text-ink data-[state=active]:bg-paper data-[state=active]:text-ink data-[state=active]:shadow-[0_1px_2px_rgba(13,33,55,0.06)]"
              >
                Panduan
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {panelMode === "ask" ? (
            <Marker className="min-h-0 min-w-0 flex-1 justify-end gap-1.5 text-[11px] text-muted">
              <MarkerIcon className="h-3 w-3">
                <Icon name="lock" className="size-3 shrink-0" />
              </MarkerIcon>
              <MarkerContent className="truncate">
                Konteks: <span className="font-medium text-ink-soft">{contextLabel}</span>
              </MarkerContent>
            </Marker>
          ) : (
            <span className="tnum shrink-0 font-mono text-[10.5px] text-muted" data-slot="guide-progress">
              {guide ? `${guide.completed}/${guide.total} langkah` : "Panduan"}
            </span>
          )}
        </div>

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
