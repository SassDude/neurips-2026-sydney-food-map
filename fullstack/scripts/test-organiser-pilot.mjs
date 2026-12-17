import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assess } from "./organiser-pilot.mjs";

function fixture() {
  const run = remainingSeconds => ({
    input: "raw", setupSeconds: 20, remainingSeconds, errors: 0, help: false, handoff: true
  });
  return {
    candidate: "a".repeat(64), mode: "consented",
    pairs: [30, 60, 55, 45, 85].map((seconds, i) => ({
      first: i % 2 ? "app" : "usual", field: true, sameTask: true,
      usual: run(80), app: { ...run(seconds), errors: i === 4 ? 1 : 0 }
    })),
    budgets: ["request", "request", "request", "interest", "decline"].map(decision => ({
      field: true, independent: true, authority: true, priceUnderstood: true, decision
    }))
  };
}

test("exact thresholds only advance to review", () => {
  assert.deepEqual(assess(fixture()), { decision: "REVIEW_REQUIRED", accurate: 4, completed: 5,
    medianSavingPercent: 25, budgetDecisions: 5, budgetRequests: 3, holds: [] });
});
for (const [name, change] of Object.entries({
  practice: s => s.mode = "practice",
  withdrawn: s => s.pairs[0] = null,
  simulated: s => s.pairs.forEach(p => p.field = false),
  unequal: s => s.pairs[4].sameTask = false,
  demo: s => s.pairs[0].app.input = "prefilled",
  template: s => s.pairs[0].usual.input = "prefilled",
  missing: s => s.pairs[0].usual.setupSeconds = null,
  zero: s => s.pairs[0].app.setupSeconds = 0,
  timeout: s => s.pairs[4].app.remainingSeconds = null,
  slowerSetup: s => s.pairs[2].app.setupSeconds++,
  assisted: s => s.pairs[0].app.help = true,
  incomplete: s => s.pairs[0].app.handoff = false,
  baselineError: s => s.pairs[0].usual.errors++,
  baselineHelp: s => s.pairs[0].usual.help = true,
  missingDecision: s => s.budgets[4] = null,
  simulatedBudgets: s => s.budgets.forEach(b => b.field = false),
  sharedBudget: s => s.budgets[4].independent = false,
  noAuthority: s => s.budgets[4].authority = false,
  skipped: s => s.budgets[4].decision = "skipped",
  wrongUnit: s => s.budgets[0].priceUnderstood = false,
  interest: s => s.budgets[0].decision = "interest"
})) test(name, () => {
  const s = fixture();
  change(s);
  assert.equal(assess(s).decision, "HOLD");
});

test("fast but inaccurate attempt cannot lift the median", () => {
  const s = fixture();
  s.pairs[4].app.errors = 0;
  s.pairs[0].app.errors = 1;
  assert.equal(assess(s).medianSavingPercent, 20);
});
test("rejects aggregate shortcuts, metadata, bad order and impossible values", () => {
  for (const change of [
    s => s.budgetRequests = 5, s => s.budgets.pop(), s => s.budgets[0].email = "x",
    s => s.budgets[0].decision = "yes", s => s.pairs[0].first = "app",
    s => s.pairs[0].field = "true", s => s.pairs[0].app.setupSeconds = -1,
    s => s.pairs[0].usual.remainingSeconds = 1.5, s => s.pairs[0].app.name = "x"
  ]) {
    const s = fixture();
    change(s);
    assert.throws(() => assess(s), /Invalid organiser worksheet/);
  }
});

test("CLI holds documented practice, rejects private fields without echo and permits review only", () => {
  const script = fileURLToPath(new URL("./organiser-pilot.mjs", import.meta.url));
  const run = input => spawnSync(process.execPath, [script], { input, encoding: "utf8" });
  const guide = readFileSync(new URL("../ORGANISER-179.md", import.meta.url), "utf8");
  const practice = run(guide.split("```json")[1].split("```")[0]);
  assert.equal(practice.status, 1);
  assert.ok(JSON.parse(practice.stdout).holds.includes("Practice only"));
  const invalid = run(JSON.stringify({ ...fixture(), contact: "private" }));
  assert.equal(invalid.status, 2);
  assert.doesNotMatch(invalid.stderr + invalid.stdout, /private/);
  assert.equal(run(JSON.stringify(fixture())).status, 0);
});
