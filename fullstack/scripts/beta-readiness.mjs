import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { supportEmail as validMailbox } from "../src/lib/support-email.ts";
import { checkTable } from "./beta-schema.mjs";
import { Client } from "pg";
import { analyticsTable, dinnerTable } from "../src/lib/dining-schema.ts";
import { menuEntries, priceCoverage } from "../src/lib/venue-menus.ts";

const cityTitles = {
  "/": "wheresgood.food | Sydney · Open Right Now",
  "/melbourne": "Melbourne Live Food Atlas | Restaurants, cafes & bars"
};
const localPaths = [...Object.keys(cityTitles), "/beta", "/partners", "/api/v1/meta"];
const hostedPaths = [...localPaths, "pilot ballot", "/privacy"];
const hour = 3600000;
function utcMillis(value) {
  if (typeof value !== "string" || value.length !== 24) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : NaN;
}

// Distinguish two rehearsals of the same revision without logging hosts or IDs.
function rehearsalKey(url, id) {
  if (!url || targetKind(url.hostname, true) !== "hosted-candidate" || !/^[0-9a-f]{32}$/.test(id ?? "")) return null;
  const mailbox = validMailbox(process.env.NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL);
  if (!mailbox) return null;
  return createHash("sha256").update(JSON.stringify(["hosted-240", url.origin, id, mailbox])).digest("hex");
}

function healthyEvidence(row, digest, now) {
  const checked = utcMillis(row?.checkedAt);
  const stamped = utcMillis(row?.ballotStampedAt);
  return checked <= now && now - checked < 15 * 60000 && stamped <= checked && now - stamped < hour &&
    /^[a-f0-9]{64}$/.test(digest ?? "") && row.manifestSha256 === digest &&
    row.stagingTarget === "hosted-candidate" && row.databaseTarget === "hosted-candidate" &&
    row.sharedDatabase === "connected" && row.readOnlyDefault === false &&
    ["node24OrLater", "analyticsEnabled", "ballotTable", "analyticsTable", "ballotSchemaCompatible",
      "analyticsSchemaCompatible", "writePrivileges", "revisionMatched", "infrastructureReady", "rehearsalVoteStored"]
      .every(key => row[key] === true) &&
    Array.isArray(row.blockers) && !row.blockers.length &&
    Array.isArray(row.stagingHealth) && row.stagingHealth.length === hostedPaths.length &&
    hostedPaths.every(path => row.stagingHealth.some(check => check?.path === path &&
      check.status === 200 && check.result === "ok" &&
      Number.isSafeInteger(check.latencyMs) && check.latencyMs >= 0 && check.latencyMs <= 5000));
}

// Classify configuration only. Never resolve names or include hosts in the report.
function targetKind(hostname, strict = false) {
  if (!hostname) return "unknown";
  if (hostname.startsWith("/")) return "local";
  const host = hostname.toLowerCase().replace(/\.+$/, "").replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host === "::1" || host === "::" || host === "0.0.0.0" ||
      /^127(?:\.\d+){0,3}$/.test(host) || /^::ffff:(?:7f[\da-f]{2}:|127\.)/.test(host)) return "local";
  // Single-label service names and IP literals may point at a local container.
  if (!host.includes(".") || /^[\d.]+$/.test(host) || /[^a-z\d.-]/.test(host)) return "unknown";
  if (strict && (/(^|\.)(example|test|invalid|example\.(com|net|org))$/.test(host) ||
      /(^|[.-])mocks?([.-]|$)/.test(host))) return "mock";
  return "hosted-candidate";
}

