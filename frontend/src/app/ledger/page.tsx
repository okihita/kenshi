"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { usePageAskContext } from "@/components/AssistantProvider";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBox,
  Input,
  Kicker,
  PageHeader,
  SectionTitle,
  Segmented,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import { CHART_COLORS, MonthlyBarsChart } from "@/components/charts";
import { JournalDrawer } from "@/components/JournalDetail";
import ManualJournalModal from "@/components/ManualJournalModal";
import { useApi, useJakartaMonth } from "@/lib/hooks";
import { formatDate, formatIDR, formatPct } from "@/lib/format";
import { accountTypeLabel } from "@/lib/labels";
import {
  LEDGER_DEFAULT_SORT,
  defaultLedgerSortDirection,
  sortLedgerRows,
  type LedgerSort,
  type LedgerSortKey,
} from "@/lib/ledger-view";
import type { LedgerRow, MonthPL, TaxReport, TrialBalance } from "@/lib/api";

type Tab = "pl" | "tb" | "ledger" | "tax";

const TYPE_ORDER = ["asset", "liability", "equity", "revenue", "expense"];

function SortHeader({
  label,
  column,
  align = "left",
  sort,
  onSort,
  className,
}: {
  label: string;
  column: LedgerSortKey;
  align?: "left" | "right";
  sort: LedgerSort;
  onSort: (key: LedgerSortKey) => void;
  className?: string;
}) {
  const active = sort.key === column;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={className}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        title={`Urutkan berdasarkan ${label.toLowerCase()}`}
        className={cx(
          "inline-flex w-full cursor-pointer items-center gap-1 rounded-sm font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35",
          align === "right" ? "justify-end" : "text-left",
        )}
      >
        {label}
        <Icon
          name="chevron-down"
          className={cx(
            "h-3 w-3 shrink-0 transition-transform",
            active ? "text-forest" : "text-muted/40",
            active && sort.dir === "asc" && "rotate-180",
          )}
        />
      </button>
    </th>
  );
}

