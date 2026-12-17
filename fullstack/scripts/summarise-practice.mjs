import { readFileSync, statSync } from "node:fs";

const roles = ["diner", "business", "organiser"];
const outcomes = ["completed", "blocked", "partial"];

function readAttempt(path, seen) {
  if (!/\.json$/i.test(path) || /^[\\/]{2}/.test(path)) throw new Error();
  const file = statSync(path, { bigint: true });
  const id = `${file.dev}:${file.ino}`;
  if (!file.isFile() || file.size > 4096n || seen.has(id)) throw new Error();
  seen.add(id);

  const raw = readFileSync(path, "utf8");
  const record = JSON.parse(raw);
  // No allowed string contains a colon. Count separators too, since JSON.parse
  // silently overwrites duplicate keys in an otherwise valid export.
  if (!record || Array.isArray(record)) throw new Error();
  const { task, outcome, seconds, rating, repeatUse7d } = record;
  const fields = repeatUse7d === undefined ? 4 : 5;
  if (Object.keys(record).length !== fields || raw.split(":").length !== fields + 1 ||
      (repeatUse7d !== undefined && !["yes", "no"].includes(repeatUse7d))) throw new Error();
  const ms = Math.round(seconds * 1000);
  if (!roles.includes(task) || !outcomes.includes(outcome) ||
      !Number.isSafeInteger(ms) || ms < 0 || ms / 1000 !== seconds ||
      !Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error();
  return { task, outcome, ms, rating, repeatUse7d };
}

function median(values) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
}

function summarise(attempts) {
  const byRole = {};
  for (const role of roles) {
    const rows = attempts.filter(row => row.task === role);
    const duration = median(rows.map(row => row.ms));
    const ratings = rows.map(row => row.rating);
    byRole[role] = {
      attempts: rows.length,
      completed: rows.filter(row => row.outcome === "completed").length,
      blocked: rows.filter(row => row.outcome === "blocked").length,
      partial: rows.filter(row => row.outcome === "partial").length,
      medianSeconds: duration === null ? null : duration / 1000,
      medianUsefulness: median(ratings),
      meanUsefulness: ratings.length ? ratings.reduce((sum, n) => sum + n, 0) / ratings.length : null,
    };
  }
  const successes = attempts.filter(row =>
    row.task === "diner" && row.outcome === "completed" && row.ms < 30000
  ).length;
  const total = byRole.diner.attempts;
  const answered = attempts.filter(row => row.repeatUse7d !== undefined).length;
  const yes = attempts.filter(row => row.repeatUse7d === "yes").length;
  return {
    attempts: attempts.length,
    repeatUse7d: {
      yes, answered, unanswered: attempts.length - answered,
      rate: answered ? yes / answered : null,
      definition: "Self-reported meal planning on at least two of the seven days before the task, excluding practice.",
      limitations: "Voluntary answers count attempts. People and files can repeat. This cannot establish cohort retention.",
    },
    byRole,
    diner30s: { successes, attempts: total, successRate: total ? successes / total : null,
      definition: "Self-reported completion in under 30 seconds. Facilitator checks are not collected." },
  };
}

function main(paths) {
  if (!paths.length) {
    console.error("Usage: node scripts/summarise-practice.mjs <file.json> [more.json ...]");
    return 1;
  }
  const seen = new Set();
  const attempts = [];
  for (const [index, path] of paths.entries()) {
    try {
      attempts.push(readAttempt(path, seen));
    } catch {
      console.error(`Input #${index + 1} is invalid, unreadable or repeated. No report produced.`);
      return 1;
    }
  }
  console.log(JSON.stringify(summarise(attempts), null, 2));
  return 0;
}

process.exitCode = main(process.argv.slice(2));
