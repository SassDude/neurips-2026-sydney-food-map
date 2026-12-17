import type {
  TableMatchProfile,
  TriedEntry,
  UserListItem,
  Venue,
  VenueIntentItem
} from "./types";

export type TasteConfidence = "cold" | "warming" | "tuned" | "dialed";

export type PriceTierLock = "$" | "$$" | "$$$" | "$$$$";

export interface CrewTasteProfile {
  key: string;
  name: string;
  count: number;
  cuisines: Record<string, number>;
  neighborhoods: Record<string, number>;
  priceTiers: Record<string, number>;
  topCuisines: string[];
  topNeighborhoods: string[];
}

export interface TasteProfile {
  signalCount: number;
  positiveCount: number;
  negativeCount: number;
  confidence: TasteConfidence;
  confidencePct: number;
  cuisines: Record<string, number>;
  neighborhoods: Record<string, number>;
  priceTiers: Record<string, number>;
  dietaryTags: Record<string, number>;
  creators: Record<string, number>;
  dishKeywords: Record<string, number>;
  dealAffinity: number;
  typicalWalkMin: number | null;
  topCuisines: string[];
  avoidedCuisines: string[];
  topNeighborhoods: string[];
  preferredPrice: string | null;
  topCurators: string[];
  topDishes: string[];
  prefersDeals: boolean;
  crewProfiles: Record<string, CrewTasteProfile>;
  summaryLine: string;
}

export interface TasteRecommendation {
  venue: Venue;
  matchPercent: number;
  score: number;
  reasons: string[];
}

export interface GroupMemberPreference {
  id: string;
  label: string;
  crewKey?: string;
  cuisines?: string[];
  neighborhoods?: string[];
  budgetTier?: string;
  dietary?: string;
}

export interface GroupTasteRecommendation {
  venue: Venue;
  matchPercent: number;
  score: number;
  satisfiesCount: number;
  totalMembers: number;
  reasons: string[];
}

export interface TasteInput {
  venues: Venue[];
  triedMap: Record<string, TriedEntry>;
  savedIds: Iterable<string>;
  userLists?: UserListItem[];
  intents?: VenueIntentItem[];
  dislikedIds?: Iterable<string>;
  nowMs?: number;
  cityName?: string;
}

const RATING_WEIGHTS: Record<number, number> = {
  5: 3.2,
  4: 1.9,
  3: 0.4,
  2: -1.6,
  1: -2.8
};

const INTENT_WEIGHTS: Record<string, number> = {
  booking: 1.5,
  deal: 1.1,
  directions: 1.0,
  saved: 0.4,
  roulette: 0.25
};

function addWeight(
  map: Record<string, number>,
  key: string | undefined | null,
  delta: number
): void {
  if (!key || !Number.isFinite(delta) || delta === 0) return;
  const k = key.trim();
  if (!k) return;
  map[k] = (map[k] ?? 0) + delta;
}

function cleanCompanionsList(raw: string[] | undefined): string[] {
  if (!raw || raw.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const cleaned = String(item ?? "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 48);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 12) break;
  }
  return out;
}

function defaultBenchScore(venue: Venue): number {
  const g = venue.google_rating ?? 4.2;
  const s = venue.sentiment_score ?? 80;
  return Math.max(25, Math.min(99, Math.round(g * 14 + s * 0.2)));
}

function topPositiveKeys(
  map: Record<string, number>,
  limit: number,
  minWeight = 0.15
): string[] {
  return Object.entries(map)
    .filter(([, val]) => val > minWeight)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([k]) => k);
}

function normalizeMap(
  map: Record<string, number>,
  floor = 2.0
): { norm: Record<string, number>; maxAbs: number } {
  let maxAbs = floor;
  for (const val of Object.values(map)) {
    const abs = Math.abs(val);
    if (abs > maxAbs) maxAbs = abs;
  }
  const norm: Record<string, number> = {};
  for (const [k, val] of Object.entries(map)) {
    norm[k] = Math.max(-1, Math.min(1, val / maxAbs));
  }
  return { norm, maxAbs };
}

function venueCreators(venue: Venue): string[] {
  const handles = new Set<string>();
  for (const h of venue.handles ?? []) {
    if (h?.handle) handles.add(h.handle.trim().toLowerCase());
  }
  for (const c of venue.creators ?? []) {
    if (c?.handle) handles.add(c.handle.trim().toLowerCase());
  }
  return Array.from(handles);
}

const DISH_STOPWORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "from",
  "side",
  "best",
  "good",
  "dish",
  "plate"
]);

