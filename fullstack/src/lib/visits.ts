import type {
  LiveWaitSummary,
  TriedEntry,
  Venue,
  VenueIntentItem,
  VenueIntentType,
  WaitTier
} from "./types";

export const VISIT_PROXIMITY_DEFAULT_METERS = 85;
export const VISIT_PROXIMITY_MAX_METERS = 140;
export const SWITCH_DETOUR_WINDOW_MS = 4 * 60 * 60 * 1000;
export const WAIT_REPORT_TTL_MS = 3 * 60 * 60 * 1000;
const INTENT_CONVERSION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const INTENT_PRIORITY: Record<VenueIntentType, number> = {
  booking: 5,
  deal: 4,
  directions: 3,
  saved: 2,
  roulette: 1
};

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function detectNearbyVenue(
  lat: number,
  lng: number,
  accuracyMeters: number | null | undefined,
  venues: Venue[]
): {
  venue: Venue;
  distanceMeters: number;
  withinGeofence: boolean;
  radiusUsedMeters: number;
} | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const radiusUsedMeters = Math.max(
    75,
    Math.min(
      VISIT_PROXIMITY_MAX_METERS,
      Math.round(
        typeof accuracyMeters === "number" && Number.isFinite(accuracyMeters)
          ? accuracyMeters
          : VISIT_PROXIMITY_DEFAULT_METERS
      )
    )
  );

  let bestVenue: Venue | null = null;
  let bestDist = Infinity;
  for (const v of venues) {
    if (
      v.tier === "hq" ||
      v.tier === "precinct" ||
      v.business_status === "CLOSED_PERMANENTLY"
    ) {
      continue;
    }
    const d = haversineMeters(lat, lng, v.lat, v.lng);
    if (d < bestDist) {
      bestDist = d;
      bestVenue = v;
    }
  }

  if (!bestVenue) return null;
  const distanceMeters = Math.round(bestDist);
  return {
    venue: bestVenue,
    distanceMeters,
    withinGeofence: distanceMeters <= radiusUsedMeters,
    radiusUsedMeters
  };
}

export function findNearestVenues(
  lat: number,
  lng: number,
  venues: Venue[],
  limit = 5
): Array<{ venue: Venue; distanceMeters: number }> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || limit <= 0) {
    return [];
  }
  return venues
    .filter(
      (v) =>
        v.tier !== "hq" &&
        v.tier !== "precinct" &&
        v.business_status !== "CLOSED_PERMANENTLY"
    )
    .map((venue) => ({
      venue,
      distanceMeters: Math.round(haversineMeters(lat, lng, venue.lat, venue.lng))
    }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit);
}

export function sanitizeCompanionsClient(raw: string[]): string[] {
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
    if (key === "solo" || key === "alone" || key === "myself") continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 12) break;
  }
  return out;
}

export function resolveVisitConversion(
  venueId: string,
  intents: VenueIntentItem[],
  nowMs = Date.now()
): {
  convertedFromIntent?: VenueIntentType;
  switchedFromVenueId?: string;
} {
  let bestSameIntent: VenueIntentType | undefined;
  let bestSamePriority = -1;
  let bestSameTime = -1;

  let recentOtherVenueId: string | undefined;
  let recentOtherTime = -1;

  const lookbackStart = nowMs - INTENT_CONVERSION_WINDOW_MS;
  const detourStart = nowMs - SWITCH_DETOUR_WINDOW_MS;

  for (const intent of intents) {
    if (intent.createdAt > nowMs || intent.createdAt < lookbackStart) {
      continue;
    }
    if (intent.venueId === venueId) {
      const prio = INTENT_PRIORITY[intent.intentType] ?? 0;
      if (
        prio > bestSamePriority ||
        (prio === bestSamePriority && intent.createdAt > bestSameTime)
      ) {
        bestSamePriority = prio;
        bestSameTime = intent.createdAt;
        bestSameIntent = intent.intentType;
      }
    } else if (intent.createdAt >= detourStart) {
      if (intent.createdAt > recentOtherTime) {
        recentOtherTime = intent.createdAt;
        recentOtherVenueId = intent.venueId;
      }
    }
  }

  if (bestSameIntent) {
    return { convertedFromIntent: bestSameIntent };
  }
  if (recentOtherVenueId) {
    return { switchedFromVenueId: recentOtherVenueId };
  }
  return {};
}

