import { CITY_CONFIGS, type CitySlug } from "./cities";
import type { Venue } from "./types";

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

export interface ExpansionRegion {
  slug: string;
  name: string;
  tag: string;
  region: string;
  lat: number;
  lng: number;
  radiusKm: number;
  aliases: string[];
}

export const EXPANSION_REGIONS: readonly ExpansionRegion[] = [
  {
    slug: "brisbane",
    name: "Brisbane",
    tag: "Fortitude Valley, West End & South Bank",
    region: "Australia",
    lat: -27.4698,
    lng: 153.0251,
    radiusKm: 45,
    aliases: ["brisbane", "bne", "fortitude valley", "west end", "south bank", "newstead", "paddington qld"]
  },
  {
    slug: "perth",
    name: "Perth",
    tag: "Northbridge, Fremantle & Leederville",
    region: "Australia",
    lat: -31.9505,
    lng: 115.8605,
    radiusKm: 50,
    aliases: ["perth", "fremantle", "freo", "subiaco", "northbridge", "leederville", "joondalup", "mount lawley"]
  },
  {
    slug: "adelaide",
    name: "Adelaide",
    tag: "Gouger St, Central Market & East End",
    region: "Australia",
    lat: -34.9285,
    lng: 138.6007,
    radiusKm: 40,
    aliases: ["adelaide", "adl", "glenelg", "norwood", "gouger"]
  },
  {
    slug: "canberra",
    name: "Canberra",
    tag: "Braddon, Dickson & Kingston Foreshore",
    region: "Australia",
    lat: -35.2809,
    lng: 149.13,
    radiusKm: 35,
    aliases: ["canberra", "cbr", "braddon", "dickson", "kingston act"]
  },
  {
    slug: "gold-coast",
    name: "Gold Coast",
    tag: "Burleigh Heads, Broadbeach & Surfers",
    region: "Australia",
    lat: -28.0167,
    lng: 153.4,
    radiusKm: 40,
    aliases: ["gold coast", "burleigh", "broadbeach", "surfers paradise", "coolangatta"]
  },
  {
    slug: "tokyo",
    name: "Tokyo",
    tag: "Ramen, Kissaten & Izakayas",
    region: "Japan",
    lat: 35.6762,
    lng: 139.6503,
    radiusKm: 45,
    aliases: ["tokyo", "shibuya", "shinjuku", "ginza", "roppongi"]
  },
  {
    slug: "sf",
    name: "San Francisco",
    tag: "Mission Tacos, Bakeries & Sourdough",
    region: "USA",
    lat: 37.7749,
    lng: -122.4194,
    radiusKm: 45,
    aliases: ["san francisco", "sf", "bay area", "oakland", "berkeley"]
  },
  {
    slug: "london",
    name: "London",
    tag: "Soho, Borough & East End",
    region: "UK",
    lat: 51.5072,
    lng: -0.1276,
    radiusKm: 45,
    aliases: ["london", "soho", "shoreditch", "brixton", "camden"]
  },
  {
    slug: "nyc",
    name: "New York",
    tag: "Slices, Omakase & Late-Night",
    region: "USA",
    lat: 40.7128,
    lng: -74.006,
    radiusKm: 45,
    aliases: ["new york", "nyc", "manhattan", "brooklyn", "queens"]
  },
  {
    slug: "singapore",
    name: "Singapore",
    tag: "Hawker Centres, Tiong Bahru & Katong",
    region: "Singapore",
    lat: 1.3521,
    lng: 103.8198,
    radiusKm: 35,
    aliases: ["singapore", "sg", "tiong bahru", "katong", "orchard"]
  }
];

export interface LocationCoverage {
  status: "covered" | "metro_edge" | "uncovered";
  matchedLiveCity: CitySlug | null;
  countWithin5Km: number;
  nearestVenue: {
    id: string;
    name: string;
    neighborhood: string;
    city: CitySlug;
    distKm: number;
  } | null;
  matchedExpansionSlug: string | null;
  fallbackAreaLabel: string;
}

export function classifyLocationCoverage(
  lat: number,
  lng: number,
  datasetsByCity: Record<CitySlug, { venues: Venue[] }>
): LocationCoverage {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      status: "uncovered",
      matchedLiveCity: null,
      countWithin5Km: 0,
      nearestVenue: null,
      matchedExpansionSlug: null,
      fallbackAreaLabel: "Your area"
    };
  }

  let nearestVenue: LocationCoverage["nearestVenue"] = null;
  const countsByCity: Record<CitySlug, number> = { sydney: 0, melbourne: 0 };

  for (const city of ["sydney", "melbourne"] as CitySlug[]) {
    const list = datasetsByCity[city]?.venues || [];
    for (const v of list) {
      if (v.tier === "hq" || v.business_status === "CLOSED_PERMANENTLY") {
        continue;
      }
      const d = haversineKm(lat, lng, v.lat, v.lng);
      if (d <= 5) {
        countsByCity[city] += 1;
      }
      if (!nearestVenue || d < nearestVenue.distKm) {
        nearestVenue = {
          id: v.id,
          name: v.name,
          neighborhood: v.neighborhood,
          city,
          distKm: Number(d.toFixed(2))
        };
      }
    }
  }

  if (nearestVenue && countsByCity[nearestVenue.city] > 0) {
    return {
      status: "covered",
      matchedLiveCity: nearestVenue.city,
      countWithin5Km: countsByCity[nearestVenue.city],
      nearestVenue,
      matchedExpansionSlug: null,
      fallbackAreaLabel:
        nearestVenue.neighborhood || CITY_CONFIGS[nearestVenue.city].name
    };
  }

  let edgeCity: CitySlug | null = null;
  let edgeCityDist = Infinity;
  for (const city of ["sydney", "melbourne"] as CitySlug[]) {
    const cfg = CITY_CONFIGS[city];
    const inBounds =
      lat >= cfg.bounds.minLat &&
      lat <= cfg.bounds.maxLat &&
      lng >= cfg.bounds.minLng &&
      lng <= cfg.bounds.maxLng;
    const centerDist = haversineKm(lat, lng, cfg.center.lat, cfg.center.lng);
    if ((inBounds || centerDist <= 45) && centerDist < edgeCityDist) {
      edgeCity = city;
      edgeCityDist = centerDist;
    }
  }

  if (edgeCity) {
    return {
      status: "metro_edge",
      matchedLiveCity: edgeCity,
      countWithin5Km: 0,
      nearestVenue,
      matchedExpansionSlug: null,
      fallbackAreaLabel: `${CITY_CONFIGS[edgeCity].name} area`
    };
  }

  let matchedRegion: ExpansionRegion | null = null;
  let matchedRegionDist = Infinity;
  for (const reg of EXPANSION_REGIONS) {
    const d = haversineKm(lat, lng, reg.lat, reg.lng);
    if (d <= reg.radiusKm && d < matchedRegionDist) {
      matchedRegion = reg;
      matchedRegionDist = d;
    }
  }

  return {
    status: "uncovered",
    matchedLiveCity: null,
    countWithin5Km: 0,
    nearestVenue,
    matchedExpansionSlug: matchedRegion?.slug ?? null,
    fallbackAreaLabel: matchedRegion?.name ?? "Your area"
  };
}

