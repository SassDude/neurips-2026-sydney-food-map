// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dinnerShortlist } from "../business-brief";
import { shortlistDinner } from "../group-dinner";
import type { Venue } from "../types";

// Keep the dated service windows ahead of the brief's sharing cutoff.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T00:00:00Z"));
});
afterEach(() => { vi.useRealTimers(); });

// Exercise the brief independently of which venues currently have eligible set menus.
vi.mock("../venue-menus", () => ({
  getSetMenu: () => ({ label: "Test menu", priceAUD: 80, checked: "2026-12-13", url: "https://example.org/menu" }),
}));

const venue = (id: string) => ({ id, name: id, city: "sydney", cuisine: "Steak" } as Venue);
const alfie = venue("alfie-s");
const gidley = venue("the-gidley");
const brief = (v: Venue, date: string, time = "") =>
  dinnerShortlist("sydney", [v], { partySize: 6 }, "Team", [v.id], { date, time });

it.each([
  [alfie, "2026-12-20", "", "Listed as closed"],
  [gidley, "2026-12-31", "19:00", "Holiday closure"],
  [gidley, "2026-12-20", "21:00", "outside food service hours"],
  [gidley, "2026-12-21", "17:29", "outside food service hours"],
] as const)("keeps %s on %s at %s only as an organiser warning", (v, date, time, warning) => {
  const result = brief(v, date, time);
  expect(result.selected[0].name).toContain(warning);
  expect(result.text).toContain(warning);
  expect(result.guestText).toBe("");
  expect(result.text).not.toMatch(/Estimated group cost|\$480|declined/i);
  expect(result.selected[0].bookingUrl).toBeNull();
  expect(result.text).toContain("https://www.liquidandlarder.com.au/venues/");
});

const sundayPlan = {
  date: "2026-12-20", time: "19:00",
  enquiries: new Map([[gidley.id, "Declined" as const]]),
};

it("fills automatic slots with viable venues in result order and respects manual choices", () => {
  const venues = [alfie, venue("b"), gidley, venue("a"), venue("c"), venue("d")];
  const shortlist = (ids?: string[]) =>
    dinnerShortlist("sydney", venues, { partySize: 6 }, "Team", ids, sundayPlan);
  const automatic = shortlist();
  expect(automatic.selected.map(v => v.id)).toEqual(["b", "a", "c"]);
  expect(automatic.guestText).toContain("3 options");
  expect([...automatic.matches.keys()]).toEqual(venues.map(v => v.id));
  const manual = shortlist([gidley.id, alfie.id]);
  expect(manual.selected.map(v => v.id)).toEqual([gidley.id, alfie.id]);
  expect(manual.guestText).toBe("");
});

it("keeps organiser warnings in spare slots without counting them in guest estimates", () => {
  const result = dinnerShortlist("sydney", [alfie, gidley, venue("available")],
    { partySize: 6 }, "Team", undefined, sundayPlan);
  expect(result.selected.map(v => v.id)).toEqual(["available", alfie.id, gidley.id]);
  expect(result.text).toContain("Listed as closed");
  expect(result.text).toContain("Declined");
  expect(result.guestText).toContain("1 option · Estimated group cost AUD $480");
  expect(result.guestText).not.toMatch(/alfie-s|the-gidley/);
});

it("respects opening minutes and leaves partial plans and unknown hours unconfirmed", () => {
  expect(brief(gidley, "2026-12-21", "17:30").selected[0].name).toBe(gidley.name);
  expect(brief(gidley, "2026-12-21").selected[0].name).toBe(gidley.name);
  expect(brief(gidley, "", "16:00").selected[0].name).toBe(gidley.name);
  expect(brief(venue("unknown"), "2026-12-25", "19:00").selected[0].name).toBe("unknown");
});

it("filters organiser picks by local food service and dated exceptions before ranking", () => {
  const picks = (date: string) => shortlistDinner([alfie, gidley], "Steak", date, 6).map(p => p.venue);
  expect(picks("2026-12-20")).toEqual([gidley]);
  expect(picks("2026-12-25")).toEqual([]);
  expect(picks("2026-12-31")).toEqual([alfie]);
  expect(picks("2026-12-21")).toHaveLength(2);
});

it("requests confirmation instead of applying an expired Sunday closure or recommending the venue", () => {
  const date = "2027-04-04";
  const pick = brief(alfie, date, "19:00").selected[0];
  expect(pick.name).toContain("Confirm food service hours");
  expect(pick.name).not.toContain("closed");
  expect(pick.bookingUrl).toBeNull();
  expect(shortlistDinner([alfie], "Steak", date, 6)).toHaveLength(0);
});