export interface ConversionSummary {
  totalVisited: number;
  wouldReturnYes: number;
  wouldReturnMaybe: number;
  wouldReturnNo: number;
  gpsVerifiedCount: number;
  totalIntendedVenues: number;
  convertedVenueIds: string[];
  unvisitedIntendedVenueIds: string[];
  conversionRatePct: number;
  otherVisitedVenueIds: string[];
  detours: Array<{ plannedVenueId: string; visitedVenueId: string }>;
  crewCounts: Array<{ name: string; count: number; venueIds: string[] }>;
  soloCount: number;
}

export function computeConversionSummary(
  triedEntries: TriedEntry[],
  intents: VenueIntentItem[],
  savedIds: Iterable<string>
): ConversionSummary {
  const visitedSet = new Set(triedEntries.map((e) => e.venueId));
  const intendedSet = new Set<string>();
  for (const id of savedIds) {
    if (id) intendedSet.add(id);
  }
  for (const intent of intents) {
    if (intent.venueId) intendedSet.add(intent.venueId);
  }
  for (const entry of triedEntries) {
    if (entry.convertedFromIntent) {
      intendedSet.add(entry.venueId);
    }
  }

  let wouldReturnYes = 0;
  let wouldReturnMaybe = 0;
  let wouldReturnNo = 0;
  let gpsVerifiedCount = 0;
  let soloCount = 0;

  const convertedVenueIds: string[] = [];
  const otherVisitedVenueIds: string[] = [];
  const detours: Array<{ plannedVenueId: string; visitedVenueId: string }> = [];
  const crewMap = new Map<
    string,
    { name: string; count: number; venueIds: string[] }
  >();

  for (const entry of triedEntries) {
    if (entry.wouldReturn === "yes") wouldReturnYes += 1;
    else if (entry.wouldReturn === "maybe") wouldReturnMaybe += 1;
    else if (entry.wouldReturn === "no") wouldReturnNo += 1;

    if (entry.gpsVerified) gpsVerifiedCount += 1;

    if (intendedSet.has(entry.venueId) || entry.convertedFromIntent) {
      convertedVenueIds.push(entry.venueId);
    } else {
      otherVisitedVenueIds.push(entry.venueId);
    }

    if (
      entry.switchedFromVenueId &&
      entry.switchedFromVenueId !== entry.venueId
    ) {
      detours.push({
        plannedVenueId: entry.switchedFromVenueId,
        visitedVenueId: entry.venueId
      });
    }

    const cleanCrew = sanitizeCompanionsClient(entry.companions ?? []);
    if (cleanCrew.length === 0) {
      soloCount += 1;
    } else {
      for (const member of cleanCrew) {
        const key = member.toLowerCase();
        const existing = crewMap.get(key) ?? {
          name: member,
          count: 0,
          venueIds: []
        };
        existing.count += 1;
        existing.venueIds.push(entry.venueId);
        crewMap.set(key, existing);
      }
    }
  }

  const unvisitedIntendedVenueIds = Array.from(intendedSet).filter(
    (id) => !visitedSet.has(id)
  );
  const totalIntendedVenues = intendedSet.size;
  const conversionRatePct =
    totalIntendedVenues > 0
      ? Math.round((convertedVenueIds.length / totalIntendedVenues) * 100)
      : 0;

  const crewCounts = Array.from(crewMap.values()).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name)
  );

  return {
    totalVisited: triedEntries.length,
    wouldReturnYes,
    wouldReturnMaybe,
    wouldReturnNo,
    gpsVerifiedCount,
    totalIntendedVenues,
    convertedVenueIds,
    unvisitedIntendedVenueIds,
    conversionRatePct,
    otherVisitedVenueIds,
    detours,
    crewCounts,
    soloCount
  };
}

export function sanitizeDishesClient(raw: string[] | undefined): string[] {
  if (!raw || raw.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const cleaned = String(item ?? "")
      .replace(/[\r\n\t<>]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (key === "solo" || key === "alone" || key === "myself") continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 8) break;
  }
  return out;
}

