"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import DisclosureRegister from "@/components/compliance/DisclosureRegister";
import MappingTable from "@/components/compliance/MappingTable";
import PolicyRegister from "@/components/compliance/PolicyRegister";
import {
  Badge,
  Card,
  ErrorBox,
  PageHeader,
  SectionTitle,
  Segmented,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { useApi } from "@/lib/hooks";
import { formatDateTime } from "@/lib/format";
import type { ComplianceOverview } from "@/lib/api";

type Tab = "ringkasan" | "catatan" | "kebijakan" | "pemetaan";

const TAB_LABELS: Record<Tab, string> = {
  ringkasan: "Ringkasan",
  catatan: "Catatan",
  kebijakan: "Kebijakan",
  pemetaan: "Pemetaan",
};

const URL_TABS: Tab[] = ["ringkasan", "catatan", "kebijakan", "pemetaan"];

function checkStatusClasses(status: string): string {
  return status === "pass"
    ? "bg-mint text-mint-ink"
    : status === "fail"
      ? "bg-rust-soft text-rust-ink"
      : status === "warn"
        ? "bg-amber-soft text-amber-ink"
        : "bg-paper-deep text-muted";
}

function checkStatusLabel(status: string): string {
  switch (status) {
    case "pass":
      return "lulus";
    case "warn":
      return "perhatian";
    case "fail":
      return "gagal";
    default:
      return "belum";
  }
}

export default function KepatuhanPage() {
  const api = useApi<ComplianceOverview>("/api/compliance/overview");
  const [tab, setTab] = useState<Tab>("ringkasan");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [showChecks, setShowChecks] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get("tab");
      if (raw && URL_TABS.includes(raw as Tab)) setTab(raw as Tab);
      const item = params.get("item");
      if (item) setFocusId(item);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const changeTab = (next: Tab, itemId?: string | null) => {
    setTab(next);
    setFocusId(itemId ?? null);
    if (typeof window !== "undefined") {
      const url =
        next === "ringkasan"
          ? "/kepatuhan"
          : `/kepatuhan?tab=${next}${itemId ? `&item=${encodeURIComponent(itemId)}` : ""}`;
      window.history.replaceState(null, "", url);
    }
  };

  const openAttention = (href: string): boolean => {
    if (!href.startsWith("/kepatuhan?")) return false;
    const params = new URLSearchParams(href.slice(href.indexOf("?") + 1));
    const nextTab = params.get("tab") as Tab | null;
    if (!nextTab || !URL_TABS.includes(nextTab)) return false;
    changeTab(nextTab, params.get("item"));
    return true;
  };

  const data = api.data;
  const closed = data?.period.status === "closed";
  const blockers = data?.status.blockers ?? 0;

  return (
    <div>
      <PageHeader
        title="Kepatuhan"
        description={
          data
            ? `Status ${data.framework_label} untuk periode ${data.period.label}: pemeriksaan, catatan wajib, kebijakan, dan pemetaan akun. Hanya hal yang perlu keputusan Anda yang muncul di depan.`
            : "Status kepatuhan standar akuntansi: pemeriksaan, catatan wajib, kebijakan, dan pemetaan akun."
        }
        actions={
          data ? (
            <>
              {closed ? (
                <Link href="/laporan" className={buttonStyles("primary", "md")}>
                  <Icon name="file-text" className="h-4 w-4" />
                  Lihat laporan final
                </Link>
              ) : (
                <>
                  <Link href="/laporan" className={buttonStyles("secondary", "md")}>
                    <Icon name="file-text" className="h-4 w-4" />
                    Laporan
                  </Link>
                  <Link href="/kepatuhan/tutup" className={buttonStyles(blockers > 0 ? "secondary" : "primary", "md")}>
                    <Icon name="lock" className="h-4 w-4" />
                    {blockers > 0 ? `Tutup periode · ${blockers} hambatan` : "Tutup periode"}
                  </Link>
                </>
              )}
              <Link href="/transisi" className={buttonStyles("secondary", "md")}>
                <Icon name="layers" className="h-4 w-4" />
                Transisi
              </Link>
            </>
          ) : undefined
        }
      />

      {api.error && !data ? (
        <ErrorBox message={api.error} onRetry={api.reload} />
      ) : !data ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Skeleton className="h-[92px] rounded-2xl" />
            <Skeleton className="h-[92px] rounded-2xl" />
            <Skeleton className="h-[92px] rounded-2xl" />
            <Skeleton className="h-[92px] rounded-2xl" />
          </div>
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-[420px] rounded-2xl" />
        </div>
      ) : (
        <>
          {/* Level 2 — four outcome numbers, exceptions only below */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="p-4 sm:p-5">
              <p className="text-[11px] font-medium text-muted">Status periode</p>
              <div className="mt-1.5 flex items-center gap-2">
                <span
                  className={cx(
                    "h-2 w-2 shrink-0 rounded-full",
                    closed ? "bg-mint-ink" : blockers > 0 ? "bg-amber" : "bg-forest",
                  )}
                  aria-hidden="true"
                />
                <p className="text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                  {closed ? "Ditutup" : blockers > 0 ? "Ada hambatan" : "Siap ditutup"}
                </p>
              </div>
              <p className="mt-1 text-[11.5px] leading-snug text-muted">
                {closed
                  ? `Laporan final${data.period.closed_at ? ` · ${formatDateTime(data.period.closed_at)}` : ""}`
                  : `${data.period.label} · ${blockers} hambatan · ${data.status.warnings} peringatan`}
              </p>
            </Card>

            <Card className="p-4 sm:p-5">
              <p className="text-[11px] font-medium text-muted">Pemeriksaan</p>
              <p className="tnum mt-1.5 text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                {data.status.checks_pass}/{data.status.checks_total} lulus
              </p>
              <p className="mt-1 text-[11.5px] leading-snug text-muted">
                {data.status.checks_pass} lulus · {data.status.checks_warn} perhatian · {data.status.checks_fail} gagal
              </p>
            </Card>

            <Card className="p-4 sm:p-5">
              <p className="text-[11px] font-medium text-muted">Catatan wajib</p>
              <p className="tnum mt-1.5 text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                {data.status.disclosures_confirmed}/{data.status.disclosures_total} terkonfirmasi
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] leading-snug text-muted">
                {data.status.disclosures_pending > 0 ? (
                  <span className="font-medium text-amber-ink">{data.status.disclosures_pending} perlu dikonfirmasi</span>
                ) : (
                  <span className="text-mint-ink">Semua terkonfirmasi</span>
                )}
                <button
                  type="button"
                  onClick={() => changeTab("catatan")}
                  className="cursor-pointer font-medium text-forest underline"
                >
                  Tinjau catatan
                </button>
              </p>
            </Card>

            <Card className="p-4 sm:p-5">
              <p className="text-[11px] font-medium text-muted">Kebijakan akuntansi</p>
              <p className="tnum mt-1.5 text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                {data.status.policies_reviewed}/{data.status.policies_total} ditetapkan
              </p>
              <p className="mt-1 text-[11.5px] leading-snug text-muted">
                <button
                  type="button"
                  onClick={() => changeTab("kebijakan")}
                  className="cursor-pointer font-medium text-forest underline underline-offset-2 hover:text-ink"
                >
                  Lihat register kebijakan
                </button>{" "}
                · {data.framework_label}
              </p>
            </Card>
          </div>

          <div className="mt-4">
            <Segmented<Tab>
              value={tab}
              onChange={changeTab}
              options={[
                { value: "ringkasan", label: TAB_LABELS.ringkasan },
                {
                  value: "catatan",
                  label: TAB_LABELS.catatan,
                  count: data.status.disclosures_pending || undefined,
                },
                { value: "kebijakan", label: TAB_LABELS.kebijakan, count: data.status.policies_total },
                { value: "pemetaan", label: TAB_LABELS.pemetaan },
              ]}
            />
          </div>

          {tab === "ringkasan" ? (
            <div className="mt-4 space-y-4">
              {closed ? (
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-mint-line bg-mint px-4 py-3 text-[12.5px] text-mint-ink">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>
                      <span className="font-semibold">Periode {data.period.label} ditutup</span>
                      {data.period.closed_at ? ` ${formatDateTime(data.period.closed_at)}` : ""} oleh{" "}
                      {data.period.closed_by ?? "Pemilik"}. Laporan berstatus final; kebijakan dan catatan terkunci.
                    </p>
                  </div>
                  <Link href="/laporan" className="font-medium underline underline-offset-2 hover:text-ink">
                    Lihat laporan final
                  </Link>
                </div>
              ) : null}

              <Card className="overflow-hidden">
                <div className="border-b border-line bg-paper/50 px-4 py-3.5 sm:px-5">
                  <SectionTitle
                    aside={
                      <Badge tone={blockers > 0 ? "amber" : "mint"} dot>
                        {blockers > 0 ? `${blockers} hambatan` : closed ? "tidak ada hambatan" : "siap ditutup"}
                      </Badge>
                    }
                  >
                    {closed ? "Peringatan terbuka" : "Perlu perhatian Anda"}
                  </SectionTitle>
                  <p className="mt-1 text-[12px] text-muted">
                    {closed
                      ? "Peringatan bersifat informasi setelah periode dikunci; laporan sudah final."
                      : "Hanya hambatan dan peringatan yang relevan yang ditampilkan di sini. Sisanya ada di daftar pemeriksaan."}
                  </p>
                </div>
                {data.attention.length === 0 ? (
                  <p className="px-4 py-5 text-[12.5px] text-muted sm:px-5">
                    Tidak ada hambatan atau peringatan terbuka untuk periode ini.
                  </p>
                ) : (
                  <ul className="divide-y divide-line/70">
                    {data.attention.map((item) => (
                      <li key={item.id} className="flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <span
                            className={cx(
                              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md",
                              item.severity === "blocking" ? "bg-amber-soft text-amber-ink" : "bg-paper-deep text-muted",
                            )}
                            aria-hidden="true"
                          >
                            <Icon name="alert" className="h-3 w-3" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[12.5px] font-medium leading-snug text-ink">
                              {item.label}
                              {item.severity === "blocking" ? (
                                <span className="ml-2 rounded-[4px] bg-amber-soft px-1.5 py-px font-mono text-[9.5px] uppercase tracking-wide text-amber-ink">
                                  penghambat
                                </span>
                              ) : null}
                            </p>
                            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{item.detail}</p>
                          </div>
                        </div>
                        <Link
                          href={item.href}
                          onClick={(e) => {
                            if (openAttention(item.href)) e.preventDefault();
                          }}
                          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1 self-start rounded-lg border border-line bg-card px-2.5 py-1.5 text-[11.5px] font-medium text-ink transition-colors hover:border-forest/30 hover:bg-paper active:translate-y-px sm:self-center"
                        >
                          {item.cta}
                          <Icon name="chevron-right" className="h-3.5 w-3.5 text-muted" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowChecks((v) => !v)}
                  aria-expanded={showChecks}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-paper/50 active:translate-y-px sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-ink">Semua pemeriksaan</p>
                    <p className="mt-1 text-[12px] text-muted">
                      {data.status.checks_pass} lulus · {data.status.checks_warn} peringatan · {data.status.checks_fail} gagal ·{" "}
                      {data.status.checks_todo} belum
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-forest">
                    {showChecks ? "Sembunyikan" : "Lihat semua"}
                    <Icon
                      name="chevron-down"
                      className={cx("h-3.5 w-3.5 transition-transform", showChecks && "rotate-180")}
                    />
                  </span>
                </button>

                {showChecks ? (
                  <ul className="divide-y divide-line/70 border-t border-line">
                    {data.checks.map((check) => (
                      <li key={check.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <span
                            className={cx(
                              "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
                              checkStatusClasses(check.status),
                            )}
                            aria-hidden="true"
                          >
                            <Icon name={check.status === "pass" ? "check" : "alert"} className="h-2.5 w-2.5" strokeWidth={2.3} />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[12.5px] font-medium leading-snug text-ink">
                              {check.label}
                              {check.blocking && check.status !== "pass" ? (
                                <span className="ml-2 rounded-[4px] bg-amber-soft px-1.5 py-px font-mono text-[9.5px] uppercase tracking-wide text-amber-ink">
                                  penghambat
                                </span>
                              ) : null}
                              <span className="ml-2 font-mono text-[10px] font-normal text-muted">
                                {checkStatusLabel(check.status)}
                              </span>
                            </p>
                            <p className="tnum mt-0.5 text-[11.5px] leading-relaxed text-muted">{check.detail}</p>
                          </div>
                        </div>
                        {check.link ? (
                          <Link
                            href={check.link}
                            className="inline-flex shrink-0 items-center gap-1 self-start text-[11.5px] font-medium text-forest underline underline-offset-2 hover:text-ink"
                          >
                            Buka
                            <Icon name="chevron-right" className="h-3 w-3" />
                          </Link>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Card>

              <p className="px-1 text-[11px] leading-relaxed text-muted">
                Pemeriksaan dihitung ulang dari jurnal posted setiap kali halaman dibuka atau setelah perubahan. Data
                demo ilustratif — bukan laporan resmi dan bukan nasihat pajak.
              </p>
            </div>
          ) : tab === "catatan" ? (
            <div className="mt-4">
              <DisclosureRegister closed={Boolean(closed)} focusId={focusId} />
            </div>
          ) : tab === "kebijakan" ? (
            <div className="mt-4">
              <PolicyRegister closed={Boolean(closed)} />
            </div>
          ) : (
            <div className="mt-4">
              <MappingTable />
            </div>
          )}
        </>
      )}
    </div>
  );
}
