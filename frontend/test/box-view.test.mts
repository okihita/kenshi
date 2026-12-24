import test from "node:test";
import assert from "node:assert/strict";
import {
  ANALYSIS_PREVIEW_LIMIT,
  BOX_WIDE_MIN_WIDTH,
  boxLayoutForWidth,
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
