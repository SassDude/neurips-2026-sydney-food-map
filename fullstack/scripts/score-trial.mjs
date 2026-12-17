import { readFileSync } from "node:fs";

const targets = { diner: 50, organiser: 3, restaurant: 5 };
const devices = ["iphone-safari", "android", "desktop"];
const header = ["candidate", "withdrawals", "excludedRepeats", "openCritical", "openMajor",
  "openMinor", "releaseEvidence", "skipsReviewed", "partnerFailuresReviewed", "rows"];
const fields = ["candidate", "code", "role", "device", "source", "agreed", "firstAttempt",
  "checks", "outcome", "help", "ms", "satisfaction"];

function requireValid(ok) {
  if (!ok) throw new Error("Invalid trial worksheet");
}

function exact(record, keys) {
  requireValid(record && typeof record === "object" && !Array.isArray(record) &&
    Object.keys(record).length === keys.length && keys.every(key => Object.hasOwn(record, key)));
}

const count = n => Number.isSafeInteger(n) && n >= 0;
const percent = (n, total) => total ? 100 * n / total : null;

function summarise(rows, role) {
  const group = rows.filter(row => row.role === role);
  const attempts = group.length;
  const unaided = group.filter(row => row.outcome === "complete" && !row.help);
  const timed = unaided.filter(row => row.ms !== null && row.ms < 30000).length;
  const ratings = group.filter(row => row.satisfaction !== "skip");
  const points = ratings.reduce((sum, row) => sum + row.satisfaction, 0);
  const responses = ratings.length;
  const elapsedMs = group.map(row => row.ms).filter(ms => ms !== null).sort((a, b) => a - b);
  return {
    attempts, target: targets[role],
    complete: group.filter(row => row.outcome === "complete").length,
    partial: group.filter(row => row.outcome === "partial").length,
    blocked: group.filter(row => row.outcome === "blocked").length,
    assisted: group.filter(row => row.help).length,
    unassistedComplete: unaided.length, unassistedPercent: percent(unaided.length, attempts),
    missingTimes: attempts - elapsedMs.length,
    ...(role === "diner" ? { timed, timedPercent: percent(timed, attempts) } : { elapsedMs }),
    points, responses, skips: attempts - responses,
    coveragePercent: percent(responses, attempts), mean: responses ? points / responses : null,
  };
}

export function scoreTrial(raw) {
  const sheet = JSON.parse(raw);
  exact(sheet, header);
  const { candidate, rows, withdrawals, excludedRepeats, openCritical, openMajor, openMinor,
    releaseEvidence, skipsReviewed, partnerFailuresReviewed } = sheet;
  requireValid(Array.isArray(rows) && typeof candidate === "string" && /^[a-f0-9]{7,64}$/.test(candidate));
  // No permitted string contains a colon. Catch duplicate keys lost by JSON.parse.
  requireValid(raw.split(":").length === 1 + header.length + fields.length * rows.length);
  requireValid([withdrawals, excludedRepeats, openCritical, openMajor, openMinor].every(count));
  requireValid([releaseEvidence, skipsReviewed, partnerFailuresReviewed].every(v => typeof v === "boolean"));
  const seen = new Set();
  for (const row of rows) {
    exact(row, fields);
    const { code, role, device, checks, outcome, help, ms, satisfaction } = row;
    requireValid(row.candidate === candidate && row.source === "real" &&
      row.agreed === true && row.firstAttempt === true);
    requireValid(typeof code === "string" && /^[a-f0-9]{16}$/.test(code) && !seen.has(code));
    seen.add(code);
    requireValid(typeof role === "string" && Object.hasOwn(targets, role) && devices.includes(device));
    requireValid(typeof help === "boolean" && (ms === null || count(ms)));
    requireValid(satisfaction === "skip" || (Number.isInteger(satisfaction) && satisfaction >= 1 && satisfaction <= 5));
    requireValid(typeof checks === "string" && /^[01]+$/.test(checks) &&
      checks.length === (role === "diner" ? 4 : 5));
    requireValid(["complete", "partial", "blocked"].includes(outcome) &&
      (outcome === "complete") === !checks.includes("0") &&
      (outcome !== "partial" || checks.includes("1")));
  }

  const cohorts = Object.fromEntries(Object.keys(targets).map(role => [role, summarise(rows, role)]));
  const { diner, organiser, restaurant } = cohorts;
  const holds = [];
  for (const [role, group] of Object.entries(cohorts)) {
    if (group.attempts < group.target) holds.push(`Incomplete ${role} cohort`);
  }
  if (devices.some(device => !rows.some(row => row.device === device))) holds.push("Missing device coverage");
  if (!diner.attempts || diner.timed * 10 < diner.attempts * 9) holds.push("Diner timing");
  if (!diner.responses) holds.push("No diner ratings");
  else if (2 * diner.points < 9 * diner.responses) holds.push("Diner satisfaction");
  if (!skipsReviewed && Object.values(cohorts).some(group => group.skips)) holds.push("Review skips");
  if (!partnerFailuresReviewed && [organiser, restaurant].some(group => group.partial || group.blocked))
    holds.push("Review partner failures");
  if (openCritical || openMajor) holds.push("Open critical or major incidents");
  if (!releaseEvidence) holds.push("Missing release evidence");
  return { decision: holds.length ? "HOLD" : "REVIEW_REQUIRED", holds, cohorts,
    withdrawals, excludedRepeats, openCritical, openMajor, openMinor };
}

if (import.meta.main) {
  try {
    requireValid(process.argv.length === 2);
    const report = scoreTrial(readFileSync(0, "utf8"));
    console.log(JSON.stringify(report, null, 2));
    if (report.holds.length) process.exitCode = 1;
  } catch {
    console.error("HOLD - invalid trial worksheet on stdin");
    process.exitCode = 2;
  }
}
