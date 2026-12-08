import {
  haversineKm,
  ICC_ORIGIN,
  isWithinMelbourneBounds,
  isWithinSydneyBounds,
  MELBOURNE_LANDMARKS,
  MELBOURNE_ORIGIN,
  parseNearOrigin,
  SYDNEY_LANDMARKS,
  type OriginPoint
} from "./agent-query";
import { CITY_CONFIGS, type CitySlug } from "./cities";
import type { Venue } from "./types";
import type { XMentionGeo, XMentionInput } from "./x-api";

export type { XMentionGeo, XMentionInput };

export interface ResolvedMentionLocation {
  supported: boolean;
  city: CitySlug;
  cities?: CitySlug[];
  origin: OriginPoint;
  near?: string;
  lat?: number;
  lng?: number;
  customOrigin: boolean;
  multiCityOrigins?: {
    sydney: { origin: OriginPoint; near: string; customOrigin: boolean };
    melbourne: { origin: OriginPoint; near: string; customOrigin: boolean };
  };
  source:
    | "explicit_flag"
    | "text_coords"
    | "text_landmark"
    | "text_venue"
    | "tweet_coords"
    | "tweet_place"
    | "author_location"
    | "default_icc"
    | "unsupported_text"
    | "unsupported_coords"
    | "unsupported_place";
  usedDefaultOrigin: boolean;
  askedNearMe: boolean;
  detectedLabel?: string;
  expansionCitySlug?: string;
}

const NEAR_ME_RE =
  /\b(near me|around me|around here|close by|nearby|closest|walking distance|walkable)\b/i;

const UNSUPPORTED_CITY_ALIASES: Array<{
  pattern: RegExp;
  label: string;
  expansionSlug?: string;
}> = [
  { pattern: /\btokyo\b/i, label: "Tokyo", expansionSlug: "tokyo" },
  {
    pattern: /\b(san francisco|sf|bay area)\b/i,
    label: "San Francisco",
    expansionSlug: "sf"
  },
  { pattern: /\blondon\b/i, label: "London", expansionSlug: "london" },
  {
    pattern: /\b(new york|nyc|manhattan|brooklyn)\b/i,
    label: "New York",
    expansionSlug: "nyc"
  },
  { pattern: /\bbrisbane\b/i, label: "Brisbane" },
  { pattern: /\bperth\b/i, label: "Perth" },
  { pattern: /\badelaide\b/i, label: "Adelaide" },
  { pattern: /\bcanberra\b/i, label: "Canberra" },
  { pattern: /\bauckland\b/i, label: "Auckland" },
  { pattern: /\bsingapore\b/i, label: "Singapore" },
  { pattern: /\bparis\b/i, label: "Paris" },
  { pattern: /\bseoul\b/i, label: "Seoul" },
  { pattern: /\bhong kong\b/i, label: "Hong Kong" }
];

interface LandmarkEntry {
  slug: string;
  phrase: string;
  city: CitySlug;
  origin: OriginPoint;
  isDefault: boolean;
}

