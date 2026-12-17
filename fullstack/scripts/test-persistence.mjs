import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire, registerHooks } from "node:module";
import { Client, Pool } from "pg";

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

// Resolve the app's extensionless TypeScript and JSON imports under stock Node 24.
function loadServices() {
  const require = createRequire(import.meta.url);
  const src = new URL("../src/", import.meta.url).href;
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (name.startsWith(".") && context.parentURL?.startsWith(src)) {
        if (name.endsWith(".json")) return { ...next(name, context), importAttributes: { type: "json" } };
        if (!name.endsWith(".ts")) name += ".ts";
      }
      return next(name, context);
    }
  });
  try {
    return { ...require("../src/lib/dinner-service.ts"), ...require("../src/lib/beta-analytics.ts") };
  } finally {
    hooks.deregister();
  }
}

const schema = "wg_persistence_" + randomUUID().replaceAll("-", "");
let stage = "validating DINNER_TEST_DATABASE_URL (local PostgreSQL only)";

async function session(config, work) {
  const pool = new Pool({ ...config, options: "-c search_path=" + schema, max: 1, statement_timeout: 8000 });
  try {
    assert.equal((await pool.query("SELECT current_schema() AS name")).rows[0].name, schema);
    return await work(pool);
  } finally {
    await pool.end();
  }
}

async function exercise(config, { dinnerTable, handleDinner, analyticsTable, recordSignal }) {
  const event = {
    event: "Synthetic supper", city: "sydney", host: "Test club", theme: "forest", size: 6,
    date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  };
  const vote = { alias: "Guest 1", first: "Thai", maxPerPerson: 75, dietary: "vegetarian" };
  async function call(pool, method, id, body, token, status = 200) {
    const response = await handleDinner(new Request("http://localhost/api/dinners", {
      method, body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }
    }), id, undefined, pool);
    assert.equal(response.status, status);
    return response.json();
  }

  stage = "committing dinner and revocation";
  const { id, token, cohostToken, revokedGeneration, day } = await session(config, async pool => {
    await pool.query(dinnerTable);
    await pool.query(analyticsTable);
    const { id, token } = await call(pool, "POST", undefined, event, undefined, 201);
    await call(pool, "POST", id, vote);
    const { cohostToken, cohostGeneration } = await call(pool, "PATCH", id, { cohost: "issue", cohostGeneration: null }, token);
    assert.equal((await call(pool, "PATCH", id, { seats: [0] }, cohostToken)).role, "cohost");
    await call(pool, "PATCH", id, { closed: true }, cohostToken);
    const revoked = await call(pool, "PATCH", id, { cohost: "revoke", cohostGeneration }, token);
    assert.equal(revoked.hasCohost, false);
    assert.match(revoked.cohostGeneration, /^[0-9a-f]{64}$/);
    assert.notEqual(revoked.cohostGeneration, cohostGeneration);

    stage = "committing daily aggregates";
    const client = await pool.connect();
    try {
      // All signals use the same transaction timestamp even across Sydney midnight.
      await client.query("BEGIN");
      const { rows } = await client.query("SELECT to_char(now() AT TIME ZONE 'Australia/Sydney','YYYY-MM-DD') AS day");
      await recordSignal(client, { kind: "results", shown: 4, priced: 2 });
      await recordSignal(client, { kind: "results", shown: 3, priced: 1 });
      await recordSignal(client, { kind: "decision", seconds: 19 });
      await recordSignal(client, { kind: "panel", task: "business", outcome: "completed", seconds: 45, rating: 4 });
      for (const within30s of [true, false, undefined]) {
        await recordSignal(client, { kind: "panel", task: "diner", outcome: "completed", seconds: 30, rating: 3, within30s });
      }
      await client.query("COMMIT");
      return { id, token, cohostToken, revokedGeneration: revoked.cohostGeneration, day: rows[0].day };
    } finally {
      client.release(true);
    }
  });

  stage = "checking revoked access after reconnect";
  await session(config, async pool => {
    await call(pool, "GET", id, undefined, cohostToken, 403);
    await call(pool, "PATCH", id, { closed: false }, cohostToken, 403);
    stage = "checking persisted event";
    const owner = await call(pool, "GET", id, undefined, token);
    const { cuisines, cohostGeneration, ...stored } = owner;
    assert.equal(cohostGeneration, revokedGeneration);
    assert(cuisines.includes(vote.first));
    assert.deepEqual(stored, { ...event, id, closed: true, votes: [vote], referred: [0], role: "owner",
      hasCohost: false, venueSelections: [], planRevision: 1 });
    assert.deepEqual(await call(pool, "GET", id), { ...event, id, cuisines, closed: true });

    stage = "checking persisted daily aggregates";
    const { rows } = await pool.query({
      rowMode: "array",
      text: `SELECT to_char(day,'YYYY-MM-DD'),kind,task,outcome,samples,seconds,shown,priced,ratings
        FROM wg_beta_daily ORDER BY kind COLLATE "C", task COLLATE "C", outcome COLLATE "C"`
    });
    assert.deepEqual(rows, [
      [day, "decision", "", "", "1", "19", "0", "0", "0"],
      [day, "diner30s", "diner", "late", "1", "0", "0", "0", "0"],
      [day, "diner30s", "diner", "met", "1", "0", "0", "0", "0"],
      [day, "panel", "business", "completed", "1", "45", "0", "0", "4"],
      [day, "panel", "diner", "completed", "3", "90", "0", "0", "9"],
      [day, "results", "", "", "2", "0", "7", "3", "0"]
    ]);
  });
}

async function ownedOid(admin) {
  const { rows } = await admin.query(
    "SELECT oid FROM pg_namespace WHERE nspname=$1 AND nspowner=current_user::regrole", [schema]);
  assert.equal(rows.length, 1);
  return rows[0].oid;
}

try {
  const config = localConfig(process.env.DINNER_TEST_DATABASE_URL);
  stage = "loading dining services";
  const services = loadServices();
  const admin = new Client({ ...config, statement_timeout: 8000 });
  try {
    stage = "creating isolated schema";
    await admin.connect();
    await admin.query("BEGIN");
    await admin.query("CREATE SCHEMA " + schema);
    const oid = await ownedOid(admin);
    await admin.query("COMMIT");
    try {
      await exercise(config, services);
    } finally {
      const previous = stage;
      stage = "cleaning owned schema";
      await admin.query("BEGIN");
      assert.equal(await ownedOid(admin), oid);
      await admin.query(`DROP TABLE IF EXISTS ${schema}.wg_dinners, ${schema}.wg_beta_daily RESTRICT`);
      await admin.query("DROP SCHEMA " + schema + " RESTRICT");
      await admin.query("COMMIT");
      stage = previous;
    }
  } finally {
    await admin.end();
  }
  console.log("Persistence passed. Verified revoked co-host, event, vote, referred seat and 6 daily aggregates after reconnect. Removed owned schema.");
} catch (error) {
  console.error("Persistence failed while", stage, error.code ?? "");
  process.exitCode = 1;
}
