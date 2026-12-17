import { expect, it } from "vitest";
import { buildForYouProfile, recommendForYou, resolveForYouPreferences } from "../for-you";
import { recommendVenues } from "../taste";
import type { UserListItem, Venue, VenueIntentItem } from "../types";

const venue = { id: "a", name: "A", cuisine: "Thai", neighborhood: "CBD" } as Venue;
const input = { venues: [venue], triedMap: {}, savedIds: [], nowMs: 100 };

const returning = {
  venues: ["first", "one", "two", "hidden", "visited", "closed", "expensive"].map((id, i) => ({
    ...venue, id, citations: 10 - i, price: id === "expensive" ? "$$$" : "$"
  } as Venue)),
  profile: buildForYouProfile({ ...input, savedIds: ["a"] }),
  savedIds: new Set(["a"]),
  triedMap: { visited: { venueId: "visited", rating: 4, note: "", triedAtLabel: "" } },
  dislikedIds: new Set(["hidden"]),
  isOpenNowFn: (v: Venue) => v.id !== "closed",
  openNowOnly: true,
  maxPriceTier: "$" as const,
  benchScoreFn: () => 80
};

it("excludes closed businesses before ranking regardless of reported hours", () => {
  const venues: Venue[] = [
    { ...venue, id: "temporary", business_status: "CLOSED_TEMPORARILY" },
    { ...venue, id: "permanent", business_status: "CLOSED_PERMANENTLY" },
    { ...venue, id: "active", business_status: "OPERATIONAL" }
  ];
  for (const openNowOnly of [false, true]) {
    const picks = recommendForYou({
      ...returning, venues, openNowOnly, maxPriceTier: null, isOpenNowFn: () => true
    }, "2026-12-31");
    expect(picks.map(p => p.venue.id)).toEqual(["active"]);
  }
});

it("rotates close matches at the city date boundary without changing the winner or eligible set", () => {
  const today = recommendForYou(returning, "2026-12-31");
  const tomorrow = recommendForYou(returning, "2027-01-01");
  expect(today).toEqual(recommendForYou(returning, "2026-12-31"));
  expect(today[1].venue.id).not.toBe(tomorrow[1].venue.id);
  for (const picks of [today, tomorrow]) {
    expect(picks[0].venue.id).toBe("first");
    expect(picks.map(p => p.venue.id).sort()).toEqual(["first", "one", "two"]);
    expect(picks[1].reasons).toContain("Today's discovery");
  }
});

it("keeps the original order for cold starts, groups and insufficient matching discoveries", () => {
  for (const overrides of [
    { profile: buildForYouProfile(input) }, { crewKey: "friends" },
    { preferredCuisine: "Italian" }, { savedIds: new Set(["first", "two"]) },
    { savedIds: new Set(["two"]), excludeSaved: true },
    { benchScoreFn: (v: Venue) => v.id === "two" ? 20 : 80 }
  ]) {
    const request = { ...returning, ...overrides };
    expect(recommendForYou(request, "2026-12-31")).toEqual(recommendVenues(request));
  }
});
function action(intentType: VenueIntentItem["intentType"], createdAt = 100): VenueIntentItem {
  return { id: String(createdAt), venueId: venue.id, intentType, createdAt, createdAtLabel: "" };
}

it("does not learn from random spins or removed saves", () => {
  const intents = [action("roulette"), action("saved", 99)];
  expect(buildForYouProfile({ ...input, intents }).signalCount).toBe(0);
  const saved = { ...input, savedIds: ["a"] };
  expect(buildForYouProfile({ ...saved, intents })).toEqual(buildForYouProfile(saved));
});

it("counts only the latest deliberate action regardless of input order", () => {
  const latest = action("directions");
  const intents = [action("booking", 90), latest, action("directions", 95)];
  const profile = buildForYouProfile({ ...input, intents });
  expect(profile.signalCount).toBe(1);
  expect(profile).toEqual(buildForYouProfile({ ...input, intents: [latest] }));
});

it("keeps clicks from reversing a hide or a low rating", () => {
  const intents = [action("booking"), action("directions", 99), action("deal", 98)];
  const triedMap = { a: { venueId: "a", rating: 1, note: "", triedAtLabel: "" } };
  for (const feedback of [{ triedMap }, { dislikedIds: ["a"] }]) {
    const profile = buildForYouProfile({ ...input, ...feedback, intents });
    expect(profile.cuisines.Thai).toBeLessThan(0);
  }
});

const list = { title: "Private favourites", isOwner: true, venueIds: ["a", "a"] } as UserListItem;

it("prioritises hides and ratings over overlapping positive activity without mutating history", () => {
  const triedMap = { a: { venueId: "a", rating: 2, note: "Private note", triedAtLabel: "" } };
  const history = { ...input, triedMap, savedIds: ["a"], userLists: [list, list], intents: [action("deal")] };
  const rated = buildForYouProfile(history);
  expect(rated).toEqual(buildForYouProfile({ ...input, triedMap }));
  expect(rated.cuisines.Thai).toBeLessThan(0);
  const favourite = { a: { ...triedMap.a, rating: 5, dishes: ["secret dish"] } };
  const hidden = buildForYouProfile({ ...history, triedMap: favourite, dislikedIds: ["a"] });
  expect(hidden).toEqual(buildForYouProfile({ ...input, dislikedIds: ["a"] }));
  expect(hidden.activitySummary).toContain("hidden places");
  expect(favourite.a.dishes).toEqual(["secret dish"]);
  expect(list.venueIds).toEqual(["a", "a"]);
});

it("counts owned list membership once and keeps list names out of the explanation", () => {
  const profile = buildForYouProfile({ ...input, userLists: [list, list], intents: [action("booking")] });
  expect(profile).toEqual(buildForYouProfile({ ...input, userLists: [{ ...list, venueIds: ["a"] }] }));
  expect(profile.activitySummary).toContain("your lists");
  expect(profile.activitySummary).not.toContain(list.title);
  const saved = { ...input, savedIds: ["a"] };
  expect(buildForYouProfile({ ...saved, userLists: [list] })).toEqual(buildForYouProfile(saved));
});

it("explains only relevant local activity and distinguishes clicks from bookings", () => {
  const cold = { ...input, savedIds: ["elsewhere"], userLists: [{ ...list, isOwner: false }] };
  expect(buildForYouProfile(cold).activitySummary).toContain("guide scores");
  const profile = buildForYouProfile({ ...cold, intents: [action("booking"), action("deal", 90)] });
  expect(profile.activitySummary).toContain("booking clicks");
  expect(profile.activitySummary).not.toMatch(/saved|deal|lists/);
});

it("combines active filters with saved preferences without repeating tags", () => {
  const prefs = { maxPrice: "$" as const, dietaryLocks: ["vegan"], openNowOnly: false };
  const filters = { maxPrice: "all" as const, dietary: "vegan", openNowOnly: true };
  const resolved = resolveForYouPreferences(filters, prefs);
  expect(resolved.tags.map(tag => tag.id)).toEqual(["vegan"]);
  expect(resolved).toMatchObject({ maxPriceTier: "$", openNowOnly: true });
  const changed = resolveForYouPreferences({ ...filters, dietary: "groups_6_plus", maxPrice: "treat" }, prefs);
  expect(changed.tags.map(tag => tag.id)).toEqual(["vegan", "groups_6_plus"]);
  expect(changed.maxPriceTier).toBe("$$$$");
});
