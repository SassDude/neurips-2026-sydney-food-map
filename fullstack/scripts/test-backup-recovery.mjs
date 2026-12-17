import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, unlink, writeFile, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import { analyticsTable, dinnerTable } from "../src/lib/dining-schema.ts";

function localConfig(value) {
  const url = new URL(value);
  const host = new Map([
    ["localhost", "127.0.0.1"], ["127.0.0.1", "127.0.0.1"], ["[::1]", "::1"]
  ]).get(url.hostname);
  assert(host && ["postgres:", "postgresql:"].includes(url.protocol));
  assert(!url.search && !url.hash && url.username && /^\/[^/]+$/.test(url.pathname));
  // Never pass a connection string with possible host/options overrides to pg.
  return {
    host, port: Number(url.port || 5432), database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    connectionTimeoutMillis: 5000, options: "-c search_path=pg_catalog", ssl: false
  };
}

const digest = value => createHash("sha256").update(value).digest("hex");
const date = "2026-12-12";
function dinner(key, closed, votes) {
  const id = key.repeat(32);
  return [id, digest("synthetic owner " + key), date, JSON.stringify({
    id, date, event: "Synthetic supper " + key, city: "sydney", size: 6,
    cuisines: ["Thai", "Italian"], closed, votes,
    ...(votes.length ? { voteReceipts: { [digest(id + ":" + "e".repeat(64))]: 0 } } : {}),
    ...(closed ? { cohostHash: digest("synthetic cohost " + key), referred: [0, 1] } : {})
  })];
}

// Keep bigint counters as decimal strings, including a precision boundary case.
const fixtures = {
  dinners: [
    dinner("a", true, [
      { alias: "Guest 1", first: "Thai", second: "Italian", maxPerPerson: 75, dietary: "vegan" },
      { alias: "Guest 2", first: "Italian" }
    ]),
    dinner("b", false, [])
  ],
  daily: [
    [date, "decision", "", "", "9007199254740993", "9007199254740993", "0", "0", "0"],
    [date, "panel", "business", "blocked", "2", "95", "0", "0", "5"],
    [date, "panel", "business", "completed", "3", "120", "0", "0", "13"],
    [date, "results", "", "", "2", "0", "8", "5", "0"]
  ]
};

async function initialise(client, schema) {
  await client.query("CREATE SCHEMA " + schema);
  await client.query("SET LOCAL search_path TO " + schema);
  await client.query(dinnerTable);
  await client.query(analyticsTable);
}

async function write(client, rows) {
  for (const row of rows.dinners)
    await client.query("INSERT INTO wg_dinners (id,owner,evening,data) VALUES ($1,$2,$3,$4)", row);
  for (const row of rows.daily)
    await client.query(`INSERT INTO wg_beta_daily
      (day,kind,task,outcome,samples,seconds,shown,priced,ratings)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, row);
}

async function read(client) {
  const rows = async text => (await client.query({ text, rowMode: "array" })).rows;
  return {
    dinners: await rows("SELECT id,owner,evening::text,data FROM wg_dinners ORDER BY id"),
    daily: await rows(`SELECT day::text,kind,task,outcome,samples,seconds,shown,priced,ratings
      FROM wg_beta_daily ORDER BY day,kind,task,outcome`)
  };
}

function unpack(payload, checksum) {
  assert.equal(digest(payload), checksum, "Backup checksum mismatch");
  return JSON.parse(payload);
}

async function connected(config, work) {
  const client = new Client(config);
  try {
    await client.connect();
    await client.query("SET DateStyle TO 'ISO, YMD'");
    await work(client);
  } finally {
    await client.end();
  }
}

async function isolated(config, work, { commitRestore = false } = {}) {
  const schema = "wg_recovery_" + randomUUID().replaceAll("-", "");
  let commitAttempted = false;
  try {
    await connected(config, async client => {
      await client.query("BEGIN");
      try {
        await initialise(client, schema);
        await work(client);
        if (commitRestore) {
          stage = "committing restored rows";
          commitAttempted = true;
          await client.query("COMMIT");
        }
      } finally {
        if (!commitAttempted) await client.query("ROLLBACK");
      }
    });
    if (commitRestore) {
      stage = "checking committed restore after reconnect";
      await connected(config, async client => {
        await client.query("SET search_path TO " + schema);
        assert.deepEqual(await read(client), fixtures);
      });
    }
  } finally {
    // A lost COMMIT response can still leave the schema on disk.
    if (commitAttempted) {
      const previousStage = stage;
      stage = "removing the restore schema";
      await connected(config, client => client.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE"));
      stage = previousStage;
    }
  }
}

let stage = "validating DINNER_TEST_DATABASE_URL (local PostgreSQL only, see BACKUP-RECOVERY.md)";
try {
  const config = localConfig(process.env.DINNER_TEST_DATABASE_URL);
  const folder = await mkdtemp(join(tmpdir(), "wg-fixtures-"));
  const file = join(folder, "backup.json");
  try {
    stage = "writing synthetic backup";
    await isolated(config, async client => {
      await write(client, fixtures);
      const payload = JSON.stringify(await read(client));
      await writeFile(file, JSON.stringify({ payload, checksum: digest(payload) }), { flag: "wx", mode: 0o600 });
    });
    stage = "restoring from disk after disconnect";
    const { payload, checksum } = JSON.parse(await readFile(file, "utf8"));
    assert.throws(() => unpack(payload + " ", checksum), /checksum mismatch/);
    await isolated(config, async client => {
      assert.deepEqual(await read(client), { dinners: [], daily: [] });
      const backup = unpack(payload, checksum);
      stage = "checking rollback after a late daily key conflict";
      // Simulate a nonempty target. Only the last insert should collide.
      const existing = { dinners: [], daily: [[...fixtures.daily.at(-1)]] };
      existing.daily[0][4] = "17";
      await client.query("SAVEPOINT empty_target");
      await write(client, existing);
      await client.query("SAVEPOINT before_restore");
      await assert.rejects(write(client, backup), { code: "23505", table: "wg_beta_daily" });
      await client.query("ROLLBACK TO SAVEPOINT before_restore");
      assert.deepEqual(await read(client), existing);

      stage = "retrying restore into empty tables";
      await client.query("ROLLBACK TO SAVEPOINT empty_target");
      assert.deepEqual(await read(client), { dinners: [], daily: [] });
      await write(client, backup);
      assert.deepEqual(await read(client), fixtures);
    }, { commitRestore: true });
  } finally {
    await unlink(file).catch(error => { if (error.code !== "ENOENT") throw error; });
    await rmdir(folder);
  }
  console.log("Recovery passed. Verified 2 ballots, 2 votes, present and absent co-host hashes, referred seats, 4 daily aggregates, checksum rejection, conflict rollback and clean retry. Verified committed restore after reconnect and dropped the restore schema.");
} catch (error) {
  console.error("Recovery failed while", stage, error.code ?? "");
  process.exitCode = 1;
}
