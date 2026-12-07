/**
 * Multi-platform dining URL builders, venue name matching, and OpenStreetMap Overpass parser.
 * Zero runtime local relative imports so `node --test --experimental-strip-types` runs cleanly.
 */

import type { OsmVenueAttributes, Venue } from "./types";

const SUBURB_TOKENS = new Set([
  "haymarket",
  "surry",
  "hills",
  "barangaroo",
  "darling",
  "harbour",
  "square",
  "quarter",
  "potts",
  "point",
  "newtown",
  "pyrmont",
  "circular",
  "quay",
  "bondi",
  "waterloo",
  "marrickville",
  "alexandria",
  "world",
  "paddington",
  "chippendale",
  "chatswood",
  "manly",
  "town",
  "hall",
  "rocks",
  "cbd",
  "sydney"
]);

const STOPWORDS = new Set([
  "the",
  "and",
  "of",
  "at",
  "in",
  "on",
  "by",
  "sydney",
  "nsw",
  "australia",
  "restaurant",
  "bar",
  "cafe",
  "coffee",
  "kitchen",
  "bistro",
  "dining",
  "eatery",
  "grill",
  "house",
  "hotel",
  "pub",
  "lounge",
  "shop",
  "store",
  "cbd"
]);

function isAllowedHttpsHost(
  rawUrl: string | undefined | null,
  allowedHosts: readonly string[]
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 600) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    const ok = allowedHosts.some((h) => host === h || host.endsWith(`.${h}`));
    return ok ? u.toString() : null;
  } catch {
    return null;
  }
}

function isSafeExternalHttpUrl(rawUrl: string | undefined | null): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) {
      return undefined;
    }
    return u.toString();
  } catch {
    return undefined;
  }
}

function cleanPhoneNumber(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^\+?[0-9(][0-9 ().\-]{5,24}$/.test(trimmed)) return undefined;
  const digits = trimmed.replace(/[^0-9]/g, "");
  if (digits.length < 6 || digits.length > 20) return undefined;
  return trimmed;
}

function normalizeVenueText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]s\b/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeVenueTokens(raw: string): string[] {
  const cleaned = normalizeVenueText(raw);
  if (!cleaned) return [];
  const all = cleaned.split(" ").filter((t) => t.length >= 2);
  const meaningful = all.filter((t) => !STOPWORDS.has(t));
  return meaningful.length > 0 ? meaningful : all;
}

const BRANCH_QUALIFIERS = [
  "haymarket",
  "town hall",
  "surry hills",
  "darling square",
  "darling harbour",
  "darling quarter",
  "barangaroo",
  "potts point",
  "newtown",
  "pyrmont",
  "circular quay",
  "bondi",
  "waterloo",
  "marrickville",
  "alexandria",
  "world square",
  "paddington",
  "chippendale",
  "chatswood",
  "manly",
  "the rocks"
];

export function scoreVenueNameMatch(
  targetName: string,
  candidateName: string
): number {
  const cleanA = normalizeVenueText(targetName.split("(")[0]);
  const cleanB = normalizeVenueText(candidateName.split("(")[0]);
  if (cleanA.length < 3 || cleanB.length < 3) return 0;

  const targetQuals = BRANCH_QUALIFIERS.filter((q) => cleanA.includes(q));
  const candQuals = BRANCH_QUALIFIERS.filter((q) => cleanB.includes(q));
  if (
    targetQuals.length > 0 &&
    candQuals.length > 0 &&
    !targetQuals.some((q) => candQuals.includes(q))
  ) {
    return 0;
  }

  if (cleanA === cleanB) {
    return 240;
  }

  const rawA = cleanA.split(" ").filter((t) => t.length >= 2);
  const rawB = cleanB.split(" ").filter((t) => t.length >= 2);
  if (rawA.length === 0 || rawB.length === 0) return 0;

  const meaningfulA = rawA.filter((t) => !STOPWORDS.has(t));
  const meaningfulB = rawB.filter((t) => !STOPWORDS.has(t));
  if (meaningfulB.length === 0) {
    // Allow generic-word-only targets (e.g. "Cafe Sydney") only when every raw token overlaps.
    const rawBSet = new Set(rawB);
    return meaningfulA.length === 0 && rawA.every((t) => rawBSet.has(t)) ? 140 : 0;
  }

  const brandA = meaningfulA.filter((t) => !SUBURB_TOKENS.has(t));
  const requiredA = brandA.length > 0 ? brandA : rawA;
  const meaningfulBSet = new Set(meaningfulB);

  let overlap = 0;
  for (const tok of requiredA) {
    if (meaningfulBSet.has(tok)) overlap += 1;
  }
  if (overlap === 0) return 0;

  if (requiredA.length === 1) {
    const matchedSingle = requiredA[0];
    if (matchedSingle.length < 4 && rawA.some((t) => !new Set(rawB).has(t))) {
      return 0;
    }
    const unionSize = new Set([...meaningfulA, ...meaningfulB]).size || 1;
    const jaccard = overlap / unionSize;
    return Math.round(120 + jaccard * 80);
  }

  const ratio = overlap / requiredA.length;
  if (ratio < 0.6) {
    return 0;
  }

  const unionSize = new Set([...meaningfulA, ...meaningfulB]).size || 1;
  const jaccard =
    meaningfulA.filter((t) => meaningfulBSet.has(t)).length / unionSize;
  return Math.round(120 + ratio * 60 + jaccard * 50);
}

