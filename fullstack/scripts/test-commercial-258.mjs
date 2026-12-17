import { spawnSync } from "node:child_process";
import { analyse } from "./commercial-258.mjs";

import { test, expect } from "vitest";

function fixture() {
  const run = remainingSeconds => ({
    input: "raw", setupSeconds: 10, remainingSeconds, errors: 0, help: false, handoff: true
  });
  return {
    worksheet: {
      candidate: "a".repeat(64), mode: "consented",
      pairs: Array.from({ length: 5 }, (_, i) => ({
        field: true, first: i % 2 ? "app" : "usual", sameTask: true, usual: run(90), app: run(65)
      })),
      budgets: ["request", "request", "request", "interest", "decline"].map(decision => ({
        field: true, independent: true, authority: true, priceUnderstood: true, decision
      }))
    },
    commercial: null
  };
}

{
  test("three informed requests only trigger review", () => {
    const report = analyse(fixture());
    expect(report.pairedStudy).toEqual({completed:5, accurate:5, medianSavingPercent:25});
    expect(report.decision).toBe("REVIEW_REQUIRED");
    expect(report.independentBudgetHolders).toMatchObject({
      asked: 5, decisions: 5, interestOnly: 1, declined: 1, trialRequests: 3, requestShareOfDecisions: 0.6
    });
    expect(report.separateCommercialCohort).toMatchObject({ approvals: null, payments: null, renewals: null });
  });

  test("practice cannot contribute even with affirmative field flags", () => {
    const input = fixture();
    input.worksheet.mode = "practice";
    expect(analyse(input).holds).toContain("Fewer than five independent field budget decisions");
    expect(analyse(input).pairedStudy).toEqual({completed:0, accurate:0, medianSavingPercent:null});
    expect(analyse(input)).toMatchObject({
      decision: "HOLD", practice: { rows: 5, simulatedRequests: 3, interestOnly: 1 },
      independentBudgetHolders: { decisions: 0, trialRequests: 0, requestShareOfDecisions: null }
    });
    input.commercial = totals();
    expect(() => analyse(input)).toThrow();
  });

  test("distinguishes withdrawals, simulations, unverified roles and skips", () => {
    const input = fixture();
    const rows = input.worksheet.budgets;
    rows[0] = null;
    rows[1].field = false;
    rows[2].independent = false;
    rows[3].authority = false;
    rows[4].decision = "skipped";
    expect(analyse(input)).toMatchObject({
      decision: "HOLD", emptySlots: 1, practice: { simulatedRequests: 1 }, excludedFieldRows: 2,
      independentBudgetHolders: { asked: 1, skipped: 1, decisions: 0, trialRequests: 0 }
    });
  });

  function totals() {
    return { approvals: 10, payments: 8, renewalsDue: 4, renewals: 1 };
  }

  test("paid outcomes cannot rescue uninformed requests or missing pairs", () => {
    const input = fixture();
    input.commercial = totals();
    input.worksheet.budgets[0].priceUnderstood = false;
    expect(analyse(input)).toMatchObject({
      decision: "HOLD", independentBudgetHolders: { decisions: 5, requestsWithoutUnderstanding: 1, trialRequests: 2 },
      separateCommercialCohort: { paidShareOfApprovals: 0.8, renewalRate: 0.25 }, requestToPaymentRate: null
    });
    input.worksheet.budgets[0].priceUnderstood = true;
    input.worksheet.pairs[0] = null;
    expect(analyse(input).decision).toBe("HOLD");
  });

  test("observed zero differs from unknown or no denominator", () => {
    const input = fixture();
    input.commercial = { approvals: 1, payments: 0, renewalsDue: 0, renewals: 0 };
    expect(analyse(input).separateCommercialCohort).toMatchObject({ paidShareOfApprovals: 0, renewalRate: null });
    input.commercial = { approvals: 1, payments: null, renewalsDue: null, renewals: null };
    expect(analyse(input).separateCommercialCohort.paidShareOfApprovals).toBeNull();
  });

  test.each([{ payments: 11 }, { payments: null }, { renewals: 5 }, { renewalsDue: -1 },
    { approvals: 10.5 }, { notes: "fiction" }])("rejects invalid totals %j", change => {
    expect(() => analyse({ ...fixture(), commercial: { ...totals(), ...change } })).toThrow();
  });

  function cli(input) {
    return spawnSync(process.execPath, ["scripts/commercial-258.mjs"], { input, encoding: "utf8" });
  }

  test("CLI requires a fifth decision even with three requests", () => {
    const input = fixture();
    expect(cli(JSON.stringify(input)).status).toBe(0);
    input.worksheet.budgets[4].decision = "skipped";
    const result = cli(JSON.stringify(input));
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      decision: "HOLD", independentBudgetHolders: { decisions: 4, trialRequests: 3 }
    });
  });

  test("CLI rejects duplicate declarations without echoing input", () => {
    const result = cli(JSON.stringify(fixture()).replace('"mode":', '"mode":"fiction","mode":'));
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr.trim()).toBe("HOLD - invalid commercial input");
  });
}

