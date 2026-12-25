"use client";

import { Icon } from "@/components/icons";
import { Card, EmptyState, ErrorBox, Skeleton, cx } from "@/components/ui";
import { formatDate, formatDateTime } from "@/lib/format";
import { kindLabel } from "@/lib/labels";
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
        <div className="border-b border-line px-3.5 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="min-w-0 truncate text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">
              Riwayat
            </h2>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-medium text-muted transition-colors hover:text-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
            >
              Semua dokumen
              <Icon name="chevron-right" className="h-3 w-3" />
            </button>
          </div>
          <p
            className="mt-0.5 truncate text-[11.5px] leading-snug text-muted"
            title={`${documents.length} dokumen · terbaru dulu`}
          >
            {documents.length} dokumen · terbaru dulu
          </p>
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
                        ? "bg-lime-soft/60 text-ink"
                        : "hover:bg-paper/60",
                    )}
                  >
                    {active ? (
                      <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-forest" />
                    ) : null}
                    <span
                      className={cx(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors",
                        active
                          ? "bg-card text-forest"
                          : "bg-paper/45 text-muted group-hover:text-ink-soft",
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
                      className={cx(
                        "h-3.5 w-3.5 shrink-0 transition-opacity",
                        active
                          ? "text-forest/70 opacity-100"
                          : "text-muted/40 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                      )}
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
