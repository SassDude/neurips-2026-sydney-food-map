import { z } from "zod";
import { computeBench, type BenchResult } from "./bench";
import { resolveVenueBooking } from "./bookings";
import { resolveCatalogCuisine } from "./catalog-filters";
import {
  getCityClock,
  getCityOpenStatus,
  getSydneyClock,
  getVenueHoursMeta
} from "./hours";
import { buildAllVenuePlatformUrls } from "./integrations";
import {
  CITY_HUB_PLACE_QUERIES,
  buildDirectDirectionsUrl,
  buildExactGoogleMapsUrl,
  buildNativeInstagramUrl,
  buildTikTokPlaceUrl
} from "./referrals";
import { CITY_CONFIGS, type CitySlug } from "./cities";
import {
  buildDayByDayItinerary,
  buildItineraryMarkdown,
  resolveItineraryCityFromPlaces,
  type ItineraryDay
} from "./itinerary";
import {
  resolveListExportPlaces,
  type ExportableAtlasVenue,
  type ExportableCustomPlace
} from "./list-export";
import type {
  BookingMode,
  BusinessStatus,
  ListAttachedVideo,
  MeetupItem,
  Venue,
  VenueCreator,
  VenueEditorialRef,
  VenueFoodPhoto,
  VenueReviewSnippet
} from "./types";
import { isSafeEditorialUrl, isSafeHttpUrl } from "./url-safety";

export const SITE_BASE_URL = "https://wheresgood.food";

export interface OriginPoint {
  label: string;
  lat: number;
  lng: number;
}

export const ICC_ORIGIN: OriginPoint = {
  label: "ICC Sydney",
  lat: -33.8752,
  lng: 151.1997
};

export const MELBOURNE_ORIGIN: OriginPoint = {
  label: "Melbourne CBD",
  lat: -37.8183,
  lng: 144.9671
};

export const SYDNEY_BOUNDS = {
  minLat: -34.3,
  maxLat: -33.4,
  minLng: 150.2,
  maxLng: 151.6
} as const;

export const MELBOURNE_BOUNDS = {
  minLat: -38.15,
  maxLat: -37.55,
  minLng: 144.65,
  maxLng: 145.35
} as const;

export const SYDNEY_LANDMARKS: Record<string, OriginPoint> = {
  icc: { label: "ICC Sydney", lat: -33.8752, lng: 151.1997 },
  "icc-sydney": { label: "ICC Sydney", lat: -33.8752, lng: 151.1997 },
  "darling-harbour": { label: "Darling Harbour", lat: -33.8732, lng: 151.2007 },
  "darling-square": { label: "Darling Square", lat: -33.8777, lng: 151.2022 },
  haymarket: { label: "Haymarket", lat: -33.8794, lng: 151.2038 },
  chinatown: { label: "Chinatown / Haymarket", lat: -33.8789, lng: 151.2043 },
  "thai-town": { label: "Thai Town / Haymarket", lat: -33.8791, lng: 151.2064 },
  ultimo: { label: "Ultimo", lat: -33.8812, lng: 151.1986 },
  barangaroo: { label: "Barangaroo", lat: -33.8648, lng: 151.2016 },
  cbd: { label: "Sydney CBD", lat: -33.8688, lng: 151.2093 },
  sydney: { label: "Sydney CBD", lat: -33.8688, lng: 151.2093 },
  syd: { label: "ICC Sydney", lat: -33.8752, lng: 151.1997 },
  "town-hall": { label: "Town Hall", lat: -33.8732, lng: 151.2069 },
  qvb: { label: "QVB / Town Hall", lat: -33.8718, lng: 151.2067 },
  "martin-place": { label: "Martin Place", lat: -33.8677, lng: 151.2102 },
  wynyard: { label: "Wynyard", lat: -33.8655, lng: 151.2063 },
  "circular-quay": { label: "Circular Quay", lat: -33.8613, lng: 151.2108 },
  "the-rocks": { label: "The Rocks", lat: -33.8595, lng: 151.2082 },
  central: { label: "Central Station", lat: -33.8832, lng: 151.2065 },
  "surry-hills": { label: "Surry Hills", lat: -33.8824, lng: 151.2107 },
  darlinghurst: { label: "Darlinghurst", lat: -33.8788, lng: 151.2152 },
  "potts-point": { label: "Potts Point", lat: -33.8722, lng: 151.2241 },
  paddington: { label: "Paddington", lat: -33.8848, lng: 151.2266 },
  woolloomooloo: { label: "Woolloomooloo", lat: -33.8712, lng: 151.2202 },
  chippendale: { label: "Chippendale", lat: -33.8857, lng: 151.2008 },
  redfern: { label: "Redfern", lat: -33.8927, lng: 151.2041 },
  waterloo: { label: "Waterloo", lat: -33.8998, lng: 151.2089 },
  alexandria: { label: "Alexandria", lat: -33.9089, lng: 151.1966 },
  pyrmont: { label: "Pyrmont", lat: -33.8705, lng: 151.1937 },
  glebe: { label: "Glebe", lat: -33.8794, lng: 151.1864 },
  newtown: { label: "Newtown", lat: -33.8968, lng: 151.1795 },
  marrickville: { label: "Marrickville", lat: -33.9114, lng: 151.1558 },
  bondi: { label: "Bondi", lat: -33.8915, lng: 151.2767 },
  coogee: { label: "Coogee", lat: -33.9206, lng: 151.2557 },
  manly: { label: "Manly", lat: -33.7975, lng: 151.2869 }
};

export const MELBOURNE_LANDMARKS: Record<string, OriginPoint> = {
  melbourne: { label: "Melbourne CBD", lat: -37.8183, lng: 144.9671 },
  melb: { label: "Melbourne CBD", lat: -37.8183, lng: 144.9671 },
  "melbourne-cbd": { label: "Melbourne CBD", lat: -37.8183, lng: 144.9671 },
  flinders: { label: "Flinders St", lat: -37.8183, lng: 144.9671 },
  "flinders-st": { label: "Flinders St", lat: -37.8183, lng: 144.9671 },
  "flinders-street": { label: "Flinders St Station", lat: -37.8183, lng: 144.9671 },
  "flinders-lane": { label: "Flinders Lane", lat: -37.8165, lng: 144.9669 },
  "federation-square": { label: "Federation Square", lat: -37.8179, lng: 144.9691 },
  "fed-square": { label: "Federation Square", lat: -37.8179, lng: 144.9691 },
  "southern-cross": { label: "Southern Cross", lat: -37.8184, lng: 144.9525 },
  "chinatown-melbourne": { label: "Chinatown Melbourne", lat: -37.8115, lng: 144.9682 },
  fitzroy: { label: "Fitzroy", lat: -37.7988, lng: 144.9787 },
  collingwood: { label: "Collingwood", lat: -37.8027, lng: 144.9891 },
  carlton: { label: "Carlton", lat: -37.8002, lng: 144.9668 },
  "lygon-st": { label: "Lygon St, Carlton", lat: -37.8012, lng: 144.9667 },
  richmond: { label: "Richmond", lat: -37.8189, lng: 145.0017 },
  "south-yarra": { label: "South Yarra", lat: -37.8396, lng: 144.9922 },
  prahran: { label: "Prahran", lat: -37.8511, lng: 144.9936 },
  "south-melbourne": { label: "South Melbourne", lat: -37.8323, lng: 144.9574 },
  footscray: { label: "Footscray", lat: -37.8007, lng: 144.9001 },
  "st-kilda": { label: "St Kilda", lat: -37.8679, lng: 144.9812 },
  brunswick: { label: "Brunswick", lat: -37.7667, lng: 144.9617 },
  northcote: { label: "Northcote", lat: -37.7706, lng: 144.9985 },
  docklands: { label: "Docklands", lat: -37.8147, lng: 144.9461 },
  southbank: { label: "Southbank", lat: -37.8229, lng: 144.9647 },
  abbotsford: { label: "Abbotsford", lat: -37.8035, lng: 144.9994 },
  cremorne: { label: "Cremorne", lat: -37.8268, lng: 144.9932 }
};

export const VALID_DIETARY_TAGS = [
  "vegetarian",
  "gluten_free",
  "halal_friendly",
  "groups_6_plus",
  "walk_in"
] as const;

export const VALID_PRICE_TIERS = ["$", "$$", "$$$", "$$$$"] as const;
export const VALID_MOODS = [
  "open_close",
  "coffee",
  "lunch",
  "dinner",
  "deal",
  "bars"
] as const;

const PRICE_RANK: Record<string, number> = {
  $: 1,
  $$: 2,
  $$$: 3,
  $$$$: 4
};

const DIETARY_ALIASES: Record<string, string> = {
  veg: "vegetarian",
  veggie: "vegetarian",
  vegetarian: "vegetarian",
  gf: "gluten_free",
  "gluten-free": "gluten_free",
  "gluten free": "gluten_free",
  gluten_free: "gluten_free",
  halal: "halal_friendly",
  "halal-friendly": "halal_friendly",
  "halal friendly": "halal_friendly",
  halal_friendly: "halal_friendly",
  group: "groups_6_plus",
  groups: "groups_6_plus",
  "groups-6-plus": "groups_6_plus",
  "groups 6+": "groups_6_plus",
  "large-group": "groups_6_plus",
  "large group": "groups_6_plus",
  groups_6_plus: "groups_6_plus",
  walkin: "walk_in",
  "walk-in": "walk_in",
  "walk in": "walk_in",
  "no-booking": "walk_in",
  "no booking": "walk_in",
  walk_in: "walk_in"
};

export const CUISINE_ALIASES: Record<string, string> = {
  bar: "Pubs & Wine Bars",
  bars: "Pubs & Wine Bars",
  pub: "Pubs & Wine Bars",
  pubs: "Pubs & Wine Bars",
  wine: "Pubs & Wine Bars",
  "wine bar": "Pubs & Wine Bars",
  "wine bars": "Pubs & Wine Bars",
  cocktail: "Pubs & Wine Bars",
  cocktails: "Pubs & Wine Bars",
  coffee: "Coffee & Brunch",
  cafe: "Coffee & Brunch",
  cafes: "Coffee & Brunch",
  brunch: "Coffee & Brunch",
  bakery: "Bakery & Croissants",
  pastry: "Bakery & Croissants",
  pastries: "Bakery & Croissants",
  croissant: "Bakery & Croissants",
  croissants: "Bakery & Croissants",
  steak: "Steakhouse & Grill",
  steakhouse: "Steakhouse & Grill",
  grill: "Steakhouse & Grill",
  chinese: "Chinese & Cantonese",
  cantonese: "Chinese & Cantonese",
  "yum cha": "Chinese & Cantonese",
  "dim sum": "Chinese & Cantonese",
  dumpling: "Chinese & Cantonese",
  dumplings: "Chinese & Cantonese",
  seafood: "Seafood & Oysters",
  oyster: "Seafood & Oysters",
  oysters: "Seafood & Oysters",
  fish: "Seafood & Oysters",
  dessert: "Gelato & Desserts",
  desserts: "Gelato & Desserts",
  gelato: "Gelato & Desserts",
  "ice cream": "Gelato & Desserts",
  malaysian: "Malaysian & SE Asian",
  thai: "Malaysian & SE Asian",
  "se asian": "Malaysian & SE Asian",
  "southeast asian": "Malaysian & SE Asian",
  laksa: "Malaysian & SE Asian",
  french: "French & Italian",
  italian: "French & Italian",
  pasta: "French & Italian",
  pizza: "French & Italian",
  burger: "Burgers & Casual",
  burgers: "Burgers & Casual",
  casual: "Burgers & Casual",
  japanese: "Japanese",
  ramen: "Japanese",
  sushi: "Japanese",
  izakaya: "Japanese",
  korean: "Korean",
  kbbq: "Korean",
  vietnamese: "Vietnamese",
  pho: "Vietnamese",
  "banh mi": "Vietnamese"
};

