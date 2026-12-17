import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { validateHostedRestore } from "./hosted-restore.mjs";

import {test} from "vitest";

const candidate = "a".repeat(64);
const now = Date.now();
function fixture() {
  const match = hex => ({ beforeSha256: hex.repeat(64), afterSha256: hex.repeat(64) });
  const store = (from, to, checks) => ({
    source: "hosted-candidate", target: "isolated",
    sourceSha256: from.repeat(64), targetSha256: to.repeat(64),
    restoredAtMs: now - 3000, reconnectedAtMs: now - 2000, checkedAtMs: now - 1000, checks
  });
  return {
    manifestSha256: candidate,
    postgres: store("1", "2", { guestVote: match("5") }),
    convex: store("3", "4", { claim: match("6"), ownership: match("7"), offer: match("8") })
  };
}

const valid = report => validateHostedRestore(JSON.stringify(report), candidate, now);

{
  test("each store and each check need independent fingerprints", () => {
    const report = fixture();
    report.convex.sourceSha256 = report.postgres.targetSha256;
    assert.equal(valid(report), false);
    const reused = fixture();
    reused.postgres.checks.guestVote = reused.convex.checks.claim;
    assert.equal(valid(reused), false);
  });
  test("requires an independent approved digest and strict sanitized JSON", () => {
    const raw = JSON.stringify(fixture());
    assert.equal(valid(fixture()), true);
    for (const expected of [undefined, "b".repeat(64), "short", [candidate]])
      assert.equal(validateHostedRestore(raw, expected, now), false);
    for (const input of ["", "null", "{", raw.replace("{", '{"manifestSha256":"wrong",'),
      raw.replace('"isolated"', '"production","target":"isolated"')])
      assert.equal(validateHostedRestore(input, candidate, now), false);
    assert.equal(valid({ ...fixture(), email: "private" }), false);
  });

  test("one claim observation cannot double as ownership evidence", () => {
    const report = fixture();
    report.convex.checks.ownership = report.convex.checks.claim;
    assert.equal(valid(report), false);
  });

  for (const name of ["postgres", "convex"]) {
    test(name + " requires distinct targets and fresh ordered reads after reconnect", () => {
      for (const patch of [
        { source: "local" }, { target: "production" }, { targetSha256: "url" },
        { targetSha256: fixture()[name].sourceSha256 }, { restoredAtMs: now },
        { reconnectedAtMs: undefined }, { reconnectedAtMs: now - 1000 },
        { checkedAtMs: now + 1 }, { restoredAtMs: now - 902000,
          reconnectedAtMs: now - 901000, checkedAtMs: now - 900000 },
        { checks: {} }, { connection: "secret" }
      ]) {
        const report = fixture();
        Object.assign(report[name], patch);
        assert.equal(valid(report), false);
      }
    });

    for (const key of Object.keys(fixture()[name].checks)) {
      test(key + " requires matching concrete fingerprints", () => {
        for (const value of [undefined, true, { passed: true },
          { beforeSha256: "", afterSha256: "" },
          { beforeSha256: candidate, afterSha256: "f".repeat(64) },
          { ...fixture()[name].checks[key], id: "private" }]) {
          const report = fixture();
          report[name].checks[key] = value;
          assert.equal(valid(report), false);
        }
      });
    }
  }

  test("CLI returns only a verdict and exits nonzero on private or malformed input", () => {
    for (const input of [JSON.stringify(fixture()), "secret", '{"secret":"private"}']) {
      const run = spawnSync(process.execPath, ["scripts/hosted-restore.mjs"], {
        input, encoding: "utf8", env: { ...process.env, EXPECTED_PILOT_SHA256: candidate }
      });
      const passed = input === JSON.stringify(fixture());
      assert.equal(run.status, passed ? 0 : 1);
      assert.equal(run.stderr, "");
      assert.equal(run.stdout.trim(), JSON.stringify({ evidenceValid: passed }));
    }
  });
}
