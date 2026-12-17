// @vitest-environment node
import { expect, it } from "vitest";
import { venueSearchScore } from "../venue-search";
it("matches an address suggested from the other city", () => {
  expect(venueSearchScore({ ...venue, address: "15 Bligh St, Sydney" }, "15 Bligh St")).toBeGreaterThan(0);
});
import { bestDish, type MenuSnapshot } from "../venue-menus";

const venue = {
  city: "sydney" as const, id: "search-fixture", name: "Blue Table",
  cuisine: "Italian", neighborhood: "Pyrmont", tips: "Upstairs", pros: ["Quiet"],
  handles: [{ handle: "@bluetable", url: "" }],
  creators: [{ handle: "@diner", platform: "x" as const, url: "" }],
  editorial_refs: [{
    outlet: "Broadsheet", slug: "broadsheet" as const, kind: "review" as const,
    badge: "Favourite", title: "Harbour views", quote: "Exceptional pasta", url: "",
  }],
};

it.each(["pasta harbour", "Favourite Broadsheet", "TABLE   blue", "Pyrmont quiet",
  "upstairs @diner", "@bluetable pasta"])("scores all-word matches for %s", query => {
  expect(venueSearchScore(venue, query)).toBeGreaterThan(0);
});

it("requires every word and gives blank searches no ranking weight", () => {
  expect(venueSearchScore(venue, "harbour tacos")).toBe(0);
  expect(venueSearchScore(venue, "  ")).toBe(0);
});

it("preserves name, menu and area priority over editorial matches", () => {
  const score = (query: string) => venueSearchScore(venue, query);
  const dish = venueSearchScore({ ...venue, id: "mecca-bah" }, "Boureks Feta and Ispanakli", now);
  expect(score(" Blue Table ")).toBeGreaterThan(score("Blue"));
  expect(score("Blue")).toBe(dish);
  expect(dish).toBeGreaterThan(score("Table"));
  expect(score("Table")).toBeGreaterThan(score("Italian"));
  expect(score("Italian")).toBe(score("Pyrmont"));
  expect(score("Pyrmont")).toBeGreaterThan(score("pasta harbour"));
});

// Fixed observation day keeps the freshness boundary independent of the test clock.
const now = new Date("2026-12-18T00:00Z");
const hubert = { ...venue, id: "restaurant-hubert" };

it("ranks priced whole words above set inclusions, stale prices and fragments", () => {
  const score = (q: string) => venueSearchScore(hubert, q, now);
  const stale = venueSearchScore(hubert, "duck parfait", new Date("2027-03-13T00:00Z"));
  expect(score("duck parfait")).toBeGreaterThan(score("chicken fricassee"));
  expect(score("chicken fricassee")).toBeGreaterThan(stale);
  expect(stale).toBeGreaterThan(score("parfa"));
});

it("requires matching areas and recent prices within the requested limit", () => {
  expect(venueSearchScore(hubert, "duck under $30 in Pyrmont", now)).toBe(4);
  expect(venueSearchScore(hubert, "duck in Pyrmont under $30", now)).toBe(4);
  expect(venueSearchScore(hubert, "Pyrmont duck up to $29.50", now)).toBe(4);
  expect(venueSearchScore(hubert, "duck under $29.50", now)).toBe(0);
  expect(venueSearchScore(hubert, "duck in Newtown", now)).toBe(0);
  expect(venueSearchScore(hubert, "chicken fricassee under $150", now)).toBe(0);
  expect(venueSearchScore(hubert, "duck under $30", new Date("2027-03-13"))).toBe(0);
});

it("selects the latest equally relevant priced edition with its own source", () => {
  const base: MenuSnapshot = {
    label: "Lunch", url: "https://example.org/lunch", checked: "2026-12-01",
    dishes: [{ name: "Tea", priceAUD: 6 }],
  };
  const latest = { ...base, checked: "2026-12-17", url: "https://example.org/new",
    dishes: [{ name: "Tea", priceAUD: 7 }] };
  const excluded = [
    { ...base, checked: "2026-12-18", archived: true },
    { ...base, eventDate: "2026-12-25" },
    { ...base, checked: "2026-12-19" },
    { ...base, sharingOnly: true },
    { ...base, dishes: [{ name: "Steamed buns", priceAUD: 4 }] },
    { ...base, dishes: [{ name: "Tea" }] },
  ];
  expect(bestDish([...excluded, base, latest], "tea", now))
    .toMatchObject({ priceAUD: 7, url: latest.url, checked: latest.checked });
  expect(bestDish(excluded, "tea under $10", now)).toBeUndefined();
  expect(bestDish([excluded[2]], "tea", now))
    .toMatchObject({ verified: false, freshness: "Check for updates" });
});
