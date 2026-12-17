// Node 24: node scripts/hosted-restore.mjs < private-report.json
// Set EXPECTED_PILOT_SHA256 independently. See test-hosted-restore.mjs for the schema.
// Use stable opaque SHA-256 fingerprints of each store identity and of each
// synthetic record (including manifest digest, check name, keys, relationships
// and values). Compare a
// source read with a fresh target read after disconnecting and reconnecting.
// Unsigned observations support review only. They cannot prove a restore.
import { readFileSync } from "node:fs";
import { parseObservations } from "./observation-json.mjs";

function exact(value, keys) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function restored(store, records, now) {
  if (!exact(store, ["source", "target", "sourceSha256", "targetSha256",
    "restoredAtMs", "reconnectedAtMs", "checkedAtMs", "checks"])) return false;
  const { source, target, sourceSha256, targetSha256, restoredAtMs, reconnectedAtMs,
    checkedAtMs, checks } = store;
  return source === "hosted-candidate" && target === "isolated" &&
    digest(sourceSha256) && digest(targetSha256) && sourceSha256 !== targetSha256 &&
    [restoredAtMs, reconnectedAtMs, checkedAtMs].every(Number.isSafeInteger) &&
    0 < restoredAtMs && restoredAtMs < reconnectedAtMs && reconnectedAtMs < checkedAtMs &&
    checkedAtMs <= now && now - checkedAtMs < 15 * 60_000 &&
    exact(checks, records) && records.every(key => {
      const check = checks[key];
      return exact(check, ["beforeSha256", "afterSha256"]) &&
        digest(check.beforeSha256) && check.beforeSha256 === check.afterSha256;
    }) && new Set(records.map(key => checks[key].beforeSha256)).size === records.length;
}

export function validateHostedRestore(raw, expected, now = Date.now()) {
  try {
    const report = parseObservations(raw);
    return exact(report, ["manifestSha256", "postgres", "convex"]) &&
      digest(expected) && report.manifestSha256 === expected &&
      restored(report.postgres, ["guestVote"], now) &&
      restored(report.convex, ["claim", "ownership", "offer"], now) &&
      new Set([expected, ...[report.postgres, report.convex].flatMap(store => [
        store.sourceSha256, store.targetSha256,
        ...Object.values(store.checks).map(check => check.beforeSha256)
      ])]).size === 9;
  } catch {
    return false;
  }
}

if (import.meta.main) {
  let evidenceValid = false;
  try {
    evidenceValid = process.argv.length === 2 && !process.stdin.isTTY &&
      validateHostedRestore(readFileSync(0, "utf8"), process.env.EXPECTED_PILOT_SHA256);
  } catch {
    // Do not print input, file names or parse errors.
  }
  console.log(JSON.stringify({ evidenceValid }));
  if (!evidenceValid) process.exitCode = 1;
}
