import { computeBench } from "./bench";
import { CITY_CONFIGS, type CitySlug } from "./cities";
import { getSydneyOpenStatus } from "./hours";
import { checkCalendarConflict, type CalendarBusyEvent } from "./ics";
import type {
  DropMealType,
  DropWindowSpec,
  MatchedTable,
  MatchedTableMember,
  MatchedTableStatus,
  MatchingRunResult,
  MeetupItem,
  PairCompatibility,
  SecretRevealReason,
  SeatRsvpStatus,
  TableMatchProfile,
  TableMatchState,
  Venue,
  VenueRecommendation,
  WaitingPoolEntry
} from "./types";

export const SYDNEY_AREAS = [
  "Darling Harbour / ICC Sydney",
  "CBD / Barangaroo / Circular Quay",
  "Haymarket / Chinatown / Ultimo",
  "Surry Hills / Darlinghurst",
  "Pyrmont / Glebe",
  "Newtown / Marrickville / Inner West",
  "Bondi / Coogee / Eastern Suburbs"
] as const;

export const LOOKING_FOR_OPTIONS = [
  "Casual research chat (no pitch decks)",
  "Founders, AI infra & engineering",
  "Foodie deep-dive (split the best dishes)",
  "Solo traveller friendly table",
  "Post-poster late-night bite & drinks",
  "Quiet 1-on-1 specialty coffee"
] as const;

export const NEURIPS_RESEARCH_TRACKS = [
  "Any / Open",
  "RL & Agents",
  "LLM Safety & Alignment",
  "Multimodal & Vision",
  "AI Systems & Infra",
  "Theory & Optimization",
  "Founders & Applied AI",
  "Bio & Science AI"
] as const;

export const DROP_WINDOWS = [
  "Mon Dec 7 · 8:00 AM Coffee Drop",
  "Mon Dec 7 · 7:00 PM Dinner Drop",
  "Tue Dec 8 · 12:30 PM Lunch Drop",
  "Tue Dec 8 · 7:00 PM Dinner Drop",
  "Wed Dec 9 · 12:30 PM Lunch Drop",
  "Wed Dec 9 · 7:00 PM Dinner Drop",
  "Thu Dec 10 · 7:30 PM Late Dinner Drop",
  "Fri Dec 11 · 5:30 PM First Table 50% Drop",
  "Sat Dec 12 · 10:00 AM Post-NeurIPS Brunch Drop"
] as const;

export interface AreaMeta {
  shortLabel: string;
  center: { lat: number; lng: number };
  keywords: string[];
  adjacentAreas: string[];
}

export const AREA_META: Record<string, AreaMeta> = {
  "Darling Harbour / ICC Sydney": {
    shortLabel: "Darling Harbour",
    center: { lat: -33.8752, lng: 151.1997 },
    keywords: ["darling harbour", "darling square", "icc", "cockle bay", "barangaroo"],
    adjacentAreas: [
      "Haymarket / Chinatown / Ultimo",
      "CBD / Barangaroo / Circular Quay",
      "Pyrmont / Glebe"
    ]
  },
  "CBD / Barangaroo / Circular Quay": {
    shortLabel: "CBD & Barangaroo",
    center: { lat: -33.8665, lng: 151.2065 },
    keywords: ["cbd", "barangaroo", "circular quay", "wynyard", "martin place", "the rocks", "dawes point"],
    adjacentAreas: [
      "Darling Harbour / ICC Sydney",
      "Haymarket / Chinatown / Ultimo",
      "Surry Hills / Darlinghurst",
      "Pyrmont / Glebe"
    ]
  },
  "Haymarket / Chinatown / Ultimo": {
    shortLabel: "Haymarket / Chinatown",
    center: { lat: -33.8792, lng: 151.2043 },
    keywords: ["haymarket", "chinatown", "ultimo", "darling square", "thai town", "regent place"],
    adjacentAreas: [
      "Darling Harbour / ICC Sydney",
      "CBD / Barangaroo / Circular Quay",
      "Surry Hills / Darlinghurst",
      "Pyrmont / Glebe"
    ]
  },
  "Surry Hills / Darlinghurst": {
    shortLabel: "Surry Hills",
    center: { lat: -33.8832, lng: 151.2135 },
    keywords: ["surry hills", "darlinghurst", "potts point", "paddington", "chippendale"],
    adjacentAreas: [
      "CBD / Barangaroo / Circular Quay",
      "Haymarket / Chinatown / Ultimo",
      "Newtown / Marrickville / Inner West"
    ]
  },
  "Pyrmont / Glebe": {
    shortLabel: "Pyrmont / Glebe",
    center: { lat: -33.8725, lng: 151.1912 },
    keywords: ["pyrmont", "glebe", "blackwattle bay", "stanmore"],
    adjacentAreas: [
      "Darling Harbour / ICC Sydney",
      "Haymarket / Chinatown / Ultimo",
      "CBD / Barangaroo / Circular Quay",
      "Newtown / Marrickville / Inner West"
    ]
  },
  "Newtown / Marrickville / Inner West": {
    shortLabel: "Inner West",
    center: { lat: -33.8981, lng: 151.1782 },
    keywords: ["newtown", "marrickville", "chippendale", "stanmore", "alexandria", "strathfield"],
    adjacentAreas: [
      "Pyrmont / Glebe",
      "Surry Hills / Darlinghurst"
    ]
  },
  "Bondi / Coogee / Eastern Suburbs": {
    shortLabel: "Eastern Suburbs",
    center: { lat: -33.8908, lng: 151.2743 },
    keywords: ["bondi", "north bondi", "coogee", "paddington", "woolloomooloo"],
    adjacentAreas: ["Surry Hills / Darlinghurst"]
  }
};

function makeDropSpec(
  timeWindow: string,
  startsAtIso: string,
  dateGroup: string,
  timeLabel: string,
  mealType: DropMealType,
  durationMinutes: number,
  firstTablePreferred = false
): DropWindowSpec {
  const startsAtMs = Date.parse(startsAtIso);
  const revealAtMs = startsAtMs - 2 * 60 * 60 * 1000;
  return {
    timeWindow,
    startsAtIso,
    startsAtMs,
    revealAtIso: new Date(revealAtMs).toISOString(),
    revealAtMs,
    dateGroup,
    timeLabel,
    mealType,
    durationMinutes,
    firstTablePreferred
  };
}

