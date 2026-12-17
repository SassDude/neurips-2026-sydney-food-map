import { readFileSync } from "node:fs";
import { menuEntries } from "../src/lib/venue-menus.ts";

const read = file => JSON.parse(readFileSync(new URL("../data/" + file + ".json", import.meta.url)));
const active = new Set();
const conflicts = [];
const closed = [];
const normalize = value => value?.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
for (const [city, master, extra] of [
  ["sydney", "venues_master", "enriched_media_and_events"],
  ["melbourne", "melbourne_venues_master", "melbourne_enriched_media"]
]) {
  const enriched = read(extra).venues;
  const seen = new Map();
  for (const venue of read(master).venues) {
    const key = city + ":" + venue.id;
    const status = enriched[venue.id]?.business_status ?? venue.business_status;
    if (status?.startsWith("CLOSED")) {
      closed.push({ key, status });
      continue;
    }
    if (["hq", "precinct"].includes(venue.tier)) continue;
    active.add(key);
    const identities = { id: venue.id, place: venue.google_place_id,
      listing: venue.address && normalize(venue.name) + "|" + normalize(venue.address) };
    for (const [kind, value] of Object.entries(identities)) {
      if (!value) continue;
      const identity = kind + ":" + value;
      if (seen.has(identity)) conflicts.push({ kind, key, other: seen.get(identity) });
      seen.set(identity, key);
    }
  }
}
const inactiveMenus = menuEntries().map(([key]) => key).filter(key => !active.has(key));
console.log(JSON.stringify({ active: active.size, conflicts, closed, inactiveMenus }, null, 2));
if (conflicts.length || inactiveMenus.length) process.exitCode = 1;
