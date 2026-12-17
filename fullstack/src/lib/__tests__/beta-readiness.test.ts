// @vitest-environment node
import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { analyticsTable, dinnerTable } from "../dining-schema";

const db = vi.hoisted(() => ({
  query: vi.fn(), connect: vi.fn(), end: vi.fn(),
  Client: vi.fn()
}));
vi.mock("pg", () => ({ Client: db.Client }));
vi.mock("../venue-menus.ts", () => ({ menuEntries: () => [], priceCoverage: () => ({
  freshVenues: 0, expiringVenueIds: [], projectedVenuesInSevenDays: 0
}) }));

const readEvidence = vi.hoisted(() => vi.fn());
vi.mock("node:fs/promises", async importOriginal => ({
  ...await importOriginal<typeof import("node:fs/promises")>(), readFile: readEvidence
}));
const now = Date.parse("2026-12-18T00:00:00.000Z");
const stamp = new Date(now - 60000).toISOString();
const secret = "postgres://private:secret@host/database";
const argv = process.argv;
const exitCode = process.exitCode;
const http = vi.fn<typeof fetch>();
const mailbox = "help+pilot@inbox.example";
beforeEach(() => {
  vi.setSystemTime(now);
  vi.stubEnv("EXPECTED_PILOT_BALLOT_ID", "c".repeat(32));
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL", mailbox);
  vi.stubEnv("EXPECTED_PILOT_SHA256", "a".repeat(64));
  vi.stubGlobal("fetch", http);
  vi.stubEnv("DINNER_DATABASE_URL", secret);
  vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", "1");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  process.argv = argv;
  process.exitCode = exitCode;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.resetModules();
});

function table(names: string, key: string) {
  return {
    is_table: true, readable: true, insertable: true, updatable: true, deletable: true,
    key_columns: key.split(" "),
    columns: names.split(" ").map(name => ({
      name, required: true, defaulted: false, generated: false,
      type: ["evening", "day"].includes(name) ? "date" :
        ["samples", "seconds", "shown", "priced", "ratings"].includes(name) ? "bigint" : "text"
    }))
  };
}

function setup(host = "db.example") {
  const dinners = table("id owner evening data", "id");
  const daily = table("day kind task outcome samples seconds shown priced ratings", "day kind task outcome");
  const fixture = { date: "2026-12-18", city: "sydney", closed: false, stamp, voteStored: true };
  db.Client.mockImplementation(function () { return { ...db, host }; });
  db.end.mockResolvedValue(undefined);
  db.query.mockImplementation(async (sql: string, params?: string[]) => {
    if (sql.includes("pg_catalog.pg_class")) return { rows: [params?.[0] === "wg_dinners" ? dinners : daily] };
    if (sql.includes("Staging rehearsal") && !sql.includes("jsonb_array_length")) return { rows: [fixture] };
    if (sql.startsWith("SHOW")) return { rows: [{ default_transaction_read_only: "off" }] };
    if (sql.includes("pg_is_in_recovery")) return { rows: [{ replica: false }] };
    if (sql.includes("jsonb_array_length")) return { rows: [{ events: 1, votes: 4, referred: 1 }] };
    if (sql.startsWith("SELECT kind")) return { rows: [{ kind: "results", samples: 2, price_coverage_percent: "75.0" }] };
    return { rows: [] };
  });
  return { dinners, daily, fixture };
}

async function run(...args: string[]) {
  process.argv = ["node", "beta-readiness.mjs", ...args];
  process.exitCode = 0;
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../../../scripts/beta-readiness.mjs");
  expect(log).toHaveBeenCalledTimes(1);
  const output = log.mock.calls[0][0];
  expect(output).not.toContain("secret");
  expect(output).not.toContain("stage.example");
  expect(output).not.toContain("db.example");
  expect(output).not.toContain("atlas.food");
  expect(output).not.toContain("inbox.example");
  const report = JSON.parse(output);
  const passed = report.evidenceCurrent ?? (args.includes("--require-hosted") ? report.hostedChecksPassed : report.infrastructureReady);
  expect(process.exitCode).toBe(passed ? 0 : 1);
  return report;
}