export interface LiveVenueStatusRow {
  venueId: string;
  name: string;
  address: string;
  cuisine: string;
  neighborhood: string;
  googlePlaceId?: string;
  businessStatus: BusinessStatus;
  googleRating?: number;
  googleReviews?: number;
  sentimentScore?: number;
  hot30d: boolean;
  hoursSummary?: string;
  lastVerifiedAt: number;
}

export interface LiveCommunityVenueRow {
  id: string;
  city?: CitySlug;
  name: string;
  neighborhood: string;
  cuisine: string;
  address: string;
  lat: number;
  lng: number;
  price: string;
  tips: string;
  instagramHandle?: string;
  sourceUrl?: string;
  submittedByName: string;
  createdAt: number;
}

export interface LiveMeetupsPayload {
  meetups: MeetupItem[];
  countsByKey?: Record<string, { going: number; interested: number }>;
}

const VenueQueryShape = {
  city: z.enum(["sydney", "melbourne"]).optional(),
  q: z.string().trim().max(120).optional(),
  cuisine: z.string().trim().max(60).optional(),
  area: z.string().trim().max(60).optional(),
  dietary: z.array(z.string().trim().max(32)).max(6).optional(),
  price: z.array(z.enum(VALID_PRICE_TIERS)).max(4).optional(),
  maxPrice: z.enum(VALID_PRICE_TIERS).optional(),
  creator: z.string().trim().max(40).optional(),
  source: z.string().trim().max(40).optional(),
  openNow: z.boolean().optional(),
  deals: z.boolean().optional(),
  hot: z.boolean().optional(),
  bookable: z.boolean().optional(),
  inAppBookable: z.boolean().optional(),
  tier: z
    .enum(["Must Visit", "Need to Try", "Strong Pick", "Local Gem"])
    .optional(),
  grade: z.enum(["S", "A", "B", "C"]).optional(),
  minScore: z.number().min(0).max(100).optional(),
  minRating: z.number().min(0).max(5).optional(),
  minCitations: z.number().int().min(0).max(100).optional(),
  near: z.string().trim().max(80).optional(),
  lat: z.number().finite().optional(),
  lng: z.number().finite().optional(),
  maxDistanceKm: z.number().min(0.05).max(50).optional(),
  maxWalkMin: z.number().int().min(1).max(240).optional(),
  mood: z.enum(VALID_MOODS).optional(),
  sort: z.enum(["bench", "distance", "rating", "citations"]).default("bench"),
  limit: z.number().int().min(1).max(50).default(15),
  offset: z.number().int().min(0).max(500).default(0),
  includeClosed: z.boolean().default(false),
  includeNonDining: z.boolean().default(false)
};

export const VenueQuerySchema = z.object(VenueQueryShape);
export type VenueQueryParams = z.infer<typeof VenueQuerySchema>;
export type VenueQueryInput = z.input<typeof VenueQuerySchema>;

export const PickQuerySchema = z.object({
  ...VenueQueryShape,
  groupSize: z.number().int().min(1).max(30).optional(),
  count: z.number().int().min(1).max(5).default(3)
});
export type PickQueryParams = z.infer<typeof PickQuerySchema>;
export type PickQueryInput = z.input<typeof PickQuerySchema>;

export const MeetupQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  date: z.string().trim().max(32).optional(),
  area: z.string().trim().max(60).optional(),
  officialOnly: z.boolean().optional(),
  hasOpenSeats: z.boolean().optional(),
  bookingMode: z
    .enum([
      "standard",
      "host_first_table",
      "host_eatclub",
      "official_side_event"
    ])
    .optional(),
  includePast: z.boolean().default(false),
  limit: z.number().int().min(1).max(50).default(20)
});
export type MeetupQueryParams = z.infer<typeof MeetupQuerySchema>;
export type MeetupQueryInput = z.input<typeof MeetupQuerySchema>;

export interface CompactVenue {
  id: string;
  city?: CitySlug;
  name: string;
  cuisine: string;
  neighborhood: string;
  address: string;
  price?: string;
  businessStatus: BusinessStatus;
  benchScore: number;
  benchGrade: BenchResult["grade"];
  benchTier: BenchResult["tier"];
  googleRating?: number;
  googleReviews?: number;
  citations: number;
  hot30d: boolean;
  openNow: boolean;
  openLabel: string;
  hoursVerified: boolean;
  quietWindow?: string;
  distanceKm: number;
  walkMin: number;
  originLabel: string;
  dietaryTags: string[];
  deal?: {
    badge: string;
    platforms: Array<"eatclub" | "first_table">;
    url?: string;
  };
  tips: string;
  watchOut?: string;
  bookingMode: BookingMode;
  inAppBookable: boolean;
  bookingUrl?: string;
  bookingProvider?: string;
  editorialBadges?: string[];
  url: string;
  googleMapsUrl?: string;
  directionsUrl?: string;
}

export interface VenueDetail extends CompactVenue {
  bookingNote?: string;
  benchBreakdown: BenchResult["breakdown"];
  hoursSummary: string;
  busyPeak: string;
  sentimentScore?: number;
  sentimentLabel?: string;
  pros: string[];
  recentReviewSummary?: string;
  tiktokBuzz?: string;
  instagramHandle?: string;
  sources: string[];
  creators: VenueCreator[];
  featuredReviews: VenueReviewSnippet[];
  editorialRefs?: VenueEditorialRef[];
  editorialGuideUrls?: {
    broadsheet?: string;
    goodfood?: string;
    timeout?: string;
    concretePlayground?: string;
    gourmetTraveller?: string;
    urbanList?: string;
    sitchu?: string;
  };
  appleMapsUrl?: string;
  directionsFromIccUrl?: string;
  instagramUrl?: string;
  lastVerifiedLabel: string;
  lat: number;
  lng: number;
}

export interface PickedVenueItem extends CompactVenue {
  pickScore: number;
  reasons: string[];
}

export interface CompactMeetupItem {
  id: string;
  title: string;
  venueId?: string;
  venueName: string;
  neighborhood: string;
  startsAtIso: string;
  dateGroup: string;
  timeLabel: string;
  hostName: string;
  seatsTotal: number;
  rsvpCount: number;
  interestedCount: number;
  seatsRemaining: number;
  bookingMode: MeetupItem["bookingMode"];
  dealNote?: string;
  externalUrl?: string;
  sourceLabel: string;
  description: string;
  isOfficialSideEvent: boolean;
  url: string;
}

export function haversineKm(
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

export function estimateWalkMin(distKm: number): number {
  return Math.max(1, Math.round((distKm / 4.8) * 60));
}

export function isWithinCityBounds(city: CitySlug, lat: number, lng: number): boolean {
  const bounds = city === "melbourne" ? MELBOURNE_BOUNDS : SYDNEY_BOUNDS;
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= bounds.minLat &&
    lat <= bounds.maxLat &&
    lng >= bounds.minLng &&
    lng <= bounds.maxLng
  );
}

export function isWithinSydneyBounds(lat: number, lng: number): boolean {
  return isWithinCityBounds("sydney", lat, lng);
}

export function isWithinMelbourneBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= MELBOURNE_BOUNDS.minLat &&
    lat <= MELBOURNE_BOUNDS.maxLat &&
    lng >= MELBOURNE_BOUNDS.minLng &&
    lng <= MELBOURNE_BOUNDS.maxLng
  );
}

export function inferCityFromOriginInput(opts: {
  city?: CitySlug;
  near?: string;
  area?: string;
  lat?: number;
  lng?: number;
}): CitySlug | undefined {
  if (opts.city === "melbourne" || opts.city === "sydney") return opts.city;
  if (
    typeof opts.lat === "number" &&
    typeof opts.lng === "number" &&
    Number.isFinite(opts.lat) &&
    Number.isFinite(opts.lng)
  ) {
    if (isWithinMelbourneBounds(opts.lat, opts.lng)) return "melbourne";
    if (isWithinSydneyBounds(opts.lat, opts.lng)) return "sydney";
  }
  const nearRaw = opts.near?.trim();
  if (nearRaw) {
    const coordMatch = nearRaw.match(
      /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/
    );
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lng = Number(coordMatch[2]);
      if (isWithinMelbourneBounds(lat, lng)) return "melbourne";
      if (isWithinSydneyBounds(lat, lng)) return "sydney";
    }
    const slug = nearRaw
      .toLowerCase()
      .replace(/['"]/g, "")
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-");
    if (MELBOURNE_LANDMARKS[slug]) return "melbourne";
    if (SYDNEY_LANDMARKS[slug]) return "sydney";
  }
  const areaRaw = opts.area?.trim().toLowerCase();
  if (areaRaw) {
    const areaSlug = areaRaw
      .replace(/['"]/g, "")
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-");
    if (MELBOURNE_LANDMARKS[areaSlug]) return "melbourne";
    if (SYDNEY_LANDMARKS[areaSlug]) return "sydney";
    for (const [k, pt] of Object.entries(MELBOURNE_LANDMARKS)) {
      if (
        areaRaw.includes(k.replace(/-/g, " ")) ||
        areaRaw.includes(pt.label.toLowerCase())
      ) {
        return "melbourne";
      }
    }
  }
  return undefined;
}

/**
 * Truncate text safely without slicing in the middle of a UTF-16 surrogate pair.
 */
function truncateSafe(raw: string, maxUnits: number): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= maxUnits) return clean;
  const budget = Math.max(1, maxUnits - 3);
  let end = budget;
  if (end > 0) {
    const code = clean.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) {
      end -= 1;
    }
  }
  return `${clean.slice(0, end).trimEnd()}...`;
}

export function normalizeDietaryTag(raw: string): string {
  const clean = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (DIETARY_ALIASES[clean]) return DIETARY_ALIASES[clean];
  return clean.replace(/[\s-]+/g, "_");
}

