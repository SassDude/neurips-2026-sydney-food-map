import { computeBench, type BenchResult } from "./bench";
import { getCityClock, getCityOpenStatus, getVenueHoursMeta, listedDinnerDays, listedMealDays } from "./hours";
import { privateRoomFor } from "./private-dining";
import type { TasteRecommendation } from "./taste";
import type {
  DiningOccasion,
  FoodCravingFilter,
  FoodDistanceId,
  FoodFeelingId,
  FoodPriorityId,
  FoodWhenId,
  PriceFilterId,
  Venue,
  VenueReviewStats
} from "./types";

export interface FoodFeelingOption {
  id: FoodFeelingId;
  label: string;
  sublabel: string;
}

export interface FoodWhenOption {
  id: FoodWhenId;
  label: string;
  sublabel: string;
}

export interface FoodDistanceOption {
  id: FoodDistanceId;
  maxKm: number | null;
  label: string;
  sublabel: string;
}

export interface FoodBenchOption {
  score: number;
  label: string;
  badge: string;
}

export interface FoodCostOption {
  id: PriceFilterId;
  label: string;
  shortLabel: string;
}

export interface FoodPriorityOption {
  id: FoodPriorityId;
  label: string;
  sublabel: string;
}

export const FOOD_FEELING_OPTIONS: readonly FoodFeelingOption[] = [
  { id: "roulette", label: "Roulette", sublabel: "Surprise pick" },
  { id: "coffee", label: "Coffee & Pastry", sublabel: "Cafes & bakeries" },
  { id: "lunch", label: "Quick Lunch", sublabel: "Noodles, casual, fast" },
  { id: "dinner", label: "Dinner & Feast", sublabel: "Sit-down & groups" },
  { id: "bars", label: "Drinks & Bars", sublabel: "Pubs & wine bars" },
  { id: "dessert", label: "Gelato & Sweets", sublabel: "Desserts & treats" },
  { id: "deal", label: "50% Off Deals", sublabel: "EatClub & First Table" },
  { id: "for_you", label: "For You", sublabel: "Your taste match" }
];

export const FOOD_WHEN_OPTIONS: readonly FoodWhenOption[] = [
  { id: "now", label: "Right now", sublabel: "Open now" },
  { id: "morning", label: "Morning", sublabel: "7:30–11:30 AM" },
  { id: "lunch", label: "Lunch", sublabel: "11:30–2:30 PM" },
  { id: "tonight", label: "Tonight", sublabel: "5:30–9:30 PM" },
  { id: "late", label: "Late night", sublabel: "10 PM+" },
  { id: "anytime", label: "Anytime", sublabel: "All trading" }
];

export const FOOD_DISTANCE_OPTIONS: readonly FoodDistanceOption[] = [
  { id: "walk_10", maxKm: 0.8, label: "Quick walk", sublabel: "≤ 800m · ~10m" },
  { id: "walk_20", maxKm: 1.5, label: "Easy walk", sublabel: "≤ 1.5 km · ~18m" },
  { id: "ride_short", maxKm: 3, label: "Short ride", sublabel: "≤ 3 km" },
  { id: "across_town", maxKm: 5, label: "Across town", sublabel: "≤ 5 km" },
  { id: "any", maxKm: null, label: "Anywhere", sublabel: "Whole city" }
];

export const FOOD_BENCH_OPTIONS: readonly FoodBenchOption[] = [
  { score: 0, label: "Any score", badge: "All" },
  { score: 58, label: "58+ Strong", badge: "B+" },
  { score: 70, label: "70+ Top Tier", badge: "A+" },
  { score: 82, label: "82+ Must Visit", badge: "S" }
];

export const FOOD_COST_OPTIONS: readonly FoodCostOption[] = [
  { id: "all", label: "Any cost", shortLabel: "Any cost" },
  { id: "$", label: "$ Budget", shortLabel: "$ Budget" },
  { id: "$$", label: "$$ Casual", shortLabel: "$$ Casual" },
  { id: "$$$", label: "$$$ Mid–Up", shortLabel: "$$$ Mid–Up" },
  { id: "treat", label: "$$$–$$$$ Splurge", shortLabel: "Splurge" }
];

export const FOOD_PRIORITY_OPTIONS: readonly FoodPriorityOption[] = [
  { id: "balanced", label: "Balanced", sublabel: "Quality, cost & walk" },
  { id: "bench", label: "Top Bench", sublabel: "Prioritize score" },
  { id: "value", label: "Best Value", sublabel: "Cost & 50% deals" }
];

