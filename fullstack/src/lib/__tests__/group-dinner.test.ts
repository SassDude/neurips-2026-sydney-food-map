import { describe, expect, it } from "vitest";
import { dinnerBallot, dinnerCsv, dinnerVenues, parseDinnerVotes, planDinner, shortlistDinner } from "../group-dinner";
import type { Venue } from "../types";

const cuisines = ["Japanese", "Korean"];
const votes = Array.from({ length: 12 }, (_, i) => ({ alias: "Guest" + i, first: "Japanese" }));
const venue = { id: "one", name: "One", cuisine: "Japanese", city: "sydney", rank: 1,
  booking_mode: "embedded", booking_embed_type: "sevenrooms", booking_embed_id: "one",
  hours_schedule: { "1": [[18, 21]] } } as unknown as Venue;

describe("group dinners", () => {
  it("keeps the dinner date, time and party size on the Now Book It handoff", () => {
    const url = "https://bookings.nowbookit.com/?accountid=0123456789abcdef01234567&venueid=7331";
    const [pick] = shortlistDinner([{ ...venue, id: "porkfat-haymarket", booking_url: url,
      booking_embed_url: url, booking_embed_type: "nowbookit" }], "Thai", "2027-01-04", 6);
    const params = new URL(pick.url!).searchParams;
    expect(params.get("date")).toBe("2027-01-04");
    expect(params.get("time")).toBe("19:00");
    expect(params.get("pax")).toBe("6");
  });
  it("makes repeatable sixes and avoids leaving a single guest", () => {
    const plan = planDinner(votes, 6);
    expect(plan.tables.map(t => t.members.length)).toEqual([6, 6]);
    expect(planDinner([...votes].reverse(), 6)).toEqual(plan);
    expect(planDinner(votes.slice(0, 7), 6).tables.map(t => t.members.length)).toEqual([5, 2]);
    expect(() => planDinner(votes, 0)).toThrow();
  });

  it("uses second choices and accounts for unmatched diners in the export", () => {
    const plan = planDinner([...votes.slice(0, 5), { alias: "B", first: "Korean", second: "Japanese" },
      { alias: "C", first: "Italian" }], 6);
    expect(plan.tables[0].members).toHaveLength(6);
    expect(plan.unmatched.map(v => v.alias)).toEqual(["C"]);
    const csv = dinnerCsv("=SUM(A1)", "Sydney", "2027-01-04", plan, []);
    expect(csv).toContain("'=SUM(A1)");
    expect(csv).toContain("Needs match");
    expect(csv.split("\r\n")).toHaveLength(8);
  });

  it("moves a flexible diner to pair with a stranded guest", () => {
    const plan = planDinner([...votes.slice(0, 5), { alias: "B", first: "Japanese", second: "Korean" },
      { alias: "C", first: "Korean" }], 6);
    expect(plan.unmatched).toEqual([]);
    expect(plan.tables.map(t => t.members.length)).toEqual([5, 2]);
  });
  it("imports the ballot example and rejects duplicates or unknown choices", () => {
    const ballot = dinnerBallot("Club", "Sydney", "", 6, cuisines);
    const parsed = parseDinnerVotes(ballot.split("Example — ")[1], cuisines, []);
    expect(parsed).toEqual([{ alias: "Fern", first: "Japanese", second: "Korean" }]);
    expect(() => parseDinnerVotes("A|Japanese\nfern|Korean", cuisines, parsed)).toThrow("Line 2");
    expect(() => parseDinnerVotes("A|Thai", cuisines, [])).toThrow();
    expect(() => parseDinnerVotes("A|Korean|korean", cuisines, [])).toThrow();
  });

  it("excludes closed, wrong-city and off-hours venues and passes actual seats", () => {
    const options = dinnerVenues([venue, { ...venue, city: "melbourne" },
      { ...venue, business_status: "CLOSED_TEMPORARILY" }], "sydney");
    expect(options).toEqual([venue]);
    expect(shortlistDinner(options, "Japanese", "2027-01-05", 4)).toEqual([]);
    const [pick] = shortlistDinner(options, "Japanese", "2027-01-04", 4);
    expect(pick.url).toContain("party_size=4");
    expect(pick.url).toContain("date=01-04-2027");
  });
});


