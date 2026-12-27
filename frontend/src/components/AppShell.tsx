"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";
import { cx } from "./ui";
import CommandPalette from "./CommandPalette";
import { ShortcutModal } from "./ShortcutModal";
import { AssistantProvider, useAssistant } from "./AssistantProvider";
import AssistantPanel from "./AssistantPanel";
import { useApi } from "@/lib/hooks";
import { railVisibleForPath } from "@/lib/assistant";
import { HELP_ITEM, NAV_ITEMS, REPORTING_ITEMS, SETTINGS_ITEM, SYSTEM_ITEM, isActivePath } from "@/lib/nav";
import type { ComplianceOverview, Overview } from "@/lib/api";
import { isMockData } from "@/lib/api";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./shadcn/tooltip";

const MOBILE_SHORT: Record<string, string> = {
  "/": "Ringkas",
  "/box": "AI Box",
  "/review": "Tinjau",
  "/ledger": "Buku",
  "/ask": "Tanya",
  "/audit": "Audit",
  "/laporan": "Laporan",
  "/kepatuhan": "Kepatuhan",
};

const MOBILE_PRIMARY_HREFS = ["/", "/box", "/review", "/laporan", "/kepatuhan"];

const MORE_WORK_ITEMS: Array<{ href: string; label: string; icon: IconName }> = NAV_ITEMS.filter((item) =>
  ["/ledger", "/ask", "/audit"].includes(item.href),
);
const MORE_PATHS = [...MORE_WORK_ITEMS.map((i) => i.href), "/transisi", HELP_ITEM.href, SYSTEM_ITEM.href, SETTINGS_ITEM.href];

