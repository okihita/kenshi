// Generic pagination helpers shared by list screens (pure, unit-tested).

export type PageToken = number | "ellipsis";

/** Clamp a 1-based page number into [1, pageCount]; pageCount is always >= 1. */
export function clampPage(page: number, pageCount: number): number {
  const count = Math.max(1, Number.isFinite(pageCount) ? Math.trunc(pageCount) : 1);
  const next = Number.isFinite(page) ? Math.trunc(page) : 1;
  return Math.min(Math.max(1, next), count);
}

/**
 * Page numbers for a paginator: every page up to 7, otherwise first/last,
 * neighbours of the current page, and ellipses for skipped ranges.
 */
export function paginationItems(current: number, pageCount: number): PageToken[] {
  const total = Math.max(1, Number.isFinite(pageCount) ? Math.trunc(pageCount) : 1);
  const cur = clampPage(current, total);
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const pages = new Set<number>([1, total, cur]);
  for (const n of [cur - 1, cur + 1]) {
    if (n >= 1 && n <= total) pages.add(n);
  }
  if (cur <= 4) {
    for (const n of [2, 3, 4]) {
      if (n <= total) pages.add(n);
    }
  }
  if (cur >= total - 3) {
    for (const n of [total - 3, total - 2, total - 1]) {
      if (n >= 1) pages.add(n);
    }
  }

  const sorted = [...pages].sort((a, b) => a - b);
  const out: PageToken[] = [];
  let previous = 0;
  for (const page of sorted) {
    if (previous && page - previous > 1) out.push("ellipsis");
    out.push(page);
    previous = page;
  }
  return out;
}
