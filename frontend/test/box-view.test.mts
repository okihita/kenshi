import test from "node:test";
import assert from "node:assert/strict";
import {
  ANALYSIS_PREVIEW_LIMIT,
  BOX_HISTORY_DEFAULT_WIDTH,
  BOX_HISTORY_MAX_WIDTH,
  BOX_HISTORY_MIN_WIDTH,
  BOX_WIDE_MIN_WIDTH,
  boxLayoutForWidth,
  clampBoxHistoryWidth,
  maxBoxHistoryWidth,
  parseStoredBoxHistoryWidth,
  previewRows,
} from "../src/lib/box-view.ts";

test("boxLayoutForWidth switches from tabs to three zones at the container threshold", () => {
  assert.equal(BOX_WIDE_MIN_WIDTH, 1040);
  assert.equal(boxLayoutForWidth(1039), "compact");
  assert.equal(boxLayoutForWidth(1040), "wide");
  assert.equal(boxLayoutForWidth(1560), "wide");
});

test("previewRows caps the preview at five rows and reports the hidden count", () => {
  assert.equal(ANALYSIS_PREVIEW_LIMIT, 5);
  const rows = Array.from({ length: 13 }, (_, i) => i + 1);
  const preview = previewRows(rows);
  assert.deepEqual(preview.rows, [1, 2, 3, 4, 5]);
  assert.equal(preview.hidden, 8);
  assert.deepEqual(previewRows(rows, 0), { rows: [], hidden: 13 });
  assert.deepEqual(previewRows([]), { rows: [], hidden: 0 });
});

test("Riwayat rail defaults to 280 and clamps to the workspace at 1440/1920", () => {
  assert.equal(BOX_HISTORY_DEFAULT_WIDTH, 280);
  assert.equal(BOX_HISTORY_MIN_WIDTH, 232);
  assert.equal(BOX_HISTORY_MAX_WIDTH, 360);
  // 1440 with Tanya closed -> 1052 workspace, center keeps 360px.
  assert.equal(maxBoxHistoryWidth(1052), 320);
  // 1920 -> 1532 workspace, capped at the user maximum.
  assert.equal(maxBoxHistoryWidth(1532), 360);
  // Narrower wide-layout containers keep the minimum and still clamp.
  assert.equal(maxBoxHistoryWidth(1040), 308);
  assert.equal(maxBoxHistoryWidth(0), 360);
  assert.equal(clampBoxHistoryWidth(280, 1052), 280);
  assert.equal(clampBoxHistoryWidth(999, 1052), 320);
  assert.equal(clampBoxHistoryWidth(120, 1052), 232);
  assert.equal(clampBoxHistoryWidth(340, 1052), 320);
  assert.equal(clampBoxHistoryWidth(340, 1532), 340);
  assert.equal(clampBoxHistoryWidth(Number.NaN, 1052), 280);
});

test("parseStoredBoxHistoryWidth accepts saved integers and ignores bad values", () => {
  assert.equal(parseStoredBoxHistoryWidth("300"), 300);
  assert.equal(parseStoredBoxHistoryWidth(" 312 "), 312);
  assert.equal(parseStoredBoxHistoryWidth("999"), 360);
  assert.equal(parseStoredBoxHistoryWidth("20"), 232);
  assert.equal(parseStoredBoxHistoryWidth(null), null);
  assert.equal(parseStoredBoxHistoryWidth(""), null);
  assert.equal(parseStoredBoxHistoryWidth("abc"), null);
  assert.equal(parseStoredBoxHistoryWidth("Infinity"), null);
});
