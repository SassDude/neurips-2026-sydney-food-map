import { expect, it } from "vitest";
import { businessRank, conversationNote, fitsBusinessDinner, nearbyOffice } from "../business-dining";
import type { Venue } from "../types";
import { matchesOccasion } from "../food-finder";

const venue = { city: "sydney" as const, id: "restaurant-hubert", watch_out: "Very loud acoustics" };

it("excludes dinner-only schedules from quick lunch", () => {
  const casual = { ...venue, id: "test-noodles", name: "Noodles", cuisine: "Japanese", category: "Ramen", price: "$" } as Venue;
  expect(matchesOccasion({ ...casual, hours_schedule: { "1": [[11, 14]] } }, "lunch")).toBe(true);
  expect(matchesOccasion({ ...casual, hours_schedule: { "1": [[17, 22]] } }, "lunch")).toBe(false);
});

it("requires a usable booking address for business but allows walk-in dates", () => {
  const bistro = { ...venue, id: "test-bistro", cuisine: "French", category: "Bistro",
    price: "$$$", booking_url: "https://bad host/book" } as Venue;
  expect(matchesOccasion(bistro, "business")).toBe(false);
  expect(matchesOccasion({ ...bistro, booking_url: "https://example.org/book" }, "business")).toBe(true);
  expect(matchesOccasion({ ...bistro, booking_mode: "walk_in" }, "date")).toBe(true);
  expect(matchesOccasion({ ...bistro, hours_schedule: { "1": [[9, 18]] } }, "date")).toBe(false);
  expect(matchesOccasion({ ...bistro, category: "Desserts & Pastries" }, "date")).toBe(false);
});

it("distinguishes a wine bar from a pub sharing the same category", () => {
  const pub = { id: "pub", name: "Local", category: "Pubs & Wine Bars", cuisine: "Pubs & Wine Bars" } as Venue;
  expect(matchesOccasion(pub, "date")).toBe(false);
  expect(matchesOccasion(pub, "drinks")).toBe(true);
  expect(matchesOccasion({ ...pub, tips: "Neighbourhood wine bar and bistro" }, "date")).toBe(true);
  expect(matchesOccasion({ ...pub, cuisine: "Wine Bar" }, "date")).toBe(true);
});

it.each(["Gets crowded at dinner", "Tables are very close together", "Hard to hear at peak times",
  "Shoulder to shoulder", "Compact seating", "Tightly-packed tables"])(
  "uses the same warning for quiet filtering and business ranking: %s", (watch_out) => {
    const warned = { ...venue, watch_out } as Venue;
    expect(fitsBusinessDinner(warned, {})).toBe(true);
    expect(fitsBusinessDinner(warned, { avoidNoise: true })).toBe(false);
    expect(businessRank(warned, 6, 0.1)).toBeLessThan(0);
    expect(conversationNote(warned)).toContain(watch_out);
  }
);

it("uses the selected office and an unrounded 800 m radius alongside other filters", () => {
  const office = { city: venue.city, label: "CBD", lat: -33.87, lng: 151.2 };
  const prefs = { office, walk10: true, maxPerPerson: 135 };
  const near = { ...venue, lat: office.lat + 0.00719, lng: office.lng };
  const far = { ...near, lat: office.lat + 0.0072 };
  expect(fitsBusinessDinner(near, prefs)).toBe(true);
  expect(fitsBusinessDinner(far, prefs)).toBe(false);
  expect(fitsBusinessDinner(far, { office })).toBe(true);
  expect(fitsBusinessDinner(far, { walk10: true })).toBe(true);
  expect(fitsBusinessDinner(venue, prefs)).toBe(false);
  expect(fitsBusinessDinner({ ...near, lat: NaN }, prefs)).toBe(false);
  expect(fitsBusinessDinner(near, { ...prefs, maxPerPerson: 134 })).toBe(false);
  expect(fitsBusinessDinner(near, { ...prefs, avoidNoise: true })).toBe(false);
});

it("explains both signals and leaves venues without evidence neutral", () => {
  const room = { ...venue, watch_out: undefined } as Venue;
  const unknown = { ...room, id: "unknown", watch_out: "Book ahead" };
  const mixed = { ...room, watch_out: venue.watch_out };
  const warning = { ...mixed, id: "unknown" };
  expect(businessRank(room)).toBeGreaterThan(businessRank(unknown));
  expect(businessRank(unknown)).toBe(0);
  expect(businessRank(mixed)).toBeLessThan(businessRank(unknown));
  expect(businessRank(warning)).toBeLessThan(businessRank(mixed));
  expect(conversationNote(unknown)).toBeNull();
  expect(conversationNote(room)).toContain("Beatrix Dining Room");
  expect(conversationNote(mixed)).toContain("Beatrix Dining Room");
  expect(conversationNote(mixed)).toContain(venue.watch_out);
  expect(conversationNote(warning)).toContain(venue.watch_out);
});

it("prioritises the office radius without overriding a room warning", () => {
  const room = { ...venue, watch_out: undefined } as Venue;
  const unknown = { ...room, id: "unknown" };
  const nearby = businessRank(unknown, 6, 0.8);
  expect(nearby).toBeGreaterThan(businessRank(room, 6, 0.80001));
  expect(businessRank(room, 6, 0.8)).toBeGreaterThan(nearby);
  expect(businessRank(venue as Venue, 6, 0.1)).toBeLessThan(businessRank(unknown, 6, 1));
  expect(businessRank(unknown, 6, NaN)).toBe(0);
});

it("withholds the Flower Drum room bonus below its published minimum", () => {
  const flower = { city: "melbourne", id: "flower-drum" } as Venue;
  expect(businessRank(flower, 6)).toBe(0);
  expect(businessRank(flower, 10)).toBeGreaterThan(0);
});

it("distinguishes tight seating from lively ambience and booking pressure", () => {
  const allowed = (watch_out: string) => fitsBusinessDinner({ ...venue, watch_out }, { avoidNoise: true });
  expect(allowed("Very hard to snag a reservation (book weeks ahead) and tightly packed subterranean seating")).toBe(false);
  expect(allowed("Very tight seating inside")).toBe(false);
  expect(allowed("Lively large room at peak dinner")).toBe(true);
  expect(allowed("Bookings are tight")).toBe(true);
});

it("keeps published menu caps inclusive and excludes unknown prices only with a cap", () => {
  expect(fitsBusinessDinner(venue, { maxPerPerson: 135 })).toBe(true);
  expect(fitsBusinessDinner(venue, { maxPerPerson: 134 })).toBe(false);
  expect(fitsBusinessDinner({ ...venue, id: "unknown" }, { maxPerPerson: 200 })).toBe(false);
  expect(fitsBusinessDinner(venue, {})).toBe(true);
  expect(fitsBusinessDinner(venue, { avoidNoise: true })).toBe(false);
});

it("rejects missing coordinates and offices outside the chosen city", () => {
  const center = { lat: -33.87, lng: 151.2 };
  const point = { ...center, label: "CBD", city: "sydney" };
  expect(nearbyOffice(point, center)).toBe(true);
  expect(nearbyOffice({ ...point, lat: NaN }, center)).toBe(false);
  expect(nearbyOffice({ ...point, lat: -37.81 }, center)).toBe(false);
});