export default function LedgerPage() {
  const toast = useToast();
  const [manualOpen, setManualOpen] = useState(false);
  const plApi = useApi<{ months: MonthPL[] }>("/api/reports/income-statement");
  const tbApi = useApi<TrialBalance>("/api/reports/trial-balance");
  const ledgerApi = useApi<{ lines: LedgerRow[] }>("/api/ledger?limit=600");
  const taxApi = useApi<TaxReport>("/api/reports/tax");
  const monthFromClock = useJakartaMonth();

  const [tab, setTab] = useState<Tab>("pl");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<LedgerSort>(LEDGER_DEFAULT_SORT);
  const [visible, setVisible] = useState(60);
  const [detailId, setDetailId] = useState<string | null>(null);

  usePageAskContext(useMemo(() => ({ tab }), [tab]));

  // Deep links: /ledger?tab=pl|tb|ledger|tax — also the target of assistant actions.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const raw = new URLSearchParams(window.location.search).get("tab");
      if (raw && ["pl", "tb", "ledger", "tax"].includes(raw)) setTab(raw as Tab);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const changeTab = (next: Tab) => {
    setTab(next);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", next === "pl" ? "/ledger" : `/ledger?tab=${next}`);
    }
  };

  const months = plApi.data?.months ?? [];
  const tb = tbApi.data ?? null;
  const lines = useMemo(() => ledgerApi.data?.lines ?? [], [ledgerApi.data]);
  const tax = taxApi.data ?? null;

  const currentMonth = monthFromClock ?? "9999-12";
  const closedMonths = months.filter((m) => m.month < currentMonth);
  const basis = closedMonths.length > 0 ? closedMonths : months;
  const latest = basis[basis.length - 1];
  const latestMonth = latest?.month ?? "";
  const latestShort = latest?.label.split(" ")[0] ?? "—";
  const composition = expenseComposition(lines, latestMonth);
  const compositionTotal = composition.reduce((s, e) => s + e.amount, 0);

  const filteredLines = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return lines;
    return lines.filter((l) =>
      `${l.description} ${l.account_name} ${l.account_code} ${l.journal_id}`.toLowerCase().includes(needle),
    );
  }, [lines, q]);

  const sortedLines = useMemo(() => sortLedgerRows(filteredLines, sort), [filteredLines, sort]);

  const toggleSort = (key: LedgerSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: defaultLedgerSortDirection(key) },
    );
    setVisible(60);
  };

  const exportCsv = () => {
    const esc = (v: string | number): string => {
      const s = String(v);
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ["Diposting", "Tanggal", "Jurnal", "Keterangan", "Kode akun", "Akun", "Debit", "Kredit"];
    const body = sortedLines.map((l) => [
      l.posted_at,
      l.date,
      l.journal_id,
      l.description,
      l.account_code,
      l.account_name,
      l.debit,
      l.credit,
    ]);
    const csv = `\uFEFF${[header, ...body].map((r) => r.map(esc).join(",")).join("\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "buku-besar-kenshi.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.push({
      tone: "success",
      title: "CSV buku besar diunduh",
      description: `${filteredLines.length} baris diekspor dari buku besar.`,
    });
  };

  return (
    <div>
      <PageHeader
        title="Buku besar"
        description="Semua laporan dihitung ulang dari jurnal yang sudah diposting. Tidak ada baris yang dihapus — pembatalan selalu lewat jurnal balik."
        actions={
          <Button variant="primary" size="md" icon="plus" onClick={() => setManualOpen(true)}>
            Jurnal manual
          </Button>
        }
      />

      <div className="mb-4">
        <Segmented<Tab>
          value={tab}
          onChange={changeTab}
          options={[
            { value: "pl", label: "Laba rugi" },
            { value: "tb", label: "Neraca saldo" },
            { value: "ledger", label: "Buku besar", count: lines.length },
            { value: "tax", label: "PPN" },
          ]}
        />
        <p className="mt-2 hidden text-[12px] text-muted lg:block">
          {tab === "pl"
            ? months.length > 0
              ? `${months.length} bulan · seluruh angka dari jurnal yang sudah diposting`
              : "Belum ada periode terposting"
            : tab === "tb"
              ? "Neraca saldo selalu seimbang setelah jurnal valid"
              : tab === "ledger"
                ? "Setiap baris bisa dilacak ke jurnal dan dokumen sumbernya"
                : "Hanya PPN yang tertulis di dokumen — bukan tarif otomatis"}
        </p>
      </div>

      <div className="mt-4">
        {/* ------------------------------------------------------- Laba rugi */}
        {tab === "pl" ? (
          plApi.error && !plApi.data ? (
            <ErrorBox message={plApi.error} onRetry={plApi.reload} />
          ) : plApi.loading && !plApi.data ? (
            <div className="grid grid-cols-12 gap-4">
              <Skeleton className="col-span-12 h-[380px] rounded-2xl xl:col-span-8" />
              <Skeleton className="col-span-12 h-[380px] rounded-2xl xl:col-span-4" />
              <Skeleton className="col-span-12 h-[280px] rounded-2xl" />
            </div>
          ) : months.length === 0 ? (
            <EmptyState title="Belum ada laporan" description="Laba rugi muncul setelah ada jurnal yang diposting ke buku besar." />
          ) : (
            <div className="grid grid-cols-12 gap-4">
              {/* Chart */}
              <Card className="col-span-12 p-5 sm:p-6 xl:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <SectionTitle>Penjualan vs total biaya</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">
                      {months.length} bulan diposting · {months[0]?.label} – {months[months.length - 1]?.label} · arahkan kursor untuk angka persisnya
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="mint">Laba bersih {formatIDR(months.reduce((s, m) => s + m.net_profit, 0))}</Badge>
                  </div>
                </div>
                <div className="mt-4">
                  <MonthlyBarsChart data={months} height={288} />
                </div>
                <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
                  <div>
                    <Kicker>Total penjualan</Kicker>
                    <p className="tnum mt-1 text-[15px] font-semibold text-ink">{formatIDR(months.reduce((s, m) => s + m.revenue, 0))}</p>
                  </div>
                  <div>
                    <Kicker>Total laba bersih</Kicker>
                    <p className="tnum mt-1 text-[15px] font-semibold text-forest">{formatIDR(months.reduce((s, m) => s + m.net_profit, 0))}</p>
                  </div>
                  <div>
                    <Kicker>Margin kotor tertinggi</Kicker>
                    <p className="mt-1 text-[15px] font-semibold text-ink">
                      {formatPct(months.reduce((a, b) => (b.gross_margin > a.gross_margin ? b : a)).gross_margin)}
                      <span className="ml-1.5 text-[12px] font-normal text-muted">
                        ({months.reduce((a, b) => (b.gross_margin > a.gross_margin ? b : a)).label})
                      </span>
                    </p>
                  </div>
                </div>
              </Card>

              {/* Composition */}
              <Card className="col-span-12 p-5 sm:p-6 xl:col-span-4">
                <SectionTitle>Komposisi beban {latestShort}</SectionTitle>
                <p className="mt-1 text-[12px] text-muted">Ke mana biaya pergi · jurnal posted</p>

                <div className="mt-5 flex h-3 w-full overflow-hidden rounded-[3px] bg-paper-deep" aria-hidden="true">
                  {composition.map((e, i) => (
                    <span
                      key={e.code}
                      className="h-full"
                      style={{
                        width: `${compositionTotal ? (e.amount / compositionTotal) * 100 : 0}%`,
                        background: CHART_COLORS[i % CHART_COLORS.length],
                      }}
                    />
                  ))}
                </div>
                <p className="tnum mt-2.5 text-[12px] text-muted">
                  Total beban <span className="text-[13px] font-semibold text-ink">{formatIDR(compositionTotal)}</span>
                </p>

                <ul className="mt-3 divide-y divide-line/70 border-t border-line">
                  {composition.length === 0 ? (
                    <li className="py-4 text-[12.5px] text-muted">Belum ada beban diposting bulan ini.</li>
                  ) : (
                    composition.map((e, i) => (
                      <li key={e.code} className="flex items-center gap-2.5 py-2.5 text-[12px]">
                        <span
                          className="h-2 w-2 shrink-0 rounded-[2px]"
                          style={{ background: CHART_COLORS[i % CHART_COLORS.length] }}
                        />
                        <span className="min-w-0 flex-1 truncate text-ink-soft">{e.name}</span>
                        <span className="tnum shrink-0 font-medium text-ink">{formatIDR(e.amount)}</span>
                        <span className="tnum w-10 shrink-0 text-right text-[11px] text-muted">
                          {formatPct(compositionTotal ? e.amount / compositionTotal : 0, 1)}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              </Card>

              {/* Monthly table */}
              <Card className="col-span-12 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                  <div>
                    <SectionTitle>Laba rugi bulanan</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">Disusun dari jurnal posted · dalam Rupiah</p>
                  </div>
                  <Badge tone="neutral">{months.length} bulan</Badge>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-[12.5px]">
                    <thead>
                      <tr className="border-b border-line bg-paper/60">
                        <th className="px-5 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Bulan</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Penjualan</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">HPP</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Laba kotor</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Beban operasional</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Laba bersih</th>
                        <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Margin kotor</th>
                        <th className="px-5 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Margin bersih</th>
                      </tr>
                    </thead>
                    <tbody className="tnum divide-y divide-line/70">
                      {months.map((m) => {
                        const isLatest = m.month === latestMonth;
                        const isRunning = m.month >= currentMonth;
                        return (
                          <tr key={m.month} className={cx("transition-colors hover:bg-paper/60", isLatest && "bg-lime-soft/40 hover:bg-lime-soft/55")}>
                            <td className="whitespace-nowrap px-5 py-3 font-medium text-ink sm:px-6">
                              {m.label}
                              {isRunning ? (
                                <span className="ml-2 rounded-[4px] bg-amber-soft px-1.5 py-px font-mono text-[9px] uppercase tracking-wide text-amber-ink">berjalan</span>
                              ) : isLatest ? (
                                <span className="ml-2 rounded-[4px] bg-forest px-1.5 py-px font-mono text-[9px] uppercase tracking-wide text-white">terbaru</span>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-ink">{formatIDR(m.revenue)}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-muted">{formatIDR(m.cogs)}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right font-medium text-ink">{formatIDR(m.gross_profit)}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-muted">{formatIDR(m.opex)}</td>
                            <td className={cx("whitespace-nowrap px-3 py-3 text-right font-semibold", isLatest ? "text-forest" : "text-ink")}>{formatIDR(m.net_profit)}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-ink-soft">{formatPct(m.gross_margin)}</td>
                            <td className="whitespace-nowrap px-5 py-3 text-right text-ink-soft sm:px-6">{formatPct(m.net_margin)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="tnum border-t-2 border-line-strong bg-paper/70 text-[12.5px] font-semibold text-ink">
                      <tr>
                        <td className="px-5 py-3 sm:px-6">Total</td>
                        <td className="px-3 py-3 text-right">{formatIDR(months.reduce((s, m) => s + m.revenue, 0))}</td>
                        <td className="px-3 py-3 text-right text-muted">{formatIDR(months.reduce((s, m) => s + m.cogs, 0))}</td>
                        <td className="px-3 py-3 text-right">{formatIDR(months.reduce((s, m) => s + m.gross_profit, 0))}</td>
                        <td className="px-3 py-3 text-right text-muted">{formatIDR(months.reduce((s, m) => s + m.opex, 0))}</td>
                        <td className="px-3 py-3 text-right text-forest">{formatIDR(months.reduce((s, m) => s + m.net_profit, 0))}</td>
                        <td className="px-3 py-3" />
                        <td className="px-5 py-3 sm:px-6" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Card>
            </div>
          )
        ) : null}

        {/* ----------------------------------------------------- Neraca saldo */}
        {tab === "tb" ? (
          tbApi.error && !tbApi.data ? (
            <ErrorBox message={tbApi.error} onRetry={tbApi.reload} />
          ) : tbApi.loading && !tbApi.data ? (
            <Skeleton className="h-[520px] rounded-2xl" />
          ) : !tb ? (
            <EmptyState title="Belum ada neraca saldo" description="Neraca saldo akan muncul setelah ada jurnal yang diposting." />
          ) : (
            <Card className="overflow-hidden">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <SectionTitle>Neraca saldo</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">Seluruh akun dengan pergerakan · dari jurnal yang sudah diposting</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={tb.balanced ? "mint" : "rust"} icon={tb.balanced ? "shield" : "alert"}>
                      {tb.balanced ? "Seimbang" : "Tidak seimbang"}
                    </Badge>
                    <Badge tone="neutral">{tb.rows.filter((r) => r.debit || r.credit).length} akun</Badge>
                  </div>
                </div>
                <div
                  className={cx(
                    "mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border px-4 py-3 text-[12.5px]",
                    tb.balanced ? "border-mint-line bg-mint text-mint-ink" : "border-rust-line bg-rust-soft text-rust-ink",
                  )}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Icon name={tb.balanced ? "check-circle" : "alert"} className="h-4 w-4" />
                    {tb.balanced
                      ? "Total debit sama dengan total kredit — setiap jurnal punya pasangan yang seimbang."
                      : "Ada selisih antara total debit dan kredit."}
                  </span>
                  <span className="tnum ml-auto">
                    Debit <span className="font-semibold">{formatIDR(tb.total_debit)}</span> = Kredit{" "}
                    <span className="font-semibold">{formatIDR(tb.total_credit)}</span>
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-[12.5px]">
                  <thead>
                    <tr className="border-b border-line bg-paper/60">
                      <th className="px-5 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Kode</th>
                      <th className="px-3 py-3 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Nama akun</th>
                      <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Total debit</th>
                      <th className="px-3 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Total kredit</th>
                      <th className="px-5 py-3 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted sm:px-6">Saldo (D − K)</th>
                    </tr>
                  </thead>
                  <tbody className="tnum">
                    {TYPE_ORDER.map((type) => {
                      const group = tb.rows.filter((r) => r.type === type && (r.debit !== 0 || r.credit !== 0));
                      if (group.length === 0) return null;
                      return (
                        <FragmentRows key={type} type={type} group={group} />
                      );
                    })}
                    <tr className="border-t-2 border-line-strong bg-paper/70 font-semibold text-ink">
                      <td colSpan={2} className="px-5 py-3.5 sm:px-6">Total</td>
                      <td className="px-3 py-3.5 text-right">{formatIDR(tb.total_debit)}</td>
                      <td className="px-3 py-3.5 text-right">{formatIDR(tb.total_credit)}</td>
                      <td className="px-5 py-3.5 text-right text-forest">{formatIDR(tb.total_debit - tb.total_credit)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="border-t border-line bg-paper/40 px-5 py-3 text-[11.5px] text-muted sm:px-6">
                Saldo normal akun aset &amp; beban di sisi debit; liabilitas, ekuitas &amp; pendapatan di sisi kredit. Akun
                tanpa pergerakan disembunyikan.
              </p>
            </Card>
          )
        ) : null}

        {/* ------------------------------------------------------ Buku besar */}
        {tab === "ledger" ? (
          ledgerApi.error && !ledgerApi.data ? (
            <ErrorBox message={ledgerApi.error} onRetry={ledgerApi.reload} />
          ) : ledgerApi.loading && !ledgerApi.data ? (
            <Skeleton className="h-[520px] rounded-2xl" />
          ) : (
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <SectionTitle>Buku besar</SectionTitle>
                  <p className="mt-1 text-[12px] text-muted">
                    {lines.length} baris terbaru · klik baris untuk membuka jurnal &amp; sumbernya
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <Input
                      value={q}
                      onChange={(e) => {
                        setQ(e.target.value);
                        setVisible(60);
                      }}
                      placeholder="Cari keterangan, akun, jurnal…"
                      aria-label="Cari baris buku besar"
                      className="h-9 w-[220px] pl-9 pr-9 text-[12.5px] sm:w-[260px]"
                    />
                    {q ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQ("");
                          setVisible(60);
                        }}
                        aria-label="Hapus pencarian"
                        className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink"
                      >
                        <Icon name="x" className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <Button variant="secondary" size="md" icon="download" onClick={exportCsv} disabled={filteredLines.length === 0}>
                    Ekspor CSV
                  </Button>
                </div>
              </div>

              {filteredLines.length === 0 ? (
                <div className="p-5 sm:p-6">
                  <EmptyState icon="search" title="Tidak ada baris yang cocok" description="Coba kata kunci lain, atau hapus pencarian." />
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[860px] text-[12.5px]">
                      <thead>
                        <tr className="border-b border-line bg-paper/60">
                          <SortHeader label="Tanggal" column="date" sort={sort} onSort={toggleSort} className="px-5 py-3 sm:px-6" />
                          <SortHeader label="Jurnal" column="journal" sort={sort} onSort={toggleSort} className="px-3 py-3" />
                          <SortHeader label="Keterangan" column="description" sort={sort} onSort={toggleSort} className="px-3 py-3" />
                          <SortHeader label="Akun" column="account" sort={sort} onSort={toggleSort} className="px-3 py-3" />
                          <SortHeader label="Debit" column="debit" align="right" sort={sort} onSort={toggleSort} className="px-3 py-3" />
                          <SortHeader label="Kredit" column="credit" align="right" sort={sort} onSort={toggleSort} className="px-5 py-3 sm:px-6" />
                        </tr>
                      </thead>
                      <tbody className="tnum divide-y divide-line/70">
                        {sortedLines.slice(0, visible).map((l) => (
                          <tr
                            key={l.id}
                            tabIndex={0}
                            onClick={() => setDetailId(l.journal_id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setDetailId(l.journal_id);
                              }
                            }}
                            className="cursor-pointer transition-colors hover:bg-paper/70 focus-visible:bg-paper/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-forest/35"
                            title={`Buka ${l.journal_id}`}
                          >
                            <td className="whitespace-nowrap px-5 py-3 text-[11.5px] text-muted sm:px-6">{formatDate(l.date)}</td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <span className="rounded-md border border-forest/15 bg-lime-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-forest">
                                {l.journal_id}
                              </span>
                            </td>
                            <td className="max-w-[280px] truncate px-3 py-3 text-ink-soft" title={l.description}>{l.description}</td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <span className="font-mono text-[10.5px] text-muted">{l.account_code}</span>{" "}
                              <span className="text-ink">{l.account_name}</span>
                            </td>
                            <td className={cx("whitespace-nowrap px-3 py-3 text-right", l.debit ? "font-medium text-ink" : "text-muted/40")}>
                              {l.debit ? formatIDR(l.debit) : "—"}
                            </td>
                            <td className={cx("whitespace-nowrap px-5 py-3 text-right sm:px-6", l.credit ? "font-medium text-ink" : "text-muted/40")}>
                              {l.credit ? formatIDR(l.credit) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper/40 px-5 py-3.5 text-[12px] text-muted sm:px-6">
                    <span>
                      Menampilkan {Math.min(visible, filteredLines.length)} dari {filteredLines.length} baris
                      {q.trim() ? ` · filter “${q.trim()}”` : ""}
                    </span>
                    {visible < filteredLines.length ? (
                      <Button variant="secondary" size="sm" onClick={() => setVisible((v) => v + 60)}>
                        Tampilkan 60 lagi
                      </Button>
                    ) : null}
                  </div>
                </>
              )}
            </Card>
          )
        ) : null}

        {/* --------------------------------------------------------------- PPN */}
        {tab === "tax" ? (
          taxApi.error && !taxApi.data ? (
            <ErrorBox message={taxApi.error} onRetry={taxApi.reload} />
          ) : taxApi.loading && !taxApi.data ? (
            <div className="space-y-4">
              <Skeleton className="h-28 rounded-2xl" />
              <Skeleton className="h-56 rounded-2xl" />
            </div>
          ) : tax ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Card className="p-5">
                  <Kicker>PPN Keluaran</Kicker>
                  <p className="tnum mt-2 text-[26px] font-semibold leading-none tracking-[-0.01em] text-ink">{formatIDR(tax.output_vat)}</p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-muted">Pajak yang dipungut dari penjualan · akun 2-2000</p>
                </Card>
                <Card className="p-5">
                  <Kicker>PPN Masukan</Kicker>
                  <p className="tnum mt-2 text-[26px] font-semibold leading-none tracking-[-0.01em] text-ink">{formatIDR(tax.input_vat)}</p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-muted">Pajak yang dibayar ke vendor · akun 1-1400</p>
                </Card>
                <section
                  className={cx(
                    "rounded-2xl border p-5",
                    tax.payable > 0 ? "border-amber-line bg-amber-soft" : tax.payable < 0 ? "border-mint-line bg-mint" : "border-line bg-card",
                  )}
                >
                  <Kicker className={tax.payable > 0 ? "text-amber-ink/80" : tax.payable < 0 ? "text-mint-ink/80" : ""}>Posisi PPN</Kicker>
                  <p className="tnum mt-2 text-[26px] font-semibold leading-none tracking-[-0.01em] text-ink">{formatIDR(Math.abs(tax.payable))}</p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
                    {tax.payable > 0 ? "Kurang bayar — Keluaran lebih besar dari Masukan." : tax.payable < 0 ? "Lebih bayar — Masukan lebih besar dari Keluaran." : "Impas — Keluaran sama dengan Masukan."}
                  </p>
                </section>
              </div>

              {tax.output_vat === 0 && tax.input_vat === 0 ? (
                <Card className="p-5 sm:p-6">
                  <div className="flex flex-col items-start gap-5 md:flex-row md:items-center">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-line bg-paper text-forest">
                      <Icon name="receipt" className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">Belum ada PPN yang tercatat di buku besar</h2>
                      <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
                        Buku besar ini hanya memisahkan PPN yang tertulis di dokumen — bukan menghitung tarif sendiri. Coba
                        unggah faktur dengan baris <code className="rounded-md border border-line bg-paper px-1.5 py-0.5 font-mono text-[11.5px] text-ink-soft">ppn:</code>{" "}
                        di AI Box, setujui drafnya, dan rekap ini akan terisi otomatis.
                      </p>
                    </div>
                    <Link href="/box" className={buttonStyles("primary", "md")}>
                      <Icon name="plus" className="h-4 w-4" />
                      Coba faktur + PPN
                    </Link>
                  </div>
                  <div className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-3">
                    <div className="rounded-lg border border-line bg-paper/50 px-4 py-3">
                      <Kicker className="text-ink-soft">Penjualan ber-PPN</Kicker>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">PPN Keluaran masuk akun <span className="font-mono text-[11px]">2-2000</span>, dasar pengenaan ke akun pendapatan.</p>
                    </div>
                    <div className="rounded-lg border border-line bg-paper/50 px-4 py-3">
                      <Kicker className="text-ink-soft">Pembelian ber-PPN</Kicker>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">PPN Masukan masuk akun <span className="font-mono text-[11px]">1-1400</span>, dasar pengenaan ke akun beban.</p>
                    </div>
                    <div className="rounded-lg border border-line bg-paper/50 px-4 py-3">
                      <Kicker className="text-ink-soft">Yang belum ada</Kicker>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">Perhitungan tarif otomatis, PPh 21/23, dan pembuatan e-Faktur belum termasuk prototipe ini.</p>
                    </div>
                  </div>
                </Card>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card className="p-5 sm:p-6">
                    <SectionTitle>Sumber PPN Keluaran</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">Jurnal yang memuat akun 2-2000</p>
                    <SourceLinkList sources={tax.output_sources} onOpen={(id) => setDetailId(id)} />
                  </Card>
                  <Card className="p-5 sm:p-6">
                    <SectionTitle>Sumber PPN Masukan</SectionTitle>
                    <p className="mt-1 text-[12px] text-muted">Jurnal yang memuat akun 1-1400</p>
                    <SourceLinkList sources={tax.input_sources} onOpen={(id) => setDetailId(id)} />
                  </Card>
                  <p className="lg:col-span-2 text-[12px] leading-relaxed text-muted">
                    Rekap ini hanya memisahkan PPN yang tercantum di dokumen. Perhitungan tarif PPN/PPh, PPh 21/23, dan
                    e-Faktur belum termasuk prototipe.
                  </p>
                </div>
              )}
            </div>
          ) : null
        ) : null}
      </div>

      <JournalDrawer journalId={detailId} onClose={() => setDetailId(null)} />
      <ManualJournalModal open={manualOpen} onClose={() => setManualOpen(false)} />
    </div>
  );
}

/* ------------------------------------------------------------- helpers */

function expenseComposition(lines: LedgerRow[], month: string): Array<{ code: string; name: string; amount: number }> {
  const sums = new Map<string, { name: string; amount: number }>();
  for (const l of lines) {
    if (!month || l.date.slice(0, 7) !== month) continue;
    if (!(l.account_code.startsWith("5-") || l.account_code.startsWith("6-"))) continue;
    const prev = sums.get(l.account_code) ?? { name: l.account_name, amount: 0 };
    prev.amount += l.debit - l.credit;
    sums.set(l.account_code, prev);
  }
  const list = [...sums.entries()]
    .filter(([, v]) => v.amount > 0)
    .map(([code, v]) => ({ code, name: v.name, amount: v.amount }))
    .sort((a, b) => b.amount - a.amount);
  if (list.length <= 5) return list;
  const top = list.slice(0, 5);
  const rest = list.slice(5).reduce((s, x) => s + x.amount, 0);
  return [...top, { code: "lain", name: "Akun lainnya", amount: rest }];
}

function FragmentRows({
  type,
  group,
}: {
  type: string;
  group: TrialBalance["rows"];
}) {
  return (
    <>
      <tr className="bg-paper/50">
        <td colSpan={5} className="px-5 pb-1.5 pt-3.5 text-[11px] font-semibold text-ink-soft sm:px-6">
          {accountTypeLabel(type)}
        </td>
      </tr>
      {group.map((r) => (
        <tr key={r.code} className="transition-colors hover:bg-paper/60">
          <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11.5px] text-muted sm:px-6">{r.code}</td>
          <td className="px-3 py-2.5 font-medium text-ink">{r.name}</td>
          <td className="whitespace-nowrap px-3 py-2.5 text-right text-ink-soft">{r.debit ? formatIDR(r.debit) : "—"}</td>
          <td className="whitespace-nowrap px-3 py-2.5 text-right text-ink-soft">{r.credit ? formatIDR(r.credit) : "—"}</td>
          <td className={cx("whitespace-nowrap px-5 py-2.5 text-right font-medium sm:px-6", r.balance > 0 ? "text-ink" : r.balance < 0 ? "text-clay-ink" : "text-muted/50")}>
            {r.balance !== 0 ? formatIDR(r.balance) : "—"}
          </td>
        </tr>
      ))}
    </>
  );
}

function SourceLinkList({
  sources,
  onOpen,
}: {
  sources: TaxReport["output_sources"];
  onOpen: (journalId: string) => void;
}) {
  if (sources.length === 0) {
    return (
      <div className="mt-4 rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-6 text-center text-[12.5px] text-muted">
        Belum ada jurnal dengan akun ini.
      </div>
    );
  }
  return (
    <ul className="mt-3 divide-y divide-line/80">
      {sources.map((s) => (
        <li key={s.journal_id}>
          <button
            type="button"
            onClick={() => onOpen(s.journal_id)}
            className="flex w-full cursor-pointer items-center gap-3 rounded-md px-1 py-2.5 text-left transition-colors hover:bg-paper/70 active:translate-y-px"
          >
            <span className="rounded-md border border-forest/15 bg-lime-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-forest">{s.journal_id}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] text-ink-soft">{s.label}</span>
            <span className="tnum text-[13px] font-semibold text-ink">{formatIDR(s.amount)}</span>
            <Icon name="chevron-right" className="h-4 w-4 text-muted/50" />
          </button>
        </li>
      ))}
    </ul>
  );
}