export interface FoodFinderQuery {
  feeling: FoodFeelingId;
  when: FoodWhenId;
  tablesTonightOnly: boolean;
  distance: FoodDistanceId;
  minBenchScore: number;
  maxPrice: PriceFilterId;
  priority: FoodPriorityId;
}

export const DEFAULT_FOOD_FINDER_QUERY: FoodFinderQuery = {
  feeling: "roulette",
  when: "anytime",
  tablesTonightOnly: false,
  distance: "any",
  minBenchScore: 0,
  maxPrice: "all",
  priority: "balanced"
};

export function distanceIdToKm(id: FoodDistanceId): number | null {
  return FOOD_DISTANCE_OPTIONS.find((d) => d.id === id)?.maxKm ?? null;
}

export function distanceKmToId(km: number | null): FoodDistanceId {
  if (km === null || !Number.isFinite(km)) return "any";
  if (km <= 0.8) return "walk_10";
  if (km <= 1.5) return "walk_20";
  if (km <= 3) return "ride_short";
  if (km <= 5) return "across_town";
  return "any";
}

export function feelingToCravingFilter(
  feeling: FoodFeelingId
): FoodCravingFilter {
  if (
    feeling === "coffee" ||
    feeling === "lunch" ||
    feeling === "dinner" ||
    feeling === "bars" ||
    feeling === "dessert"
  ) {
    return feeling;
  }
  return "all";
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const EXPLICIT_PRICE_RANK: Record<string, 1 | 2 | 3 | 4> = {
  $: 1,
  $$: 2,
  $$$: 3,
  $$$$: 4
};

const RANK_TO_TIER: Record<1 | 2 | 3 | 4, "$" | "$$" | "$$$" | "$$$$"> = {
  1: "$",
  2: "$$",
  3: "$$$",
  4: "$$$$"
};

export function inferVenuePriceTier(venue: Venue): {
  tier: "$" | "$$" | "$$$" | "$$$$";
  rank: 1 | 2 | 3 | 4;
  inferred: boolean;
} {
  const raw = venue.price?.trim() || "";
  const explicitRank = EXPLICIT_PRICE_RANK[raw];
  if (explicitRank) {
    return {
      tier: RANK_TO_TIER[explicitRank],
      rank: explicitRank,
      inferred: false
    };
  }
  const hay = `${venue.cuisine || ""} ${venue.category || ""}`.toLowerCase();
  if (/(steak|bistro|french|italian|seafood|oyster)/.test(hay)) {
    return { tier: "$$$", rank: 3, inferred: true };
  }
  if (
    /(coffee|bakery|croissant|gelato|dessert|pastr|burger|cafe)/.test(hay)
  ) {
    return { tier: "$", rank: 1, inferred: true };
  }
  return { tier: "$$", rank: 2, inferred: true };
}

export function venueMatchesPriceFilter(
  venue: Venue,
  maxPrice: PriceFilterId
): {
  matches: boolean;
  dealHelped: boolean;
  effectiveRank: number;
  displayPrice: string;
  inferred: boolean;
} {
  const info = inferVenuePriceTier(venue);
  const displayPrice = info.inferred ? `~${info.tier}` : info.tier;

  if (maxPrice === "all") {
    return {
      matches: true,
      dealHelped: false,
      effectiveRank: info.rank,
      displayPrice,
      inferred: info.inferred
    };
  }

  if (maxPrice === "treat") {
    return {
      matches: info.rank >= 3,
      dealHelped: false,
      effectiveRank: info.rank,
      displayPrice,
      inferred: info.inferred
    };
  }

  const cap = EXPLICIT_PRICE_RANK[maxPrice];
  if (!cap) {
    return {
      matches: true,
      dealHelped: false,
      effectiveRank: info.rank,
      displayPrice,
      inferred: info.inferred
    };
  }

  if (info.rank <= cap) {
    return {
      matches: true,
      dealHelped: false,
      effectiveRank: info.rank,
      displayPrice,
      inferred: info.inferred
    };
  }

  if (venue.deal && info.rank === cap + 1) {
    return {
      matches: true,
      dealHelped: true,
      effectiveRank: cap,
      displayPrice,
      inferred: info.inferred
    };
  }

  return {
    matches: false,
    dealHelped: false,
    effectiveRank: info.rank,
    displayPrice,
    inferred: info.inferred
  };
}

export interface CravingMatchOptions {
  ownerOfferVenueIds?: ReadonlySet<string> | null;
}

export const DINING_OCCASIONS = {
  business: { label: "Business dinner", hint: "From $$$ · Request a quiet table." },
  private: { label: "Private rooms", hint: "Enquire directly for rates and availability. Standard bookings don’t reserve a room." },
  date: { label: "Date night", hint: "Bistros, Italian and French restaurants, and wine bars." },
  group: { label: "Group dining", hint: "Tagged for groups of six or more. Confirm seating with the venue." },
  lunch: { label: "Quick lunch", hint: "Lunch spots priced $ or $$. Service times vary." },
  drinks: { label: "After-work drinks", hint: "Pubs, bars and wine venues." }
} satisfies Record<DiningOccasion, { label: string; hint: string }>;

function supportsEvening(venue: Venue): boolean {
  const evenings = listedDinnerDays(venue);
  return evenings === null || evenings.length > 0;
}

function hasBookingLink(venue: Venue): boolean {
  const url = venue.booking_url?.trim();
  if (!url || !/^https?:\/\//i.test(url)) return false;
  try {
    return Boolean(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function matchesOccasion(venue: Venue, occasion: DiningOccasion): boolean {
  if (venue.business_status === "CLOSED_TEMPORARILY" || venue.business_status === "CLOSED_PERMANENTLY") return false;
  switch (occasion) {
    case "private":
      return Boolean(privateRoomFor(venue));
    case "business": {
      return (
        venue.booking_mode !== "walk_in" &&
        hasBookingLink(venue) &&
        ["$$$", "$$$$"].includes(venue.price?.trim() ?? "") &&
        venueMatchesCraving(venue, "dinner") &&
        supportsEvening(venue)
      );
    }
    case "date": {
      const labels = `${venue.category} ${venue.cuisine}`;
      // The combined category also covers breweries, pubs and nightclubs.
      const specific = labels.replace(/\bpubs?\s*&\s*wine bars?\b/gi, "");
      const wineBar = /\bwine bars?\b/i.test(specific) ||
        (specific !== labels && /\bwine bars?\b/i.test(`${venue.name} ${venue.tips}`));
      const restaurant = /\b(bistro|italian|french)\b/i.test(labels) &&
        venueMatchesCraving(venue, "dinner");
      return (wineBar || restaurant) && supportsEvening(venue);
    }
    case "group":
      return venue.dietary_tags.includes("groups_6_plus");
    case "lunch":
      return ["$", "$$"].includes(venue.price?.trim() ?? "") && venueMatchesCraving(venue, "lunch") &&
        listedMealDays(venue, 11, 15)?.length !== 0;
    case "drinks":
      return venueMatchesCraving(venue, "bars");
  }
}

export function venueMatchesCraving(
  venue: Venue,
  feeling: FoodFeelingId | FoodCravingFilter,
  opts?: CravingMatchOptions
): boolean {
  if (feeling === "all" || feeling === "roulette" || feeling === "for_you") {
    return true;
  }
  if (feeling === "deal") {
    return Boolean(venue.deal || opts?.ownerOfferVenueIds?.has(venue.id));
  }
  const hay = `${venue.cuisine || ""} ${venue.category || ""}`.toLowerCase();

  if (feeling === "coffee") {
    return /(coffee|brunch|bakery|croissant|cafe)/.test(hay);
  }
  if (feeling === "bars") {
    return /(pub|wine|\bbar\b|bars)/.test(hay);
  }
  if (feeling === "dessert") {
    return /(gelato|dessert|pastr|bakery|sweet)/.test(hay);
  }
  if (feeling === "lunch") {
    const isLunchFood =
      /(asian|chinese|japanese|korean|vietnamese|malaysian|burger|casual|seafood|noodle|ramen|australian|bistro|french|italian|dining)/.test(
        hay
      );
    const isNonLunchCategory =
      /(gelato|dessert|pastr|bakery|coffee|brunch|cafe|steakhouse|\bpubs?\b|wine bar)/.test(
        hay
      );
    return isLunchFood && !isNonLunchCategory;
  }
  if (feeling === "dinner") {
    const isDinnerFood =
      /(steak|bistro|french|italian|chinese|japanese|korean|seafood|malaysian|vietnamese|australian|asian|dining)/.test(
        hay
      );
    const isNonDinnerCategory =
      /(gelato|dessert|pastr|bakery|coffee|brunch|cafe|\bpubs?\b|wine bar)/.test(
        hay
      );
    return isDinnerFood && !isNonDinnerCategory;
  }
  return true;
}

function rangesOverlap(
  ranges: Array<[number, number]>,
  winStart: number,
  winEnd: number
): boolean {
  return ranges.some(
    ([start, end]) => Math.min(end, winEnd) > Math.max(start, winStart)
  );
}

export function isVenueOpenForWhen(
  venue: Venue,
  when: FoodWhenId,
  now: Date = new Date()
): { open: boolean; label: string } {
  if (venue.business_status === "CLOSED_PERMANENTLY") {
    return { open: false, label: "Permanently closed" };
  }
  const status = getCityOpenStatus(venue, now);
  if (when === "anytime") {
    return { open: true, label: status.label };
  }
  if (!status.isVerifiedHours) return { open: false, label: status.label };
  if (when === "now") {
    return { open: status.isOpenNow, label: status.label };
  }

  const clock = getCityClock(venue.city || "sydney", now);
  const meta = getVenueHoursMeta(venue, now);
  const todayRanges = meta.schedule[String(clock.dayIndex)] || [];
  const prevDayIndex = (clock.dayIndex + 6) % 7;
  const prevRanges = meta.schedule[String(prevDayIndex)] || [];

  if (when === "morning") {
    const open = rangesOverlap(todayRanges, 7.5, 11.5);
    return {
      open,
      label: open ? "Likely open this morning" : "No listed morning hours"
    };
  }
  if (when === "lunch") {
    const open = rangesOverlap(todayRanges, 11.5, 14.5);
    return {
      open,
      label: open ? "Likely open for lunch" : "No listed lunch hours"
    };
  }
  if (when === "tonight") {
    const open = rangesOverlap(todayRanges, 17.5, 21.5);
    return {
      open,
      label: open ? "Likely open tonight" : "No listed evening hours"
    };
  }

  // "late": open until at least 10 PM or past midnight from prior evening
  const openLate =
    todayRanges.some(([, end]) => end >= 22) ||
    prevRanges.some(([, end]) => end > 24);
  return {
    open: openLate,
    label: openLate ? "Likely open late (10 PM+)" : "No listed late hours"
  };
}

export interface RankFoodFinderInput {
  venues: Venue[];
  query: FoodFinderQuery;
  reviewStatsByVenue?: Record<string, VenueReviewStats>;
  origin: { lat: number; lng: number };
  gpsActive?: boolean;
  tonightAvailableIds?: Set<string> | null;
  ownerOfferVenueIds?: ReadonlySet<string> | null;
  forYouMap?: Map<string, TasteRecommendation>;
  now?: Date;
}

export interface RankedFoodVenue {
  venue: Venue;
  bench: BenchResult;
  distanceKm: number;
  walkMin: number;
  priceTier: "$" | "$$" | "$$$" | "$$$$";
  priceRank: number;
  priceInferred: boolean;
  displayPrice: string;
  dealHelped: boolean;
  openForWhen: boolean;
  openNow: boolean;
  openLabel: string;
  hasTonightTable: boolean;
  tasteMatchPercent?: number;
  finderScore: number;
  reasons: string[];
}

export interface FoodFinderResult {
  matches: RankedFoodVenue[];
  exactCount: number;
  relaxed: boolean;
  relaxedNote: string | null;
}

const PRIORITY_WEIGHTS: Record<
  FoodPriorityId,
  { bench: number; cost: number; distance: number; fit: number }
> = {
  balanced: { bench: 0.38, cost: 0.22, distance: 0.22, fit: 0.18 },
  bench: { bench: 0.54, cost: 0.14, distance: 0.16, fit: 0.16 },
  value: { bench: 0.28, cost: 0.4, distance: 0.18, fit: 0.14 }
};

function scoreVenueCandidate(
  venue: Venue,
  input: RankFoodFinderInput,
  maxKm: number | null,
  now: Date
): RankedFoodVenue {
  const { query, reviewStatsByVenue, origin, gpsActive, tonightAvailableIds, forYouMap } =
    input;
  const bench = computeBench(venue, reviewStatsByVenue?.[venue.id]);
  const computedKm = haversineDistanceKm(origin.lat, origin.lng, venue.lat, venue.lng);
  const distanceKm = Number(computedKm.toFixed(2));
  const walkMin = gpsActive
    ? Math.max(2, Math.round((distanceKm / 4.8) * 60))
    : venue.walk_min > 0
      ? venue.walk_min
      : Math.max(2, Math.round((distanceKm / 4.8) * 60));

  const priceTierInfo = inferVenuePriceTier(venue);
  const priceCheck = venueMatchesPriceFilter(venue, query.maxPrice);
  const whenInfo = isVenueOpenForWhen(venue, query.when, now);
  const openNow = getCityOpenStatus(venue, now).isOpenNow;

  const hasTonightTable = tonightAvailableIds
    ? tonightAvailableIds.has(venue.id)
    : venue.booking_mode === "embedded" &&
      venue.booking_embed_type === "sevenrooms";

  const tasteMatch = forYouMap?.get(venue.id);
  const tasteMatchPercent = tasteMatch?.matchPercent;

  // Component scores (0-100)
  const benchComponent = bench.score;

  let costComponent: number;
  if (query.maxPrice === "treat") {
    costComponent =
      priceCheck.effectiveRank === 4
        ? 94
        : priceCheck.effectiveRank === 3
          ? 86
          : 45;
    if (venue.deal) costComponent = Math.min(100, costComponent + 6);
  } else {
    const baseByRank: Record<number, number> = { 1: 92, 2: 76, 3: 54, 4: 34 };
    costComponent =
      (baseByRank[priceCheck.effectiveRank] ?? 70) + (venue.deal ? 14 : 0);
    costComponent = Math.max(0, Math.min(100, costComponent));
  }

  const refKm = maxKm ?? 4.0;
  const distanceComponent = Math.max(
    5,
    Math.min(100, Math.round(100 * Math.exp((-distanceKm / refKm) * 0.85)))
  );

  let fitComponent = 50;
  fitComponent += whenInfo.open ? 22 : -15;
  if (openNow) fitComponent += 10;
  if (hasTonightTable) {
    fitComponent +=
      query.when === "tonight" || query.tablesTonightOnly ? 14 : 5;
  }
  if (typeof tasteMatchPercent === "number") {
    fitComponent += Math.round(
      (tasteMatchPercent / 100) * (query.feeling === "for_you" ? 28 : 14)
    );
  }
  fitComponent = Math.max(0, Math.min(100, fitComponent));

  const w = PRIORITY_WEIGHTS[query.priority] ?? PRIORITY_WEIGHTS.balanced;
  const finderScore = Math.max(
    1,
    Math.min(
      100,
      Math.round(
        benchComponent * w.bench +
          costComponent * w.cost +
          distanceComponent * w.distance +
          fitComponent * w.fit
      )
    )
  );

  const reasons: string[] = [];
  if (bench.grade === "S") {
    reasons.push(`S-tier Bench (${bench.score})`);
  } else if (bench.grade === "A") {
    reasons.push(`Top Bench (${bench.score})`);
  }
  if (priceCheck.dealHelped) {
    reasons.push("50% deal fits budget");
  } else if (venue.deal) {
    reasons.push(venue.deal.badge || "50% deal");
  } else if (priceTierInfo.rank === 1) {
    reasons.push("Budget-friendly");
  }
  if (walkMin <= 10) {
    reasons.push(`${walkMin}m walk`);
  } else if (distanceKm <= 1.5) {
    reasons.push(`${distanceKm.toFixed(1)} km away`);
  }
  if (hasTonightTable && (query.when === "tonight" || query.tablesTonightOnly)) {
    reasons.push("Live table tonight");
  }
  if (typeof tasteMatchPercent === "number" && query.feeling === "for_you") {
    reasons.push("Matches your palate");
  }

  return {
    venue,
    bench,
    distanceKm,
    walkMin,
    priceTier: priceTierInfo.tier,
    priceRank: priceTierInfo.rank,
    priceInferred: priceTierInfo.inferred,
    displayPrice: priceCheck.displayPrice,
    dealHelped: priceCheck.dealHelped,
    openForWhen: whenInfo.open,
    openNow,
    openLabel: whenInfo.label,
    hasTonightTable,
    tasteMatchPercent,
    finderScore,
    reasons: reasons.slice(0, 3)
  };
}

function sortRanked(items: RankedFoodVenue[]): RankedFoodVenue[] {
  return items.sort(
    (a, b) =>
      b.finderScore - a.finderScore ||
      b.bench.score - a.bench.score ||
      a.distanceKm - b.distanceKm
  );
}

const NON_DINING_CATEGORIES = new Set([
  "Beaches & Ocean Pools",
  "Walks & Sights"
]);

export function rankFoodFinderVenues(
  input: RankFoodFinderInput,
  opts?: CravingMatchOptions
): FoodFinderResult {
  const now = input.now ?? new Date();
  const { query, venues } = input;
  const maxKm = distanceIdToKm(query.distance);
  const ownerOfferVenueIds =
    opts?.ownerOfferVenueIds ?? input.ownerOfferVenueIds;

  const eligible = venues.filter(
    (v) =>
      v.tier !== "hq" &&
      v.tier !== "precinct" &&
      !NON_DINING_CATEGORIES.has(v.category) &&
      !NON_DINING_CATEGORIES.has(v.cuisine) &&
      v.business_status !== "CLOSED_PERMANENTLY"
  );

  const scoredAll = eligible.map((v) =>
    scoreVenueCandidate(v, input, maxKm, now)
  );

  const matchesCraving = (item: RankedFoodVenue) =>
    venueMatchesCraving(item.venue, query.feeling, { ownerOfferVenueIds });
  const matchesWhen = (item: RankedFoodVenue) => item.openForWhen;
  const matchesTonight = (item: RankedFoodVenue) =>
    !query.tablesTonightOnly || item.hasTonightTable;
  const matchesDistance = (item: RankedFoodVenue) =>
    maxKm === null || item.distanceKm <= maxKm;
  const matchesBench = (item: RankedFoodVenue) =>
    query.minBenchScore <= 0 || item.bench.score >= query.minBenchScore;
  const matchesPrice = (item: RankedFoodVenue) =>
    venueMatchesPriceFilter(item.venue, query.maxPrice).matches;

  const exact = sortRanked(
    scoredAll.filter(
      (item) =>
        matchesCraving(item) &&
        matchesWhen(item) &&
        matchesTonight(item) &&
        matchesDistance(item) &&
        matchesBench(item) &&
        matchesPrice(item)
    )
  );

  if (exact.length > 0) {
    return {
      matches: exact,
      exactCount: exact.length,
      relaxed: false,
      relaxedNote: null
    };
  }

  // Stage 1: relax distance & minBenchScore, keep craving + when + tonight + price
  const stage1 = sortRanked(
    scoredAll.filter(
      (item) =>
        matchesCraving(item) &&
        matchesWhen(item) &&
        matchesTonight(item) &&
        matchesPrice(item)
    )
  );
  if (stage1.length > 0) {
    return {
      matches: stage1.slice(0, 8),
      exactCount: 0,
      relaxed: true,
      relaxedNote:
        "No exact matches in that radius or Bench threshold — showing closest matching spots."
    };
  }

  // Stage 2: relax when, tonight, price, distance, bench; keep craving
  const stage2 = sortRanked(scoredAll.filter(matchesCraving));
  if (stage2.length > 0) {
    return {
      matches: stage2.slice(0, 8),
      exactCount: 0,
      relaxed: true,
      relaxedNote:
        "Nothing matched every constraint — showing top spots for that craving."
    };
  }

  // Stage 3 drops the craving as well as distance and hours constraints.
  return {
    matches: sortRanked([...scoredAll]).slice(0, 8),
    exactCount: 0,
    relaxed: true,
    relaxedNote: "No exact matches. Showing other picks across the city. Check distance and hours."
  };
}

export const rankVenuesForFinder = rankFoodFinderVenues;

export function pickWeightedRouletteVenue(
  candidates: RankedFoodVenue[],
  previousId?: string | null,
  rng: () => number = Math.random
): RankedFoodVenue | null {
  if (candidates.length === 0) return null;
  const topPool = candidates.slice(0, 12);
  const filtered =
    previousId && topPool.length > 1
      ? topPool.filter((c) => c.venue.id !== previousId)
      : topPool;
  const pool = filtered.length > 0 ? filtered : topPool;

  const weights = pool.map((c) =>
    Math.max(1, Math.pow(Math.max(10, c.finderScore) / 25, 2.2))
  );
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let target = Math.max(0, Math.min(0.999999, rng())) * totalWeight;

  for (let i = 0; i < pool.length; i += 1) {
    target -= weights[i];
    if (target <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}
