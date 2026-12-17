import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Client } from "pg";
import { migrateDinners } from "./migrate-dinners.mjs";

const owner = createHash("sha256").update("synthetic organiser").digest("hex");
function fixture(id, date = "2026-12-12", event = "Synthetic dinner") {
  return { id, owner, evening: date, data: JSON.stringify({
    id, date, event, city: "sydney", size: 6, closed: true, cuisines: ["Thai", "Italian"],
    votes: [{ alias: "Synthetic guest", first: "Thai", second: "Italian" }]
  }) };
}

function writeSource(file, rows) {
  const db = new DatabaseSync(file);
  try {
    db.exec("CREATE TABLE dinners (id TEXT PRIMARY KEY, owner TEXT, evening TEXT, data TEXT)");
    const insert = db.prepare("INSERT INTO dinners VALUES (?, ?, ?, ?)");
    for (const row of rows) insert.run(row.id, row.owner, row.evening, row.data);
  } finally {
    db.close();
  }
}

async function test(directory) {
  const source = join(directory, "votes.sqlite");
  const original = fixture("b".repeat(32));
  const ballot = JSON.parse(original.data);
  ballot.cohostHash = createHash("sha256").update("synthetic helper").digest("hex");
  ballot.votes.push({ alias: "Other", first: "Thai" });
  ballot.planRevision = 3;
  ballot.venueSelections = [{ seats: [0, 1], cuisine: "Thai", venueId: "porkfat-haymarket" }];
  Object.assign(ballot.votes[0], { maxPerPerson: 75, dietary: "vegan" });
  original.data = JSON.stringify(ballot);
  writeSource(source, [original]);
  for (const [name, data] of Object.entries({
    helper: { ...ballot, cohostHash: "plaintext" },
    conflicting: { ...ballot, revokedGeneration: "b".repeat(64) },
    missingSeat: { ...ballot, votes: ballot.votes.slice(0, 1) },
    duplicate: { ...ballot, venueSelections: [...ballot.venueSelections, ...ballot.venueSelections] },
    amount: { ...ballot, votes: [{ ...ballot.votes[0], maxPerPerson: -1 }, ballot.votes[1]] },
    preference: { ...ballot, votes: [{ ...ballot.votes[0], dietary: "free text" }, ballot.votes[1]] }
  })) {
    const path = join(directory, name + ".sqlite");
    writeSource(path, [{ ...original, data: JSON.stringify(data) }]);
    await assert.rejects(migrateDinners(null, path), /Invalid SQLite dinner/);
  }
  const invalid = join(directory, "invalid.sqlite");
  writeSource(invalid, [{ ...original, owner: "synthetic plaintext" }]);
  await assert.rejects(migrateDinners(null, invalid, ["--apply"]), /Invalid SQLite dinner/);
  await assert.rejects(migrateDinners(null, source, ["--apply", "--dry-run"]), /Expected/);
  const emptyTarget = {
    async query(sql) {
      assert.match(sql, /^(BEGIN .*READ ONLY|SELECT to_regclass.*|COMMIT)$/);
      return { rows: [{ present: false }] };
    }
  };
  assert.equal((await migrateDinners(emptyTarget, source)).wouldInsert, 1);
  const revoked = join(directory, "revoked.sqlite");
  writeSource(revoked, [{ ...original, data: JSON.stringify({
    ...ballot, cohostHash: undefined, revokedGeneration: "b".repeat(64)
  }) }]);
  assert.equal((await migrateDinners(emptyTarget, revoked)).wouldInsert, 1);

  const connectionString = process.env.DINNER_TEST_DATABASE_URL;
  if (!connectionString) {
    console.log("Local checks passed. PostgreSQL skipped without DINNER_TEST_DATABASE_URL.");
    return;
  }
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  const schema = "wg_migration_" + randomUUID().replaceAll("-", "");
  // Set the path inside each transaction, even through a transaction pooler.
  const isolated = {
    async query(sql, params) {
      const result = await client.query(sql, params);
      if (sql.startsWith("BEGIN")) await client.query("SET LOCAL search_path TO " + schema);
      return result;
    }
  };
  const run = (file, ...args) => migrateDinners(isolated, file, args);
  const read = async () => (await client.query(
    "SELECT id, owner, to_char(evening, 'YYYY-MM-DD') AS evening, data FROM " + schema + ".wg_dinners ORDER BY id"
  )).rows;
  try {
    await client.connect();
    await client.query("CREATE SCHEMA " + schema);
    try {
      assert.deepEqual(await run(source), { mode: "dry-run", total: 1, unchanged: 0, wouldInsert: 1 });
      assert.equal((await client.query("SELECT to_regclass($1) AS name", [schema + ".wg_dinners"])).rows[0].name, null);
      assert.equal((await run(source, "--apply")).inserted, 1);
      assert.deepEqual(await read(), [original]);
      assert.deepEqual(await run(source, "--apply"), { mode: "apply", total: 1, unchanged: 1, inserted: 0 });

      const earlier = fixture("a".repeat(32));
      for (const [key, conflict] of Object.entries({
        owner: { ...original, owner: "0".repeat(64) },
        evening: original,
        data: fixture(original.id, original.evening, "Different dinner")
      })) {
        const file = join(directory, key + ".sqlite");
        writeSource(file, [earlier, conflict]);
        // Change only the destination date, leaving the JSON identical.
        const changeDate = date => client.query("UPDATE " + schema + ".wg_dinners SET evening = $1 WHERE id = $2", [date, original.id]);
        if (key === "evening") await changeDate("2026-12-13");
        await assert.rejects(run(file), /Conflicting PostgreSQL dinner/);
        await assert.rejects(run(file, "--apply"), /Conflicting PostgreSQL dinner/);
        if (key === "evening") await changeDate(original.evening);
        assert.deepEqual(await read(), [original]);
      }
      const extra = join(directory, "extra.sqlite");
      writeSource(extra, [earlier]);
      assert.equal((await run(extra, "--dry-run")).wouldInsert, 1);
      assert.deepEqual(await read(), [original]);
      await run(extra, "--apply");
      assert.deepEqual(await read(), [earlier, original]);
    } finally {
      await client.query("DROP SCHEMA " + schema + " CASCADE");
    }
  } finally {
    await client.end();
  }
  console.log("Dinner migration integration checks passed.");
}

const directory = mkdtempSync(join(tmpdir(), "wg-migration-"));
try {
  await test(directory);
} catch (error) {
  console.error("Dinner migration checks failed.", error instanceof assert.AssertionError ? "Assertion failed." : "Check test database setup.");
  process.exitCode = 1;
} finally {
  rmSync(directory, { recursive: true, force: true });
}
