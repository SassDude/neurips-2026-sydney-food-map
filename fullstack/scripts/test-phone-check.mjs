import { test } from "vitest";
import { parseObservations } from "./observation-json.mjs";
import assert from "node:assert/strict";
import { assess, worksheet } from "./phone-check.mjs";

const digest = "a".repeat(64);
test("a later pass cannot hide a failure under the same key", () => {
  assert.throws(() => parseObservations('{"denyGps":"fail","denyGps":"pass"}'));
  assert.throws(() => parseObservations('{"denyGps":"fail","deny\\u0047ps":"pass"}'));
  assert.equal(assess(parseObservations(JSON.stringify(observations())), digest).observationsComplete, true);
});
function observations() {
  return worksheet(digest).map(row => ({
    ...row, physical: true, osVersion: "18.0", browserVersion: "18.1",
    testedAt: "2026-01-01T00:00:00.000Z",
    checks: Object.fromEntries(Object.keys(row.checks).map(task => [task, "pass"]))
  }));
}

test("blank and emulated observations cannot satisfy physical coverage", () => {
  assert.equal(assess(worksheet(digest), digest).observationsComplete, false);
  const rows = observations();
  assert.equal(assess(rows, digest).observationsComplete, true);
  rows[0].physical = false;
  rows[1].checks.zoomMenu = "fail";
  assert.equal(assess(rows, digest).holds.length, 2);
});

test("reject duplicate devices, additional personal fields, other builds and future dates", () => {
  const rows = observations();
  assert.throws(() => assess([rows[0],rows[0]], digest));
  assert.throws(() => assess(rows, "b".repeat(64)));
  assert.throws(() => assess(rows, digest, 0));
  assert.throws(() => assess([{...rows[0], email: ""}, rows[1]], digest));
});
