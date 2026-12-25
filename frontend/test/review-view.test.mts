import test from "node:test";
import assert from "node:assert/strict";
import { REVIEW_TABS, reviewTabFromParam, reviewTabHref } from "../src/lib/review-view.ts";

test("review tab helpers round-trip deep links and reject unknown tabs", () => {
  assert.deepEqual(REVIEW_TABS, ["drafts", "posted", "reversed", "rejected"]);
  assert.equal(reviewTabFromParam("posted"), "posted");
  assert.equal(reviewTabFromParam("  reversed "), "reversed");
  assert.equal(reviewTabFromParam("drafts"), "drafts");
  assert.equal(reviewTabFromParam("rejected"), "rejected");
  assert.equal(reviewTabFromParam(null), null);
  assert.equal(reviewTabFromParam(""), null);
  assert.equal(reviewTabFromParam("draft"), null);
  assert.equal(reviewTabFromParam("posted&x=1"), null);
  assert.equal(reviewTabHref("drafts"), "/review");
  assert.equal(reviewTabHref("posted"), "/review?tab=posted");
  assert.equal(reviewTabHref("reversed"), "/review?tab=reversed");
  assert.equal(reviewTabHref("rejected"), "/review?tab=rejected");
});
