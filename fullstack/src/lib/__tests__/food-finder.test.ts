// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  DEFAULT_FOOD_FINDER_QUERY,
  inferVenuePriceTier,
  matchesOccasion,
  isVenueOpenForWhen,
  pickWeightedRouletteVenue,
  rankFoodFinderVenues,
  venueMatchesCraving,
  venueMatchesPriceFilter,
  type FoodFinderQuery
} from "@/lib/food-finder";
import type { Venue } from "@/lib/types";
import { listedDinnerDays } from "@/lib/hours";

function makeTestVenue(overrides: Partial<Venue> & { id: string; name: string }): Venue {
  return {
    city: "sydney",
    canonical_name: overrides.name.toLowerCase(),
    rank: 1,
    tier: "must_visit",
    citations: 4,
    recent_30d_mentions: 2,
    hot_30d: true,
    business_status: "OPERATIONAL",
    last_verified_label: "Verified Dec 2026",
    category: "Asian & Chinatown",
    cuisine: "Japanese",
    neighborhood: "Haymarket",
    address: "1 Dixon St, Sydney NSW",
    lat: -33.878,
    lng: 151.204,
    dist_km: 0.6,
    walk_min: 7,
    transit_label: "7m walk",
    tips: "Great noodles.",
    google_rating: 4.6,
    google_reviews: 950,
    sentiment_score: 91,
    pros: ["Fast service"],
    dietary_tags: [],
    sources: ["x"],
    handles: [],
    creators: [],
    photos: [],
    tiktok_videos: [],
    instagram_reels: [],
    youtube_videos: [],
    featured_reviews: [],
    urls: {
      google_maps_exact: "https://maps.google.com/?q=test",
      directions_from_here: "https://maps.google.com/?daddr=test",
      directions_from_icc: "https://maps.google.com/?saddr=ICC&daddr=test",
      apple_maps: "https://maps.apple.com/?q=test",
      tiktok_search: "https://www.tiktok.com/search?q=test",
      instagram_direct: "https://www.instagram.com/",
      google_reviews: "https://maps.google.com/?q=test",
      opentable_search: "https://www.opentable.com.au/",
      yelp_search: "https://www.yelp.com/",
      zomato_search: "https://www.zomato.com/",
      tripadvisor_search: "https://www.tripadvisor.com.au/",
      foursquare_search: "https://foursquare.com/",
      resy_search: "https://resy.com/",
      broadsheet_search: "https://www.broadsheet.com.au/",
      goodfood_search: "https://www.goodfood.com.au/",
      timeout_search: "https://www.timeout.com/sydney",
      concrete_playground_search: "https://concreteplayground.com/sydney",
      ubereats_search: "https://www.ubereats.com/au",
      doordash_search: "https://www.doordash.com/",
      uber_ride: "https://m.uber.com/",
      osm_map: "https://www.openstreetmap.org/"
    },
    ...overrides
  };
}