function extractDishKeywords(dishes: string[] | undefined): string[] {
  if (!dishes || dishes.length === 0) return [];
  const seen = new Set<string>();
  for (const raw of dishes) {
    const cleaned = String(raw ?? "")
      .replace(/[\r\n\t<>]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .slice(0, 40);
    if (cleaned.length >= 3) {
      seen.add(cleaned);
    }
    for (const word of cleaned.split(/[^a-z0-9]+/)) {
      if (word.length >= 3 && !DISH_STOPWORDS.has(word)) {
        seen.add(word);
      }
    }
  }
  return Array.from(seen);
}

const PRICE_TIER_RANK: Record<string, number> = {
  $: 1,
  $$: 2,
  $$$: 3,
  $$$$: 4
};

const dishWords = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export function mentionsDish(text: string, keyword: string): boolean {
  const target = dishWords(keyword);
  if (!target.length) return false;
  return text.split(/[.!?;,\n]/).some(part => {
    const words = dishWords(part);
    return words.some((word, i) => word === target[0] &&
      target.every((token, j) => words[i + j] === token) &&
      !words.slice(Math.max(0, i - 3), i).some(t => ["no", "not", "without", "avoid", "skip"].includes(t)) &&
      !["free", "unavailable", "sold"].includes(words[i + target.length]));
  });
}

function normalizeDietaryKey(raw: string): string {
  const low = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!low || low === "all" || low === "no_restrictions" || low === "none") {
    return "";
  }
  if (low === "veg") return "vegetarian";
  if (low === "halal") return "halal_friendly";
  if (low === "gf") return "gluten_free";
  return low;
}

export const TASTE_TAGS = [
  { id: "vegetarian", label: "Vegetarian" },
  { id: "vegan", label: "Vegan" },
  { id: "halal_friendly", label: "Halal-friendly" },
  { id: "gluten_free", label: "Gluten-free options" },
  { id: "walk_in", label: "Walk-in" },
  { id: "groups_6_plus", label: "Groups 6+" }
];

export function venueMatchesDietaryLock(venue: Venue, lock: string): boolean {
  const key = normalizeDietaryKey(lock);
  // Mentions in reviews can be negated or refer to a different dish.
  return !key || (venue.dietary_tags ?? []).some(tag => normalizeDietaryKey(tag) === key);
}

export function venueWithinPriceCeiling(
  venue: Venue,
  maxPrice: PriceTierLock | null | undefined
): boolean {
  if (!maxPrice) return true;
  const cap = PRICE_TIER_RANK[maxPrice];
  if (!cap) return true;
  const vRank = venue.price ? PRICE_TIER_RANK[venue.price] : undefined;
  if (!vRank) return cap >= 3;
  return vRank <= cap;
}

export function getSydneyMealWindow(sydneyHour: number): {
  id: "morning" | "lunch" | "afternoon" | "dinner" | "late";
  label: string;
} {
  const h = ((sydneyHour % 24) + 24) % 24;
  if (h >= 5 && h < 11.5) {
    return { id: "morning", label: "Morning · Coffee & Brunch" };
  }
  if (h >= 11.5 && h < 15.5) {
    return { id: "lunch", label: "Lunch · Quick & Walkable" };
  }
  if (h >= 15.5 && h < 17.5) {
    return { id: "afternoon", label: "Afternoon · Coffee & Sweets" };
  }
  if (h >= 17.5 && h < 21.5) {
    return { id: "dinner", label: "Dinner · Prime Evening" };
  }
  return { id: "late", label: "Late Night · Bars & Dessert" };
}

export function getTimeOfDayFit(
  venue: Venue,
  sydneyHour: number
): { boost: number; reason?: string } {
  const win = getSydneyMealWindow(sydneyHour);
  const cityLabel = venue.city === "melbourne" ? "Melbourne" : "Sydney";
  const c = venue.cuisine.toLowerCase();
  const cat = venue.category.toLowerCase();
  const text = `${c} ${cat} ${venue.tips.toLowerCase()}`;

  if (win.id === "morning") {
    if (
      c.includes("coffee") ||
      c.includes("brunch") ||
      c.includes("bakery") ||
      cat.includes("cafe")
    ) {
      return { boost: 0.34, reason: `Great for ${cityLabel} morning` };
    }
    if (c.includes("steakhouse") || c.includes("pubs") || c.includes("wine bar")) {
      return { boost: -0.18 };
    }
    return { boost: 0 };
  }

  if (win.id === "lunch") {
    const quickCasual =
      (Number.isFinite(venue.walk_min) && venue.walk_min > 0 && venue.walk_min <= 15) ||
      venue.price === "$" ||
      venue.price === "$$" ||
      /ramen|noodle|vietnamese|malaysian|burger|bakery|casual|coffee|brunch/.test(text);
    if (quickCasual && !c.includes("steakhouse")) {
      return { boost: 0.24, reason: "Quick lunch fit" };
    }
    return { boost: 0 };
  }

  if (win.id === "afternoon") {
    if (
      c.includes("coffee") ||
      c.includes("bakery") ||
      c.includes("gelato") ||
      c.includes("dessert")
    ) {
      return { boost: 0.24, reason: "Great afternoon pick" };
    }
    return { boost: 0 };
  }

  if (win.id === "dinner") {
    if (
      c.includes("steakhouse") ||
      c.includes("french") ||
      c.includes("italian") ||
      c.includes("japanese") ||
      c.includes("malaysian") ||
      c.includes("korean") ||
      c.includes("chinese") ||
      c.includes("seafood") ||
      c.includes("pubs")
    ) {
      return { boost: 0.28, reason: `Prime ${cityLabel} dinner pick` };
    }
    if (c.includes("bakery")) {
      return { boost: -0.12 };
    }
    return { boost: 0 };
  }

  // Late night
  if (
    c.includes("pubs") ||
    c.includes("wine bar") ||
    c.includes("gelato") ||
    c.includes("dessert") ||
    /\blate[- ]night\b/i.test(text)
  ) {
    return { boost: 0.32, reason: "Great for late night" };
  }
  if (c.includes("coffee") || c.includes("bakery")) {
    return { boost: -0.18 };
  }
  return { boost: 0 };
}

