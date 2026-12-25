// Pagination and status filtering for the "Baris terbaca" table (pure,
// unit-tested). The API returns the newest 200 source rows (id desc); this
// helper keeps that order and slices it into calm 8-row pages by default.

import type { SourceItem } from "./api";
import { clampPage } from "./pagination";

export const ROW_PAGE_SIZES = [8, 16, 32] as const;
export type RowPageSize = (typeof ROW_PAGE_SIZES)[number];
export const DEFAULT_ROW_PAGE_SIZE: RowPageSize = 8;

export const ROW_STATUS_FILTERS = ["all", "unprocessed", "processed"] as const;
export type RowStatusFilter = (typeof ROW_STATUS_FILTERS)[number];
export const ROW_STATUS_LABELS: Record<RowStatusFilter, string> = {
  all: "Semua status",
  unprocessed: "Belum diproses",
  processed: "Sudah diproses",
};

export interface RowPage {
  rows: SourceItem[];
  /** Number of rows after the status filter. */
  total: number;
  /** Clamped 1-based page actually shown. */
  page: number;
  pageCount: number;
  pageSize: RowPageSize;
  /** 1-based inclusive range within the filtered rows; 0/0 when empty. */
  start: number;
  end: number;
}

export function filterRows(
  items: readonly SourceItem[],
  status: RowStatusFilter = "all",
): SourceItem[] {
  if (status === "unprocessed") return items.filter((it) => !it.processed);
  if (status === "processed") return items.filter((it) => it.processed);
  return [...items];
}

export function sliceRows(
  items: readonly SourceItem[],
  {
    status = "all",
    page = 1,
    pageSize = DEFAULT_ROW_PAGE_SIZE,
  }: { status?: RowStatusFilter; page?: number; pageSize?: RowPageSize } = {},
): RowPage {
  const size = (ROW_PAGE_SIZES as readonly number[]).includes(pageSize)
    ? pageSize
    : DEFAULT_ROW_PAGE_SIZE;
  const filtered = filterRows(items, status);
  const total = filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const safePage = clampPage(page, pageCount);
  const startIndex = (safePage - 1) * size;
  return {
    rows: filtered.slice(startIndex, startIndex + size),
    total,
    page: safePage,
    pageCount,
    pageSize: size,
    start: total === 0 ? 0 : startIndex + 1,
    end: total === 0 ? 0 : Math.min(startIndex + size, total),
  };
}
