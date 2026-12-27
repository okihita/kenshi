"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePageAskContext } from "@/components/AssistantProvider";
import { Button, PageHeader, Segmented, Skeleton } from "@/components/ui";
import { useToast } from "@/components/toast";
import { JournalDrawer } from "@/components/JournalDetail";
import ManualJournalModal from "@/components/ManualJournalModal";
import { ProfitLossTab } from "@/components/ledger/ProfitLossTab";
import { TrialBalanceTab } from "@/components/ledger/TrialBalanceTab";
import { GeneralLedgerTab } from "@/components/ledger/GeneralLedgerTab";
import { TaxTab } from "@/components/ledger/TaxTab";
import { ReconciliationTab, type ReconFilter } from "@/components/ledger/ReconciliationTab";
import { AgingTab } from "@/components/ledger/AgingTab";
import { useApi, useJakartaMonth } from "@/lib/hooks";
import {
  LEDGER_DEFAULT_SORT,
  defaultLedgerSortDirection,
  sortLedgerRows,
  type LedgerSort,
  type LedgerSortKey,
} from "@/lib/ledger-view";
import { isMockData } from "@/lib/api";
import type { AgingReport, ExpenseBreakdownReport, LedgerRow, MonthPL, ReconciliationView, TaxReport, TrialBalance } from "@/lib/api";

type Tab = "pl" | "tb" | "ledger" | "tax" | "aging" | "recon";

export default function LedgerPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[520px] rounded-2xl" />}>
      <LedgerPageInner />
    </Suspense>
  );
}