export function buildTasteProfile(input: TasteInput): TasteProfile {
  const nowMs = input.nowMs ?? Date.now();
  const venueById = new Map<string, Venue>();
  for (const v of input.venues) {
    if (v?.id) venueById.set(v.id, v);
  }

  const savedSet = new Set<string>();
  for (const id of input.savedIds) {
    if (id) savedSet.add(id);
  }

  const venueWeights = new Map<string, number>();
  const addVenueWeight = (venueId: string, delta: number) => {
    if (!venueById.has(venueId) || delta === 0) return;
    venueWeights.set(venueId, (venueWeights.get(venueId) ?? 0) + delta);
  };

  // 1. Visits, repeat runs, dishes, ratings, return intent, GPS verification & detours
  const dishKeywords: Record<string, number> = {};
  const crewRaw = new Map<
    string,
    {
      key: string;
      name: string;
      count: number;
      cuisines: Record<string, number>;
      neighborhoods: Record<string, number>;
      priceTiers: Record<string, number>;
    }
  >();

  for (const entry of Object.values(input.triedMap)) {
    if (!entry?.venueId || !venueById.has(entry.venueId)) continue;
    const ratingKey = Math.max(1, Math.min(5, Math.round(entry.rating || 4)));
    let w = RATING_WEIGHTS[ratingKey] ?? 0.4;

    if (entry.wouldReturn === "yes") w += 1.8;
    else if (entry.wouldReturn === "maybe") w += 0.2;
    else if (entry.wouldReturn === "no") w -= 1.5;

    const repeatCount = Math.max(
      1,
      entry.visitCount ?? entry.visitHistory?.length ?? 1
    );
    if (repeatCount > 1) {
      w += 0.6 * Math.min(3, repeatCount - 1);
    }

    if (entry.gpsVerified) w += 0.6;
    if (entry.convertedFromIntent) w += 0.4;
    if (entry.switchedFromVenueId) {
      w += 0.5;
      if (!input.triedMap[entry.switchedFromVenueId]) {
        addVenueWeight(entry.switchedFromVenueId, -0.35);
      }
    }

    if ((entry.note && entry.note.trim().length > 0) || entry.photoUrl) {
      w += w >= 0 ? 0.3 : -0.3;
    }

    addVenueWeight(entry.venueId, w);

    const allDishes: string[] = [...(entry.dishes ?? [])];
    for (const h of entry.visitHistory ?? []) {
      if (h.dishes && h.dishes.length > 0) allDishes.push(...h.dishes);
    }
    const dishDelta = w >= 0 ? Math.min(2.5, Math.max(0.5, w * 0.45)) : -1.0;
    for (const kw of extractDishKeywords(allDishes)) {
      addWeight(dishKeywords, kw, dishDelta);
    }

    const v = venueById.get(entry.venueId)!;
    const crewWeight =
      w >= 0 ? Math.max(0.4, Math.min(4.0, w)) : Math.max(-2.5, w);
    const companions = cleanCompanionsList(entry.companions);
    const crewTargets =
      companions.length > 0
        ? companions.map((c) => ({ key: c.toLowerCase(), name: c }))
        : [{ key: "__solo__", name: "Solo" }];

    for (const member of crewTargets) {
      const acc = crewRaw.get(member.key) ?? {
        key: member.key,
        name: member.name,
        count: 0,
        cuisines: {},
        neighborhoods: {},
        priceTiers: {}
      };
      acc.count += 1;
      addWeight(acc.cuisines, v.cuisine, crewWeight);
      addWeight(acc.neighborhoods, v.neighborhood, crewWeight);
      addWeight(acc.priceTiers, v.price, crewWeight);
      crewRaw.set(member.key, acc);
    }
  }

  // 2. Saved Want-to-Try spots
  for (const vid of savedSet) {
    addVenueWeight(vid, input.triedMap[vid] ? 0.5 : 1.4);
  }

  // 3. Owned custom lists
  for (const list of input.userLists ?? []) {
    if (!list?.isOwner) continue;
    const boost = /go again|fav|best|top/i.test(list.title) ? 1.6 : 1.2;
    for (const vid of list.venueIds ?? []) {
      addVenueWeight(vid, boost);
    }
  }

  // 4. Recency-weighted intents (directions, booking, deal, roulette, saved)
  for (const intent of input.intents ?? []) {
    if (!intent?.venueId) continue;
    const base = INTENT_WEIGHTS[intent.intentType] ?? 0.3;
    const ageDays = Math.max(
      0,
      (nowMs - (intent.createdAt || nowMs)) / (24 * 60 * 60 * 1000)
    );
    const decay = Math.max(0.4, 1 - ageDays / 45);
    addVenueWeight(intent.venueId, base * decay);
  }

  // 5. Explicit "Not for me" negative feedback
  for (const dislikedId of input.dislikedIds ?? []) {
    if (!dislikedId) continue;
    addVenueWeight(dislikedId, -2.4);
  }

  // Aggregate feature affinities across all touched venues
  const cuisines: Record<string, number> = {};
  const neighborhoods: Record<string, number> = {};
  const priceTiers: Record<string, number> = {};
  const dietaryTags: Record<string, number> = {};
  const creators: Record<string, number> = {};

  let positiveCount = 0;
  let negativeCount = 0;
  let dealNum = 0;
  let dealDen = 0;
  let walkNum = 0;
  let walkDen = 0;

  for (const [vid, w] of venueWeights.entries()) {
    const v = venueById.get(vid);
    if (!v || v.tier === "hq" || v.tier === "precinct") continue;
    if (w > 0) positiveCount += 1;
    else if (w < 0) negativeCount += 1;

    addWeight(cuisines, v.cuisine, w);
    addWeight(neighborhoods, v.neighborhood, w);
    addWeight(priceTiers, v.price, w);
    for (const tag of v.dietary_tags ?? []) {
      addWeight(dietaryTags, tag, w * 0.75);
    }
    for (const handle of venueCreators(v)) {
      addWeight(creators, handle, w * 0.85);
    }

    if (v.deal) {
      dealNum += w;
    }
    dealDen += Math.abs(w);

    if (w > 0 && Number.isFinite(v.walk_min) && v.walk_min > 0) {
      walkNum += v.walk_min * w;
      walkDen += w;
    }
  }

  const signalCount = Array.from(venueWeights.keys()).filter((id) => {
    const v = venueById.get(id);
    return v && v.tier !== "hq" && v.tier !== "precinct";
  }).length;

  const confidence: TasteConfidence =
    signalCount === 0
      ? "cold"
      : signalCount <= 2
        ? "warming"
        : signalCount <= 6
          ? "tuned"
          : "dialed";

  const confidencePct = Math.min(99, Math.round((signalCount / 8) * 100));

  const topCuisines = topPositiveKeys(cuisines, 3, 0.2);
  const avoidedCuisines = Object.entries(cuisines)
    .filter(([, val]) => val < -1.2)
    .sort((a, b) => a[1] - b[1])
    .slice(0, 3)
    .map(([k]) => k);
  const topNeighborhoods = topPositiveKeys(neighborhoods, 3, 0.2);
  const preferredPrice = topPositiveKeys(priceTiers, 1, 0.2)[0] ?? null;
  const topCurators = topPositiveKeys(creators, 2, 0.4);
  const topDishes = topPositiveKeys(dishKeywords, 4, 0.35);
  const dealAffinity =
    dealDen > 0 ? Math.max(-1, Math.min(1, dealNum / dealDen)) : 0;
  const prefersDeals = dealAffinity > 0.35;
  const typicalWalkMin =
    walkDen > 0 ? Math.round(walkNum / walkDen) : null;

  const crewProfiles: Record<string, CrewTasteProfile> = {};
  for (const [key, acc] of crewRaw.entries()) {
    crewProfiles[key] = {
      key,
      name: acc.name,
      count: acc.count,
      cuisines: acc.cuisines,
      neighborhoods: acc.neighborhoods,
      priceTiers: acc.priceTiers,
      topCuisines: topPositiveKeys(acc.cuisines, 2, 0.1),
      topNeighborhoods: topPositiveKeys(acc.neighborhoods, 2, 0.1)
    };
  }

  const fallbackCity =
    input.venues.length === 0
      ? "this city"
      : input.venues[0]?.city === "melbourne"
        ? "Melbourne"
        : "Sydney";
  const cityName = input.cityName?.trim() || fallbackCity;

  let summaryLine =
    `Save, rate, or visit spots so we can learn what you love around ${cityName}.`;
  if (signalCount > 0) {
    const parts: string[] = [];
    if (topCuisines.length > 0) {
      parts.push(topCuisines.slice(0, 2).join(", "));
    }
    if (topNeighborhoods.length > 0) {
      parts.push(`around ${topNeighborhoods[0]}`);
    }
    if (preferredPrice) {
      parts.push(`${preferredPrice} vibe`);
    }
    summaryLine =
      parts.length > 0
        ? `Learned from ${signalCount} spot${signalCount === 1 ? "" : "s"}: leans ${parts.join(" · ")}.`
        : `Learned from ${signalCount} interacted spot${signalCount === 1 ? "" : "s"}.`;
  }

  return {
    signalCount,
    positiveCount,
    negativeCount,
    confidence,
    confidencePct,
    cuisines,
    neighborhoods,
    priceTiers,
    dietaryTags,
    creators,
    dishKeywords,
    dealAffinity,
    typicalWalkMin,
    topCuisines,
    avoidedCuisines,
    topNeighborhoods,
    preferredPrice,
    topCurators,
    topDishes,
    prefersDeals,
    crewProfiles,
    summaryLine
  };
}

