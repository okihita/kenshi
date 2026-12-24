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
