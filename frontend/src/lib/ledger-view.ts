// Pure sorting helpers for the Buku besar ledger table.

import type { LedgerRow } from "./api";

export type LedgerSortKey = "date" | "journal" | "description" | "account" | "debit" | "credit";
export type LedgerSortDirection = "asc" | "desc";

export interface LedgerSort {
  key: LedgerSortKey | null;
  dir: LedgerSortDirection;
}

export const LEDGER_DEFAULT_SORT: LedgerSort = { key: null, dir: "asc" };

/** First-click direction: money/date columns feel natural newest/largest first. */
export function defaultLedgerSortDirection(key: LedgerSortKey): LedgerSortDirection {
  return key === "date" || key === "debit" || key === "credit" ? "desc" : "asc";
}

/** Returns a sorted copy; `key: null` keeps the API order untouched. Ties keep API order. */
export function sortLedgerRows(rows: readonly LedgerRow[], sort: LedgerSort): LedgerRow[] {
  if (!sort.key) return [...rows];
  const key = sort.key;
  const factor = sort.dir === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      let cmp: number;
      switch (key) {
        case "date":
          cmp = a.row.date.localeCompare(b.row.date);
          break;
        case "journal":
          cmp = a.row.journal_id.localeCompare(b.row.journal_id, undefined, { numeric: true });
          break;
        case "description":
          cmp = a.row.description.localeCompare(b.row.description, "id", { sensitivity: "base" });
          break;
        case "account":
          cmp = `${a.row.account_code} ${a.row.account_name}`.localeCompare(
            `${b.row.account_code} ${b.row.account_name}`,
            "id",
            { sensitivity: "base" },
          );
          break;
        case "debit":
          cmp = a.row.debit - b.row.debit;
          break;
        case "credit":
          cmp = a.row.credit - b.row.credit;
          break;
      }
      return cmp === 0 ? a.index - b.index : cmp * factor;
    })
    .map(({ row }) => row);
}