export function recommendVenues(input: {
  venues: Venue[];
  profile: TasteProfile;
  triedMap: Record<string, TriedEntry>;
  savedIds: Set<string>;
  benchScoreFn?: (v: Venue) => number;
  isOpenNowFn?: (v: Venue) => boolean;
  crewKey?: string | null;
  dislikedIds?: Set<string>;
  preferredCuisine?: string;
  dietaryLocks?: string[];
  maxPriceTier?: PriceTierLock | null;
  sydneyHour?: number;
  excludeSaved?: boolean;
  openNowOnly?: boolean;
  limit?: number;
}): TasteRecommendation[] {
  const {
    venues,
    profile,
    triedMap,
    savedIds,
    benchScoreFn,
    isOpenNowFn,
    crewKey,
    dislikedIds,
    dietaryLocks,
    maxPriceTier,
    sydneyHour,
    excludeSaved = false,
    openNowOnly = false,
    limit = 12
  } = input;

  const { norm: normCuisine } = normalizeMap(profile.cuisines);
  const { norm: normSuburb } = normalizeMap(profile.neighborhoods);
  const { norm: normPrice } = normalizeMap(profile.priceTiers);
  const { norm: normDietary } = normalizeMap(profile.dietaryTags);
  const { norm: normCreators } = normalizeMap(profile.creators);
  const { norm: normDishes } = normalizeMap(profile.dishKeywords ?? {}, 1.2);
  const positiveDishes = Object.entries(normDishes)
    .filter(([k, w]) => k.length >= 3 && w > 0.2)
    .sort((a, b) => b[1] - a[1]);

  const activeCrew =
    crewKey && profile.crewProfiles[crewKey]
      ? profile.crewProfiles[crewKey]
      : null;
  const crewNormCuisine = activeCrew
    ? normalizeMap(activeCrew.cuisines, 1.5).norm
    : null;
  const crewNormSuburb = activeCrew
    ? normalizeMap(activeCrew.neighborhoods, 1.5).norm
    : null;
  const crewNormPrice = activeCrew
    ? normalizeMap(activeCrew.priceTiers, 1.5).norm
    : null;

  const scored: Array<
    TasteRecommendation & { cuisineKey: string; openBoost: number }
  > = [];

  for (const v of venues) {
    if (
      v.tier === "hq" ||
      v.tier === "precinct" ||
      v.business_status?.startsWith("CLOSED")
    ) {
      continue;
    }
    if (triedMap[v.id]) continue;
    if (dislikedIds?.has(v.id)) continue;
    if (excludeSaved && savedIds.has(v.id)) continue;
    if (
      dietaryLocks &&
      dietaryLocks.length > 0 &&
      !dietaryLocks.every((lock) => venueMatchesDietaryLock(v, lock))
    ) {
      continue;
    }
    if (maxPriceTier && (!v.price || !PRICE_TIER_RANK[v.price])) continue;
    if (!venueWithinPriceCeiling(v, maxPriceTier)) continue;

    const isOpen = isOpenNowFn ? isOpenNowFn(v) : true;
    if (openNowOnly && !isOpen) continue;

    const bench = benchScoreFn ? benchScoreFn(v) : defaultBenchScore(v);

    const baseCuisineAff = normCuisine[v.cuisine] ?? 0;
    const baseSuburbAff = normSuburb[v.neighborhood] ?? 0;
    const basePriceAff = v.price ? (normPrice[v.price] ?? 0) : 0;

    const cuisineAff =
      activeCrew && crewNormCuisine
        ? 0.65 * (crewNormCuisine[v.cuisine] ?? 0) + 0.35 * baseCuisineAff
        : baseCuisineAff;
    const suburbAff =
      activeCrew && crewNormSuburb
        ? 0.65 * (crewNormSuburb[v.neighborhood] ?? 0) + 0.35 * baseSuburbAff
        : baseSuburbAff;
    const priceAff =
      activeCrew && crewNormPrice && v.price
        ? 0.65 * (crewNormPrice[v.price] ?? 0) + 0.35 * basePriceAff
        : basePriceAff;

    let creatorAff = 0;
    let bestCreator = "";
    for (const h of venueCreators(v)) {
      const a = normCreators[h] ?? 0;
      if (Math.abs(a) > Math.abs(creatorAff)) {
        creatorAff = a;
        if (a > 0) bestCreator = h;
      }
    }

    let dietaryAff = 0;
    const tags = v.dietary_tags ?? [];
    if (tags.length > 0) {
      let sum = 0;
      for (const t of tags) sum += normDietary[t] ?? 0;
      dietaryAff = Math.max(-1, Math.min(1, sum / tags.length));
    }

    const dealAff = v.deal ? profile.dealAffinity : 0;

    let walkAff = 0;
    if (profile.typicalWalkMin !== null && Number.isFinite(v.walk_min)) {
      const diff = Math.abs(v.walk_min - profile.typicalWalkMin);
      walkAff = Math.max(-0.3, 1 - diff / 18);
    }

    let dishAff = 0;
    let matchedDish = "";
    if (positiveDishes.length > 0) {
      const descriptions = [v.name, v.tips, ...v.pros].filter(Boolean);
      for (const [kw, w] of positiveDishes) {
        if (descriptions.some(text => mentionsDish(text, kw))) {
          if (w > dishAff) {
            dishAff = w;
            matchedDish = kw;
          }
        }
      }
    }

    const timeFit =
      typeof sydneyHour === "number" && Number.isFinite(sydneyHour)
        ? getTimeOfDayFit(v, sydneyHour)
        : { boost: 0 };

    const rawTaste =
      cuisineAff * 0.36 +
      suburbAff * 0.22 +
      priceAff * 0.12 +
      creatorAff * 0.12 +
      dietaryAff * 0.08 +
      dealAff * 0.05 +
      walkAff * 0.05 +
      dishAff * 0.1;

    const taste01 = Math.max(0, Math.min(1, (rawTaste + 0.25) / 1.15));
    const taste100 = taste01 * 100;
    const savedNudge = !excludeSaved && savedIds.has(v.id) ? 4 : 0;

    const baseBlended =
      profile.signalCount > 0
        ? taste100 * 0.65 + bench * 0.35 + savedNudge
        : bench;

    const openBoost = (isOpen ? 3 : 0) + timeFit.boost * 12;
    // A stated preference can lift a pick even before the first save or visit.
    const preferred = Boolean(input.preferredCuisine && input.preferredCuisine === v.cuisine);
    const finalScore = baseBlended + openBoost + (preferred ? 18 : 0);
    const matchPercent = Math.max(
      52,
      Math.min(99, Math.round(baseBlended + timeFit.boost * 6))
    );

    const reasons: string[] = [];
    if (preferred) {
      reasons.push(`You chose ${v.cuisine}`);
    } else if (activeCrew && (crewNormCuisine?.[v.cuisine] ?? 0) > 0.25) {
      reasons.push(
        `Fits your ${activeCrew.name === "Solo" ? "Solo" : `@${activeCrew.name}`} ${v.cuisine} runs`
      );
    } else if (cuisineAff > 0.2) {
      reasons.push(`${v.cuisine} trends higher in your history`);
    }

    if (matchedDish && reasons.length < 2) {
      reasons.push(`Mentions ${matchedDish} from your visits`);
    }
    if (v.price && reasons.length < 2 && (maxPriceTier || priceAff > 0.2)) {
      reasons.push(maxPriceTier ? `Listed ${v.price} (limit ${maxPriceTier})` : `${v.price} is common in your history`);
    }

    if (
      activeCrew &&
      (crewNormSuburb?.[v.neighborhood] ?? 0) > 0.25 &&
      reasons.length < 2
    ) {
      reasons.push(
        `In ${v.neighborhood}, a favorite with ${activeCrew.name === "Solo" ? "solo visits" : `@${activeCrew.name}`}`
      );
    } else if (suburbAff > 0.2 && reasons.length < 2) {
      reasons.push(`${v.neighborhood} appears in your history`);
    }

    if (!excludeSaved && savedIds.has(v.id) && reasons.length < 2) {
      reasons.push("Already on your Want-to-Try list");
    }
    if (timeFit.reason && reasons.length < 2) {
      reasons.push(timeFit.reason);
    }
    if (creatorAff > 0 && bestCreator && reasons.length < 2) {
      reasons.push(`Curated by ${bestCreator}`);
    }
    if (v.deal && profile.prefersDeals && reasons.length < 2) {
      reasons.push(`Features a ${v.deal.badge}`);
    }
    if (reasons.length === 0) {
      reasons.push(
        profile.signalCount > 0
          ? `${v.neighborhood} · Bench ${bench}/100`
          : `${v.cuisine} · Bench ${bench}/100`
      );
    }

    scored.push({
      venue: v,
      matchPercent,
      score: Number(finalScore.toFixed(2)),
      reasons: reasons.slice(0, 2),
      cuisineKey: v.cuisine,
      openBoost
    });
  }

  scored.sort((a, b) => b.score - a.score || b.venue.citations - a.venue.citations);

  // Gentle diversity cap on top 6 slots so one cuisine doesn't monopolize every recommendation
  const picked: TasteRecommendation[] = [];
  const deferred: TasteRecommendation[] = [];
  const cuisineCounts = new Map<string, number>();

  for (const item of scored) {
    const used = cuisineCounts.get(item.cuisineKey) ?? 0;
    if (picked.length < 6 && used >= 2) {
      deferred.push({
        venue: item.venue,
        matchPercent: item.matchPercent,
        score: item.score,
        reasons: item.reasons
      });
      continue;
    }
    cuisineCounts.set(item.cuisineKey, used + 1);
    picked.push({
      venue: item.venue,
      matchPercent: item.matchPercent,
      score: item.score,
      reasons: item.reasons
    });
    if (picked.length >= limit) break;
  }

  for (const item of deferred) {
    if (picked.length >= limit) break;
    picked.push(item);
  }

  return picked;
}

