"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { ActorAvatar } from "@/components/ActorAvatar";
import {
  Card,
  ConfidenceTag,
  ErrorBox,
  PageHeader,
  SectionTitle,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import CountMoney from "@/components/reactbits/CountMoney";
import GuideSummaryCard from "@/components/GuideSummaryCard";
import { CashAmount } from "@/components/CashAmount";
import { DailyBarsChart, MonthlyBarsChart, Sparkline } from "@/components/charts";
import { useApi, useJakartaMonth, useTodayLabel } from "@/lib/hooks";
import { formatDate, formatIDR, formatPct, formatSigned, formatTime } from "@/lib/format";
import { actionMeta, actorLabel } from "@/lib/labels";
import { TIMEZONE_OPTIONS, timezoneShortLabel, useTimezone, type TimezoneOption } from "@/lib/timezone";
import { setPendingDroppedFile } from "@/lib/pending-drop";
import { isSupportedDocumentFilename } from "@/lib/document-intake";
import { useToast } from "@/components/toast";
import type { ComplianceOverview, Overview } from "@/lib/api";

const CARD_LINK_CLS =
  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-card px-2.5 text-[11.5px] font-medium text-ink-soft shadow-[0_1px_1px_rgba(13,33,55,0.03)] transition-colors hover:border-line-strong hover:bg-paper hover:text-ink active:translate-y-px";

const CHART_VIEW_STORAGE_KEY = "kenshi.dashboard.chartView";

export default function DashboardPage() {
  const router = useRouter();
  const { data, error, loading, reload } = useApi<Overview>("/api/overview");
  const complianceApi = useApi<ComplianceOverview>("/api/compliance/overview");
  const today = useTodayLabel();
  const monthFromClock = useJakartaMonth();
  const [timeZone, setTimeZone] = useTimezone();
  const toast = useToast();
  const [chartView, setChartViewState] = useState<"all" | "month">("all");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(CHART_VIEW_STORAGE_KEY);
        if (saved === "month" || saved === "all") setChartViewState(saved);
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const setChartView = (next: "all" | "month") => {
    setChartViewState(next);
    try {
      window.localStorage.setItem(CHART_VIEW_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };
  const [dropActive, setDropActive] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setDropActive(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDropActive(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setDropActive(false);
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      if (!isSupportedDocumentFilename(file.name)) {
        toast.push({
          tone: "error",
          title: "Format belum didukung",
          description: "Gunakan PDF, gambar JPG/PNG/WebP, Word DOC/DOCX, atau Excel XLS/XLSX.",
        });
        return;
      }
      setPendingDroppedFile(file);
      router.push("/box");
    };
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [router, toast]);

  useEffect(() => {
    if (!data?.needs_onboarding) return;
    try {
      if (window.sessionStorage.getItem("kenshi.onboarding.skipped") === "1") return;
    } catch {
      // ignore storage errors
    }
    router.replace("/onboarding");
  }, [data?.needs_onboarding, router]);

  const skippedOnboarding = (() => {
    if (typeof window === "undefined") return false;
    try {
      return window.sessionStorage.getItem("kenshi.onboarding.skipped") === "1";
    } catch {
      return false;
    }
  })();

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;
  if (data.needs_onboarding && !skippedOnboarding) return <DashboardSkeleton />;

  const { metrics, months, pending, recent_audit } = data;
  const dailyMonthObj = data.daily_month
    ? months.find((m) => m.month === data.daily_month)
    : months[months.length - 1];
  const dailyRows = data.daily_pl ?? [];
  const todayISO = (() => {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    } catch {
      return undefined;
    }
  })();
  // Comparisons use the last closed month; a running month (e.g. December
  // docs being processed now) still shows up in the chart.
  const currentMonth = monthFromClock ?? "9999-12";
  const closedMonths = months.filter((m) => m.month < currentMonth);
  const basis = closedMonths.length > 0 ? closedMonths : months;
  const hasOpenMonth = months.some((m) => m.month >= currentMonth);
  const latest = basis[basis.length - 1];
  const prev = basis[basis.length - 2];
  const latestShort = latest?.label.split(" ")[0] ?? "";

  const netDelta = latest && prev ? latest.net_profit - prev.net_profit : 0;
  const netPct = latest && prev && prev.net_profit !== 0 ? (netDelta / prev.net_profit) * 100 : 0;
  const cogsDelta = latest && prev ? latest.cogs - prev.cogs : 0;
  const cogsPct = latest && prev && prev.cogs !== 0 ? (cogsDelta / prev.cogs) * 100 : 0;
  const revPositive = metrics.revenue_change_pct >= 0;
  const marginPositive = metrics.margin_delta_pts >= 0;

  const isDemoCompany = data.company.name === "CV Kopi Lereng Merbabu";
  const cashAccounts = data.company.cash_accounts ?? [];
  const primaryBank = cashAccounts.find((a) => a.kind === "bank" && a.active !== false) ?? cashAccounts[0];
  const accountLabel = primaryBank
    ? primaryBank.name
    : isDemoCompany
      ? "Bank BCA"
      : "Belum terdaftar";
  const accountLast4 = primaryBank
    ? primaryBank.last4
      ? `•••• ${primaryBank.last4}`
      : cashAccounts.length > 1
        ? `${cashAccounts.length} akun`
        : ""
    : isDemoCompany
      ? "•••• 4821"
      : "";
  const openingBaseline =
    cashAccounts.length > 0
      ? cashAccounts.reduce((sum, a) => sum + a.opening_balance, 0)
      : isDemoCompany
        ? 45_000_000
        : 0;

  // Running bank balance, month by month.
  const cumulativeProfit = (upto: number) => months.slice(0, upto + 1).reduce((sum, m) => sum + m.net_profit, 0);
  const bankSeries =
    months.length > 0
      ? [openingBaseline, ...months.map((_, i) => openingBaseline + cumulativeProfit(i))]
      : [openingBaseline, metrics.bank_balance + metrics.cash_balance];

  const pendingTotal = pending.reduce((sum, j) => sum + j.amount, 0);
  const latestProfit = latest?.net_profit ?? 0;

  return (
    <div>
      {dropActive ? (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-paper p-6"
        >
          <div className="flex w-full max-w-md flex-col items-center rounded-xl border-2 border-dashed border-forest bg-card px-8 py-12 text-center shadow-lg">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-mint text-mint-ink">
              <Icon name="upload" className="h-6 w-6" />
            </span>
            <p className="mt-4 text-[16px] font-semibold text-ink">
              Lepas dokumen untuk diproses di AI Box
            </p>
            <p className="mt-1.5 text-[12.5px] text-muted">
              PDF, JPG, PNG, WebP, DOCX, atau XLSX — otomatis diarahkan ke AI Box.
            </p>
          </div>
        </div>
      ) : null}

      <PageHeader
        title="Ringkasan"
        meta={
          <span className="inline-flex items-center gap-1.5">
            <span>{today}</span>
            {today ? <span aria-hidden="true">·</span> : null}
            <Select value={timeZone} onValueChange={(v) => setTimeZone(v as TimezoneOption["id"])}>
              <SelectTrigger
                aria-label="Zona waktu"
                className="h-6 w-auto gap-1 border-transparent bg-transparent px-1.5 py-0 font-mono text-[11px] font-medium text-muted shadow-none hover:bg-paper hover:text-ink"
              >
                <SelectValue>{timezoneShortLabel(timeZone)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TIMEZONE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.id} value={opt.id}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </span>
        }
        actions={
          <>
            <Link href="/box?mode=manual" className={buttonStyles("secondary", "md")}>
              Catat manual
            </Link>
            <Link href="/box" className={buttonStyles("primary", "md")}>
              <Icon name="plus" className="h-4 w-4" />
              Masukkan dokumen
            </Link>
          </>
        }
      />

      {/* Pending queue alert */}
      {data.pending_count > 0 ? (
        <div className="mb-4 flex flex-col gap-2.5 rounded-lg border border-amber-line bg-amber-soft px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 sm:items-center">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-line bg-card/70 text-amber-ink sm:mt-0">
              <Icon name="clock" className="h-3.5 w-3.5" />
            </span>
            <p className="text-[13px] leading-snug text-amber-ink">
              <span className="font-semibold">{data.pending_count} draf menunggu persetujuan</span>{" "}
              <span className="tnum">· {formatIDR(pendingTotal)}</span>{" "}
              <span className="text-amber-ink/80">— belum masuk buku besar sampai Anda setujui.</span>
            </p>
          </div>
          <Link
            href="/review"
            className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-amber-line bg-card px-3 text-[12.5px] font-medium text-amber-ink shadow-[0_1px_2px_rgba(116,73,13,0.08)] transition-colors hover:bg-amber-soft active:translate-y-px sm:self-auto"
          >
            Tinjau draf
            <Icon name="arrow-right" className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      {/* Skipped onboarding escape hatch */}
      {data.needs_onboarding ? (
        <div className="mb-4 flex flex-col gap-2.5 rounded-lg border border-amber-line bg-amber-soft px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 sm:items-center">
            <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-amber-ink sm:mt-0" />
            <p className="text-[13px] leading-snug text-amber-ink">
              <span className="font-semibold">Setup awal belum selesai.</span> Lengkapi nama usaha, tahun buku, dan rekening kas/bank sebelum mengunggah dokumen pertama.
            </p>
          </div>
          <Link href="/onboarding" className={buttonStyles("primary", "sm")}>
            Selesaikan setup
            <Icon name="arrow-right" className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      <GuideSummaryCard />

      <div className="@container grid grid-cols-12 gap-4">
        {/* Account card */}
        <section className="relative col-span-12 overflow-hidden rounded-lg border border-white/10 bg-forest-deep p-5 text-paper shadow-[0_1px_2px_rgba(8,28,47,0.25)] sm:p-6 @[960px]:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-white/55">Rekening operasional</p>
              <p className="mt-1 flex items-center gap-1.5 text-[13px] text-white/90">
                <Icon name="bank" className="h-4 w-4 text-lime" />
                {accountLabel}
                {accountLast4 ? <span className="font-mono text-[11px] text-white/40">{accountLast4}</span> : null}
              </p>
            </div>
            <span className="rounded-[4px] border border-white/15 px-1.5 py-0.5 font-mono text-[10px] text-white/60">
              IDR
            </span>
          </div>

          <div className="mt-5">
            <p className="text-[11px] text-white/55">Saldo kas &amp; bank</p>
            <p className="tnum mt-1.5 text-[clamp(26px,3.2vw,38px)] font-semibold leading-none tracking-[-0.02em]">
              <CountMoney key={metrics.bank_balance + metrics.cash_balance} value={metrics.bank_balance + metrics.cash_balance} />
            </p>
            {data.cash_balances && data.cash_balances.length > 0 ? (
              <div className="mt-3 space-y-1">
                {data.cash_balances.map((acc) => (
                  <Link
                    key={acc.account_code}
                    href={`/ledger?tab=ledger&q=${encodeURIComponent(acc.account_code)}`}
                    className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] transition-colors hover:bg-white/[0.09]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-white/80">
                      <span className="truncate">{acc.name}</span>
                      {acc.last4 ? <span className="font-mono text-[10px] text-white/40">••{acc.last4}</span> : null}
                    </span>
                    <span className="tnum shrink-0 font-mono font-medium text-white">
                      {formatIDR(acc.balance)}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="tnum mt-2 font-mono text-[11px] text-white/55">
                Kas {formatIDR(metrics.cash_balance)} · Bank {formatIDR(metrics.bank_balance)}
              </p>
            )}
          </div>

          <div className="-mx-1.5 mt-3">
            <Sparkline values={bankSeries} stroke="#c9a44c" fill="#c9a44c" height={54} />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11.5px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-white/80">
              <span className="flex items-center gap-1.5">
                <Icon name="trending-up" className="h-3.5 w-3.5 text-[#6fd0a8]" />
                Laba {latestShort || "periode ini"}{" "}
                <span className="tnum font-medium text-white">
                  {latestProfit > 0 ? `+${formatIDR(latestProfit)}` : formatIDR(latestProfit)}
                </span>
              </span>
              {months.length > 0 ? (() => {
                const avgNet = Math.round(months.reduce((s, m) => s + m.net_profit, 0) / months.length);
                const totalCash = metrics.bank_balance + metrics.cash_balance;
                const runwayText =
                  avgNet < 0 && totalCash > 0
                    ? `Runway ~${Math.max(1, Math.floor(totalCash / Math.abs(avgNet)))} bln`
                    : `Surplus rata-rata ${formatIDR(avgNet)}/bln`;
                return (
                  <span className="tnum font-mono text-[10.5px] text-white/55">
                    {runwayText}
                  </span>
                );
              })() : null}
            </div>
            <Link
              href="/ledger"
              className="inline-flex items-center gap-1 text-white/60 transition-colors hover:text-white"
            >
              Buku besar
              <Icon name="arrow-right" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* Period summary */}
        <Card className="@container col-span-12 overflow-hidden p-0 @[960px]:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-4 pt-5">
            <div>
              <SectionTitle>Ringkasan {latest?.label ?? "periode"}</SectionTitle>
              <p className="mt-1 text-[12px] text-muted">
                {latest
                  ? `Periode tertutup terakhir${prev ? ` · dibanding ${prev.label}` : ""}`
                  : "Belum ada transaksi diposting. Unggah dokumen untuk mulai."}
              </p>
            </div>
            <Link href="/ledger" className={CARD_LINK_CLS}>
              Laba rugi lengkap
              <Icon name="arrow-right" className="h-3 w-3" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-px border-y border-line bg-line @[620px]:grid-cols-4">
            <div className="min-w-0 bg-card px-4 py-4">
              <p className="text-[11px] font-medium text-muted">Pendapatan</p>
              <p className="tnum mt-2 text-[clamp(15px,1.7vw,20px)] font-semibold leading-none tracking-[-0.01em] text-ink">
                <CountMoney key={metrics.revenue_latest} value={metrics.revenue_latest} />
              </p>
              <p className="mt-2 flex items-center gap-1 text-[11.5px] text-muted">
                <Icon
                  name={revPositive ? "trending-up" : "trending-down"}
                  className={`h-3.5 w-3.5 ${revPositive ? "text-mint-ink" : "text-rust-ink"}`}
                />
                <span className="tnum font-medium text-ink-soft">
                  {formatSigned(metrics.revenue_change_pct * 100, 1)}%
                </span>
              </p>
            </div>

            <div className="min-w-0 bg-card px-4 py-4">
              <p className="text-[11px] font-medium text-muted">HPP</p>
              <p className="tnum mt-2 text-[clamp(15px,1.7vw,20px)] font-semibold leading-none tracking-[-0.01em] text-ink">
                <CountMoney key={latest?.cogs ?? 0} value={latest?.cogs ?? 0} />
              </p>
              <p className="mt-2 flex items-center gap-1 text-[11.5px] text-muted">
                <Icon
                  name={cogsDelta <= 0 ? "trending-down" : "trending-up"}
                  className={`h-3.5 w-3.5 ${cogsDelta <= 0 ? "text-mint-ink" : "text-rust-ink"}`}
                />
                <span className="tnum font-medium text-ink-soft">
                  {formatSigned(cogsPct, 1)}%
                </span>
              </p>
            </div>

            <div className="min-w-0 bg-card px-4 py-4">
              <p className="text-[11px] font-medium text-muted">Laba bersih</p>
              <p className="tnum mt-2 text-[clamp(15px,1.7vw,20px)] font-semibold leading-none tracking-[-0.01em] text-forest">
                <CountMoney key={latest?.net_profit ?? 0} value={latest?.net_profit ?? 0} />
              </p>
              <p className="mt-2 flex items-center gap-1 text-[11.5px] text-muted">
                <Icon
                  name={netDelta >= 0 ? "trending-up" : "trending-down"}
                  className={`h-3.5 w-3.5 ${netDelta >= 0 ? "text-mint-ink" : "text-rust-ink"}`}
                />
                <span className="tnum font-medium text-ink-soft">
                  {formatSigned(netPct, 1)}%
                </span>
              </p>
            </div>

            <div className="min-w-0 bg-card px-4 py-4">
              <p className="text-[11px] font-medium text-muted">Margin kotor</p>
              <p className="tnum mt-2 text-[clamp(15px,1.7vw,20px)] font-semibold leading-none tracking-[-0.01em] text-ink">
                {formatPct(metrics.gross_margin_latest)}
              </p>
              <p className="mt-2 flex items-center gap-1 text-[11.5px] text-muted">
                <Icon
                  name={marginPositive ? "trending-up" : "trending-down"}
                  className={`h-3.5 w-3.5 ${marginPositive ? "text-mint-ink" : "text-amber-ink"}`}
                />
                <span className="tnum font-medium text-ink-soft">
                  {formatSigned(metrics.margin_delta_pts, 1)} poin
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-[11.5px] text-muted">
            <span>
              <span className="tnum font-medium text-ink-soft">{data.posted}</span> jurnal diposting
            </span>
            {data.pending_count > 0 ? (
              <span>
                <span className="tnum font-medium text-ink-soft">{data.pending_count}</span> menunggu persetujuan
              </span>
            ) : null}
            <span className="ml-auto">
              <span className="tnum font-medium text-ink-soft">{data.documents}</span> dokumen
            </span>
          </div>
        </Card>

        {/* Quiet period/compliance strip — below hero KPIs, hidden on opening-balance-only or closed periods */}
        {complianceApi.data &&
        !data.needs_onboarding &&
        complianceApi.data.period.status !== "closed" &&
        (data.documents > 0 || data.journals > 1 || complianceApi.data.status.checks_fail > 0) ? (
          <ComplianceStrip data={complianceApi.data} className="col-span-12" />
        ) : null}

        {/* Chart */}
        <Card className="col-span-12 p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
            <div className="min-w-0 flex-1">
              <SectionTitle>Pendapatan vs beban</SectionTitle>
              <p className="mt-1 text-[12px] text-muted">
                {chartView === "month"
                  ? dailyMonthObj
                    ? `Harian ${dailyMonthObj.label} · ${dailyRows.length} hari · arahkan kursor atau ketuk hari untuk rincian`
                    : "Belum ada transaksi diposting bulan ini"
                  : `${months.length} bulan terakhir${hasOpenMonth ? " (termasuk bulan berjalan)" : ""} · arahkan kursor atau ketuk batang untuk rincian`}
              </p>
            </div>
            <div className="shrink-0">
              <Segmented<"month" | "all">
                value={chartView}
                onChange={setChartView}
                options={[
                  { value: "month", label: "Bulan ini" },
                  { value: "all", label: "Semua bulan" },
                ]}
              />
            </div>
          </div>
          <div className="mt-3 flex items-center gap-4 text-[11.5px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px] bg-mint-ink" /> Pendapatan
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px] bg-clay" /> HPP + operasional
            </span>
          </div>
          <div className="mt-3">
            {chartView === "all" ? (
              <MonthlyBarsChart data={months} height={260} />
            ) : (
              <DailyBarsChart
                data={dailyRows}
                monthLabel={dailyMonthObj?.label}
                height={260}
                todayISO={todayISO}
              />
            )}
          </div>
          {(() => {
            const summaryMonth = chartView === "month" ? months[months.length - 1] : latest;
            if (!summaryMonth) return null;
            return (
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line pt-3 text-[12px] text-muted">
                <span>
                  Laba bersih {summaryMonth.label}:{" "}
                  <span
                    className={cx(
                      "tnum font-medium",
                      summaryMonth.net_profit >= 0 ? "text-ink" : "text-rust-ink",
                    )}
                  >
                    {formatIDR(summaryMonth.net_profit)}
                  </span>
                </span>
                <span>
                  Margin bersih <span className="tnum font-medium text-ink">{formatPct(summaryMonth.net_margin)}</span>
                </span>
                {chartView === "all" ? (
                  <span className="ml-auto inline-flex items-center gap-1 font-medium text-forest">
                    {months.length} bulan terposting
                    <Icon name="check" className="h-3.5 w-3.5" />
                  </span>
                ) : (
                  <span className="ml-auto text-[11.5px] text-muted">
                    {hasOpenMonth ? "Termasuk bulan berjalan" : "Periode tertutup"}
                  </span>
                )}
              </div>
            );
          })()}
        </Card>

        {/* Compact P&L */}
        <Card className="col-span-12 flex flex-col p-5 sm:p-6 xl:col-span-5">
          <SectionTitle
            aside={
              <Link href="/ledger" className={CARD_LINK_CLS}>
                Semua laporan
                <Icon name="arrow-right" className="h-3 w-3" />
              </Link>
            }
          >
            Laba rugi ringkas
          </SectionTitle>

          {latest ? (
            <>
              <div className="mt-4 overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[260px] text-[12px]">
                  <thead>
                    <tr className="border-b border-line bg-paper/60">
                      <th className="px-3 py-2 text-left font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                        Pos
                      </th>
                      <th className="px-2.5 py-2 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                        {prev ? prev.label.split(" ")[0] : "—"}
                      </th>
                      <th className="px-3 py-2 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-forest">
                        {latest.label.split(" ")[0]}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="tnum divide-y divide-line/70">
                    <tr>
                      <td className="px-3 py-2 text-ink-soft">Pendapatan</td>
                      <td className="px-2.5 py-2 text-right text-muted">{prev ? formatIDR(prev.revenue) : "—"}</td>
                      <td className="px-3 py-2 text-right font-medium text-ink">{formatIDR(latest.revenue)}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 text-ink-soft">HPP</td>
                      <td className="px-2.5 py-2 text-right text-muted">{prev ? formatIDR(prev.cogs) : "—"}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatIDR(latest.cogs)}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-ink">Laba kotor</td>
                      <td className="px-2.5 py-2 text-right text-muted">{prev ? formatIDR(prev.gross_profit) : "—"}</td>
                      <td className="px-3 py-2 text-right font-medium text-ink">{formatIDR(latest.gross_profit)}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 text-ink-soft">Beban operasional</td>
                      <td className="px-2.5 py-2 text-right text-muted">{prev ? formatIDR(prev.opex) : "—"}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatIDR(latest.opex)}</td>
                    </tr>
                    <tr className="border-t border-forest/30">
                      <td className="px-3 py-2.5 font-semibold text-forest">Laba bersih</td>
                      <td className="px-2.5 py-2.5 text-right font-medium text-forest/75">
                        {prev ? formatIDR(prev.net_profit) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-forest">{formatIDR(latest.net_profit)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 text-[11.5px] text-muted">
                <span>
                  Margin kotor <span className="font-medium text-ink">{formatPct(latest.gross_margin)}</span>
                </span>
                <span>
                  Margin bersih <span className="font-medium text-ink">{formatPct(latest.net_margin)}</span>
                </span>
                <Link href="/ledger" className="ml-auto inline-flex items-center gap-1 font-medium text-forest hover:underline">
                  Rincian
                  <Icon name="arrow-right" className="h-3.5 w-3.5" />
                </Link>
              </div>
            </>
          ) : (
            <p className="mt-4 text-[13px] text-muted">Belum ada laporan yang diposting.</p>
          )}
        </Card>

        {/* Pending preview */}
        <Card className="col-span-12 flex flex-col p-5 sm:p-6 xl:col-span-7">
          <SectionTitle
            aside={
              <Link href="/review" className={CARD_LINK_CLS}>
                Tinjau semua
                <Icon name="arrow-right" className="h-3 w-3" />
              </Link>
            }
          >
            Menanti keputusan Anda
          </SectionTitle>

          {pending.length === 0 ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-line bg-paper/50 px-3.5 py-4 text-[13px] text-muted">
              <Icon name="check-circle" className="h-4 w-4 text-mint-ink" />
              Tidak ada draf menunggu. Semua sudah diposting.
            </div>
          ) : (
            <ul className="mt-1.5 flex-1 divide-y divide-line">
              {pending.slice(0, 4).map((j) => (
                <li key={j.id}>
                  <Link
                    href="/review"
                    className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-3 transition-colors hover:bg-paper/70 active:translate-y-px sm:flex-nowrap"
                  >
                    <ConfidenceTag value={j.confidence} className="hidden sm:inline-flex" />
                    <div className="min-w-0 basis-full sm:flex-1">
                      <p className="truncate text-[13px] font-medium text-ink">{j.description}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {j.id} · {formatDate(j.date)}
                        <span className="sm:hidden"> · keyakinan {Math.round(j.confidence * 100)}%</span>
                      </p>
                    </div>
                    <span className="sm:ml-auto">
                      <CashAmount journal={j} className="text-[13px] font-semibold" />
                    </span>
                    <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-muted/60" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {pending.length > 0 ? (
            <div className="mt-auto pt-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-line bg-paper/50 px-3.5 py-2.5 text-[11.5px] text-muted">
                <span>
                  Total menunggu <span className="tnum font-semibold text-ink">{formatIDR(pendingTotal)}</span>
                </span>
                <span>{data.pending_count} draf · belum menyentuh buku besar</span>
              </div>
            </div>
          ) : null}
        </Card>

        {/* Recent activity */}
        <Card className="col-span-12 p-5 sm:p-6 xl:col-span-5">
          <SectionTitle
            aside={
              <Link href="/audit" className={CARD_LINK_CLS}>
                Jejak audit
                <Icon name="arrow-right" className="h-3 w-3" />
              </Link>
            }
          >
            Aktivitas terbaru
          </SectionTitle>
          {recent_audit.length === 0 ? (
            <p className="mt-3 rounded-lg border border-line bg-paper/50 px-3.5 py-3 text-[12.5px] text-muted">
              Belum ada aktivitas tercatat.
            </p>
          ) : (
            <div className="mt-2 space-y-3">
              {groupAuditByDay(recent_audit.slice(0, 5), timeZone, todayISO).map((group) => (
                <div key={group.key}>
                  <div className="flex items-center gap-2.5 pt-1">
                    <span className="text-[11.5px] font-semibold text-ink-soft">{group.label}</span>
                    <span className="h-px flex-1 bg-line" aria-hidden="true" />
                  </div>
                  <ul className="mt-1 divide-y divide-line/80">
                    {group.items.map((e) => {
                      const meta = actionMeta(e.action);
                      return (
                        <li key={e.id} className="flex items-start gap-2.5 py-2.5">
                          <ActorAvatar actor={e.actor} size="xs" className="mt-0.5" />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-[12.5px] leading-snug text-ink-soft">{e.summary}</p>
                            <p className="mt-0.5 text-[11px] text-muted">
                              <span className="tnum font-mono text-[10.5px]">{formatTime(e.at, { timeZone })}</span>
                              {" · "}
                              {actorLabel(e.actor)}
                              {" · "}
                              <span className="font-mono">{meta.label}</span>
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function ComplianceStrip({ data, className }: { data: ComplianceOverview; className?: string }) {
  const { checks_fail: checksFail, blockers, disclosures_pending: pendingNotes } = data.status;
  const hasFailure = checksFail > 0;
  const frameworkShort = data.framework === "SAK_EP" ? "SAK EP" : "SAK EMKM";

  const summaryParts = hasFailure
    ? [`Pembukuan ${data.period.label}`, `${checksFail} pemeriksaan gagal`]
    : pendingNotes > 0
      ? [
          `Pembukuan ${data.period.label} seimbang`,
          `${pendingNotes} catatan laporan belum dikonfirmasi`,
        ]
      : blockers > 0
        ? [`Pembukuan ${data.period.label} seimbang`, `${blockers} langkah tutup buku tersisa`]
        : [`Pembukuan ${data.period.label} siap ditutup`];

  return (
    <section
      aria-label={`Status kepatuhan ${data.framework_label}`}
      className={cx(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border px-4 py-2.5 text-[12px]",
        hasFailure
          ? "border-rust-line bg-rust-soft text-rust-ink"
          : "border-line bg-card text-ink-soft",
        className,
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <span
          className={cx(
            "shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none",
            hasFailure
              ? "border-rust-line bg-card text-rust-ink"
              : "border-line bg-paper text-ink-soft",
          )}
        >
          {frameworkShort}
        </span>
        <span
          className={cx(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            hasFailure ? "bg-rust" : pendingNotes > 0 || blockers > 0 ? "bg-amber" : "bg-mint-ink",
          )}
          aria-hidden="true"
        />
        <p className="min-w-0 leading-snug">
          <span className={cx("font-medium", hasFailure ? "text-rust-ink" : "text-ink")}>{summaryParts[0]}</span>
          {summaryParts.length > 1 ? (
            <span className={hasFailure ? "text-rust-ink/85" : "text-muted"}>
              {" · "}
              {summaryParts.slice(1).join(" · ")}
            </span>
          ) : null}
        </p>
      </div>
      <Link
        href="/kepatuhan"
        className={
          hasFailure
            ? "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-rust-line bg-card px-2.5 text-[11.5px] font-medium text-rust-ink transition-colors hover:bg-rust-soft active:translate-y-px"
            : CARD_LINK_CLS
        }
      >
        Tinjau
        <Icon name="arrow-right" className="h-3 w-3" />
      </Link>
    </section>
  );
}

function groupAuditByDay(
  items: Overview["recent_audit"],
  timeZone: string,
  todayKey?: string,
): Array<{ key: string; label: string; items: Overview["recent_audit"] }> {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  let yesterdayKey = "";
  if (todayKey && /^\d{4}-\d{2}-\d{2}$/.test(todayKey)) {
    const [y, m, d] = todayKey.split("-").map(Number);
    yesterdayKey = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  }
  const groups: Array<{ key: string; label: string; items: Overview["recent_audit"] }> = [];
  for (const item of items) {
    const dt = new Date(item.at);
    const key = Number.isNaN(dt.getTime()) ? "unknown" : fmt.format(dt);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      const label =
        key === "unknown"
          ? "Lainnya"
          : todayKey && key === todayKey
            ? "Hari ini"
            : yesterdayKey && key === yesterdayKey
              ? "Kemarin"
              : formatDate(key);
      group = { key, label, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

function DashboardSkeleton() {
  return (
    <div>
      <Skeleton className="h-7 w-40" />
      <Skeleton className="mt-2 h-4 w-[360px] max-w-full" />
      <Skeleton className="mt-6 h-[54px] rounded-lg" />
      <div className="mt-4 grid grid-cols-12 gap-4">
        <Skeleton className="col-span-12 h-[286px] rounded-2xl xl:col-span-5" />
        <Skeleton className="col-span-12 h-[286px] rounded-2xl xl:col-span-7" />
        <Skeleton className="col-span-12 h-[390px] rounded-2xl xl:col-span-7" />
        <Skeleton className="col-span-12 h-[390px] rounded-2xl xl:col-span-5" />
        <Skeleton className="col-span-12 h-[250px] rounded-2xl xl:col-span-7" />
        <Skeleton className="col-span-12 h-[250px] rounded-2xl xl:col-span-5" />
        <Skeleton className="col-span-12 h-[150px] rounded-2xl" />
      </div>
    </div>
  );
}
