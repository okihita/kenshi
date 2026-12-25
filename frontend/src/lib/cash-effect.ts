import type { Journal } from "./api";

export type CashEffect =
  | { kind: "in" | "out"; amount: number; exact: boolean }
  | { kind: "transfer"; amount: 0; exact: false };

/** Matches backend/internal/ledger IsCashOrBankCode (1-10xx cash, 1-11xx bank). */
export function isCashOrBankCode(code: string): boolean {
  return code.startsWith("1-10") || code.startsWith("1-11");
}

/**
 * Computes the net cash/bank effect of a journal.
 * Returns null for non-cash accruals so callers render them neutrally.
 */
export function getCashEffect(journal: Pick<Journal, "lines" | "amount">): CashEffect | null {
  const lines = journal.lines ?? [];
  let touchesCash = false;
  let net = 0;
  for (const line of lines) {
    if (!isCashOrBankCode(line.account_code)) continue;
    touchesCash = true;
    net += line.debit - line.credit;
  }
  if (!touchesCash) return null;
  if (net === 0) return { kind: "transfer", amount: 0, exact: false };
  const abs = Math.abs(net);
  return {
    kind: net > 0 ? "in" : "out",
    amount: abs,
    exact: abs === journal.amount,
  };
}
