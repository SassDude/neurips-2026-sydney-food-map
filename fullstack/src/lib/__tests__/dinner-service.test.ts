// @vitest-environment node
import { afterEach, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleDinner } from "../dinner-service";
import { migrateDinners } from "../../../scripts/migrate-dinners.mjs";
import { dinnerVenues, planDinner, shortlistDinner } from "../group-dinner";
import { loadAtlasData } from "../venues-data";

const directory = mkdtempSync(join(tmpdir(), "wg-ballots-"));
afterEach(() => rmSync(directory, { recursive: true, force: true }));

function call(method: string, id?: string, body?: unknown, token?: string, receipt?: string) {
  return handleDinner(new Request("https://example.org/api/dinners", {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(receipt ? { "X-Vote-Receipt": receipt } : {}) },
    body: JSON.stringify(body)
  }), id, directory);
}

it("recovers a committed vote after co-host closure without changing the shared plan", async () => {
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const { id, token } = await (await call("POST", undefined, { city: "sydney", event: "Dinner", date, size: 4 })).json();
  const receipt = "a".repeat(64);
  const vote = { alias: "Fern", first: "Thai", dietary: "vegan", maxPerPerson: 40 };
  const send = (body = vote, key = receipt) => call("POST", id, body, undefined, key);
  expect((await send(vote, "bad")).status).toBe(400);
  expect((await send()).ok).toBe(true);
  expect((await send(vote, "b".repeat(64))).status).toBe(409);
  expect((await send({ ...vote, alias: "Jo" })).status).toBe(409);
  expect((await send({ ...vote, maxPerPerson: 50 })).status).toBe(409);
  const issue = await (await call("PATCH", id, { cohost: "issue", cohostGeneration: null }, token)).json();
  expect(issue).not.toHaveProperty("voteReceipts");
  const closed = await (await call("PATCH", id, { closed: true }, issue.cohostToken)).json();
  expect(closed).toMatchObject({ votes: [vote], closed: true, planRevision: 1 });
  expect(await (await send()).json()).toEqual({ accepted: true });
  expect(await (await call("GET", id, undefined, issue.cohostToken)).json()).toEqual(closed);
  const guest = await (await call("GET", id)).json();
  expect(guest).not.toHaveProperty("voteReceipts");
  expect(guest).not.toHaveProperty("voteReceived");
  expect(await (await call("GET", id, undefined, undefined, receipt)).json()).toEqual({ ...guest, voteReceived: true });
  const file = join(directory, "votes.sqlite");
  const target = { query: async () => ({ rows: [{ present: false }] }) };
  expect(await migrateDinners(target, file)).toMatchObject({ mode: "dry-run", wouldInsert: 1 });
  const db = new DatabaseSync(file);
  try {
    const stored = String(db.prepare("SELECT data FROM dinners WHERE id = ?").get(id)?.data);
    expect(stored).not.toContain(receipt);
    const row = JSON.parse(stored);
    row.voteReceipts = { ["c".repeat(64)]: 1 };
    db.prepare("UPDATE dinners SET data = ? WHERE id = ?").run(JSON.stringify(row), id);
  } finally {
    db.close();
  }
  await expect(migrateDinners(target, file)).rejects.toThrow("Invalid SQLite dinner");
});

it("shares proposals privately, checks revisions and drops only reshuffled tables", async () => {
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const { id, token } = await (await call("POST", undefined, { city: "sydney", event: "Dinner", date, size: 4 })).json();
  const add = (alias: string, first = "Thai") => call("POST", id, { alias, first });
  await add("A");
  await add("B");
  const { cohostToken, planRevision, cohostGeneration } = await (await call("PATCH", id, { cohost: "issue", cohostGeneration: null }, token)).json();
  const venues = dinnerVenues(loadAtlasData("sydney").venues, "sydney");
  const venueId = shortlistDinner(venues, "Thai", date, 2)[0].venue.id;
  const selection = { venueId, seats: [0, 1], cuisine: "Thai" };
  const edit = { selection, planRevision };
  const read = async () => (await call("GET", id, undefined, token)).json();
  expect((await call("PATCH", id, edit)).status).toBe(403);
  expect((await call("PATCH", id, { selection }, token)).status).toBe(400);
  expect((await call("PATCH", id, { ...edit, selection: { ...selection, venueId: "unknown" } }, token)).status).toBe(400);
  expect((await call("PATCH", id, edit, cohostToken)).status).toBe(200);
  expect((await call("PATCH", id, edit, token)).status).toBe(409);
  expect((await read()).venueSelections).toEqual([selection]);
  expect(await (await call("GET", id)).text()).not.toMatch(/venueSelections|planRevision|venueId/);
  const previous = (await read()).planRevision;
  const other = (await read()).cuisines.find((name: string) => name !== "Thai");
  expect((await add("C", other)).status).toBe(200);
  expect((await read()).venueSelections).toEqual([selection]);
  expect((await call("PATCH", id, { selection, planRevision: previous }, token)).status).toBe(409);
  await call("PATCH", id, { cohost: "revoke", cohostGeneration }, token);
  expect((await call("PATCH", id, edit, cohostToken)).status).toBe(403);
  await add("D");
  expect((await read()).venueSelections).toEqual([]);
  expect((await call("PATCH", id, { selection, planRevision: (await read()).planRevision }, token)).status).toBe(409);
});

