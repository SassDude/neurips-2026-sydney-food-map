import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { scoreTrial } from "./score-trial.mjs";

// Entirely synthetic, including the simulated observer attestations.
function fixture() {
  const candidate = "abcdef0";
  return {
    candidate, withdrawals: 0, excludedRepeats: 0, openCritical: 0, openMajor: 0, openMinor: 0,
    releaseEvidence: true, skipsReviewed: false, partnerFailuresReviewed: false,
    rows: Array.from({ length: 58 }, (_, i) => ({
      candidate, code: i.toString(16).padStart(16, "0"), source: "real", agreed: true, firstAttempt: true,
      role: i < 50 ? "diner" : i < 53 ? "organiser" : "restaurant",
      device: ["iphone-safari", "android", "desktop"][i % 3],
      checks: i < 50 ? "1111" : "11111", outcome: "complete", help: false,
      ms: i < 50 ? 29999 : 90000, satisfaction: i < 25 ? 5 : 4,
    })),
  };
}
const score = sheet => scoreTrial(JSON.stringify(sheet));

test("45/50 and 225/50 qualify only for review, including all outcomes", () => {
  const sheet = fixture();
  const { rows } = sheet;
  rows[0].ms = 30000;
  rows[1].ms = null;
  rows[2].help = true;
  Object.assign(rows[3], { outcome: "partial", checks: "1010" });
  Object.assign(rows[4], { outcome: "blocked", checks: "0000" });
  const { decision, cohorts: { diner, restaurant } } = score(sheet);
  assert.equal(decision, "REVIEW_REQUIRED");
  assert.deepEqual([diner.unassistedComplete, diner.timed, diner.timedPercent, diner.missingTimes,
    diner.partial, diner.blocked, diner.points, diner.mean], [47, 45, 90, 1, 1, 1, 225, 4.5]);
  assert.equal(restaurant.elapsedMs.length, 5);
  assert.equal(restaurant.timed, undefined);
  rows[5].ms++;
  rows[6].satisfaction--;
  assert.deepEqual(score(sheet).holds, ["Diner timing", "Diner satisfaction"]);
});

test("skips require review and zero responses remain insufficient", () => {
  const sheet = fixture();
  sheet.rows[49].satisfaction = "skip";
  assert.deepEqual(score(sheet).holds, ["Review skips"]);
  assert.equal(score(sheet).cohorts.diner.coveragePercent, 98);
  sheet.skipsReviewed = true;
  for (const row of sheet.rows.slice(0, 50)) row.satisfaction = "skip";
  assert.deepEqual(score(sheet).holds, ["No diner ratings"]);
  assert.equal(score(sheet).cohorts.diner.mean, null);
});

test("incomplete cohorts, incidents, missing evidence and unreviewed partner failures hold", () => {
  for (const patch of [{ openMajor: 1 }, { openCritical: 1 }, { releaseEvidence: false }, { rows: [] }])
    assert.equal(score({ ...fixture(), ...patch }).decision, "HOLD");
  for (const i of [0, 50, 53]) {
    const sheet = fixture();
    sheet.rows.splice(i, 1);
    assert.equal(score(sheet).decision, "HOLD");
  }
  const sheet = fixture();
  Object.assign(sheet.rows[50], { outcome: "blocked", checks: "10000" });
  assert.deepEqual(score(sheet).holds, ["Review partner failures"]);
});

test("reject the entire worksheet for invalid or ambiguous records", () => {
  for (const patch of [{ agreed: false }, { source: "synthetic" }, { source: "staff" },
    { firstAttempt: false }, { synthetic: true }, { name: "private" }, { ms: undefined },
    { ms: -1 }, { ms: 1.2 }, { satisfaction: null }, { satisfaction: 6 }, { checks: "1011" },
    { role: "other" }, { candidate: "abcdef1" }, { help: "false" }, { outcome: "partial" },
    { code: "0000000000000000" }]) {
    const sheet = fixture();
    Object.assign(sheet.rows[57], patch);
    assert.throws(() => score(sheet));
  }
  assert.throws(() => scoreTrial(JSON.stringify(fixture()).replace('"agreed":true', '"agreed":false,"agreed":true')));
});

test("command fails privately on bad input and never prints codes", () => {
  const script = fileURLToPath(new URL("./score-trial.mjs", import.meta.url));
  const run = input => spawnSync(process.execPath, [script], { input, encoding: "utf8" });
  const bad = run("private");
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, "");
  assert.doesNotMatch(bad.stderr, /private/);
  const sheet = fixture();
  sheet.openMajor = 1;
  const result = run(JSON.stringify(sheet));
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).decision, "HOLD");
  assert.ok(!result.stdout.includes(sheet.rows[0].code));
});
