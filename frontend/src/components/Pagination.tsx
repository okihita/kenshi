"use client";

import { Button, cx } from "@/components/ui";
import { paginationItems } from "@/lib/pagination";

/**
 * Compact accessible paginator: previous / page numbers (with ellipsis when
 * >7 pages) / next. Hidden when there is only one page.
 */
export function Pagination({
  page,
  pageCount,
  onPageChange,
  label = "Paginasi",
  className,
}: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  label?: string;
  className?: string;
}) {
  if (pageCount <= 1) return null;
  const tokens = paginationItems(page, pageCount);

  return (
    <nav
      data-slot="pagination"
      aria-label={label}
      className={cx("flex items-center justify-between gap-2", className)}
    >
      <Button
        type="button"
        variant="secondary"
        size="sm"
        icon="chevron-left"
        aria-label="Halaman sebelumnya"
        title="Halaman sebelumnya"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className="h-8 w-8 shrink-0 px-0"
      />
      <div className="flex items-center gap-1">
        {tokens.map((token, index) =>
          token === "ellipsis" ? (
            <span key={`ellipsis-${index}`} aria-hidden="true" className="px-0.5 text-[11.5px] text-muted">
              …
            </span>
          ) : (
            <Button
              key={token}
              type="button"
              variant={token === page ? "primary" : "secondary"}
              size="sm"
              data-page={token}
              aria-label={token === page ? `Halaman ${token}, halaman aktif` : `Halaman ${token}`}
              aria-current={token === page ? "page" : undefined}
              onClick={() => {
                if (token !== page) onPageChange(token);
              }}
              className="tnum h-8 min-w-7 px-1.5 font-mono text-[11.5px]"
            >
              {token}
            </Button>
          ),
        )}
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        icon="chevron-right"
        aria-label="Halaman berikutnya"
        title="Halaman berikutnya"
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
        className="h-8 w-8 shrink-0 px-0"
      />
    </nav>
  );
}
