// @vitest-environment node
import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { dinnerTable, handleDinner } from "../dinner-service";
import { dinnerVenues, planDinner, shortlistDinner, tablePreferences } from "../group-dinner";
import { loadAtlasData } from "../venues-data";
import { tableIdentity } from "../dinner-selections";
import { analyticsTable, betaSignal, recordSignal } from "../beta-analytics";

const connectionString = process.env.DINNER_TEST_DATABASE_URL;

it("rejects guest preferences in analytics", () => {
  for (const extra of [{ maxPerPerson: 75 }, { dietary: "vegetarian" }]) {
    expect(betaSignal.safeParse({ kind: "decision", seconds: 5, ...extra }).success).toBe(false);
  }
});

it.skipIf(!connectionString)("serialises votes across two independent Postgres pools and survives reconnects", async () => {
  const schema = "wg_test_" + randomUUID().replaceAll("-", "");
  const admin = new Pool({ connectionString });
  const connect = () => new Pool({ connectionString, options: "-c search_path=" + schema, max: 3 });
  const left = connect();
  const right = connect();
  const fresh = connect();
  function call(pool: Pool, method: string, id?: string, body?: unknown, token?: string) {
    return handleDinner(new Request("http://localhost/api/dinners", {
      method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: JSON.stringify(body)
    }), id, undefined, pool);
  }
  try {
    await admin.query("CREATE SCHEMA " + schema);
    await left.query(dinnerTable);
    await left.query(analyticsTable);
    expect(betaSignal.safeParse({ kind: "results", shown: 1, priced: 2 }).success).toBe(false);
    expect(betaSignal.safeParse({ kind: "decision", seconds: 5, name: "private" }).success).toBe(false);
    await Promise.all([left, right].map(pool => recordSignal(pool, { kind: "results", shown: 4, priced: 2 })));
    const summary = await left.query("SELECT samples, shown, priced FROM wg_beta_daily WHERE kind='results'");
    expect(summary.rows).toEqual([{ samples: "2", shown: "8", priced: "4" }]);
    await recordSignal(right, { kind: "panel", task: "business", outcome: "completed", rating: 4, seconds: 45 });
    const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const created = await call(left, "POST", undefined, { city: "sydney", date, event: "Supper", host: "Club", theme: "forest", size: 6 });
    expect(created.status).toBe(201);
    const { id, token } = await created.json();
    const privateVote = { alias: "Guest 0", first: "Thai", maxPerPerson: 75, dietary: "vegetarian" };
    expect((await call(left, "POST", id, { ...privateVote, maxPerPerson: "75" })).status).toBe(400);
    const votes = await Promise.all(Array.from({ length: 24 }, (_, index) =>
      call(index % 2 ? left : right, "POST", id, index < 2 ? privateVote :
        { alias: "Guest " + Math.floor(index / 2), first: "Thai" })));
    expect(votes.filter(vote => vote.ok)).toHaveLength(12);
    expect(votes.filter(vote => vote.status === 409)).toHaveLength(12);
    const issue = { cohost: "issue", cohostGeneration: null };
    const { cohostToken, cohostGeneration } = await (await call(left, "PATCH", id, issue, token)).json();
    expect((await call(right, "PATCH", id, issue, cohostToken)).status).toBe(403);
    const closed = await (await call(right, "PATCH", id, { closed: true }, cohostToken)).json();
    expect(closed).toMatchObject({ role: "cohost", hasCohost: true, closed: true });
    expect(closed).not.toHaveProperty("cohostHash");
    expect(closed).not.toHaveProperty("cohostToken");
    const table = planDinner(closed.votes, closed.size).tables.find(t => t.members.every(m => !m.maxPerPerson))!;
    const options = shortlistDinner(dinnerVenues(loadAtlasData("sydney").venues, "sydney"),
      table.cuisine, date, table.members.length, tablePreferences(table.members));
    const selection = { ...tableIdentity(closed.votes, table), venueId: options[0].venue.id };
    const change = { selection, planRevision: closed.planRevision };
    const race = await Promise.all([call(left, "PATCH", id, change, token), call(right, "PATCH", id, change, cohostToken)]);
    expect(race.map(r => r.status).sort()).toEqual([200, 409]);
    const rotations = await Promise.all([left, right].map(pool =>
      call(pool, "PATCH", id, { ...issue, cohostGeneration }, token)));
    expect(rotations.map(r => r.status).sort()).toEqual([200, 409]);
    const rotated = await rotations.find(r => r.ok)!.json();
    expect((await call(right, "GET", id, undefined, cohostToken)).status).toBe(403);
    await Promise.all([left.end(), right.end()]);
    const ballot = await (await call(fresh, "GET", id)).json();
    expect(ballot).toMatchObject({ host: "Club", theme: "forest", closed: true });
    expect(ballot.votes).toBeUndefined();
    expect(ballot).not.toHaveProperty("venueSelections");
    expect(ballot).not.toHaveProperty("cohostHash");
    expect(JSON.stringify(ballot)).not.toMatch(/maxPerPerson|dietary|vegetarian/);
    const helper = await call(fresh, "GET", id, undefined, rotated.cohostToken);
    expect(helper.ok).toBe(true);
    expect((await helper.json()).votes).toContainEqual(privateVote);
    const revoked = await (await call(fresh, "PATCH", id, { cohost: "revoke", cohostGeneration: rotated.cohostGeneration }, token)).json();
    expect(revoked).toMatchObject({ role: "owner", hasCohost: false });
    expect((await call(fresh, "PATCH", id, { closed: false }, rotated.cohostToken)).status).toBe(403);
    const organiser = await (await call(fresh, "GET", id, undefined, token)).json();
    expect(organiser.votes).toHaveLength(12);
    expect(organiser.venueSelections).toEqual([selection]);
    expect(organiser.votes).toContainEqual(privateVote);
  } finally {
    await Promise.allSettled([left.end(), right.end(), fresh.end()]);
    await admin.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    await admin.end();
  }
});
