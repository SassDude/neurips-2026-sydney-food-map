import { z } from "zod";
import type { Pool } from "pg";

export const betaSignal = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("results"), shown: z.number().int().min(1).max(4), priced: z.number().int().min(0).max(4) }),
  z.strictObject({ kind: z.literal("decision"), seconds: z.number().int().min(0).max(7200) }),
  z.strictObject({ kind: z.literal("panel"), task: z.enum(["diner", "business", "organiser"]),
    outcome: z.enum(["completed", "partial", "blocked"]), rating: z.number().int().min(1).max(5),
    seconds: z.number().int().min(0).max(7200), within30s: z.boolean().optional() })
]).refine(signal => {
  if (signal.kind === "results") return signal.priced <= signal.shown;
  if (signal.kind !== "panel" || signal.within30s === undefined) return true;
  // A rounded 30 can represent either side of the threshold.
  return signal.task === "diner" && signal.outcome === "completed" &&
    (signal.within30s ? signal.seconds <= 30 : signal.seconds >= 30);
});

export { analyticsTable } from "./dining-schema";

export async function recordSignal(pool: Pool, signal: z.infer<typeof betaSignal>) {
  // Only count measured completions. Older clients lack the pre-rounding verdict.
  // Both counters advance atomically, with no extra timing or rating breakdown.
  const threshold = signal.kind === "panel" && signal.within30s !== undefined
    ? (signal.within30s ? "met" : "late") : null;
  const day = "(now() AT TIME ZONE 'Australia/Sydney')::date";
  await pool.query(`INSERT INTO wg_beta_daily AS stats
    (day,kind,task,outcome,samples,seconds,shown,priced,ratings)
    VALUES (${day},$1,$2,$3,1,$4,$5,$6,$7)
    ${threshold ? `, (${day},'diner30s','diner',$8,1,0,0,0,0)` : ""}
    ON CONFLICT (day,kind,task,outcome) DO UPDATE SET
    samples=stats.samples+1, seconds=stats.seconds+excluded.seconds,
    shown=stats.shown+excluded.shown, priced=stats.priced+excluded.priced,
    ratings=stats.ratings+excluded.ratings`, [
    signal.kind, signal.kind === "panel" ? signal.task : "", signal.kind === "panel" ? signal.outcome : "",
    signal.kind === "results" ? 0 : signal.seconds, signal.kind === "results" ? signal.shown : 0,
    signal.kind === "results" ? signal.priced : 0, signal.kind === "panel" ? signal.rating : 0,
    ...(threshold ? [threshold] : [])
  ]);
}