it("keeps reports and only reads by default", async () => {
  setup();
  expect(await run()).toMatchObject({
    stagingTarget: "not checked", hostedChecksPassed: false,
    infrastructureReady: true, ballotTable: true, analyticsTable: true,
    voteHandoffPercent: 25, panelByRole: [], last30Days: [{ priceCoveragePercent: "75.0" }]
  });
  const statements = db.query.mock.calls.map(([sql]) => sql);
  expect(http).not.toHaveBeenCalled();
  expect(statements[1]).toBe("BEGIN READ ONLY");
  expect(statements.every(sql => /^(SHOW |BEGIN READ ONLY$|SELECT |WITH |COMMIT$)/.test(sql))).toBe(true);
});

it("reports both incompatible schemas without reading either table or exposing metadata", async () => {
  const { dinners, daily } = setup();
  dinners.columns[1].name = secret;
  daily.columns[4].type = "integer";
  daily.columns[5].required = false;
  daily.key_columns.pop();
  const report = await run("--initialise", "extra");
  expect(report).toMatchObject({ infrastructureReady: false, ballotTable: true, analyticsTable: true,
    ballotSchemaCompatible: false, analyticsSchemaCompatible: false });
  expect(report.blockers.join(" ")).toMatch(/wg_dinners.*missing owner.*wg_beta_daily.*samples bigint.*seconds bigint.*PRIMARY KEY/);
  expect(db.query.mock.calls.flat().join(" ")).not.toMatch(/CREATE TABLE|jsonb_array_length|WITH roles/);
});

it("preserves ballot totals when the analytics role lacks SELECT and UPDATE", async () => {
  const { daily } = setup();
  daily.readable = daily.updatable = false;
  const report = await run();
  expect(report).toMatchObject({ infrastructureReady: false, writePrivileges: false, voteHandoffPercent: 25 });
  expect(report.panelByRole).toBeUndefined();
  expect(report.blockers.join(" ")).toContain("SELECT, UPDATE");
});

it("only initialises on the exact flag", async () => {
  setup();
  expect(await run("--initialise")).toMatchObject({ stagingTarget: "not checked", hostedChecksPassed: false });
  expect(http).not.toHaveBeenCalled();
  expect(db.query.mock.calls.slice(0, 4)).toEqual([["BEGIN"], [dinnerTable], [analyticsTable], ["COMMIT"]]);
});