export function parseNearOrigin(
  venues: Venue[],
  opts: { near?: string; lat?: number; lng?: number; city?: CitySlug }
):
  | { ok: true; origin: OriginPoint; customOrigin: boolean }
  | { ok: false; error: string } {
  const city: CitySlug = opts.city === "melbourne" ? "melbourne" : "sydney";
  const defaultOrigin = city === "melbourne" ? MELBOURNE_ORIGIN : ICC_ORIGIN;
  const landmarks = city === "melbourne" ? MELBOURNE_LANDMARKS : SYDNEY_LANDMARKS;
  const boundsLabel =
    city === "melbourne" ? "Greater Melbourne" : "Greater Sydney";

  const hasLat = opts.lat !== undefined;
  const hasLng = opts.lng !== undefined;
  if (hasLat !== hasLng) {
    return {
      ok: false,
      error: "Both lat and lng must be provided together."
    };
  }

  const supportsMelbourne =
    opts.city === "melbourne" ||
    (!opts.city && venues.some((v) => v.city === "melbourne"));

  const validateCoords = (lat: number, lng: number): string | null => {
    if (opts.city === "melbourne") {
      return isWithinMelbourneBounds(lat, lng)
        ? null
        : "Coordinates must be within the Greater Melbourne area.";
    }
    if (opts.city === "sydney") {
      return isWithinSydneyBounds(lat, lng)
        ? null
        : "Coordinates must be within the Greater Sydney area.";
    }
    if (isWithinSydneyBounds(lat, lng)) return null;
    if (supportsMelbourne && isWithinMelbourneBounds(lat, lng)) return null;
    return "Coordinates must be within the Greater Sydney area.";
  };

  if (hasLat && hasLng) {
    const lat = opts.lat as number;
    const lng = opts.lng as number;
    const coordErr = validateCoords(lat, lng);
    if (coordErr) {
      return { ok: false, error: coordErr };
    }
    return {
      ok: true,
      origin: {
        label: `${lat.toFixed(4)},${lng.toFixed(4)}`,
        lat,
        lng
      },
      customOrigin: true
    };
  }

  const nearRaw = opts.near?.trim();
  if (!nearRaw) {
    return { ok: true, origin: defaultOrigin, customOrigin: false };
  }

  const coordMatch = nearRaw.match(
    /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/
  );
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    const coordErr = validateCoords(lat, lng);
    if (coordErr) {
      return { ok: false, error: coordErr };
    }
    return {
      ok: true,
      origin: {
        label: `${lat.toFixed(4)},${lng.toFixed(4)}`,
        lat,
        lng
      },
      customOrigin: true
    };
  }

  const slug = nearRaw
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-");

  if (opts.city === "melbourne") {
    const melbLandmark =
      slug === "chinatown"
        ? MELBOURNE_LANDMARKS["chinatown-melbourne"]
        : slug === "cbd"
          ? MELBOURNE_ORIGIN
          : MELBOURNE_LANDMARKS[slug];
    if (melbLandmark) {
      const isDefaultMelb =
        slug === "cbd" ||
        slug === "melbourne" ||
        slug === "melb" ||
        slug === "melbourne-cbd" ||
        slug === "flinders" ||
        slug === "flinders-st";
      return {
        ok: true,
        origin: melbLandmark,
        customOrigin: !isDefaultMelb
      };
    }
  } else {
    const landmark = SYDNEY_LANDMARKS[slug];
    if (landmark) {
      const isDefaultIcc =
        slug === "icc" || slug === "icc-sydney" || slug === "syd";
      return {
        ok: true,
        origin: landmark,
        customOrigin: !isDefaultIcc
      };
    }
    if (supportsMelbourne && MELBOURNE_LANDMARKS[slug]) {
      const isDefaultMelb =
        slug === "melbourne" ||
        slug === "melb" ||
        slug === "melbourne-cbd" ||
        slug === "flinders" ||
        slug === "flinders-st";
      return {
        ok: true,
        origin: MELBOURNE_LANDMARKS[slug],
        customOrigin: !isDefaultMelb
      };
    }
  }

  const lower = nearRaw.toLowerCase();
  const matchedVenue = venues.find(
    (v) =>
      v.id.toLowerCase() === lower ||
      v.id.toLowerCase() === slug ||
      v.name.toLowerCase() === lower ||
      v.canonical_name.toLowerCase() === lower
  );
  if (matchedVenue) {
    return {
      ok: true,
      origin: {
        label: matchedVenue.name,
        lat: matchedVenue.lat,
        lng: matchedVenue.lng
      },
      customOrigin: true
    };
  }

  const landmarkHint =
    opts.city === "melbourne"
      ? "Melbourne landmark (cbd, flinders-lane, fitzroy, collingwood, carlton, richmond, south-yarra)"
      : "Sydney landmark (icc, haymarket, cbd, barangaroo, surry-hills)";
  return {
    ok: false,
    error: `Unknown origin "${nearRaw}". Use a ${landmarkHint}, a venue ID, or "lat,lng".`
  };
}

/**
 * Merge live Convex venue status overrides, approved community venues, and live meetups
 * without mutating the cached static atlas objects.
 */
export function mergeLiveOverlay(
  base: { venues: Venue[]; realEvents: MeetupItem[] },
  overlay?: {
    statuses?: LiveVenueStatusRow[];
    communityVenues?: LiveCommunityVenueRow[];
    liveMeetups?: LiveMeetupsPayload | null;
  }
): { venues: Venue[]; meetups: MeetupItem[] } {
  const statusByVenueId = new Map<string, LiveVenueStatusRow>();
  for (const row of overlay?.statuses ?? []) {
    if (row && typeof row.venueId === "string") {
      statusByVenueId.set(row.venueId, row);
    }
  }

  const mergedVenues: Venue[] = base.venues.map((v) => {
    const live = statusByVenueId.get(v.id);
    if (!live) return v;

    const patched: Venue = { ...v };
    if (live.businessStatus && live.businessStatus !== "UNVERIFIED") {
      patched.business_status = live.businessStatus;
      if (live.businessStatus === "CLOSED_PERMANENTLY") {
        patched.last_verified_label = "Closed permanently (Google Places)";
      } else if (live.businessStatus === "CLOSED_TEMPORARILY") {
        patched.last_verified_label = "Temporarily closed (Google Places)";
      } else {
        patched.last_verified_label = "Open · Live Google Places check";
      }
    }
    if (typeof live.googleRating === "number") {
      patched.google_rating = live.googleRating;
    }
    if (typeof live.googleReviews === "number") {
      patched.google_reviews = live.googleReviews;
    }
    if (typeof live.sentimentScore === "number") {
      patched.sentiment_score = live.sentimentScore;
    }
    if (typeof live.hoursSummary === "string" && live.hoursSummary.trim()) {
      patched.hours_summary = live.hoursSummary;
    }
    return patched;
  });

  const existingIds = new Set(mergedVenues.map((v) => v.id));
  const community = overlay?.communityVenues ?? [];
  let extraRank = mergedVenues.length;
  for (const c of community) {
    if (!c || !c.id || existingIds.has(c.id)) continue;
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng)) continue;
    existingIds.add(c.id);
    extraRank += 1;

    const venueCity: CitySlug = c.city === "melbourne" ? "melbourne" : "sydney";
    const cityOrigin = venueCity === "melbourne" ? MELBOURNE_ORIGIN : ICC_ORIGIN;
    const distKm = Number(
      haversineKm(cityOrigin.lat, cityOrigin.lng, c.lat, c.lng).toFixed(2)
    );
    const walkMin = Math.max(3, Math.round((distKm / 4.8) * 60));
    const safeSource =
      c.sourceUrl && isSafeHttpUrl(c.sourceUrl) ? c.sourceUrl : undefined;
    const handleSlug =
      c.submittedByName.toLowerCase().replace(/[^a-z0-9]/g, "") || "community";

    mergedVenues.push({
      id: c.id,
      city: venueCity,
      canonical_name: c.name,
      name: c.name,
      rank: extraRank,
      tier: "community",
      citations: 1,
      recent_30d_mentions: 1,
      hot_30d: false,
      business_status: "OPERATIONAL",
      last_verified_label: "Community Added",
      category: c.cuisine,
      cuisine: c.cuisine,
      neighborhood: c.neighborhood,
      address: c.address,
      lat: c.lat,
      lng: c.lng,
      dist_km: distKm,
      walk_min: walkMin,
      transit_label: `${walkMin}m walk from ${CITY_CONFIGS[venueCity].hubShort}`,
      tips: c.tips,
      price: c.price,
      pros: [`Added by ${c.submittedByName}`],
      dietary_tags: [],
      instagram_handle: c.instagramHandle,
      sources: ["community"],
      handles: [
        {
          handle: `@${handleSlug}`,
          url: safeSource || SITE_BASE_URL
        }
      ],
      creators: [],
      photos: [] as VenueFoodPhoto[],
      tiktok_videos: [],
      instagram_reels: [],
      youtube_videos: [],
      featured_reviews: [
        {
          source: "x",
          author: c.submittedByName,
          snippet: c.tips,
          dateLabel: "Just added",
          url: safeSource
        }
      ],
      urls: {
        ...buildAllVenuePlatformUrls({
          name: c.name,
          neighborhood: c.neighborhood,
          address: c.address,
          lat: c.lat,
          lng: c.lng,
          city: c.city === "melbourne" ? "melbourne" : "sydney"
        }),
        google_maps_exact: buildExactGoogleMapsUrl(
          c.lat,
          c.lng,
          c.name,
          undefined,
          c.address,
          c.neighborhood,
          c.city === "melbourne" ? "melbourne" : "sydney"
        ),
        directions_from_here: buildDirectDirectionsUrl(
          c.lat,
          c.lng,
          undefined,
          undefined,
          c.name,
          c.address,
          c.neighborhood,
          undefined,
          undefined,
          c.city === "melbourne" ? "melbourne" : "sydney"
        ),
        directions_from_icc: buildDirectDirectionsUrl(
          c.lat,
          c.lng,
          cityOrigin.lat,
          cityOrigin.lng,
          c.name,
          c.address,
          c.neighborhood,
          undefined,
          CITY_HUB_PLACE_QUERIES[c.city === "melbourne" ? "melbourne" : "sydney"],
          c.city === "melbourne" ? "melbourne" : "sydney"
        ),
        apple_maps: `https://maps.apple.com/?ll=${c.lat.toFixed(6)},${c.lng.toFixed(6)}&q=${encodeURIComponent(c.name)}`,
        tiktok_search: buildTikTokPlaceUrl(
          c.name,
          c.neighborhood,
          c.city === "melbourne" ? "melbourne" : "sydney"
        ),
        instagram_direct: buildNativeInstagramUrl(
          c.name,
          c.instagramHandle,
          c.city === "melbourne" ? "melbourne" : "sydney"
        ),
        google_reviews: buildExactGoogleMapsUrl(
          c.lat,
          c.lng,
          c.name,
          undefined,
          c.address,
          c.neighborhood,
          c.city === "melbourne" ? "melbourne" : "sydney"
        )
      }
    });
  }

  const countsByKey = overlay?.liveMeetups?.countsByKey;
  const baseOfficial = base.realEvents.map((m) => {
    const liveCounts = countsByKey?.[m.id];
    if (!liveCounts) return { ...m };
    return {
      ...m,
      rsvpCount: liveCounts.going,
      interestedCount: liveCounts.interested
    };
  });
  const communityMeetups = (overlay?.liveMeetups?.meetups ?? []).map((m) => ({
    ...m
  }));

  return {
    venues: mergedVenues,
    meetups: [...communityMeetups, ...baseOfficial]
  };
}

function parseBoolParam(raw: string | null): unknown {
  if (raw === null) return undefined;
  const clean = raw.trim().toLowerCase();
  if (clean === "") return undefined;
  if (clean === "true" || clean === "1" || clean === "yes") return true;
  if (clean === "false" || clean === "0" || clean === "no") return false;
  return raw;
}

function parseNumParam(raw: string | null): unknown {
  if (raw === null) return undefined;
  const clean = raw.trim();
  if (clean === "") return undefined;
  const n = Number(clean);
  return Number.isFinite(n) ? n : raw;
}

