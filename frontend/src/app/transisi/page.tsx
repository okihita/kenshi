"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import {
  Badge,
  Button,
  Card,
  ErrorBox,
  PageHeader,
  SectionTitle,
  Skeleton,
  buttonStyles,
  cx,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import { notifyDataChanged, useApi } from "@/lib/hooks";
import { sendJSON, type ComplianceOverview, type TransitionPlan, type TransitionStep } from "@/lib/api";
import { formatDateTime, formatIDR, formatPct } from "@/lib/format";

const STEP_STATUS: Record<
  TransitionStep["status"],
  { label: string; tone: "mint" | "amber" | "neutral" }
> = {
  done: { label: "Selesai", tone: "mint" },
  active: { label: "Sedang dikerjakan", tone: "amber" },
  todo: { label: "Belum dimulai", tone: "neutral" },
};

export default function TransisiPage() {
  const toast = useToast();
  const planApi = useApi<TransitionPlan>("/api/compliance/transition");
  const overviewApi = useApi<ComplianceOverview>("/api/compliance/overview");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const plan = planApi.data;
  const closed = overviewApi.data?.period.status === "closed";
  const loading = (planApi.loading && !plan) || (overviewApi.loading && !overviewApi.data);

  if (planApi.error && !plan) {
    return (
      <div>
        <PageHeader title="Transisi SAK EP" description="Rencana penerapan pertama kali SAK EP." />
        <ErrorBox message={planApi.error} onRetry={planApi.reload} />
      </div>
    );
  }
  if (loading || !plan) {
    return (
      <div>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="mt-2 h-4 w-[420px] max-w-full" />
        <Skeleton className="mt-6 h-[210px] rounded-2xl" />
        <div className="mt-4 grid grid-cols-12 gap-4">
          <Skeleton className="col-span-12 h-[460px] rounded-2xl xl:col-span-8" />
          <Skeleton className="col-span-12 h-[280px] rounded-2xl xl:col-span-4" />
        </div>
      </div>
    );
  }

  const steps = plan.steps;
  const doneCount = steps.filter((s) => s.status === "done").length;
  const pct = steps.length ? doneCount / steps.length : 0;
  const activeStep = steps.find((s) => s.status === "active");
  const reconciliationTie = (() => {
    const total = plan.reconciliation.find((r) => r.kind === "total")?.amount ?? 0;
    const assets = plan.reconciliation.find((r) => r.kind === "subtotal")?.amount ?? 0;
    return { balanced: total === assets, total, assets };
  })();

  const updateStep = async (stepId: string, done: boolean) => {
    if (busyId && busyId !== stepId) return;
    if (closed) return;
    setBusyId(stepId);
    setError(null);
    try {
      const updated = await sendJSON<TransitionPlan>("/api/compliance/transition/step", "POST", {
        id: stepId,
        done,
      });
      toast.push({
        tone: "success",
        title: done ? "Langkah transisi selesai" : "Langkah transisi dibuka kembali",
        description: done
          ? updated.status === "completed"
            ? "Semua langkah selesai — transisi SAK EP lengkap dan siap ditinjau."
            : "Langkah berikutnya menjadi aktif. Lanjutkan berurutan."
          : "Langkah ini aktif kembali; langkah setelahnya menunggu.",
      });
      notifyDataChanged();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Gagal memperbarui langkah transisi.";
      setError(message);
      toast.push({ tone: "error", title: "Langkah transisi gagal diperbarui", description: message });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Transisi SAK EP"
        description={`${plan.mode_label} · tanggal transisi ${plan.transition_date_label}. Selesaikan langkah berurutan; setiap langkah dan buktinya tercatat di jejak audit.`}
        actions={
          <>
            <Link href="/laporan" className={buttonStyles("secondary", "md")}>
              <Icon name="file-text" className="h-4 w-4" />
              Laporan
            </Link>
            <Link href="/kepatuhan" className={buttonStyles("secondary", "md")}>
              <Icon name="shield" className="h-4 w-4" />
              Kepatuhan
            </Link>
          </>
        }
      />

      {error ? (
        <p className="mb-4 rounded-lg border border-rust-line bg-rust-soft px-4 py-3 text-[12.5px] text-rust-ink" role="alert">
          {error}
        </p>
      ) : null}

      {closed ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-mint-line bg-mint px-4 py-3 text-[12.5px] text-mint-ink">
          <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <span className="font-semibold">Periode sudah ditutup.</span> Langkah transisi terkunci dan tidak dapat
            diubah sampai data demo direset dari Pengaturan.
          </p>
        </div>
      ) : null}

      {/* Summary */}
      <Card className="mb-4 overflow-hidden">
        <div className="grid grid-cols-12 gap-5 p-5 sm:p-6 xl:items-center">
          <div className="col-span-12 xl:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={plan.mode === "upgrade" ? "sky" : "neutral"} icon="layers">
                {plan.mode_label}
              </Badge>
              <Badge tone={plan.status === "completed" ? "mint" : "amber"} dot>
                {plan.status === "completed" ? "Transisi lengkap" : "Sedang berjalan"}
              </Badge>
              <Badge tone="neutral" icon="shield">
                {plan.framework_label}
              </Badge>
            </div>
            <h2 className="mt-3 text-[21px] font-semibold leading-tight tracking-[-0.01em] text-ink">
              {plan.status === "completed"
                ? "Transisi ke SAK EP selesai"
                : activeStep
                  ? `Berikutnya: ${activeStep.title}`
                  : "Rencana transisi SAK EP"}
            </h2>
            <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-muted">
              {plan.mode === "upgrade"
                ? "Kerangka aktif adalah SAK EMKM. Rencana ini menunjukkan langkah yang diperlukan untuk naik ke SAK EP; langkah yang sudah selesai tetap tersimpan."
                : "Penerapan pertama kali SAK EP dari SAK ETAP. Laporan posisi keuangan awal, rekonsiliasi ekuitas, dan keselarasan kebijakan didokumentasikan berurutan."}
            </p>
          </div>
          <div className="col-span-12 xl:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-line bg-paper/50 px-3.5 py-3">
                <p className="text-[11px] font-medium text-muted">Tanggal transisi</p>
                <p className="mt-1 text-[13px] font-semibold text-ink">{plan.transition_date_label}</p>
              </div>
              <div className="rounded-lg border border-line bg-paper/50 px-3.5 py-3">
                <p className="text-[11px] font-medium text-muted">Langkah selesai</p>
                <p className="tnum mt-1 text-[13px] font-semibold text-ink">
                  {doneCount}/{steps.length} · {formatPct(pct, 0)}
                </p>
              </div>
            </div>
            <div className="mt-3">
              <div className="h-2 w-full overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-forest transition-[width] duration-300"
                  style={{ width: `${Math.round(pct * 100)}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-muted">
                {plan.status === "completed"
                  ? "Semua langkah terdokumentasi; laporan siap ditinjau penyusun dan penanggung jawab."
                  : activeStep
                    ? `Langkah aktif: ${activeStep.order}. ${activeStep.title}.`
                    : "Belum ada langkah aktif."}
              </p>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-12 gap-4">
        {/* Steps */}
        <Card className="col-span-12 overflow-hidden xl:col-span-8">
          <div className="border-b border-line bg-paper/50 px-4 py-3.5 sm:px-5">
            <SectionTitle
              aside={
                <Badge tone={plan.status === "completed" ? "mint" : "neutral"}>
                  {doneCount} dari {steps.length} selesai
                </Badge>
              }
            >
              Langkah transisi
            </SectionTitle>
            <p className="mt-1 text-[12px] text-muted">
              Hanya langkah aktif yang dapat ditandai selesai. Langkah yang sudah selesai dapat dibuka kembali selama
              periode belum ditutup.
            </p>
          </div>

          <ol className="divide-y divide-line/70">
            {steps.map((step, i) => {
              const meta = STEP_STATUS[step.status];
              const isActive = step.status === "active";
              const isDone = step.status === "done";
              const isTodo = step.status === "todo";
              const canComplete = isActive && !closed && !busyId;
              return (
                <li
                  key={step.id}
                  className={cx(
                    "relative px-4 py-4 sm:px-5",
                    isActive && "bg-lime-soft/30",
                    isTodo && "opacity-80",
                  )}
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className={cx(
                        "tnum flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-[12px] font-semibold",
                        isDone
                          ? "border-mint-line bg-mint text-mint-ink"
                          : isActive
                            ? "border-forest bg-forest text-white"
                            : "border-line bg-paper text-muted",
                      )}
                      aria-hidden="true"
                    >
                      {isDone ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.2} /> : step.order}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="text-[13.5px] font-semibold leading-snug text-ink">{step.title}</h3>
                        <Badge tone={meta.tone} dot={step.status !== "todo"}>
                          {meta.label}
                        </Badge>
                      </div>
                      <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-muted">{step.body}</p>
                      {step.evidence ? (
                        <p className="mt-2 flex items-start gap-1.5 text-[11.5px] leading-snug text-ink-soft">
                          <Icon name="file-text" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
                          <span>{step.evidence}</span>
                        </p>
                      ) : null}

                      {step.updated_at ? (
                        <p className="mt-1.5 text-[10.5px] text-muted">
                          Diperbarui {formatDateTime(step.updated_at)}
                        </p>
                      ) : null}

                      {!closed ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {isActive ? (
                            <Button
                              size="sm"
                              icon="check"
                              loading={busyId === step.id}
                              disabled={!canComplete}
                              onClick={() => void updateStep(step.id, true)}
                            >
                              {i === steps.length - 1 ? "Selesaikan transisi" : "Tandai selesai"}
                            </Button>
                          ) : null}
                          {isDone ? (
                            <button
                              type="button"
                              onClick={() => void updateStep(step.id, false)}
                              disabled={Boolean(busyId)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1.5 text-[11.5px] font-medium text-ink-soft transition-colors hover:border-forest/30 hover:bg-paper active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Icon name="rotate" className="h-3.5 w-3.5" />
                              Buka kembali
                            </button>
                          ) : null}
                          {isTodo ? (
                            <p className="text-[11px] text-muted">
                              Menunggu langkah {steps[Math.max(0, i - 1)]?.title ?? "sebelumnya"}.
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>

        {/* Right rail */}
        <div className="col-span-12 space-y-4 xl:col-span-4">
          <Card className="overflow-hidden">
            <div className="border-b border-line px-4 py-3.5">
              <SectionTitle
                aside={
                  <Badge tone={reconciliationTie.balanced ? "mint" : "rust"} dot>
                    {reconciliationTie.balanced ? "Seimbang" : "Selisih"}
                  </Badge>
                }
              >
                Rekonsiliasi ekuitas
              </SectionTitle>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                Laporan posisi keuangan pada tanggal transisi {plan.transition_date_label}.
              </p>
            </div>
            <div className="px-4 py-3">
              <ul className="divide-y divide-line/70">
                {plan.reconciliation.map((r, i) => (
                  <li
                    key={`${r.label}-${i}`}
                    className={cx(
                      "flex items-center justify-between gap-3 py-2.5",
                      r.kind === "total" && "border-y border-line-strong bg-paper/60 -mx-4 px-4 py-3",
                      r.kind === "subtotal" && "font-medium",
                    )}
                  >
                    <span
                      className={cx(
                        "text-[12px] leading-snug",
                        r.kind === "total" ? "font-semibold text-ink" : r.kind === "subtotal" ? "font-medium text-ink" : "text-ink-soft",
                      )}
                    >
                      {r.label}
                    </span>
                    <span
                      className={cx(
                        "tnum shrink-0 whitespace-nowrap text-[12.5px] text-right",
                        r.kind === "total" ? "font-semibold text-ink" : r.kind === "subtotal" ? "font-medium text-ink" : "text-ink",
                      )}
                    >
                      {formatIDR(r.amount)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                <Icon name="info" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {plan.reconciliation_note}
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <SectionTitle>Prinsip transisi</SectionTitle>
            <ul className="mt-3 space-y-2.5">
              {[
                "Laporan posisi keuangan awal disusun pada tanggal transisi; aset = liabilitas + ekuitas.",
                "Kebijakan akuntansi SAK EP dipilih dan dicatat di register kebijakan sebelum catatan dikonfirmasi.",
                "Setiap langkah dan perubahan tercatat di Jejak audit beserta waktunya.",
                "Data demo ilustratif — belum merupakan laporan penerapan pertama kali yang siap diaudit.",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2 text-[12px] leading-relaxed text-ink-soft">
                  <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" strokeWidth={2.1} />
                  {t}
                </li>
              ))}
            </ul>
            <Link
              href="/kepatuhan?tab=kebijakan"
              className="mt-3.5 inline-flex items-center gap-1 text-[12px] font-medium text-forest hover:underline"
            >
              Buka register kebijakan
              <Icon name="arrow-right" className="h-3.5 w-3.5" />
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