export const DROP_WINDOW_SPECS: Record<string, DropWindowSpec> = {
  "Mon Dec 7 · 8:00 AM Coffee Drop": makeDropSpec(
    "Mon Dec 7 · 8:00 AM Coffee Drop",
    "2026-12-07T08:00:00+11:00",
    "Mon, Dec 7",
    "8:00 AM",
    "coffee",
    60
  ),
  "Mon Dec 7 · 7:00 PM Dinner Drop": makeDropSpec(
    "Mon Dec 7 · 7:00 PM Dinner Drop",
    "2026-12-07T19:00:00+11:00",
    "Mon, Dec 7",
    "7:00 PM",
    "dinner",
    120
  ),
  "Tue Dec 8 · 12:30 PM Lunch Drop": makeDropSpec(
    "Tue Dec 8 · 12:30 PM Lunch Drop",
    "2026-12-08T12:30:00+11:00",
    "Tue, Dec 8",
    "12:30 PM",
    "lunch",
    90
  ),
  "Tue Dec 8 · 7:00 PM Dinner Drop": makeDropSpec(
    "Tue Dec 8 · 7:00 PM Dinner Drop",
    "2026-12-08T19:00:00+11:00",
    "Tue, Dec 8",
    "7:00 PM",
    "dinner",
    120
  ),
  "Wed Dec 9 · 12:30 PM Lunch Drop": makeDropSpec(
    "Wed Dec 9 · 12:30 PM Lunch Drop",
    "2026-12-09T12:30:00+11:00",
    "Wed, Dec 9",
    "12:30 PM",
    "lunch",
    90
  ),
  "Wed Dec 9 · 7:00 PM Dinner Drop": makeDropSpec(
    "Wed Dec 9 · 7:00 PM Dinner Drop",
    "2026-12-09T19:00:00+11:00",
    "Wed, Dec 9",
    "7:00 PM",
    "dinner",
    120
  ),
  "Thu Dec 10 · 7:30 PM Late Dinner Drop": makeDropSpec(
    "Thu Dec 10 · 7:30 PM Late Dinner Drop",
    "2026-12-10T19:30:00+11:00",
    "Thu, Dec 10",
    "7:30 PM",
    "dinner",
    120
  ),
  "Fri Dec 11 · 5:30 PM First Table 50% Drop": makeDropSpec(
    "Fri Dec 11 · 5:30 PM First Table 50% Drop",
    "2026-12-11T17:30:00+11:00",
    "Fri, Dec 11",
    "5:30 PM",
    "dinner",
    120,
    true
  ),
  "Sat Dec 12 · 10:00 AM Post-NeurIPS Brunch Drop": makeDropSpec(
    "Sat Dec 12 · 10:00 AM Post-NeurIPS Brunch Drop",
    "2026-12-12T10:00:00+11:00",
    "Sat, Dec 12",
    "10:00 AM",
    "brunch",
    90
  )
};

export const MIN_PAIR_SCORE = 55;

const COMPLEMENTARY_VIBE_PAIRS = new Set<string>([
  "Casual research chat (no pitch decks)::Solo traveller friendly table",
  "Casual research chat (no pitch decks)::Founders, AI infra & engineering",
  "Casual research chat (no pitch decks)::Quiet 1-on-1 specialty coffee",
  "Foodie deep-dive (split the best dishes)::Post-poster late-night bite & drinks",
  "Foodie deep-dive (split the best dishes)::Solo traveller friendly table",
  "Post-poster late-night bite & drinks::Solo traveller friendly table"
]);

function areVibesComplementary(a: string, b: string): boolean {
  return (
    COMPLEMENTARY_VIBE_PAIRS.has(`${a}::${b}`) ||
    COMPLEMENTARY_VIBE_PAIRS.has(`${b}::${a}`)
  );
}

export function parseDropWindow(timeWindow: string): DropWindowSpec {
  const known = DROP_WINDOW_SPECS[timeWindow];
  if (known) return known;

  const lower = timeWindow.toLowerCase();
  const mealType: DropMealType = lower.includes("coffee")
    ? "coffee"
    : lower.includes("brunch")
      ? "brunch"
      : lower.includes("lunch")
        ? "lunch"
        : "dinner";
  const durationMinutes = mealType === "coffee" ? 60 : mealType === "lunch" || mealType === "brunch" ? 90 : 120;
  const fallbackIso = "2026-12-08T19:00:00+11:00";
  return makeDropSpec(
    timeWindow,
    fallbackIso,
    timeWindow.split("·")[0]?.trim() || "NeurIPS Week",
    timeWindow.split("·")[1]?.trim() || "7:00 PM",
    mealType,
    durationMinutes,
    lower.includes("first table")
  );
}

function budgetLevel(tier: string | undefined): number {
  if (!tier) return 2;
  const trimmed = tier.trim();
  if (trimmed === "$") return 1;
  if (trimmed === "$$") return 2;
  if (trimmed === "$$$") return 3;
  if (trimmed === "$$$$") return 4;
  return 2;
}

