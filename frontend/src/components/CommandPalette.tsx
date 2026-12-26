"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "./icons";
import { useAssistant } from "./AssistantProvider";
import { HELP_ITEM, NAV_ITEMS, REPORTING_ITEMS, SETTINGS_ITEM, SYSTEM_ITEM } from "@/lib/nav";
import { cn } from "cn";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./shadcn/command";

interface Command {
  group: "Aksi cepat" | "Halaman" | "Tanya cepat";
  label: string;
  hint: string;
  icon: IconName;
  href: string;
  keywords: string;
  external?: boolean;
}

const QUICK_ACTIONS: Command[] = [
  {
    group: "Aksi cepat",
    label: "Catat transaksi manual",
    hint: "Buka form manual",
    icon: "plus",
    href: "/box?mode=manual",
    keywords: "catat manual tambah transaksi jurnal baru",
  },
  {
    group: "Aksi cepat",
    label: "Masukkan dokumen",
    hint: "Unggah ke AI Box",
    icon: "upload",
    href: "/box",
    keywords: "upload unggah dokumen pdf struk faktur mutasi",
  },
  {
    group: "Aksi cepat",
    label: "Rekonsiliasi bank",
    hint: "Cocokkan mutasi",
    icon: "bank",
    href: "/ledger?tab=recon",
    keywords: "rekonsiliasi bank mutasi cocokkan unmatched",
  },
  {
    group: "Aksi cepat",
    label: "Ekspor PDF laporan keuangan",
    hint: "Unduh PDF",
    icon: "download",
    href: "/api/reports/export.pdf",
    keywords: "ekspor export pdf laporan keuangan typst unduh",
    external: true,
  },
  {
    group: "Aksi cepat",
    label: "Ekspor CSV buku besar",
    hint: "Unduh CSV",
    icon: "download",
    href: "/api/reports/export.csv?kind=ledger",
    keywords: "ekspor export csv buku besar ledger unduh",
    external: true,
  },
];

const QUICK_QUESTIONS: Array<{ label: string; q: string; icon: IconName }> = [
  { label: "Kenapa margin bulan terakhir berubah?", q: "Kenapa margin bulan terakhir berubah?", icon: "trending-down" },
  { label: "Ke mana uang pergi bulan ini?", q: "Ke mana uang pergi bulan ini?", icon: "wallet" },
  { label: "Berapa laba bersih bulan ini?", q: "Berapa laba bersih bulan ini?", icon: "trending-up" },
  { label: "Berapa saldo kas dan bank?", q: "Berapa saldo kas dan bank?", icon: "bank" },
  { label: "Berapa pajak bulan ini?", q: "Berapa pajak bulan ini?", icon: "receipt" },
];

const PAGES: Command[] = [
  ...NAV_ITEMS,
  ...REPORTING_ITEMS,
  {
    href: "/kepatuhan/tutup",
    label: "Tutup periode",
    icon: "lock" as const,
    keywords: "tutup periode close kunci final",
  },
  HELP_ITEM,
  SYSTEM_ITEM,
  SETTINGS_ITEM,
].map((n) => ({
  group: "Halaman",
  label: n.label,
  hint: "Buka halaman",
  icon: n.icon,
  href: n.href,
  keywords: n.keywords ?? "",
}));

const ASKS: Command[] = QUICK_QUESTIONS.map((q) => ({
  group: "Tanya cepat",
  label: q.label,
  hint: "Tanya buku besar",
  icon: q.icon,
  href: `/ask?q=${encodeURIComponent(q.q)}`,
  keywords: "tanya ask pertanyaan",
}));

