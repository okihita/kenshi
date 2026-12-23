"use client";

import { useEffect, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { toneBadge, toneDot, type Tone } from "@/lib/labels";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

// ------------------------------------------------------------------ Button
// Tactile keys: hard 1px border, inset top highlight, 1px press travel and a
// pressed-in shadow on :active. Eight-pixel radius, never a pill.

type ButtonVariant = "primary" | "accent" | "secondary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "bg-forest text-white border border-forest-deep/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_1px_1.5px_rgba(8,28,47,0.35)] hover:bg-[#173a5a] active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]",
  accent:
    "bg-lime text-[#1c1506] border border-[#a5833b] shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_1px_1.5px_rgba(110,82,20,0.35)] hover:bg-[#d3ad5b] active:shadow-[inset_0_1px_2px_rgba(80,60,10,0.4)]",
  secondary:
    "bg-card text-ink border border-line-strong shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(13,33,55,0.06)] hover:border-forest/40 hover:bg-[#fbfcfd] active:translate-y-px active:shadow-none",
  outline:
    "bg-transparent text-forest border border-forest/30 hover:border-forest/60 hover:bg-forest/[0.05] active:bg-forest/[0.08]",
  ghost:
    "bg-transparent text-ink-soft border border-transparent hover:bg-ink/[0.06] hover:text-ink active:bg-ink/[0.09]",
  danger:
    "bg-rust text-white border border-rust-ink/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_1px_1.5px_rgba(127,29,19,0.35)] hover:bg-[#962316] active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-8 px-2.5 text-[12px] gap-1.5 rounded-lg",
  md: "h-9 px-3.5 text-[13px] gap-1.5 rounded-lg",
  lg: "h-11 px-4 text-[14px] gap-2 rounded-lg",
};

const buttonBase =
  "inline-flex select-none cursor-pointer items-center justify-center whitespace-nowrap font-medium leading-none transition-[background-color,border-color,box-shadow,color,transform] duration-100 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none disabled:active:translate-y-0";

/** Same look as <Button>, for links styled as buttons. */
export function buttonStyles(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string): string {
  return cx(buttonBase, buttonVariants[variant], buttonSizes[size], className);
}

export function Button({
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  loading = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled ?? loading}
      className={buttonStyles(variant, size, className)}
      {...rest}
    >
      {loading ? (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/25 border-t-current" />
      ) : icon ? (
        <Icon name={icon} className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />
      ) : null}
      {children}
      {iconRight && !loading ? <Icon name={iconRight} className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} /> : null}
    </button>
  );
}

// -------------------------------------------------------------------- Card

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx("rounded-2xl border border-line bg-card shadow-[0_1px_2px_rgba(13,33,55,0.04)]", className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function Kicker({ children, className }: { children: ReactNode; className?: string }) {
  // Let callers override the default muted colour reliably while still honouring
  // size-only overrides such as text-[10px].
  const hasColor = (className ?? "")
    .split(/\s+/)
    .some((t) => t.startsWith("text-") && !t.startsWith("text-["));
  return (
    <span
      className={cx(
        "font-mono text-[10.5px] font-medium tracking-[0.02em]",
        !hasColor && "text-muted",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SectionTitle({
  children,
  aside,
  className,
}: {
  children: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex items-center justify-between gap-3", className)}>
      <h2 className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{children}</h2>
      {aside ? <div className="flex shrink-0 items-center gap-2 text-[12px] text-muted">{aside}</div> : null}
    </div>
  );
}

// ------------------------------------------------------------------- Badge

export function Badge({
  tone = "neutral",
  icon,
  dot = false,
  className,
  children,
}: {
  tone?: Tone;
  icon?: IconName;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[5px] border px-1.5 py-0.5 text-[11px] font-medium leading-4",
        toneBadge[tone],
        className,
      )}
    >
      {dot ? <span className={cx("h-1.5 w-1.5 rounded-full", toneDot[tone])} /> : null}
      {icon ? <Icon name={icon} className="h-3 w-3" strokeWidth={1.9} /> : null}
      {children}
    </span>
  );
}

export function ConfidenceTag({ value, className }: { value: number; className?: string }) {
  const pct = Math.round(value * 100);
  const tone: Tone = value >= 0.9 ? "mint" : value >= 0.75 ? "amber" : "rust";
  return (
    <span
      className={cx(
        "tnum inline-flex items-center gap-1.5 whitespace-nowrap rounded-[5px] border px-1.5 py-0.5 font-mono text-[11px] font-medium leading-4",
        toneBadge[tone],
        className,
      )}
    >
      <span className={cx("h-1.5 w-1.5 rounded-full", toneDot[tone])} />
      {pct}% yakin
    </span>
  );
}

export function ConfidenceRing({
  value,
  size = 58,
  stroke = 4,
  showLabel = true,
}: {
  value: number;
  size?: number;
  stroke?: number;
  showLabel?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  const color = value >= 0.9 ? "#157a5e" : value >= 0.75 ? "#b3701a" : "#b02a1c";
  // Ring stroke keeps the semantic hue; the number uses the darker ink for AA contrast.
  const textColor = value >= 0.9 ? "#0c5741" : value >= 0.75 ? "#74490d" : "#7f1d13";
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8ed" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
        />
      </svg>
      {showLabel ? (
        <span
          className="tnum absolute font-mono font-semibold"
          style={{ color: textColor, fontSize: Math.max(10, Math.round(size * 0.22)) }}
        >
          {pct}%
        </span>
      ) : null}
    </div>
  );
}

export function IconTile({
  icon,
  tone = "neutral",
  className,
}: {
  icon: IconName;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
        toneBadge[tone],
        className,
      )}
    >
      <Icon name={icon} className="h-3.5 w-3.5" />
    </span>
  );
}

export function Dot({ tone = "mint", pulse = false }: { tone?: Tone; pulse?: boolean }) {
  return (
    <span className={cx("inline-block h-1.5 w-1.5 rounded-full", toneDot[tone], pulse && "animate-pulse-soft")} />
  );
}

// -------------------------------------------------------------- PageHeader

export function PageHeader({
  title,
  description,
  actions,
  meta,
  children,
}: {
  /** @deprecated eyebrow labels are no longer rendered; pass context in `description` instead. */
  kicker?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 max-w-3xl">
        <h1 className="text-[24px] font-semibold leading-[1.15] tracking-[-0.015em] text-ink sm:text-[27px]">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-muted">{description}</p>
        ) : null}
        {children}
      </div>
      {meta || actions ? (
        <div className="flex shrink-0 flex-col gap-3 lg:items-end">
          {meta ? (
            <div className="self-end text-right text-[11.5px] leading-snug text-muted sm:text-[12px] lg:self-auto">
              {meta}
            </div>
          ) : null}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
    </header>
  );
}

// ------------------------------------------------------------ Loading/Empty

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton rounded-lg", className)} />;
}