function haversineKm(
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

function formatCityRevealTime(ms: number, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-AU", {
      timeZone,
      weekday: "short",
      hour: "numeric",
      minute: "2-digit"
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

function getCityShortTzLabel(ms: number, timeZone: string): string {
  try {
    return (
      new Intl.DateTimeFormat("en-AU", {
        timeZone,
        timeZoneName: "short"
      })
        .formatToParts(new Date(ms))
        .find((p) => p.type === "timeZoneName")?.value || "AEDT"
    );
  } catch {
    return "AEDT";
  }
}

export function formatCountdownLabel(
  revealAtMs: number,
  nowMs: number,
  city: CitySlug = "sydney"
): string {
  const diffMs = revealAtMs - nowMs;
  if (diffMs <= 0) {
    return "Secret table unlocked";
  }
  const timeZone = CITY_CONFIGS[city].timezone;
  const totalMinutes = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const timeStr = formatCityRevealTime(revealAtMs, timeZone);
  const tzLabel = getCityShortTzLabel(revealAtMs, timeZone);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `Reveals in ${days}d ${remHours}h · ${timeStr} ${tzLabel}`;
  }
  if (hours > 0) {
    return `Reveals in ${hours}h ${mins}m · ${timeStr} ${tzLabel}`;
  }
  return `Reveals in ${mins}m · ${timeStr} ${tzLabel}`;
}

export function scorePairCompatibility(
  a: TableMatchProfile,
  b: TableMatchProfile
): PairCompatibility {
  if (a.id === b.id) {
    return {
      compatible: false,
      score: 0,
      hardBlocker: "Same attendee",
      reasons: [],
      warnings: ["Cannot match an attendee with themselves"]
    };
  }
  if (a.timeWindow !== b.timeWindow) {
    return {
      compatible: false,
      score: 0,
      hardBlocker: "Different drop time slot",
      reasons: [],
      warnings: [`Different slots (${a.timeWindow} vs ${b.timeWindow})`]
    };
  }
  const bA = budgetLevel(a.budgetTier);
  const bB = budgetLevel(b.budgetTier);
  if (Math.abs(bA - bB) >= 2) {
    return {
      compatible: false,
      score: 0,
      hardBlocker: `Budget mismatch (${a.budgetTier} vs ${b.budgetTier})`,
      reasons: [],
      warnings: [`Budget gap too wide (${a.budgetTier} vs ${b.budgetTier})`]
    };
  }
  if ((a.groupSize === 2) !== (b.groupSize === 2)) {
    return {
      compatible: false,
      score: 0,
      hardBlocker: "1-on-1 vs group table preference",
      reasons: [],
      warnings: ["1-on-1 seekers are isolated from group tables"]
    };
  }

  let score = 25;
  const reasons: string[] = [];
  const warnings: string[] = [];

  // 1. Area match (max +25)
  const metaA = AREA_META[a.area];
  if (a.area === b.area) {
    score += 25;
    reasons.push(`Same area (${metaA?.shortLabel || a.area})`);
  } else if (metaA?.adjacentAreas.includes(b.area)) {
    score += 14;
    reasons.push("Adjacent dining precincts");
  } else {
    score += 4;
    warnings.push("Different Sydney neighborhoods");
  }

  // 2. Shared cuisines (max +20)
  const sharedCuisines = a.preferredCuisines.filter((c) =>
    b.preferredCuisines.includes(c)
  );
  if (sharedCuisines.length >= 2) {
    score += 20;
    reasons.push(`${sharedCuisines.length} shared cuisines`);
  } else if (sharedCuisines.length === 1) {
    score += 14;
    reasons.push(`Shared craving: ${sharedCuisines[0]}`);
  } else {
    warnings.push("No overlapping cuisine picks");
  }

  // 3. Vibe / Looking for (max +15)
  if (a.lookingFor === b.lookingFor) {
    score += 15;
    reasons.push("Exact table vibe match");
  } else if (areVibesComplementary(a.lookingFor, b.lookingFor)) {
    score += 9;
    reasons.push("Complementary table vibe");
  } else {
    score += 4;
  }

  // 4. Budget (max +8)
  if (bA === bB) {
    score += 8;
    reasons.push(`Same budget (${a.budgetTier})`);
  } else {
    score += 3;
    warnings.push(`Adjacent budget (${a.budgetTier} vs ${b.budgetTier})`);
  }

  // 5. Dietary compatibility (max +5)
  const dA = a.dietary || "No restrictions";
  const dB = b.dietary || "No restrictions";
  if (dA === dB || dA === "No restrictions" || dB === "No restrictions") {
    score += 5;
    if (dA !== "No restrictions" && dA === dB) {
      reasons.push(`Shared dietary: ${dA}`);
    }
  } else if (
    (dA === "Vegan" && dB === "Vegetarian") ||
    (dA === "Vegetarian" && dB === "Vegan")
  ) {
    score += 4;
    reasons.push("Plant-based compatible");
  } else {
    score += 2;
    warnings.push(`Dual dietary constraints (${dA} + ${dB})`);
  }

  // 6. First Table preference (max +2)
  if (a.firstTableOptIn && b.firstTableOptIn) {
    score += 2;
    reasons.push("Both keen on 50% First Table");
  } else if (!a.firstTableOptIn && !b.firstTableOptIn) {
    score += 1;
  }

  // 7. Shared NeurIPS Research Track bonus (max +6)
  const trackA = (a.researchTrack || a.socials?.researchTrack || "").trim();
  const trackB = (b.researchTrack || b.socials?.researchTrack || "").trim();
  if (
    trackA &&
    trackB &&
    trackA !== "Any / Open" &&
    trackB !== "Any / Open" &&
    trackA.toLowerCase() === trackB.toLowerCase()
  ) {
    score += 6;
    reasons.push(`Shared track: ${trackA}`);
  }

  const clamped = Math.max(0, Math.min(99, score));
  const compatible = clamped >= MIN_PAIR_SCORE;
  if (!compatible) {
    warnings.push(`Score ${clamped}% below ${MIN_PAIR_SCORE}% match threshold`);
  }

  return {
    compatible,
    score: clamped,
    reasons,
    warnings
  };
}

function getConsensusArea(members: TableMatchProfile[]): string {
  const counts = new Map<string, number>();
  for (const m of members) {
    counts.set(m.area, (counts.get(m.area) || 0) + 1);
  }
  let best = members[0]?.area || SYDNEY_AREAS[0];
  let bestCount = -1;
  for (const [area, cnt] of counts.entries()) {
    if (cnt > bestCount) {
      best = area;
      bestCount = cnt;
    }
  }
  return best;
}

function getSharedCuisines(members: TableMatchProfile[]): string[] {
  const counts = new Map<string, number>();
  for (const m of members) {
    for (const c of new Set(m.preferredCuisines)) {
      counts.set(c, (counts.get(c) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([c]) => c);
}

function mealTypeFit(cuisine: string, mealType: DropMealType): { delta: number; note?: string } {
  const isMorningCuisine =
    cuisine === "Coffee & Brunch" || cuisine === "Bakery & Croissants";
  const isDessert = cuisine === "Gelato & Desserts";
  const isBar = cuisine === "Pubs & Wine Bars";
  const isSteak = cuisine === "Steakhouse & Grill";

  if (mealType === "coffee" || mealType === "brunch") {
    if (isMorningCuisine) return { delta: 5, note: "Ideal morning/brunch spot" };
    if (isSteak || isBar) return { delta: -25, note: "Evening venue for morning slot" };
    return { delta: -8 };
  }
  if (mealType === "lunch") {
    if (!isDessert && !isBar) return { delta: 5 };
    return { delta: -12 };
  }
  // Dinner
  if (isMorningCuisine || isDessert) {
    return { delta: -20, note: "Daytime cafe/dessert spot for dinner slot" };
  }
  return { delta: 5 };
}

const NON_DINING_CATEGORIES = new Set([
  "Beaches & Ocean Pools",
  "Walks & Sights"
]);

export function pickVenuesForGroup(
  members: TableMatchProfile[],
  timeWindow: string,
  venues: Venue[],
  limit = 3
): VenueRecommendation[] {
  const spec = parseDropWindow(timeWindow);
  const slotDate = new Date(spec.startsAtMs);
  const consensusArea = getConsensusArea(members);
  const areaMeta = AREA_META[consensusArea] || AREA_META[SYDNEY_AREAS[0]];

  const cuisineCounts = new Map<string, number>();
  for (const m of members) {
    for (const c of new Set(m.preferredCuisines)) {
      cuisineCounts.set(c, (cuisineCounts.get(c) || 0) + 1);
    }
  }

  const restrictions = Array.from(
    new Set(
      members
        .map((m) => m.dietary)
        .filter((d) => d && d !== "No restrictions")
    )
  );
  const hasVeg =
    restrictions.includes("Vegetarian") || restrictions.includes("Vegan");
  const hasHalal = restrictions.includes("Halal-friendly");
  const hasGlutenFree = restrictions.includes("Gluten-free");

  const minBudgetTier =
    members.length > 0
      ? Math.min(...members.map((m) => budgetLevel(m.budgetTier)))
      : 2;

  const ftVotes = members.filter((m) => m.firstTableOptIn).length;
  const firstTableEligible =
    members.length <= 4 &&
    (ftVotes > members.length / 2 || spec.firstTablePreferred);

  const candidates = venues.filter(
    (v) =>
      v.tier !== "hq" &&
      v.tier !== "precinct" &&
      !NON_DINING_CATEGORIES.has(v.category) &&
      !NON_DINING_CATEGORIES.has(v.cuisine) &&
      v.business_status !== "CLOSED_PERMANENTLY" &&
      v.business_status !== "CLOSED_TEMPORARILY"
  );

  const scored: VenueRecommendation[] = candidates.map((venue) => {
    let fitScore = 0;
    const reasons: string[] = [];
    const warnings: string[] = [];

    // 1. Opening hours at drop time & meal type
    const openStatus = getSydneyOpenStatus(venue, slotDate);
    if (openStatus.isOpenNow) {
      fitScore += 25;
      reasons.push(`Open at ${spec.timeLabel}`);
    } else {
      fitScore -= 40;
      warnings.push(`Likely closed at ${spec.timeLabel} (${openStatus.label})`);
    }
    const mt = mealTypeFit(venue.cuisine, spec.mealType);
    fitScore += mt.delta;
    if (mt.note && mt.delta < 0) warnings.push(mt.note);

    // 2. Cuisine consensus
    const cCount = cuisineCounts.get(venue.cuisine) || 0;
    if (cCount >= 2) {
      fitScore += 25;
      reasons.push(`Top group pick: ${venue.cuisine}`);
    } else if (cCount === 1) {
      fitScore += 15;
      reasons.push(`Matches ${venue.cuisine}`);
    }

    // 3. Area proximity
    const hoodLower = `${venue.neighborhood} ${venue.address}`.toLowerCase();
    const distKm = haversineKm(
      areaMeta.center.lat,
      areaMeta.center.lng,
      venue.lat,
      venue.lng
    );
    const inArea =
      areaMeta.keywords.some((kw) => hoodLower.includes(kw)) || distKm <= 1.2;
    const isAdjacent =
      !inArea &&
      (areaMeta.adjacentAreas.some((adj) =>
        (AREA_META[adj]?.keywords || []).some((kw) => hoodLower.includes(kw))
      ) ||
        distKm <= 2.5);

    if (inArea) {
      fitScore += 20;
      reasons.push(`Right in ${areaMeta.shortLabel}`);
    } else if (isAdjacent) {
      fitScore += 12;
      reasons.push(`Short walk/tram from ${areaMeta.shortLabel}`);
    } else {
      fitScore += 4;
      warnings.push(`Further afield (${venue.neighborhood})`);
    }

    // 4. Dietary safety across every member
    let dietarySafe = true;
    const hay = `${venue.name} ${venue.tips} ${venue.pros.join(" ")}`.toLowerCase();

    if (hasVeg) {
      if (venue.dietary_tags.includes("vegetarian")) {
        fitScore += 20;
        reasons.push("Vegetarian/plant-friendly menu");
      } else if (
        venue.cuisine === "Steakhouse & Grill" ||
        venue.cuisine === "Seafood & Oysters"
      ) {
        fitScore -= 35;
        dietarySafe = false;
        warnings.push("Steak/seafood focus without vegetarian tag");
      } else {
        fitScore -= 15;
        dietarySafe = false;
        warnings.push("Vegetarian options unverified");
      }
    }

    if (hasHalal) {
      if (venue.dietary_tags.includes("halal_friendly")) {
        fitScore += 20;
        reasons.push("Verified Halal-friendly");
      } else if (/\b(pork|bacon|ham|prosciutto|char siu|lard)\b/.test(hay)) {
        fitScore -= 25;
        dietarySafe = false;
        warnings.push("Pork items noted — avoid for Halal-friendly");
      } else {
        fitScore -= 12;
        dietarySafe = false;
        warnings.push("Halal status unverified");
      }
    }

    if (hasGlutenFree) {
      if (venue.dietary_tags.includes("gluten_free")) {
        fitScore += 15;
        reasons.push("Gluten-free friendly");
      } else {
        fitScore -= 10;
        dietarySafe = false;
        warnings.push("Gluten-free options unverified");
      }
    }

    // 5. Conservative budget fit
    const vTier = budgetLevel(venue.price);
    const diff = vTier - minBudgetTier;
    const hasFirstTable = Boolean(venue.deal?.platforms.includes("first_table"));
    const hasEatClub = Boolean(venue.deal?.platforms.includes("eatclub"));

    if (diff === 0) {
      fitScore += 15;
      reasons.push(`Matches ${venue.price || "$$"} budget`);
    } else if (diff < 0) {
      fitScore += 12;
      reasons.push("Budget-friendly option");
    } else if (diff === 1) {
      if (firstTableEligible && hasFirstTable) {
        fitScore += 12;
        reasons.push("50% First Table brings price into budget");
      } else {
        fitScore += 2;
        warnings.push(`Slightly pricier (${venue.price || "$$"})`);
      }
    } else {
      fitScore -= 25;
      warnings.push(`Above group budget (${venue.price || "$$$"})`);
    }

    // 6. Deal & Group Size bonus
    if (firstTableEligible) {
      if (hasFirstTable) {
        fitScore += 15;
        reasons.push(venue.deal?.badge || "50% Off First Table partner");
      } else if (hasEatClub) {
        fitScore += 12;
        reasons.push(venue.deal?.badge || "EatClub discount partner");
      }
    } else if (members.some((m) => m.firstTableOptIn) && venue.deal) {
      fitScore += 6;
      reasons.push(venue.deal.badge);
    }

    if (members.length >= 6) {
      if (venue.dietary_tags.includes("groups_6_plus")) {
        fitScore += 8;
        reasons.push("Great for 6+ group tables");
      }
    }

    // 7. Shared wishlist boost & avoid already-tried venues
    const savedByNames = members
      .filter((m) => Array.isArray(m.savedVenueIds) && m.savedVenueIds.includes(venue.id))
      .map((m) => m.displayName.split(/\s+/)[0] || m.displayName);
    const triedByCount = members.filter(
      (m) => Array.isArray(m.triedVenueIds) && m.triedVenueIds.includes(venue.id)
    ).length;

    if (savedByNames.length >= 2) {
      fitScore += 18;
      reasons.push(`Saved by ${savedByNames.length} diners`);
    } else if (savedByNames.length === 1) {
      fitScore += 8;
      reasons.push(`On ${savedByNames[0]}'s wishlist`);
    }

    if (members.length > 0 && triedByCount === members.length) {
      fitScore -= 22;
      warnings.push("Everyone at this table has already tried it");
    } else if (members.length > 0 && triedByCount > members.length / 2) {
      fitScore -= 10;
      warnings.push(`${triedByCount}/${members.length} diners already tried it`);
    }

    // 8. Quality tie-breaker
    const benchScore = computeBench(venue).score;
    fitScore += Math.round(benchScore / 10);

    return {
      venue,
      fitScore,
      benchScore,
      openAtSlot: openStatus.isOpenNow,
      openLabel: openStatus.label,
      dietarySafe,
      reasons: reasons.slice(0, 4),
      warnings: warnings.slice(0, 3),
      savedByNames: savedByNames.length > 0 ? savedByNames : undefined,
      triedByCount: triedByCount > 0 ? triedByCount : undefined
    };
  });

  scored.sort(
    (a, b) =>
      b.fitScore - a.fitScore ||
      b.benchScore - a.benchScore ||
      a.venue.id.localeCompare(b.venue.id)
  );

  return scored.slice(0, limit);
}

function getTargetSeatsForSeed(
  seed: TableMatchProfile,
  spec: DropWindowSpec
): { targetSeats: number; firstTableCapped: boolean } {
  if (seed.groupSize === 2) {
    return { targetSeats: 2, firstTableCapped: false };
  }
  const firstTableCapped = seed.firstTableOptIn || spec.firstTablePreferred;
  if (firstTableCapped) {
    return { targetSeats: Math.min(4, Math.max(2, seed.groupSize)), firstTableCapped: true };
  }
  if (seed.groupSize >= 6) {
    return { targetSeats: 6, firstTableCapped: false };
  }
  return { targetSeats: 4, firstTableCapped: false };
}

export function generateIcebreakers(
  lookingFor: string,
  sharedCuisines: string[],
  venueName?: string
): string[] {
  const cuisineHook = sharedCuisines[0] || "Sydney dining";
  const spotHook = venueName
    ? `at ${venueName}`
    : "at tonight's secret spot";

  const vibePrompt = lookingFor.includes("Founders")
    ? "What AI stack or product bottleneck has surprised you most in 2026?"
    : lookingFor.includes("Foodie")
      ? `If we only order 3 dishes to split ${spotHook}, which ${cuisineHook} classic is non-negotiable?`
      : lookingFor.includes("Post-poster")
        ? "What was the single most unexpected poster or demo you saw today at ICC?"
        : lookingFor.includes("coffee")
          ? "What paper or workshop are you heading to right after this coffee?"
          : "What brought you to NeurIPS Sydney this week, and what are you building or researching outside your main track?";

  return [
    vibePrompt,
    `Best cheap eat, bakery, or coffee spot you have discovered in Sydney so far?`,
    `If we split the bill cleanly and try ${cuisineHook} ${spotHook}, what is your ideal non-conference topic for tonight?`
  ];
}

export function formatTableShareSummary(table: MatchedTable): string {
  const venueLine = table.isRevealed && table.selectedVenue
    ? `${table.selectedVenue.venue.name} (${table.selectedVenue.venue.address})`
    : `Secret table in ${AREA_META[table.consensusArea]?.shortLabel || table.consensusArea} (reveals 2h prior)`;
  const roster = table.members
    .map((m) => {
      const tag = m.profile.socials?.affiliation || m.profile.socials?.xHandle;
      return `${m.profile.displayName}${tag ? ` [${tag}]` : ""} (${m.rsvpStatus === "confirmed" ? "Confirmed" : "Pending"})`;
    })
    .join(", ");
  return [
    `wheres.good NeurIPS Table · ${table.timeWindow}`,
    `Spot: ${venueLine}`,
    `Seats: ${table.members.length}/${table.targetSeats} · Budget: ${table.budgetLabel}${table.firstTableApplied ? " · First Table 50% Off" : ""}`,
    `Diners: ${roster}`,
    table.captainHandle ? `Table Captain: ${table.captainHandle}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
}

function toIcsUtcStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}` +
    `${pad(d.getUTCMonth() + 1)}` +
    `${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}` +
    `${pad(d.getUTCMinutes())}` +
    `${pad(d.getUTCSeconds())}Z`
  );
}

export function generateTableIcs(table: MatchedTable): string {
  const startMs = table.slot.startsAtMs;
  const endMs = startMs + table.slot.durationMinutes * 60 * 1000;
  const venue = table.selectedVenue?.venue;
  const title =
    table.isRevealed && venue
      ? `NeurIPS Table: ${venue.name}`
      : `NeurIPS Table Drop (${AREA_META[table.consensusArea]?.shortLabel || table.consensusArea})`;
  const location =
    table.isRevealed && venue
      ? `${venue.name}, ${venue.address}`
      : `${table.consensusArea}, Sydney NSW`;
  const desc = [
    `wheres.good NeurIPS 2026 Sydney Table (${table.members.length}/${table.targetSeats} seats)`,
    `Diners: ${table.members.map((m) => m.profile.displayName).join(", ")}`,
    table.captainHandle ? `Captain: ${table.captainHandle}` : ""
  ]
    .filter(Boolean)
    .join("\\n");

  const cleanIcsText = (raw: string) =>
    raw.replace(/[\r\n]+/g, " ").replace(/,/g, "\\,");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//wheres.good//NeurIPS 2026 Sydney//EN",
    "BEGIN:VEVENT",
    `UID:${table.matchKey.replace(/[^a-zA-Z0-9_-]/g, "-")}@wheres.good`,
    `DTSTAMP:${toIcsUtcStamp(startMs)}`,
    `DTSTART:${toIcsUtcStamp(startMs)}`,
    `DTEND:${toIcsUtcStamp(endMs)}`,
    `SUMMARY:${cleanIcsText(title)}`,
    `LOCATION:${cleanIcsText(location)}`,
    `DESCRIPTION:${cleanIcsText(desc)}`,
    "END:VEVENT",
    "END:VCALENDAR"
  ].join("\r\n");
}

export function buildMeetupFromTable(table: MatchedTable): MeetupItem {
  const venue = table.selectedVenue?.venue;
  const canRevealVenue = Boolean(venue && (table.isRevealed || table.bookingStatus === "booked"));
  const areaLabel = AREA_META[table.consensusArea]?.shortLabel || table.consensusArea;
  const captainMember =
    table.members.find((m) => m.profile.handle === table.captainHandle) ||
    table.members[0];

  const bookingMode: MeetupItem["bookingMode"] = table.firstTableApplied
    ? "host_first_table"
    : venue?.deal?.platforms.includes("eatclub")
      ? "host_eatclub"
      : "standard";

  return {
    id: `drop-meetup-${table.matchKey.replace(/[^a-zA-Z0-9_-]/g, "-")}`,
    title: canRevealVenue && venue
      ? `NeurIPS Drop Table at ${venue.name} (${table.openSeats > 0 ? `${table.openSeats} open seat${table.openSeats > 1 ? "s" : ""}` : "Full Table"})`
      : `NeurIPS ${areaLabel} Table (${table.openSeats > 0 ? `${table.openSeats} open seat${table.openSeats > 1 ? "s" : ""}` : "Matched Group"})`,
    venueId: canRevealVenue && venue ? venue.id : undefined,
    venueName: canRevealVenue && venue ? venue.name : `Secret ${areaLabel} Spot`,
    neighborhood: canRevealVenue && venue ? venue.neighborhood : areaLabel,
    startsAtIso: table.slot.startsAtIso,
    dateGroup: table.slot.dateGroup,
    timeLabel: table.slot.timeLabel,
    hostName: captainMember?.profile.displayName || "Table Captain",
    hostHandle: captainMember?.profile.handle,
    seatsTotal: table.targetSeats,
    rsvpCount: Math.max(1, table.members.length),
    interestedCount: 0,
    bookingMode,
    dealNote: table.firstTableApplied
      ? "Matched for a 50% off First Table (up to 4 guests; captain attends the table)."
      : venue?.deal?.detail,
    sourceLabel: table.firstTableApplied
      ? "Drop Match · First Table 50% Off"
      : "Drop Match · Open Table",
    description: `${table.members[0]?.profile.lookingFor || "NeurIPS 2026 dinner table"} · ${table.sharedCuisines.slice(0, 2).join(", ") || "Sydney food"} · ${table.budgetLabel}`,
    isOfficialSideEvent: false,
    attendeeHandles: table.members.map((m) => m.profile.handle)
  };
}

export interface FormMatchedTablesOptions {
  nowMs?: number;
  persistedStates?: Record<string, TableMatchState>;
  calendarEvents?: CalendarBusyEvent[];
  minPairScore?: number;
  viewerProfileId?: string;
}

export function formMatchedTables(
  profiles: TableMatchProfile[],
  venues: Venue[],
  options: FormMatchedTablesOptions = {}
): MatchingRunResult {
  const nowMs = options.nowMs ?? Date.now();
  const persistedStates = options.persistedStates ?? {};
  const calendarEvents = options.calendarEvents ?? [];
  const minPairScore = options.minPairScore ?? MIN_PAIR_SCORE;

  // Deterministic ordering across shuffles / snapshots
  const sortedProfiles = [...profiles].sort(
    (a, b) =>
      (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id)
  );

  // Partition by (timeWindow, isOneOnOne)
  const buckets = new Map<string, TableMatchProfile[]>();
  for (const p of sortedProfiles) {
    const bucketKey = `${p.timeWindow}::${p.groupSize === 2 ? "1on1" : "group"}`;
    const list = buckets.get(bucketKey) || [];
    list.push(p);
    buckets.set(bucketKey, list);
  }

  interface RawGroup {
    matchKey: string;
    timeWindow: string;
    members: TableMatchProfile[];
    targetSeats: number;
    firstTableCapped: boolean;
    persistedState?: TableMatchState;
    pairMatrix: Map<string, PairCompatibility>;
  }

  const rawGroups: RawGroup[] = [];
  const unmatchedInBucket = new Map<string, { profile: TableMatchProfile; declinedKeys: Set<string> }>();

  for (const [, bucketProfiles] of buckets.entries()) {
    const timeWindow = bucketProfiles[0].timeWindow;
    const isOneOnOne = bucketProfiles[0].groupSize === 2;
    const spec = parseDropWindow(timeWindow);
    const byId = new Map(bucketProfiles.map((p) => [p.id, p]));
    const assigned = new Set<string>();

    // Track which persisted states exist for this slot + mode
    const statesForWindow = Object.values(persistedStates)
      .filter((s) => s.timeWindow === timeWindow)
      .sort((a, b) => a.updatedAt - b.updatedAt || a.matchKey.localeCompare(b.matchKey));

    // Map profileId -> declined matchKeys in this slot, and avoidPairs between declined
    // members and anyone in that persisted table so dropouts don't immediately re-pair
    const declinedKeysByProfile = new Map<string, Set<string>>();
    const avoidPairs = new Set<string>();
    for (const st of statesForWindow) {
      const confEntries = Object.entries(st.confirmations || {});
      const allIds = confEntries.map(([id]) => id);
      for (const [pid, rsvp] of confEntries) {
        if (rsvp === "declined") {
          const set = declinedKeysByProfile.get(pid) || new Set<string>();
          set.add(st.matchKey);
          declinedKeysByProfile.set(pid, set);
          for (const otherId of allIds) {
            if (otherId !== pid) {
              avoidPairs.add(`${pid}::${otherId}`);
              avoidPairs.add(`${otherId}::${pid}`);
            }
          }
        }
      }
    }

    const canJoinGroup = (
      candidate: TableMatchProfile,
      currentMembers: TableMatchProfile[],
      stateKey?: string
    ): { ok: boolean; avgScore: number } => {
      if (assigned.has(candidate.id)) return { ok: false, avgScore: 0 };
      if (stateKey && declinedKeysByProfile.get(candidate.id)?.has(stateKey)) {
        return { ok: false, avgScore: 0 };
      }
      let sum = 0;
      for (const m of currentMembers) {
        if (avoidPairs.has(`${candidate.id}::${m.id}`)) {
          return { ok: false, avgScore: 0 };
        }
        const comp = scorePairCompatibility(m, candidate);
        if (!comp.compatible || comp.score < minPairScore) {
          return { ok: false, avgScore: 0 };
        }
        sum += comp.score;
      }
      return { ok: true, avgScore: sum / currentMembers.length };
    };

    const fillGroup = (
      initialMembers: TableMatchProfile[],
      targetSeats: number,
      stateKey?: string
    ) => {
      const members = [...initialMembers];
      while (members.length < targetSeats) {
        let bestCandidate: TableMatchProfile | null = null;
        let bestAvg = -1;
        for (const cand of bucketProfiles) {
          const check = canJoinGroup(cand, members, stateKey);
          if (check.ok && check.avgScore > bestAvg) {
            bestAvg = check.avgScore;
            bestCandidate = cand;
          }
        }
        if (!bestCandidate) break;
        members.push(bestCandidate);
        assigned.add(bestCandidate.id);
      }
      return members;
    };

    const pushGroupIfValid = (
      members: TableMatchProfile[],
      targetSeats: number,
      firstTableCapped: boolean,
      matchKey: string,
      persistedState?: TableMatchState
    ) => {
      if (members.length < 2) {
        for (const m of members) assigned.delete(m.id);
        return false;
      }
      const pairMatrix = new Map<string, PairCompatibility>();
      for (let i = 0; i < members.length; i++) {
        for (let j = i + 1; j < members.length; j++) {
          const comp = scorePairCompatibility(members[i], members[j]);
          pairMatrix.set(`${members[i].id}::${members[j].id}`, comp);
          pairMatrix.set(`${members[j].id}::${members[i].id}`, comp);
        }
      }
      rawGroups.push({
        matchKey,
        timeWindow,
        members,
        targetSeats,
        firstTableCapped,
        persistedState,
        pairMatrix
      });
      return true;
    };

    // Phase 1: Anchor existing persisted tables whose non-declined members are still present
    // so confirmations, captain, booking status, and chat survive dropouts (even seed dropout) + backfills.
    for (const st of statesForWindow) {
      const activeExisting = Object.entries(st.confirmations || {})
        .filter(([pid, status]) => status !== "declined" && byId.has(pid) && !assigned.has(pid))
        .map(([pid]) => byId.get(pid)!)
        .filter((p) => (p.groupSize === 2) === isOneOnOne)
        .sort(
          (a, b) =>
            (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id)
        );

      if (activeExisting.length === 0) continue;

      // Ensure active members from the persisted state remain mutually compatible
      const seed = activeExisting[0];
      const { targetSeats, firstTableCapped } = getTargetSeatsForSeed(seed, spec);
      const retained: TableMatchProfile[] = [seed];
      assigned.add(seed.id);
      for (const extra of activeExisting.slice(1)) {
        if (retained.length >= targetSeats) break;
        const chk = canJoinGroup(extra, retained, st.matchKey);
        if (chk.ok) {
          retained.push(extra);
          assigned.add(extra.id);
        }
      }

      const filled = fillGroup(retained, targetSeats, st.matchKey);
      pushGroupIfValid(filled, targetSeats, firstTableCapped, st.matchKey, st);
    }

    // Phase 2: Greedy clique clustering for all remaining unassigned profiles
    for (const seed of bucketProfiles) {
      if (assigned.has(seed.id)) continue;
      const candidateKey = `${timeWindow}::${seed.id}`;
      // Never seat seed into a matchKey it explicitly declined
      if (declinedKeysByProfile.get(seed.id)?.has(candidateKey)) continue;

      assigned.add(seed.id);
      const { targetSeats, firstTableCapped } = getTargetSeatsForSeed(seed, spec);
      const filled = fillGroup([seed], targetSeats, candidateKey);
      const existingState = persistedStates[candidateKey];
      pushGroupIfValid(filled, targetSeats, firstTableCapped, candidateKey, existingState);
    }

    for (const p of bucketProfiles) {
      if (!assigned.has(p.id)) {
        unmatchedInBucket.set(p.id, {
          profile: p,
          declinedKeys: declinedKeysByProfile.get(p.id) || new Set()
        });
      }
    }
  }

  // Build final MatchedTable objects with venues, reveal state, calendar check, and post-match metadata
  const tables: MatchedTable[] = rawGroups.map((group) => {
    const spec = parseDropWindow(group.timeWindow);
    const st = group.persistedState;
    const isOneOnOne = group.targetSeats === 2;
    const minReadySeats = isOneOnOne ? 2 : 3;

    const venuePicks = pickVenuesForGroup(
      group.members,
      group.timeWindow,
      venues,
      3
    );

    let selectedVenue: VenueRecommendation | null = venuePicks[0] || null;
    if (st?.venueId) {
      const fromPicks = venuePicks.find((vp) => vp.venue.id === st.venueId);
      if (fromPicks) {
        selectedVenue = fromPicks;
      } else {
        const directVenue = venues.find(
          (v) =>
            v.id === st.venueId &&
            v.tier !== "hq" &&
            v.tier !== "precinct" &&
            !NON_DINING_CATEGORIES.has(v.category) &&
            !NON_DINING_CATEGORIES.has(v.cuisine) &&
            v.business_status !== "CLOSED_PERMANENTLY"
        );
        if (directVenue) {
          const singleRec = pickVenuesForGroup(
            group.members,
            group.timeWindow,
            [directVenue],
            1
          )[0];
          if (singleRec) selectedVenue = singleRec;
        }
      }
    }

    const confirmations = st?.confirmations || {};
    const members: MatchedTableMember[] = group.members.map((m, idx) => {
      const rsvpStatus: SeatRsvpStatus =
        confirmations[m.id] === "confirmed" ? "confirmed" : "pending";
      const scores: number[] = [];
      for (const other of group.members) {
        if (other.id === m.id) continue;
        const c = group.pairMatrix.get(`${m.id}::${other.id}`);
        if (c) scores.push(c.score);
      }
      const avgCompatibility =
        scores.length > 0
          ? Math.round(scores.reduce((acc, s) => acc + s, 0) / scores.length)
          : 0;
      return {
        profile: m,
        seatNumber: idx + 1,
        rsvpStatus,
        avgCompatibility,
        isSeed: idx === 0
      };
    });

    const avgCompatibility =
      members.length > 0
        ? Math.round(
            members.reduce((acc, m) => acc + m.avgCompatibility, 0) /
              members.length
          )
        : 0;

    const confirmedCount = members.filter(
      (m) => m.rsvpStatus === "confirmed"
    ).length;
    const allConfirmed =
      members.length >= minReadySeats && confirmedCount === members.length;

    const bookingStatus = st?.bookingStatus || "unbooked";

    let status: MatchedTableStatus = "forming";
    if (bookingStatus === "booked") {
      status = "booked";
    } else if (confirmedCount >= 2 || allConfirmed) {
      status = "confirmed";
    } else if (members.length >= group.targetSeats) {
      status = "full";
    } else if (members.length >= minReadySeats) {
      status = "ready";
    }

    let revealReason: SecretRevealReason = null;
    if (nowMs >= spec.revealAtMs) {
      revealReason = "time_window";
    } else if (allConfirmed) {
      revealReason = "all_confirmed";
    } else if (st?.revealedEarly) {
      revealReason = "early_preview";
    }
    const isRevealed = revealReason !== null;

    const countdownLabel = isRevealed
      ? revealReason === "time_window"
        ? "Unlocked (within 2h of drop)"
        : revealReason === "all_confirmed"
          ? "Unlocked (all seats confirmed)"
          : "Unlocked early for this table"
      : formatCountdownLabel(spec.revealAtMs, nowMs);

    const consensusArea = getConsensusArea(group.members);
    const sharedCuisines = getSharedCuisines(group.members);

    const wishlistMap = new Map<
      string,
      { venueId: string; venueName: string; savedByNames: string[] }
    >();
    const venueNameById = new Map(venues.map((v) => [v.id, v.name]));
    for (const member of group.members) {
      const firstName = member.displayName.split(/\s+/)[0] || member.displayName;
      for (const vid of new Set(member.savedVenueIds || [])) {
        const venueName = venueNameById.get(vid);
        if (!venueName) continue;
        const entry = wishlistMap.get(vid) || {
          venueId: vid,
          venueName,
          savedByNames: []
        };
        entry.savedByNames.push(firstName);
        wishlistMap.set(vid, entry);
      }
    }
    const sharedSavedVenues = Array.from(wishlistMap.values())
      .filter((entry) => entry.savedByNames.length >= 2)
      .sort((a, b) => b.savedByNames.length - a.savedByNames.length)
      .slice(0, 5);

    const minBudget = Math.min(
      ...group.members.map((m) => budgetLevel(m.budgetTier))
    );
    const budgetLabel = minBudget === 1 ? "$" : minBudget === 3 ? "$$$" : "$$";
    const dietarySummary = Array.from(
      new Set(
        group.members
          .map((m) => m.dietary)
          .filter((d) => d && d !== "No restrictions")
      )
    );

    const firstTableApplied =
      group.members.length <= 4 &&
      (group.firstTableCapped ||
        Boolean(selectedVenue?.venue.deal?.platforms.includes("first_table")));

    const calendarCheck = checkCalendarConflict(
      calendarEvents,
      spec.startsAtMs,
      spec.durationMinutes
    );

    const icebreakers = generateIcebreakers(
      group.members[0]?.lookingFor || "",
      sharedCuisines,
      isRevealed ? selectedVenue?.venue.name : undefined
    );

    const partial: MatchedTable = {
      matchKey: group.matchKey,
      timeWindow: group.timeWindow,
      slot: spec,
      targetSeats: group.targetSeats,
      minReadySeats,
      firstTableCapped: group.firstTableCapped,
      firstTableApplied,
      status,
      avgCompatibility,
      consensusArea,
      sharedCuisines,
      sharedSavedVenues,
      budgetLabel,
      dietarySummary,
      members,
      openSeats: Math.max(0, group.targetSeats - members.length),
      confirmedCount,
      allConfirmed,
      isRevealed,
      revealReason,
      countdownLabel,
      selectedVenue,
      venuePicks,
      captainHandle: st?.captainHandle,
      bookingStatus,
      bookingNote: st?.bookingNote,
      messages: st?.messages || [],
      calendarCheck,
      icebreakers,
      shareSummary: ""
    };
    partial.shareSummary = formatTableShareSummary(partial);
    return partial;
  });

  tables.sort(
    (a, b) =>
      a.slot.startsAtMs - b.slot.startsAtMs ||
      b.members.length - a.members.length ||
      a.matchKey.localeCompare(b.matchKey)
  );

  // Waiting Pool diagnostics
  const viewerProfile = options.viewerProfileId
    ? sortedProfiles.find((p) => p.id === options.viewerProfileId)
    : undefined;

  const waitingPool: WaitingPoolEntry[] = Array.from(unmatchedInBucket.values())
    .map(({ profile, declinedKeys }) => {
      const sameSlotPeers = sortedProfiles.filter(
        (other) => other.id !== profile.id && other.timeWindow === profile.timeWindow
      );

      let bestPotentialScore = 0;
      const blockers: string[] = [];

      if (declinedKeys.size > 0 && sameSlotPeers.length > 0) {
        blockers.push("Left / declined previous table match");
      }

      if (sameSlotPeers.length === 0) {
        blockers.push("First attendee in this drop slot — waiting for 1+ match");
      } else {
        let anyCompatibleOpen = false;
        for (const peer of sameSlotPeers) {
          const comp = scorePairCompatibility(profile, peer);
          if (comp.score > bestPotentialScore) {
            bestPotentialScore = comp.score;
          }
          if (comp.hardBlocker) {
            blockers.push(comp.hardBlocker);
          } else if (!comp.compatible) {
            blockers.push(...comp.warnings);
          } else {
            anyCompatibleOpen = true;
          }
        }
        if (anyCompatibleOpen && blockers.length === 0) {
          blockers.push("All compatible tables in this slot are currently full");
        }
      }

      const uniqueBlockers = Array.from(new Set(blockers)).slice(0, 3);
      const waitReason =
        uniqueBlockers[0] || "Waiting for compatible attendees in this slot";

      const compatibilityWithViewer =
        viewerProfile && viewerProfile.id !== profile.id
          ? scorePairCompatibility(viewerProfile, profile)
          : null;

      return {
        profile,
        waitReason,
        topBlockers: uniqueBlockers,
        bestPotentialScore,
        compatibilityWithViewer
      };
    });

  return {
    tables,
    waitingPool,
    nowMs
  };
}
