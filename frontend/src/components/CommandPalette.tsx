"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "./icons";
import { cx } from "./ui";
import { useAssistant } from "./AssistantProvider";
import { NAV_ITEMS, REPORTING_ITEMS, SETTINGS_ITEM } from "@/lib/nav";

interface Command {
  group: "Halaman" | "Tanya cepat";
  label: string;
  hint: string;
  icon: IconName;
  href: string;
  keywords: string;
}

const QUICK_QUESTIONS: Array<{ label: string; q: string; icon: IconName }> = [
  { label: "Kenapa margin November turun?", q: "Kenapa margin November turun?", icon: "trending-down" },
  { label: "Ke mana uang pergi bulan ini?", q: "Ke mana uang pergi bulan ini?", icon: "wallet" },
  { label: "Berapa laba bersih November?", q: "Berapa laba bersih November?", icon: "trending-up" },
  { label: "Berapa saldo kas dan bank?", q: "Berapa saldo kas dan bank?", icon: "bank" },
  { label: "Berapa pajak bulan ini?", q: "Berapa pajak bulan ini?", icon: "receipt" },
];

export default function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { ask, openPanel } = useAssistant();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const commands = useMemo<Command[]>(() => {
    const pages: Command[] = [
      ...NAV_ITEMS,
      ...REPORTING_ITEMS,
      {
        href: "/kepatuhan/tutup",
        label: "Tutup periode",
        icon: "lock" as const,
        keywords: "tutup periode close kunci final",
      },
      SETTINGS_ITEM,
    ].map((n) => ({
      group: "Halaman",
      label: n.label,
      hint: "Buka halaman",
      icon: n.icon,
      href: n.href,
      keywords: n.keywords ?? "",
    }));
    const asks: Command[] = QUICK_QUESTIONS.map((q) => ({
      group: "Tanya cepat",
      label: q.label,
      hint: "Tanya buku besar",
      icon: q.icon,
      href: `/ask?q=${encodeURIComponent(q.q)}`,
      keywords: "tanya ask pertanyaan",
    }));
    return [...pages, ...asks];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => `${c.label} ${c.hint} ${c.keywords}`.toLowerCase().includes(q));
  }, [commands, query]);

  useEffect(() => {
    inputRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-cmd-index="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (cmd: Command) => {
    onClose();
    // Quick questions ask in the global panel (or in the shared thread on /ask).
    if (cmd.group === "Tanya cepat") {
      openPanel();
      void ask(cmd.label);
      return;
    }
    router.push(cmd.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (filtered.length === 0 ? 0 : (a + 1) % filtered.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (filtered.length === 0 ? 0 : (a - 1 + filtered.length) % filtered.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const cmd = filtered[active];
      if (cmd) go(cmd);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  const grouped: Array<{ group: Command["group"]; items: Array<{ cmd: Command; index: number }> }> = [];
  filtered.forEach((cmd, index) => {
    const last = grouped[grouped.length - 1];
    if (last && last.group === cmd.group) last.items.push({ cmd, index });
    else grouped.push({ group: cmd.group, items: [{ cmd, index }] });
  });

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[11vh] sm:pt-[13vh]" role="dialog" aria-modal="true" aria-label="Palet perintah">
      <button
        type="button"
        aria-label="Tutup pencarian"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-ink/40 backdrop-blur-[3px] animate-fade-in"
      />
      <div className="relative w-full max-w-xl animate-scale-in overflow-hidden rounded-lg border border-line-strong bg-card shadow-[0_28px_70px_-28px_rgba(8,28,47,0.55)]">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5 sm:px-5">
          <Icon name="search" className="h-[18px] w-[18px] text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Cari halaman, atau tanya buku besar…"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-muted/70 focus:outline-none"
            aria-label="Cari perintah"
          />
          <kbd className="hidden rounded-md border border-line-strong bg-paper px-1.5 py-0.5 font-mono text-[10px] text-muted sm:inline-block">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[52vh] overflow-y-auto px-2 py-2.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[17px] font-semibold text-ink">Tidak ada yang cocok</p>
              <p className="mt-1 text-sm text-muted">Coba kata lain, misalnya &quot;tanya&quot; atau &quot;persetujuan&quot;.</p>
            </div>
          ) : (
            grouped.map((g) => (
              <div key={g.group} className="mb-1.5 last:mb-0">
                <p className="px-3 pb-1 pt-2 text-[11px] font-semibold text-muted">{g.group}</p>
                {g.items.map(({ cmd, index }) => (
                  <button
                    key={cmd.href}
                    type="button"
                    data-cmd-index={index}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => go(cmd)}
                    className={cx(
                      "flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors active:translate-y-px",
                      active === index ? "bg-paper-deep text-ink" : "text-ink-soft hover:bg-paper/70",
                    )}
                  >
                    <span
                      className={cx(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border",
                        active === index ? "border-forest/20 bg-forest text-paper" : "border-line bg-paper text-ink-soft",
                      )}
                    >
                      <Icon name={cmd.icon} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">{cmd.label}</span>
                    <span className="hidden shrink-0 text-[11px] text-muted sm:inline">{cmd.hint}</span>
                    <Icon name="chevron-right" className={cx("h-4 w-4 shrink-0", active === index ? "text-forest" : "text-muted/40")} />
                  </button>
                ))}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-line bg-paper/60 px-4 py-2.5 text-[11px] text-muted sm:px-5">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1"><kbd className="rounded border border-line-strong bg-card px-1 font-mono">↑</kbd><kbd className="rounded border border-line-strong bg-card px-1 font-mono">↓</kbd> pilih</span>
            <span className="flex items-center gap-1"><kbd className="rounded border border-line-strong bg-card px-1 font-mono">↵</kbd> buka</span>
          </span>
          <span className="hidden items-center gap-1 font-mono text-[10px] tracking-wider sm:flex">KENSHI · ⌘K</span>
        </div>
      </div>
    </div>
  );
}