it("persists six separate replies, limits vote details to the organiser and supports closing and reopening", async () => {
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const input = { city: "sydney", event: "Thursday dinner", date, size: 6 };
  expect((await call("POST", undefined, { ...input, date: "2020-01-01" })).status).toBe(400);
  const created = await call("POST", undefined, input);
  expect(created.status).toBe(201);
  const { id, token } = await created.json();
  const vote = { alias: "Guest0", first: "Thai" };
  expect((await call("POST", id, { ...vote, first: "Fake" })).ok).toBe(false);
  const responses = await Promise.all(Array.from({ length: 6 }, (_, index) =>
    call("POST", id, { ...vote, alias: "Guest" + index })));
  expect(responses.every(response => response.ok)).toBe(true);
  expect((await call("POST", id, { ...vote, alias: "guest0" })).status).toBe(409);
  const guest = await (await call("GET", id)).json();
  expect(guest.votes).toBeUndefined();
  expect(guest.token).toBeUndefined();
  expect((await call("GET", id, undefined, "wrong")).status).toBe(403);
  expect((await call("PATCH", id, { closed: true })).status).toBe(403);
  expect((await call("PATCH", id, { seats: [0] })).status).toBe(403);
  expect((await call("PATCH", id, { seats: [6] }, token)).status).toBe(400);
  await call("PATCH", id, { seats: [0, 1] }, token);
  await call("PATCH", id, { seats: [1, 2] }, token);
  expect((await (await call("GET", id)).json()).referred).toBeUndefined();
  const organiser = await (await call("PATCH", id, { closed: true }, token)).json();
  expect(organiser.referred).toEqual([0, 1, 2]);
  expect(planDinner(organiser.votes, 6).tables[0].members).toHaveLength(6);
  expect((await call("POST", id, { ...vote, alias: "Later" })).status).toBe(409);
  expect((await call("PATCH", id, { closed: false }, token)).ok).toBe(true);
  expect((await call("POST", id, { ...vote, alias: "Later" })).ok).toBe(true);
});

it("rejects invalid preferences without consuming the nickname and stores only supplied values", async () => {
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const { id, token } = await (await call("POST", undefined, { city: "sydney", event: "Dinner", date, size: 6 })).json();
  const vote = { alias: "Lee", first: "Thai" };
  for (const maxPerPerson of [0, -1, 10000, 1.2, "30", "", true, null, [45]]) {
    expect((await call("POST", id, { ...vote, maxPerPerson })).status).toBe(400);
  }
  for (const dietary of ["", "Vegan", " vegan", "other", null, ["vegan"], 1]) {
    expect((await call("POST", id, { ...vote, dietary })).status).toBe(400);
  }
  expect((await call("POST", id, { ...vote, allergies: "other" })).status).toBe(400);
  const votes = [vote, { ...vote, alias: "Fern", maxPerPerson: 1 },
    { ...vote, alias: "Sam", dietary: "vegetarian" },
    { ...vote, alias: "Jo", maxPerPerson: 9999, dietary: "gluten-free" }];
  for (const reply of votes) expect(await (await call("POST", id, reply)).json()).toEqual({ accepted: true });
  expect((await (await call("GET", id, undefined, token)).json()).votes).toEqual(votes);
  expect(await (await call("GET", id)).text()).not.toMatch(/votes|maxPerPerson|dietary|gluten-free/);
});

