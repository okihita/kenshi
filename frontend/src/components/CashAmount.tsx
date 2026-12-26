import { getCashEffect } from "@/lib/cash-effect";
import { formatIDR } from "@/lib/format";
import { cx } from "@/components/ui";
import type { Journal } from "@/lib/api";

function amountTone(flow: "operating" | "financing", kind: "in" | "out"): string {
  if (flow === "financing") return "text-sky-ink";
  return kind === "in" ? "text-mint-ink" : "text-clay-ink";
}

/**
 * Renders a journal amount with restrained cash-direction cues only when
 * cash/bank lines (1-10xx/1-11xx) are touched:
 * - Operating inflow/outflow: emerald (+, text-mint-ink) vs terracotta (-, text-clay-ink)
 * - Financing (loans, capital, draws): slate blue (text-sky-ink) with sign + label
 * - Transfers & non-cash accruals: neutral ink
 */
export function CashAmount({
  journal,
  className,
  align = "right",
}: {
  journal: Pick<Journal, "lines" | "amount">;
  className?: string;
  align?: "left" | "right";
}) {
  const effect = getCashEffect(journal);

  if (effect && effect.kind !== "transfer" && effect.exact) {
    const sign = effect.kind === "in" ? "+" : "-";
    const tone = amountTone(effect.flow, effect.kind);
    if (effect.label) {
      return (
        <span className={cx("inline-flex flex-col", align === "right" ? "items-end" : "items-start")}>
          <span className={cx("tnum whitespace-nowrap", tone, className)}>
            {sign}
            {formatIDR(journal.amount)}
          </span>
          <span className="mt-0.5 whitespace-nowrap text-[10.5px] font-medium text-sky-ink/85">
            {effect.label}
          </span>
        </span>
      );
    }
    return (
      <span className={cx("tnum whitespace-nowrap", tone, className)}>
        {sign}
        {formatIDR(journal.amount)}
      </span>
    );
  }

  return (
    <span className={cx("inline-flex flex-col", align === "right" ? "items-end" : "items-start")}>
      <span className={cx("tnum whitespace-nowrap text-ink", className)}>{formatIDR(journal.amount)}</span>
      {effect?.kind === "transfer" ? (
        <span className="mt-0.5 whitespace-nowrap text-[10.5px] font-normal text-muted">{effect.label}</span>
      ) : effect ? (
        <span className={cx("tnum mt-0.5 whitespace-nowrap text-[10.5px] font-medium", amountTone(effect.flow, effect.kind))}>
          {effect.label ? `${effect.label} ` : "Kas "}
          {effect.kind === "in" ? "+" : "-"}
          {formatIDR(effect.amount)}
        </span>
      ) : null}
    </span>
  );
}