function parseListParam(searchParams: URLSearchParams, key: string): string[] | undefined {
  const all = searchParams.getAll(key);
  if (all.length === 0) return undefined;
  const items = all
    .flatMap((v) => v.split(","))
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function extractBaseVenueParams(searchParams: URLSearchParams): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const strKeys = [
    "city",
    "q",
    "cuisine",
    "area",
    "maxPrice",
    "creator",
    "source",
    "tier",
    "grade",
    "near",
    "mood",
    "sort"
  ] as const;
  for (const key of strKeys) {
    const val = searchParams.get(key);
    if (val !== null && val.trim() !== "") out[key] = val;
  }

  const boolKeys = [
    "openNow",
    "deals",
    "hot",
    "bookable",
    "inAppBookable",
    "includeClosed",
    "includeNonDining"
  ] as const;
  for (const key of boolKeys) {
    const parsed = parseBoolParam(searchParams.get(key));
    if (parsed !== undefined) out[key] = parsed;
  }

  const numKeys = [
    "minScore",
    "minRating",
    "minCitations",
    "lat",
    "lng",
    "maxDistanceKm",
    "maxWalkMin",
    "limit",
    "offset"
  ] as const;
  for (const key of numKeys) {
    const parsed = parseNumParam(searchParams.get(key));
    if (parsed !== undefined) out[key] = parsed;
  }

  const dietary = parseListParam(searchParams, "dietary");
  if (dietary) out.dietary = dietary;

  const price = parseListParam(searchParams, "price");
  if (price) out.price = price;

  return out;
}

export function parseVenueSearchParams(searchParams: URLSearchParams) {
  return VenueQuerySchema.safeParse(extractBaseVenueParams(searchParams));
}

export function parsePickSearchParams(searchParams: URLSearchParams) {
  const raw = extractBaseVenueParams(searchParams);
  const groupSize = parseNumParam(searchParams.get("groupSize"));
  if (groupSize !== undefined) raw.groupSize = groupSize;
  const count = parseNumParam(searchParams.get("count"));
  if (count !== undefined) raw.count = count;
  return PickQuerySchema.safeParse(raw);
}

export function parseMeetupSearchParams(searchParams: URLSearchParams) {
  const raw: Record<string, unknown> = {};
  for (const key of ["q", "date", "area", "bookingMode"] as const) {
    const val = searchParams.get(key);
    if (val !== null && val.trim() !== "") raw[key] = val;
  }
  for (const key of ["officialOnly", "hasOpenSeats", "includePast"] as const) {
    const val = parseBoolParam(searchParams.get(key));
    if (val !== undefined) raw[key] = val;
  }
  const limit = parseNumParam(searchParams.get("limit"));
  if (limit !== undefined) raw.limit = limit;
  return MeetupQuerySchema.safeParse(raw);
}

function computeDistanceFromOrigin(
  venue: Venue,
  origin: OriginPoint,
  customOrigin: boolean
): { distanceKm: number; walkMin: number } {
  if (!customOrigin && venue.dist_km > 0) {
    const distanceKm = Number(venue.dist_km.toFixed(2));
    const walkMin =
      venue.walk_min > 0 ? venue.walk_min : estimateWalkMin(distanceKm);
    return { distanceKm, walkMin };
  }
  const rawKm = haversineKm(origin.lat, origin.lng, venue.lat, venue.lng);
  const distanceKm = Number(rawKm.toFixed(2));
  const walkMin = estimateWalkMin(distanceKm);
  return { distanceKm, walkMin };
}

export function toCompactVenue(
  venue: Venue,
  origin: OriginPoint,
  customOrigin: boolean,
  now: Date = new Date()
): CompactVenue {
  const venueCity: CitySlug = venue.city === "melbourne" ? "melbourne" : "sydney";
  const bench = computeBench(venue);
  const openStatus = getCityOpenStatus(venue, now);
  const hoursMeta = getVenueHoursMeta(venue, now);
  const { distanceKm, walkMin } = computeDistanceFromOrigin(
    venue,
    origin,
    customOrigin
  );

  const safeGoogleMapsUrl = isSafeHttpUrl(venue.urls.google_maps_exact)
    ? venue.urls.google_maps_exact
    : undefined;
  const rawDirections = customOrigin
    ? buildDirectDirectionsUrl(
        venue.lat,
        venue.lng,
        origin.lat,
        origin.lng,
        venue.name,
        venue.address,
        venue.neighborhood,
        venue.google_place_id,
        undefined,
        venue.city
      )
    : venue.urls.directions_from_icc;
  const safeDirectionsUrl = isSafeHttpUrl(rawDirections)
    ? rawDirections
    : undefined;
  const resolvedBooking = resolveVenueBooking(venue);
  const safeBookingUrl =
    resolvedBooking.externalUrl && isSafeHttpUrl(resolvedBooking.externalUrl)
      ? resolvedBooking.externalUrl
      : venue.booking_url && isSafeHttpUrl(venue.booking_url)
        ? venue.booking_url
        : undefined;
  const bookingProvider = resolvedBooking.provider || venue.booking_provider;

  const deal = venue.deal
    ? {
        badge: venue.deal.badge,
        platforms: venue.deal.platforms,
        ...(isSafeHttpUrl(venue.deal.url) ? { url: venue.deal.url } : {})
      }
    : undefined;

  const editorialBadges = (venue.editorial_refs ?? [])
    .filter((r) => isSafeEditorialUrl(r.url))
    .map((r) => r.badge)
    .slice(0, 4);

  const compact: CompactVenue = {
    id: venue.id,
    city: venueCity,
    name: venue.name,
    cuisine: venue.cuisine,
    neighborhood: venue.neighborhood,
    address: venue.address,
    ...(venue.price ? { price: venue.price } : {}),
    businessStatus: venue.business_status,
    benchScore: bench.score,
    benchGrade: bench.grade,
    benchTier: bench.tier,
    ...(typeof venue.google_rating === "number"
      ? { googleRating: venue.google_rating }
      : {}),
    ...(typeof venue.google_reviews === "number"
      ? { googleReviews: venue.google_reviews }
      : {}),
    citations: venue.citations,
    hot30d: venue.hot_30d,
    openNow: openStatus.isOpenNow,
    openLabel: openStatus.label,
    hoursVerified: openStatus.isVerifiedHours,
    ...(hoursMeta.quiet_window ? { quietWindow: hoursMeta.quiet_window } : {}),
    distanceKm,
    walkMin,
    originLabel: origin.label,
    dietaryTags: [...venue.dietary_tags],
    ...(deal ? { deal } : {}),
    tips: truncateSafe(venue.tips || "", 240),
    ...(venue.watch_out ? { watchOut: truncateSafe(venue.watch_out, 180) } : {}),
    bookingMode: resolvedBooking.mode,
    inAppBookable: resolvedBooking.mode === "embedded",
    ...(safeBookingUrl ? { bookingUrl: safeBookingUrl } : {}),
    ...(safeBookingUrl && bookingProvider
      ? { bookingProvider }
      : {}),
    ...(editorialBadges.length > 0 ? { editorialBadges } : {}),
    url: `${SITE_BASE_URL}${venueCity === "melbourne" ? "/melbourne" : "/"}?venue=${encodeURIComponent(venue.id)}`,
    ...(safeGoogleMapsUrl ? { googleMapsUrl: safeGoogleMapsUrl } : {}),
    ...(safeDirectionsUrl ? { directionsUrl: safeDirectionsUrl } : {})
  };

  return compact;
}

export function toVenueDetail(
  venue: Venue,
  now: Date = new Date()
): VenueDetail {
  const bench = computeBench(venue);
  const hoursMeta = getVenueHoursMeta(venue, now);
  const defaultOrigin =
    venue.city === "melbourne" ? MELBOURNE_ORIGIN : ICC_ORIGIN;
  const baseCompact = toCompactVenue(venue, defaultOrigin, false, now);

  const safeCreators: VenueCreator[] = venue.creators
    .filter((c) => isSafeHttpUrl(c.url))
    .map((c) => ({ ...c }));

  const safeReviews: VenueReviewSnippet[] = venue.featured_reviews
    .slice(0, 6)
    .map((r) => ({
      ...r,
      url: r.url && isSafeHttpUrl(r.url) ? r.url : undefined
    }));

  const safeApple = isSafeHttpUrl(venue.urls.apple_maps)
    ? venue.urls.apple_maps
    : undefined;
  const safeIccDir = isSafeHttpUrl(venue.urls.directions_from_icc)
    ? venue.urls.directions_from_icc
    : undefined;
  const safeIg = isSafeHttpUrl(venue.urls.instagram_direct)
    ? venue.urls.instagram_direct
    : undefined;
  const safeEditorialRefs: VenueEditorialRef[] = (venue.editorial_refs ?? [])
    .filter((r) => isSafeEditorialUrl(r.url))
    .map((r) => ({ ...r }));
  const editorialGuideUrls = {
    ...(isSafeEditorialUrl(venue.urls.broadsheet_search)
      ? { broadsheet: venue.urls.broadsheet_search }
      : {}),
    ...(isSafeEditorialUrl(venue.urls.goodfood_search)
      ? { goodfood: venue.urls.goodfood_search }
      : {}),
    ...(isSafeEditorialUrl(venue.urls.timeout_search)
      ? { timeout: venue.urls.timeout_search }
      : {}),
    ...(isSafeEditorialUrl(venue.urls.concrete_playground_search)
      ? { concretePlayground: venue.urls.concrete_playground_search }
      : {}),
    ...(isSafeEditorialUrl(venue.urls.gourmet_traveller_search)
      ? { gourmetTraveller: venue.urls.gourmet_traveller_search }
      : {}),
    ...(isSafeEditorialUrl(venue.urls.urban_list_search)
      ? { urbanList: venue.urls.urban_list_search }
      : {}),
    ...(isSafeEditorialUrl(venue.urls.sitchu_search)
      ? { sitchu: venue.urls.sitchu_search }
      : {})
  };

  return {
    ...baseCompact,
    ...(venue.booking_note ? { bookingNote: truncateSafe(venue.booking_note, 220) } : {}),
    tips: venue.tips || "",
    benchBreakdown: bench.breakdown,
    hoursSummary: hoursMeta.summary,
    busyPeak: hoursMeta.busy_peak,
    ...(typeof venue.sentiment_score === "number"
      ? { sentimentScore: venue.sentiment_score }
      : {}),
    ...(venue.sentiment_label
      ? { sentimentLabel: venue.sentiment_label }
      : {}),
    pros: [...venue.pros],
    ...(venue.recent_review_summary
      ? { recentReviewSummary: venue.recent_review_summary }
      : {}),
    ...(venue.tiktok_buzz ? { tiktokBuzz: venue.tiktok_buzz } : {}),
    ...(venue.instagram_handle
      ? { instagramHandle: venue.instagram_handle }
      : {}),
    sources: [...venue.sources],
    creators: safeCreators,
    featuredReviews: safeReviews,
    ...(safeEditorialRefs.length > 0 ? { editorialRefs: safeEditorialRefs } : {}),
    ...(Object.keys(editorialGuideUrls).length > 0 ? { editorialGuideUrls } : {}),
    ...(safeApple ? { appleMapsUrl: safeApple } : {}),
    ...(safeIccDir ? { directionsFromIccUrl: safeIccDir } : {}),
    ...(safeIg ? { instagramUrl: safeIg } : {}),
    lastVerifiedLabel: venue.last_verified_label,
    lat: venue.lat,
    lng: venue.lng
  };
}