export function tableDropToGroupMember(
  drop: TableMatchProfile
): GroupMemberPreference {
  return {
    id: `drop:${drop.id}`,
    label: drop.displayName || drop.handle || "Attendee",
    cuisines: drop.preferredCuisines,
    neighborhoods: drop.area ? [drop.area] : [],
    budgetTier: drop.budgetTier,
    dietary: drop.dietary
  };
}

export function recommendForGroup(input: {
  venues: Venue[];
  baseProfile: TasteProfile;
  groupMembers: GroupMemberPreference[];
  triedMap?: Record<string, TriedEntry>;
  dislikedIds?: Set<string>;
  benchScoreFn?: (v: Venue) => number;
  isOpenNowFn?: (v: Venue) => boolean;
  sydneyHour?: number;
  limit?: number;
}): GroupTasteRecommendation[] {
  const {
    venues,
    baseProfile,
    groupMembers,
    triedMap = {},
    dislikedIds,
    benchScoreFn,
    isOpenNowFn,
    sydneyHour,
    limit = 6
  } = input;

  const { norm: normCuisine } = normalizeMap(baseProfile.cuisines);
  const { norm: normSuburb } = normalizeMap(baseProfile.neighborhoods);
  const crewNorms = new Map<
    string,
    {
      cNorm: Record<string, number>;
      sNorm: Record<string, number>;
      pNorm: Record<string, number>;
    }
  >();
  for (const member of groupMembers) {
    if (!member.crewKey || crewNorms.has(member.crewKey)) continue;
    const crewProf = baseProfile.crewProfiles[member.crewKey];
    if (!crewProf) continue;
    crewNorms.set(member.crewKey, {
      cNorm: normalizeMap(crewProf.cuisines, 1.5).norm,
      sNorm: normalizeMap(crewProf.neighborhoods, 1.5).norm,
      pNorm: normalizeMap(crewProf.priceTiers, 1.5).norm
    });
  }
  const totalMembers = 1 + groupMembers.length;

  const scored: GroupTasteRecommendation[] = [];
  for (const v of venues) {
    if (
      v.tier === "hq" ||
      v.tier === "precinct" ||
      v.business_status === "CLOSED_PERMANENTLY"
    ) {
      continue;
    }
    if (dislikedIds?.has(v.id)) continue;

    const bench = benchScoreFn ? benchScoreFn(v) : defaultBenchScore(v);
    const isOpen = isOpenNowFn ? isOpenNowFn(v) : true;

    let satisfiesCount = 0;
    const youHit =
      baseProfile.signalCount === 0 ||
      (normCuisine[v.cuisine] ?? 0) >= 0 ||
      (normSuburb[v.neighborhood] ?? 0) > 0;
    if (youHit) satisfiesCount += 1;

    let memberAffinitySum = 0;
    const matchedLabels: string[] = [];

    for (const member of groupMembers) {
      let mScore = 0;
      let hardFail = false;

      if (member.dietary && normalizeDietaryKey(member.dietary)) {
        if (!venueMatchesDietaryLock(v, member.dietary)) {
          hardFail = true;
        }
      }

      if (member.budgetTier) {
        const cap = PRICE_TIER_RANK[member.budgetTier];
        if (
          cap &&
          !venueWithinPriceCeiling(v, member.budgetTier as PriceTierLock)
        ) {
          hardFail = true;
        }
      }

      const crewProf = member.crewKey
        ? baseProfile.crewProfiles[member.crewKey]
        : undefined;
      const crewNorm = member.crewKey ? crewNorms.get(member.crewKey) : undefined;
      if (crewNorm) {
        mScore += (crewNorm.cNorm[v.cuisine] ?? 0) * 0.65;
        mScore += (crewNorm.sNorm[v.neighborhood] ?? 0) * 0.35;
      }

      if (member.cuisines && member.cuisines.length > 0) {
        const hit = member.cuisines.some(
          (c) =>
            v.cuisine.toLowerCase().includes(c.toLowerCase()) ||
            c.toLowerCase().includes(v.cuisine.toLowerCase())
        );
        if (hit) mScore += 0.75;
      }

      if (member.neighborhoods && member.neighborhoods.length > 0) {
        const areaHit = member.neighborhoods.some(
          (a) =>
            v.neighborhood.toLowerCase().includes(a.toLowerCase()) ||
            a.toLowerCase().includes(v.neighborhood.toLowerCase())
        );
        if (areaHit) mScore += 0.45;
      }

      if (hardFail) {
        memberAffinitySum -= 0.9;
      } else {
        if (mScore > 0.15) {
          satisfiesCount += 1;
          matchedLabels.push(member.label);
        } else if (
          (!member.cuisines || member.cuisines.length === 0) &&
          !crewProf
        ) {
          satisfiesCount += 1;
        }
        memberAffinitySum += Math.min(1, mScore);
      }
    }

    const avgMemberAff =
      groupMembers.length > 0 ? memberAffinitySum / groupMembers.length : 0;
    const youAff =
      (normCuisine[v.cuisine] ?? 0) * 0.6 + (normSuburb[v.neighborhood] ?? 0) * 0.4;
    const unvisitedNudge = triedMap[v.id] ? -4 : 3;
    const timeBoost =
      typeof sydneyHour === "number" && Number.isFinite(sydneyHour)
        ? getTimeOfDayFit(v, sydneyHour).boost * 8
        : 0;

    const consensusRatio = satisfiesCount / Math.max(1, totalMembers);
    const matchPercent = Math.max(
      50,
      Math.min(
        99,
        Math.round(
          42 +
            consensusRatio * 34 +
            Math.max(-0.4, avgMemberAff) * 14 +
            Math.max(-0.3, youAff) * 8 +
            (bench / 100) * 10
        )
      )
    );
    const finalScore =
      matchPercent + (isOpen ? 3 : 0) + unvisitedNudge + timeBoost;

    const reasons: string[] = [];
    if (matchedLabels.length > 0) {
      reasons.push(
        `Matches ${matchedLabels.slice(0, 2).join(" & ")} (${v.cuisine})`
      );
    } else {
      reasons.push(
        `Consensus ${v.cuisine} pick (${satisfiesCount}/${totalMembers} match)`
      );
    }
    if ((normCuisine[v.cuisine] ?? 0) > 0.2) {
      reasons.push(`Aligns with your ${v.cuisine} taste`);
    } else {
      reasons.push(`${bench}/100 Bench · ${v.neighborhood}`);
    }

    scored.push({
      venue: v,
      matchPercent,
      score: Number(finalScore.toFixed(2)),
      satisfiesCount,
      totalMembers,
      reasons: reasons.slice(0, 2)
    });
  }

  return scored
    .sort(
      (a, b) =>
        b.satisfiesCount - a.satisfiesCount ||
        b.score - a.score ||
        b.venue.citations - a.venue.citations
    )
    .slice(0, limit);
}

