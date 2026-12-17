import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "practice-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

const diner = { task: "diner", outcome: "completed", seconds: 30, rating: 4 };
function save(name: string, data: unknown) {
  const path = join(dir, name + ".json");
  writeFileSync(path, typeof data === "string" ? data : JSON.stringify(data));
  return path;
}
function run(...paths: string[]) {
  return spawnSync(process.execPath, ["scripts/summarise-practice.mjs", ...paths], { encoding: "utf8" });
}

it("uses only named files and includes every diner outcome in the 30s denominator", () => {
  save("ignored", diner);
  const result = run(
    save("private-a", diner),
    save("b", { ...diner, seconds: 30.001, rating: 5 }),
    save("c", { ...diner, outcome: "blocked", seconds: 0, rating: 1 }),
    save("d", { ...diner, outcome: "partial", seconds: 15, rating: 3 }),
    save("e", { ...diner, task: "business", seconds: 2 }),
  );
  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");
  expect(result.stdout).not.toContain("private");
  expect(JSON.parse(result.stdout)).toEqual({
    attempts: 5,
    repeatUse7d: { yes: 0, answered: 0, unanswered: 5, rate: null,
      definition: expect.stringContaining("seven days"), limitations: expect.stringContaining("cohort retention") },
    diner30s: { successes: 0, attempts: 4, successRate: 0, definition: expect.stringContaining("Self-reported") },
    byRole: {
      diner: { attempts: 4, completed: 2, blocked: 1, partial: 1,
        medianSeconds: 22.5, medianUsefulness: 3.5, meanUsefulness: 3.25 },
      business: { attempts: 1, completed: 1, blocked: 0, partial: 0,
        medianSeconds: 2, medianUsefulness: 4, meanUsefulness: 4 },
      organiser: { attempts: 0, completed: 0, blocked: 0, partial: 0,
        medianSeconds: null, medianUsefulness: null, meanUsefulness: null },
    },
  });
});

it("keeps equal attempts in separate files and preserves uncapped practice time", () => {
  const row = { ...diner, task: "organiser", seconds: 7200.125 };
  const report = JSON.parse(run(save("a", row), save("b", row)).stdout);
  expect(report.byRole.organiser).toMatchObject({ attempts: 2, medianSeconds: 7200.125 });
  expect(report.diner30s.successRate).toBeNull();
});

it("uses only explicit answers across roles and outcomes", () => {
  const report = JSON.parse(run(save("legacy", diner),
    save("a", { ...diner, repeatUse7d: "yes", outcome: "blocked" }),
    save("b", { ...diner, repeatUse7d: "no", task: "business" })).stdout);
  expect(report.repeatUse7d).toMatchObject({ yes: 1, answered: 2, unanswered: 1, rate: 0.5 });
});

it.each([
  { ...diner, repeatUse7d: null }, { ...diner, repeatUse7d: "private" },
  { ...diner, repeatUse7d: "yes", email: "private" },
  JSON.stringify(diner).replace("{", '{"repeatUse7d":"yes","repeatUse7d":"no",'),
  null, [diner], "private malformed", { ...diner, email: "private" },
  { ...diner, rating: undefined }, { ...diner, task: "__proto__" },
  { ...diner, outcome: "private" }, { ...diner, seconds: "30" },
  { ...diner, seconds: -1 }, { ...diner, seconds: 0.0001 },
  { ...diner, rating: 0 }, { ...diner, rating: 6 }, { ...diner, rating: 1.5 },
  { ...diner, rating: "4" }, JSON.stringify(diner).replace("{", '{"task":"private",'),
].map(data => ({ data })))("rejects invalid export #$# without disclosing input", ({ data }) => {
  const result = run(save("valid", diner), save("private", data));
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toMatch(/^Input #2 /);
  expect(result.stderr).not.toContain("private");
});

it("requires explicit readable files and rejects the same file twice", () => {
  const file = save("private", diner);
  for (const paths of [[], [dir], [join(dir, "private.json.missing.json")], [file, file]]) {
    const result = run(...paths);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).not.toContain("private");
  }
});
