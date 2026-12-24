import test from "node:test";
import assert from "node:assert/strict";
import {
  LEDGER_DEFAULT_SORT,
  defaultLedgerSortDirection,
  sortLedgerRows,
} from "../src/lib/ledger-view.ts";
import type { LedgerRow } from "../src/lib/api.ts";

const ROWS: LedgerRow[] = [
  {
    id: 1,
    journal_id: "JR-0010",
    date: "2026-11-05",
    description: "SETTLEMENT GOFOOD",
    account_code: "1-1000",
    account_name: "Bank BCA",
    debit: 4_500_000,
    credit: 0,
    posted_at: "2026-11-05T09:00:00+07:00",
  },
  {
    id: 2,
    journal_id: "JR-0002",
    date: "2026-11-09",
    description: "SEWA RUKO",
    account_code: "6-1300",
    account_name: "Sewa",
    debit: 0,
    credit: 7_500_000,
    posted_at: "2026-11-09T09:00:00+07:00",
  },
  {
    id: 3,
    journal_id: "JR-0002",
    date: "2026-11-09",
    description: "SEWA RUKO",
    account_code: "1-1000",
    account_name: "Bank BCA",
    debit: 0,
    credit: 7_500_000,
    posted_at: "2026-11-09T09:00:01+07:00",
  },
  {
    id: 4,
    journal_id: "JR-0012",
    date: "2026-11-02",
    description: "PAKET KOPI KANTOR",
    account_code: "4-1000",
    account_name: "Penjualan",
    debit: 0,
    credit: 27_500_000,
    posted_at: "2026-11-02T09:00:00+07:00",
  },
];

test("default LEDGER sort preserves API order and copies the rows", () => {
  assert.deepEqual(LEDGER_DEFAULT_SORT, { key: null, dir: "asc" });
  const original = [...ROWS];
  const sorted = sortLedgerRows(ROWS, LEDGER_DEFAULT_SORT);
  assert.deepEqual(sorted.map((r) => r.id), [1, 2, 3, 4]);
  assert.notEqual(sorted, ROWS);
  assert.deepEqual(ROWS, original);
  assert.equal(defaultLedgerSortDirection("date"), "desc");
  assert.equal(defaultLedgerSortDirection("debit"), "desc");
  assert.equal(defaultLedgerSortDirection("credit"), "desc");
  assert.equal(defaultLedgerSortDirection("journal"), "asc");
  assert.equal(defaultLedgerSortDirection("description"), "asc");
  assert.equal(defaultLedgerSortDirection("account"), "asc");
});

test("sortLedgerRows handles money, dates, journal numbers and stable ties", () => {
  assert.deepEqual(
    sortLedgerRows(ROWS, { key: "debit", dir: "desc" }).map((r) => r.id),
    [1, 2, 3, 4],
  );
  assert.deepEqual(
    sortLedgerRows(ROWS, { key: "credit", dir: "desc" }).map((r) => r.id),
    [4, 2, 3, 1],
  );
  assert.deepEqual(
    sortLedgerRows(ROWS, { key: "credit", dir: "asc" }).map((r) => r.id),
    [1, 2, 3, 4],
  );
  assert.deepEqual(
    sortLedgerRows(ROWS, { key: "date", dir: "asc" }).map((r) => r.id),
    [4, 1, 2, 3],
  );
  assert.deepEqual(
    sortLedgerRows(ROWS, { key: "journal", dir: "asc" }).map((r) => r.id),
    [2, 3, 1, 4],
  );
  assert.deepEqual(
    sortLedgerRows(ROWS, { key: "description", dir: "asc" }).map((r) => r.id),
    [4, 1, 2, 3],
  );
  assert.deepEqual(
    sortLedgerRows(ROWS, { key: "account", dir: "asc" }).map((r) => r.id),
    [1, 3, 4, 2],
  );
  // Tie on date/journal/credit keeps the original API order even when descending.
  assert.deepEqual(
    sortLedgerRows(ROWS, { key: "credit", dir: "desc" }).map((r) => r.id),
    [4, 2, 3, 1],
  );
});
