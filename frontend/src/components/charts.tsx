"use client";

import { useId, useState } from "react";

export interface DayDatum {
  date: string;
  day: number;
  revenue: number;
  cogs: number;
  opex: number;
  net_profit: number;
}

export interface MonthDatum {
  month: string;
  label: string;
  revenue: number;
  cogs: number;
  opex: number;
  net_profit: number;
  gross_margin: number;
}

const FOREST = "#0f2c46";
const COST = "#c9b48c";
const MINT = "#157a5e";

function compactRp(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000_000) return `${(n / 1_000_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} M`;
  if (a >= 1_000_000) return `${Math.round(n / 1_000_000)} jt`;
  if (a >= 1_000) return `${Math.round(n / 1_000)} rb`;
  return String(n);
}

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(value));
  const norm = value / mag;
  const nice = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return nice * mag;
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Tiny area sparkline that stretches to its container. */
export function Sparkline({
  values,
  stroke = FOREST,
  fill,
  height = 40,
  className,
}: {
  values: number[];
  stroke?: string;
  fill?: string;
  height?: number;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (values.length < 2) return <div style={{ height }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => ({
    x: (i / (values.length - 1)) * 100,
    y: 3 + (1 - (v - min) / span) * (height - 8),
  }));
  const line = smoothPath(pts);
  const area = `${line} L 100 ${height} L 0 ${height} Z`;
  return (
    <svg
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      className={`w-full ${className ?? ""}`}
      style={{ height }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={fill ?? stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={fill ?? stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${uid})`} />
      <path d={line} fill="none" stroke={stroke} strokeWidth={1.7} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

/** Tiny column strip (e.g. margin by month). */
export function MiniBars({
  values,
  highlightLast = true,
  tone = "forest",
  className,
}: {
  values: number[];
  highlightLast?: boolean;
  tone?: "forest" | "lime";
  className?: string;
}) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return (
    <div className={`flex h-9 items-end gap-1 ${className ?? ""}`} aria-hidden="true">
      {values.map((v, i) => {
        const pct = 34 + ((v - min) / span) * 66;
        const last = i === values.length - 1;
        return (
          <span
            key={i}
            className={`w-full flex-1 rounded-t-[3px] ${
              last && highlightLast ? (tone === "lime" ? "bg-lime" : "bg-forest") : "bg-forest/20"
            }`}
            style={{ height: `${pct}%` }}
          />
        );
      })}
    </div>
  );
}

function MonthDetail({ datum: d, cost }: { datum: MonthDatum; cost: number }) {
  return (
    <>
      <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">{d.label}</p>
      <div className="mt-2 space-y-1.5 text-[12px]">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-ink-soft">
            <span className="h-2 w-2 rounded-[2px] bg-mint-ink" />
            Pendapatan
          </span>
          <span className="tnum font-medium">Rp{(d.revenue / 1_000_000).toLocaleString("id-ID")} jt</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-ink-soft">
            <span className="h-2 w-2 rounded-[2px] bg-clay" />
            Beban
          </span>
          <span className="tnum font-medium">Rp{(cost / 1_000_000).toLocaleString("id-ID")} jt</span>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-1.5">
          <span className="text-ink-soft">Laba bersih</span>
          <span className="tnum font-semibold text-forest">
            Rp{(d.net_profit / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt
          </span>
        </div>
      </div>
    </>
  );
}

/**
 * Grouped monthly bars: revenue vs total cost. Pure CSS layout (flex columns
 * with percentage heights) so it needs no DOM measuring and renders on the
 * very first paint — including SSR, headless browsers and resized windows.
 * Each month is a real button so keyboard focus, touch taps and mouse hover
 * all reveal the same detail (tooltip on desktop, inline panel on mobile).
 */
export function MonthlyBarsChart({ data, height = 270 }: { data: MonthDatum[]; height?: number }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const active = hovered ?? pinned;

  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-2xl border border-dashed border-line-strong text-sm text-muted"
        style={{ height }}
      >
        Belum ada bulan yang diposting.
      </div>
    );
  }

  const values = data.flatMap((d) => [d.revenue, d.cogs + d.opex]);
  const yMax = niceMax(Math.max(...values));
  const plotH = height - 26;
  const monthShort = (m: string) => m.split(" ")[0];
  const tickValues = [0, 0.25, 0.5, 0.75, 1];
  const activeDatum = active !== null ? data[active] : null;
  const rupiahShort = (v: number) =>
    `Rp${(v / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} juta`;

  return (
    <div
      className="select-none"
      role="group"
      data-slot="monthly-bars"
      aria-label={`Grafik pendapatan dan total beban per bulan, ${data.length} bulan. Fokus atau ketuk satu bulan untuk melihat rincian.`}
    >
      <div className="flex gap-2.5 sm:gap-3">
        {/* Y axis labels */}
        <div className="relative w-10 shrink-0" style={{ height: plotH }}>
          {tickValues.map((t) => (
            <span
              key={t}
              className="tnum absolute right-0 translate-y-1/2 font-mono text-[10px] leading-none text-muted"
              style={{ bottom: `${t * 100}%` }}
            >
              {t === 0 ? "0" : compactRp(yMax * t)}
            </span>
          ))}
        </div>

        {/* Plot */}
        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height: plotH }}>
            {[0.25, 0.5, 0.75].map((t) => (
              <div
                key={t}
                className="absolute inset-x-0 border-t border-line/80"
                style={{ bottom: `${t * 100}%` }}
              />
            ))}
            <div className="absolute inset-x-0 bottom-0 border-t border-line-strong" />

            <div className="absolute inset-0 flex items-end">
              {data.map((d, i) => {
                const cost = d.cogs + d.opex;
                const isActive = active === i;
                const dim = active !== null && active !== i;
                const revH = Math.max(2, (d.revenue / yMax) * 100);
                const costH = Math.max(2, (cost / yMax) * 100);
                const tipPos =
                  i === 0
                    ? "left-0"
                    : i === data.length - 1
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2";
                return (
                  <button
                    key={d.month}
                    type="button"
                    aria-label={`${d.label}: pendapatan ${rupiahShort(d.revenue)}, beban ${rupiahShort(cost)}, laba bersih ${rupiahShort(d.net_profit)}`}
                    aria-pressed={pinned === i}
                    onClick={() => setPinned((prev) => (prev === i ? null : i))}
                    onMouseEnter={() => setHovered(i)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={(e) => {
                      // Only keyboard focus pins the month; a mouse click focuses
                      // the button too and must not fight the click toggle below.
                      if (e.currentTarget.matches(":focus-visible")) setPinned(i);
                    }}
                    className="relative flex h-full flex-1 cursor-pointer items-end justify-center gap-[3px] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/40 focus-visible:ring-inset sm:gap-1.5"
                  >
                    <span
                      className={cn(
                        "absolute inset-x-1 inset-y-0 rounded-md bg-ink/[0.045] transition-opacity duration-150",
                        isActive ? "opacity-100" : "opacity-0",
                      )}
                    />
                    {isActive ? (
                      <span
                        className={cn(
                          "pointer-events-none absolute bottom-[calc(100%+8px)] z-20 hidden w-[196px] rounded-lg border border-line-strong bg-card px-3.5 py-3 text-left shadow-[0_8px_24px_-12px_rgba(8,28,47,0.35)] sm:block",
                          tipPos,
                        )}
                      >
                        <MonthDetail datum={d} cost={cost} />
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "relative z-[1] w-[22%] min-w-[6px] max-w-[26px] rounded-t-[2px] bg-mint-ink transition-opacity duration-150",
                        dim && "opacity-35",
                      )}
                      style={{ height: `${revH}%` }}
                    />
                    <span
                      className={cn(
                        "relative z-[1] w-[22%] min-w-[6px] max-w-[26px] rounded-t-[2px] bg-clay transition-opacity duration-150",
                        dim && "opacity-45",
                      )}
                      style={{ height: `${costH}%` }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* X labels */}
          <div className="mt-2 flex">
            {data.map((d, i) => (
              <span
                key={d.month}
                className={cn(
                  "flex-1 text-center text-[11.5px] transition-colors",
                  active === i ? "font-semibold text-forest" : "text-muted",
                )}
              >
                {monthShort(d.label)}
              </span>
            ))}
          </div>
        </div>
      </div>
      {activeDatum ? (
        <div
          className="mt-3 rounded-lg border border-line bg-paper/50 px-3.5 py-3 text-left sm:hidden"
          data-slot="monthly-bars-detail"
          aria-live="polite"
        >
          <MonthDetail datum={activeDatum} cost={activeDatum.cogs + activeDatum.opex} />
        </div>
      ) : (
        <p className="mt-2 text-center text-[10.5px] text-muted sm:hidden">
          Ketuk batang bulan untuk melihat rincian.
        </p>
      )}
    </div>
  );
}

/** Donut chart with stroke segments. */
export function DonutChart({
  data,
  size = 176,
  thickness = 22,
  centerTop,
  centerBottom,
}: {
  data: Array<{ label: string; value: number; color: string }>;
  size?: number;
  thickness?: number;
  centerTop?: string;
  centerBottom?: string;
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8ed" strokeWidth={thickness} />
        {total > 0 &&
          data.map((d) => {
            const frac = d.value / total;
            const dash = Math.max(0, frac * c - 3);
            const el = (
              <circle
                key={d.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={d.color}
                strokeWidth={thickness}
                strokeDasharray={`${dash} ${c}`}
                strokeDashoffset={-acc * c}
              />
            );
            acc += frac;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {centerTop ? <span className="font-display text-[24px] leading-none tracking-[-0.01em] text-ink">{centerTop}</span> : null}
        {centerBottom ? <span className="mt-1 text-[11px] leading-tight text-muted">{centerBottom}</span> : null}
      </div>
    </div>
  );
}

export const CHART_COLORS = [FOREST, "#b3701a", "#4d7c8a", "#a45a2b", "#5f7a99", "#6f8a6b", "#8b95a3"];
/**
 * Daily revenue vs cost bars for a single month (28-31 columns).
 * Zero-activity days render at 0% height (no fake 2% floor) so quiet days stay honest.
 */
export function DailyBarsChart({
  data,
  monthLabel,
  height = 260,
  todayISO,
}: {
  data: DayDatum[];
  monthLabel?: string;
  height?: number;
  todayISO?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const active = hovered ?? pinned;

  const hasActivity = data.some((d) => d.revenue !== 0 || d.cogs !== 0 || d.opex !== 0);
  if (data.length === 0 || !hasActivity) {
    return (
      <div
        className="flex items-center justify-center rounded-2xl border border-dashed border-line-strong text-sm text-muted"
        style={{ height }}
      >
        Belum ada transaksi diposting pada bulan ini.
      </div>
    );
  }

  const values = data.flatMap((d) => [Math.max(0, d.revenue), Math.max(0, d.cogs + d.opex)]);
  const yMax = niceMax(Math.max(...values, 1));
  const plotH = height - 26;
  const tickValues = [0, 0.25, 0.5, 0.75, 1];
  const lastDay = data[data.length - 1]?.day ?? data.length;
  const showLabel = (day: number) => day === 1 || day % 5 === 0 || day === lastDay;
  const activeDatum = active !== null ? data[active] : null;
  const formatDayRp = (v: number) => `Rp${v.toLocaleString("id-ID")}`;

  return (
    <div
      className="select-none"
      role="group"
      data-slot="daily-bars"
      aria-label={`Grafik harian pendapatan dan beban ${monthLabel ?? ""}, ${data.length} hari.`}
    >
      <div className="flex gap-2 sm:gap-3">
        <div className="relative w-10 shrink-0" style={{ height: plotH }}>
          {tickValues.map((t) => (
            <span
              key={t}
              className="tnum absolute right-0 translate-y-1/2 font-mono text-[10px] leading-none text-muted"
              style={{ bottom: `${t * 100}%` }}
            >
              {t === 0 ? "0" : compactRp(yMax * t)}
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height: plotH }}>
            {[0.25, 0.5, 0.75].map((t) => (
              <div
                key={t}
                className="absolute inset-x-0 border-t border-line/80"
                style={{ bottom: `${t * 100}%` }}
              />
            ))}
            <div className="absolute inset-x-0 bottom-0 border-t border-line-strong" />

            <div className="absolute inset-0 flex items-end">
              {data.map((d, i) => {
                const cost = d.cogs + d.opex;
                const isActive = active === i;
                const dim = active !== null && active !== i;
                const revH = d.revenue > 0 ? Math.max(2, (d.revenue / yMax) * 100) : 0;
                const costH = cost > 0 ? Math.max(2, (cost / yMax) * 100) : 0;
                const isToday = Boolean(todayISO && d.date === todayISO);
                const tipPos =
                  i < 4
                    ? "left-0"
                    : i > data.length - 5
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2";
                return (
                  <button
                    key={d.date}
                    type="button"
                    aria-label={`${d.day} ${monthLabel ?? ""}: pendapatan ${formatDayRp(d.revenue)}, beban ${formatDayRp(cost)}, laba bersih ${formatDayRp(d.net_profit)}`}
                    aria-pressed={pinned === i}
                    onClick={() => setPinned((prev) => (prev === i ? null : i))}
                    onMouseEnter={() => setHovered(i)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={(e) => {
                      if (e.currentTarget.matches(":focus-visible")) setPinned(i);
                    }}
                    className="relative flex h-full min-w-0 flex-1 cursor-pointer items-end justify-center gap-[1px] rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-forest/40 sm:gap-[2px]"
                  >
                    {isToday ? (
                      <span
                        className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 border-l border-dashed border-forest/35"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span
                      className={cn(
                        "absolute inset-x-0 inset-y-0 rounded-sm bg-ink/[0.045] transition-opacity duration-150",
                        isActive ? "opacity-100" : "opacity-0",
                      )}
                    />
                    {isActive ? (
                      <span
                        className={cn(
                          "pointer-events-none absolute bottom-[calc(100%+8px)] z-20 hidden w-[210px] rounded-lg border border-line-strong bg-card px-3.5 py-3 text-left shadow-[0_8px_24px_-12px_rgba(8,28,47,0.35)] sm:block",
                          tipPos,
                        )}
                      >
                        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
                          {d.day} {monthLabel ?? d.date}
                        </p>
                        <div className="mt-2 space-y-1.5 text-[12px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-ink-soft">
                              <span className="h-2 w-2 rounded-[2px] bg-mint-ink" />
                              Pendapatan
                            </span>
                            <span className="tnum font-medium">{formatDayRp(d.revenue)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-ink-soft">
                              <span className="h-2 w-2 rounded-[2px] bg-clay" />
                              Beban
                            </span>
                            <span className="tnum font-medium">{formatDayRp(cost)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 border-t border-line pt-1.5">
                            <span className="text-ink-soft">Laba bersih</span>
                            <span className={cn("tnum font-semibold", d.net_profit >= 0 ? "text-forest" : "text-rust-ink")}>
                              {formatDayRp(d.net_profit)}
                            </span>
                          </div>
                        </div>
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "relative z-[1] w-[42%] max-w-[8px] rounded-t-[2px] bg-mint-ink transition-opacity duration-150",
                        dim && "opacity-35",
                      )}
                      style={{ height: `${revH}%` }}
                    />
                    <span
                      className={cn(
                        "relative z-[1] w-[42%] max-w-[8px] rounded-t-[2px] bg-clay transition-opacity duration-150",
                        dim && "opacity-45",
                      )}
                      style={{ height: `${costH}%` }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-2 flex">
            {data.map((d, i) => (
              <span
                key={d.date}
                className={cn(
                  "flex-1 text-center font-mono text-[10px] leading-none transition-colors",
                  active === i
                    ? "font-semibold text-forest"
                    : showLabel(d.day)
                      ? "text-muted"
                      : "text-transparent",
                )}
              >
                {showLabel(d.day) || active === i ? d.day : "."}
              </span>
            ))}
          </div>
        </div>
      </div>

      {activeDatum ? (
        <div className="mt-3 rounded-lg border border-line-strong bg-card px-3.5 py-2.5 text-[12px] sm:hidden">
          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
            {activeDatum.day} {monthLabel ?? activeDatum.date}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
            <span className="tnum text-mint-ink">Pendapatan {formatDayRp(activeDatum.revenue)}</span>
            <span className="tnum text-clay-ink">Beban {formatDayRp(activeDatum.cogs + activeDatum.opex)}</span>
            <span className={cn("tnum font-semibold", activeDatum.net_profit >= 0 ? "text-forest" : "text-rust-ink")}>
              Laba {formatDayRp(activeDatum.net_profit)}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export { FOREST as CHART_FOREST, COST as CHART_COST, MINT as CHART_FOREST_SOFT };