function matchesMood(
  venue: Venue,
  mood: NonNullable<VenueQueryParams["mood"]>,
  now: Date,
  walkMinOverride?: number
): boolean {
  const walkMin = walkMinOverride ?? venue.walk_min;
  if (mood === "open_close") {
    return getCityOpenStatus(venue, now).isOpenNow && walkMin <= 18;
  }
  if (mood === "coffee") {
    return ["Coffee & Brunch", "Bakery & Croissants"].includes(venue.cuisine);
  }
  if (mood === "lunch") {
    return (
      walkMin <= 18 &&
      ![
        "Coffee & Brunch",
        "Bakery & Croissants",
        "Gelato & Desserts"
      ].includes(venue.cuisine)
    );
  }
  if (mood === "dinner") {
    return [
      "Steakhouse & Grill",
      "French & Italian",
      "Chinese & Cantonese",
      "Korean",
      "Japanese"
    ].includes(venue.cuisine);
  }
  if (mood === "deal") {
    return Boolean(venue.deal);
  }
  if (mood === "bars") {
    return (
      venue.cuisine === "Pubs & Wine Bars" ||
      venue.cuisine.toLowerCase().includes("bar")
    );
  }
  return true;
}

function matchesCuisineFilter(
  venues: Venue[],
  venue: Venue,
  rawCuisine: string
): boolean {
  const clean = rawCuisine.trim().toLowerCase().replace(/\s+/g, " ");
  if (!clean || clean === "all") return true;

  const aliased = CUISINE_ALIASES[clean];
  if (aliased) {
    if (venue.cuisine.toLowerCase() === aliased.toLowerCase()) return true;
  }

  const catalogMatch = resolveCatalogCuisine(venues, rawCuisine);
  if (catalogMatch) {
    if (catalogMatch.isBarFilter) {
      return (
        venue.cuisine.toLowerCase().includes("bar") ||
        venue.category.toLowerCase().includes("bar")
      );
    }
    if (
      venue.cuisine.toLowerCase() === catalogMatch.label.toLowerCase() ||
      venue.category.toLowerCase() === catalogMatch.label.toLowerCase()
    ) {
      return true;
    }
  }

  return (
    venue.cuisine.toLowerCase().includes(clean) ||
    venue.category.toLowerCase().includes(clean)
  );
}

export interface VenueQueryResult {
  meta: {
    city?: CitySlug;
    localTime: string;
    localDay: string;
    sydneyTime: string;
    sydneyDay: string;
    origin: OriginPoint;
    total: number;
    returned: number;
    offset: number;
    limit: number;
  };
  venues: CompactVenue[];
}

export function queryVenues(
  venues: Venue[],
  input: VenueQueryInput = {},
  now: Date = new Date()
): { ok: true; data: VenueQueryResult } | { ok: false; error: string } {
  const parsed = VenueQuerySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => i.message).join("; ")
    };
  }
  const params = parsed.data;

  const originRes = parseNearOrigin(venues, {
    city: params.city,
    near: params.near,
    lat: params.lat,
    lng: params.lng
  });
  if (!originRes.ok) {
    return { ok: false, error: originRes.error };
  }
  const { origin, customOrigin } = originRes;
  const resolvedCity: CitySlug =
    params.city ??
    inferCityFromOriginInput({
      city: params.city,
      near: params.near,
      area: params.area,
      lat: params.lat,
      lng: params.lng
    }) ??
    (venues.length > 0 && venues.every((v) => v.city === "melbourne")
      ? "melbourne"
      : "sydney");

  const normDietary = (params.dietary ?? [])
    .map(normalizeDietaryTag)
    .filter(Boolean);
  const maxPriceRank = params.maxPrice ? PRICE_RANK[params.maxPrice] : undefined;
  const allowedPrices =
    params.price && params.price.length > 0 ? new Set(params.price) : null;
  const cleanCreator = params.creator
    ? params.creator.trim().replace(/^@+/, "").toLowerCase()
    : undefined;
  const cleanSource = params.source?.trim().toLowerCase();
  const cleanArea = params.area?.trim().toLowerCase();
  const qTokens = params.q
    ? params.q
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
    : [];

  interface ScoredCandidate {
    venue: Venue;
    compact: CompactVenue;
  }

  const matches: ScoredCandidate[] = [];

  for (const v of venues) {
    if (!params.includeNonDining && (v.tier === "hq" || v.tier === "precinct")) {
      continue;
    }
    if (!params.includeClosed && v.business_status === "CLOSED_PERMANENTLY") {
      continue;
    }

    if (params.cuisine && !matchesCuisineFilter(venues, v, params.cuisine)) {
      continue;
    }

    if (cleanArea) {
      const areaHay = `${v.neighborhood} ${v.address}`.toLowerCase();
      if (!areaHay.includes(cleanArea)) continue;
    }

    if (normDietary.length > 0) {
      const hasAll = normDietary.every((tag) => v.dietary_tags.includes(tag));
      if (!hasAll) continue;
    }

    if (allowedPrices && (!v.price || !allowedPrices.has(v.price as "$" | "$$" | "$$$" | "$$$$"))) {
      continue;
    }

    if (maxPriceRank !== undefined) {
      const rank = v.price ? PRICE_RANK[v.price] : undefined;
      if (rank === undefined || rank > maxPriceRank) continue;
    }

    if (cleanCreator) {
      const hitHandle = v.handles.some(
        (h) => h.handle.replace(/^@+/, "").toLowerCase() === cleanCreator
      );
      const hitCreator = v.creators.some(
        (c) => c.handle.replace(/^@+/, "").toLowerCase() === cleanCreator
      );
      if (!hitHandle && !hitCreator) continue;
    }

    if (cleanSource && cleanSource !== "all") {
      if (cleanSource === "deal") {
        if (!v.deal) continue;
      } else if (cleanSource === "bookable") {
        if (resolveVenueBooking(v).mode === "walk_in") continue;
      } else {
        const hitSource = v.sources.some((s) => s.toLowerCase() === cleanSource);
        const hitEditorial = (v.editorial_refs ?? []).some(
          (r) => r.slug.toLowerCase() === cleanSource
        );
        if (!hitSource && !hitEditorial) continue;
      }
    }

    if (params.deals && !v.deal) continue;
    if (params.hot && !v.hot_30d) continue;
    if (params.minRating !== undefined && (v.google_rating ?? 0) < params.minRating) {
      continue;
    }
    if (params.minCitations !== undefined && v.citations < params.minCitations) {
      continue;
    }
    if (
      params.mood &&
      !matchesMood(
        v,
        params.mood,
        now,
        customOrigin ? computeDistanceFromOrigin(v, origin, true).walkMin : undefined
      )
    ) {
      continue;
    }

    if (qTokens.length > 0) {
      const hay = [
        v.name,
        v.canonical_name,
        v.cuisine,
        v.category,
        v.neighborhood,
        v.address,
        v.tips,
        v.pros.join(" "),
        v.watch_out || "",
        v.recent_review_summary || "",
        v.tiktok_buzz || "",
        v.dietary_tags.join(" "),
        v.handles.map((h) => h.handle).join(" "),
        (v.editorial_refs ?? [])
          .map((r) => `${r.outlet} ${r.badge} ${r.title} ${r.quote || ""}`)
          .join(" ")
      ]
        .join(" ")
        .toLowerCase();
      if (!qTokens.every((tok) => hay.includes(tok))) {
        continue;
      }
    }

    const compact = toCompactVenue(v, origin, customOrigin, now);

    if (params.openNow && !compact.openNow) continue;
    if (params.bookable && compact.bookingMode === "walk_in") continue;
    if (params.inAppBookable && !compact.inAppBookable) continue;
    if (params.tier && compact.benchTier !== params.tier) continue;
    if (params.grade && compact.benchGrade !== params.grade) continue;
    if (params.minScore !== undefined && compact.benchScore < params.minScore) {
      continue;
    }
    if (
      params.maxDistanceKm !== undefined &&
      compact.distanceKm > params.maxDistanceKm
    ) {
      continue;
    }
    if (params.maxWalkMin !== undefined && compact.walkMin > params.maxWalkMin) {
      continue;
    }

    matches.push({ venue: v, compact });
  }

  matches.sort((a, b) => {
    const ca = a.compact;
    const cb = b.compact;
    if (params.sort === "distance") {
      if (ca.distanceKm !== cb.distanceKm) return ca.distanceKm - cb.distanceKm;
    } else if (params.sort === "rating") {
      const ra = ca.googleRating ?? 0;
      const rb = cb.googleRating ?? 0;
      if (rb !== ra) return rb - ra;
    } else if (params.sort === "citations") {
      if (cb.citations !== ca.citations) return cb.citations - ca.citations;
    } else {
      if (cb.benchScore !== ca.benchScore) return cb.benchScore - ca.benchScore;
    }

    if (cb.benchScore !== ca.benchScore) return cb.benchScore - ca.benchScore;
    if (ca.distanceKm !== cb.distanceKm) return ca.distanceKm - cb.distanceKm;
    return ca.id.localeCompare(cb.id);
  });

  const sliced = matches
    .slice(params.offset, params.offset + params.limit)
    .map((m) => m.compact);
  const clock = getCityClock(resolvedCity, now);

  return {
    ok: true,
    data: {
      meta: {
        city: resolvedCity,
        localTime: clock.formattedTime,
        localDay: clock.dayName,
        sydneyTime: clock.formattedTime,
        sydneyDay: clock.dayName,
        origin,
        total: matches.length,
        returned: sliced.length,
        offset: params.offset,
        limit: params.limit
      },
      venues: sliced
    }
  };
}

