import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

function check(ok) {
  if (!ok) throw new Error("Invalid organiser worksheet");
}
function fields(value, names) {
  check(value && typeof value === "object" && !Array.isArray(value));
  check(Object.keys(value).length === names.length && names.every(n => Object.hasOwn(value, n)));
}
function flags(...values) {
  check(values.every(value => typeof value === "boolean"));
}

function attempt(row) {
  fields(row, ["input", "setupSeconds", "remainingSeconds", "errors", "help", "handoff"]);
  check(["raw", "prefilled", "other"].includes(row.input));
  for (const t of [row.setupSeconds, row.remainingSeconds]) {
    check(t === null || (Number.isSafeInteger(t) && t >= 0));
  }
  check(Number.isSafeInteger(row.errors) && row.errors >= 0);
  flags(row.help, row.handoff);
  const total = row.setupSeconds + row.remainingSeconds;
  check(Number.isSafeInteger(total));
  return {
    seconds: row.input === "raw" && row.setupSeconds > 0 && row.remainingSeconds > 0 ? total : null,
    clean: row.handoff && !row.help && row.errors === 0
  };
}

// Slots represent separate budget decisions, independent of the timed sessions.
function countRequests(budgets) {
  check(Array.isArray(budgets) && budgets.length === 5);
  let eligible = 0;
  let requests = 0;
  for (const row of budgets) {
    if (row === null) continue;
    fields(row, ["field", "independent", "authority", "priceUnderstood", "decision"]);
    flags(row.field, row.independent, row.authority, row.priceUnderstood);
    check(["request", "interest", "unsure", "decline", "skipped"].includes(row.decision));
    if (!row.field || !row.independent || !row.authority || row.decision === "skipped") continue;
    eligible++;
    if (row.priceUnderstood && row.decision === "request") requests++;
  }
  return { eligible, requests };
}

export function assess(sheet) {
  fields(sheet, ["candidate", "mode", "pairs", "budgets"]);
  check(typeof sheet.candidate === "string" && /^[a-f0-9]{64}$/.test(sheet.candidate));
  check(["practice", "consented"].includes(sheet.mode));
  check(Array.isArray(sheet.pairs) && sheet.pairs.length === 5);
  const { eligible, requests } = countRequests(sheet.budgets);
  const savings = [];
  let accurate = 0;
  for (const [i, pair] of sheet.pairs.entries()) {
    if (pair === null) continue;
    fields(pair, ["first", "field", "sameTask", "usual", "app"]);
    check(pair.first === (i % 2 ? "app" : "usual"));
    flags(pair.field, pair.sameTask);
    const usual = attempt(pair.usual);
    const app = attempt(pair.app);
    if (!pair.field || !pair.sameTask || !usual.clean || usual.seconds === null || app.seconds === null) continue;
    if (app.clean) accurate++;
    const saving = 100 * (usual.seconds - app.seconds) / usual.seconds;
    // A flawed app handoff cannot earn a speed advantage. Retain any slowdown.
    savings.push(app.clean ? saving : Math.min(0, saving));
  }
  const completed = savings.length;
  const medianSavingPercent = completed === 5 ? savings.sort((a,b) => a-b)[2] : null;
  const holds = [];
  if (sheet.mode === "practice") holds.push("Practice only");
  if (completed < 5) holds.push("Fewer than five comparable field pairs with raw setup and clean baselines");
  if (accurate < 4) holds.push("Fewer than four accurate unaided handoffs");
  if (medianSavingPercent !== null && medianSavingPercent < 25) holds.push("Median saving below 25%");
  if (eligible < 5) holds.push("Fewer than five independent field budget decisions");
  if (requests < 3) holds.push("Fewer than three price-informed pilot requests");
  return { decision: holds.length ? "HOLD" : "REVIEW_REQUIRED", holds, completed, accurate, medianSavingPercent,
    budgetDecisions: eligible, budgetRequests: requests };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = assess(JSON.parse(readFileSync(0, "utf8")));
    console.log(JSON.stringify(result, null, 2));
    if (result.holds.length) process.exitCode = 1;
  } catch {
    console.error("HOLD - invalid organiser worksheet");
    process.exitCode = 2;
  }
}