it("lets only the owner issue, rotate and revoke cohost access without losing guest replies", async () => {
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const { id, token } = await (await call("POST", undefined, { city: "sydney", event: "Dinner", date, size: 6 })).json();
  const get = (key?: string) => call("GET", id, undefined, key);
  const patch = (key: string | undefined, body: unknown) => call("PATCH", id, body, key);
  const issue = { cohost: "issue", cohostGeneration: null };
  const revoke = { cohost: "revoke", cohostGeneration: null };
  const vote = { alias: "Sam", first: "Thai", maxPerPerson: 65, dietary: "vegan" };
  const digest = (key: string) => createHash("sha256").update(key).digest("hex");
  function stored() {
    const db = new DatabaseSync(join(directory, "votes.sqlite"), { readOnly: true });
    try {
      return String(db.prepare("SELECT data FROM dinners WHERE id = ?").get(id)?.data);
    } finally {
      db.close();
    }
  }
  expect(await (await get(token)).json()).toMatchObject({ role: "owner", hasCohost: false });
  expect((await patch(undefined, issue)).status).toBe(403);
  expect((await patch(token, { ...issue, closed: true })).status).toBe(400);
  expect((await patch(token, { cohost: "issue" })).status).toBe(400);
  expect((await patch(token, revoke)).status).toBe(409);
  const issued = await (await patch(token, issue)).json();
  const key = issued.cohostToken;
  expect(key).toMatch(/^[0-9a-f]{64}$/);
  expect(key).not.toBe(token);
  expect(issued).toMatchObject({ role: "owner", hasCohost: true });
  expect(issued.cohostGeneration).toMatch(/^[0-9a-f]{64}$/);
  expect((await get(issued.cohostGeneration)).status).toBe(403);
  expect(stored()).toContain(digest(key));
  expect(stored()).not.toContain(key);
  expect((await get(digest(key))).status).toBe(403);
  for (const action of [issue, revoke]) expect((await patch(key, action)).status).toBe(403);
  expect((await call("POST", id, vote, key)).status).toBe(403);
  const accepted = await (await call("POST", id, vote)).json();
  expect(accepted).toEqual({ accepted: true });
  const guest = await (await get()).json();
  for (const field of ["votes", "referred", "role", "hasCohost"]) expect(guest).not.toHaveProperty(field);
  const cohost = await (await get(key)).json();
  expect(cohost).toMatchObject({ role: "cohost", hasCohost: true, votes: [vote] });
  const closed = await (await patch(key, { closed: true })).json();
  expect(closed).toMatchObject({ role: "cohost", hasCohost: true, closed: true });
  expect((await call("POST", id, { ...vote, alias: "Lee" })).status).toBe(409);
  const reopened = await (await patch(key, { closed: false })).json();
  expect(reopened.closed).toBe(false);
  const referral = await (await patch(key, { seats: [0] })).json();
  expect(referral.referred).toEqual([0]);
  const owner = await (await get(token)).json();
  expect(owner).toMatchObject({ role: "owner", hasCohost: true, referred: [0] });
  expect(owner.cohostGeneration).toBe(issued.cohostGeneration);
  expect((await patch(token, issue)).status).toBe(409);
  const rotate = { ...issue, cohostGeneration: issued.cohostGeneration };
  const rotated = await (await patch(token, rotate)).json();
  const snapshot = stored();
  for (const cohost of ["issue", "revoke"]) {
    expect((await patch(token, { ...rotate, cohost })).status).toBe(409);
    expect(stored()).toBe(snapshot);
  }
  const replacement = rotated.cohostToken;
  expect(replacement).not.toBe(key);
  expect(rotated.cohostGeneration).toBeTruthy();
  expect(rotated.cohostGeneration).not.toBe(issued.cohostGeneration);
  expect((await (await patch(token, { closed: false })).json()).cohostGeneration).toBe(rotated.cohostGeneration);
  expect((await get(key)).status).toBe(403);
  expect((await patch(key, { closed: true })).status).toBe(403);
  expect((await get(replacement)).status).toBe(200);
  const revoked = await (await patch(token, { ...revoke, cohostGeneration: rotated.cohostGeneration })).json();
  expect(revoked).toMatchObject({ role: "owner", hasCohost: false, votes: [vote], referred: [0], closed: false });
  expect(stored()).not.toContain(digest(replacement));
  expect((await get(replacement)).status).toBe(403);
  expect((await patch(replacement, { seats: [0] })).status).toBe(403);
  expect(revoked.cohostGeneration).toMatch(/^[0-9a-f]{64}$/);
  expect(revoked.cohostGeneration).not.toBe(rotated.cohostGeneration);
  expect((await patch(token, issue)).status).toBe(409);
  expect(await (await get()).text()).not.toContain(revoked.cohostGeneration);
  expect((await (await get(token)).json()).cohostGeneration).toBe(revoked.cohostGeneration);
  expect((await patch(token, { ...issue, cohostGeneration: revoked.cohostGeneration })).status).toBe(200);
  const ordinary = [accepted, guest, cohost, owner, closed, reopened, referral, revoked];
  for (const response of [accepted, guest, cohost, closed, reopened, referral])
    expect(response).not.toHaveProperty("cohostGeneration");
  for (const secret of [token, key, replacement]) expect(JSON.stringify(ordinary)).not.toContain(secret);
  for (const response of ordinary) expect(response).not.toHaveProperty("cohostToken");
  const responses = JSON.stringify([...ordinary, issued, rotated]);
  for (const secret of [token, key, replacement]) expect(responses).not.toContain(digest(secret));
});
