import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_DOC_PAGE_SIZE,
  DOC_SORT_LABELS,
  DOC_SORTS,
  documentKinds,
  filterAndSortDocuments,
  sliceDocuments,
} from "../src/lib/documents.ts";
import { clampPage, paginationItems } from "../src/lib/pagination.ts";
import type { Document } from "../src/lib/api.ts";

const doc = (id: string, kind: string, filename: string, uploaded_at: string, item_count = 1): Document => ({
  id,
  kind,
  filename,
  uploaded_at,
  item_count,
});

const DOCS: Document[] = [
  doc("DOC-0001", "bank_statement", "mutasi-bca-okt-2026.csv", "2026-10-31T10:00:00.000Z", 30),
  doc("DOC-0002", "invoice", "invoice-biji-kopi-okt.txt", "2026-10-31T11:00:00.000Z", 1),
  doc("DOC-0003", "sales_invoice", "faktur-kopi-kantor-okt.txt", "2026-10-31T12:00:00.000Z", 1),
  doc("DOC-0004", "bank_statement", "mutasi-bca-nov-2026.csv", "2026-11-30T10:00:00.000Z", 32),
  doc("DOC-0005", "invoice", "invoice-susu-nov.txt", "2026-11-30T11:00:00.000Z", 1),
  doc("DOC-0006", "sales_invoice", "faktur-kopi-kantor-nov.txt", "2026-11-30T12:00:00.000Z", 1),
  doc("DOC-0007", "invoice", "tagihan-kemas-nusantara.txt", "2026-12-05T09:00:00.000Z", 1),
  doc("DOC-0008", "bank_statement", "mutasi-bca-des-2026.csv", "2026-12-12T09:00:00.000Z", 4),
];

test("document kinds are counted and ordered by Indonesian label", () => {
  assert.deepEqual(documentKinds(DOCS), [
    { kind: "sales_invoice", label: "Faktur penjualan", count: 2 },
    { kind: "bank_statement", label: "Mutasi bank", count: 3 },
    { kind: "invoice", label: "Tagihan vendor", count: 3 },
  ]);
  assert.deepEqual(documentKinds([]), []);
});

test("document search matches filename, id and kind label with all tokens", () => {
  const names = (query: string, kind = "all") =>
    filterAndSortDocuments(DOCS, { query, kind }).map((d) => d.id);
  assert.deepEqual(names("kantor"), ["DOC-0006", "DOC-0003"]);
  assert.deepEqual(names("KANTOR nov"), ["DOC-0006"]);
  assert.deepEqual(names("doc-0005"), ["DOC-0005"]);
  assert.deepEqual(names("tagihan"), ["DOC-0007", "DOC-0005", "DOC-0002"]);
  assert.deepEqual(names("kemas"), ["DOC-0007"]);
  assert.deepEqual(names("mutasi", "bank_statement"), ["DOC-0008", "DOC-0004", "DOC-0001"]);
  assert.deepEqual(names("mutasi", "invoice"), []);
  assert.deepEqual(names("tidak-ada"), []);
  assert.deepEqual(names("   "), ["DOC-0008", "DOC-0007", "DOC-0006", "DOC-0005", "DOC-0004", "DOC-0003", "DOC-0002", "DOC-0001"]);
  // never mutates the input
  assert.equal(DOCS[0].id, "DOC-0001");
});

test("document sorts cover newest, oldest and name without mutating input", () => {
  const ids = (sort: (typeof DOC_SORTS)[number]) =>
    filterAndSortDocuments(DOCS, { sort }).map((d) => d.id);
  assert.deepEqual(ids("newest"), ["DOC-0008", "DOC-0007", "DOC-0006", "DOC-0005", "DOC-0004", "DOC-0003", "DOC-0002", "DOC-0001"]);
  assert.deepEqual(ids("oldest"), ["DOC-0001", "DOC-0002", "DOC-0003", "DOC-0004", "DOC-0005", "DOC-0006", "DOC-0007", "DOC-0008"]);
  assert.deepEqual(ids("name"), ["DOC-0006", "DOC-0003", "DOC-0002", "DOC-0005", "DOC-0008", "DOC-0004", "DOC-0001", "DOC-0007"]);
  assert.equal(DOC_SORT_LABELS.name, "Nama A–Z");
});

test("sliceDocuments paginates, reports ranges and clamps out-of-range pages", () => {
  assert.equal(DEFAULT_DOC_PAGE_SIZE, 6);
  const page1 = sliceDocuments(DOCS, { page: 1, pageSize: 6 });
  assert.equal(page1.page, 1);
  assert.equal(page1.pageCount, 2);
  assert.equal(page1.total, 8);
  assert.deepEqual([page1.start, page1.end], [1, 6]);
  assert.equal(page1.items.length, 6);

  const page2 = sliceDocuments(DOCS, { page: 2, pageSize: 6 });
  assert.deepEqual([page2.page, page2.start, page2.end], [2, 7, 8]);
  assert.deepEqual(page2.items.map((d) => d.id), ["DOC-0002", "DOC-0001"]);

  const clamped = sliceDocuments(DOCS, { page: 99, pageSize: 6 });
  assert.deepEqual([clamped.page, clamped.pageCount, clamped.start, clamped.end], [2, 2, 7, 8]);

  const filtered = sliceDocuments(DOCS, { query: "faktur", page: 3, pageSize: 6 });
  assert.deepEqual([filtered.total, filtered.page, filtered.pageCount, filtered.start, filtered.end], [2, 1, 1, 1,2]);
  assert.deepEqual(filtered.items.map((d) => d.id), ["DOC-0006", "DOC-0003"]);

  const empty = sliceDocuments(DOCS, { query: "tidak-ada", page: 2, pageSize: 12 });
  assert.deepEqual([empty.total, empty.page, empty.pageCount, empty.pageSize, empty.start, empty.end], [0, 1, 1, 12, 0, 0]);
  assert.deepEqual(empty.items, []);
});

test("paginationItems shows all pages up to seven and ellipses beyond", () => {
  assert.deepEqual(paginationItems(1, 1), [1]);
  assert.deepEqual(paginationItems(3, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(paginationItems(1, 12), [1, 2, 3, 4, "ellipsis", 12]);
  assert.deepEqual(paginationItems(4, 12), [1, 2, 3, 4, 5, "ellipsis", 12]);
  assert.deepEqual(paginationItems(6, 12), [1, "ellipsis", 5, 6, 7, "ellipsis", 12]);
  assert.deepEqual(paginationItems(9, 12), [1, "ellipsis", 8, 9, 10, 11, 12]);
  assert.deepEqual(paginationItems(12, 12), [1, "ellipsis", 9, 10, 11, 12]);
  assert.equal(paginationItems(99, 12).at(-1), 12);
  assert.equal(clampPage(0, 5), 1);
  assert.equal(clampPage(9, 5), 5);
  assert.equal(clampPage(Number.NaN, 5), 1);
  assert.equal(clampPage(2, 0), 1);
});
