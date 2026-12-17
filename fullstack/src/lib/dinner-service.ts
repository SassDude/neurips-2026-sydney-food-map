import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import { dinnerTable } from "./dining-schema";
import { dinnerPreferenceFields } from "./dinner-preferences";
export { dinnerTable };
import { z } from "zod";
import { ballotCuisines, dinnerVenues, parseDinnerVotes, planDinner, shortlistDinner, tablePreferences, type DinnerVote } from "./group-dinner";
import { sameTable, tableIdentity, venueSelection, type VenueSelection } from "./dinner-selections";
import { loadAtlasData } from "./venues-data";

const eventSchema = z.object({
  city: z.enum(["sydney", "melbourne"]),
  event: z.string().trim().min(1).max(80),
  host: z.string().trim().max(60).optional(),
  theme: z.enum(["berry", "forest", "navy"]).optional(),
  date: z.iso.date(),
  size: z.number().int().min(2).max(12)
}).strict();
const choice = z.string().trim().max(100).regex(/^[^|\r\n]*$/);
const voteSchema = z.object({
  alias: z.string().trim().normalize().min(1).max(32).regex(/^[^|@\p{C}]+$/u),
  first: choice,
  second: choice.optional(),
  ...dinnerPreferenceFields
}).strict();
type Dinner = z.infer<typeof eventSchema> & {
  id: string;
  cuisines: string[];
  closed: boolean;
  votes: DinnerVote[];
  referred?: number[];
  venueSelections?: VenueSelection[];
  planRevision?: number;
};

const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Australia/Sydney" });
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
// Stable across plan edits and legacy rows. Never return the stored verifier.
function cohostAccess(role: string | undefined, verifier?: string, revokedGeneration?: string) {
  return {
    role, hasCohost: !!verifier,
    cohostGeneration: role === "owner" ? (verifier ? hash("cohost-generation:" + verifier) : revokedGeneration) : undefined
  };
}
const reply = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" }
});
const fail = (error: string, status = 400) => reply({ error }, status);