export interface VenueSuggestion {
  id: string;
  name: string;
  neighborhood: string;
  cuisine: string;
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

export function getVenueDetail(
  venues: Venue[],
  idOrQuery: string,
  now: Date = new Date()
):
  | {
      found: true;
      meta: {
        city: CitySlug;
        localTime: string;
        localDay: string;
        sydneyTime: string;
        sydneyDay: string;
      };
      venue: VenueDetail;
    }
  | { found: false; suggestions: VenueSuggestion[] } {
  const clean = idOrQuery.trim();
  const lower = clean.toLowerCase();
  const slug = lower.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  const exactId = venues.find((v) => v.id === clean || v.id.toLowerCase() === lower);
  const matched =
    exactId ||
    venues.find(
      (v) =>
        v.id.toLowerCase() === slug ||
        v.name.toLowerCase() === lower ||
        v.canonical_name.toLowerCase() === lower
    );

  if (matched) {
    const venueCity: CitySlug = matched.city === "melbourne" ? "melbourne" : "sydney";
    const clock = getCityClock(venueCity, now);
    return {
      found: true,
      meta: {
        city: venueCity,
        localTime: clock.formattedTime,
        localDay: clock.dayName,
        sydneyTime: clock.formattedTime,
        sydneyDay: clock.dayName
      },
      venue: toVenueDetail(matched, now)
    };
  }

  const tokens = lower.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const scored: Array<{ v: Venue; score: number }> = [];
  for (const v of venues) {
    if (v.tier === "hq" || v.tier === "precinct") continue;
    const idLow = v.id.toLowerCase();
    const nameLow = v.name.toLowerCase();
    const hay = `${idLow} ${nameLow} ${v.canonical_name.toLowerCase()} ${v.neighborhood.toLowerCase()} ${v.cuisine.toLowerCase()}`;
    let score = 0;
    if (idLow.includes(lower) || nameLow.includes(lower)) score += 10;
    for (const tok of tokens) {
      if (nameLow.includes(tok) || idLow.includes(tok)) score += 4;
      else if (hay.includes(tok)) score += 1;
    }
    if (lower.length >= 3 && lower.length <= 60) {
      const dist = Math.min(
        levenshteinDistance(lower, nameLow),
        levenshteinDistance(slug || lower, idLow)
      );
      const maxDist = Math.max(
        2,
        Math.floor(Math.min(lower.length, Math.max(nameLow.length, idLow.length)) * 0.4)
      );
      if (dist <= maxDist) {
        score += (maxDist - dist + 1) * 3;
      }
    }
    if (score > 0) scored.push({ v, score });
  }
  scored.sort((a, b) => b.score - a.score || b.v.citations - a.v.citations);

  return {
    found: false,
    suggestions: scored.slice(0, 5).map(({ v }) => ({
      id: v.id,
      name: v.name,
      neighborhood: v.neighborhood,
      cuisine: v.cuisine
    }))
  };
}

export interface PickVenuesResult {
  meta: {
    city?: CitySlug;
    localTime: string;
    localDay: string;
    sydneyTime: string;
    sydneyDay: string;
    origin: OriginPoint;
    mood?: PickQueryParams["mood"];
    groupSize?: number;
    candidatePool: number;
    returned: number;
  };
  picks: PickedVenueItem[];
}

export function pickVenues(
  venues: Venue[],
  input: PickQueryInput = {},
  now: Date = new Date()
): { ok: true; data: PickVenuesResult } | { ok: false; error: string } {
  const parsed = PickQuerySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => i.message).join("; ")
    };
  }
  const { groupSize, count, ...venueParams } = parsed.data;

  const queryRes = queryVenues(
    venues,
    {
      ...venueParams,
      limit: 50,
      offset: 0
    },
    now
  );
  if (!queryRes.ok) {
    return queryRes;
  }

  const candidates = queryRes.data.venues;
  const scored: PickedVenueItem[] = candidates.map((c) => {
    let pickScore = c.benchScore;
    const reasons: string[] = [
      `Bench ${c.benchScore}/100 (${c.benchGrade} · ${c.benchTier})`
    ];

    if (c.openNow) {
      pickScore += 15;
      reasons.push(c.openLabel);
    }

    if (c.walkMin <= 10) {
      pickScore += 12;
      reasons.push(`${c.walkMin} min walk from ${c.originLabel}`);
    } else if (c.walkMin <= 18) {
      pickScore += 8;
      reasons.push(`${c.walkMin} min walk from ${c.originLabel}`);
    } else if (c.walkMin <= 30) {
      pickScore += 4;
    }

    if (groupSize !== undefined && groupSize >= 6) {
      if (c.dietaryTags.includes("groups_6_plus")) {
        pickScore += 8;
        reasons.push(`Group-friendly (6+)`);
      } else {
        pickScore -= 4;
      }
    }

    if (c.deal) {
      pickScore += 4;
      reasons.push(`Deal: ${c.deal.badge}`);
    }

    if (c.citations >= 3) {
      reasons.push(`${c.citations} community citations`);
    }

    return {
      ...c,
      pickScore: Math.round(pickScore),
      reasons: reasons.slice(0, 4)
    };
  });

  scored.sort(
    (a, b) =>
      b.pickScore - a.pickScore ||
      b.benchScore - a.benchScore ||
      a.distanceKm - b.distanceKm ||
      a.id.localeCompare(b.id)
  );

  const picks = scored.slice(0, count);
  return {
    ok: true,
    data: {
      meta: {
        ...(queryRes.data.meta.city ? { city: queryRes.data.meta.city } : {}),
        localTime: queryRes.data.meta.localTime,
        localDay: queryRes.data.meta.localDay,
        sydneyTime: queryRes.data.meta.sydneyTime,
        sydneyDay: queryRes.data.meta.sydneyDay,
        origin: queryRes.data.meta.origin,
        ...(parsed.data.mood ? { mood: parsed.data.mood } : {}),
        ...(groupSize !== undefined ? { groupSize } : {}),
        candidatePool: candidates.length,
        returned: picks.length
      },
      picks
    }
  };
}

function formatSydneyYmd(date: Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Sydney",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export interface MeetupQueryResult {
  meta: {
    sydneyTime: string;
    sydneyDay: string;
    sydneyDate: string;
    totalMatched: number;
    returned: number;
    includePast: boolean;
    hint?: string;
  };
  meetups: CompactMeetupItem[];
}

export function queryMeetups(
  meetups: MeetupItem[],
  input: MeetupQueryInput = {},
  now: Date = new Date()
): { ok: true; data: MeetupQueryResult } | { ok: false; error: string } {
  const parsed = MeetupQuerySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => i.message).join("; ")
    };
  }
  const params = parsed.data;
  const clock = getSydneyClock(now);
  const todayYmd = formatSydneyYmd(now);
  const tomorrowYmd = formatSydneyYmd(new Date(now.getTime() + 86_400_000));
  const cutoffMs = now.getTime() - 3 * 3_600_000;

  let targetYmd: string | null = null;
  const cleanDate = params.date?.trim().toLowerCase();
  if (cleanDate === "today") targetYmd = todayYmd;
  else if (cleanDate === "tomorrow") targetYmd = tomorrowYmd;
  else if (cleanDate && /^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    targetYmd = cleanDate;
  }

  const cleanArea = params.area?.trim().toLowerCase();
  const qTokens = params.q
    ? params.q
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
    : [];

  const matchesFacetOnly = (m: MeetupItem): boolean => {
    if (params.officialOnly && !m.isOfficialSideEvent) return false;
    if (params.bookingMode && m.bookingMode !== params.bookingMode) return false;
    if (params.hasOpenSeats && m.seatsTotal - m.rsvpCount <= 0) return false;

    if (cleanArea) {
      const areaHay = `${m.neighborhood} ${m.venueName}`.toLowerCase();
      if (!areaHay.includes(cleanArea)) return false;
    }

    if (cleanDate) {
      if (targetYmd) {
        const ms = Date.parse(m.startsAtIso);
        if (!Number.isFinite(ms)) return false;
        if (formatSydneyYmd(new Date(ms)) !== targetYmd) return false;
      } else {
        const dateHay = `${m.dateGroup} ${m.startsAtIso}`.toLowerCase();
        if (!dateHay.includes(cleanDate)) return false;
      }
    }

    if (qTokens.length > 0) {
      const hay = [
        m.title,
        m.venueName,
        m.neighborhood,
        m.hostName,
        m.description,
        m.sourceLabel,
        m.dateGroup
      ]
        .join(" ")
        .toLowerCase();
      if (!qTokens.every((tok) => hay.includes(tok))) return false;
    }

    return true;
  };

  let matchingIgnoringTime = 0;
  const filtered: MeetupItem[] = [];

  for (const m of meetups) {
    if (!matchesFacetOnly(m)) continue;
    matchingIgnoringTime += 1;

    if (!params.includePast) {
      const ms = Date.parse(m.startsAtIso);
      if (Number.isFinite(ms) && ms < cutoffMs) {
        continue;
      }
    }
    filtered.push(m);
  }

  filtered.sort((a, b) => a.startsAtIso.localeCompare(b.startsAtIso));

  const compactMeetups: CompactMeetupItem[] = filtered
    .slice(0, params.limit)
    .map((m) => {
      const safeExternal =
        m.externalUrl && isSafeHttpUrl(m.externalUrl)
          ? m.externalUrl
          : undefined;
      return {
        id: m.id,
        title: m.title,
        ...(m.venueId ? { venueId: m.venueId } : {}),
        venueName: m.venueName,
        neighborhood: m.neighborhood,
        startsAtIso: m.startsAtIso,
        dateGroup: m.dateGroup,
        timeLabel: m.timeLabel,
        hostName: m.hostName,
        seatsTotal: m.seatsTotal,
        rsvpCount: m.rsvpCount,
        interestedCount: m.interestedCount,
        seatsRemaining: Math.max(0, m.seatsTotal - m.rsvpCount),
        bookingMode: m.bookingMode,
        ...(m.dealNote ? { dealNote: m.dealNote } : {}),
        ...(safeExternal ? { externalUrl: safeExternal } : {}),
        sourceLabel: m.sourceLabel,
        description: truncateSafe(m.description || "", 260),
        isOfficialSideEvent: m.isOfficialSideEvent,
        url: `${SITE_BASE_URL}/?tab=social`
      };
    });

  const hint =
    !params.includePast && filtered.length === 0 && matchingIgnoringTime > 0
      ? "All matching meetups are in the past; pass includePast=true to include archived NeurIPS 2026 schedule entries."
      : undefined;

  return {
    ok: true,
    data: {
      meta: {
        sydneyTime: clock.formattedTime,
        sydneyDay: clock.dayName,
        sydneyDate: todayYmd,
        totalMatched: filtered.length,
        returned: compactMeetups.length,
        includePast: params.includePast,
        ...(hint ? { hint } : {})
      },
      meetups: compactMeetups
    }
  };
}

export interface PublicListInput {
  id: string;
  city?: CitySlug;
  title: string;
  description: string;
  authorName: string;
  authorHandle: string;
  venueIds: string[];
  customPlaces?: ExportableCustomPlace[];
  attachedVideos?: ListAttachedVideo[];
  isPublic: boolean;
  collaborative?: boolean;
  collaboratorCount?: number;
  upvotes: number;
  exportCount?: number;
  createdAt?: number;
  createdAtLabel?: string;
}

export interface CompactPublicList {
  id: string;
  city: CitySlug;
  title: string;
  description: string;
  authorName: string;
  authorHandle: string;
  spotCount: number;
  customCount: number;
  videoCount: number;
  venueIds: string[];
  collaborative: boolean;
  collaboratorCount: number;
  upvotes: number;
  exportCount: number;
  createdAtLabel?: string;
  url: string;
}

export interface PublicListDetail extends CompactPublicList {
  venues: CompactVenue[];
  customPlaces: Array<{
    id: string;
    name: string;
    neighborhood?: string;
    cuisine?: string;
    address?: string;
    lat?: number;
    lng?: number;
    note?: string;
    sourceUrl?: string;
  }>;
  attachedVideosCount: number;
  itineraryPreview: Array<{
    dayNumber: number;
    title: string;
    precinct: string;
    stopNames: string[];
    estimatedWalkKm: number;
    googleMapsRouteUrl: string | null;
  }>;
}

export const ListQuerySchema = z.object({
  city: z.enum(["sydney", "melbourne", "all"]).default("all"),
  q: z.string().trim().max(120).optional(),
  collaborative: z.boolean().optional(),
  sort: z.enum(["upvotes", "most_exported", "newest"]).default("upvotes"),
  limit: z.number().int().min(1).max(50).default(20),
  offset: z.number().int().min(0).max(500).default(0)
});
export type ListQueryParams = z.infer<typeof ListQuerySchema>;
export type ListQueryInput = z.input<typeof ListQuerySchema>;

export const ItineraryQuerySchema = z.object({
  list: z.string().trim().min(1).max(120).optional(),
  venues: z.array(z.string().trim().min(1).max(120)).max(25).optional(),
  city: z.enum(["sydney", "melbourne"]).optional(),
  days: z.number().int().min(1).max(7).default(3),
  maxStops: z.number().int().min(2).max(8).default(5),
  start: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "start must use YYYY-MM-DD format")
    .optional()
});
export type ItineraryQueryParams = z.infer<typeof ItineraryQuerySchema>;
export type ItineraryQueryInput = z.input<typeof ItineraryQuerySchema>;

export function parseListSearchParams(searchParams: URLSearchParams) {
  const raw: Record<string, unknown> = {};
  for (const key of ["city", "q", "sort"] as const) {
    const val = searchParams.get(key);
    if (val !== null && val.trim() !== "") raw[key] = val;
  }
  const collab = parseBoolParam(searchParams.get("collaborative"));
  if (collab !== undefined) raw.collaborative = collab;
  for (const key of ["limit", "offset"] as const) {
    const num = parseNumParam(searchParams.get(key));
    if (num !== undefined) raw[key] = num;
  }
  return ListQuerySchema.safeParse(raw);
}

