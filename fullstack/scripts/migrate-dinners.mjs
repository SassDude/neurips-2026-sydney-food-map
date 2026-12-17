// Stop SQLite writers before the final --apply and keep them stopped through cutover.
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { Client } from "pg";
import { z } from "zod";

import { dinnerTable } from "../src/lib/dining-schema.ts";
import { dinnerPreferenceFields } from "../src/lib/dinner-preferences.ts";
import { venueSelection } from "../src/lib/dinner-selections.ts";
const ballot = z.strictObject({
  id: z.string(),
  date: z.iso.date(),
  city: z.enum(["sydney", "melbourne"]),
  event: z.string().min(1).max(80),
  host: z.string().max(60).optional(),
  theme: z.enum(["berry", "forest", "navy"]).optional(),
  size: z.number().int().min(2).max(12),
  cuisines: z.array(z.string().min(1)).min(1),
  closed: z.boolean(),
  planRevision: z.number().int().nonnegative().optional(),
  venueSelections: z.array(venueSelection).max(120).optional(),
  cohostHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  revokedGeneration: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  voteReceipts: z.record(z.string().regex(/^[0-9a-f]{64}$/), z.number().int().nonnegative()).optional(),
  referred: z.array(z.number().int().min(0).max(239)).max(240).optional(),
  votes: z.array(z.strictObject({
    alias: z.string().min(1).max(32).regex(/^[^|@\p{C}]+$/u),
    first: z.string(),
    second: z.string().optional(),
    ...dinnerPreferenceFields
  })).max(240)
}).refine(row => !(row.cohostHash && row.revokedGeneration));

class MigrationError extends Error {}

function readSource(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db.prepare("SELECT id, owner, evening, data FROM dinners ORDER BY id").all();
    const ids = new Set();
    for (const { id, owner, evening, data } of rows) {
      const invalid = new MigrationError("Invalid SQLite dinner. Migration refused.");
      if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id) || ids.has(id) ||
          typeof owner !== "string" || !/^[0-9a-f]{64}$/.test(owner) || typeof data !== "string") throw invalid;
      ids.add(id);
      let dinner;
      try {
        dinner = ballot.parse(JSON.parse(data));
      } catch {
        throw invalid;
      }
      if (dinner.id !== id || dinner.date !== evening) throw invalid;
      const receipts = Object.values(dinner.voteReceipts ?? {});
      if (new Set(receipts).size !== receipts.length || receipts.some(index => index >= dinner.votes.length)) throw invalid;
      const seated = new Set();
      for (const { seats, cuisine } of dinner.venueSelections ?? []) {
        if (seats.length > dinner.size || !dinner.cuisines.includes(cuisine)) throw invalid;
        for (const seat of seats) {
          const vote = dinner.votes[seat];
          if (seated.has(seat) || !vote || (vote.first !== cuisine && vote.second !== cuisine)) throw invalid;
          seated.add(seat);
        }
      }
      const aliases = new Set();
      for (const { alias, first, second } of dinner.votes) {
        if (aliases.has(alias.toLowerCase()) || !dinner.cuisines.includes(first) ||
            (second !== undefined && (!dinner.cuisines.includes(second) || second === first))) throw invalid;
        aliases.add(alias.toLowerCase());
      }
    }
    return rows;
  } finally {
    db.close();
  }
}

export async function migrateDinners(client, file, args = []) {
  const apply = args.length === 1 && args[0] === "--apply";
  if (args.length && !apply && !(args.length === 1 && args[0] === "--dry-run")) {
    throw new MigrationError("Expected --dry-run or --apply.");
  }
  const rows = readSource(file);
  await client.query(apply ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    if (apply) {
      await client.query(dinnerTable);
      // Keep service writes from racing the comparison and insert.
      await client.query("LOCK TABLE wg_dinners IN SHARE ROW EXCLUSIVE MODE");
    }
    const exists = apply || (await client.query("SELECT to_regclass('wg_dinners') IS NOT NULL AS present")).rows[0].present;
    let missing = 0;
    for (const { id, owner, evening, data } of rows) {
      const existing = exists && (await client.query(
        "SELECT owner, to_char(evening, 'YYYY-MM-DD') AS evening, data FROM wg_dinners WHERE id = $1", [id]
      )).rows[0];
      if (existing) {
        if (existing.owner !== owner || existing.evening !== evening || existing.data !== data) {
          throw new MigrationError("Conflicting PostgreSQL dinner. Migration refused.");
        }
        continue;
      }
      missing++;
      if (apply) {
        await client.query("INSERT INTO wg_dinners (id, owner, evening, data) VALUES ($1,$2,$3,$4)",
          [id, owner, evening, data]);
      }
    }
    await client.query("COMMIT");
    return { mode: apply ? "apply" : "dry-run", total: rows.length, unchanged: rows.length - missing,
      [apply ? "inserted" : "wouldInsert"]: missing };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  const connectionString = process.env.DINNER_DATABASE_URL;
  if (!connectionString) throw new MigrationError("Set DINNER_DATABASE_URL.");
  const file = join(process.env.DINNER_DATA_DIR || ".dinners", "votes.sqlite");
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
  client.on("error", () => { process.exitCode = 1; });
  try {
    await client.connect();
    console.log(JSON.stringify(await migrateDinners(client, file, process.argv.slice(2))));
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    // Driver errors can contain connection details, row values or query parameters.
    console.error(error instanceof MigrationError ? error.message : "Dinner migration failed. Check source and database configuration.");
    process.exitCode = 1;
  });
}
