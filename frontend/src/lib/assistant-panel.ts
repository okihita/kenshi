// Pure geometry/preference helpers for the resizable docked Tanya panel.

export const ASSISTANT_PANEL_DEFAULT_WIDTH = 380;
export const ASSISTANT_PANEL_MIN_WIDTH = 320;
export const ASSISTANT_PANEL_MAX_WIDTH = 480;
export const ASSISTANT_PANEL_WIDTH_STORAGE_KEY = "kenshi.assistant.width.v1";

// Docked mode geometry at ≥1280px: expanded desktop sidebar + main xl padding
// + the smallest main column we are willing to leave beside the panel.
export const ASSISTANT_DOCK_SIDEBAR_WIDTH = 264;
export const ASSISTANT_DOCK_HORIZONTAL_PADDING = 80;
export const ASSISTANT_PANEL_MAIN_MIN_WIDTH = 500;

/** Largest panel width that keeps ≥500px of main content at the current viewport. */
export function maxAssistantPanelWidth(viewportWidth: number): number {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return ASSISTANT_PANEL_MAX_WIDTH;
  const available = Math.floor(
    viewportWidth -
      ASSISTANT_DOCK_SIDEBAR_WIDTH -
      ASSISTANT_DOCK_HORIZONTAL_PADDING -
      ASSISTANT_PANEL_MAIN_MIN_WIDTH,
  );
  return Math.max(ASSISTANT_PANEL_MIN_WIDTH, Math.min(ASSISTANT_PANEL_MAX_WIDTH, available));
}

export function clampAssistantPanelWidth(width: number, viewportWidth: number): number {
  const value = Number.isFinite(width) ? Math.round(width) : ASSISTANT_PANEL_DEFAULT_WIDTH;
  return Math.min(Math.max(value, ASSISTANT_PANEL_MIN_WIDTH), maxAssistantPanelWidth(viewportWidth));
}

/** Parse a stored user preference; null/invalid -> null (use the default). */
export function parseStoredAssistantPanelWidth(raw: string | null): number | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return clampAssistantPanelWidth(parsed, 0);
}