function stagingOrigin(value) {
  // Reject paths and userinfo before URL normalization can hide them.
  if (!/^https?:\/\/[^/?#@\\%\s\x00-\x1f]+\/?$/i.test(value) || !URL.canParse(value)) return null;
  const url = new URL(value);
  const host = url.hostname.replace(/\.+$/, "");
  if (["wheresgood.food", "www.wheresgood.food", "wheresgood.bar", "www.wheresgood.bar", "sassdude.github.io"].includes(host)) return null;
  if (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(host)) return null;
  return url;
}

function validPayload(value) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    !("error" in value) && value.ok !== false && value.success !== false;
}

function expectedPage(document, path) {
  if (document.querySelector('html#__next_error__, meta[name="next-error"], meta[http-equiv="refresh" i]')) return false;
  for (const marker of document.querySelectorAll('template[data-dgst]:not([data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"])')) {
    // Next statically renders an empty Suspense boundary after the page content.
    if (marker.dataset.dgst !== "" || marker.previousElementSibling?.tagName !== "MAIN" ||
        marker.previousSibling?.nodeValue !== "$!" || marker.nextSibling?.nodeValue !== "/$") return false;
  }
  // Strip inactive content before matching labels, links and route landmarks.
  document.querySelectorAll('script, style, noscript, template, [hidden], [inert], [aria-hidden="true" i]')
    .forEach(node => node.remove());
  const mains = document.querySelectorAll("body main");
  if (mains.length !== 1) return false;
  const main = mains[0];
  if (path in cityTitles) {
    const titles = document.querySelectorAll("title:not(svg title)");
    const title = titles[0]?.textContent.trim();
    return titles.length === 1 && [cityTitles[path], cityTitles[path] + " | wheresgood.food"].includes(title) &&
      main.id === "main-content" && !!main.querySelector(
        'input[type="search"]:not(:disabled)[aria-label="Search dish, place or area in ' +
        (path === "/" ? "Sydney" : "Melbourne") + '"]'
      );
  }
  if (path === "/partners") {
    return ['nav[aria-label="Partner navigation"]', 'header a[href="/partners?trial=clubs#demo"]',
      'header a[href="/partners?trial=companies#demo"]', 'section#demo']
      .every(selector => main.querySelector(selector));
  }
  if (path === "/privacy") {
    const links = main.querySelectorAll('section[aria-labelledby="private-help"] a[href]');
    return Array.from(links).some(link => link.getAttribute("href") === "mailto:" + supportEmail &&
      link.textContent.trim() === supportEmail);
  }
  const expected = report.analyticsEnabled ? "reporting" : "practice";
  if (path !== "/beta" || main.getAttribute("data-panel-mode") !== expected ||
      main.querySelector("h1")?.textContent.trim() !== "Try a dinner task") return false;
  if (!expectedRevision) return true;
  report.revisionMatched = main.getAttribute("data-pilot-revision") === expectedRevision;
  return report.revisionMatched;
}

async function expectedContent(response, path) {
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (path === "pilot ballot") {
    if (type !== "application/json" || !fixture || !/^0+$/.test(response.headers.get("age") ?? "0")) return false;
    const ballot = await response.json();
    return validPayload(ballot) && ballot.id === fixtureId && ballot.event === "Staging rehearsal" &&
      ballot.host === fixture.stamp &&
      !["votes", "role", "referred", "token", "cohostHash", "owner", "planRevision", "venueSelections",
        "cohostGeneration", "revokedGeneration", "cohostToken"].some(key => key in ballot) &&
      ballot.date === fixture.date && ballot.city === fixture.city && ballot.closed === fixture.closed;
  }
  if (path === "/api/v1/meta") {
    if (type !== "application/json") return false;
    const meta = await response.json();
    const count = meta?.counts?.totalDiningVenues;
    return validPayload(meta) && meta.citySlug === "sydney" && Number.isSafeInteger(count) && count > 0;
  }
  if (type !== "text/html") return false;
  const html = await response.text();
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM(html, { includeNodeLocations: true });
  try {
    const { document } = dom.window;
    const root = dom.nodeLocation(document.documentElement);
    return !!root?.startTag && !!root.endTag && expectedPage(document, path);
  } finally {
    dom.window.close();
  }
}

async function probe(origin, path) {
  const start = performance.now();
  const controller = new AbortController();
  let status = null;
  let timer;
  async function request() {
    const response = await fetch(origin + (path === "pilot ballot" ? "/api/dinners/" + fixtureId : path), {
      method: "GET", redirect: "manual", credentials: "omit", signal: controller.signal,
      ...(strict ? { cache: "no-store" } : {})
    });
    status = response.status;
    if (response.redirected || (status >= 300 && status < 400)) return "redirect";
    if (status !== 200) return "http error";
    return await expectedContent(response, path) ? "ok" : "unexpected content";
  }
  let result;
  try {
    result = await Promise.race([
      request(),
      new Promise(resolve => { timer = setTimeout(() => resolve("timeout"), 5000); })
    ]);
  } catch (error) {
    // Never include remote content, headers, URLs or exception messages in reports.
    result = error instanceof SyntaxError ? "unexpected content" : "request failed";
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  return { path, status, latencyMs: Math.round(performance.now() - start), result };
}

const args = process.argv.slice(2);
const initialise = args.length === 1 && args[0] === "--initialise";
const strict = args.includes("--require-hosted");
const fixtureId = process.env.EXPECTED_PILOT_BALLOT_ID;
let fixture;
const supportEmail = strict && process.env.NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL;
const expectedRevision = process.env.EXPECTED_PILOT_SHA256;
const offline = args.includes("--check-evidence");
const stagingArgs = strict && args[0] === "--require-hosted" ? args.slice(1)
  : strict && args.at(-1) === "--require-hosted" ? args.slice(0, -1) : args;
const target = stagingArgs.length === 2 && stagingArgs[0] === "--staging-origin" && stagingOrigin(stagingArgs[1]);
const connectionString = process.env.DINNER_DATABASE_URL;
const report = {
  revisionMatched: false,
  stagingTarget: "not checked",
  databaseTarget: connectionString ? "unknown" : "not configured",
  node24OrLater: Number(process.versions.node.split(".")[0]) >= 24,
  analyticsEnabled: process.env.NEXT_PUBLIC_DINING_ANALYTICS === "1",
  ...priceCoverage(menuEntries()),
  sharedDatabase: connectionString ? "unavailable" : "not configured",
  ballotTable: false,
  analyticsTable: false,
  blockers: []
};
if (args.length && !initialise) {
  report.stagingTarget = target ? targetKind(target.hostname, strict) : "invalid";
  if (!target && !strict) {
    report.blockers.push("Use --staging-origin with a bare staging HTTPS origin or local loopback URL, separately from --initialise.");
  }
}
if ((strict || expectedRevision) && !/^[a-f0-9]{64}$/.test(expectedRevision ?? "")) {
  report.blockers.push("Set EXPECTED_PILOT_SHA256 to the approved lowercase manifest digest.");
}
if (strict && !/^[0-9a-f]{32}$/.test(fixtureId ?? "")) {
  report.blockers.push("Set EXPECTED_PILOT_BALLOT_ID from a fresh synthetic Staging rehearsal ballot.");
}
if (strict && !validMailbox(supportEmail)) {
  report.blockers.push("Set NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL to the approved staging support mailbox.");
}
if (strict && report.stagingTarget !== "hosted-candidate") {
  report.blockers.push("Use --require-hosted --staging-origin with a bare hosted staging HTTPS origin and no other arguments.");
}
const configured = !strict || (report.node24OrLater && report.analyticsEnabled && connectionString && !report.blockers.length);
if (!offline && connectionString && configured) {
  let client;
  let inTransaction = false;
  let action = "Check DINNER_DATABASE_URL, credentials, TLS and network access.";
  try {
    client = new Client({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 8000 });
    report.databaseTarget = targetKind(client.host, strict);
    if (strict && report.databaseTarget !== "hosted-candidate") {
      action = "--require-hosted needs a hosted PostgreSQL target in DINNER_DATABASE_URL.";
      throw new Error(action);
    }
    await client.connect();
    if (initialise) {
      action = "Check the staging schema, CREATE privileges and writable primary before using --initialise.";
      await client.query("BEGIN");
      inTransaction = true;
      await client.query(dinnerTable);
      await client.query(analyticsTable);
      await client.query("COMMIT");
      inTransaction = false;
    }
    action = "Check PostgreSQL catalog access and the application search_path.";
    const { rows: [session] } = await client.query("SHOW default_transaction_read_only");
    report.readOnlyDefault = session.default_transaction_read_only === "on";
    await client.query("BEGIN READ ONLY");
    inTransaction = true;
    const { rows: [status] } = await client.query("SELECT pg_is_in_recovery() AS replica");
    report.sharedDatabase = status.replica ? "read replica" : "connected";
    if (report.readOnlyDefault) report.blockers.push("Use a writable PostgreSQL session. default_transaction_read_only is on.");
    const ballots = await checkTable(client, "wg_dinners", report.blockers);
    const metrics = await checkTable(client, "wg_beta_daily", report.blockers);
    report.ballotTable = ballots.exists;
    report.analyticsTable = metrics.exists;
    report.ballotSchemaCompatible = ballots.compatible;
    report.analyticsSchemaCompatible = metrics.compatible;
    report.writePrivileges = ballots.writable && metrics.writable && !status.replica && !report.readOnlyDefault;
    if (ballots.compatible && ballots.readable) {
      if (strict) {
        action = "Check the synthetic staging ballot in the selected database.";
        const result = await client.query(`SELECT data::jsonb->>'date' AS date,
          data::jsonb->>'city' AS city, data::jsonb->'closed' AS closed, data::jsonb->>'host' AS stamp,
          (data::jsonb->'votes'->0->>'alias' = 'QA-' || (data::jsonb->>'host')
            AND (data::jsonb->'planRevision') = '1'::jsonb
            AND data::jsonb->'votes'->1 IS NULL) AS "voteStored"
          FROM wg_dinners WHERE id=$1 AND data::jsonb->>'event'='Staging rehearsal'
          AND data::jsonb->>'id'=id AND data::jsonb->>'date'=to_char(evening,'YYYY-MM-DD')
          AND evening >= (now() AT TIME ZONE 'Australia/Sydney')::date`, [fixtureId]);
        fixture = result.rows[0];
        const age = Date.now() - utcMillis(fixture?.stamp);
        if (fixture?.closed !== false || !["sydney", "melbourne"].includes(fixture.city) ||
            !(age >= 0 && age < hour)) {
          fixture = undefined;
          report.blockers.push("Use an open, unexpired Staging rehearsal ballot stamped in UTC within the last hour.");
        } else {
          report.ballotStampedAt = fixture.stamp;
          report.rehearsalVoteStored = fixture.voteStored === true;
          if (!report.rehearsalVoteStored) report.blockers.push("Verify one fresh QA vote through the staging guest link.");
        }
      }
      action = "Check wg_dinners SELECT access and retained ballot JSON, including votes and referred arrays.";
      report.retainedBallots = (await client.query(`SELECT count(*)::int AS events,
        coalesce(sum(jsonb_array_length(data::jsonb->'votes')),0)::int AS votes,
        coalesce(sum(jsonb_array_length(data::jsonb->'referred')),0)::int AS referred
        FROM wg_dinners WHERE evening >= (now() AT TIME ZONE 'Australia/Sydney')::date - 30
          AND data::jsonb->>'event' IS DISTINCT FROM 'Staging rehearsal'`)).rows[0];
      const { votes, referred } = report.retainedBallots;
      report.voteHandoffPercent = votes ? Math.round(100 * referred / votes) : null;
    }
    if (metrics.compatible && metrics.readable) {
      action = "Check wg_beta_daily SELECT access and the last 30 days of reporting data.";
      report.panelByRole = (await client.query(`WITH roles(task) AS (
          VALUES ('diner'), ('business'), ('organiser')
        ) SELECT roles.task,
          coalesce(sum(samples),0)::int AS attempts,
          coalesce(sum(samples) FILTER (WHERE outcome='completed'),0)::int AS completed,
          coalesce(sum(samples) FILTER (WHERE outcome='partial'),0)::int AS partial,
          coalesce(sum(samples) FILTER (WHERE outcome='blocked'),0)::int AS blocked,
          round(sum(ratings)/nullif(sum(samples),0),1)::float AS "meanRating"
        FROM roles LEFT JOIN wg_beta_daily d ON roles.task=d.task AND d.kind='panel'
          AND d.day BETWEEN (now() AT TIME ZONE 'Australia/Sydney')::date - 29
            AND (now() AT TIME ZONE 'Australia/Sydney')::date
        GROUP BY roles.task ORDER BY roles.task`)).rows;
      report.last30Days = (await client.query(`SELECT kind, task, outcome, sum(samples)::int AS samples,
        round(sum(seconds)/nullif(sum(samples),0),1) AS mean_seconds,
        round(100*sum(priced)/nullif(sum(shown),0),1) AS price_coverage_percent,
        round(sum(ratings)/nullif(sum(samples),0),1) AS mean_rating
        FROM wg_beta_daily WHERE day BETWEEN (now() AT TIME ZONE 'Australia/Sydney')::date - 29
          AND (now() AT TIME ZONE 'Australia/Sydney')::date
          AND (kind IN ('results','decision') OR (kind='panel' AND task IN ('diner','business','organiser')
            AND outcome IN ('completed','partial','blocked')))
        GROUP BY kind,task,outcome ORDER BY kind,task,outcome`)).rows.map(row => ({
          kind: row.kind, samples: row.samples,
          ...(row.kind === "results" ? { priceCoveragePercent: row.price_coverage_percent } : { meanSeconds: row.mean_seconds }),
          ...(row.kind === "panel" ? { task: row.task, outcome: row.outcome, meanRating: row.mean_rating } : {})
        }));
    }
    action = "Check the PostgreSQL connection and retry the readiness check.";
    await client.query("COMMIT");
  } catch {
    // Driver errors can contain credentials, connection URLs or private ballot data.
    report.sharedDatabase = "check failed";
    report.blockers.push(action);
    if (inTransaction) await client.query("ROLLBACK").catch(() => {});
  } finally {
    await client?.end().catch(() => {});
  }
}
if (!offline && target && configured && (!strict || report.databaseTarget === "hosted-candidate")) {
  const paths = strict ? hostedPaths : localPaths;
  // Load the inert HTML parser before starting the clock on network requests.
  await import("jsdom");
  report.stagingHealth = await Promise.all(paths.map(path => probe(target.origin, path)));
  for (const check of report.stagingHealth) {
    if (check.result !== "ok") report.blockers.push("Staging " + check.path + " failed (" + check.result + ").");
  }
}
if (!report.node24OrLater) report.blockers.push("Use Node 24 or later.");
if (!report.analyticsEnabled) report.blockers.push("Shared reporting disabled. Check the build and runtime settings before a measured pilot.");
if (!connectionString) report.blockers.push("Shared PostgreSQL not configured. Set DINNER_DATABASE_URL.");
if (report.sharedDatabase === "read replica") report.blockers.push("Shared PostgreSQL read replica. Connect to the writable primary.");
report.infrastructureReady = report.blockers.length === 0;
// The runner's database and the served app's database may differ.
const now = Date.now();
if (strict) {
  report.rehearsalKey = rehearsalKey(target, fixtureId);
  report.checkedAt = new Date(now).toISOString();
  if (report.revisionMatched) report.manifestSha256 = expectedRevision;
}
report.hostedChecksPassed = strict && healthyEvidence(report, expectedRevision, now);
if (strict && report.infrastructureReady && !report.hostedChecksPassed) {
  report.blockers.push("Hosted evidence expired or incomplete. Repeat the staging checks.");
  report.infrastructureReady = false;
}
if (offline) {
  let evidenceCurrent = false;
  if (args.length === 2 && args[0] === "--check-evidence" && !args[1].startsWith("--")) {
    try {
      const saved = JSON.parse(await readFile(args[1], "utf8"));
      const key = rehearsalKey(stagingOrigin(process.env.EXPECTED_PILOT_ORIGIN ?? ""), fixtureId);
      evidenceCurrent = key !== null && key === saved?.rehearsalKey &&
        saved.hostedChecksPassed === true && healthyEvidence(saved, expectedRevision, Date.now());
    } catch {
      // Never echo a report, filename or parser error.
    }
  }
  console.log(JSON.stringify({ evidenceCurrent }));
  if (!evidenceCurrent) process.exitCode = 1;
} else {
  console.log(JSON.stringify(report, null, 2));
  if (!(strict ? report.hostedChecksPassed : report.infrastructureReady)) process.exitCode = 1;
}
