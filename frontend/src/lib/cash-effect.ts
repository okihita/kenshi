import type { Journal } from "./api";

export type CashEffect =
  | {
      kind: "in" | "out";
      amount: number;
      exact: boolean;
      flow: "operating" | "financing";
      label?: string;
    }
  | { kind: "transfer"; amount: 0; exact: false; flow: "transfer"; label: string };

/** Matches backend/internal/ledger IsCashOrBankCode (1-10xx cash, 1-11xx bank). */
export function isCashOrBankCode(code: string): boolean {
  return code.startsWith("1-10") || code.startsWith("1-11");
}

function isLoanCode(code: string): boolean {
  return code.startsWith("2-30");
}

function isEquityCode(code: string): boolean {
  return code.startsWith("3-10");
}

function isOwnerDrawCode(code: string): boolean {
  return code.startsWith("3-20");
}

function isFinancingCode(code: string): boolean {
  return isLoanCode(code) || isEquityCode(code) || isOwnerDrawCode(code);
}

function classifyFinancingLabel(codes: string[], dir: "in" | "out"): string {
  const allLoan = codes.every(isLoanCode);
  if (allLoan) return dir === "in" ? "Pinjaman" : "Cicilan pokok";
  const allEquity = codes.every(isEquityCode);
  if (allEquity) return dir === "in" ? "Modal" : "Pengembalian modal";
  const allDraw = codes.every(isOwnerDrawCode);
  if (allDraw) return dir === "out" ? "Prive" : "Pendanaan";
  return "Pendanaan";
}

/**
 * Computes the net cash/bank effect of a journal and distinguishes
 * operating cash flow from financing (loans, owner equity, draws).
 * Returns null for non-cash accruals so callers render them neutrally.
 */
export function getCashEffect(journal: Pick<Journal, "lines" | "amount">): CashEffect | null {
  const lines = journal.lines ?? [];
  let touchesCash = false;
  let net = 0;
  const counterCodes: string[] = [];

  for (const line of lines) {
    if (isCashOrBankCode(line.account_code)) {
      touchesCash = true;
      net += line.debit - line.credit;
    } else if (line.debit !== 0 || line.credit !== 0) {
      counterCodes.push(line.account_code);
    }
  }

  if (!touchesCash) return null;
  if (net === 0) return { kind: "transfer", amount: 0, exact: false, flow: "transfer", label: "Mutasi kas" };

  const kind: "in" | "out" = net > 0 ? "in" : "out";
  const abs = Math.abs(net);
  const allFinancing = counterCodes.length > 0 && counterCodes.every(isFinancingCode);

  if (allFinancing) {
    return {
      kind,
      amount: abs,
      exact: abs === journal.amount,
      flow: "financing",
      label: classifyFinancingLabel(counterCodes, kind),
    };
  }

  return {
    kind,
    amount: abs,
    exact: abs === journal.amount,
    flow: "operating",
  };
}
