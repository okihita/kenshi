import test from "node:test";
import assert from "node:assert/strict";
import {
  ASSISTANT_PANEL_DEFAULT_WIDTH,
  ASSISTANT_PANEL_MAX_WIDTH,
  ASSISTANT_PANEL_MIN_WIDTH,
  ASSISTANT_PANEL_WIDTH_STORAGE_KEY,
  clampAssistantPanelWidth,
  maxAssistantPanelWidth,
  parseStoredAssistantPanelWidth,
} from "../src/lib/assistant-panel.ts";

test("Tanya panel defaults to 380 and clamps to keep the main column usable", () => {
  assert.equal(ASSISTANT_PANEL_DEFAULT_WIDTH, 380);
  assert.equal(ASSISTANT_PANEL_MIN_WIDTH, 320);
  assert.equal(ASSISTANT_PANEL_MAX_WIDTH, 480);
  assert.equal(ASSISTANT_PANEL_WIDTH_STORAGE_KEY, "kenshi.assistant.width.v1");
  // 1280 - 264 sidebar - 80 main padding - 500 main minimum = 436.
  assert.equal(maxAssistantPanelWidth(1280), 436);
  assert.equal(maxAssistantPanelWidth(1324), 480);
  assert.equal(maxAssistantPanelWidth(1440), 480);
  assert.equal(maxAssistantPanelWidth(1920), 480);
  assert.equal(maxAssistantPanelWidth(1024), 320);
  assert.equal(maxAssistantPanelWidth(0), 480);
  assert.equal(clampAssistantPanelWidth(380, 1280), 380);
  assert.equal(clampAssistantPanelWidth(500, 1280), 436);
  assert.equal(clampAssistantPanelWidth(500, 1920), 480);
  assert.equal(clampAssistantPanelWidth(280, 1440), 320);
  assert.equal(clampAssistantPanelWidth(Number.NaN, 1440), 380);
});

test("parseStoredAssistantPanelWidth accepts saved widths and ignores bad values", () => {
  assert.equal(parseStoredAssistantPanelWidth("440"), 440);
  assert.equal(parseStoredAssistantPanelWidth(" 456 "), 456);
  assert.equal(parseStoredAssistantPanelWidth("999"), 480);
  assert.equal(parseStoredAssistantPanelWidth("20"), 320);
  assert.equal(parseStoredAssistantPanelWidth(null), null);
  assert.equal(parseStoredAssistantPanelWidth(""), null);
  assert.equal(parseStoredAssistantPanelWidth("abc"), null);
  assert.equal(parseStoredAssistantPanelWidth("Infinity"), null);
});