export function isLikelyVenueMatch(
  targetName: string,
  candidateName: string
): boolean {
  return scoreVenueNameMatch(targetName, candidateName) > 0;
}

export function formatOpenTableDateTime(dateTimeLocal?: string): string {
  const raw = (dateTimeLocal || "").trim();
  const m = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = Number(m[4]);
    const minute = Number(m[5]);
    if (
      year >= 2025 &&
      year <= 2030 &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31 &&
      hour >= 0 &&
      hour <= 23 &&
      minute >= 0 &&
      minute <= 59
    ) {
      const check = new Date(Date.UTC(year, month - 1, day));
      if (
        check.getUTCFullYear() === year &&
        check.getUTCMonth() === month - 1 &&
        check.getUTCDate() === day
      ) {
        return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00`;
      }
    }
  }
  return "2026-12-08T19:00:00";
}

function clampCovers(covers?: number): number {
  if (typeof covers !== "number" || !Number.isFinite(covers)) return 2;
  return Math.max(1, Math.min(20, Math.round(covers)));
}

export function buildOpenTableUrl(
  venue: Pick<Venue, "name" | "neighborhood" | "opentable_rid" | "opentable_slug">,
  opts?: { dateTimeLocal?: string; covers?: number; affiliateId?: string }
): string {
  const covers = clampCovers(opts?.covers);
  const dt = formatOpenTableDateTime(opts?.dateTimeLocal);
  const envAff =
    typeof process !== "undefined"
      ? process.env.NEXT_PUBLIC_OPENTABLE_AFFILIATE_ID
      : undefined;
  const rawAff = (opts?.affiliateId ?? envAff ?? "").trim();
  const safeAff = /^[A-Za-z0-9_-]{2,32}$/.test(rawAff) ? rawAff : "";

  const slug = (venue.opentable_slug || "").trim().replace(/[^A-Za-z0-9-]/g, "");
  const rid = (venue.opentable_rid || "").trim().replace(/[^0-9]/g, "");

  let base: URL;
  if (slug && rid) {
    base = new URL(`https://www.opentable.com.au/r/${encodeURIComponent(slug)}`);
    base.searchParams.set("restref", rid);
  } else if (rid) {
    base = new URL(
      `https://www.opentable.com.au/restaurant/profile/${encodeURIComponent(rid)}`
    );
  } else {
    const cleanName = venue.name.split("(")[0].trim();
    base = new URL("https://www.opentable.com.au/s/");
    base.searchParams.set("term", `${cleanName} Sydney`);
  }

  base.searchParams.set("covers", String(covers));
  base.searchParams.set("dateTime", dt);
  base.searchParams.set("ot_source", "wheresgood.food");
  if (safeAff) {
    base.searchParams.set("ref", safeAff);
  }
  return base.toString();
}

export function buildSevenRoomsBookingUrl(
  rawUrl: string | undefined,
  opts?: { dateTimeLocal?: string; covers?: number }
): string | null {
  const valid = isAllowedHttpsHost(rawUrl, ["sevenrooms.com"]);
  if (!valid) return null;
  try {
    const u = new URL(valid);
    const dt = formatOpenTableDateTime(opts?.dateTimeLocal);
    const datePart = dt.slice(0, 10);
    const covers = clampCovers(opts?.covers);
    u.searchParams.set("date", datePart);
    u.searchParams.set("party_size", String(covers));
    return u.toString();
  } catch {
    return null;
  }
}

export function buildResyUrl(
  venue: Pick<Venue, "name" | "resy_slug">,
  opts?: { dateTimeLocal?: string; covers?: number }
): string {
  const dt = formatOpenTableDateTime(opts?.dateTimeLocal);
  const datePart = dt.slice(0, 10);
  const seats = clampCovers(opts?.covers);
  const slug = (venue.resy_slug || "").trim().replace(/[^A-Za-z0-9-]/g, "");
  if (slug) {
    return `https://resy.com/cities/sydney-nsw/venues/${encodeURIComponent(slug)}?date=${datePart}&seats=${seats}`;
  }
  const cleanName = venue.name.split("(")[0].trim();
  return `https://resy.com/cities/sydney-nsw?date=${datePart}&seats=${seats}&query=${encodeURIComponent(cleanName)}`;
}

export function buildYelpAuUrl(
  name: string,
  neighborhood: string,
  alias?: string
): string {
  const cleanAlias = (alias || "").trim().replace(/[^A-Za-z0-9_-]/g, "");
  if (cleanAlias) {
    return `https://www.yelp.com.au/biz/${encodeURIComponent(cleanAlias)}`;
  }
  const cleanName = name.split("(")[0].trim();
  const loc = neighborhood && neighborhood !== "Sydney" ? `${neighborhood}, Sydney NSW` : "Sydney NSW";
  return `https://www.yelp.com.au/search?find_desc=${encodeURIComponent(cleanName)}&find_loc=${encodeURIComponent(loc)}`;
}

export function buildZomatoUrl(
  name: string,
  neighborhood: string,
  directUrl?: string
): string {
  const valid = isAllowedHttpsHost(directUrl, ["zomato.com"]);
  if (valid) return valid;
  const cleanName = name.split("(")[0].trim();
  const q = neighborhood && neighborhood !== "Sydney" ? `${cleanName} ${neighborhood}` : cleanName;
  return `https://www.zomato.com/sydney/restaurants?q=${encodeURIComponent(q)}`;
}

export function buildTripAdvisorAuUrl(
  name: string,
  neighborhood: string,
  directUrl?: string
): string {
  const valid = isAllowedHttpsHost(directUrl, [
    "tripadvisor.com",
    "tripadvisor.com.au"
  ]);
  if (valid) return valid;
  const cleanName = name.split("(")[0].trim();
  const q = `${cleanName} ${neighborhood || "Sydney"} Sydney`;
  return `https://www.tripadvisor.com.au/Search?q=${encodeURIComponent(q.trim())}`;
}

export function buildFoursquareUrl(name: string, directId?: string): string {
  const cleanId = (directId || "").trim().replace(/[^A-Za-z0-9]/g, "");
  if (cleanId) {
    return `https://foursquare.com/v/${encodeURIComponent(cleanId)}`;
  }
  const cleanName = name.split("(")[0].trim();
  return `https://foursquare.com/explore?near=Sydney%2C%20NSW&q=${encodeURIComponent(cleanName)}`;
}

export const WORLDS_101_BEST_BURGERS_URL =
  "https://www.worlds101best.com/burgers/our-list";
export const BURGERDUDES_BEST_BURGERS_URL =
  "https://www.theworldsbestburgers.com/";

function resolveEditorialCitySlug(city?: string): "sydney" | "melbourne" {
  return String(city || "").trim().toLowerCase() === "melbourne"
    ? "melbourne"
    : "sydney";
}

export function buildBroadsheetUrl(
  name: string,
  city?: string,
  directUrl?: string
): string {
  const validDirect = isAllowedHttpsHost(directUrl, ["broadsheet.com.au"]);
  if (validDirect) return validDirect;
  const cleanName = name.split("(")[0].trim();
  const citySlug = resolveEditorialCitySlug(city);
  return `https://www.broadsheet.com.au/${citySlug}/search?q=${encodeURIComponent(cleanName)}`;
}

export function buildBroadsheetSydneyUrl(name: string): string {
  return buildBroadsheetUrl(name, "sydney");
}

export function buildGoodFoodUrl(name: string): string {
  const cleanName = name.split("(")[0].trim();
  return `https://www.goodfood.com.au/search?text=${encodeURIComponent(cleanName)}`;
}

export function buildTimeOutUrl(name: string, city?: string): string {
  const cleanName = name.split("(")[0].trim();
  const citySlug = resolveEditorialCitySlug(city);
  return `https://www.timeout.com/${citySlug}/search?q=${encodeURIComponent(cleanName)}`;
}

export function buildTimeOutSydneyUrl(name: string): string {
  return buildTimeOutUrl(name, "sydney");
}

export function buildConcretePlaygroundUrl(name: string, city?: string): string {
  const cleanName = name.split("(")[0].trim();
  const citySlug = resolveEditorialCitySlug(city);
  return `https://concreteplayground.com/${citySlug}?s=${encodeURIComponent(cleanName)}`;
}

export function buildGourmetTravellerUrl(name: string): string {
  const cleanName = name.split("(")[0].trim();
  return `https://www.gourmettraveller.com.au/?s=${encodeURIComponent(cleanName)}`;
}

export function buildUrbanListUrl(name: string, city?: string): string {
  const cleanName = name.split("(")[0].trim();
  const citySlug = resolveEditorialCitySlug(city);
  return `https://www.theurbanlist.com/${citySlug}/search?q=${encodeURIComponent(cleanName)}`;
}

export function buildSitchuUrl(name: string): string {
  const cleanName = name.split("(")[0].trim();
  return `https://sitchu.com.au/?s=${encodeURIComponent(cleanName)}`;
}

export function buildUberEatsAuUrl(name: string): string {
  const cleanName = name.split("(")[0].trim();
  return `https://www.ubereats.com/au/search?q=${encodeURIComponent(cleanName)}`;
}

export function buildDoorDashAuUrl(name: string): string {
  const cleanName = name.split("(")[0].trim();
  return `https://www.doordash.com/en-AU/search/store/${encodeURIComponent(cleanName)}/`;
}

export function buildUberRideUrl(
  lat: number,
  lng: number,
  name: string,
  address: string
): string {
  const cleanName = name.split("(")[0].trim();
  return (
    `https://m.uber.com/ul/?action=setPickup&pickup=my_location` +
    `&dropoff[latitude]=${lat.toFixed(6)}` +
    `&dropoff[longitude]=${lng.toFixed(6)}` +
    `&dropoff[nickname]=${encodeURIComponent(cleanName)}` +
    `&dropoff[formatted_address]=${encodeURIComponent(address || `${cleanName}, Sydney NSW`)}`
  );
}

export function buildOsmMapUrl(lat: number, lng: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=18/${lat.toFixed(6)}/${lng.toFixed(6)}`;
}

export function buildAllVenuePlatformUrls(v: {
  name: string;
  neighborhood: string;
  address: string;
  lat: number;
  lng: number;
  city?: string;
  broadsheet_url?: string;
  yelp_alias?: string;
  opentable_rid?: string;
  opentable_slug?: string;
  resy_slug?: string;
  zomato_url?: string;
  tripadvisor_url?: string;
  foursquare_id?: string;
}) {
  return {
    opentable_search: buildOpenTableUrl(v),
    yelp_search: buildYelpAuUrl(v.name, v.neighborhood, v.yelp_alias),
    zomato_search: buildZomatoUrl(v.name, v.neighborhood, v.zomato_url),
    tripadvisor_search: buildTripAdvisorAuUrl(
      v.name,
      v.neighborhood,
      v.tripadvisor_url
    ),
    foursquare_search: buildFoursquareUrl(v.name, v.foursquare_id),
    resy_search: buildResyUrl(v),
    broadsheet_search: buildBroadsheetUrl(v.name, v.city, v.broadsheet_url),
    goodfood_search: buildGoodFoodUrl(v.name),
    timeout_search: buildTimeOutUrl(v.name, v.city),
    concrete_playground_search: buildConcretePlaygroundUrl(v.name, v.city),
    gourmet_traveller_search: buildGourmetTravellerUrl(v.name),
    urban_list_search: buildUrbanListUrl(v.name, v.city),
    sitchu_search: buildSitchuUrl(v.name),
    worlds_best_burgers_url: WORLDS_101_BEST_BURGERS_URL,
    burgerdudes_url: BURGERDUDES_BEST_BURGERS_URL,
    ubereats_search: buildUberEatsAuUrl(v.name),
    doordash_search: buildDoorDashAuUrl(v.name),
    uber_ride: buildUberRideUrl(v.lat, v.lng, v.name, v.address),
    osm_map: buildOsmMapUrl(v.lat, v.lng)
  };
}

export interface OverpassElementLike {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

function approxMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * 111_320;
  const dLng = (lng2 - lng1) * 111_320 * Math.cos((lat1 * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

export function parseOsmOverpassElements(
  elements: OverpassElementLike[],
  targetName: string,
  targetLat: number,
  targetLng: number
): OsmVenueAttributes | undefined {
  if (!Array.isArray(elements) || elements.length === 0) return undefined;

  let best: { el: OverpassElementLike; score: number } | null = null;
  for (const el of elements) {
    const tags = el.tags;
    if (!tags || !tags.name) continue;
    if (
      typeof el.id !== "number" ||
      !Number.isSafeInteger(el.id) ||
      el.id <= 0
    ) {
      continue;
    }
    const nameScore = scoreVenueNameMatch(targetName, tags.name);
    if (nameScore <= 0) continue;

    const eLat = typeof el.lat === "number" ? el.lat : el.center?.lat;
    const eLng = typeof el.lon === "number" ? el.lon : el.center?.lon;
    const dist =
      typeof eLat === "number" && typeof eLng === "number"
        ? approxMeters(targetLat, targetLng, eLat, eLng)
        : 50;

    let richness = 0;
    if (tags.opening_hours) richness += 8;
    if (tags.website || tags["contact:website"]) richness += 6;
    if (tags.phone || tags["contact:phone"]) richness += 4;
    if (tags.wheelchair) richness += 3;
    if (tags.outdoor_seating) richness += 3;

    const score = nameScore + (100 - Math.min(90, dist)) + Math.min(30, richness);
    if (!best || score > best.score) {
      best = { el, score };
    }
  }

  if (!best) return undefined;
  const { el } = best;
  const tags = el.tags || {};
  const osmType =
    el.type === "way" || el.type === "relation" ? el.type : "node";
  const osmId =
    typeof el.id === "number" && Number.isSafeInteger(el.id) && el.id > 0
      ? `${osmType}/${el.id}`
      : undefined;

  const dietary: string[] = [];
  if (tags["diet:vegetarian"] && tags["diet:vegetarian"] !== "no") {
    dietary.push(
      tags["diet:vegetarian"] === "only" ? "100% Vegetarian" : "Vegetarian options"
    );
  }
  if (tags["diet:vegan"] && tags["diet:vegan"] !== "no") {
    dietary.push(
      tags["diet:vegan"] === "only" ? "100% Vegan" : "Vegan options"
    );
  }
  if (tags["diet:halal"] && tags["diet:halal"] !== "no") {
    dietary.push("Halal");
  }
  if (tags["diet:gluten_free"] && tags["diet:gluten_free"] !== "no") {
    dietary.push("Gluten-free");
  }

  let wikipediaUrl: string | undefined;
  if (tags.wikipedia) {
    const parts = tags.wikipedia.split(":");
    if (parts.length === 2 && /^[a-z]{2,5}$/i.test(parts[0])) {
      wikipediaUrl = `https://${parts[0].toLowerCase()}.wikipedia.org/wiki/${encodeURIComponent(parts[1].replace(/\s+/g, "_"))}`;
    }
  }

  const wifiRaw = tags.internet_access || tags.wifi;
  return {
    osmId,
    osmUrl: osmId ? `https://www.openstreetmap.org/${osmId}` : undefined,
    openingHours: tags.opening_hours?.slice(0, 140),
    website: isSafeExternalHttpUrl(tags.website || tags["contact:website"] || tags.url),
    phone: cleanPhoneNumber(tags.phone || tags["contact:phone"]),
    wheelchair: tags.wheelchair,
    outdoorSeating: tags.outdoor_seating,
    takeaway: tags.takeaway,
    delivery: tags.delivery,
    reservation: tags.reservation,
    wifi: wifiRaw,
    dietary: dietary.length > 0 ? dietary : undefined,
    cuisine: tags.cuisine,
    wikipediaUrl,
    lastFetchedAt: new Date().toISOString()
  };
}
