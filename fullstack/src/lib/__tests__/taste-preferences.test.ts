import { describe, expect, it } from "vitest";
import { buildTasteProfile, mentionsDish, recommendVenues, venueMatchesDietaryLock } from "../taste";

it("requires a positive standalone dish mention", () => {
  expect(mentionsDish("Champagne and oysters", "ham")).toBe(false);
  expect(mentionsDish("No ham or pork", "ham")).toBe(false);
  expect(mentionsDish("Ham-free sandwich", "ham")).toBe(false);
  expect(mentionsDish("Try the roast-duck rolls", "roast duck")).toBe(true);
});
import type { Venue } from "../types";

function venue(id: string, cuisine: string, tags: string[] = []) {
  return {
    id, cuisine, name: id, neighborhood: "CBD", price: "$$",
    dietary_tags: tags, tips: "Not halal or gluten-free", pros: ["No vegan menu"],
    citations: 1
  } as Venue;
}

const pasta = venue("pasta", "Italian", ["vegetarian"]);
const curry = venue("curry", "Indian", ["vegetarian", "gluten_free"]);
const venues = [pasta, curry];
const input = {
  venues, triedMap: {}, savedIds: new Set<string>(),
  profile: buildTasteProfile({ venues, triedMap: {}, savedIds: [] }),
  benchScoreFn: (v: Venue) => v === pasta ? 86 : 80
};

describe("For You preferences", () => {
  it("boosts a chosen cuisine without excluding alternatives or requiring history", () => {
    expect(recommendVenues(input)[0].venue).toBe(pasta);
    const picks = recommendVenues({ ...input, preferredCuisine: "Indian" });
    expect(picks.map(p => p.venue)).toEqual([curry, pasta]);
    expect(picks[0].reasons).toContain("You chose Indian");
  });

  it("requires every explicit tag even for the preferred cuisine", () => {
    const picks = recommendVenues({
      ...input, preferredCuisine: "Italian", dietaryLocks: ["vegetarian", "GF"]
    });
    expect(picks.map(p => p.venue)).toEqual([curry]);
    expect(recommendVenues({ ...input, dietaryLocks: ["vegan"] })).toEqual([]);
  });

  it("never infers dietary suitability from prose or a similar tag", () => {
    for (const lock of ["vegan", "halal", "gluten-free", "non-vegetarian"]) {
      expect(venueMatchesDietaryLock(pasta, lock)).toBe(false);
    }
    expect(venueMatchesDietaryLock(venue("a", "Thai", ["vegan"]), "vegan")).toBe(true);
    expect(venueMatchesDietaryLock(venue("b", "Thai"), "halal")).toBe(false);
  });

  it("keeps exclusions and explicit price ceilings ahead of taste", () => {
    const preferred = { ...input, preferredCuisine: "Italian" };
    expect(recommendVenues({
      ...preferred, dislikedIds: new Set(["pasta"]), excludeSaved: true, savedIds: new Set(["curry"])
    })).toEqual([]);
    expect(recommendVenues({ ...preferred, maxPriceTier: "$" })).toEqual([]);
    const picks = recommendVenues({
      ...preferred, venues: [pasta, { ...curry, price: undefined }], maxPriceTier: "$$$"
    });
    expect(picks).toHaveLength(1);
    expect(picks[0].reasons.join(" ")).toContain("Listed $$");
  });
});
