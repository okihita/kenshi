import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ROW_PAGE_SIZE,
  ROW_PAGE_SIZES,
  filterRows,
  sliceRows,
} from "../src/lib/rows.ts";
import type { SourceItem } from "../src/lib/api.ts";

function makeRows(count: number): SourceItem[] {
  return Array.from({ length: count }, (_, i) => {
    // Newest first, like /api/source-items (id desc).
    const id = count - i;
    return {
      id,
      document_id: "DOC-0001",
      kind: "doc",
      date: "2026-12-05",
      description: `Baris ${id}`,
      amount: id * 1000,
      direction: "out" as const,
      raw: "raw",
      processed: id % 3 === 0,
    };
  });
}

test("sliceRows pages the newest rows 8 at a time with inclusive ranges", () => {
  const rows = makeRows(21);
  const first = sliceRows(rows);
  assert.equal(first.pageSize, DEFAULT_ROW_PAGE_SIZE);
  assert.equal(first.total, 21);
  assert.equal(first.page, 1);
  assert.equal(first.pageCount, 3);
  assert.equal(first.start, 1);
  assert.equal(first.end, 8);
  assert.equal(first.rows.length, 8);
  assert.equal(first.rows[0].id, 21);

  const second = sliceRows(rows, { page: 2 });
  assert.equal(second.page, 2);
  assert.equal(second.start, 9);
  assert.equal(second.end, 16);
  assert.equal(second.rows[0].id, 13);

  const last = sliceRows(rows, { page: 99 });
  assert.equal(last.page, 3);
  assert.equal(last.start, 17);
  assert.equal(last.end, 21);
  assert.equal(last.rows.length, 5);
});

test("sliceRows supports 16/32 per page and falls back on unknown sizes", () => {
  const rows = makeRows(40);
  const wide = sliceRows(rows, { pageSize: 16 });
  assert.equal(wide.pageCount, 3);
  assert.equal(wide.rows.length, 16);
  assert.equal(wide.end, 16);
  assert.deepEqual([...ROW_PAGE_SIZES], [8, 16, 32]);
  const fallback = sliceRows(rows, { pageSize: 99 as unknown as (typeof ROW_PAGE_SIZES)[number] });
  assert.equal(fallback.pageSize, DEFAULT_ROW_PAGE_SIZE);
});

test("row status filter narrows rows before pagination", () => {
  const rows = makeRows(12); // ids 12..1; processed when id % 3 === 0 → 9,6,3
  const unprocessed = filterRows(rows, "unprocessed");
  assert.equal(unprocessed.length, 8);
  const processed = filterRows(rows, "processed");
  assert.deepEqual(processed.map((r) => r.id), [12, 9, 6, 3]);
  assert.equal(filterRows(rows, "all").length, 12);

  const page = sliceRows(rows, { status: "processed", pageSize: 8 });
  assert.equal(page.total, 4);
  assert.equal(page.pageCount, 1);
  assert.equal(page.rows.length, 4);
  assert.equal(page.rows[0].processed, true);
});

test("empty row sets report 0/0 and one page", () => {
  const empty = sliceRows([], { status: "processed" });
  assert.equal(empty.total, 0);
  assert.equal(empty.page, 1);
  assert.equal(empty.pageCount, 1);
  assert.equal(empty.start, 0);
  assert.equal(empty.end, 0);
  assert.deepEqual(empty.rows, []);
});