export function LoadingBlock({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line bg-card px-4 py-3 text-[13px] text-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-forest/25 border-t-forest" />
      {label ?? "Memuat…"}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-rust-line bg-rust-soft px-4 py-3 text-[13px] text-rust-ink">
      <Icon name="alert" className="mt-0.5 h-4 w-4" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Ada yang tidak beres</p>
        <p className="mt-0.5 leading-relaxed opacity-90">{message}</p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 cursor-pointer rounded-md border border-rust/30 bg-white/60 px-2.5 py-1 text-[12px] font-medium transition hover:bg-white active:translate-y-px"
        >
          Coba lagi
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon = "inbox",
  title,
  description,
  action,
  className,
}: {
  icon?: IconName;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-paper text-forest">
        <Icon name={icon} className="h-4 w-4" />
      </span>
      <p className="mt-3.5 text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{title}</p>
      {description ? <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

// -------------------------------------------------------------- Segmented
// Page-level tabs as familiar software tabs: a 2px bottom rule, no sliding pill.

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; count?: number }>;
  className?: string;
}) {
  return (
    <div
      className={cx("flex max-w-full flex-wrap items-end gap-x-5 border-b border-line", className)}
      role="tablist"
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cx(
              "-mb-px inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-0.5 pb-2 text-[13px] font-medium transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
              active ? "border-forest text-ink" : "border-transparent text-muted hover:border-line-strong hover:text-ink",
            )}
          >
            {o.label}
            {typeof o.count === "number" ? (
              <span
                className={cx(
                  "tnum rounded-[4px] px-1.5 py-px font-mono text-[10.5px] leading-4",
                  active ? "bg-forest text-white" : "bg-paper-deep text-ink-soft",
                )}
              >
                {o.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------ Modal/Drawer

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Tutup"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default animate-fade-in bg-ink/45"
      />
      <div
        className={cx(
          "relative max-h-[92vh] w-full animate-fade-in overflow-hidden rounded-xl border border-line-strong bg-card shadow-[0_18px_50px_-20px_rgba(8,28,47,0.45)]",
          width,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold leading-snug tracking-[-0.01em] text-ink">{title}</h2>
            {subtitle ? <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="cursor-pointer rounded-md border border-line bg-card p-1.5 text-ink-soft transition hover:bg-paper active:translate-y-px"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[68vh] overflow-y-auto px-5 py-5">{children}</div>
        {footer ? (
          <div className="flex flex-col-reverse gap-2 border-t border-line bg-paper/60 px-5 py-3.5 sm:flex-row sm:justify-end">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Tutup"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default animate-fade-in bg-ink/40"
      />
      <aside className="absolute right-0 top-0 flex h-full w-full animate-fade-in flex-col border-l border-line-strong bg-card shadow-[-12px_0_36px_-18px_rgba(8,28,47,0.35)] sm:w-[540px]">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <Kicker>{subtitle ?? "Rincian jurnal"}</Kicker>
            <h2 className="mt-1.5 text-[19px] font-semibold leading-snug tracking-[-0.01em] text-ink">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="cursor-pointer rounded-md border border-line bg-card p-1.5 text-ink-soft transition hover:bg-paper active:translate-y-px"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-paper/60 px-5 py-3.5 sm:px-6">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- Text bits

export function Divider({ className }: { className?: string }) {
  return <hr className={cx("border-0 border-t border-line", className)} />;
}
