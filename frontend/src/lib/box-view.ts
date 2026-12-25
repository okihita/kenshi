// Pure layout/state helpers for the progressive AI Box workspace.

export const BOX_WIDE_MIN_WIDTH = 1040;
export type BoxLayout = "wide" | "compact";

/** Width of the workspace container (not the viewport: the sidebar and Tanya panel change it). */
export function boxLayoutForWidth(width: number): BoxLayout {
  return width >= BOX_WIDE_MIN_WIDTH ? "wide" : "compact";
}

export const ANALYSIS_PREVIEW_LIMIT = 5;

export function previewRows<T>(
  rows: readonly T[],
  limit = ANALYSIS_PREVIEW_LIMIT,
): { rows: T[]; hidden: number } {
  const safeLimit = Math.max(0, Math.floor(limit));
  return {
    rows: rows.slice(0, safeLimit),
    hidden: Math.max(0, rows.length - safeLimit),
  };
}

// ----------------------------------------------------- Riwayat rail width

/** Newest-first history rail: default width, drag limits, and storage key. */
export const BOX_HISTORY_DEFAULT_WIDTH = 280;
export const BOX_HISTORY_MIN_WIDTH = 232;
export const BOX_HISTORY_MAX_WIDTH = 360;
export const BOX_ANALYSIS_WIDTH = 340;
export const BOX_WORKBENCH_MIN_WIDTH = 360;
export const BOX_LAYOUT_GAP = 16;
export const BOX_HISTORY_WIDTH_STORAGE_KEY = "kenshi.box.historyWidth.v1";

/** Keep the center workbench usable while the rail grows. */
export function maxBoxHistoryWidth(workspaceWidth: number): number {
  if (!Number.isFinite(workspaceWidth) || workspaceWidth <= 0) return BOX_HISTORY_MAX_WIDTH;
  const available = Math.floor(
    workspaceWidth - BOX_ANALYSIS_WIDTH - BOX_LAYOUT_GAP * 2 - BOX_WORKBENCH_MIN_WIDTH,
  );
  return Math.max(BOX_HISTORY_MIN_WIDTH, Math.min(BOX_HISTORY_MAX_WIDTH, available));
}

export function clampBoxHistoryWidth(width: number, workspaceWidth: number): number {
  const value = Number.isFinite(width) ? Math.round(width) : BOX_HISTORY_DEFAULT_WIDTH;
  return Math.min(Math.max(value, BOX_HISTORY_MIN_WIDTH), maxBoxHistoryWidth(workspaceWidth));
}

/** Parse a stored user preference; null/invalid -> null (use the default). */
export function parseStoredBoxHistoryWidth(raw: string | null): number | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return clampBoxHistoryWidth(parsed, 0);
}
