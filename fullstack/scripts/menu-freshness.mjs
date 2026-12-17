import { menuEntries, validMenuDay } from "../src/lib/venue-menus.ts";
import { reviewDates, reviewedPrices, priceChanges, missingPriceComparisons, menuReviewQueue, modifiedSinceReview, sourceChanged } from "../src/lib/menu-audit.ts";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values } = parseArgs({ args: process.argv.slice(2), options: {
  links: { type: "boolean" }, snapshot: { type: "boolean" },
  baseline: { type: "string" }, "as-of": { type: "string" },
} });
const checkLinks = !!values.links;
const asOf = values["as-of"];
if (asOf !== undefined && (!validMenuDay(asOf) || checkLinks)) {
  throw new Error("Use --as-of YYYY-MM-DD with a real calendar date in offline mode only");
}
const earlier = values.baseline !== undefined
  ? JSON.parse(readFileSync(values.baseline, "utf8").replace(/^\uFEFF/, ""))
  : undefined;
if (values.baseline !== undefined && !Array.isArray(earlier?.prices)) throw new Error("Expected an earlier menu report with prices");
const sourceTags = {};
const sources = new Map();
const issues = [];
const signals = [];
const links = new Map();
const endingSoon = [];
const active = new Map();
const venues = new Set();
const checkedAt = asOf ? new Date(asOf) : new Date();
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Australia/Sydney" }).format(checkedAt);
for (const [venue, editions] of menuEntries()) {
  for (const menu of editions) {
    const dates = reviewDates(venue, menu, today);
    if (!dates) continue;
    const source = new URL(menu.url);
    if (source.protocol !== "https:") throw new Error("Expected HTTPS for " + venue);
    venues.add(venue);
    const key = source.href;
    if (!sources.has(key)) sources.set(key, new Set());
    sources.get(key).add(venue);
    active.set(venue, [...(active.get(venue) || []), { menu, key }]);
    if (dates.lastDay) endingSoon.push({ venue, url: key, lastDay: dates.lastDay });
    signals.push(...dates.signals);
    for (const signal of dates.signals) {
      if (signal.kind !== "ending") issues.push({ venue, checked: menu.checked, url: key, reason: signal.reason });
    }
  }
}

if (checkLinks) {
  const queue = [...sources];
  async function worker() {
    while (queue.length) {
      const [url, names] = queue.shift();
      try {
        let response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(12000) }).catch(() => null);
        // Some menu hosts only support GET. Read headers without downloading the full PDF.
        if (!response || [403, 405, 501].includes(response.status)) {
          response = await fetch(url, { signal: AbortSignal.timeout(12000) });
          await response.body?.cancel();
        }
        links.set(url, response.status);
        const modified = Date.parse(response.headers.get("last-modified") || "");
        const tag = response.headers.get("etag");
        const previousTag = earlier?.sourceTags?.[url];
        const tagChanged = response.ok && sourceChanged(previousTag, tag);
        if (response.ok && tag) sourceTags[url] = tag;
        else if (typeof previousTag === "string") sourceTags[url] = previousTag;
        for (const venue of names) {
          const changed = active.get(venue).some(({ menu, key }) =>
            key === url && modifiedSinceReview(modified, menu.checked));
          if (!response.ok || changed || tagChanged) {
            const reason = !response.ok ? "Manual link check required, HTTP " + response.status :
              tagChanged ? "Source ETag changed since last check. Verify menu manually" : "Source modified since review";
            issues.push({ venue, url, reason });
            signals.push({ venue, url, reason, kind: response.ok ? "modified" : "failed" });
          }
        }
      } catch {
        if (typeof earlier?.sourceTags?.[url] === "string") sourceTags[url] = earlier.sourceTags[url];
        links.set(url, "unreachable");
        const reason = "Source unreachable, check manually";
        issues.push({ venue: [...names].join(", "), url, reason });
        for (const venue of names) signals.push({ venue, url, reason, kind: "failed" });
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
}
const prices = reviewedPrices([...active].map(([venue, rows]) => [venue, rows.map(row => row.menu)]));
let changes;
let missing;
if (earlier) {
  changes = priceChanges(earlier.prices, prices);
  missing = missingPriceComparisons(earlier.prices, prices, today);
  issues.push(...missing);
  for (const change of changes) {
    if (change.needsDateReview) issues.push({ ...change, reason: "Price changed without a newer check date" });
  }
}
const reviewQueue = menuReviewQueue(signals, links, changes, missing, today);
console.log(JSON.stringify({ checkedAt, asOf: today, venues: venues.size, sources: sources.size, checkLinks, endingSoon, issues, reviewQueue,
  comparedWith: earlier?.checkedAt, sourceTags: checkLinks ? sourceTags : undefined,
  changes, prices: checkLinks || values.snapshot ? prices : undefined }, null, 2));
if (issues.length || !venues.size) process.exitCode = 1;
