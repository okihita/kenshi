"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { JournalDrawer } from "@/components/JournalDetail";
import ReportAssistantDrawer from "@/components/ReportAssistantDrawer";
import { usePageAskContext } from "@/components/AssistantProvider";
import {
  Badge,
  Button,
  Card,
  Drawer,
  ErrorBox,
  PageHeader,
  SectionTitle,
  Segmented,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { useApi } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { isMockData } from "@/lib/api";
import { formatIDR, formatPct } from "@/lib/format";
import type {
  ComplianceOverview,
  FinancialStatements,
  Statement,
  StatementId,
  StatementLine,
  TaxReconciliation,
} from "@/lib/api";

type TabId = StatementId | "tax";

const TAB_LABELS: Record<TabId, string> = {
  profit_loss: "Laba rugi",
  financial_position: "Posisi keuangan",
  equity: "Perubahan ekuitas",
  cash_flow: "Arus kas",
  tax: "Rekonsiliasi fiskal",
};

function sourceCountLabel(n: number): string {
  return `${n} jurnal`;
}

export default function LaporanPage() {
  const router = useRouter();
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const statementsApi = useApi<FinancialStatements>("/api/compliance/statements");
  const overviewApi = useApi<ComplianceOverview>("/api/compliance/overview");
  const taxApi = useApi<TaxReconciliation>("/api/compliance/tax");

  const data = statementsApi.data;
  const overview = overviewApi.data;
  const tax = taxApi.data;

  const availableTabs: TabId[] = (() => {
    if (!data) return ["profit_loss", "financial_position"];
    const ids = data.statements.map((s) => s.id) as TabId[];
    return [...ids, "tax"];
  })();

  const [requestedTab, setRequestedTab] = useState<TabId>("profit_loss");
  const tab: TabId = availableTabs.includes(requestedTab) ? requestedTab : "profit_loss";

  const [lineDetail, setLineDetail] = useState<{ statement: Statement; line: StatementLine } | null>(null);
  const [journalId, setJournalId] = useState<string | null>(null);
  const [askOpen, setAskOpen] = useState(false);

  usePageAskContext(useMemo(() => ({ tab }), [tab]));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const raw = new URLSearchParams(window.location.search).get("tab");
      if (raw && ["profit_loss", "financial_position", "equity", "cash_flow", "tax"].includes(raw)) {
        setRequestedTab(raw as TabId);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const changeTab = (next: TabId) => {
    setRequestedTab(next);
    if (typeof window !== "undefined") {
      const url = next === "profit_loss" ? "/laporan" : `/laporan?tab=${next}`;
      window.history.replaceState(null, "", url);
    }
  };

  const error = statementsApi.error;
  const loading = statementsApi.loading && !data;
  const statement = data?.statements.find((s) => s.id === tab) ?? null;

  const pendingNotes = overview?.status.disclosures_pending ?? 0;

  const exportReport = async (format: "pdf" | "typ" | "csv") => {
    if (exporting) return;
    if (isMockData()) {
      toast.push({
        tone: "info",
        title: `Ekspor ${format.toUpperCase()} butuh Go API`,
        description: "Jalankan mode API (make dev-blank / dev-demo) untuk ekspor laporan server.",
      });
      return;
    }
    setExporting(true);
    try {
      const url =
        format === "csv"
          ? "/api/reports/export.csv?kind=income-statement"
          : format === "typ"
            ? "/api/reports/export.pdf?format=typ"
            : "/api/reports/export.pdf";
      const res = await fetch(url);
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      const periodSlug = (data?.period.key ?? "terbaru").replace(/[^a-zA-Z0-9_-]+/g, "-");
      a.download = `laporan-keuangan-${periodSlug}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      toast.push({
        tone: "success",
        title:
          format === "csv"
            ? "CSV laba rugi diunduh"
            : format === "typ"
              ? "Sumber Typst diunduh"
              : "PDF laporan keuangan diunduh",
        description: `laporan-keuangan-${periodSlug}.${format}`,
      });
    } catch (e) {
      toast.push({
        tone: "error",
        title: "Gagal mengekspor laporan",
        description: e instanceof Error ? e.message : "Terjadi kesalahan.",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Laporan keuangan"
        description={
          data
            ? `Disusun berdasarkan ${data.framework_label} dari jurnal yang sudah diposting · ${data.period.label} · belum diaudit. Klik baris dengan sumber untuk melihat jurnal asalnya.`
            : "Disusun berdasarkan standar akuntansi dari jurnal yang sudah diposting. Belum diaudit."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/settings#kebijakan-akuntansi"
              className={buttonStyles("secondary", "md")}
            >
              Kebijakan aktif
            </Link>
            <Button variant="secondary" icon="chat" onClick={() => setAskOpen(true)}>
              Tanya laporan ini
            </Button>
            <Button
              variant="secondary"
              onClick={() => void exportReport("csv")}
              disabled={exporting}
            >
              CSV
            </Button>
            <Button
              variant="secondary"
              onClick={() => void exportReport("typ")}
              disabled={exporting}
            >
              .typ
            </Button>
            <Button
              variant="primary"
              icon="download"
              loading={exporting}
              onClick={() => void exportReport("pdf")}
            >
              Ekspor PDF
            </Button>
          </div>
        }
      />

      {error && !data ? (
        <ErrorBox message={error} onRetry={statementsApi.reload} />
      ) : loading ? (
        <div className="space-y-4">
          <Skeleton className="h-9 w-[420px] max-w-full rounded-lg" />
          <div className="grid grid-cols-12 gap-4">
            <Skeleton className="col-span-12 h-[520px] rounded-2xl xl:col-span-8" />
            <Skeleton className="col-span-12 h-[320px] rounded-2xl xl:col-span-4" />
          </div>
        </div>
      ) : data ? (
        <>
          {/* Context strip — level 2: framework, period, status */}
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-card px-4 py-3 shadow-[0_1px_2px_rgba(13,33,55,0.04)]">
            <div className="flex items-center gap-2">
              <Badge tone="neutral" icon="shield">
                {data.framework_label}
              </Badge>
              <Badge tone={data.status === "final" ? "mint" : "amber"} dot>
                {data.status === "final" ? "Final · periode ditutup" : "Draf · belum ditutup"}
              </Badge>
            </div>
            <span className="text-[12px] text-muted">{data.period.label}</span>
            <span className="hidden text-[12px] text-muted sm:inline">·</span>
            <span className="text-[12px] text-muted">Belum diaudit</span>
            {pendingNotes > 0 && data.status !== "final" ? (
              <Link
                href="/kepatuhan?tab=catatan"
                className="ml-auto inline-flex items-center gap-1.5 text-[12px] font-medium text-amber-ink underline decoration-amber-line underline-offset-2 hover:text-ink"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber" />
                {pendingNotes} catatan perlu dikonfirmasi
                <Icon name="arrow-right" className="h-3.5 w-3.5" />
              </Link>
            ) : null}
          </div>

          <Segmented<TabId>
            value={tab}
            onChange={changeTab}
            options={availableTabs.map((id) => ({ value: id, label: TAB_LABELS[id] }))}
          />

          {data.omitted_note ? (
            <p className="mt-3 rounded-lg border border-line bg-paper/50 px-3.5 py-2.5 text-[12px] leading-relaxed text-muted">
              {data.omitted_note}
            </p>
          ) : null}

          <div className="mt-4 grid grid-cols-12 gap-4">
            {tab === "tax" ? (
              <TaxPanel
                tax={tax}
                loading={taxApi.loading && !tax}
                error={taxApi.error}
                onRetry={taxApi.reload}
                onOpenSources={() =>
                  tax &&
                  setLineDetail({
                    statement: {
                      id: "profit_loss",
                      title: "Rekonsiliasi fiskal",
                      standard_ref: tax.regime_label,
                      basis: "",
                      blocks: [],
                      tie_out: { status: "pass", label: "", detail: "" },
                    },
                    line: {
                      key: "tax-sources",
                      label: "Sumber jurnal rekonsiliasi fiskal",
                      amount: tax.laba_komersial,
                      level: 0,
                      source_journal_ids: tax.journal_sources,
                    },
                  })
                }
              />
            ) : statement ? (
              <StatementCard statement={statement} framework={data.framework_label} onOpenLine={setLineDetail} />
            ) : (
              <Card className="col-span-12 p-6 xl:col-span-8">
                <p className="text-[13px] text-muted">Laporan ini tidak tersedia untuk kerangka yang dipilih.</p>
              </Card>
            )}

            <aside className="col-span-12 space-y-4 xl:col-span-4">
              <Card className="p-5">
                <SectionTitle aside={<span className="font-mono text-[10.5px] text-muted">otomatis</span>}>
                  Pemeriksaan laporan
                </SectionTitle>
                <p className="mt-1 text-[12px] text-muted">
                  Dihitung ulang dari jurnal posted dan dicocokkan ke laporan lain.
                </p>
                <ul className="mt-3.5 divide-y divide-line/80">
                  {data.validations.map((v) => (
                    <li key={v.id} className="flex items-start gap-2.5 py-2.5">
                      <span
                        className={cx(
                          "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
                          v.status === "pass"
                            ? "bg-mint text-mint-ink"
                            : v.status === "fail"
                              ? "bg-rust-soft text-rust-ink"
                              : "bg-amber-soft text-amber-ink",
                        )}
                        aria-hidden="true"
                      >
                        <Icon name={v.status === "pass" ? "check" : "alert"} className="h-2.5 w-2.5" strokeWidth={2.3} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-medium leading-snug text-ink">{v.label}</p>
                        <p className="tnum mt-0.5 text-[11.5px] leading-snug text-muted">{v.detail}</p>
                      </div>
                      <span className="sr-only">
                        {v.status === "pass" ? "lulus" : v.status === "fail" ? "gagal" : "peringatan"}
                      </span>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/kepatuhan"
                  className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-forest hover:underline"
                >
                  Lihat semua pemeriksaan
                  <Icon name="arrow-right" className="h-3.5 w-3.5" />
                </Link>
              </Card>

              <Card className="p-5">
                <SectionTitle>Standar &amp; catatan</SectionTitle>
                <dl className="mt-3.5 divide-y divide-line/80 text-[12px]">
                  <div className="flex items-start justify-between gap-3 py-2.5">
                    <dt className="text-muted">Kerangka</dt>
                    <dd className="text-right font-medium text-ink">{data.framework_label}</dd>
                  </div>
                  <div className="flex items-start justify-between gap-3 py-2.5">
                    <dt className="text-muted">Periode</dt>
                    <dd className="text-right font-medium text-ink">{data.period.label}</dd>
                  </div>
                  <div className="flex items-start justify-between gap-3 py-2.5">
                    <dt className="text-muted">Status</dt>
                    <dd className="text-right font-medium text-ink">{data.status === "final" ? "Final" : "Draf"}</dd>
                  </div>
                </dl>
                <Link
                  href="/kepatuhan?tab=catatan"
                  className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-line bg-paper/50 px-3.5 py-2.5 text-[12.5px] font-medium text-ink transition-colors hover:border-forest/30 hover:bg-paper active:translate-y-px"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="file-text" className="h-4 w-4 text-forest" />
                    Catatan wajib
                  </span>
                  <span className="flex items-center gap-1.5 text-[11.5px] text-muted">
                    {pendingNotes > 0 ? (
                      <span className="rounded-[4px] bg-amber-soft px-1.5 py-0.5 font-mono text-[10.5px] text-amber-ink">
                        {pendingNotes} perlu konfirmasi
                      </span>
                    ) : (
                      <span className="rounded-[4px] bg-mint px-1.5 py-0.5 font-mono text-[10.5px] text-mint-ink">
                        lengkap
                      </span>
                    )}
                    <Icon name="chevron-right" className="h-3.5 w-3.5" />
                  </span>
                </Link>
                <Link
                  href="/kepatuhan?tab=kebijakan"
                  className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-line bg-paper/50 px-3.5 py-2.5 text-[12.5px] font-medium text-ink transition-colors hover:border-forest/30 hover:bg-paper active:translate-y-px"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="book" className="h-4 w-4 text-forest" />
                    Kebijakan akuntansi
                  </span>
                  <Icon name="chevron-right" className="h-3.5 w-3.5 text-muted" />
                </Link>
              </Card>

              <p className="px-1 text-[11px] leading-relaxed text-muted">
                Angka dihitung dari jurnal berstatus posted/reversed. Draf yang belum disetujui tidak ikut dihitung.
                Data demo — bukan laporan resmi dan bukan nasihat pajak.
              </p>
            </aside>
          </div>
        </>
      ) : null}

      <LineSourceDrawer
        detail={lineDetail}
        onClose={() => setLineDetail(null)}
        onOpenJournal={(id) => {
          setLineDetail(null);
          setJournalId(id);
        }}
      />
      {data ? (
        <ReportAssistantDrawer
          open={askOpen}
          onClose={() => setAskOpen(false)}
          statements={data}
          onSelectTab={(id) => {
            setAskOpen(false);
            changeTab(id);
          }}
          onOpenJournal={(id) => {
            setAskOpen(false);
            setJournalId(id);
          }}
          onNavigate={(href) => {
            setAskOpen(false);
            router.push(href);
          }}
        />
      ) : null}
      <JournalDrawer journalId={journalId} onClose={() => setJournalId(null)} />
    </div>
  );
}

function StatementCard({
  statement,
  framework,
  onOpenLine,
}: {
  statement: Statement;
  framework: string;
  onOpenLine: (detail: { statement: Statement; line: StatementLine }) => void;
}) {
  const tone = statement.tie_out.status === "pass" ? "mint" : statement.tie_out.status === "warn" ? "amber" : "rust";
  return (
    <Card className="col-span-12 overflow-hidden xl:col-span-8">
      <div className="border-b border-line px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink">{statement.title}</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">{statement.basis}</p>
            <p className="mt-2 font-mono text-[10.5px] text-muted">{statement.standard_ref}</p>
          </div>
          <Badge tone={tone} dot>
            {statement.tie_out.label}
          </Badge>
        </div>
      </div>

      {statement.blocks.map((block, bi) => {
        const showHeader = block.lines.length > 1 || (block.lines[0] && block.lines[0].label !== block.label);
        return (
          <div key={block.key} className={cx("px-0", bi > 0 && "border-t border-line/70")}>
            {showHeader ? (
              <p className="px-4 pb-1.5 pt-3.5 text-[11px] font-semibold text-muted sm:px-6">{block.label}</p>
            ) : null}
            <div>
              {block.lines.map((line) => (
                <StatementRow key={line.key} line={line} statement={statement} onOpenLine={onOpenLine} />
              ))}
            </div>
          </div>
        );
      })}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line bg-paper/40 px-4 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cx(
              "flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
              tone === "mint" ? "bg-mint text-mint-ink" : tone === "amber" ? "bg-amber-soft text-amber-ink" : "bg-rust-soft text-rust-ink",
            )}
            aria-hidden="true"
          >
            <Icon name={tone === "mint" ? "check" : "alert"} className="h-2.5 w-2.5" strokeWidth={2.3} />
          </span>
          <p className="text-[12px] leading-snug text-ink-soft">
            <span className="font-medium text-ink">Tie-out {statement.tie_out.label}:</span> {statement.tie_out.detail}
          </p>
        </div>
        <span className="font-mono text-[10.5px] text-muted">{framework}</span>
      </div>
      {statement.note ? (
        <p className="border-t border-line bg-paper/30 px-4 py-3 text-[11.5px] leading-relaxed text-muted sm:px-6">
          {statement.note}
        </p>
      ) : null}
    </Card>
  );
}

function StatementRow({
  line,
  statement,
  onOpenLine,
}: {
  line: StatementLine;
  statement: Statement;
  onOpenLine: (detail: { statement: Statement; line: StatementLine }) => void;
}) {
  const ids = line.source_journal_ids ?? [];
  const isTotal = line.emphasis === "total";
  const isSubtotal = line.emphasis === "subtotal";
  const hasAmount = line.amount !== 0;
  const amountText = hasAmount
    ? formatIDR(line.amount).replace("−Rp", "−Rp")
    : isTotal || isSubtotal
      ? formatIDR(0)
      : "—";
  return (
    <div
      className={cx(
        "flex items-start gap-2 px-4 py-2.5 sm:gap-4 sm:px-6",
        isTotal && "border-y border-line-strong bg-paper/70 py-3",
        isSubtotal && "font-medium",
        line.level === 2 && "pl-8",
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={cx(
              "text-[12.5px] leading-snug",
              isTotal ? "text-[13px] font-semibold text-ink" : isSubtotal ? "font-semibold text-ink" : "text-ink-soft",
            )}
          >
            {line.label}
          </span>
          {line.note_ref && line.note_ref !== "—" ? (
            <span className="font-mono text-[10px] text-muted">{line.note_ref}</span>
          ) : null}
        </div>
        {line.memo ? (
          <p className="mt-0.5 text-[11px] leading-snug text-muted">{line.memo}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-start gap-2 sm:gap-3">
        {ids.length > 0 ? (
          <button
            type="button"
            onClick={() => onOpenLine({ statement, line })}
            className="mt-0.5 hidden cursor-pointer items-center gap-1 rounded-md border border-line bg-card px-1.5 py-0.5 text-[10.5px] font-medium text-muted transition-colors hover:border-forest/30 hover:bg-paper hover:text-forest active:translate-y-px sm:inline-flex"
            aria-label={`Lihat ${ids.length} jurnal sumber untuk ${line.label}`}
          >
            <Icon name="file-text" className="h-3 w-3" />
            {sourceCountLabel(ids.length)}
          </button>
        ) : null}
        <span
          className={cx(
            "tnum min-w-[84px] whitespace-nowrap text-right text-[12.5px] leading-snug sm:min-w-[128px]",
            !hasAmount && "text-muted/55",
            isTotal ? "text-[13px] font-semibold text-ink" : isSubtotal ? "font-semibold text-ink" : "text-ink",
          )}
        >
          {amountText}
        </span>
      </div>
      {ids.length > 0 ? (
        <button
          type="button"
          onClick={() => onOpenLine({ statement, line })}
          className="mt-0.5 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-line bg-card px-1.5 py-0.5 text-[10.5px] font-medium text-muted transition-colors hover:border-forest/30 hover:bg-paper hover:text-forest active:translate-y-px sm:hidden"
          aria-label={`Lihat ${ids.length} jurnal sumber untuk ${line.label}`}
        >
          <Icon name="file-text" className="h-3 w-3" />
          {ids.length}
        </button>
      ) : null}
    </div>
  );
}

function TaxPanel({
  tax,
  loading,
  error,
  onRetry,
  onOpenSources,
}: {
  tax: TaxReconciliation | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenSources: () => void;
}) {
  if (error && !tax) {
    return (
      <div className="col-span-12 xl:col-span-8">
        <ErrorBox message={error} onRetry={onRetry} />
      </div>
    );
  }
  if (loading || !tax) {
    return (
      <div className="col-span-12 xl:col-span-8">
        <Skeleton className="h-[420px] rounded-2xl" />
      </div>
    );
  }
  const isFinal = tax.regime === "pp23_final";
  return (
    <Card className="col-span-12 overflow-hidden xl:col-span-8">
      <div className="border-b border-line px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink">
              Rekonsiliasi fiskal &amp; PPh
            </h2>
            <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
              Laba komersial dari laporan laba rugi → penyesuaian fiskal → PPh terutang. Regime diambil dari register
              kebijakan; PPh belum dibukukan di jurnal.
            </p>
          </div>
          <Badge tone={isFinal ? "amber" : "neutral"} dot>
            {tax.regime_label}
          </Badge>
        </div>
        <p className="mt-2 font-mono text-[10.5px] text-muted">SAK EP · Pajak penghasilan · data demo</p>
      </div>

      <div className="px-4 py-4 sm:px-6 sm:py-5">
        <p className="text-[11px] font-semibold text-muted">Rekonsiliasi fiskal</p>
        <div className="mt-2 divide-y divide-line/70 rounded-lg border border-line">
          <TaxRow label="Laba komersial sebelum pajak" amount={tax.laba_komersial} />
          {tax.corrections.length === 0 ? (
            <div className="px-3.5 py-2.5 text-[12px] text-muted">
              Tidak ada koreksi fiskal beda tetap/temporer yang ditandai pada data demo.
            </div>
          ) : (
            tax.corrections.map((c, i) => (
              <TaxRow
                key={`${c.label}-${i}`}
                label={c.label}
                note={c.note}
                amount={c.kind === "positive" ? c.amount : -Math.abs(c.amount)}
              />
            ))
          )}
          <TaxRow label="Penghasilan kena pajak (tarif umum)" amount={tax.pkp} emphasis />
        </div>

        <p className="mt-5 text-[11px] font-semibold text-muted">Perhitungan PPh</p>
        <div className="mt-2 overflow-hidden rounded-lg border border-line">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-paper/50 px-3.5 py-2.5 text-[12px]">
            <span className="text-ink-soft">{tax.base_label}</span>
            <span className="tnum font-medium text-ink">{formatIDR(tax.base)}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-3.5 py-2.5 text-[12px]">
            <span className="text-ink-soft">Tarif</span>
            <span className="text-right font-medium text-ink">{tax.rate_label}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line-strong bg-paper/70 px-3.5 py-3">
            <div>
              <p className="text-[12.5px] font-semibold text-ink">{tax.tax_label}</p>
              <p className="text-[11px] text-muted">
                Efektif terhadap laba komersial {formatPct(tax.effective_rate)} · belum dibukukan
              </p>
            </div>
            <span className="tnum text-[17px] font-semibold text-ink">{formatIDR(tax.tax_due)}</span>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-amber-line bg-amber-soft px-3.5 py-3">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-amber-ink">
            <Icon name="alert" className="h-3.5 w-3.5" />
            Perlu ditinjau sebelum laporan final
          </p>
          <ul className="mt-1.5 space-y-1.5">
            {tax.notes.map((n, i) => (
              <li key={i} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-amber-ink">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-amber" />
                {n}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onOpenSources}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-[12px] font-medium text-ink transition-colors hover:bg-paper active:translate-y-px"
          >
            <Icon name="file-text" className="h-3.5 w-3.5" />
            Lihat {tax.journal_sources.length} jurnal sumber
          </button>
          <div className="flex flex-wrap items-center gap-3 text-[12px]">
            <Link href="/kepatuhan?tab=kebijakan" className="font-medium text-forest underline">
              Ubah regime di Kebijakan
            </Link>
            <Link href="/ledger" className="font-medium text-forest underline">
              PPN di Buku besar
            </Link>
          </div>
        </div>
      </div>
    </Card>
  );
}

function TaxRow({
  label,
  note,
  amount,
  emphasis = false,
}: {
  label: string;
  note?: string;
  amount: number;
  emphasis?: boolean;
}) {
  return (
    <div className={cx("flex items-start justify-between gap-4 px-3.5 py-2.5", emphasis && "bg-paper/50")}>
      <div className="min-w-0">
        <p className={cx("text-[12px] leading-snug", emphasis ? "font-semibold text-ink" : "text-ink-soft")}>{label}</p>
        {note ? <p className="mt-0.5 text-[11px] leading-snug text-muted">{note}</p> : null}
      </div>
      <span className={cx("tnum shrink-0 whitespace-nowrap text-right text-[12.5px]", emphasis ? "font-semibold text-ink" : "text-ink")}>
        {formatIDR(amount)}
      </span>
    </div>
  );
}

function LineSourceDrawer({
  detail,
  onClose,
  onOpenJournal,
}: {
  detail: { statement: Statement; line: StatementLine } | null;
  onClose: () => void;
  onOpenJournal: (id: string) => void;
}) {
  const ids = detail?.line.source_journal_ids ?? [];
  return (
    <Drawer
      open={Boolean(detail)}
      onClose={onClose}
      title={detail?.line.label ?? ""}
      subtitle={
        detail
          ? `${detail.statement.title}${detail.line.note_ref && detail.line.note_ref !== "—" ? ` · ${detail.line.note_ref}` : ""}`
          : undefined
      }
      footer={
        <Button variant="secondary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      {detail ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-line bg-paper/50 px-4 py-3">
            <p className="text-[11px] font-medium text-muted">Jumlah pada baris ini</p>
            <p className="tnum mt-1 text-[22px] font-semibold leading-none text-ink">{formatIDR(detail.line.amount)}</p>
            {detail.line.memo ? <p className="mt-1.5 text-[11.5px] text-muted">{detail.line.memo}</p> : null}
          </div>
          <div>
            <p className="text-[11.5px] font-semibold text-ink">Jurnal sumber ({ids.length})</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
              Setiap baris berasal dari jurnal posted/reversed. Buka untuk melihat baris debit/kredit dan dokumen
              sumbernya.
            </p>
            <ul className="mt-2 divide-y divide-line/80 rounded-lg border border-line">
              {ids.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onOpenJournal(id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-paper/70 active:translate-y-px"
                  >
                    <span className="font-mono text-[11.5px] font-semibold text-forest">{id}</span>
                    <span className="inline-flex items-center gap-1 text-[11.5px] text-muted">
                      Buka jurnal
                      <Icon name="chevron-right" className="h-3.5 w-3.5" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}