function LedgerPageInner() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const [manualOpen, setManualOpen] = useState(false);
  const plApi = useApi<{ months: MonthPL[] }>("/api/reports/income-statement");
  const tbApi = useApi<TrialBalance>("/api/reports/trial-balance");
  const ledgerApi = useApi<{ lines: LedgerRow[] }>("/api/ledger?limit=600");
  const taxApi = useApi<TaxReport>("/api/reports/tax");
  const reconApi = useApi<ReconciliationView>("/api/reconciliation");
  const agingApi = useApi<AgingReport>("/api/reports/aging");
  const expenseApi = useApi<ExpenseBreakdownReport>("/api/reports/expense-breakdown");
  const monthFromClock = useJakartaMonth();

  const [tab, setTab] = useState<Tab>("pl");
  const [reconFilter, setReconFilter] = useState<ReconFilter>("all");
  const [q, setQ] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState<LedgerSort>(LEDGER_DEFAULT_SORT);
  const [visible, setVisible] = useState(60);
  const [detailId, setDetailId] = useState<string | null>(null);

  usePageAskContext(useMemo(() => ({ tab }), [tab]));

  // Deep links: /ledger?tab=pl|tb|ledger|tax|recon&q=... — stays synced on intra-page navigation.
  const urlTab = searchParams.get("tab");
  const urlQ = searchParams.get("q");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (urlTab && ["pl", "tb", "ledger", "tax", "aging", "recon"].includes(urlTab)) {
        setTab(urlTab as Tab);
      }
      if (urlQ !== null) {
        setQ(urlQ);
        setVisible(60);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [urlTab, urlQ]);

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
  const recon = reconApi.data ?? null;
  const reconItems = useMemo(() => {
    const all = recon?.items ?? [];
    const isMatched = (it: (typeof all)[number]) =>
      it.match_status !== "unmatched" && it.journal_status !== "rejected" && Boolean(it.journal_id);
    if (reconFilter === "all") return all;
    if (reconFilter === "matched") return all.filter(isMatched);
    return all.filter((it) => !isMatched(it));
  }, [recon, reconFilter]);

  const currentMonth = monthFromClock ?? "9999-12";
  const closedMonths = months.filter((m) => m.month < currentMonth);
  const basis = closedMonths.length > 0 ? closedMonths : months;
  const latest = basis[basis.length - 1];
  const latestMonth = latest?.month ?? "";
  const latestShort = latest?.label.split(" ")[0] ?? "—";
  const filteredLines = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return lines.filter((l) => {
      if (dateFrom && l.date < dateFrom) return false;
      if (dateTo && l.date > dateTo) return false;
      if (!needle) return true;
      return `${l.description} ${l.account_name} ${l.account_code} ${l.journal_id}`.toLowerCase().includes(needle);
    });
  }, [lines, q, dateFrom, dateTo]);

  const sortedLines = useMemo(() => sortLedgerRows(filteredLines, sort), [filteredLines, sort]);

  const toggleSort = (key: LedgerSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: defaultLedgerSortDirection(key) },
    );
    setVisible(60);
  };

  const exportCsv = async (kind: "ledger" | "trial-balance" | "income-statement" = "ledger") => {
    if (!isMockData()) {
      try {
        const res = await fetch(`/api/reports/export.csv?kind=${kind}`);
        if (!res.ok) {
          throw new Error((await res.text()) || `HTTP ${res.status}`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `kenshi-${kind}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast.push({
          tone: "success",
          title: "CSV diunduh",
          description: `kenshi-${kind}.csv`,
        });
        return;
      } catch (e) {
        toast.push({
          tone: "error",
          title: "Gagal mengekspor CSV",
          description: e instanceof Error ? e.message : "Terjadi kesalahan.",
        });
        return;
      }
    }
    const esc = (v: string | number): string => {
      let s = String(v);
      if (/^[\t\r\n]|^\s*[=+\-@]/.test(s)) s = `'${s}`;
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
            { value: "aging", label: "Piutang / Utang", count: (agingApi.data?.ar_items.length ?? 0) + (agingApi.data?.ap_items.length ?? 0) || undefined },
            { value: "tax", label: "PPN" },
            { value: "recon", label: "Rekonsiliasi", count: recon?.unmatched_count || undefined },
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
                : tab === "recon"
                  ? "Baris mutasi bank yang belum memiliki pasangan jurnal di buku besar"
                  : "Hanya PPN yang tertulis di dokumen — bukan tarif otomatis"}
        </p>
      </div>
      <div className="mt-4">
        {tab === "pl" ? (
          <ProfitLossTab
            plApi={plApi}
            expenseApi={expenseApi}
            months={months}
            lines={lines}
            latestMonth={latestMonth}
            latestShort={latestShort}
            currentMonth={currentMonth}
            onExportCsv={() => exportCsv("income-statement")}
          />
        ) : null}
        {tab === "tb" ? (
          <TrialBalanceTab
            tbApi={tbApi}
            tb={tb}
            onExportCsv={() => exportCsv("trial-balance")}
          />
        ) : null}
        {tab === "ledger" ? (
          <GeneralLedgerTab
            ledgerApi={ledgerApi}
            lines={lines}
            filteredLines={filteredLines}
            sortedLines={sortedLines}
            q={q}
            setQ={setQ}
            dateFrom={dateFrom}
            setDateFrom={setDateFrom}
            dateTo={dateTo}
            setDateTo={setDateTo}
            sort={sort}
            toggleSort={toggleSort}
            visible={visible}
            setVisible={setVisible}
            onOpenJournal={setDetailId}
            onExportCsv={() => exportCsv("ledger")}
          />
        ) : null}
        {tab === "tax" ? (
          <TaxTab taxApi={taxApi} tax={tax} onOpenJournal={setDetailId} />
        ) : null}
        {tab === "recon" ? (
          <ReconciliationTab
            reconApi={reconApi}
            recon={recon}
            reconItems={reconItems}
            reconFilter={reconFilter}
            setReconFilter={setReconFilter}
            onOpenJournal={setDetailId}
          />
        ) : null}
        {tab === "aging" ? (
          <AgingTab agingApi={agingApi} onOpenJournal={setDetailId} />
        ) : null}
      </div>

      <JournalDrawer journalId={detailId} onClose={() => setDetailId(null)} />
      <ManualJournalModal open={manualOpen} onClose={() => setManualOpen(false)} />
    </div>
  );
}