type Stored = { owner: string; data: string };
type Change = { response: Response; write?: Stored & { id: string; date: string } };
function processDinner(row: Stored | undefined, request: Request, id: string | undefined, body: unknown, today: string): Response | Change {
  if (!id) {
    const input = eventSchema.safeParse(body);
    if (!input.success || input.data.date < today) return fail("Enter an event name, today or a later date and a table size from 2 to 12.");
    const { city, date } = input.data;
    if (Date.parse(date) > Date.now() + 366 * 86400000) return fail("Choose a date in the next year.");
    const venues = dinnerVenues(loadAtlasData(city).venues, city);
    const cuisines = [...new Set(venues.flatMap(ballotCuisines))].sort();
    if (!cuisines.length) return fail("No dinner venues available.", 503);
    const token = randomBytes(32).toString("hex");
    const dinner: Dinner = { ...input.data, id: randomBytes(16).toString("hex"), cuisines, closed: false, votes: [] };
    return { response: reply({ id: dinner.id, token }, 201),
      write: { id: dinner.id, owner: hash(token), date, data: JSON.stringify(dinner) } };
  }
  if (!row) return fail("Dinner not found or expired.", 404);
  // Keep the credential separate from every response, including guest reads.
  const stored = JSON.parse(String(row.data)) as Dinner & {
    cohostHash?: string; revokedGeneration?: string; voteReceipts?: Record<string, number>
  };
  const { cohostHash, revokedGeneration, voteReceipts, ...dinner } = stored;
  const auth = request.headers.get("authorization");
  const digest = auth?.startsWith("Bearer ") ? hash(auth.slice(7)) : undefined;
  const role = digest && digest === row.owner ? "owner" : digest && digest === cohostHash ? "cohost" : undefined;
  if ((auth !== null || request.method === "PATCH") && !role) return fail("Organiser access required.", 403);
  const expired = dinner.date < today;
  const receipt = request.method === "PATCH" ? null : request.headers.get("X-Vote-Receipt");
  if (receipt !== null && !/^[0-9a-f]{64}$/.test(receipt)) return fail("Invalid vote receipt.");
  const receiptKey = receipt && hash(id + ":" + receipt);
  const seat = receiptKey ? voteReceipts?.[receiptKey] : undefined;
  if (request.method === "GET") {
    const { votes, referred, venueSelections = [], planRevision = 0, ...details } = dinner;
    return reply({ ...details, closed: dinner.closed || expired,
      ...(seat !== undefined ? { voteReceived: true } : {}),
      ...(role ? { votes, referred, venueSelections, planRevision, ...cohostAccess(role, cohostHash, revokedGeneration) } : {}) });
  }
  if (expired && seat === undefined) return fail("This dinner has passed.", 409);
  let nextHash = cohostHash;
  let nextRevoked = revokedGeneration;
  let cohostToken: string | undefined;
  if (request.method === "PATCH") {
    const patch = z.union([
      z.strictObject({ selection: venueSelection, planRevision: z.number().int().nonnegative() }),
      z.strictObject({ cohost: z.enum(["issue", "revoke"]), cohostGeneration: z.string().regex(/^[0-9a-f]{64}$/).nullable() }),
      z.object({ closed: z.boolean() }).strict(),
      z.object({ seats: z.array(z.number().int().min(0).max(239)).min(1).max(12) }).strict()
    ]).safeParse(body);
    if (!patch.success) return fail("Invalid ballot change.");
    if ("selection" in patch.data) {
      const { selection, planRevision } = patch.data;
      const table = planDinner(dinner.votes, dinner.size).tables.find(t =>
        sameTable(tableIdentity(dinner.votes, t), selection));
      if (!table || planRevision !== (dinner.planRevision ?? 0))
        return fail("The plan changed. Refresh votes and choose again.", 409);
      const venues = dinnerVenues(loadAtlasData(dinner.city).venues, dinner.city);
      const options = shortlistDinner(venues, table.cuisine, dinner.date, table.members.length, tablePreferences(table.members));
      if (!options.some(option => option.venue.id === selection.venueId))
        return fail("Choose a venue from the current table shortlist.");
      dinner.venueSelections = [...(dinner.venueSelections ?? []).filter(s => !sameTable(s, selection)), selection];
      dinner.planRevision = planRevision + 1;
    } else if ("cohost" in patch.data) {
      if (role !== "owner") return fail("Owner access required.", 403);
      const current = cohostAccess(role, cohostHash, revokedGeneration).cohostGeneration ?? null;
      if (patch.data.cohostGeneration !== current || (patch.data.cohost === "revoke" && !cohostHash))
        return fail("Co-host access changed. Refresh votes before trying again.", 409);
      if (patch.data.cohost === "issue") cohostToken = randomBytes(32).toString("hex");
      nextHash = cohostToken ? hash(cohostToken) : undefined;
      // A delayed first issue (null generation) must not undo a subsequent revocation.
      nextRevoked = cohostToken ? undefined : randomBytes(32).toString("hex");
    } else if ("closed" in patch.data) dinner.closed = patch.data.closed;
    else {
      if (patch.data.seats.some(index => index >= dinner.votes.length)) return fail("Unknown seat.");
      dinner.referred = [...new Set([...(dinner.referred ?? []), ...patch.data.seats])];
    }
  } else {
    if (role === "cohost") return fail("Submit votes as a guest.", 403);
    const vote = voteSchema.safeParse(body);
    if (!vote.success) return fail("Check your nickname, cuisine and optional preferences. Enter a whole AUD amount from 1 to 9999 or leave it blank.");
    const { alias, first, second, ...preferences } = vote.data;
    // Seats are append-only. A lost acknowledgement can be recovered even after closure.
    if (seat !== undefined) {
      const saved = dinner.votes[seat];
      return saved.alias === alias && saved.first.toLowerCase() === first.toLowerCase() &&
        saved.second?.toLowerCase() === (second || undefined)?.toLowerCase() &&
        saved.maxPerPerson === preferences.maxPerPerson && saved.dietary === preferences.dietary
        ? reply({ accepted: true })
        : fail("Your earlier vote was received. Contact the organiser to change it.", 409);
    }
    if (dinner.closed) return fail("Voting is closed.", 409);
    if (dinner.votes.length >= 240) return fail("This ballot is full.", 409);
    try {
      const [added] = parseDinnerVotes([alias, first, second].join("|"), dinner.cuisines, dinner.votes);
      dinner.votes.push({ ...added, ...preferences });
      dinner.planRevision = (dinner.planRevision ?? 0) + 1;
      if (dinner.venueSelections?.length) {
        const tables = planDinner(dinner.votes, dinner.size).tables.map(t => tableIdentity(dinner.votes, t));
        dinner.venueSelections = dinner.venueSelections.filter(s => tables.some(t => sameTable(s, t)));
      }
    } catch {
      return fail("Nickname already used or invalid choices. Check your selections.", 409);
    }
  }
  return { response: reply(request.method === "PATCH"
    ? { venueSelections: [], planRevision: 0, ...dinner, ...cohostAccess(role, nextHash, nextRevoked), cohostToken } : { accepted: true }),
    write: { id, date: dinner.date, owner: row.owner, data: JSON.stringify({ ...dinner, cohostHash: nextHash, revokedGeneration: nextRevoked,
      voteReceipts: request.method === "POST" && receiptKey
        ? { ...voteReceipts, [receiptKey]: dinner.votes.length - 1 } : voteReceipts }) } };
}

