import { expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { reviewDates, reviewedPrices, priceChanges, missingPriceComparisons, menuReviewQueue, modifiedSinceReview, sourceChanged } from "../menu-audit";

it.each([
  ["2026-04-05", "Sun, 05 Apr 2026 14:00:00 GMT"],
  ["2026-10-04", "Sun, 04 Oct 2026 13:00:00 GMT"],
])("compares Last-Modified at Sydney midnight after the DST transition on %s", (checked, header) => {
  const midnight = Date.parse(header);
  expect(modifiedSinceReview(midnight - 1000, checked)).toBe(false);
  expect(modifiedSinceReview(midnight, checked)).toBe(true);
  expect(modifiedSinceReview(NaN, checked)).toBe(false);
  expect(modifiedSinceReview(midnight, "2026-02-30")).toBe(false);
});

it("requires two different non-empty source tags before requesting comparison", () => {
  expect(sourceChanged(undefined, '"a"')).toBe(false);
  expect(sourceChanged('"a"', null)).toBe(false);
  expect(sourceChanged('W/"a"', ' W/"a" ')).toBe(false);
  expect(sourceChanged('"a"', '"b"')).toBe(true);
});

it("compares public prices in cents only for unambiguous matching offers", () => {
  const menu = { label: "Lunch", url: "https://example.org", checked: "2026-12-11",
    dishes: [{ name: "Rice", priceAUD: 8.1 }], set: { kind: "regular" as const, priceAUD: 52 } };
  const old = reviewedPrices([["sydney:sample", [menu, { ...menu, archived: true }, { ...menu, eventDate: "2026-12-25" }]]]);
  expect(old.map(row => row.cents)).toEqual([810, 5200]);
  const next = { ...old[0], cents: 900, checked: "2026-12-12" };
  expect(priceChanges(old, [next])[0]).toMatchObject({ previousCents: 810, needsDateReview: false });
  expect(priceChanges(old, [{ ...next, item: " RICE ", label: "lunch" }])).toHaveLength(1);
  expect(priceChanges(old, [{ ...next, checked: menu.checked }])[0].needsDateReview).toBe(true);
  expect(priceChanges(old, [next, next])).toEqual([]);
  expect(priceChanges(old, [{ ...next, label: "Dinner" }])).toEqual([]);
  expect(priceChanges(old, [{ ...next, minGuests: 6 }])).toEqual([]);
  expect(priceChanges(old, [{ ...next, venue: "melbourne:sample" }])).toEqual([]);
  expect(missingPriceComparisons(old, old)).toEqual([]);
  expect(missingPriceComparisons([old[0]], [next])).toEqual([]);
  expect(missingPriceComparisons([old[0]], [next, next])[0].reason).toMatch(/Multiple/);
  expect(missingPriceComparisons([old[0]], [{ ...next, url: "https://example.org/new" }])[0])
    .toMatchObject({ item: "Rice", previousSource: menu.url });
  expect(missingPriceComparisons(old, [])).toHaveLength(2);
});

const url = "https://example.org/menu";
const venue = "sydney:sample";
const old = reviewedPrices([[venue, [{ url, label: "Lunch", checked: "2026-12-01",
  dishes: [{ name: "Rice", priceAUD: 8 }, { name: "Soup", priceAUD: 9 }] }]]]);

it("excludes only valid expiries before the report day from missing prices", () => {
  const before = ["2027-02-28", "2027-02-29", "2027-03-01", "2027-03-02", undefined]
    .map((validUntil, i) => ({ ...old[0], item: String(i), validUntil }));
  expect(missingPriceComparisons(before, [], "2027-03-01").map(row => row.item))
    .toEqual(["1", "2", "3", "4"]);
});

it("merges overlapping evidence and sorts branches, sources and price changes independently of input order", () => {
  const changes = priceChanges(old, old.map(row => ({ ...row, cents: row.cents + 50 })));
  const failed = { venue, url, kind: "failed", reason: "HTTP 403" } as const;
  const signals = [failed, failed, { ...failed, venue: "melbourne:sample" },
    { ...failed, url: url + "/2" },
    { venue, url, kind: "due", reason: "Due soon" },
    { venue: "a", url, kind: "ending", reason: "Ends soon" }] as const;
  const links = new Map([[url, 403], [url + "/2", 404]]);
  const queue = menuReviewQueue(signals, links, [...changes, ...changes]);
  expect(queue).toEqual(menuReviewQueue([...signals].reverse(), links, [...changes].reverse()));
  expect(queue.map(row => row.venue)).toEqual(["melbourne:sample", venue, venue, "a"]);
  expect(queue[1]).toMatchObject({ priority: 1, source: url, confidence: "low", linkStatus: 403,
    action: expect.stringMatching(/manually/), dueWindow: "today",
    confidenceReasons: ["Due soon", "HTTP 403", "Price changed without a newer check date"],
    priceChanges: [{ previousCents: 800, cents: 850 }, { previousCents: 900, cents: 950 }] });
  expect(queue[3].priority).toBe(2);
});

it("separates changed prices from uncertain comparisons and unchecked links", () => {
  const after = [{ ...old[0], cents: 700, checked: "2026-12-02" }];
  const changes = priceChanges(old, after);
  expect(menuReviewQueue([], new Map(), changes)[0]).toMatchObject({
    priority: 3, confidence: "high", linkStatus: "unchecked", dueWindow: "within 14 days" });
  expect(menuReviewQueue([], new Map([[url, 200]]), changes, missingPriceComparisons(old, after)))
    .toMatchObject([{ source: url, linkStatus: 200, priority: 2, confidence: "low",
      confidenceReasons: expect.arrayContaining([expect.stringContaining("Soup")]), priceChanges: changes }]);
  expect(menuReviewQueue([], new Map())).toEqual([]);
});

it("caps review windows at the earliest deadline and keeps unreachable sources open", () => {
  const queue = menuReviewQueue([
    { venue, url, kind: "ending", daysLeft: 0, reason: "Ends today" },
    { venue, url, kind: "due", daysLeft: 9, reason: "Review due" },
    { venue: "other", url, kind: "failed", reason: "Unreachable" },
  ], new Map([[url, "unreachable"]]));
  expect(queue[0]).toMatchObject({ venue: "other", priority: 1, linkStatus: "unreachable" });
  expect(queue[1]).toMatchObject({ venue, priority: 1, dueInDays: 0, dueWindow: "today" });
});

it("compares source tags across reports without revising reviewed prices", () => {
  const dir = mkdtempSync(join(tmpdir(), "menu-history-"));
  const file = join(dir, "previous.json");
  const run = (tag: string, baseline = false) => {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
      globalThis.fetch = async () => new Response(null, {headers: {etag: ${JSON.stringify(tag)}}});
      process.argv = ["node", "menu-freshness", "--links", ...process.argv.slice(1)];
      await import("./scripts/menu-freshness.mjs");
    `, "--", ...(baseline ? ["--baseline", file] : [])], { encoding: "utf8", maxBuffer: 8_000_000 });
    return JSON.parse(result.stdout);
  };
  const before = run('"first"');
  writeFileSync(file, JSON.stringify(before));
  try {
    const after = run('"second"', true);
    expect(after.comparedWith).toBe(before.checkedAt);
    expect(after.changes).toEqual([]);
    expect(after.prices).toEqual(before.prices);
    expect(after.issues).toContainEqual(expect.objectContaining({ reason: expect.stringContaining("ETag changed") }));
  } finally {
    unlinkSync(file);
    rmdirSync(dir);
  }
}, 15000);

it("emits the queue alongside the existing offline report without requiring a snapshot", () => {
  const result = spawnSync(process.execPath, ["scripts/menu-freshness.mjs"], { encoding: "utf8" });
  const report = JSON.parse(result.stdout);
  expect(report.checkLinks).toBe(false);
  expect(report.prices).toBeUndefined();
  expect(report.reviewQueue).toEqual(expect.any(Array));
  expect(result.status).toBe(report.issues.length ? 1 : 0);
  for (const issue of [...report.issues, ...report.endingSoon]) {
    expect(report.reviewQueue).toContainEqual(expect.objectContaining({
      venue: issue.venue, source: issue.url, linkStatus: "unchecked" }));
  }
});

const fixture = { url, label: "Lunch", checked: "2026-10-01", dishes: [] };

it("orders the oldest missed checks first and keeps invalid dates due today", () => {
  const today = "2027-01-01";
  const signals = ["2026-10-03", "2026-10-01", "2026-02-30", "2027-01-02"].flatMap((checked, i) =>
    reviewDates(String(i), { ...fixture, checked }, today)!.signals);
  expect(menuReviewQueue(signals, new Map(), [], [], today)).toMatchObject([
    { venue: "1", dueOn: "2026-12-30", overdueDays: 2, dueInDays: 0, priority: 1 },
    { venue: "0", dueOn: today, overdueDays: 0, priority: 1 },
    { venue: "2", dueOn: today, confidenceReasons: [expect.stringContaining("invalid")] },
    { venue: "3", dueOn: today, confidenceReasons: [expect.stringContaining("future")] },
  ]);
});

it("includes day 14 and selects the earlier action across overlapping expiry and review windows", () => {
  const today = "2026-12-16";
  const dates = reviewDates(venue, fixture, today)!;
  expect(dates.signals[0]).toMatchObject({ kind: "due", daysLeft: 14 });
  expect(reviewDates(venue, fixture, "2026-12-15")!.signals).toEqual([]);
  const both = reviewDates(venue, { ...fixture, checked: "2026-09-20", validUntil: "2026-12-30" }, today)!;
  expect(both.signals).toHaveLength(2);
  expect(menuReviewQueue(both.signals, new Map(), [], [], today)[0]).toMatchObject({
    dueOn: "2026-12-19", priority: 2, action: "Schedule a menu recheck" });
  const event = { ...fixture, eventDate: today, validUntil: "2026-12-20" };
  expect(reviewDates(venue, event, today)?.signals).toMatchObject([{ kind: "ending", daysLeft: 0 }]);
  expect(reviewDates(venue, event, "2026-12-17")).toBeUndefined();
  expect(reviewDates(venue, { ...fixture, archived: true }, today)).toBeUndefined();
});

it("uses the offline report day for baseline expiry and keeps invalid expiries in the queue", () => {
  const dir = mkdtempSync(join(tmpdir(), "menu-expiry-"));
  const file = join(dir, "previous.json");
  const prices = [{ ...old[0], validUntil: "2027-02-28" }, { ...old[1], validUntil: "2027-02-29" }];
  writeFileSync(file, JSON.stringify({ prices }));
  try {
    const run = (date: string) => {
      const result = spawnSync(process.execPath, ["scripts/menu-freshness.mjs", "--as-of", date, "--baseline", file],
        { encoding: "utf8", maxBuffer: 8_000_000 });
      return JSON.parse(result.stdout).reviewQueue.find((row: { venue: string }) => row.venue === venue);
    };
    expect(run("2027-02-28").confidenceReasons).toHaveLength(2);
    expect(run("2027-03-01").confidenceReasons).toEqual([expect.stringContaining("Soup")]);
  } finally {
    unlinkSync(file);
    rmdirSync(dir);
  }
}, 15000);

it("replays a fixed offline report and rejects impossible dates", () => {
  const run = (date: string) => spawnSync(process.execPath, ["scripts/menu-freshness.mjs", "--as-of", date],
    { encoding: "utf8", maxBuffer: 8_000_000 });
  const first = run("2027-03-15");
  expect(JSON.parse(first.stdout)).toMatchObject({ asOf: "2027-03-15", checkLinks: false,
    checkedAt: "2027-03-15T00:00:00.000Z" });
  expect(run("2027-03-15").stdout).toBe(first.stdout);
  const invalid = run("2027-02-29");
  expect(invalid.status).toBe(1);
  expect(invalid.stdout).toBe("");
  expect(invalid.stderr).toContain("real calendar date");
}, 15000);