const ALL_LANDMARK_ENTRIES: LandmarkEntry[] = [
  ...Object.entries(SYDNEY_LANDMARKS).map(([slug, origin]) => ({
    slug,
    phrase: slug.replace(/-/g, " "),
    city: "sydney" as const,
    origin,
    isDefault: slug === "icc" || slug === "icc-sydney" || slug === "syd"
  })),
  ...Object.entries(MELBOURNE_LANDMARKS).map(([slug, origin]) => ({
    slug,
    phrase: slug.replace(/-/g, " "),
    city: "melbourne" as const,
    origin,
    isDefault:
      slug === "melbourne" ||
      slug === "melb" ||
      slug === "melbourne-cbd" ||
      slug === "flinders" ||
      slug === "flinders-st"
  }))
].sort((a, b) => b.phrase.length - a.phrase.length);

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findLandmarkInText(
  rawText: string,
  preferredCity?: CitySlug
): LandmarkEntry | null {
  const clean = rawText
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return null;

  const hasMelbHint =
    preferredCity === "melbourne" ||
    /\b(melbourne|melb|vic|fitzroy|collingwood|carlton|flinders)\b/i.test(clean);

  // Explicit "chinatown" disambiguation
  if (/\bchinatown\b/i.test(clean) && hasMelbHint) {
    return {
      slug: "chinatown-melbourne",
      phrase: "chinatown",
      city: "melbourne",
      origin: MELBOURNE_LANDMARKS["chinatown-melbourne"],
      isDefault: false
    };
  }

  // Prefer specific suburb/precinct over generic city tokens ("sydney", "melbourne", "cbd")
  const specificEntries = ALL_LANDMARK_ENTRIES.filter(
    (e) =>
      e.slug !== "sydney" &&
      e.slug !== "syd" &&
      e.slug !== "melbourne" &&
      e.slug !== "melb" &&
      e.slug !== "cbd"
  );

  for (const entry of specificEntries) {
    if (preferredCity && entry.city !== preferredCity) continue;
    const re = new RegExp(`(?<![a-z0-9])${escapeRe(entry.phrase)}(?![a-z0-9])`, "i");
    if (re.test(clean)) return entry;
  }

  for (const entry of specificEntries) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRe(entry.phrase)}(?![a-z0-9])`, "i");
    if (re.test(clean)) return entry;
  }

  // Handle "cbd" carefully based on city hint
  if (/\bcbd\b/i.test(clean)) {
    const cbdCity: CitySlug = hasMelbHint ? "melbourne" : "sydney";
    return {
      slug: cbdCity === "melbourne" ? "melbourne-cbd" : "cbd",
      phrase: "cbd",
      city: cbdCity,
      origin: cbdCity === "melbourne" ? MELBOURNE_ORIGIN : SYDNEY_LANDMARKS.cbd,
      isDefault: cbdCity === "melbourne"
    };
  }

  for (const genericSlug of ["melbourne", "melb", "sydney", "syd"] as const) {
    const re = new RegExp(`(?<![a-z0-9])${genericSlug}(?![a-z0-9])`, "i");
    if (re.test(clean)) {
      const city: CitySlug =
        genericSlug === "melbourne" || genericSlug === "melb"
          ? "melbourne"
          : "sydney";
      return {
        slug: genericSlug,
        phrase: genericSlug,
        city,
        origin: city === "melbourne" ? MELBOURNE_ORIGIN : SYDNEY_LANDMARKS[genericSlug],
        isDefault: city === "melbourne" || genericSlug === "syd"
      };
    }
  }

  return null;
}

const SPECIFIC_CITY_LANDMARKS = ALL_LANDMARK_ENTRIES.filter(
  (e) =>
    e.slug !== "sydney" &&
    e.slug !== "syd" &&
    e.slug !== "melbourne" &&
    e.slug !== "melb" &&
    e.slug !== "cbd" &&
    e.slug !== "chinatown" &&
    e.slug !== "chinatown-melbourne"
);

function findCityLandmarkOnly(
  clean: string,
  targetCity: CitySlug
): LandmarkEntry | null {
  for (const entry of SPECIFIC_CITY_LANDMARKS) {
    if (entry.city !== targetCity) continue;
    const re = new RegExp(`(?<![a-z0-9])${escapeRe(entry.phrase)}(?![a-z0-9])`, "i");
    if (re.test(clean)) return entry;
  }

  const genericSlugs =
    targetCity === "melbourne"
      ? (["melbourne", "melb"] as const)
      : (["sydney", "syd"] as const);

  for (const slug of genericSlugs) {
    const re =
      slug === "sydney"
        ? /(?<![a-z0-9])sydney(?!\s+(?:rd|road|st|street)\b)(?![a-z0-9])/i
        : new RegExp(`(?<![a-z0-9])${slug}(?![a-z0-9])`, "i");
    if (re.test(clean)) {
      return {
        slug,
        phrase: slug,
        city: targetCity,
        origin:
          targetCity === "melbourne" ? MELBOURNE_ORIGIN : SYDNEY_LANDMARKS[slug],
        isDefault: targetCity === "melbourne" || slug === "syd"
      };
    }
  }
  return null;
}

function findBothCityLandmarksInText(
  rawText: string
): { sydney: LandmarkEntry; melbourne: LandmarkEntry } | null {
  const clean = rawText
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return null;
  const sydney = findCityLandmarkOnly(clean, "sydney");
  if (!sydney) return null;
  const melbourne = findCityLandmarkOnly(clean, "melbourne");
  if (!melbourne) return null;
  return { sydney, melbourne };
}

function findNearestLandmarkLabel(
  city: CitySlug,
  lat: number,
  lng: number
): string | null {
  const table = city === "melbourne" ? MELBOURNE_LANDMARKS : SYDNEY_LANDMARKS;
  let bestLabel: string | null = null;
  let bestDist = Infinity;
  for (const pt of Object.values(table)) {
    const d = haversineKm(lat, lng, pt.lat, pt.lng);
    if (d < bestDist) {
      bestDist = d;
      bestLabel = pt.label;
    }
  }
  return bestDist <= 2.2 ? bestLabel : null;
}

function detectUnsupportedCityInText(rawText: string): {
  label: string;
  expansionSlug?: string;
} | null {
  for (const candidate of UNSUPPORTED_CITY_ALIASES) {
    const match = rawText.match(candidate.pattern);
    if (!match) continue;
    // Check that it's used as a location ("in tokyo", "near tokyo", "at nyc", "for tokyo", or standalone request)
    const idx = match.index ?? 0;
    const prefix = rawText.slice(Math.max(0, idx - 18), idx).toLowerCase();
    if (
      /\b(?:in|near|around|at|from|to|for|visiting)\s*$/i.test(prefix) ||
      rawText.trim().length <= 45
    ) {
      return {
        label: candidate.label,
        expansionSlug: candidate.expansionSlug
      };
    }
  }
  return null;
}

function findVenueMentionNear(
  rawText: string,
  allVenues: Venue[]
): Venue | null {
  const m = rawText.match(
    /\b(?:near|by|around|next to|close to|outside|from)\s+([A-Za-z0-9'’&.\-\s]{3,45})/i
  );
  if (!m) return null;
  const candidatePhrase = m[1]
    .split(/\b(?:with|for|under|open|tonight|today|tomorrow|that|and|or)\b/i)[0]
    .trim()
    .toLowerCase();
  if (candidatePhrase.length < 4) return null;

  for (const v of allVenues) {
    if (v.tier === "hq" || v.tier === "precinct") continue;
    const nameLow = v.name.toLowerCase();
    const canonLow = v.canonical_name.toLowerCase();
    if (
      nameLow === candidatePhrase ||
      canonLow === candidatePhrase ||
      (candidatePhrase.length >= 5 && nameLow.includes(candidatePhrase))
    ) {
      return v;
    }
  }
  return null;
}

export function resolveMentionLocation(input: {
  mention: XMentionInput;
  explicitNear?: string;
  explicitArea?: string;
  explicitCity?: CitySlug;
  explicitLat?: number;
  explicitLng?: number;
  text?: string;
  sydneyVenues: Venue[];
  melbourneVenues: Venue[];
}): ResolvedMentionLocation {
  const cleanText = (input.text ?? input.mention.text ?? "").trim();
  const askedNearMe = NEAR_ME_RE.test(cleanText);
  const allVenues = [...input.sydneyVenues, ...input.melbourneVenues];

  // 1. Explicit lat/lng flags
  if (
    typeof input.explicitLat === "number" &&
    typeof input.explicitLng === "number"
  ) {
    const lat = input.explicitLat;
    const lng = input.explicitLng;
    if (isWithinSydneyBounds(lat, lng)) {
      const nearLabel = findNearestLandmarkLabel("sydney", lat, lng);
      return {
        supported: true,
        city: "sydney",
        origin: {
          label: nearLabel ?? `${lat.toFixed(4)},${lng.toFixed(4)}`,
          lat,
          lng
        },
        lat,
        lng,
        customOrigin: true,
        source: "explicit_flag",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    if (isWithinMelbourneBounds(lat, lng)) {
      const nearLabel = findNearestLandmarkLabel("melbourne", lat, lng);
      return {
        supported: true,
        city: "melbourne",
        origin: {
          label: nearLabel ?? `${lat.toFixed(4)},${lng.toFixed(4)}`,
          lat,
          lng
        },
        lat,
        lng,
        customOrigin: true,
        source: "explicit_flag",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    return {
      supported: false,
      city: "sydney",
      origin: ICC_ORIGIN,
      customOrigin: false,
      source: "unsupported_coords",
      usedDefaultOrigin: false,
      askedNearMe,
      detectedLabel: `${lat.toFixed(2)}, ${lng.toFixed(2)}`
    };
  }

  // 2. Explicit --near or --area or --city flags
  const explicitOriginRaw = input.explicitNear || input.explicitArea;
  if (explicitOriginRaw) {
    const inferredExplicitCity =
      input.explicitCity ??
      (findLandmarkInText(explicitOriginRaw)?.city || undefined);
    const targetVenues =
      inferredExplicitCity === "melbourne"
        ? input.melbourneVenues
        : inferredExplicitCity === "sydney"
          ? input.sydneyVenues
          : allVenues;
    const parsedNear = parseNearOrigin(targetVenues, {
      near: explicitOriginRaw,
      city: inferredExplicitCity
    });
    if (parsedNear.ok) {
      const city: CitySlug =
        inferredExplicitCity ??
        (isWithinMelbourneBounds(parsedNear.origin.lat, parsedNear.origin.lng)
          ? "melbourne"
          : "sydney");
      return {
        supported: true,
        city,
        origin: parsedNear.origin,
        near: explicitOriginRaw,
        customOrigin: parsedNear.customOrigin,
        source: "explicit_flag",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    const unsupportedExplicit = detectUnsupportedCityInText(explicitOriginRaw);
    if (unsupportedExplicit) {
      return {
        supported: false,
        city: "sydney",
        origin: ICC_ORIGIN,
        customOrigin: false,
        source: "unsupported_text",
        usedDefaultOrigin: false,
        askedNearMe,
        detectedLabel: unsupportedExplicit.label,
        expansionCitySlug: unsupportedExplicit.expansionSlug
      };
    }
  }

  if (input.explicitCity) {
    const defaultOrigin =
      input.explicitCity === "melbourne" ? MELBOURNE_ORIGIN : ICC_ORIGIN;
    // Still look inside text for a landmark/suburb within that city
    const inText = findLandmarkInText(cleanText, input.explicitCity);
    if (inText && inText.city === input.explicitCity) {
      return {
        supported: true,
        city: input.explicitCity,
        origin: inText.origin,
        near: inText.slug,
        customOrigin: !inText.isDefault,
        source: "text_landmark",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    return {
      supported: true,
      city: input.explicitCity,
      origin: defaultOrigin,
      customOrigin: false,
      source: "explicit_flag",
      usedDefaultOrigin: false,
      askedNearMe
    };
  }

  // 3. Inline lat,lng in tweet text
  const coordTextMatch = cleanText.match(
    /(?:^|\s)(-?\d{1,2}\.\d{3,6})\s*,\s*(-?\d{1,3}\.\d{3,6})(?:\s|$)/
  );
  if (coordTextMatch) {
    const lat = Number(coordTextMatch[1]);
    const lng = Number(coordTextMatch[2]);
    if (isWithinSydneyBounds(lat, lng)) {
      const nearLabel = findNearestLandmarkLabel("sydney", lat, lng);
      return {
        supported: true,
        city: "sydney",
        origin: {
          label: nearLabel ?? `${lat.toFixed(4)},${lng.toFixed(4)}`,
          lat,
          lng
        },
        lat,
        lng,
        customOrigin: true,
        source: "text_coords",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    if (isWithinMelbourneBounds(lat, lng)) {
      const nearLabel = findNearestLandmarkLabel("melbourne", lat, lng);
      return {
        supported: true,
        city: "melbourne",
        origin: {
          label: nearLabel ?? `${lat.toFixed(4)},${lng.toFixed(4)}`,
          lat,
          lng
        },
        lat,
        lng,
        customOrigin: true,
        source: "text_coords",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    return {
      supported: false,
      city: "sydney",
      origin: ICC_ORIGIN,
      customOrigin: false,
      source: "unsupported_coords",
      usedDefaultOrigin: false,
      askedNearMe,
      detectedLabel: `${lat.toFixed(2)}, ${lng.toFixed(2)}`
    };
  }

  // 4. Dual-city or single-city landmark / suburb in tweet text
  const bothCities = findBothCityLandmarksInText(cleanText);
  if (bothCities) {
    return {
      supported: true,
      city: "sydney",
      cities: ["sydney", "melbourne"],
      origin: bothCities.sydney.origin,
      near: bothCities.sydney.slug,
      customOrigin: !bothCities.sydney.isDefault,
      multiCityOrigins: {
        sydney: {
          origin: bothCities.sydney.origin,
          near: bothCities.sydney.slug,
          customOrigin: !bothCities.sydney.isDefault
        },
        melbourne: {
          origin: bothCities.melbourne.origin,
          near: bothCities.melbourne.slug,
          customOrigin: !bothCities.melbourne.isDefault
        }
      },
      source: "text_landmark",
      usedDefaultOrigin: false,
      askedNearMe
    };
  }

  const textLandmark = findLandmarkInText(cleanText);
  if (textLandmark) {
    return {
      supported: true,
      city: textLandmark.city,
      origin: textLandmark.origin,
      near: textLandmark.slug,
      customOrigin: !textLandmark.isDefault,
      source: "text_landmark",
      usedDefaultOrigin: false,
      askedNearMe
    };
  }

  // 5. "near <existing venue>" in tweet text
  const textVenue = findVenueMentionNear(cleanText, allVenues);
  if (textVenue) {
    const vCity: CitySlug =
      textVenue.city === "melbourne" ? "melbourne" : "sydney";
    return {
      supported: true,
      city: vCity,
      origin: { label: textVenue.name, lat: textVenue.lat, lng: textVenue.lng },
      near: textVenue.id,
      customOrigin: true,
      source: "text_venue",
      usedDefaultOrigin: false,
      askedNearMe
    };
  }

  // 6. Explicit unsupported city in tweet text
  const unsupportedText = detectUnsupportedCityInText(cleanText);
  if (unsupportedText) {
    return {
      supported: false,
      city: "sydney",
      origin: ICC_ORIGIN,
      customOrigin: false,
      source: "unsupported_text",
      usedDefaultOrigin: false,
      askedNearMe,
      detectedLabel: unsupportedText.label,
      expansionCitySlug: unsupportedText.expansionSlug
    };
  }

  // 7. Tweet geo.coordinates (GeoJSON [lng, lat])
  const geo = input.mention.geo;
  if (geo?.coordinates && geo.coordinates.length === 2) {
    const [lng, lat] = geo.coordinates;
    if (isWithinSydneyBounds(lat, lng)) {
      const label =
        findNearestLandmarkLabel("sydney", lat, lng) ||
        geo.placeName ||
        `${lat.toFixed(4)},${lng.toFixed(4)}`;
      return {
        supported: true,
        city: "sydney",
        origin: { label, lat, lng },
        lat,
        lng,
        customOrigin: true,
        source: "tweet_coords",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    if (isWithinMelbourneBounds(lat, lng)) {
      const label =
        findNearestLandmarkLabel("melbourne", lat, lng) ||
        geo.placeName ||
        `${lat.toFixed(4)},${lng.toFixed(4)}`;
      return {
        supported: true,
        city: "melbourne",
        origin: { label, lat, lng },
        lat,
        lng,
        customOrigin: true,
        source: "tweet_coords",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    return {
      supported: false,
      city: "sydney",
      origin: ICC_ORIGIN,
      customOrigin: false,
      source: "unsupported_coords",
      usedDefaultOrigin: false,
      askedNearMe,
      detectedLabel:
        geo.placeFullName || geo.placeName || `${lat.toFixed(2)}, ${lng.toFixed(2)}`
    };
  }

  // 8. Tweet geo.place (bbox centroid or place name)
  if (geo?.bbox && geo.bbox.length === 4) {
    const [west, south, east, north] = geo.bbox;
    const lat = (south + north) / 2;
    const lng = (west + east) / 2;
    if (isWithinSydneyBounds(lat, lng)) {
      const label =
        findNearestLandmarkLabel("sydney", lat, lng) ||
        geo.placeName ||
        "Sydney";
      return {
        supported: true,
        city: "sydney",
        origin: { label, lat, lng },
        lat,
        lng,
        customOrigin: true,
        source: "tweet_place",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    if (isWithinMelbourneBounds(lat, lng)) {
      const label =
        findNearestLandmarkLabel("melbourne", lat, lng) ||
        geo.placeName ||
        "Melbourne";
      return {
        supported: true,
        city: "melbourne",
        origin: { label, lat, lng },
        lat,
        lng,
        customOrigin: true,
        source: "tweet_place",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    return {
      supported: false,
      city: "sydney",
      origin: ICC_ORIGIN,
      customOrigin: false,
      source: "unsupported_place",
      usedDefaultOrigin: false,
      askedNearMe,
      detectedLabel: geo.placeFullName || geo.placeName || "that area"
    };
  }

  if (geo?.placeFullName || geo?.placeName) {
    const placeText = `${geo.placeName ?? ""} ${geo.placeFullName ?? ""}`.trim();
    const placeLandmark = findLandmarkInText(placeText);
    if (placeLandmark) {
      return {
        supported: true,
        city: placeLandmark.city,
        origin: placeLandmark.origin,
        near: placeLandmark.slug,
        customOrigin: !placeLandmark.isDefault,
        source: "tweet_place",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
    if (geo.countryCode && geo.countryCode.toUpperCase() !== "AU") {
      return {
        supported: false,
        city: "sydney",
        origin: ICC_ORIGIN,
        customOrigin: false,
        source: "unsupported_place",
        usedDefaultOrigin: false,
        askedNearMe,
        detectedLabel: geo.placeFullName || geo.placeName
      };
    }
  }

  // 9. Author profile location fallback (Sydney or Melbourne matches only; overseas visitors still get Sydney ICC default)
  if (input.mention.authorLocation?.trim()) {
    const bioLandmark = findLandmarkInText(input.mention.authorLocation);
    if (bioLandmark) {
      return {
        supported: true,
        city: bioLandmark.city,
        origin: bioLandmark.origin,
        near: bioLandmark.slug,
        customOrigin: !bioLandmark.isDefault,
        source: "author_location",
        usedDefaultOrigin: false,
        askedNearMe
      };
    }
  }

  // 10. Default fallback: ICC Sydney
  return {
    supported: true,
    city: "sydney",
    origin: ICC_ORIGIN,
    near: "icc",
    customOrigin: false,
    source: "default_icc",
    usedDefaultOrigin: true,
    askedNearMe
  };
}

export function mapToCanonicalDropArea(
  city: CitySlug,
  areaOrLandmark?: string
): string {
  const areas = CITY_CONFIGS[city].areas;
  if (!areaOrLandmark || !areaOrLandmark.trim()) {
    return areas[0];
  }
  const low = areaOrLandmark.trim().toLowerCase();

  for (const area of areas) {
    if (area.toLowerCase() === low) return area;
  }

  if (city === "melbourne") {
    if (/\bfitzroy\b/.test(low)) return areas[1];
    if (/\b(collingwood|abbotsford)\b/.test(low)) return areas[2];
    if (/\b(carlton|lygon)\b/.test(low)) return areas[3];
    if (/\b(south yarra|prahran|south melbourne|st kilda)\b/.test(low)) {
      return areas[4];
    }
    if (/\b(richmond|cremorne)\b/.test(low)) return areas[5];
    if (/\bfootscray\b/.test(low)) return areas[6];
    return areas[0];
  }

  if (/\b(cbd|barangaroo|circular quay|wynyard|rocks|martin place)\b/.test(low)) {
    return areas[1];
  }
  if (/\b(haymarket|chinatown|ultimo|darling square|thai town)\b/.test(low)) {
    return areas[2];
  }
  if (/\b(surry hills|darlinghurst|potts point|paddington|woolloomooloo)\b/.test(low)) {
    return areas[3];
  }
  if (/\b(pyrmont|glebe)\b/.test(low)) return areas[4];
  if (/\b(newtown|marrickville|inner west|chippendale|redfern|alexandria|waterloo)\b/.test(low)) {
    return areas[5];
  }
  if (/\b(bondi|coogee|eastern suburbs)\b/.test(low)) return areas[6];
  return areas[0];
}