export function findSimilarVenues(
  targetVenue: Venue,
  venues: Venue[],
  benchScoreFn?: (v: Venue) => number,
  limit = 3
): Array<{ venue: Venue; reason: string }> {
  const targetCreators = new Set(venueCreators(targetVenue));
  const targetTags = new Set(targetVenue.dietary_tags ?? []);
  const scored: Array<{ venue: Venue; score: number; reason: string }> = [];

  for (const v of venues) {
    if (
      v.id === targetVenue.id ||
      v.tier === "hq" ||
      v.tier === "precinct" ||
      v.business_status === "CLOSED_PERMANENTLY"
    ) {
      continue;
    }
    let sim = 0;
    const overlaps: string[] = [];

    if (v.cuisine === targetVenue.cuisine) {
      sim += 45;
      overlaps.push(`Same ${v.cuisine}`);
    }
    if (v.neighborhood === targetVenue.neighborhood) {
      sim += 25;
      overlaps.push(v.neighborhood);
    }
    if (v.price && targetVenue.price && v.price === targetVenue.price) {
      sim += 10;
    }
    const creatorHits = venueCreators(v).filter((c) => targetCreators.has(c)).length;
    if (creatorHits > 0) {
      sim += Math.min(24, creatorHits * 15);
      if (overlaps.length < 2) overlaps.push("Shared curators");
    }
    const tagHits = (v.dietary_tags ?? []).filter((t) => targetTags.has(t)).length;
    if (tagHits > 0) {
      sim += Math.min(12, tagHits * 6);
    }

    if (sim === 0) continue;
    const bench = benchScoreFn ? benchScoreFn(v) : defaultBenchScore(v);
    scored.push({
      venue: v,
      score: sim + bench * 0.2,
      reason: overlaps.slice(0, 2).join(" · ") || v.neighborhood
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ venue, reason }) => ({ venue, reason }));
}
