"use client";

import { Icon } from "@/components/icons";
import { Badge, Button, IconTile } from "@/components/ui";
import { CashAmount } from "@/components/CashAmount";
import { formatDate, formatDateTime, timeLeft } from "@/lib/format";
import type { Journal } from "@/lib/api";

export function HistoryRow({
  journal,
  variant,
  duplicating,
  onOpen,
  onReverse,
  onDuplicate,
}: {
  journal: Journal;
  variant: "posted" | "reversed" | "rejected";
  duplicating?: boolean;
  onOpen: () => void;
  onReverse?: () => void;
  onDuplicate?: () => void;
}) {
  const icon = variant === "rejected" ? "x" : journal.reverse_of ? "rotate" : journal.auto_posted ? "zap" : "check-circle";
  const tone: "rust" | "clay" | "lime" | "mint" =
    variant === "rejected" ? "rust" : variant === "reversed" ? "clay" : journal.auto_posted ? "lime" : "mint";
  const origin =
    variant === "rejected"
      ? journal.rejected_at
        ? `Ditolak ${formatDateTime(journal.rejected_at)}`
        : "Ditolak"
      : journal.reverse_of
        ? `Jurnal balik untuk ${journal.reverse_of}`
        : journal.auto_posted
          ? "Diposting otomatis"
          : "Disetujui Anda";

  return (
    <li className="group flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-4 transition-colors hover:bg-paper/60 sm:px-5">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full min-w-0 cursor-pointer items-start gap-3 text-left sm:w-auto sm:flex-1"
      >
        <IconTile icon={icon} tone={tone} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium text-ink">{journal.description}</span>
          <span className="mt-0.5 block text-[11.5px] text-muted">
            <span className="font-mono">{journal.id}</span> · {formatDate(journal.date)}
          </span>
          <span className="mt-0.5 block text-[11.5px] text-muted">
            {origin}
            {variant === "reversed" && journal.reversed_by ? (
              <>
                {" "}
                → <span className="font-mono text-clay-ink">{journal.reversed_by}</span>
              </>
            ) : null}
          </span>
          {variant === "rejected" && journal.reject_reason ? (
            <span className="mt-1.5 block rounded-md border border-rust-line bg-rust-soft px-2.5 py-1.5 text-[11.5px] leading-snug text-rust-ink">
              {journal.reject_reason}
            </span>
          ) : null}
        </span>
      </button>

      <div className="flex w-full shrink-0 items-center gap-2.5 sm:w-auto">
        <span className="min-w-0 flex-1 text-left sm:min-w-[120px] sm:flex-none sm:text-right">
          <CashAmount journal={journal} className="text-[13.5px] font-semibold" />
        </span>
        <span className="flex shrink-0 items-center justify-end gap-1.5 sm:min-w-[132px]">
          {variant === "posted" ? (
            <>
              {onDuplicate ? (
                <Button size="sm" variant="secondary" loading={duplicating} onClick={onDuplicate}>
                  Catat ulang
                </Button>
              ) : null}
              {journal.can_reverse ? (
                <>
                  <Badge tone="amber" icon="clock" className="hidden xl:inline-flex">
                    {timeLeft(journal.reversible_until)}
                  </Badge>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="rotate"
                    onClick={onReverse}
                    className="border-clay-line text-clay-ink hover:border-clay hover:bg-clay-soft"
                  >
                    Batalkan
                  </Button>
                </>
              ) : null}
            </>
          ) : variant === "reversed" ? (
            <Badge tone="clay" icon="rotate">
              Dibatalkan
            </Badge>
          ) : (
            <Badge tone="rust">Ditolak</Badge>
          )}
        </span>
        <button
          type="button"
          aria-label={`Lihat rincian ${journal.id}`}
          onClick={onOpen}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line bg-card text-muted transition-colors hover:bg-paper hover:text-forest active:translate-y-px"
        >
          <Icon name="chevron-right" className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}
