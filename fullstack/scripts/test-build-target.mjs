import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Substitute the child launcher before importing the wrapper. No real builds or deploys.
for (const [target, key, expected] of [
  ["production", "fixture", "convex"],
  ["production", "", "refused"],
  ["preview", "fixture", "refused"],
  ["development", "fixture", "refused"],
  ["", "fixture", "refused"],
  ["preview", " ", "next"]
]) {
  test(`${target || "local"} with ${key.trim() ? "a key" : "no key"} → ${expected}`, () => {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import child from "node:child_process";
      import { syncBuiltinESMExports } from "node:module";
      child.spawnSync = (_, args) => {
        console.log("mock " + (args[0].includes("convex") ? "convex" : "next"));
        return { status: 0 };
      };
      syncBuiltinESMExports();
      await import("./vercel-build.mjs");
    `], {
      cwd: fileURLToPath(new URL(".", import.meta.url)),
      env: { VERCEL_ENV: target, CONVEX_DEPLOY_KEY: key },
      encoding: "utf8"
    });
    assert.equal(result.status, expected === "refused" ? 1 : 0, result.stderr);
    if (expected === "refused") {
      assert.match(result.stderr, /Refusing/);
      assert.doesNotMatch(result.stdout, /mock /);
    } else assert.match(result.stdout, new RegExp("mock " + expected));
  });
}