const SIDEBAR_STORAGE_KEY = "kenshi.sidebar.collapsed";

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <AssistantProvider>
      <Shell>{children}</Shell>
    </AssistantProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { open: assistantOpen, openPanel, panelWidth } = useAssistant();
  const railVisible = railVisibleForPath(pathname);
  const { data: overview } = useApi<Overview>("/api/overview");
  const { data: compliance } = useApi<ComplianceOverview>("/api/compliance/overview");
  const pending = overview?.pending_count ?? 0;
  const complianceBlockers = compliance && compliance.period.status !== "closed" ? compliance.status.blockers : 0;
  const company = overview?.company;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarRestored, setSidebarRestored] = useState(false);

  // Restore the persisted sidebar preference after mount (localStorage is client-only
  // and may be unavailable); a timer keeps the state update out of the effect body.
  // The beforeInteractive script in layout.tsx has already pinned the pre-hydration
  // width/padding when collapsed, so React adopts the same layout without a flash.
  useEffect(() => {
    const id = window.setTimeout(() => {
      let collapsed = false;
      try {
        collapsed = window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
      } catch {
        // private mode / storage disabled: stay expanded
      }
      const root = document.documentElement;
      if (collapsed) root.setAttribute("data-sidebar-collapsed", "1");
      else root.removeAttribute("data-sidebar-collapsed");
      setSidebarCollapsed(collapsed);
      setSidebarRestored(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  // React owns the sidebar layout now; retire the bootstrap attributes so the
  // compiled width/padding classes take over on every later toggle.
  useEffect(() => {
    if (!sidebarRestored) return;
    const root = document.documentElement;
    root.removeAttribute("data-sidebar-booting");
    root.removeAttribute("data-sidebar-collapsed");
  }, [sidebarRestored]);

  const toggleSidebar = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        const isEditable =
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          Boolean((e.target as HTMLElement | null)?.isContentEditable);
        if (!isEditable) {
          e.preventDefault();
          setShortcutsOpen(true);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  return (
    <div
      className="min-h-screen"
      style={{ "--assistant-width": `${panelWidth}px` } as CSSProperties}
    >
      {/* ------------------------------------------------- Desktop sidebar */}
      <aside
        id="app-sidebar"
        aria-label="Sidebar aplikasi"
        className={cx(
          "fixed inset-y-0 left-0 z-40 hidden flex-col overflow-x-hidden overflow-y-auto border-r border-white/[0.07] bg-forest-deep text-paper md:flex",
          sidebarCollapsed ? "w-16" : "w-[264px]",
        )}
      >
        <div
          className={cx(
            "flex min-h-full flex-col",
            sidebarCollapsed ? "items-center px-2 pb-4 pt-4" : "px-3 pb-4 pt-5",
          )}
        >
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Luaskan sidebar"
              aria-expanded={false}
              aria-controls="app-sidebar"
              title="Luaskan sidebar"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/70 transition-colors hover:bg-white/[0.09] hover:text-white active:translate-y-px"
            >
              <Icon name="chevron-right" className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex items-start gap-2 px-2.5 pb-1">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-white">
                  {company?.name ?? "Kenshi"}
                </p>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-white/60">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime" />
                  <span>
                    {isMockData()
                      ? "Mode demo · data fiktif"
                      : company?.name === "CV Kopi Lereng Merbabu"
                        ? "Mode API · data fiktif"
                        : "Mode API"}
                  </span>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label="Penjelasan mode aplikasi"
                          className="inline-flex h-3.5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 font-mono text-[9px] font-semibold leading-none text-white/60 transition-colors hover:border-white/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/70"
                        >
                          ?
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right" align="start">
                        {isMockData()
                          ? "Berjalan di browser dengan data fiktif (localStorage). Tidak terhubung ke server atau database."
                          : company?.name === "CV Kopi Lereng Merbabu"
                            ? "Terhubung ke Go API + PostgreSQL dengan data contoh fiktif untuk uji coba."
                            : "Terhubung langsung ke Go API + PostgreSQL. Data disimpan di database server, bukan mock browser."}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label="Ciutkan sidebar"
                aria-expanded={true}
                aria-controls="app-sidebar"
                title="Ciutkan sidebar"
                className="-mr-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-white/60 transition-colors hover:bg-white/[0.09] hover:text-white active:translate-y-px"
              >
                <Icon name="chevron-left" className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Command shortcut */}
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Cari atau lompat ke halaman"
              title="Cari atau lompat (⌘K)"
              className="mt-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/60 transition-colors hover:bg-white/[0.08] hover:text-white active:translate-y-px"
            >
              <Icon name="search" className="h-[15px] w-[15px]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="mt-3 flex h-9 cursor-pointer items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-left text-[12.5px] text-white/60 transition-colors hover:bg-white/[0.08] hover:text-white active:translate-y-px"
            >
              <Icon name="search" className="h-[15px] w-[15px]" />
              <span className="flex-1">Cari atau lompat ke…</span>
              <kbd className="rounded-[4px] border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] leading-none text-white/60">
                ⌘K
              </kbd>
            </button>
          )}

          {/* Main nav */}
          <nav
            className={cx("flex flex-col gap-0.5", sidebarCollapsed ? "mt-4 items-center" : "mt-5")}
            aria-label="Navigasi utama"
          >
            {NAV_ITEMS.map((item) => {
              const isAsk = item.href === "/ask";
              const active = isAsk
                ? isActivePath(pathname, item.href) || (assistantOpen && pathname !== "/ask")
                : isActivePath(pathname, item.href);
              const badge = item.href === "/review" && pending > 0 ? pending : null;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  aria-expanded={isAsk && pathname !== "/ask" ? assistantOpen : undefined}
                  aria-controls={isAsk && pathname !== "/ask" ? "assistant-panel" : undefined}
                  title={sidebarCollapsed ? `${item.label}${isAsk ? " (⌘J)" : ""}` : undefined}
                  onClick={(e) => {
                    if (isAsk && pathname !== "/ask") {
                      e.preventDefault();
                      openPanel();
                    }
                  }}
                  className={cx(
                    "relative flex h-9 items-center rounded-lg text-[13px] font-medium transition-colors active:translate-y-px",
                    sidebarCollapsed ? "w-9 justify-center" : "gap-2.5 px-2.5",
                    active ? "bg-white/[0.09] text-white" : "text-white/60 hover:bg-white/[0.05] hover:text-white",
                  )}
                >
                  <span className="relative flex items-center justify-center">
                    <Icon
                      name={item.icon}
                      className={cx(
                        sidebarCollapsed ? "h-[17px] w-[17px]" : "h-4 w-4",
                        active ? "text-lime" : "text-white/65",
                      )}
                    />
                    {sidebarCollapsed && badge ? (
                      <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-[4px] bg-lime px-1 font-mono text-[9px] font-semibold leading-none text-[#1c1506]">
                        {badge}
                      </span>
                    ) : null}
                  </span>
                  <span className={sidebarCollapsed ? "sr-only" : "flex-1"}>{item.label}</span>
                  {!sidebarCollapsed && badge ? (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-lime px-1.5 font-mono text-[10.5px] font-semibold text-[#1c1506]">
                      {badge}
                    </span>
                  ) : null}
                  {!sidebarCollapsed && isAsk && !badge ? (
                    <kbd className="rounded-[4px] border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] leading-none text-white/55">
                      ⌘J
                    </kbd>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {/* SAK EP reporting */}
          {sidebarCollapsed ? (
            <span className="my-4 h-px w-8 bg-white/10" aria-hidden="true" />
          ) : (
            <p className="mb-1.5 mt-5 px-2.5 text-[10.5px] font-medium text-white/55">Pelaporan SAK EP</p>
          )}
          <nav className={cx("flex flex-col gap-0.5", sidebarCollapsed && "items-center")} aria-label="Navigasi pelaporan">
            {REPORTING_ITEMS.map((item) => {
              const active = isActivePath(pathname, item.href);
              const badge = item.href === "/kepatuhan" && complianceBlockers > 0 ? complianceBlockers : null;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={cx(
                    "relative flex h-9 items-center rounded-lg text-[13px] font-medium transition-colors active:translate-y-px",
                    sidebarCollapsed ? "w-9 justify-center" : "gap-2.5 px-2.5",
                    active ? "bg-white/[0.09] text-white" : "text-white/60 hover:bg-white/[0.05] hover:text-white",
                  )}
                >
                  <span className="relative flex items-center justify-center">
                    <Icon
                      name={item.icon}
                      className={cx(
                        sidebarCollapsed ? "h-[17px] w-[17px]" : "h-4 w-4",
                        active ? "text-lime" : "text-white/65",
                      )}
                    />
                    {sidebarCollapsed && badge ? (
                      <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-[4px] bg-lime px-1 font-mono text-[9px] font-semibold leading-none text-[#1c1506]">
                        {badge}
                      </span>
                    ) : null}
                  </span>
                  <span className={sidebarCollapsed ? "sr-only" : "flex-1"}>{item.label}</span>
                  {!sidebarCollapsed && badge ? (
                    <span
                      aria-label={`${badge} hambatan`}
                      className="flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-lime px-1.5 font-mono text-[10.5px] font-semibold text-[#1c1506]"
                    >
                      {badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="flex-1" />

          {/* Utility footer: Bantuan & System Design above Pengaturan */}
          <div
            className={cx(
              "mt-4 w-full",
              sidebarCollapsed ? "flex flex-col items-center gap-1" : "border-t border-white/10 pt-2",
            )}
          >
            <Link
              href={HELP_ITEM.href}
              title={sidebarCollapsed ? HELP_ITEM.label : undefined}
              aria-current={isActivePath(pathname, HELP_ITEM.href) ? "page" : undefined}
              className={cx(
                "relative flex h-9 items-center rounded-lg text-[12.5px] transition-colors active:translate-y-px",
                sidebarCollapsed ? "w-9 justify-center" : "gap-2.5 px-2.5",
                isActivePath(pathname, HELP_ITEM.href)
                  ? "bg-white/[0.09] text-white"
                  : "text-white/55 hover:bg-white/[0.05] hover:text-white",
              )}
            >
              <Icon
                name={HELP_ITEM.icon}
                className={cx(
                  "h-4 w-4",
                  isActivePath(pathname, HELP_ITEM.href) ? "text-lime" : "text-white/65",
                )}
              />
              <span className={sidebarCollapsed ? "sr-only" : "flex-1"}>{HELP_ITEM.label}</span>
            </Link>
            <Link
              href={SYSTEM_ITEM.href}
              title={sidebarCollapsed ? SYSTEM_ITEM.label : undefined}
              aria-current={isActivePath(pathname, SYSTEM_ITEM.href) ? "page" : undefined}
              className={cx(
                "relative flex h-9 items-center rounded-lg text-[12.5px] transition-colors active:translate-y-px",
                sidebarCollapsed ? "w-9 justify-center" : "gap-2.5 px-2.5",
                isActivePath(pathname, SYSTEM_ITEM.href)
                  ? "bg-white/[0.09] text-white"
                  : "text-white/55 hover:bg-white/[0.05] hover:text-white",
              )}
            >
              <Icon
                name={SYSTEM_ITEM.icon}
                className={cx(
                  "h-4 w-4",
                  isActivePath(pathname, SYSTEM_ITEM.href) ? "text-lime" : "text-white/65",
                )}
              />
              <span className={sidebarCollapsed ? "sr-only" : "flex-1"}>{SYSTEM_ITEM.label}</span>
            </Link>
            <Link
              href={SETTINGS_ITEM.href}
              title={sidebarCollapsed ? SETTINGS_ITEM.label : undefined}
              aria-current={isActivePath(pathname, SETTINGS_ITEM.href) ? "page" : undefined}
              className={cx(
                "relative flex h-9 items-center rounded-lg text-[12.5px] transition-colors active:translate-y-px",
                sidebarCollapsed ? "w-9 justify-center" : "gap-2.5 px-2.5",
                isActivePath(pathname, SETTINGS_ITEM.href)
                  ? "bg-white/[0.09] text-white"
                  : "text-white/55 hover:bg-white/[0.05] hover:text-white",
              )}
            >
              <Icon
                name="settings"
                className={cx(
                  "h-4 w-4",
                  isActivePath(pathname, SETTINGS_ITEM.href) ? "text-lime" : "text-white/65",
                )}
              />
              <span className={sidebarCollapsed ? "sr-only" : "flex-1"}>Pengaturan</span>
            </Link>
          </div>
        </div>
      </aside>

      {/* --------------------------------------------------- Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-card px-4 md:hidden">
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink">
            {company?.name ?? "Kenshi"}
          </span>
          {isMockData() || company?.name === "CV Kopi Lereng Merbabu" ? (
            <span className="shrink-0 rounded-[4px] border border-line bg-paper px-1.5 py-px font-mono text-[9px] font-medium uppercase tracking-wide text-muted">
              Demo
            </span>
          ) : null}
        </Link>
        <div className="flex items-center gap-1.5">
          {pathname === "/ask" ? null : (
            <button
              type="button"
              aria-label="Tanya buku"
              onClick={openPanel}
              className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-paper active:translate-y-px"
            >
              <Icon name="chat" className="h-[17px] w-[17px]" />
              Tanya
            </button>
          )}
          <button
            type="button"
            aria-label="Cari atau lompat ke halaman"
            onClick={() => setPaletteOpen(true)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-line bg-card text-ink-soft transition-colors hover:bg-paper active:translate-y-px"
          >
            <Icon name="search" className="h-[17px] w-[17px]" />
          </button>
          <Link
            href="/settings"
            aria-label="Pengaturan"
            className={cx(
              "flex h-9 w-9 items-center justify-center rounded-lg border transition-colors active:translate-y-px",
              isActivePath(pathname, "/settings")
                ? "border-forest bg-forest text-white"
                : "border-line bg-card text-ink-soft hover:bg-paper",
            )}
          >
            <Icon name="settings" className="h-[17px] w-[17px]" />
          </Link>
        </div>
      </div>

      {/* ------------------------------------------------------ Main content */}
      <div
        className={cx(
          "app-shell-content",
          sidebarCollapsed ? "md:pl-16" : "md:pl-[264px]",
          // Closed: reserve the 44px collapsed rail. Open at xl (≥1280): dock
          // the resizable panel (--assistant-width) beside the content instead of covering it.
          railVisible && !assistantOpen && "md:pr-11",
          assistantOpen && "assistant-open",
        )}
      >
        <main className="w-full min-w-0 px-4 pb-28 pt-5 sm:px-6 sm:pt-7 md:pb-12 lg:px-8 lg:pt-8 xl:px-10">
          {children}
        </main>
      </div>

      {/* ----------------------------------------------- Mobile bottom tabs */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card pb-[max(6px,env(safe-area-inset-bottom))] md:hidden"
        aria-label="Navigasi bawah"
      >
        <div className="grid grid-cols-6">
          {[...NAV_ITEMS, ...REPORTING_ITEMS]
            .filter((item) => MOBILE_PRIMARY_HREFS.includes(item.href))
            .map((item) => {
              const active = isActivePath(pathname, item.href);
              const badge =
                item.href === "/review" && pending > 0
                  ? pending
                  : item.href === "/kepatuhan" && complianceBlockers > 0
                    ? complianceBlockers
                    : null;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setMoreOpen(false)}
                className={cx(
                  "relative flex flex-col items-center gap-0.5 px-1 pb-1.5 pt-3 text-[10px] font-medium transition-colors",
                  active ? "text-forest" : "text-muted",
                )}
              >
                {active ? <span className="absolute top-0 h-[2px] w-6 bg-forest" /> : null}
                <span className="relative">
                  <Icon name={item.icon} className="h-[19px] w-[19px]" strokeWidth={active ? 2 : 1.7} />
                  {badge ? (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-[4px] bg-amber px-1 font-mono text-[9px] font-semibold leading-none text-white">
                      {badge}
                    </span>
                  ) : null}
                </span>
                <span className="max-w-full truncate">{MOBILE_SHORT[item.href] ?? item.label}</span>
              </Link>
            );
          })}
          {(() => {
            const moreActive = MORE_PATHS.some((href) => isActivePath(pathname, href));
            return (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen(true)}
                className={cx(
                  "relative flex cursor-pointer flex-col items-center gap-0.5 px-1 pb-1.5 pt-3 text-[10px] font-medium transition-colors",
                  moreActive ? "text-forest" : "text-muted",
                )}
              >
                {moreActive ? <span className="absolute top-0 h-[2px] w-6 bg-forest" /> : null}
                <Icon name="more" className="h-[19px] w-[19px]" strokeWidth={moreActive ? 2 : 1.7} />
                <span className="max-w-full truncate">Lainnya</span>
              </button>
            );
          })()}
        </div>
      </nav>

      {/* ------------------------------------------- Mobile more sheet */}
      {moreOpen ? (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigasi lainnya">
          <button
            type="button"
            aria-label="Tutup navigasi lainnya"
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-forest-deep/45 backdrop-blur-[1px]"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[82vh] overflow-y-auto rounded-t-2xl border-t border-line bg-card px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-16px_40px_rgba(8,28,47,0.28)]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" aria-hidden="true" />
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-[14px] font-semibold text-ink">Lainnya</p>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setMoreOpen(false)}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line bg-card text-ink-soft transition-colors hover:bg-paper active:translate-y-px"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>

            <p className="mb-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted">Kerja</p>
            <div className="space-y-1">
              {[...MORE_WORK_ITEMS, HELP_ITEM, SYSTEM_ITEM, SETTINGS_ITEM].map((item) => {
                const active = isActivePath(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={(e) => {
                      setMoreOpen(false);
                      if (item.href === "/ask" && pathname !== "/ask") {
                        e.preventDefault();
                        openPanel();
                      }
                    }}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "flex h-11 items-center gap-3 rounded-lg border px-3 text-[13px] font-medium transition-colors active:translate-y-px",
                      active ? "border-forest/30 bg-lime-soft text-ink" : "border-line bg-card text-ink-soft hover:bg-paper",
                    )}
                  >
                    <Icon name={item.icon} className="h-4 w-4 text-forest" />
                    <span className="flex-1">{item.label}</span>
                    <Icon name="chevron-right" className="h-3.5 w-3.5 text-muted" />
                  </Link>
                );
              })}
            </div>

            <p className="mb-1.5 mt-4 px-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted">
              Pelaporan SAK EP
            </p>
            <div className="space-y-1">
              {REPORTING_ITEMS.filter((item) => item.href === "/transisi").map((item) => {
                const active = isActivePath(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "flex h-11 items-center gap-3 rounded-lg border px-3 text-[13px] font-medium transition-colors active:translate-y-px",
                      active ? "border-forest/30 bg-lime-soft text-ink" : "border-line bg-card text-ink-soft hover:bg-paper",
                    )}
                  >
                    <Icon name={item.icon} className="h-4 w-4 text-forest" />
                    <span className="flex-1">{item.label}</span>
                    <Icon name="chevron-right" className="h-3.5 w-3.5 text-muted" />
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      <AssistantPanel />

      {paletteOpen ? <CommandPalette onClose={() => setPaletteOpen(false)} /> : null}
      <ShortcutModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
