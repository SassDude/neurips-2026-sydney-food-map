import type { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { betaSignal, recordSignal } from "../beta-analytics";

const completed = { kind: "panel", task: "diner", outcome: "completed", rating: 4, seconds: 30 };

it.each([[true, "met"], [false, "late"], [undefined, null]] as const)(
  "writes one atomic aggregate statement for within30s=%s", async (within30s, bucket) => {
    const query = vi.fn();
    const signal = betaSignal.parse(within30s === undefined ? completed : { ...completed, within30s });
    await recordSignal({ query } as unknown as Pool, signal);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, values] = query.mock.calls[0];
    expect(sql.includes("'diner30s'")).toBe(bucket !== null);
    expect(values).toEqual(["panel", "diner", "completed", 30, 0, 0, 4, ...(bucket ? [bucket] : [])]);
  });

it("rejects inconsistent thresholds and identifying fields", () => {
  for (const extra of [{ seconds: 31 }, { seconds: 29, within30s: false }, { task: "business" },
    { outcome: "partial" }, { outcome: "blocked" }, { userId: "private" }]) {
    expect(betaSignal.safeParse({ ...completed, within30s: true, ...extra }).success).toBe(false);
  }
});
