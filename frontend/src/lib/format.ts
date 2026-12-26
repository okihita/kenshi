const intFmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/** Format integer rupiah: 9360000 → "Rp9.360.000". */
export function formatIDR(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const neg = n < 0;
  return `${neg ? "−" : ""}Rp${intFmt.format(Math.abs(n))}`;
}

/** Format a ratio: 0.808 → "80,8%". */
export function formatPct(ratio: number | null | undefined, digits = 1): string {
  if (ratio === null || ratio === undefined) return "—";
  const v = (ratio * 100).toLocaleString("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${v}%`;
}

/** Signed number for deltas, Indonesian decimals: -4.13 → "−4,1". */
export function formatSigned(v: number, digits = 1): string {
  const abs = Math.abs(v).toLocaleString("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (v > 0) return `+${abs}`;
  if (v < 0) return `−${abs}`;
  return abs;
}

/** "2026-11-30" → "30 Nov 2026" (no timezone surprises). */
export function formatDate(dateStr: string | undefined | null): string {
  if (!dateStr) return "—";
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(
    new Date(y, m - 1, d),
  );
}

const ZONE_LABELS: Record<string, string> = {
  "Asia/Jakarta": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Jayapura": "WIT",
  UTC: "UTC",
};

/** RFC3339 timestamp → "23 Des 2026, 00.33 WIB". */
export function formatDateTime(iso: string | undefined | null, timeZone = "Asia/Jakarta"): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const s = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(dt);
  const label = ZONE_LABELS[timeZone] ?? timeZone;
  return `${s} ${label}`;
}

/** RFC3339 timestamp → "00.33" (for compact lists; pass withZone: true to append WIB/WITA/WIT/UTC). */
export function formatTime(
  iso: string | undefined | null,
  options?: { timeZone?: string; withZone?: boolean },
): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const timeZone = options?.timeZone ?? "Asia/Jakarta";
  const s = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(dt);
  if (!options?.withZone) return s;
  const label = ZONE_LABELS[timeZone] ?? timeZone;
  return `${s} ${label}`;
}

/** Time remaining until an ISO deadline, e.g. "sisa 23 jam 59 mnt". */
export function timeLeft(iso: string | undefined | null): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms)) return "";
  if (ms <= 0) return "batas waktu lewat";
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (h > 0) return `sisa ${h} jam ${m} mnt`;
  return `sisa ${m} mnt`;
}

/** Number of whole days between two YYYY-MM-DD dates (signed). */
export function daysBetween(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
  return Math.round((ta - tb) / 86_400_000);
}

/** Current month in Jakarta as "YYYY-MM" — used for "bulan berjalan" logic. */
export function jakartaMonthKey(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "0000";
  const m = parts.find((p) => p.type === "month")?.value ?? "00";
  return `${y}-${m}`;
}

export function confidencePct(v: number): string {
  return `${Math.round(v * 100)}%`;
}