export function formatWaitTierLabel(tier: WaitTier): string {
  if (tier === "no_wait") return "Walk-in";
  if (tier === "wait_15") return "~15m wait";
  return "30m+ wait";
}

export function aggregateLiveWaitReports(
  reports: Array<{ venueId: string; waitTier: WaitTier; createdAt: number }>,
  nowMs = Date.now()
): Record<string, LiveWaitSummary> {
  const cutoff = nowMs - WAIT_REPORT_TTL_MS;
  const buckets = new Map<
    string,
    {
      scores: Record<WaitTier, number>;
      latestByTier: Record<WaitTier, number>;
      reportCount: number;
      latestAt: number;
    }
  >();

  for (const r of reports) {
    if (!r?.venueId || !Number.isFinite(r.createdAt)) continue;
    if (r.createdAt < cutoff || r.createdAt > nowMs + 60_000) continue;
    if (
      r.waitTier !== "no_wait" &&
      r.waitTier !== "wait_15" &&
      r.waitTier !== "wait_30_plus"
    ) {
      continue;
    }
    const ageMs = Math.max(0, nowMs - r.createdAt);
    const weight = Math.max(0.25, 1 - ageMs / WAIT_REPORT_TTL_MS);
    const acc = buckets.get(r.venueId) ?? {
      scores: { no_wait: 0, wait_15: 0, wait_30_plus: 0 },
      latestByTier: { no_wait: 0, wait_15: 0, wait_30_plus: 0 },
      reportCount: 0,
      latestAt: 0
    };
    acc.scores[r.waitTier] += weight;
    if (r.createdAt > acc.latestByTier[r.waitTier]) {
      acc.latestByTier[r.waitTier] = r.createdAt;
    }
    acc.reportCount += 1;
    if (r.createdAt > acc.latestAt) acc.latestAt = r.createdAt;
    buckets.set(r.venueId, acc);
  }

  const out: Record<string, LiveWaitSummary> = {};
  const tiers: WaitTier[] = ["no_wait", "wait_15", "wait_30_plus"];
  for (const [venueId, acc] of buckets.entries()) {
    let dominantTier: WaitTier = "no_wait";
    let bestScore = -1;
    let bestLatest = -1;
    for (const t of tiers) {
      const s = acc.scores[t];
      const lat = acc.latestByTier[t];
      if (s > bestScore || (Math.abs(s - bestScore) < 1e-6 && lat > bestLatest)) {
        bestScore = s;
        bestLatest = lat;
        dominantTier = t;
      }
    }
    out[venueId] = {
      venueId,
      dominantTier,
      label: formatWaitTierLabel(dominantTier),
      reportCount: acc.reportCount,
      latestAt: acc.latestAt
    };
  }
  return out;
}

const VALID_VENUE_ID_RE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,79}$/u;

