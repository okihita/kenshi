"use client";

import { Icon } from "@/components/icons";
import { Badge, Button, Card } from "@/components/ui";
import { useAssistant } from "@/components/AssistantProvider";

/**
 * Compact "Langkah berikutnya" card on Ringkasan. Mirrors the guide view from
 * the assistant provider; dismissing only hides this card (the Panduan tab
 * stays available in the panel).
 */
export default function GuideSummaryCard() {
  const { guide, openGuide, restartGuide, dismissGuideSummary } = useAssistant();
  if (!guide || guide.store.summary_dismissed) return null;

  if (guide.allDone) {
    return (
      <div
        data-slot="guide-summary"
        data-guide-state="complete"
        className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-mint-line bg-mint px-4 py-3 text-mint-ink"
      >
        <p className="flex items-center gap-2 text-[12.5px] font-medium">
          <Icon name="check-circle" className="h-4 w-4 shrink-0" />
          Panduan selesai — {guide.completed} dari {guide.total} langkah tercatat di aplikasi.
        </p>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" icon="refresh" onClick={restartGuide}>
            Ulangi panduan
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Sembunyikan kartu panduan"
            title="Sembunyikan kartu panduan"
            onClick={dismissGuideSummary}
            className="w-8 px-0"
          >
            <Icon name="x" className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    );
  }

  const active = guide.activeStep;
  if (!active) return null;
  const pct = guide.total > 0 ? Math.round((guide.completed / guide.total) * 100) : 0;

  return (
    <Card
      data-slot="guide-summary"
      data-guide-state="active"
      data-guide-step={active.id}
      className="mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-forest text-lime">
          <Icon name="layers" className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[13px] font-semibold leading-tight text-ink">
              Langkah berikutnya: {active.title}
            </p>
            <Badge tone="neutral">
              Panduan · {guide.completed}/{guide.total}
            </Badge>
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">{active.description}</p>
          <div
            className="mt-2 h-1 w-28 max-w-full overflow-hidden rounded-full bg-paper-deep"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={guide.total}
            aria-valuenow={guide.completed}
            aria-label="Kemajuan panduan"
          >
            <div
              className="h-full rounded-full bg-forest transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button variant="primary" size="sm" iconRight="arrow-right" onClick={openGuide}>
          Buka panduan
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Sembunyikan kartu panduan"
          title="Sembunyikan kartu panduan"
          onClick={dismissGuideSummary}
          className="w-8 px-0"
        >
          <Icon name="x" className="h-3.5 w-3.5" />
        </Button>
      </div>
    </Card>
  );
}