export function parseItinerarySearchParams(searchParams: URLSearchParams) {
  const raw: Record<string, unknown> = {};
  for (const key of ["list", "city", "start"] as const) {
    const val = searchParams.get(key);
    if (val !== null && val.trim() !== "") raw[key] = val;
  }
  const venueIds = parseListParam(searchParams, "venues");
  if (venueIds) raw.venues = venueIds;
  for (const key of ["days", "maxStops"] as const) {
    const num = parseNumParam(searchParams.get(key));
    if (num !== undefined) raw[key] = num;
  }
  return ItineraryQuerySchema.safeParse(raw);
}

function toCompactPublicList(list: PublicListInput): CompactPublicList {
  const city: CitySlug = list.city === "melbourne" ? "melbourne" : "sydney";
  const customCount = list.customPlaces?.length ?? 0;
  return {
    id: list.id,
    city,
    title: truncateSafe(list.title, 120),
    description: truncateSafe(list.description || "", 260),
    authorName: truncateSafe(list.authorName || "wheresgood.food", 60),
    authorHandle: truncateSafe(list.authorHandle || "@wheresgood", 40),
    spotCount: list.venueIds.length + customCount,
    customCount,
    videoCount: list.attachedVideos?.length ?? 0,
    venueIds: list.venueIds.slice(0, 30),
    collaborative: Boolean(list.collaborative),
    collaboratorCount: list.collaboratorCount ?? 0,
    upvotes: list.upvotes ?? 0,
    exportCount: list.exportCount ?? 0,
    ...(list.createdAtLabel ? { createdAtLabel: list.createdAtLabel } : {}),
    url: `${SITE_BASE_URL}/?list=${encodeURIComponent(list.id)}`
  };
}

export interface ListQueryResult {
  meta: {
    sydneyTime: string;
    sydneyDay: string;
    city: "sydney" | "melbourne" | "all";
    total: number;
    returned: number;
    offset: number;
    limit: number;
  };
  lists: CompactPublicList[];
}

export function queryPublicLists(
  lists: PublicListInput[],
  input: ListQueryInput = {},
  now: Date = new Date()
): { ok: true; data: ListQueryResult } | { ok: false; error: string } {
  const parsed = ListQuerySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => i.message).join("; ")
    };
  }
  const params = parsed.data;
  const clock = getSydneyClock(now);
  const qTokens = params.q
    ? params.q
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
    : [];

  const filtered = lists.filter((l) => {
    // Defense in depth: never return non-public lists via public/agent surfaces
    if (l.isPublic !== true) return false;
    const itemCity: CitySlug = l.city === "melbourne" ? "melbourne" : "sydney";
    if (params.city !== "all" && itemCity !== params.city) return false;
    if (params.collaborative !== undefined && Boolean(l.collaborative) !== params.collaborative) {
      return false;
    }
    if (qTokens.length > 0) {
      const hay = [
        l.id,
        l.title,
        l.description,
        l.authorName,
        l.authorHandle,
        itemCity,
        ...l.venueIds
      ]
        .join(" ")
        .toLowerCase();
      if (!qTokens.every((tok) => hay.includes(tok))) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (params.sort === "most_exported") {
      return (
        (b.exportCount ?? 0) - (a.exportCount ?? 0) ||
        b.upvotes - a.upvotes ||
        a.id.localeCompare(b.id)
      );
    }
    if (params.sort === "newest") {
      return (
        (b.createdAt ?? 0) - (a.createdAt ?? 0) ||
        b.upvotes - a.upvotes ||
        a.id.localeCompare(b.id)
      );
    }
    return (
      b.upvotes - a.upvotes ||
      (b.exportCount ?? 0) - (a.exportCount ?? 0) ||
      a.id.localeCompare(b.id)
    );
  });

  const compact = filtered
    .slice(params.offset, params.offset + params.limit)
    .map(toCompactPublicList);

  return {
    ok: true,
    data: {
      meta: {
        sydneyTime: clock.formattedTime,
        sydneyDay: clock.dayName,
        city: params.city,
        total: filtered.length,
        returned: compact.length,
        offset: params.offset,
        limit: params.limit
      },
      lists: compact
    }
  };
}

function buildCityHubOrigin(city: CitySlug): OriginPoint {
  const cfg = CITY_CONFIGS[city];
  return {
    label: city === "melbourne" ? "Melbourne CBD" : "ICC Sydney",
    lat: cfg.center.lat,
    lng: cfg.center.lng
  };
}

function buildExportHelpersForVenues(allVenues: Venue[]) {
  const venueById = new Map<string, Venue>();
  const exportVenueMap = new Map<string, ExportableAtlasVenue>();
  const metaMap = new Map<
    string,
    { cuisine?: string; walk_min?: number; hours_summary?: string }
  >();
  for (const v of allVenues) {
    if (!venueById.has(v.id)) venueById.set(v.id, v);
    if (!exportVenueMap.has(v.id)) {
      exportVenueMap.set(v.id, {
        id: v.id,
        name: v.name,
        cuisine: v.cuisine,
        category: v.category,
        neighborhood: v.neighborhood,
        address: v.address,
        lat: v.lat,
        lng: v.lng,
        tips: v.tips,
        urls: {
          google_maps_exact: v.urls.google_maps_exact,
          directions_from_here: v.urls.directions_from_icc || v.urls.google_maps_exact
        }
      });
    }
    if (!metaMap.has(v.id)) {
      metaMap.set(v.id, {
        cuisine: v.cuisine,
        walk_min: v.walk_min,
        hours_summary: v.hours_summary
      });
    }
  }
  return { venueById, exportVenueMap, metaMap };
}

export function getPublicListDetail(
  lists: PublicListInput[],
  allVenues: Venue[],
  idOrQuery: string,
  now: Date = new Date()
):
  | {
      found: true;
      meta: { sydneyTime: string; sydneyDay: string };
      list: PublicListDetail;
    }
  | {
      found: false;
      suggestions: Array<{ id: string; title: string; city: CitySlug }>;
    } {
  const publicOnly = lists.filter((l) => l.isPublic === true);
  const clean = idOrQuery.trim();
  const lower = clean.toLowerCase();
  const matched =
    publicOnly.find((l) => l.id === clean || l.id.toLowerCase() === lower) ??
    publicOnly.find((l) => l.title.toLowerCase() === lower);

  if (!matched) {
    const suggestions = publicOnly
      .filter(
        (l) =>
          l.id.toLowerCase().includes(lower) ||
          l.title.toLowerCase().includes(lower) ||
          l.description.toLowerCase().includes(lower)
      )
      .slice(0, 5)
      .map((l) => ({
        id: l.id,
        title: l.title,
        city: (l.city === "melbourne" ? "melbourne" : "sydney") as CitySlug
      }));
    return {
      found: false,
      suggestions:
        suggestions.length > 0
          ? suggestions
          : publicOnly.slice(0, 4).map((l) => ({
              id: l.id,
              title: l.title,
              city: (l.city === "melbourne" ? "melbourne" : "sydney") as CitySlug
            }))
    };
  }

  const clock = getSydneyClock(now);
  const baseCompact = toCompactPublicList(matched);
  const origin = buildCityHubOrigin(baseCompact.city);
  const { venueById, exportVenueMap, metaMap } = buildExportHelpersForVenues(allVenues);

  const venues: CompactVenue[] = [];
  const seen = new Set<string>();
  for (const vid of matched.venueIds) {
    if (seen.has(vid)) continue;
    const v = venueById.get(vid);
    if (!v || v.tier === "hq" || v.tier === "precinct") continue;
    seen.add(vid);
    venues.push(
      toCompactVenue(v, origin, baseCompact.city === "melbourne", now)
    );
  }

  const resolvedBundle = resolveListExportPlaces(
    matched.venueIds,
    matched.customPlaces,
    exportVenueMap
  );
  const days = buildDayByDayItinerary(resolvedBundle.places, metaMap, {
    city: baseCompact.city,
    maxDays: Math.min(4, Math.max(1, Math.ceil(resolvedBundle.places.length / 4))),
    maxStopsPerDay: 5
  });

  const safeCustomPlaces = (matched.customPlaces ?? []).map((cp) => ({
    id: cp.id,
    name: truncateSafe(cp.name, 90),
    ...(cp.neighborhood ? { neighborhood: truncateSafe(cp.neighborhood, 60) } : {}),
    ...(cp.cuisine ? { cuisine: truncateSafe(cp.cuisine, 50) } : {}),
    ...(cp.address ? { address: truncateSafe(cp.address, 140) } : {}),
    ...(typeof cp.lat === "number" && Number.isFinite(cp.lat) ? { lat: cp.lat } : {}),
    ...(typeof cp.lng === "number" && Number.isFinite(cp.lng) ? { lng: cp.lng } : {}),
    ...(cp.note ? { note: truncateSafe(cp.note, 200) } : {}),
    ...(cp.sourceUrl && isSafeHttpUrl(cp.sourceUrl)
      ? { sourceUrl: cp.sourceUrl }
      : {})
  }));

  return {
    found: true,
    meta: {
      sydneyTime: clock.formattedTime,
      sydneyDay: clock.dayName
    },
    list: {
      ...baseCompact,
      venues,
      customPlaces: safeCustomPlaces,
      attachedVideosCount: matched.attachedVideos?.length ?? 0,
      itineraryPreview: days.map((d) => ({
        dayNumber: d.dayNumber,
        title: d.title,
        precinct: d.precinct,
        stopNames: d.stops.map((s) => s.place.name),
        estimatedWalkKm: Number(d.estimatedWalkKm.toFixed(2)),
        googleMapsRouteUrl: d.googleMapsRouteUrl
      }))
    }
  };
}

export interface AgentItineraryResult {
  meta: {
    city: CitySlug;
    cityName: string;
    title: string;
    listId?: string;
    totalSpots: number;
    daysCount: number;
    maxStopsPerDay: number;
    sydneyTime: string;
    sydneyDay: string;
    unknownVenueIds?: string[];
  };
  days: ItineraryDay[];
  markdown: string;
}

