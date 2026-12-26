import { Icon } from "@/components/icons";
import { actorLabel } from "@/lib/labels";
import { cx } from "@/components/ui";

/**
 * Compact static tile distinguishing the three audit actors (Anda, Agen, Sistem).
 * Avoids upload/profile bloat until multi-user authentication exists.
 */
export function ActorAvatar({
  actor,
  size = "sm",
  className,
}: {
  actor: string;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const dim =
    size === "xs"
      ? "h-5 w-5 text-[9.5px]"
      : size === "md"
        ? "h-7 w-7 text-[11px]"
        : "h-6 w-6 text-[10px]";
  const iconDim = size === "xs" ? "h-3 w-3" : size === "md" ? "h-3.5 w-3.5" : "h-3 w-3";
  const label = actorLabel(actor);

  if (actor === "user") {
    return (
      <span
        aria-label={label}
        title={label}
        className={cx(
          "inline-flex shrink-0 items-center justify-center rounded-md bg-forest-deep text-paper",
          dim,
          className,
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={iconDim}
          aria-hidden="true"
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M5 20a7 7 0 0 1 14 0" />
        </svg>
      </span>
    );
  }

  if (actor === "agent") {
    return (
      <span
        aria-label={label}
        title={label}
        className={cx(
          "inline-flex shrink-0 items-center justify-center rounded-md border border-violet-line bg-violet-soft text-violet-ink",
          dim,
          className,
        )}
      >
        <Icon name="sparkles" className={iconDim} />
      </span>
    );
  }

  return (
    <span
      aria-label={label}
      title={label}
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-md border border-line-strong bg-paper-deep text-ink-soft",
        dim,
        className,
      )}
    >
      <Icon name="settings" className={iconDim} />
    </span>
  );
}
