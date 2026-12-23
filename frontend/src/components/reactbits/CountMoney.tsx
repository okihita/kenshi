"use client";

import { formatIDR } from "@/lib/format";

/**
 * Money in a banking ledger must never display an intermediate, wrong figure.
 * React Bits <CountUp> is therefore not used for rupiah balances: this wrapper
 * renders the exact `formatIDR` string on first paint, in SSR, and in every
 * motion state. (Small, non-financial counts use <CountStat> in this folder.)
 */
export default function CountMoney({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  return <span className={className}>{formatIDR(value)}</span>;
}
