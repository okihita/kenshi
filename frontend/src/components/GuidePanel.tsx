"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import { Badge, Button, ErrorBox, Skeleton, buttonStyles, cx } from "@/components/ui";
import { useAssistant } from "@/components/AssistantProvider";

/**
 * "Panduan" tab in the right-side assistant panel. Steps are derived from
 * real audit activity after the guide baseline + the recorded ledger/report
 * visit; this component never calls an LLM and never mutates ledger data.
 */
export default function GuidePanel() {
  const { guide, guideLoading, guideError, reloadGuide, restartGuide, setPanelMode } = useAssistant();

  if (guideLoading && !guide) {
    return (
      <div data-slot="guide-panel" data-guide-state="loading" aria-busy="true" className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="space-y-2.5" aria-hidden="true">
          <Skeleton className="h-3 w-28 rounded-md" />
          <Skeleton className="h-1.5 w-full rounded-full" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
        <p className="sr-only">Memuat panduan…</p>
      </div>
    );
  }

  if (guideError && !guide) {
    return (
      <div data-slot="guide-panel" data-guide-state="error" className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <ErrorBox message={guideError} onRetry={reloadGuide} />
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Panduan membaca aktivitas nyata dari Jejak audit. Coba muat ulang untuk mengambil datanya kembali.
        </p>
      </div>
    );
  }

  if (!guide) return null;

  const { steps, completed, total, activeStep, allDone } = guide;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div
      data-slot="guide-panel"
      data-guide-state={allDone ? "complete" : "active"}
      data-guide-progress={completed}
      data-guide-total={total}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {allDone ? (
          <div className="rounded-xl border border-mint-line bg-mint px-3.5 py-3.5 text-mint-ink">
            <div className="flex items-center gap-2">
              <Icon name="check-circle" className="h-4 w-4 shrink-0" />
              <p className="text-[13px] font-semibold leading-snug">Panduan selesai — {total} dari {total} langkah.</p>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-mint-ink/85">
              Anda sudah mencoba alur inti: dokumen → agen → tinjau → buku besar → tanya. Semua angka tetap dihitung
              dari jurnal posted; Anda bisa mengulang panduan kapan saja.
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.04em] text-muted">
                Panduan · langkah {activeStep?.ordinal ?? total} dari {total}
              </p>
              <span className="tnum shrink-0 font-mono text-[10.5px] text-muted">
                {completed}/{total} selesai
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={completed}
              aria-label="Kemajuan panduan"
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-deep"
            >
              <div
                className="h-full rounded-full bg-forest transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-muted">
              Ikuti lima langkah ini di aplikasi. Centang hanya muncul setelah aktivitas nyata tercatat di buku besar
              atau Jejak audit — panduan ini tidak memakai LLM.
            </p>
          </div>
        )}

        <ol className="mt-4 space-y-2" aria-label="Langkah panduan">
          {steps.map((step) => {
            const active = step.state === "active";
            return (
              <li
                key={step.id}
                data-guide-step={step.id}
                data-guide-state={step.state}
                className={cx(
                  "rounded-xl border p-3 transition-colors",
                  step.complete
                    ? "border-mint-line/70 bg-mint/45"
                    : active
                      ? "border-forest/30 bg-card shadow-[0_1px_2px_rgba(13,33,55,0.05)]"
                      : "border-line bg-paper/30 opacity-75",
                )}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cx(
                      "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-semibold leading-none",
                      step.complete
                        ? "bg-mint-ink text-white"
                        : active
                          ? "bg-forest text-white"
                          : "border border-line bg-paper text-muted",
                    )}
                  >
                    {step.complete ? <Icon name="check" className="h-3 w-3" strokeWidth={2.4} /> : step.ordinal}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={cx(
                          "text-[12.5px] font-semibold leading-snug",
                          step.complete ? "text-ink-soft" : active ? "text-ink" : "text-muted",
                        )}
                      >
                        {step.title}
                      </p>
                      {step.complete ? (
                        <Badge tone="mint" className="shrink-0">
                          Selesai
                        </Badge>
                      ) : active ? (
                        <Badge tone="neutral" className="shrink-0">
                          Sekarang
                        </Badge>
                      ) : null}
                    </div>

                    {active ? (
                      <>
                        <p className="mt-1 text-[12px] leading-relaxed text-muted">{step.description}</p>
                        {step.id === "ask" ? (
                          <Button
                            variant="primary"
                            size="sm"
                            iconRight="arrow-right"
                            className="mt-2.5"
                            onClick={() => setPanelMode("ask")}
                          >
                            {step.cta}
                          </Button>
                        ) : (
                          <Link href={step.href} className={cx(buttonStyles("primary", "sm"), "mt-2.5")}>
                            {step.cta}
                            <Icon name="arrow-right" className="h-3.5 w-3.5" />
                          </Link>
                        )}
                        <p className="mt-2 text-[10.5px] leading-snug text-muted">
                          Langkah dicentang otomatis setelah Anda melakukannya.
                        </p>
                      </>
                    ) : step.complete ? (
                      step.id === "report" ? (
                        <p className="mt-0.5 text-[11px] leading-snug text-ink-soft/75">
                          Terbuka di Buku besar atau Laporan keuangan.
                        </p>
                      ) : null
                    ) : (
                      <p className="mt-0.5 text-[11.5px] leading-snug text-muted/80">Menunggu langkah sebelumnya.</p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5">
        <Button
          variant="ghost"
          size="sm"
          icon="refresh"
          onClick={restartGuide}
          className="px-2 text-[11.5px] text-muted"
        >
          Ulangi panduan
        </Button>
        <Button
          variant="ghost"
          size="sm"
          iconRight="arrow-right"
          onClick={() => setPanelMode("ask")}
          className="px-2 text-[11.5px] text-ink-soft"
        >
          Tanya buku
        </Button>
      </div>
    </div>
  );
}