export default function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { ask, openPanel } = useAssistant();
  const [query, setQuery] = useState("");
  const [activeValue, setActiveValue] = useState("");

  const { actions, pages, asks } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (c: Command) =>
      !q || `${c.label} ${c.hint} ${c.keywords}`.toLowerCase().includes(q);
    return {
      actions: QUICK_ACTIONS.filter(matches),
      pages: PAGES.filter(matches),
      asks: ASKS.filter(matches),
    };
  }, [query]);

  const commandValue = (c: Command) => `${c.group}:${c.href}`;
  const firstCmd = actions[0] ?? pages[0] ?? asks[0];
  const firstValue = firstCmd ? commandValue(firstCmd) : "";

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const go = (cmd: Command) => {
    onClose();
    if (cmd.external) {
      window.open(cmd.href, "_blank", "noopener,noreferrer");
      return;
    }
    // Quick questions ask in the global panel (or in the shared thread on /ask).
    if (cmd.group === "Tanya cepat") {
      openPanel();
      void ask(cmd.label);
      return;
    }
    router.push(cmd.href);
  };

  const renderItem = (cmd: Command) => (
    <CommandItem
      key={commandValue(cmd)}
      value={commandValue(cmd)}
      keywords={[cmd.label, cmd.hint, cmd.keywords]}
      onSelect={() => go(cmd)}
    >
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-paper text-ink-soft",
          "group-data-[selected=true]/command-item:border-forest/20 group-data-[selected=true]/command-item:bg-forest group-data-[selected=true]/command-item:text-paper",
        )}
      >
        <Icon name={cmd.icon} className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{cmd.label}</span>
      <span className="hidden shrink-0 text-[11px] text-muted sm:inline">{cmd.hint}</span>
      <Icon
        name="chevron-right"
        className="h-4 w-4 shrink-0 text-muted/40 group-data-[selected=true]/command-item:text-forest"
      />
    </CommandItem>
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[11vh] sm:pt-[13vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Palet perintah"
    >
      <button
        type="button"
        aria-label="Tutup pencarian"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default animate-fade-in bg-ink/45"
      />
      <div className="relative w-full max-w-xl animate-scale-in overflow-hidden rounded-lg border border-line-strong bg-card shadow-[0_28px_70px_-28px_rgba(8,28,47,0.55)]">
        <Command
          shouldFilter={false}
          value={activeValue || firstValue}
          onValueChange={(next) => setActiveValue(next)}
          className="flex size-full flex-col gap-0 overflow-hidden rounded-none bg-transparent p-0 text-ink"
        >
          <CommandInput
            autoFocus
            value={query}
            onValueChange={(next) => {
              setQuery(next);
              setActiveValue("");
            }}
            placeholder="Cari halaman, atau tanya buku besar…"
            aria-label="Cari perintah"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
          >
            <kbd className="hidden rounded-md border border-line-strong bg-paper px-1.5 py-0.5 font-mono text-[10px] text-muted sm:inline-block">
              ESC
            </kbd>
          </CommandInput>

          <CommandList className="max-h-[52vh] overflow-y-auto px-2 py-2.5">
            {actions.length === 0 && pages.length === 0 && asks.length === 0 ? (
              <div className="px-4 py-10 text-center" data-slot="command-empty">
                <p className="text-[17px] font-semibold text-ink">Tidak ada yang cocok</p>
                <p className="mt-1 text-sm text-muted">
                  Coba kata lain, misalnya &quot;tanya&quot; atau &quot;persetujuan&quot;.
                </p>
              </div>
            ) : (
              <>
                {actions.length > 0 ? (
                  <CommandGroup heading="Aksi cepat">{actions.map(renderItem)}</CommandGroup>
                ) : null}
                {pages.length > 0 ? (
                  <CommandGroup heading="Halaman">{pages.map(renderItem)}</CommandGroup>
                ) : null}
                {asks.length > 0 ? (
                  <CommandGroup heading="Tanya cepat">{asks.map(renderItem)}</CommandGroup>
                ) : null}
              </>
            )}
          </CommandList>
        </Command>

        <div className="flex items-center justify-between gap-3 border-t border-line bg-paper/60 px-4 py-2.5 text-[11px] text-muted sm:px-5">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-line-strong bg-card px-1 font-mono">↑</kbd>
              <kbd className="rounded border border-line-strong bg-card px-1 font-mono">↓</kbd> pilih
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-line-strong bg-card px-1 font-mono">↵</kbd> buka
            </span>
          </span>
          <span className="hidden items-center gap-1 font-mono text-[10px] tracking-wider sm:flex">
            KENSHI · ⌘K
          </span>
        </div>
      </div>
    </div>
  );
}
