// @vitest-environment node
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { VenueMenu } from "@/components/VenueMenu";
import { compareRevision, sourceReview } from "../menu-revisions";
import * as catalogue from "../venue-menus";
import type { Venue } from "../types";

const old: catalogue.MenuSnapshot = {
  label: "Dinner", url: "https://example.org/menu", checked: "2026-12-01", archived: true,
  dishes: [{ name: "Rice", priceAUD: 5.1 }, { name: "Soup", priceAUD: 8 }, { name: "Tea" }]
};
const latest = {
  ...old, archived: false, checked: "2026-12-12",
  dishes: [{ name: "Rice", priceAUD: 5.3 }, { name: "Tea", priceAUD: 3 }, { name: "Soup (large)", priceAUD: 9 }]
};
const venue = { city: "melbourne", id: "cumulus-inc" } as Venue;
const render = () => renderToStaticMarkup(createElement(VenueMenu, { venue }));

it("compares only unique priced matches with the nearest earlier check", () => {
  const earlier = { ...old, checked: "2026-11-01", dishes: [] };
  expect(compareRevision(latest, [earlier, latest, old])?.rows).toEqual([
    { name: "Rice", before: 5.1, after: 5.3, delta: 0.2 }
  ]);
  const duplicate = { ...old, dishes: [...old.dishes, { name: " RICE " }] };
  expect(compareRevision(latest, [latest, duplicate])?.rows).toEqual([]);
  expect(compareRevision(latest, [latest, old, duplicate])).toBeUndefined();
});

it("keeps different sources, offers, validity windows and ambiguous dates separate", () => {
  for (const patch of [
    { url: "https://example.org/lunch" }, { label: "Lunch" }, { eventDate: "2026-12-31" },
    { validUntil: "2026-12-13" }, { checked: latest.checked }, { checked: "2026-02-30" },
    { checked: "2026-12-13" }
  ]) expect(compareRevision(latest, [latest, { ...old, ...patch }])).toBeUndefined();
});

it("requires the same guest rules for per-person changes", () => {
  const set = { kind: "regular", minGuests: 4, priceAUD: 90 } as const;
  const current = { ...latest, set };
  const prior = { ...old, set: { ...set, priceAUD: 95 } };
  expect(compareRevision(current, [current, prior])?.rows[0].delta).toBe(-5);
  expect(compareRevision(current, [current, { ...prior, set: { ...set, minGuests: 6 } }])).toBeUndefined();
});

it("distinguishes review deadlines from expiry in Sydney", () => {
  expect(sourceReview(latest, new Date("2026-12-12"))).toContain("review due 2027-03-12");
  expect(sourceReview(latest, new Date("2027-03-11"))).toContain("Review soon");
  expect(sourceReview(latest, new Date("2027-03-12"))).toBe("Check source now");
  expect(sourceReview({ ...latest, eventDate: "2026-12-31" }, new Date("2026-12-12"))).toBe("Recently checked");
  const limited = { ...latest, validUntil: "2026-12-14" };
  expect(sourceReview(limited, new Date("2026-12-14T12:59Z"))).toBe("Ends within 14 days");
  expect(sourceReview(limited, new Date("2026-12-14T13:00Z"))).toBe("Past menu");
});

it("keeps unrelated historical events and browser photos out of official comparisons", () => {
  const html = render();
  for (const text of ["Incomplete history", "Last checked", "Check source at", "Menu history", "Menu photo reader"])
    expect(html).toContain(text);
  expect(html).not.toContain("Compare prices");
});

it("renders dated AUD differences for comparable highlights", () => {
  const mock = vi.spyOn(catalogue, "getVenueMenus").mockReturnValue([latest, old]);
  try {
    const html = render();
    expect(html).toContain("Compare prices · 2026-12-01 → 2026-12-12");
    expect(html).toContain("$5.10 → $5.30 (+$0.20)");
  } finally {
    mock.mockRestore();
  }
});