export function planItineraryForAgent(
  lists: PublicListInput[],
  allVenues: Venue[],
  input: ItineraryQueryInput = {},
  now: Date = new Date()
):
  | { ok: true; data: AgentItineraryResult }
  | { ok: false; status: 400 | 404; error: string } {
  const parsed = ItineraryQuerySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues.map((i) => i.message).join("; ")
    };
  }
  const params = parsed.data;
  if (!params.list && (!params.venues || params.venues.length === 0)) {
    return {
      ok: false,
      status: 400,
      error: "Provide either 'list' (public list ID) or 'venues' (array of venue IDs)."
    };
  }

  let matchedList: PublicListInput | undefined;
  let targetVenueIds: string[] = [];
  let customPlaces: ExportableCustomPlace[] | undefined;

  if (params.list) {
    const cleanList = params.list.trim();
    matchedList = lists.find(
      (l) =>
        l.isPublic === true &&
        (l.id === cleanList || l.id.toLowerCase() === cleanList.toLowerCase())
    );
    if (!matchedList) {
      return {
        ok: false,
        status: 404,
        error: `Public list "${cleanList}" not found.`
      };
    }
    targetVenueIds = [...matchedList.venueIds];
    customPlaces = matchedList.customPlaces;
  }

  if (params.venues && params.venues.length > 0) {
    const extraSeen = new Set(targetVenueIds);
    for (const vid of params.venues) {
      if (!extraSeen.has(vid)) {
        extraSeen.add(vid);
        targetVenueIds.push(vid);
      }
    }
  }

  const { venueById, exportVenueMap, metaMap } = buildExportHelpersForVenues(allVenues);
  const unknownVenueIds = targetVenueIds.filter((vid) => !venueById.has(vid));

  const bundle = resolveListExportPlaces(targetVenueIds, customPlaces, exportVenueMap);
  if (bundle.places.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "No matching Atlas venues or places found for itinerary."
    };
  }

  const resolvedCity: CitySlug =
    params.city ??
    matchedList?.city ??
    resolveItineraryCityFromPlaces(bundle.places);

  const planTitle =
    matchedList?.title ||
    `Custom ${CITY_CONFIGS[resolvedCity].name} Food Route`;

  const days = buildDayByDayItinerary(bundle.places, metaMap, {
    city: resolvedCity,
    maxDays: params.days,
    maxStopsPerDay: params.maxStops,
    startDateIso: params.start
  });
  const markdown = buildItineraryMarkdown(planTitle, days, resolvedCity);
  const clock = getSydneyClock(now);

  return {
    ok: true,
    data: {
      meta: {
        city: resolvedCity,
        cityName: CITY_CONFIGS[resolvedCity].name,
        title: planTitle,
        ...(matchedList ? { listId: matchedList.id } : {}),
        totalSpots: bundle.places.length,
        daysCount: days.length,
        maxStopsPerDay: params.maxStops,
        sydneyTime: clock.formattedTime,
        sydneyDay: clock.dayName,
        ...(unknownVenueIds.length > 0 ? { unknownVenueIds } : {})
      },
      days,
      markdown
    }
  };
}

export function getAtlasMeta(
  venues: Venue[],
  meetups: MeetupItem[],
  lastSyncedLabel: string,
  liveOverlay: boolean,
  now: Date = new Date(),
  options?: { publicListsCount?: number; city?: CitySlug }
) {
  const city: CitySlug = options?.city === "melbourne" ? "melbourne" : "sydney";
  const clock = getCityClock(city, now);
  const dining = venues.filter(
    (v) =>
      v.tier !== "hq" &&
      v.tier !== "precinct" &&
      v.business_status !== "CLOSED_PERMANENTLY"
  );

  const openNowCount = dining.filter(
    (v) => getCityOpenStatus(v, now).isOpenNow
  ).length;
  const dealsCount = dining.filter((v) => Boolean(v.deal)).length;
  const bookableCount = dining.filter(
    (v) => resolveVenueBooking(v).mode !== "walk_in"
  ).length;
  const inAppBookableCount = dining.filter(
    (v) => resolveVenueBooking(v).mode === "embedded"
  ).length;

  const cuisines = Array.from(new Set(dining.map((v) => v.cuisine))).sort();
  const neighborhoods = Array.from(
    new Set(dining.map((v) => v.neighborhood))
  ).sort();
  const dietaryTags = Array.from(
    new Set(dining.flatMap((v) => v.dietary_tags))
  ).sort();

  const landmarkMap =
    city === "melbourne" ? MELBOURNE_LANDMARKS : SYDNEY_LANDMARKS;
  const landmarks = Object.entries(landmarkMap).map(([key, pt]) => ({
    key,
    label: pt.label
  }));

  return {
    name:
      city === "melbourne" ? "wheresgood.food Melbourne" : "wheresgood.food Sydney",
    city: city === "melbourne" ? "Melbourne, Australia" : "Sydney, Australia",
    citySlug: city,
    supportedCities: ["sydney", "melbourne"],
    conference:
      city === "melbourne"
        ? "wheresgood.food Melbourne Dining Atlas"
        : "NeurIPS 2026 (ICC Sydney)",
    localTime: clock.formattedTime,
    localDay: clock.dayName,
    sydneyTime: clock.formattedTime,
    sydneyDay: clock.dayName,
    lastSyncedLabel,
    liveOverlay,
    counts: {
      totalDiningVenues: dining.length,
      openNowCount,
      dealsCount,
      bookableCount,
      inAppBookableCount,
      meetupsCount: meetups.length,
      ...(options?.publicListsCount !== undefined
        ? { publicListsCount: options.publicListsCount }
        : {})
    },
    facets: {
      cuisines,
      neighborhoods,
      dietaryTags,
      priceTiers: [...VALID_PRICE_TIERS],
      moods: [...VALID_MOODS],
      landmarks
    },
    endpoints: {
      site: SITE_BASE_URL,
      apiBase: `${SITE_BASE_URL}/api/v1`,
      bookingSlots: `${SITE_BASE_URL}/api/v1/booking-slots`,
      lists: `${SITE_BASE_URL}/api/v1/lists`,
      itinerary: `${SITE_BASE_URL}/api/v1/itinerary`,
      tableDrops: `${SITE_BASE_URL}/api/v1/table-drops`,
      placeRequests: `${SITE_BASE_URL}/api/v1/place-requests`,
      mcpEndpoint: `${SITE_BASE_URL}/api/mcp`,
      llmsTxt: `${SITE_BASE_URL}/llms.txt`,
      skillMd: `${SITE_BASE_URL}/skill.md`
    }
  };
}

export interface TableDropSummary {
  id: string;
  displayName: string;
  handle: string;
  area: string;
  lookingFor: string;
  preferredCuisines: string[];
  timeWindow: string;
  groupSize: number;
  budgetTier: "$" | "$$" | "$$$";
  dietary: string;
  firstTableOptIn: boolean;
  vibeNote: string;
  researchTrack?: string;
  createdAt: number;
  url?: string;
}

export interface PlaceRequestSummary {
  id: string;
  city: string;
  name: string;
  neighborhood?: string;
  cuisine?: string;
  price?: string;
  requestCount: number;
  status: "pending" | "approved" | "rejected" | "duplicate";
  createdAt: number;
  url?: string;
}

export const TableDropsQuerySchema = z.object({
  city: z.enum(["sydney", "melbourne", "all"]).default("all"),
  area: z.string().trim().max(60).optional(),
  window: z.string().trim().max(80).optional(),
  limit: z.number().int().min(1).max(50).default(20)
});
export type TableDropsQueryInput = z.input<typeof TableDropsQuerySchema>;

export const PlaceRequestsQuerySchema = z.object({
  city: z
    .enum(["sydney", "melbourne", "tokyo", "sf", "london", "nyc", "other", "all"])
    .default("all"),
  status: z.enum(["pending", "approved", "all"]).default("all"),
  limit: z.number().int().min(1).max(50).default(20)
});
export type PlaceRequestsQueryInput = z.input<typeof PlaceRequestsQuerySchema>;

export function parseTableDropsSearchParams(searchParams: URLSearchParams) {
  const raw: Record<string, unknown> = {};
  for (const key of ["city", "area", "window"] as const) {
    const val = searchParams.get(key);
    if (val !== null && val.trim() !== "") raw[key] = val;
  }
  const limit = parseNumParam(searchParams.get("limit"));
  if (limit !== undefined) raw.limit = limit;
  return TableDropsQuerySchema.safeParse(raw);
}

export function parsePlaceRequestsSearchParams(searchParams: URLSearchParams) {
  const raw: Record<string, unknown> = {};
  for (const key of ["city", "status"] as const) {
    const val = searchParams.get(key);
    if (val !== null && val.trim() !== "") raw[key] = val;
  }
  const limit = parseNumParam(searchParams.get("limit"));
  if (limit !== undefined) raw.limit = limit;
  return PlaceRequestsQuerySchema.safeParse(raw);
}

function inferDropCity(area: string): CitySlug {
  const low = area.toLowerCase();
  if (
    low.includes("melbourne") ||
    low.includes("fitzroy") ||
    low.includes("collingwood") ||
    low.includes("carlton") ||
    low.includes("richmond") ||
    low.includes("south yarra") ||
    low.includes("prahran") ||
    low.includes("footscray")
  ) {
    return "melbourne";
  }
  return "sydney";
}

export function queryTableDrops(
  drops: TableDropSummary[],
  input: TableDropsQueryInput = {},
  now: Date = new Date()
) {
  const parsed = TableDropsQuerySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues.map((i) => i.message).join("; ")
    };
  }
  const params = parsed.data;
  const cleanArea = params.area?.trim().toLowerCase();
  const cleanWindow = params.window?.trim().toLowerCase();

  const filtered = drops.filter((d) => {
    const dCity = inferDropCity(d.area);
    if (params.city !== "all" && dCity !== params.city) return false;
    if (cleanArea && !d.area.toLowerCase().includes(cleanArea)) return false;
    if (cleanWindow && !d.timeWindow.toLowerCase().includes(cleanWindow)) {
      return false;
    }
    return true;
  });

  const sliced = filtered.slice(0, params.limit).map((d) => ({
    ...d,
    displayName: truncateSafe(d.displayName, 60),
    handle: truncateSafe(d.handle, 40),
    area: truncateSafe(d.area, 80),
    lookingFor: truncateSafe(d.lookingFor, 100),
    timeWindow: truncateSafe(d.timeWindow, 80),
    vibeNote: truncateSafe(d.vibeNote || "", 200),
    url:
      inferDropCity(d.area) === "melbourne"
        ? `${SITE_BASE_URL}/melbourne?tab=match`
        : `${SITE_BASE_URL}/?tab=match`
  }));

  const clock = getCityClock(params.city === "melbourne" ? "melbourne" : "sydney", now);
  return {
    ok: true as const,
    data: {
      meta: {
        sydneyTime: clock.formattedTime,
        sydneyDay: clock.dayName,
        city: params.city,
        total: filtered.length,
        returned: sliced.length
      },
      drops: sliced
    }
  };
}

export function queryPlaceRequests(
  requests: PlaceRequestSummary[],
  input: PlaceRequestsQueryInput = {},
  now: Date = new Date()
) {
  const parsed = PlaceRequestsQuerySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues.map((i) => i.message).join("; ")
    };
  }
  const params = parsed.data;

  const filtered = requests.filter((r) => {
    if (r.status === "rejected" || r.status === "duplicate") return false;
    if (params.city !== "all" && r.city !== params.city) return false;
    if (params.status !== "all" && r.status !== params.status) return false;
    return true;
  });

  filtered.sort(
    (a, b) => b.requestCount - a.requestCount || b.createdAt - a.createdAt
  );

  const sliced = filtered.slice(0, params.limit).map((r) => ({
    id: r.id,
    city: r.city,
    name: truncateSafe(r.name, 90),
    ...(r.neighborhood ? { neighborhood: truncateSafe(r.neighborhood, 60) } : {}),
    ...(r.cuisine ? { cuisine: truncateSafe(r.cuisine, 50) } : {}),
    ...(r.price ? { price: r.price } : {}),
    requestCount: r.requestCount,
    status: r.status,
    createdAt: r.createdAt,
    url:
      r.city === "melbourne"
        ? `${SITE_BASE_URL}/melbourne`
        : SITE_BASE_URL
  }));

  const clock = getCityClock(params.city === "melbourne" ? "melbourne" : "sydney", now);
  return {
    ok: true as const,
    data: {
      meta: {
        sydneyTime: clock.formattedTime,
        sydneyDay: clock.dayName,
        city: params.city,
        total: filtered.length,
        returned: sliced.length
      },
      requests: sliced
    }
  };
}
