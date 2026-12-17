import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { assess } from "./organiser-pilot.mjs";
import { parseObservations } from "./observation-json.mjs";

// node scripts/commercial-258.mjs < private.json
// Input: { worksheet: R189 sheet, commercial: null | aggregate below }.
// FIELD-199: verify separate permissions, one spending decision per authorised
// holder outside the timed cohort, and leave withdrawn slots null. "request"
// means explicit nonbinding one-month referral for approval at A$15/event.
// priceUnderstood requires the first unaided explanation including A$45 for
// three events, scope and exclusions. No identifiers or PricingPilot downloads.
function check(ok) {
  if (!ok) throw new Error("Invalid commercial report input");
}

function exact(value, keys) {
  check(value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)));
}

const rate = (count, total) => total ? count / total : null;

// Separate R139 records for one closed cohort, counted once per trial.
// Approvals require documented payer and provider agreement. Count actual
// payment, then only paid trials due for renewal and freshly reapproved.
// Use null for unavailable stages and all subsequent stages, never impute zero.
function outcomes(source) {
  const keys = ["approvals", "payments", "renewalsDue", "renewals"];
  if (source === null) source = Object.fromEntries(keys.map(key => [key, null]));
  exact(source, keys);
  let limit = Number.MAX_SAFE_INTEGER;
  for (const key of keys) {
    const count = source[key];
    check(count === null || (limit !== null && Number.isSafeInteger(count) && count >= 0 && count <= limit));
    limit = count;
  }
  const { approvals, payments, renewalsDue, renewals } = source;
  return {
    approvals, payments, renewalsDue, renewals,
    paidShareOfApprovals: payments === null ? null : rate(payments, approvals),
    renewalRate: renewals === null ? null : rate(renewals, renewalsDue)
  };
}

export function analyse(input) {
  exact(input, ["worksheet", "commercial"]);
  const { worksheet, commercial } = input;
  const validated = assess(worksheet);
  const practice = worksheet.mode === "practice";
  const simulated = rows => rows.map(row => row && { ...row, field: false });
  const pilot = practice ? assess({
    ...worksheet, pairs: simulated(worksheet.pairs), budgets: simulated(worksheet.budgets)
  }) : validated;
  check(!practice || commercial === null);
  const retained = worksheet.budgets.filter(Boolean);
  const field = retained.filter(row => !practice && row.field);
  const holders = field.filter(row => row.independent && row.authority);
  const count = decision => holders.filter(row => row.decision === decision).length;
  const decisions = practice ? 0 : pilot.budgetDecisions;
  const requests = practice ? 0 : pilot.budgetRequests;
  return {
    mode: worksheet.mode,
    decision: pilot.decision,
    holds: pilot.holds,
    pairedStudy: {completed: pilot.completed, accurate: pilot.accurate, medianSavingPercent: pilot.medianSavingPercent},
    emptySlots: 5 - retained.length,
    practice: {
      rows: retained.length - field.length,
      interestOnly: retained.filter(row => (practice || !row.field) && row.decision === "interest").length,
      simulatedRequests: retained.filter(row => (practice || !row.field) && row.decision === "request").length
    },
    excludedFieldRows: field.length - holders.length,
    independentBudgetHolders: {
      asked: holders.length,
      skipped: count("skipped"),
      understoodUnaided: holders.filter(row => row.priceUnderstood).length,
      decisions,
      interestOnly: count("interest"),
      unsure: count("unsure"),
      declined: count("decline"),
      requestsWithoutUnderstanding: count("request") - requests,
      trialRequests: requests,
      requestShareOfDecisions: rate(requests, decisions)
    },
    separateCommercialCohort: outcomes(commercial),
    requestToPaymentRate: null,
    limitations: "Verify independence and consent manually. Unlinked totals cannot establish request conversion. Review grants no contact or charging permission."
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const raw = readFileSync(0, "utf8");
    const input = parseObservations(raw);
    const report = analyse(input);
    console.log(JSON.stringify(report, null, 2));
    if (report.decision === "HOLD") process.exitCode = 1;
  } catch {
    console.error("HOLD - invalid commercial input");
    process.exitCode = 2;
  }
}
