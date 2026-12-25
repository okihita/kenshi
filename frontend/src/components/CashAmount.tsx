import { getCashEffect } from "@/lib/cash-effect";
import { formatIDR } from "@/lib/format";
import { cx } from "@/components/ui";
import type { Journal } from "@/lib/api";

/**
 * Renders a journal amount with restrained cash-direction cues only when
 * cash/bank lines (1-10xx/1-11xx) are touched. Non-cash accruals stay neutral.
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

  if (effect?.exact && effect.kind === "in") {
    return (
      <span className={cx("tnum whitespace-nowrap text-mint-ink", className)}>
        +{formatIDR(journal.amount)}
      </span>
    );
  }
  if (effect?.exact && effect.kind === "out") {
    return (
      <span className={cx("tnum whitespace-nowrap text-clay-ink", className)}>
        -{formatIDR(journal.amount)}
      </span>
    );
  }

  return (
    <span className={cx("inline-flex flex-col", align === "right" ? "items-end" : "items-start")}>
      <span className={cx("tnum whitespace-nowrap text-ink", className)}>{formatIDR(journal.amount)}</span>
      {effect?.kind === "transfer" ? (
        <span className="mt-0.5 whitespace-nowrap text-[10.5px] font-normal text-muted">Mutasi kas</span>
      ) : effect ? (
        <span
          className={cx(
            "tnum mt-0.5 whitespace-nowrap text-[10.5px] font-medium",
            effect.kind === "in" ? "text-mint-ink" : "text-clay-ink",
          )}
        >
          Kas {effect.kind === "in" ? "+" : "-"}
          {formatIDR(effect.amount)}
        </span>
      ) : null}
    </span>
  );
}
