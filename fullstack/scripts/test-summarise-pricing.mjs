import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./summarise-pricing.mjs", import.meta.url));
const base = { researchOnly: true, mode: "practice", countsAsDemand: false, currency: "AUD" };
const club = { ...base, proposal: "club", quantity: 3, dinnersPerMonth: 3,
  quantityLabel: "Dinners per month", sampleRate: 15, unit: "per event",
  estimatedMonthlyFee: 45, interest: "Yes" };
const none = { ...base, proposal: "none", interest: "declined", quantity: null,
  dinnersPerMonth: null, estimatedMonthlyFee: null };

function run(t, rows, repeat = false) {
  const dir = mkdtempSync(join(tmpdir(), "pricing-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = rows.map((row, i) => {
    const path = join(dir, "private-" + i + ".json");
    writeFileSync(path, typeof row === "string" ? row : JSON.stringify(row));
    return path;
  });
  if (repeat) files.push(files[0]);
  const result = spawnSync(process.execPath, [script, ...files], { encoding: "utf8" });
  assert.doesNotMatch(result.stdout + result.stderr, /private-|sensitive/);
  return result;
}

function report(t, rows) {
  const result = run(t, rows);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test("keeps hypothetical answers, authority, skips and optional actions separate", t => {
  const result = report(t, [
    { ...club, spendingRole: "approver", nextStep: "Draft a one-month trial proposal for review",
      draft: 'Practice only. Example: "sensitive"', timeValue: {
        minutesSavedPerDinner: 30, assumedHourlyValue: 30, monthlyValueLessFee: 0 } },
    { ...club, spendingRole: "recommender", nextStep: "Review costs with the budget holder" },
    { ...club, spendingRole: "observer", interest: "Unsure" },
    { ...club, interest: "No" }, { ...club, interest: null }, none,
  ]);
  const { overall, byProposal } = result;
  assert.equal(overall.downloads, 6);
  assert.equal(overall.noneSelected, 1);
  assert.equal(overall.skipped, 1);
  assert.equal(overall.answered, 4);
  assert.equal(overall.hypotheticalYesRate, 0.5);
  assert.equal(byProposal.club.downloads, 5);
  const roles = byProposal.club.bySpendingRole;
  assert.equal(roles.approver.nextSteps.trialDraft, 1);
  assert.equal(roles.recommender.nextSteps.reviewCosts, 1);
  assert.equal(roles.observer.unsure, 1);
  assert.equal(roles.unspecified.no, 1);
  assert.equal(result.countsAsDemand, false);
  assert.equal(result.evidence.paidConversionRate, null);
  assert.ok(Object.values(result.evidence).every(value => value === null));
});

test("compares club offers at the same volume with separate role denominators", t => {
  const event = (quantity, interest, spendingRole) => ({
    ...club, quantity, dinnersPerMonth: quantity, estimatedMonthlyFee: quantity * 15,
    interest, spendingRole,
  });
  const flat = quantity => ({ ...event(quantity, "Yes", "approver"),
    proposal: "club-monthly", sampleRate: 39, unit: "per club per month", estimatedMonthlyFee: 39 });
  const { byProposal } = report(t, [
    event(1, "Yes"), event(2, "No"), event(3, "Yes", "approver"),
    event(4, "Unsure", "approver"), event(5, null, "approver"),
    event(5, "No", "observer"), event(6, "No"), event(10, "Yes"),
    event(11, null), event(100, "Yes"), flat(2), flat(3), flat(100), none,
  ]);
  const plan = byProposal.club, subscription = byProposal["club-monthly"];
  const downloads = groups => Object.values(groups).map(group => group.downloads);
  assert.deepEqual(downloads(plan.byVolume), [2, 4, 2, 2]);
  assert.deepEqual(downloads(plan.byMonthlyCostAUD), [2, 0, 5, 3]);
  assert.deepEqual(downloads(subscription.byMonthlyCostAUD), [0, 3, 0, 0]);
  assert.equal(subscription.byVolume["3-5"].hypotheticalYesRate, 1);
  for (const group of [plan.byVolume["3-5"], plan.byMonthlyCostAUD["45-99"]]) {
    const { approver, observer, recommender } = group.bySpendingRole;
    assert.equal(approver.answered, 2);
    assert.equal(approver.skipped, 1);
    assert.equal(approver.hypotheticalYesRate, 0.5);
    assert.equal(approver.hypotheticalUnsureRate, 0.5);
    assert.equal(approver.hypotheticalNoRate, 0);
    assert.equal(observer.hypotheticalNoRate, 1);
    assert.equal(recommender.hypotheticalYesRate, null);
  }
  assert.doesNotMatch(JSON.stringify(byProposal), /"(quantity|draft|timeValue|interest)":/);
});

test("no answers leaves rates unknown", t => {
  const result = report(t, [none, { ...club, interest: null }]);
  assert.equal(result.overall.hypotheticalYesRate, null);
  assert.equal(result.byProposal.office.hypotheticalYesRate, null);
  const skipped = result.byProposal.club.byVolume["3-5"].bySpendingRole.unspecified;
  assert.equal(skipped.skipped, 1);
  assert.equal(skipped.hypotheticalNoRate, null);
  assert.equal(skipped.hypotheticalUnsureRate, null);
});

test("supports flat subscriptions, locations, partner fees and white-label events", t => {
  const other = { ...club, dinnersPerMonth: null };
  const result = report(t, [
    { ...club, proposal: "club-monthly", sampleRate: 39, unit: "per club per month", estimatedMonthlyFee: 39 },
    { ...club, proposal: "office", sampleRate: 49, unit: "per team per month", estimatedMonthlyFee: 49 },
    { ...other, proposal: "restaurant", sampleRate: 29, unit: "per location per month",
      quantityLabel: "Restaurant locations", estimatedMonthlyFee: 87 },
    { ...other, proposal: "referral", quantity: 50, sampleRate: 2, unit: "per completed booking",
      quantityLabel: "Completed bookings per month", estimatedMonthlyFee: 0, estimatedMonthlyPartnerFee: 100 },
    { ...other, proposal: "white-label", sampleRate: 99, quantityLabel: "Events per month", estimatedMonthlyFee: 297 },
  ]);
  assert.equal(result.overall.nextSteps.undecided, 5);
  assert.equal(result.byProposal.referral.yes, 1);
  assert.equal(result.byProposal.referral.byMonthlyCostAUD["100+"].yes, 1);
  assert.equal(result.byProposal.office.byMonthlyCostAUD["45-99"].yes, 1);
  assert.equal(result.byProposal.restaurant.byMonthlyCostAUD["45-99"].yes, 1);
  assert.equal(result.byProposal["white-label"].byMonthlyCostAUD["100+"].yes, 1);
});

test("fails the whole batch on malformed or inconsistent exports without echoing data", t => {
  for (const bad of [
    "sensitive", '{"mode":"live",' + JSON.stringify(club).slice(1),
    ...[{ mode: "live" }, { countsAsDemand: true }, { researchOnly: false }, { spendingRole: "owner" },
      { email: "sensitive" }, { interest: undefined }, { estimatedMonthlyFee: 0 },
      { interest: "No", nextStep: "Take no further action" }].map(change => ({ ...club, ...change })),
  ]) {
    const result = run(t, [club, bad]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /Input #2/);
  }
  assert.equal(run(t, [club], true).status, 1);
  assert.equal(run(t, []).status, 1);
});