export function buildSharedMealUrl(
  origin: string,
  payload: {
    venueId: string;
    host: string;
    dishes?: string[];
    waitTier?: WaitTier;
  }
): string {
  const venueId = VALID_VENUE_ID_RE.test(payload.venueId)
    ? payload.venueId
    : "";
  if (!venueId) return origin;
  const params = new URLSearchParams();
  params.set("shared_meal", venueId);
  const host = String(payload.host ?? "A friend")
    .replace(/[\r\n\t<>'"`]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 32);
  if (host) params.set("host", host);
  const dishes = sanitizeDishesClient(payload.dishes).slice(0, 4);
  if (dishes.length > 0) params.set("dishes", dishes.join(", "));
  if (
    payload.waitTier === "no_wait" ||
    payload.waitTier === "wait_15" ||
    payload.waitTier === "wait_30_plus"
  ) {
    params.set("wait", payload.waitTier);
  }
  const cleanOrigin = origin.replace(/\/+$/, "");
  return `${cleanOrigin}/?${params.toString()}`;
}

export function parseSharedMealParams(search: string): {
  venueId: string;
  host: string;
  dishes: string[];
  waitTier?: WaitTier;
} | null {
  try {
    const params = new URLSearchParams(search);
    const rawVenueId = (params.get("shared_meal") || "").trim();
    if (!rawVenueId || !VALID_VENUE_ID_RE.test(rawVenueId)) return null;
    const rawHost = String(params.get("host") || "A friend")
      .replace(/[\r\n\t<>'"`]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 32);
    const host = rawHost || "A friend";
    const rawDishes = params.get("dishes") || "";
    const dishes = sanitizeDishesClient(
      rawDishes
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    ).slice(0, 4);
    const rawWait = params.get("wait");
    const waitTier: WaitTier | undefined =
      rawWait === "no_wait" || rawWait === "wait_15" || rawWait === "wait_30_plus"
        ? rawWait
        : undefined;
    return {
      venueId: rawVenueId,
      host,
      dishes,
      ...(waitTier ? { waitTier } : {})
    };
  } catch {
    return null;
  }
}

export type VisitedFilterMode =
  | "all"
  | "yes"
  | "maybe"
  | "no"
  | "google"
  | "gps"
  | "converted";

export type VisitedSortBy =
  | "recent"
  | "highest_rated"
  | "lowest_rated"
  | "most_visited"
  | "name_az";

export function filterAndSortVisitedEntries(
  entries: TriedEntry[],
  venueMap: Map<string, Venue>,
  opts: {
    query: string;
    visitFilter: VisitedFilterMode;
    crewFilter: string | null;
    sortBy: VisitedSortBy;
    convertedVenueIds: string[];
  }
): TriedEntry[] {
  const convertedSet = new Set(opts.convertedVenueIds);
  const queryTokens = opts.query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const filtered = entries.filter((entry) => {
    const venue = venueMap.get(entry.venueId);
    if (!venue) return false;

    if (opts.visitFilter === "yes" && entry.wouldReturn !== "yes") return false;
    if (opts.visitFilter === "maybe" && entry.wouldReturn !== "maybe") {
      return false;
    }
    if (opts.visitFilter === "no" && entry.wouldReturn !== "no") return false;
    if (
      opts.visitFilter === "google" &&
      entry.visitSource !== "google_import"
    ) {
      return false;
    }
    if (opts.visitFilter === "gps" && !entry.gpsVerified) return false;
    if (opts.visitFilter === "converted" && !convertedSet.has(entry.venueId)) {
      return false;
    }

    if (opts.crewFilter === "__solo__") {
      if (sanitizeCompanionsClient(entry.companions ?? []).length > 0) {
        return false;
      }
    } else if (opts.crewFilter) {
      const clean = sanitizeCompanionsClient(entry.companions ?? []).map((c) =>
        c.toLowerCase()
      );
      if (!clean.includes(opts.crewFilter)) return false;
    }

    if (queryTokens.length > 0) {
      const haystack = [
        venue.name,
        venue.canonical_name ?? "",
        venue.neighborhood,
        venue.cuisine,
        entry.note,
        ...(entry.dishes ?? []),
        ...(entry.companions ?? []),
        entry.visitSource === "google_import" ? "google maps timeline reviews" : ""
      ]
        .join(" ")
        .toLowerCase();
      for (const tok of queryTokens) {
        if (!haystack.includes(tok)) return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (opts.sortBy === "highest_rated") {
      return (
        b.rating - a.rating ||
        (b.triedAt || 0) - (a.triedAt || 0)
      );
    }
    if (opts.sortBy === "lowest_rated") {
      return (
        a.rating - b.rating ||
        (b.triedAt || 0) - (a.triedAt || 0)
      );
    }
    if (opts.sortBy === "most_visited") {
      return (
        (b.visitCount ?? 1) - (a.visitCount ?? 1) ||
        b.rating - a.rating ||
        (b.triedAt || 0) - (a.triedAt || 0)
      );
    }
    if (opts.sortBy === "name_az") {
      const nameA = venueMap.get(a.venueId)?.name ?? a.venueId;
      const nameB = venueMap.get(b.venueId)?.name ?? b.venueId;
      return nameA.localeCompare(nameB);
    }
    return (b.triedAt || 0) - (a.triedAt || 0);
  });

  return sorted;
}
