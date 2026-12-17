import { readFileSync, statSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const dinners = "Dinners per month";
const plans = new Map([
  ["club", [15, "per event", dinners]],
  ["club-monthly", [39, "per club per month", dinners]],
  ["office", [49, "per team per month", dinners]],
  ["restaurant", [29, "per location per month", "Restaurant locations"]],
  ["referral", [2, "per completed booking", "Completed bookings per month"]],
  ["white-label", [99, "per event", "Events per month"]],
]);
const roles = ["approver", "recommender", "observer"];

function check(valid) {
  if (!valid) throw new Error("Invalid pricing download");
}

function readAnswer(path, seen) {
  check(/\.json$/i.test(path) && !/^[\\/]{2}/.test(path));
  const file = statSync(path, { bigint: true });
  const id = `${file.dev}:${file.ino}`;
  check(file.isFile() && file.size <= 8192n && !seen.has(id));
  seen.add(id);
  const raw = readFileSync(path, "utf8");
  const row = JSON.parse(raw);
  // Count separators outside strings, including nested keys, before trusting
  // JSON.parse's last-value-wins handling of duplicate fields.
  const separators = raw.replace(/"(?:\\.|[^"\\])*"/g, "").split(":").length - 1;
  check(separators === Object.keys(row).length + (row.timeValue ? 3 : 0));
  const { proposal, interest, spendingRole, quantity, nextStep, draft, timeValue } = row;
  const expected = {
    researchOnly: true, mode: "practice", countsAsDemand: false, currency: "AUD",
    proposal, interest, quantity, dinnersPerMonth: null, estimatedMonthlyFee: null,
  };
  if (spendingRole !== undefined) {
    check(roles.includes(spendingRole));
    expected.spendingRole = spendingRole;
  }
  let step;
  if (proposal === "none") {
    check(interest === "declined" && quantity === null);
  } else {
    check(plans.has(proposal) && ["Yes", "Unsure", "No", null].includes(interest));
    check(Number.isInteger(quantity) && quantity >= 1 && quantity <= 100);
    const [sampleRate, unit, quantityLabel] = plans.get(proposal);
    const monthly = sampleRate * (["office", "club-monthly"].includes(proposal) ? 1 : quantity);
    Object.assign(expected, { sampleRate, unit, quantityLabel, estimatedMonthlyFee: monthly });
    if (proposal === "referral") {
      expected.estimatedMonthlyFee = 0;
      expected.estimatedMonthlyPartnerFee = monthly;
    }
    if (quantityLabel === dinners) {
      expected.dinnersPerMonth = quantity;
      if (timeValue !== undefined) {
        const minutes = timeValue.minutesSavedPerDinner;
        check([0, 10, 15, 30, 60, 90].includes(minutes));
        expected.timeValue = { minutesSavedPerDinner: minutes, assumedHourlyValue: 30,
          monthlyValueLessFee: minutes * quantity / 2 - monthly };
      }
    }
    if (interest === "Yes") {
      const trial = spendingRole === "approver" ? "Draft a one-month trial proposal for review"
        : proposal === "club" ? "Ask for approval for a one-month trial at A$15 per event"
        : "Propose a one-month trial for approval";
      step = new Map([
        [undefined, "undecided"], ["Review costs with the budget holder", "reviewCosts"],
        ["Discuss a 15-minute walkthrough", "walkthrough"], [trial, "trialDraft"],
        ["Take no further action", "noAction"],
      ]).get(nextStep);
      check(step);
      if (nextStep !== undefined) expected.nextStep = nextStep;
      if (step === "trialDraft") {
        check(typeof draft === "string" && draft.startsWith("Practice only."));
        expected.draft = draft;
      }
    }
  }
  check(isDeepStrictEqual(row, expected));
  return { proposal, interest, role: spendingRole ?? "unspecified", step, quantity,
    monthlyCost: expected.estimatedMonthlyPartnerFee ?? expected.estimatedMonthlyFee };
}

function interestSummary(rows) {
  const count = value => rows.filter(row => row.interest === value).length;
  const yes = count("Yes"), no = count("No"), unsure = count("Unsure");
  const answered = yes + no + unsure;
  const rate = n => answered ? n / answered : null;
  return { downloads: rows.length, noneSelected: count("declined"), skipped: count(null),
    answered, yes, unsure, no, hypotheticalYesRate: rate(yes),
    hypotheticalUnsureRate: rate(unsure), hypotheticalNoRate: rate(no) };
}

function counts(rows) {
  const nextSteps = { undecided: 0, reviewCosts: 0, walkthrough: 0, trialDraft: 0, noAction: 0 };
  for (const { step } of rows) if (step) nextSteps[step]++;
  return { ...interestSummary(rows), nextSteps };
}

function breakdown(rows, summarize = counts) {
  const bySpendingRole = Object.fromEntries([...roles, "unspecified"].map(role =>
    [role, summarize(rows.filter(row => row.role === role))]));
  return { ...summarize(rows), bySpendingRole };
}

function brackets(rows, field, starts, maximum) {
  return Object.fromEntries(starts.map((min, i) => {
    const max = i + 1 < starts.length ? starts[i + 1] - 1 : maximum;
    const label = max === Infinity ? min + "+" : min + "-" + max;
    const group = rows.filter(row => row[field] != null && row[field] >= min && row[field] <= max);
    return [label, breakdown(group, interestSummary)];
  }));
}

function proposalSummary(plan, rows) {
  return {
    ...breakdown(rows),
    quantityLabel: plans.get(plan)[2],
    monthlyCostBasis: plan === "referral" ? "estimatedMonthlyPartnerFee" : "estimatedMonthlyFee",
    byVolume: brackets(rows, "quantity", [1, 3, 6, 11], 100),
    byMonthlyCostAUD: brackets(rows, "monthlyCost", [0, 31, 45, 100], Infinity),
  };
}

function main(paths) {
  if (!paths.length) {
    console.error("Usage: node scripts/summarise-pricing.mjs <file.json> [more.json ...]");
    return 1;
  }
  const seen = new Set(), rows = [];
  for (const [index, path] of paths.entries()) {
    try {
      rows.push(readAnswer(path, seen));
    } catch {
      console.error(`Input #${index + 1} is invalid, unreadable or repeated. No report produced.`);
      return 1;
    }
  }
  const byProposal = Object.fromEntries([...plans.keys()].map(plan =>
    [plan, proposalSummary(plan, rows.filter(row => row.proposal === plan))]));
  console.log(JSON.stringify({
    mode: "practice", countsAsDemand: false,
    limitations: "Downloads can repeat. Roles are self-reported. Rates use Yes + Unsure + No. Self-selected volumes and plans cannot establish price effects. Small groups may reveal answers. Hypothetical answers and next steps imply neither paid demand nor permission to contact.",
    evidence: { independentBudgetDecisions: null, unaidedPriceExplanations: null,
      trialRequests: null, approvals: null, payments: null, renewals: null, paidConversionRate: null },
    overall: breakdown(rows), byProposal,
  }, null, 2));
  return 0;
}

process.exitCode = main(process.argv.slice(2));