const origin = "https://stage.example";
function html(content: string) {
  return new Response("<html>" + content + "</html>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

const supportLink = `<a class="break-all" href="mailto:${mailbox}">${mailbox}</a>`;
function healthyResponses(mode = "reporting", support = supportLink, ballot = {}, age = "0", decoy = false, overrides: Record<number, Response> = {}) {
  const cityMain = '<main id="main-content"><input type="search" aria-label="Search dish, place or area in Sydney"></main>';
  const responses = [
    html("<title>wheresgood.food | Sydney · Open Right Now</title>" + cityMain),
    html("<title>Melbourne Live Food Atlas | Restaurants, cafes &amp; bars | wheresgood.food</title>" + cityMain.replace("Sydney", "Melbourne")),
    html(`${decoy ? "<!--" : ""}<main data-panel-mode="${mode}" data-pilot-revision="${"a".repeat(64)}"><h1 class="heading">Try a dinner task</h1></main>${decoy ? "--><main><h1>Try a dinner task</h1></main>" : ""}`),
    html('<main><nav aria-label="Partner navigation"></nav><header><a href="/partners?trial=clubs#demo">Club</a><a href="/partners?trial=companies#demo">Office</a></header><section id="demo"></section></main><!--$!--><template data-dgst=""></template><!--/$-->'),
    Response.json({ citySlug: "sydney", counts: { totalDiningVenues: 10 } }),
    Response.json({ id: "c".repeat(32), event: "Staging rehearsal",
      date: "2026-12-18", city: "sydney", closed: false, host: stamp, ...ballot }, { headers: { Age: age } }),
    html(`<main><section aria-labelledby="private-help">${support}</section></main>`)
  ];
  responses.forEach((response, index) => http.mockResolvedValueOnce(overrides[index] ?? response));
}

const candidate = "https://stage.atlas.food";
const gate = ["--require-hosted", "--staging-origin", candidate];

const sydneyTitle = "<title>wheresgood.food | Sydney &middot; Open Right Now</title>";
const atlas = '<main id="main-content"><button>Explore</button></main>';
it.each([
  [0, `<!--${sydneyTitle}-->${atlas}`],
  [0, sydneyTitle + atlas],
  [0, `${sydneyTitle}<main>Application error</main>`],
  [0, `${sydneyTitle}<meta name="next-error" content="not-found">${atlas}`],
  [0, `${sydneyTitle}<template data-dgst="secret"></template>${atlas}`],
  [0, `${sydneyTitle}<meta http-equiv="refresh" content="0;url=/secret">${atlas}`],
  [1, `<script><title>Melbourne Live Food Atlas</title></script>${atlas}`],
  [2, `<main data-panel-mode="reporting" data-pilot-revision="${"a".repeat(64)}"><h1 hidden>Try a dinner task</h1></main>`],
  [3, '<main><nav aria-label="Partner navigation"></nav></main><main><header><a href="#demo">Demo</a></header><section id="demo"></section></main>']
] as const)("rejects invalid HTTP 200 page at probe %i (%#)", async (index, markup) => {
  setup("db.atlas.food");
  healthyResponses("reporting", supportLink, {}, "0", false, { [index]: html(markup) });
  const report = await run(...gate);
  expect(report.hostedChecksPassed).toBe(false);
  expect(report.stagingHealth[index].result).toBe("unexpected content");
  expect(report.blockers).toHaveLength(1);
});

it("rejects JSON failures even alongside valid data", async () => {
  setup("db.atlas.food");
  healthyResponses("reporting", supportLink, { success: false }, "0", false, {
    4: Response.json({ ok: false, citySlug: "sydney", counts: { totalDiningVenues: 10 } })
  });
  expect((await run(...gate)).blockers).toEqual([
    "Staging /api/v1/meta failed (unexpected content).", "Staging pilot ballot failed (unexpected content)."
  ]);
});

it("ignores revision labels in comments and excludes staging fixtures from totals", async () => {
  setup("db.atlas.food");
  healthyResponses("reporting", supportLink, {}, "0", true);
  expect(await run(...gate)).toMatchObject({ hostedChecksPassed: false, revisionMatched: false });
  expect(db.query.mock.calls.flat().join(" ")).toContain("IS DISTINCT FROM 'Staging rehearsal'");
});

it("holds when staging serves a different ballot and redacts the ID", async () => {
  setup("db.atlas.food");
  vi.stubEnv("EXPECTED_PILOT_BALLOT_ID", "f".repeat(32));
  healthyResponses();
  const report = await run(...gate);
  expect(report.hostedChecksPassed).toBe(false);
  expect(JSON.stringify(report)).not.toContain("f".repeat(32));
});

it("rejects a stale build even if the routes and database work", async () => {
  setup("db.atlas.food");
  vi.stubEnv("EXPECTED_PILOT_SHA256", "b".repeat(64));
  healthyResponses();
  expect(await run(...gate)).toMatchObject({ hostedChecksPassed: false, revisionMatched: false });
});

it.each(["", "latest"])("requires an independent digest before hosted probes %s", async digest => {
  vi.stubEnv("EXPECTED_PILOT_SHA256", digest);
  expect(await run(...gate)).toMatchObject({ hostedChecksPassed: false });
  expect(http).not.toHaveBeenCalled();
  expect(db.Client).not.toHaveBeenCalled();
});

it.each([gate, [...gate.slice(1), gate[0]]])("accepts a healthy hosted candidate with either flag order %#", async (...args) => {
  setup("db.atlas.food");
  healthyResponses();
  expect(await run(...args)).toMatchObject({ hostedChecksPassed: true, blockers: [] });
  expect(http).toHaveBeenCalledTimes(7);
  expect(http).toHaveBeenLastCalledWith(candidate + "/privacy",
    expect.objectContaining({ method: "GET", redirect: "manual", credentials: "omit" }));
  expect(db.query.mock.calls[1]).toEqual(["BEGIN READ ONLY"]);
});

it.each([undefined, "bad..local@inbox.example", mailbox + "?cc=secret"])(
  "blocks invalid support configuration before strict probes %#", async value => {
    vi.stubEnv("NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL", value);
    const report = await run(...gate);
    expect(report.blockers.join(" ")).toContain("NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL");
    expect(db.Client).not.toHaveBeenCalled();
    expect(http).not.toHaveBeenCalled();
  }
);

it.each([
  "No private email address is available here.",
  supportLink.replace(mailbox, "other@inbox.example"),
  supportLink.replace('">', '?subject=secret">'),
  supportLink.replace(`>${mailbox}<`, ">other@inbox.example<"),
  `<!--${supportLink}--><script>${supportLink}</script>`,
  `<div hidden>${supportLink}</div>`,
  `</section>${supportLink}<section>`
])("rejects missing or incorrect private support markup %#", async support => {
  setup("db.atlas.food");
  healthyResponses("reporting", support);
  const report = await run(...gate);
  expect(report).toMatchObject({ hostedChecksPassed: false, revisionMatched: true,
    blockers: ["Staging /privacy failed (unexpected content)."] });
});

it.each([
  [], ["--initialise"], ["--staging-origin"], ["--staging-origin", "http://localhost:3100"],
  ["--staging-origin", origin], ["--staging-origin", "https://mock.atlas.food"],
  ["--staging-origin", "https://10.0.0.1"], ["--staging-origin", candidate + "/secret"],
  [...gate.slice(1), "--initialise"], [...gate.slice(1), "extra"], gate
])("rejects invalid or non-hosted strict arguments before connecting %#", async (...args) => {
  setup("db.atlas.food");
  expect(await run("--require-hosted", ...args)).toMatchObject({ hostedChecksPassed: false });
  expect(db.Client).not.toHaveBeenCalled();
  expect(http).not.toHaveBeenCalled();
});

it.each(["localhost", "postgres", "db.example", "db.example.org.", "mock-db.atlas.food"])(
  "rejects strict database target %s before connecting", async host => {
    setup(host);
    const report = await run(...gate);
    expect(report.hostedChecksPassed).toBe(false);
    expect(report.blockers.join(" ")).toContain("DINNER_DATABASE_URL");
    expect(db.connect).not.toHaveBeenCalled();
    expect(http).not.toHaveBeenCalled();
  }
);

it.each(["DINNER_DATABASE_URL", "NEXT_PUBLIC_DINING_ANALYTICS"])("requires %s before strict probes", async key => {
  setup("db.atlas.food");
  vi.stubEnv(key, undefined);
  expect((await run(...gate)).hostedChecksPassed).toBe(false);
  expect(db.connect).not.toHaveBeenCalled();
  expect(http).not.toHaveBeenCalled();
});

it("fails strict checks with healthy pages but missing database privileges", async () => {
  setup("db.atlas.food").daily.updatable = false;
  healthyResponses();
  expect(await run(...gate)).toMatchObject({ hostedChecksPassed: false, writePrivileges: false });
});

it("fails strict checks when a hosted candidate serves practice mode", async () => {
  setup("db.atlas.food");
  healthyResponses("practice");
  const report = await run(...gate);
  expect(report.hostedChecksPassed).toBe(false);
  expect(report.stagingHealth[2].result).toBe("unexpected content");
});

it.each([
  "http://localhost:3100", "http://127.0.0.1:3100", "http://[::1]:3100",
  "https://LOCALHOST.", "https://app.localhost", "https://127.0.0.2", "https://[::ffff:127.0.0.1]"
])("keeps successful local probes distinct from hosted checks at %s", async target => {
  setup();
  healthyResponses();
  const report = await run("--staging-origin", target);
  expect(report).toMatchObject({
    stagingTarget: "local", infrastructureReady: true, hostedChecksPassed: false, blockers: []
  });
  expect(report.stagingHealth).toHaveLength(5);
});

it.each([
  ["localhost", "local"], ["127.0.0.1", "local"], ["::1", "local"],
  ["/var/run/postgresql", "local"], ["postgres", "unknown"], ["10.0.0.1", "unknown"]
])("does not count a runner database at %s as hosted evidence", async (host, databaseTarget) => {
  setup(host);
  healthyResponses();
  expect(await run("--staging-origin", origin)).toMatchObject({
    stagingTarget: "hosted-candidate", databaseTarget, infrastructureReady: true, hostedChecksPassed: false
  });
});

it("keeps local practice probes useful without shared infrastructure", async () => {
  vi.stubEnv("DINNER_DATABASE_URL", undefined);
  vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", undefined);
  healthyResponses("practice");
  const report = await run("--staging-origin", "http://localhost:3100");
  expect(report).toMatchObject({
    stagingTarget: "local", databaseTarget: "not configured", infrastructureReady: false, hostedChecksPassed: false
  });
  expect(report.stagingHealth.map((check: { result: string }) => check.result)).toEqual(Array(5).fill("ok"));
  expect(report.blockers).toHaveLength(2);
  expect(db.Client).not.toHaveBeenCalled();
});

it("requires the database checks even with healthy candidate pages", async () => {
  setup().daily.updatable = false;
  healthyResponses();
  expect(await run("--staging-origin", origin)).toMatchObject({
    infrastructureReady: false, hostedChecksPassed: false, writePrivileges: false
  });
});

it("checks fixed staging paths without credentials, redirects or writes", async () => {
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL", undefined);
  setup();
  healthyResponses();
  const report = await run("--staging-origin", origin + "/");
  const paths = ["/", "/melbourne", "/beta", "/partners", "/api/v1/meta"];
  expect(report).toMatchObject({
    stagingTarget: "hosted-candidate", databaseTarget: "hosted-candidate",
    infrastructureReady: true, hostedChecksPassed: false
  });
  expect(report.stagingHealth).toEqual(paths.map(path => ({
    path, status: 200, latencyMs: expect.any(Number), result: "ok"
  })));
  expect(http.mock.calls).toEqual(paths.map(path => [origin + path, {
    method: "GET", redirect: "manual", credentials: "omit", signal: expect.any(AbortSignal)
  }]));
  expect(db.query.mock.calls[1]).toEqual(["BEGIN READ ONLY"]);
});

it("rejects a practice build even when reporting is enabled in the checker", async () => {
  setup();
  http.mockImplementation(async () => html('<main data-panel-mode="practice"><h1>Try a dinner task</h1></main>'));
  const report = await run("--staging-origin", origin);
  expect(report.stagingHealth[2]).toMatchObject({ path: "/beta", result: "unexpected content" });
  expect(report.hostedChecksPassed).toBe(false);
  expect(report.infrastructureReady).toBe(false);
});

it.each([
  [], ["http://stage.example"], ["https://secret@stage.example"], [origin + "/secret/.."],
  [origin + "?secret"], [origin + "#secret"], ["https://wheresgood.food"],
  ["https://wheresgood.bar"], ["https://WWW.WHERESGOOD.BAR.:443"],
  ["https://[secret"], [origin, "--initialise"]
])("rejects invalid staging arguments without HTTP or initialisation %#", async (...args) => {
  setup();
  const report = await run("--staging-origin", ...args);
  expect(report).toMatchObject({ stagingTarget: "invalid", hostedChecksPassed: false });
  expect(report.infrastructureReady).toBe(false);
  expect(http).not.toHaveBeenCalled();
  expect(db.query.mock.calls[0][0]).toMatch(/^SHOW/);
});

it("reports each failed check without exposing responses, redirect targets or errors", async () => {
  setup();
  http.mockResolvedValueOnce(Response.redirect(origin + "/secret"))
    .mockResolvedValueOnce(new Response("secret", { status: 503 }))
    .mockResolvedValueOnce(html("<title>Login secret</title>"))
    .mockRejectedValueOnce(new Error(secret))
    .mockResolvedValueOnce(Response.json({ error: "secret" }));
  const report = await run("--staging-origin", origin);
  expect(report.infrastructureReady).toBe(false);
  expect(report.blockers).toHaveLength(5);
  expect(report.stagingHealth).toMatchObject([
    { status: 302, result: "redirect" }, { status: 503, result: "http error" },
    { status: 200, result: "unexpected content" }, { status: null, result: "request failed" },
    { status: 200, result: "unexpected content" }
  ]);
});

it("rejects the generic layout title on the Sydney route", async () => {
  setup();
  http.mockImplementation(async () => html("<title>wheresgood.food | Sydney &amp; Melbourne Live Food Atlas</title>"));
  const report = await run("--staging-origin", origin);
  expect(report.stagingHealth[0]).toMatchObject({ path: "/", result: "unexpected content" });
});

it("times out both pending requests and stalled bodies and rejects wrong MIME or malformed JSON", async () => {
  setup();
  vi.useFakeTimers();
  const started = Promise.withResolvers<void>();
  http.mockImplementationOnce(() => new Promise<Response>(() => {}))
    .mockResolvedValueOnce(new Response(new ReadableStream(), { headers: { "Content-Type": "text/html" } }))
    .mockResolvedValueOnce(new Response("<html><h1>Try a dinner task</h1></html>"))
    .mockResolvedValueOnce(html("<title>Melbourne Live Food Atlas</title>"))
    .mockImplementationOnce(async () => {
      started.resolve();
      return new Response("secret", { headers: { "Content-Type": "application/json" } });
    });
  const pending = run("--staging-origin", "http://127.0.0.1:3100");
  await started.promise;
  await vi.advanceTimersByTimeAsync(5000);
  expect((await pending).stagingHealth).toMatchObject([
    { status: null, result: "timeout" }, { status: 200, result: "timeout" },
    { result: "unexpected content" }, { result: "unexpected content" }, { result: "unexpected content" }
  ]);
  expect(http.mock.calls[0][1]?.signal?.aborted).toBe(true);
});

it("handles malformed connection settings without logging the error", async () => {
  setup();
  db.Client.mockImplementation(() => { throw new Error(secret); });
  const report = await run();
  expect(report.sharedDatabase).toBe("check failed");
  expect(report.blockers.join(" ")).toContain("DINNER_DATABASE_URL");
});

it("rolls back failed initialisation and only reports safe guidance", async () => {
  setup();
  db.query.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error(secret));
  const report = await run("--initialise");
  expect(report.blockers.join(" ")).toContain("CREATE privileges");
  expect(db.query).toHaveBeenLastCalledWith("ROLLBACK");
  expect(db.end).toHaveBeenCalledOnce();
});

it("distinguishes a missing table from an incompatible one and keeps the other report", async () => {
  const { daily } = setup();
  db.query.mockResolvedValueOnce({ rows: [{ default_transaction_read_only: "off" }] })
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({ rows: [{ replica: false }] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [daily] });
  const report = await run();
  expect(report).toMatchObject({ infrastructureReady: false, ballotTable: false, analyticsTable: true,
    last30Days: [{ priceCoveragePercent: "75.0" }] });
  expect(report.blockers.join(" ")).toMatch(/Missing wg_dinners.*--initialise/);
});

it("rejects generated inputs and views even when all column names match", async () => {
  const { dinners, daily } = setup();
  dinners.columns[3].generated = true;
  daily.is_table = false;
  const report = await run();
  expect(report.blockers.join(" ")).toMatch(/wg_dinners.*writable data.*wg_beta_daily.*expected a table/);
  expect(report.infrastructureReady).toBe(false);
});

it.each([
  { stamp: "secret" }, { stamp: new Date(now + 1).toISOString() },
  { stamp: new Date(now - 3600000).toISOString() }, { closed: true }
])("rejects matching but invalid rehearsal records %#", async change => {
  const { fixture } = setup("db.atlas.food");
  Object.assign(fixture, change);
  healthyResponses("reporting", supportLink, { host: fixture.stamp, closed: fixture.closed });
  const report = await run(...gate);
  expect(report.hostedChecksPassed).toBe(false);
  expect(report.blockers.join(" ")).toContain("within the last hour");
});

it("withholds hosted sign-off when the operator's guest vote is absent", async () => {
  setup("db.atlas.food").fixture.voteStored = false;
  healthyResponses();
  const report = await run(...gate);
  expect(report.hostedChecksPassed).toBe(false);
  expect(report.blockers.join(" ")).toContain("QA vote");
});

it.each([{ host: new Date(now).toISOString() }, { votes: [] }, { venueSelections: [] }, { cohostGeneration: "secret" }, { error: "secret" }])(
  "rejects inconsistent or unhealthy public ballots %#", async change => {
    setup("db.atlas.food");
    healthyResponses("reporting", supportLink, change);
    expect((await run(...gate)).hostedChecksPassed).toBe(false);
  }
);

it("checks saved evidence offline and fails closed on stale or unhealthy reports", async () => {
  setup("db.atlas.food");
  healthyResponses();
  const saved = await run(...gate);
  expect(saved.hostedChecksPassed).toBe(true);
  expect(http.mock.calls.every(([, options]) => options?.cache === "no-store")).toBe(true);
  vi.clearAllMocks();
  async function check(raw: string, expected = false) {
    vi.resetModules();
    vi.restoreAllMocks();
    readEvidence.mockResolvedValueOnce(raw);
    expect(await run("--check-evidence", "secret.json")).toEqual({ evidenceCurrent: expected });
  }
  vi.stubEnv("EXPECTED_PILOT_ORIGIN", "");
  await check(JSON.stringify(saved));
  vi.stubEnv("EXPECTED_PILOT_ORIGIN", "https://other.atlas.food");
  await check(JSON.stringify(saved));
  vi.stubEnv("EXPECTED_PILOT_ORIGIN", candidate);
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL", "different@inbox.example");
  await check(JSON.stringify(saved));
  vi.stubEnv("NEXT_PUBLIC_PRIVATE_SUPPORT_EMAIL", mailbox);
  vi.stubEnv("EXPECTED_PILOT_BALLOT_ID", "f".repeat(32));
  await check(JSON.stringify(saved));
  vi.stubEnv("EXPECTED_PILOT_BALLOT_ID", "c".repeat(32));
  await check(JSON.stringify(saved), true);
  await check("secret");
  for (const change of [
    { rehearsalKey: createHash("sha256").update(JSON.stringify([candidate, "c".repeat(32)])).digest("hex") },
    { checkedAt: new Date(now - 900000).toISOString(), ballotStampedAt: new Date(now - 960000).toISOString() },
    { checkedAt: new Date(now + 1).toISOString() }, { ballotStampedAt: new Date(now - 3600000).toISOString() },
    { rehearsalVoteStored: false }, { hostedChecksPassed: false }, { manifestSha256: "b".repeat(64) }, { blockers: ["secret"] },
    { sharedDatabase: "read replica" }, { writePrivileges: false }, { stagingTarget: "local" },
    { stagingHealth: saved.stagingHealth.slice(1) },
    { stagingHealth: Array(7).fill(saved.stagingHealth[0]) },
    { stagingHealth: [...saved.stagingHealth.slice(0, 6), { ...saved.stagingHealth[6], status: 503 }] }
  ]) await check(JSON.stringify({ ...saved, ...change }));
  expect(db.Client).not.toHaveBeenCalled();
  expect(http).not.toHaveBeenCalled();
});

it.each(["60", "-0", "0.0", ""])("rejects a cached ballot or malformed Age header %#", async age => {
  setup("db.atlas.food");
  healthyResponses("reporting", supportLink, {}, age);
  expect((await run(...gate)).blockers).toEqual(["Staging pilot ballot failed (unexpected content)."]);
});