export function resolveAreaRequestTarget(
  areaName: string,
  fallbackSlug?: string | null
): { citySlug: string; displayLabel: string } {
  const clean = areaName.replace(/[\r\n\t]+/g, " ").trim().slice(0, 80);
  const lower = clean.toLowerCase();

  for (const reg of EXPANSION_REGIONS) {
    if (
      reg.slug === lower ||
      reg.name.toLowerCase() === lower ||
      reg.aliases.some((alias) => lower.includes(alias))
    ) {
      return {
        citySlug: reg.slug,
        displayLabel: clean || reg.name
      };
    }
  }

  if (fallbackSlug && EXPANSION_REGIONS.some((r) => r.slug === fallbackSlug)) {
    const found = EXPANSION_REGIONS.find((r) => r.slug === fallbackSlug)!;
    return {
      citySlug: found.slug,
      displayLabel: clean || found.name
    };
  }

  return {
    citySlug: "suburb-request",
    displayLabel: clean || "My area"
  };
}

function sanitizeGeoText(raw: unknown, maxLen = 48): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export async function reverseGeocodeArea(
  lat: number,
  lng: number,
  externalSignal?: AbortSignal
): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (typeof fetch !== "function") return null;
  if (externalSignal?.aborted) return null;

  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const onExternalAbort = ctrl ? () => ctrl.abort() : null;
  if (ctrl && externalSignal && onExternalAbort) {
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    if (externalSignal.aborted) {
      ctrl.abort();
    }
  }
  const timer =
    ctrl && typeof setTimeout === "function"
      ? setTimeout(() => ctrl.abort(), 4000)
      : null;

  try {
    const resp = await fetch(
      `https://photon.komoot.io/reverse?lon=${encodeURIComponent(lng.toFixed(5))}&lat=${encodeURIComponent(lat.toFixed(5))}`,
      { signal: ctrl?.signal }
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      features?: Array<{
        properties?: {
          district?: string;
          locality?: string;
          suburb?: string;
          city?: string;
          town?: string;
          state?: string;
          country?: string;
        };
      }>;
    };
    const p = json.features?.[0]?.properties;
    if (!p) return null;

    const primary = sanitizeGeoText(
      p.district || p.suburb || p.locality || p.town || p.city
    );
    const secondary = sanitizeGeoText(
      p.city && p.city !== primary ? p.city : p.state || p.country,
      32
    );
    if (primary && secondary) return `${primary}, ${secondary}`;
    return primary || secondary || null;
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export async function forwardGeocodePlace(
  query: string,
  nearCenter?: { lat: number; lng: number },
  externalSignal?: AbortSignal
): Promise<{ lat: number; lng: number; label: string } | null> {
  const cleanQ = sanitizeGeoText(query, 80);
  if (cleanQ.length < 2 || typeof fetch !== "function") return null;
  if (externalSignal?.aborted) return null;

  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const onExternalAbort = ctrl ? () => ctrl.abort() : null;
  if (ctrl && externalSignal && onExternalAbort) {
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    if (externalSignal.aborted) {
      ctrl.abort();
    }
  }
  const timer =
    ctrl && typeof setTimeout === "function"
      ? setTimeout(() => ctrl.abort(), 4000)
      : null;

  try {
    const bias = nearCenter
      ? `&lat=${encodeURIComponent(nearCenter.lat.toFixed(4))}&lon=${encodeURIComponent(nearCenter.lng.toFixed(4))}`
      : "";
    const resp = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(`${cleanQ} Australia`)}&limit=1${bias}`,
      { signal: ctrl?.signal }
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: {
          name?: string;
          suburb?: string;
          city?: string;
          state?: string;
        };
      }>;
    };
    const feat = json.features?.[0];
    const coords = feat?.geometry?.coordinates;
    if (!coords || coords.length < 2) return null;
    const [gLng, gLat] = coords;
    if (!Number.isFinite(gLat) || !Number.isFinite(gLng)) return null;
    const p = feat.properties || {};
    const label =
      sanitizeGeoText(p.suburb || p.name || p.city) || cleanQ;
    return { lat: gLat, lng: gLng, label };
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}
