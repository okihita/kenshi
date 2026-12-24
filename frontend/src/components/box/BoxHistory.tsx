"use client";

import { Icon } from "@/components/icons";
import { Card, EmptyState, ErrorBox, Skeleton, cx } from "@/components/ui";
import { formatDate, formatDateTime } from "@/lib/format";
import { docKindTone, kindLabel } from "@/lib/labels";
import type { Document } from "@/lib/api";

/** Left zone: compact newest-first document history; the full searchable library lives in a drawer. */
export function BoxHistory({
  documents,
  selectedDocId,
  loading,
  error,
  onRetry,
  onSelect,
  onOpenLibrary,
  fillHeight = false,
}: {
  documents: Document[];
  selectedDocId: string | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelect: (id: string) => void;
  onOpenLibrary: () => void;
  /** Wide layout: stretch to the grid row height and scroll the list inside. */
  fillHeight?: boolean;
}) {
  return (
    <aside data-slot="box-history" className={cx("min-w-0", fillHeight && "absolute inset-0")}>
      <Card className={cx("flex flex-col overflow-hidden p-0", fillHeight && "h-full")}>
        <div className="flex items-start justify-between gap-2 border-b border-line px-3.5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">Riwayat</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">
              {documents.length} dokumen · terbaru dulu
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLibrary}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-line bg-card px-2 py-1 text-[11px] font-medium text-ink transition-colors hover:border-forest/35 hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
          >
            Semua dokumen
            <Icon name="chevron-right" className="h-3 w-3 text-muted" />
          </button>
        </div>

        {error ? (
          <div className="p-3.5">
            <ErrorBox message={error} onRetry={onRetry} />
          </div>
        ) : loading ? (
          <div className="space-y-2 p-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-[44px] rounded-md" />
            ))}
          </div>
        ) : documents.length === 0 ? (
          <EmptyState
            className="border-0 bg-transparent px-4 py-8"
            title="Belum ada dokumen"
            description="Unggah dokumen pertama di panel Unggah."
          />
        ) : (
          <ul
            aria-label="Riwayat dokumen"
            className={cx(
              "space-y-0.5 overflow-y-auto p-1.5",
              fillHeight ? "min-h-0 flex-1" : "min-h-[180px] max-h-[560px]",
            )}
          >
            {documents.map((d) => {
              const active = selectedDocId === d.id;
              const tone = docKindTone(d.kind);
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(d.id)}
                    aria-label={`Buka dokumen ${d.filename}`}
                    aria-current={active ? "true" : undefined}
                    data-selected={active ? "true" : undefined}
                    className={cx(
                      "group relative flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35",
                      active
                        ? "bg-paper text-ink ring-1 ring-line-strong"
                        : "hover:bg-paper/70",
                    )}
                  >
                    {active ? (
                      <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-forest" />
                    ) : null}
                    <span
                      className={cx(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border",
                        tone === "sky"
                          ? "border-sky-line bg-sky-soft text-sky-ink"
                          : tone === "violet"
                            ? "border-violet-line bg-violet-soft text-violet-ink"
                            : tone === "amber"
                              ? "border-amber-line bg-amber-soft text-amber-ink"
                              : "border-line bg-paper text-ink-soft",
                      )}
                    >
                      <Icon
                        name={d.kind === "bank_statement" ? "bank" : d.kind === "sales_invoice" ? "receipt" : "file-text"}
                        className="h-3.5 w-3.5"
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate font-mono text-[12px] font-medium text-ink"
                        title={d.filename}
                      >
                        {d.filename}
                      </span>
                      <span
                        className="mt-0.5 block truncate text-[11px] text-muted"
                        title={`${kindLabel(d.kind)} · ${d.item_count} baris · ${formatDateTime(d.uploaded_at)}`}
                      >
                        {kindLabel(d.kind)} · {d.item_count} baris · {formatDate(d.uploaded_at)}
                      </span>
                    </span>
                    <Icon
                      name="chevron-right"
                      className="h-3.5 w-3.5 shrink-0 text-muted/35 transition group-hover:text-forest"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </aside>
  );
}