let sharedPool: Pool | undefined;
export function diningPool(url: string) {
  if (!sharedPool) {
    sharedPool = new Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 5000, statement_timeout: 8000 });
    sharedPool.on("error", () => console.warn("An idle dining database connection was lost."));
  }
  return sharedPool;
}
let ready: Promise<unknown> | undefined;

async function sharedDinner(request: Request, id: string | undefined, body: unknown, today: string, pool: Pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = id ? (await client.query<Stored>(
      "SELECT owner, data FROM wg_dinners WHERE id = $1 AND evening >= $2::date - 30" +
      (request.method === "GET" ? "" : " FOR UPDATE"), [id, today])).rows[0] : undefined;
    const result = processDinner(row, request, id, body, today);
    if (!(result instanceof Response) && result.write) {
      const write = result.write;
      if (id) {
        await client.query("UPDATE wg_dinners SET data = $1 WHERE id = $2", [write.data, id]);
      } else {
        await client.query("DELETE FROM wg_dinners WHERE evening < $1::date - 30", [today]);
        await client.query("INSERT INTO wg_dinners (id, owner, evening, data) VALUES ($1,$2,$3,$4)",
          [write.id, write.owner, write.date, write.data]);
      }
    }
    await client.query("COMMIT");
    return result instanceof Response ? result : result.response;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function handleDinner(request: Request, id?: string, localDirectory?: string, testPool?: Pool) {
  const directory = localDirectory || process.env.DINNER_DATA_DIR;
  const url = !localDirectory && process.env.DINNER_DATABASE_URL;
  if (id !== undefined && !/^[0-9a-f]{32}$/.test(id)) return fail("Dinner not found.", 404);
  if (!url && !testPool && !directory && process.env.VERCEL) return fail("Live voting needs a persistent database. Use manual replies.", 503);
  let body: unknown;
  if (request.method !== "GET") {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("Expected JSON.", 415);
    const text = await request.text();
    if (text.length > 2048) return fail("Request too large.", 413);
    try { body = JSON.parse(text); } catch { return fail("Invalid JSON."); }
  }
  let db: DatabaseSync | undefined;
  try {
    const today = localDate.format(new Date());
    if (testPool) return await sharedDinner(request, id, body, today, testPool);
    if (url) {
      const pool = diningPool(url);
      ready ??= pool.query(dinnerTable).catch(error => { ready = undefined; throw error; });
      await ready;
      return await sharedDinner(request, id, body, today, pool);
    }
    const folder = directory || join(process.cwd(), ".dinners");
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    db = new DatabaseSync(join(folder, "votes.sqlite"));
    db.exec("PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS dinners (id TEXT PRIMARY KEY, owner TEXT, evening TEXT, data TEXT)");
    db.exec(request.method === "GET" ? "BEGIN" : "BEGIN IMMEDIATE");
    const row = id ? db.prepare("SELECT owner, data FROM dinners WHERE id = ? AND evening >= date(?, '-30 days')").get(id, today) as Stored | undefined : undefined;
    const result = processDinner(row, request, id, body, today);
    if (!(result instanceof Response) && result.write) {
      const write = result.write;
      if (id) db.prepare("UPDATE dinners SET data = ? WHERE id = ?").run(write.data, id);
      else {
        db.prepare("DELETE FROM dinners WHERE evening < date(?, '-30 days')").run(today);
        db.prepare("INSERT INTO dinners VALUES (?, ?, ?, ?)").run(write.id, write.owner, write.date, write.data);
      }
    }
    db.exec("COMMIT");
    return result instanceof Response ? result : result.response;
  } catch {
    return fail("Voting is temporarily unavailable. Please retry.", 503);
  } finally {
    db?.close();
  }
}
