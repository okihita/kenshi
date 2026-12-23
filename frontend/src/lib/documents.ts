// Document library search, filtering, sorting and pagination (pure, unit-tested).
// Client-side over the /api/documents array so it behaves identically in mock
// mode and against the Go API (both return the full { documents } list).

import type { Document } from "./api";
import { kindLabel } from "./labels";
import { clampPage } from "./pagination";

export const DOC_PAGE_SIZES = [6, 12, 24] as const;
export type DocPageSize = (typeof DOC_PAGE_SIZES)[number];
export const DEFAULT_DOC_PAGE_SIZE: DocPageSize = 6;

export const DOC_SORTS = ["newest", "oldest", "name"] as const;
export type DocSort = (typeof DOC_SORTS)[number];
export const DEFAULT_DOC_SORT: DocSort = "newest";
export const DOC_SORT_LABELS: Record<DocSort, string> = {
  newest: "Terbaru",
  oldest: "Terlama",
  name: "Nama A–Z",
};

export interface DocKindOption {
  kind: string;
  label: string;
  count: number;
}

/** Kinds present in the loaded documents, with counts, ordered by label. */
export function documentKinds(documents: readonly Document[]): DocKindOption[] {
  const counts = new Map<string, number>();
  for (const doc of documents) counts.set(doc.kind, (counts.get(doc.kind) ?? 0) + 1);
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, label: kindLabel(kind), count }))
    .sort((a, b) => a.label.localeCompare(b.label, "id"));
}

export interface DocumentLibraryQuery {
  query?: string;
  /** "all" (or empty) means no kind filter. */
  kind?: string;
  sort?: DocSort;
}

/**
 * Filter by kind and search tokens (each token must appear in filename, id or
 * the Indonesian kind label), then sort. Never mutates the input array.
 */
export function filterAndSortDocuments(
  documents: readonly Document[],
  { query = "", kind = "all", sort = DEFAULT_DOC_SORT }: DocumentLibraryQuery = {},
): Document[] {
  const tokens = query
    .trim()
    .toLocaleLowerCase("id-ID")
    .split(/\s+/)
    .filter(Boolean);
  const kindFilter = kind && kind !== "all" ? kind : "";
  const filtered = documents.filter((doc) => {
    if (kindFilter && doc.kind !== kindFilter) return false;
    if (tokens.length === 0) return true;
    const haystack = `${doc.filename} ${doc.id} ${kindLabel(doc.kind)}`.toLocaleLowerCase("id-ID");
    return tokens.every((token) => haystack.includes(token));
  });

  return filtered.sort((a, b) => {
    if (sort === "oldest") {
      return a.uploaded_at.localeCompare(b.uploaded_at) || a.id.localeCompare(b.id);
    }
    if (sort === "name") {
      return (
        a.filename.localeCompare(b.filename, "id", { sensitivity: "base", numeric: true }) ||
        a.id.localeCompare(b.id)
      );
    }
    return b.uploaded_at.localeCompare(a.uploaded_at) || b.id.localeCompare(a.id);
  });
}

export interface DocumentLibraryPage {
  items: Document[];
  /** Number of documents after search / kind filtering. */
  total: number;
  /** Clamped 1-based page actually shown. */
  page: number;
  pageCount: number;
  pageSize: DocPageSize;
  /** 1-based inclusive range within the filtered documents; 0/0 when empty. */
  start: number;
  end: number;
}

export function sliceDocuments(
  documents: readonly Document[],
  {
    page = 1,
    pageSize = DEFAULT_DOC_PAGE_SIZE,
    ...query
  }: DocumentLibraryQuery & { page?: number; pageSize?: DocPageSize },
): DocumentLibraryPage {
  const size = (DOC_PAGE_SIZES as readonly number[]).includes(pageSize) ? pageSize : DEFAULT_DOC_PAGE_SIZE;
  const filtered = filterAndSortDocuments(documents, query);
  const total = filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const safePage = clampPage(page, pageCount);
  const startIndex = (safePage - 1) * size;
  const items = filtered.slice(startIndex, startIndex + size);
  return {
    items,
    total,
    page: safePage,
    pageCount,
    pageSize: size,
    start: total === 0 ? 0 : startIndex + 1,
    end: total === 0 ? 0 : Math.min(startIndex + size, total),
  };
}
