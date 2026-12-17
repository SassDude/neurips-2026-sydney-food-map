import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { Client } from "pg";

// Use an OS-assigned loopback port and a fresh Next process for each attempt.
async function serve() {
  const { default: next } = await import("next");
  const app = next({ dev: false, hostname: "127.0.0.1" });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  server.listen(0, "127.0.0.1", () => process.send(server.address().port));
}

async function session(database, run) {
  const child = fork(new URL(import.meta.url), [], {
    env: { ...process.env, NODE_ENV: "production", DINNER_DATABASE_URL: database },
    windowsHide: true, silent: true
  });
  child.stdout.resume();
  child.stderr.resume();
  const stopped = once(child, "exit");
  try {
    const [port] = await Promise.race([
      once(child, "message", { signal: AbortSignal.timeout(30000) }),
      stopped.then(() => { throw new Error("Server exited"); })
    ]);
    assert(Number.isInteger(port) && port > 0);
    await run(async (id, body, token) => {
      const res = await fetch("http://127.0.0.1:" + port + "/api/dinners" + (id ? "/" + id : ""), {
        method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(12000),
        headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
        body: JSON.stringify(body)
      });
      assert.equal(res.status, id ? 200 : 201);
      return res.json();
    });
  } finally {
    const force = setTimeout(() => child.kill("SIGKILL"), 3000);
    try {
      child.kill();
      await stopped;
    } finally {
      clearTimeout(force);
    }
  }
}

async function drill() {
  const url = new URL(process.env.DINNER_TEST_DATABASE_URL);
  assert(["postgres:", "postgresql:"].includes(url.protocol) && url.hostname === "127.0.0.1");
  assert(!url.search && !url.hash && url.username && /^\/[a-zA-Z0-9_-]+$/.test(url.pathname));
  const schema = "restart_" + randomUUID().replaceAll("-", "");
  const db = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000, statement_timeout: 8000 });
  await db.connect();
  try {
    await db.query("CREATE SCHEMA " + schema);
    try {
      url.searchParams.set("options", "-c search_path=" + schema);
      const event = { event: "Restart rehearsal", city: "sydney", host: "Test club", theme: "forest",
        size: 6, date: new Date(Date.now() + 604800000).toISOString().slice(0, 10) };
      const vote = { alias: "Fixture", first: "Thai" };
      let owner;
      await session(url.href, async call => {
        owner = await call(null, event);
        await call(owner.id, vote);
      });
      const result = await db.query("SELECT data FROM " + schema + ".wg_dinners WHERE id=$1", [owner.id]);
      assert.deepEqual(JSON.parse(result.rows[0].data).votes, [vote]);
      await session(url.href, async call => {
        const restored = await call(owner.id, undefined, owner.token);
        assert.equal(restored.role, "owner");
        assert.deepEqual(restored.votes, [vote]);
        assert.equal((await call(owner.id)).votes, undefined);
      });
    } finally {
      await db.query("DROP SCHEMA " + schema + " CASCADE");
    }
  } finally {
    await db.end();
  }
}

if (process.send) {
  await serve();
} else {
  try {
    await drill();
    console.log("Restart passed. HTTP vote persisted in the expected schema, survived a fresh process and stayed private.");
  } catch (error) {
    console.error("Restart drill failed. Check the local test database, production build and ballot behaviour.", error.code ?? error.name);
    process.exitCode = 1;
  }
}
