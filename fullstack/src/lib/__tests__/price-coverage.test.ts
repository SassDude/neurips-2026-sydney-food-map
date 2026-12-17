import { expect, it } from "vitest";
import { priceCoverage } from "../venue-menus";

it("warns only when a venue loses its last current non-event price within seven Sydney days", () => {
  const menu = { label: "Lunch", url: "https://example.org/", checked: "2026-12-01", dishes: [{ name: "Soup", priceAUD: 12 }] };
  const short = { ...menu, validUntil: "2026-12-19" };
  const event = { ...menu, eventDate: "2026-12-25" };
  expect(priceCoverage([
    ["short", [short, event]], ["retained", [short, menu]], ["event", [event]],
    ["unpriced", [{ ...menu, dishes: [] }]], ["old", [{ ...menu, checked: "2026-09-21" }]],
    ["last day", [{ ...menu, validUntil: "2026-12-20" }]]
  ], new Date("2026-12-12T13:00:00Z"))).toEqual({
    freshVenues: 4, expiringVenueIds: ["short", "old"], projectedVenuesInSevenDays: 2
  });
});