describe("food-finder engine", () => {
  it("matches only listed private rooms in the correct city", () => {
    const venue = makeTestVenue({ id: "the-gidley", name: "The Gidley" });
    expect(matchesOccasion(venue, "private")).toBe(true);
    expect(matchesOccasion({ ...venue, city: "melbourne" }, "private")).toBe(false);
    expect(matchesOccasion({ ...venue, business_status: "CLOSED_TEMPORARILY" }, "private")).toBe(false);
    expect(matchesOccasion({ ...venue, id: "unknown", price: "$$$$", booking_mode: "embedded" }, "private")).toBe(false);
  });

  it("lists only evenings supported by venue hours, without cuisine defaults", () => {
    const venue = makeTestVenue({ id: "hours", name: "Test dining room" });
    expect(listedDinnerDays(venue)).toBeNull();
    expect(listedDinnerDays({
      ...venue,
      hours_schedule: { "0": [[10, 18]], "1": [[18, 25]], "2": [[21, 24]], "5": [[17, 19], [20, 22]] }
    })).toEqual(["Mon", "Fri"]);
  });

  it("requires a dinner category, listed premium price and booking link for business dinners", () => {
    const venue = makeTestVenue({ id: "dinner", name: "Bistro", price: "$$$", booking_url: "https://example.org/book" });
    expect(matchesOccasion(venue, "business")).toBe(true);
    expect(matchesOccasion({ ...venue, booking_url: undefined }, "business")).toBe(false);
    expect(matchesOccasion({ ...venue, booking_mode: "walk_in" }, "business")).toBe(false);
    expect(matchesOccasion({ ...venue, hours_schedule: { "1": [[8, 18]] } }, "business")).toBe(false);
    expect(matchesOccasion({ ...venue, hours_schedule: { "1": [[8, 15], [19, 25]] } }, "business")).toBe(true);
    expect(matchesOccasion({ ...venue, price: undefined }, "business")).toBe(false);
    expect(matchesOccasion({ ...venue, cuisine: "Coffee", category: "Cafe" }, "business")).toBe(false);
    expect(matchesOccasion({ ...venue, business_status: "CLOSED_TEMPORARILY" }, "business")).toBe(false);
  });

  it("matches dining occasions using explicit category, group and price evidence", () => {
    const venue = makeTestVenue({ id: "lunch", name: "Bistro", cuisine: "Italian", price: "$$" });
    expect(matchesOccasion(venue, "date")).toBe(true);
    expect(matchesOccasion(venue, "lunch")).toBe(true);
    expect(matchesOccasion({ ...venue, price: undefined }, "lunch")).toBe(false);
    expect(matchesOccasion({ ...venue, dietary_tags: ["groups_6_plus"] }, "group")).toBe(true);
    expect(matchesOccasion({ ...venue, category: "Wine bars" }, "drinks")).toBe(true);
  });

  it("matches cravings using both cuisine and category for Dining fallback venues", () => {
    const diningBar = makeTestVenue({
      id: "cantina",
      name: "Cantina OK!",
      cuisine: "Dining",
      category: "Pubs & Wine Bars"
    });
    const diningAsian = makeTestVenue({
      id: "mamak",
      name: "Mamak",
      cuisine: "Dining",
      category: "Asian & Chinatown"
    });
    const diningCafe = makeTestVenue({
      id: "cafe-x",
      name: "Skittle Lane X",
      cuisine: "Dining",
      category: "Coffee & Cafes"
    });

    expect(venueMatchesCraving(diningBar, "bars")).toBe(true);
    expect(venueMatchesCraving(diningBar, "lunch")).toBe(false);
    expect(venueMatchesCraving(diningBar, "dinner")).toBe(false);

    expect(venueMatchesCraving(diningAsian, "lunch")).toBe(true);
    expect(venueMatchesCraving(diningAsian, "dinner")).toBe(true);
    expect(venueMatchesCraving(diningAsian, "bars")).toBe(false);

    expect(venueMatchesCraving(diningCafe, "coffee")).toBe(true);
    expect(venueMatchesCraving(diningCafe, "lunch")).toBe(false);
    expect(venueMatchesCraving(diningCafe, "dinner")).toBe(false);
  });

  it("evaluates open status across morning, lunch, tonight, late spillover, anytime, and closed", () => {
    // 2026-12-08 09:00 AEDT = 2026-12-07T22:00:00Z (Tuesday morning in Sydney, dayIndex = 2)
    const morningNow = new Date("2026-12-07T22:00:00.000Z");

    const cafe = makeTestVenue({
      id: "cafe",
      name: "Early Roaster",
      cuisine: "Coffee & Brunch",
      category: "Coffee & Cafes",
      hours_verified: true,
      hours_summary: "7am - 3pm",
      hours_schedule: {
        "0": [[7.5, 15]],
        "1": [[7, 15]],
        "2": [[7, 15]],
        "3": [[7, 15]],
        "4": [[7, 15]],
        "5": [[7, 15]],
        "6": [[7.5, 15]]
      }
    });

    expect(isVenueOpenForWhen({ ...cafe, hours_verified: false }, "now", morningNow))
      .toEqual({ open: false, label: "Check hours" });
    expect(isVenueOpenForWhen({ ...cafe, hours_schedule: undefined }, "now", morningNow).open).toBe(false);
    expect(isVenueOpenForWhen({ ...cafe, hours_schedule: {} }, "now", morningNow).open).toBe(false);
    expect(isVenueOpenForWhen({ ...cafe, business_status: "CLOSED_TEMPORARILY" }, "now", morningNow).open).toBe(false);
    expect(isVenueOpenForWhen(cafe, "now", morningNow).open).toBe(true);
    expect(isVenueOpenForWhen(cafe, "morning", morningNow).open).toBe(true);
    expect(isVenueOpenForWhen(cafe, "morning", morningNow).label).toBe("Likely open this morning");
    expect(isVenueOpenForWhen({ ...cafe, hours_verified: false }, "morning", morningNow))
      .toEqual({ open: false, label: "Check hours" });
    expect(isVenueOpenForWhen(cafe, "lunch", morningNow).open).toBe(true);
    expect(isVenueOpenForWhen(cafe, "tonight", morningNow).open).toBe(false);
    expect(isVenueOpenForWhen(cafe, "late", morningNow).open).toBe(false);
    expect(isVenueOpenForWhen(cafe, "anytime", morningNow).open).toBe(true);

    // Late night spillover from Monday (dayIndex 1) past midnight (end: 25)
    const lateBar = makeTestVenue({
      id: "late-bar",
      name: "Bistecca Bar",
      cuisine: "Pubs & Wine Bars",
      category: "Pubs & Wine Bars",
      hours_verified: true,
      hours_summary: "4pm - 1am",
      hours_schedule: {
        "0": [[16, 21]],
        "1": [[16, 25]], // Monday until 1 AM Tuesday
        "2": [[16, 21]], // Tuesday closes at 9 PM, but Monday spillover makes Tuesday qualify for late
        "3": [[16, 21]],
        "4": [[16, 21]],
        "5": [[16, 21]],
        "6": [[16, 21]]
      }
    });
    expect(isVenueOpenForWhen(lateBar, "now", morningNow).open).toBe(false);
    expect(isVenueOpenForWhen(lateBar, "tonight", morningNow).open).toBe(true);
    expect(isVenueOpenForWhen(lateBar, "late", morningNow).open).toBe(true);

    const closedPerm = makeTestVenue({
      id: "closed",
      name: "Gone Forever",
      business_status: "CLOSED_PERMANENTLY"
    });
    expect(isVenueOpenForWhen(closedPerm, "anytime", morningNow).open).toBe(false);
  });

  it("infers missing prices and lets 50% deals stretch one tier down", () => {
    const unsetCafe = makeTestVenue({
      id: "unset-cafe",
      name: "Artificer",
      cuisine: "Coffee & Brunch",
      category: "Coffee & Cafes",
      price: undefined
    });
    const unsetSteak = makeTestVenue({
      id: "unset-steak",
      name: "Steak Spot",
      cuisine: "Dining",
      category: "Steak & Bistro",
      price: undefined
    });
    const dealBistro = makeTestVenue({
      id: "deal-bistro",
      name: "Fancy Bistro",
      cuisine: "French & Italian",
      price: "$$$",
      deal: {
        platforms: ["first_table"],
        badge: "50% Off",
        detail: "50% off food bill",
        url: "https://www.firsttable.com.au/"
      }
    });

    expect(inferVenuePriceTier(unsetCafe)).toEqual({
      tier: "$",
      rank: 1,
      inferred: true
    });
    expect(inferVenuePriceTier(unsetSteak)).toEqual({
      tier: "$$$",
      rank: 3,
      inferred: true
    });

    const bistroUnderTwo = venueMatchesPriceFilter(dealBistro, "$$");
    expect(bistroUnderTwo.matches).toBe(true);
    expect(bistroUnderTwo.dealHelped).toBe(true);
    expect(bistroUnderTwo.effectiveRank).toBe(2);

    expect(venueMatchesPriceFilter(dealBistro, "$").matches).toBe(false);
    expect(venueMatchesPriceFilter(dealBistro, "treat").matches).toBe(true);
    expect(venueMatchesPriceFilter(unsetCafe, "treat").matches).toBe(false);
  });

  it("ranks by Bench score, Cost, and Distance, and gracefully relaxes when strict constraints hit 0", () => {
    const icc = { lat: -33.875, lng: 151.199 };
    const topCheapClose = makeTestVenue({
      id: "top-cheap",
      name: "Mamak Haymarket",
      cuisine: "Malaysian & SE Asian",
      price: "$",
      citations: 5,
      google_rating: 4.7,
      google_reviews: 4200,
      sentiment_score: 94,
      dist_km: 0.45,
      walk_min: 6,
      lat: -33.879,
      lng: 151.204
    });
    const luxuryTop = makeTestVenue({
      id: "lux-top",
      name: "Woodcut",
      cuisine: "Steakhouse & Grill",
      category: "Steak & Bistro",
      price: "$$$$",
      citations: 5,
      google_rating: 4.8,
      google_reviews: 2500,
      sentiment_score: 95,
      dist_km: 1.4,
      walk_min: 18,
      lat: -33.864,
      lng: 151.201
    });
    const budgetMidBench = makeTestVenue({
      id: "budget-mid",
      name: "Local Noodle",
      cuisine: "Chinese & Cantonese",
      price: "$",
      citations: 1,
      google_rating: 4.1,
      google_reviews: 120,
      sentiment_score: 76,
      dist_km: 0.35,
      walk_min: 4,
      lat: -33.877,
      lng: 151.201
    });

    const venues = [topCheapClose, luxuryTop, budgetMidBench];

    // Bench filter 82+ keeps S-tier spots only
    const benchFiltered = rankFoodFinderVenues({
      venues,
      query: { ...DEFAULT_FOOD_FINDER_QUERY, minBenchScore: 82 },
      origin: icc
    });
    expect(benchFiltered.relaxed).toBe(false);
    expect(benchFiltered.matches.map((m) => m.venue.id)).not.toContain(
      "budget-mid"
    );

    // Value priority vs Bench priority
    const valueSorted = rankFoodFinderVenues({
      venues,
      query: { ...DEFAULT_FOOD_FINDER_QUERY, priority: "value" },
      origin: icc
    });
    expect(valueSorted.matches[0].venue.id).toBe("top-cheap");

    // GPS origin overrides hub distance
    const gpsNearLuxury = rankFoodFinderVenues({
      venues,
      query: { ...DEFAULT_FOOD_FINDER_QUERY, distance: "walk_10" },
      origin: { lat: luxuryTop.lat, lng: luxuryTop.lng },
      gpsActive: true
    });
    expect(gpsNearLuxury.exactCount).toBe(1);
    expect(gpsNearLuxury.matches[0].venue.id).toBe("lux-top");

    // Impossible strict combo relaxes gracefully
    const relaxedRes = rankFoodFinderVenues({
      venues,
      query: {
        ...DEFAULT_FOOD_FINDER_QUERY,
        feeling: "dinner",
        distance: "walk_10",
        minBenchScore: 82,
        maxPrice: "$"
      },
      origin: { lat: -33.95, lng: 151.3 },
      gpsActive: true
    });
    expect(relaxedRes.exactCount).toBe(0);
    expect(relaxedRes.relaxed).toBe(true);
    expect(relaxedRes.relaxedNote).toBeTruthy();
    expect(relaxedRes.matches.length).toBeGreaterThan(0);
  });

  it("picks weighted roulette results and avoids immediate repeats", () => {
    const icc = { lat: -33.875, lng: 151.199 };
    const v1 = makeTestVenue({
      id: "v1",
      name: "Top Pick",
      citations: 5,
      google_rating: 4.9,
      sentiment_score: 96,
      price: "$"
    });
    const v2 = makeTestVenue({
      id: "v2",
      name: "Second Pick",
      citations: 1,
      google_rating: 4.0,
      sentiment_score: 72,
      price: "$$$"
    });

    const ranked = rankFoodFinderVenues({
      venues: [v1, v2],
      query: DEFAULT_FOOD_FINDER_QUERY,
      origin: icc
    }).matches;

    // Low roll picks higher-scoring first candidate
    const first = pickWeightedRouletteVenue(ranked, null, () => 0.1);
    expect(first?.venue.id).toBe("v1");

    // Passing previousId avoids repeating v1 when another option exists
    const next = pickWeightedRouletteVenue(ranked, "v1", () => 0.1);
    expect(next?.venue.id).toBe("v2");
  });

  it("excludes non-dining categories (Beaches & Ocean Pools, Walks & Sights) from food-finder matches", () => {
    const icc = { lat: -33.875, lng: 151.199 };
    const cafe = makeTestVenue({
      id: "tea-cosy",
      name: "The Tea Cosy",
      cuisine: "Coffee & Brunch",
      category: "Coffee & Cafes"
    });
    const beach = makeTestVenue({
      id: "bronte-baths",
      name: "Bronte Baths",
      cuisine: "Beaches & Ocean Pools",
      category: "Beaches & Ocean Pools"
    });
    const walk = makeTestVenue({
      id: "bondi-to-coogee-walk",
      name: "Bondi to Coogee Coastal Walk",
      cuisine: "Walks & Sights",
      category: "Walks & Sights"
    });

    const result = rankFoodFinderVenues({
      venues: [cafe, beach, walk],
      query: DEFAULT_FOOD_FINDER_QUERY,
      origin: icc
    });
    const ids = result.matches.map((m) => m.venue.id);
    expect(ids).toContain("tea-cosy");
    expect(ids).not.toContain("bronte-baths");
    expect(ids).not.toContain("bondi-to-coogee-walk");
  });
});
