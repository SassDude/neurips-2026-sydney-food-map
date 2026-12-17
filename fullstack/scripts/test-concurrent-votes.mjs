import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire, registerHooks } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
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
    return require("../src/lib/dinner-service.ts");
  } finally {
    hooks.deregister();
  }
}

const schema = "wg_votes_" + randomUUID().replaceAll("-", "");
let stage = "validating DINNER_TEST_DATABASE_URL (local PostgreSQL only)";


async function exercise(admin, config, { dinnerTable, handleDinner }) {
  const connect = () => new Pool({
    ...config, options: "-c search_path=" + schema, max: 1, statement_timeout: 8000
  });
  async function identify(pool) {
    const { rows: [row] } = await pool.query("SELECT current_schema() AS name, pg_backend_pid() AS pid");
    assert.equal(row.name, schema);
    return row.pid;
  }
  async function call(pool, method, id, body, token) {
    const response = await handleDinner(new Request("http://localhost/api/dinners", {
      method, body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }
    }), id, undefined, pool);
    return { status: response.status, body: await response.json() };
  }
  const event = {
    event: "Concurrent supper", city: "sydney", size: 6,
    date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  };
  const vote = (alias, maxPerPerson) => ({ alias, first: "Thai", maxPerPerson });
  const accepted = { status: 200, body: { accepted: true } };
  const closed = { status: 409, body: { error: "Voting is closed." } };
  const writers = Array.from({ length: 4 }, connect);
  let id, token, snapshot;
  try {
    stage = "preparing independent writers";
    const pids = await Promise.all(writers.map(identify));
    assert.equal(new Set(pids).size, writers.length);
    await writers[0].query(dinnerTable);
    const created = await call(writers[0], "POST", undefined, event);
    assert.equal(created.status, 201);
    ({ id, token } = created.body);

    // Gate the actual service transactions on one row. A queued pool request
    // or a sequential run cannot satisfy the four-backend lock barrier.
    async function race(actions) {
      assert.equal(actions.length, writers.length);
      await admin.query("BEGIN");
      let pending;
      try {
        const lock = await admin.query(`SELECT id FROM ${schema}.wg_dinners WHERE id=$1 FOR UPDATE`, [id]);
        assert.equal(lock.rowCount, 1);
        pending = Promise.allSettled(actions.map((action, i) => action(writers[i])));
        const deadline = performance.now() + 4000;
        while (true) {
          const waits = await admin.query(
            "SELECT DISTINCT pid FROM pg_locks WHERE NOT granted AND pid = ANY($1::int[])", [pids]);
          if (waits.rowCount === writers.length) break;
          assert(performance.now() < deadline, "Missing concurrent lock waits");
          await delay(10);
        }
      } finally {
        await admin.query("ROLLBACK");
        await pending;
      }
      return (await pending).map(result => {
        if (result.status === "rejected") throw result.reason;
        return result.value;
      });
    }

    stage = "racing distinct votes and duplicate nicknames";
    const submit = body => pool => call(pool, "POST", id, body);
    const first = [vote("A", 41), vote("B", 42), vote("Guest", 43), vote("guest", 44)];
    const results = await race(first.map(submit));
    assert.deepEqual(results.slice(0, 2), [accepted, accepted]);
    const duplicates = results.slice(2);
    assert.deepEqual(duplicates.map(r => r.status).sort(), [200, 409]);
    const winner = duplicates.findIndex(r => r.status === 200);
    assert.deepEqual(duplicates[winner], accepted);
    assert.deepEqual(duplicates[1 - winner].body, {
      error: "Nickname already used or invalid choices. Check your selections."
    });
    const expected = [first[0], first[1], first[2 + winner]];

    stage = "racing votes against owner close";
    const guests = [vote("C", 45), vote("D", 46), vote("E", 47)];
    const [close, ...responses] = await race([
      pool => call(pool, "PATCH", id, { closed: true }, token), ...guests.map(submit)
    ]);
    assert.equal(close.status, 200);
    snapshot = close.body;
    assert.equal(snapshot.closed, true);
    responses.forEach((response, i) => {
      if (response.status === 200) {
        assert.deepEqual(response, accepted);
        expected.push(guests[i]);
      } else assert.deepEqual(response, closed);
    });
    const byAlias = (a, b) => a.alias.localeCompare(b.alias);
    assert.deepEqual([...snapshot.votes].sort(byAlias), expected.sort(byAlias));
    assert.deepEqual(await submit(vote("Late", 48))(writers[1]), closed);
  } finally {
    await Promise.all(writers.map(pool => pool.end()));
  }

  stage = "checking committed row and owner and guest reads after reconnect";
  const reader = connect();
  try {
    await identify(reader);
    const { rows } = await reader.query("SELECT data FROM wg_dinners");
    assert.equal(rows.length, 1);
    const stored = JSON.parse(rows[0].data);
    const details = { ...event, id, cuisines: snapshot.cuisines, closed: true };
    assert.deepEqual(stored, { ...details, votes: snapshot.votes, planRevision: snapshot.votes.length });
    assert.deepEqual(snapshot, { ...stored, role: "owner", hasCohost: false, venueSelections: [] });
    assert.deepEqual(await call(reader, "GET", id, undefined, token), { status: 200, body: snapshot });
    assert.deepEqual(await call(reader, "GET", id), { status: 200, body: details });
  } finally {
    await reader.end();
  }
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
      await exercise(admin, config, services);
    } finally {
      const previous = stage;
      stage = "cleaning owned schema";
      await admin.query("BEGIN");
      assert.equal(await ownedOid(admin), oid);
      await admin.query(`DROP TABLE IF EXISTS ${schema}.wg_dinners RESTRICT`);
      await admin.query("DROP SCHEMA " + schema + " RESTRICT");
      await admin.query("COMMIT");
      stage = previous;
    }
  } finally {
    await admin.end();
  }
  console.log("Concurrent votes passed. Verified two four-client races, close snapshot and committed reads. Removed owned schema.");
} catch (error) {
  console.error("Concurrent votes failed while", stage, error.code ?? "");
  process.exitCode = 1;
}
