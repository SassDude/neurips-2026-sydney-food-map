// Match dining-schema.ts. Resolve names on the application's search path.
const tables = {
  wg_dinners: {
    columns: { id: "text", owner: "text", evening: "date", data: "text" },
    key: ["id"],
    writes: ["INSERT", "UPDATE", "DELETE"]
  },
  wg_beta_daily: {
    columns: { day: "date", kind: "text", task: "text", outcome: "text",
      samples: "bigint", seconds: "bigint", shown: "bigint", priced: "bigint", ratings: "bigint" },
    key: ["day", "kind", "task", "outcome"],
    writes: ["INSERT", "UPDATE"]
  }
};

const inspect = `SELECT c.relkind IN ('r','p') AS is_table,
  has_table_privilege(c.oid, 'SELECT') AS readable,
  has_table_privilege(c.oid, 'INSERT') AS insertable,
  has_table_privilege(c.oid, 'UPDATE') AS updatable,
  has_table_privilege(c.oid, 'DELETE') AS deletable,
  (SELECT jsonb_agg(jsonb_build_object(
      'name', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
      'required', a.attnotnull, 'defaulted', a.atthasdef OR a.attidentity <> '',
      'generated', a.attgenerated <> '' OR a.attidentity = 'a'))
    FROM pg_catalog.pg_attribute a
    WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS columns,
  ARRAY(SELECT a.attname::text FROM pg_catalog.pg_index i
    CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(num, pos)
    JOIN pg_catalog.pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.num
    WHERE i.indrelid = c.oid AND i.indisprimary AND i.indisvalid AND i.indimmediate
      AND k.pos <= i.indnkeyatts) AS key_columns
  FROM pg_catalog.pg_class c WHERE c.oid = to_regclass($1)`;

export async function checkTable(client, name, blockers) {
  const { columns, key, writes } = tables[name];
  const { rows: [table] } = await client.query(inspect, [name]);
  if (!table) {
    blockers.push(`Missing ${name}. Check search_path or run npm run beta:readiness -- --initialise on the intended staging database.`);
    return { exists: false, compatible: false, writable: false, readable: false };
  }
  const issues = [];
  if (!table.is_table) {
    issues.push("expected a table");
  } else {
    const actual = table.columns ?? [];
    for (const [column, type] of Object.entries(columns)) {
      const found = actual.find(a => a.name === column);
      if (!found) issues.push(`missing ${column} ${type} NOT NULL`);
      else if (found.type !== type || !found.required || found.generated)
        issues.push(`expected writable ${column} ${type} NOT NULL`);
    }
    if (actual.some(a => !Object.hasOwn(columns, a.name) && a.required && !a.defaulted))
      issues.push("additional required column needs a default");
    if (table.key_columns.length !== key.length || !key.every(k => table.key_columns.includes(k)))
      issues.push(`expected non-deferrable PRIMARY KEY (${key.join(", ")})`);
  }
  if (issues.length)
    blockers.push(`Incompatible ${name} schema: ${issues.join("; ")}. Migrate to src/lib/dining-schema.ts. --initialise only creates missing tables.`);

  const grants = { INSERT: table.insertable, UPDATE: table.updatable, DELETE: table.deletable };
  const missing = writes.filter(privilege => !grants[privilege]);
  if (table.is_table && (!table.readable || missing.length))
    blockers.push(`Check role privileges on ${name}: missing ${[...(!table.readable ? ["SELECT"] : []), ...missing].join(", ")}.`);
  return { exists: true, compatible: !issues.length, readable: table.readable, writable: !missing.length };
}
