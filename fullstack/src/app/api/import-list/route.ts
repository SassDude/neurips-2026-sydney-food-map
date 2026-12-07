import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeCitySlug, type CitySlug } from "@/lib/cities";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import {
  readRequestTextBounded,
  readStreamTextBounded,
  safeFetchPublicText
} from "@/lib/ssrf";
import {
  isAllowedGoogleMapsRedirectHost,
  isAllowedTikTokRedirectHost,
  sanitizeTikTokThumbnailUrl
} from "@/lib/url-safety";
import { loadAtlasData } from "@/lib/venues-data";
import {
  MAX_IMPORT_ITEMS,
  type ParsedImportPlace,
  type ResolvedImportCandidate,
  extractAtlasMentionsFromText,
  extractCoordsFromGoogleMapsUrl,
  parseGoogleMapsUrl,
  parseKmlImport,
  parseTikTokImportUrl,
  parseYouTubeImportUrl,
  resolvePlacesAgainstAtlas,
  sanitizeImportUrl
} from "@/lib/list-import";

export const runtime = "nodejs";

const CityFieldSchema = z.enum(["sydney", "melbourne"]).optional();

const GoogleMapsBodySchema = z.object({
  mode: z.literal("google_maps"),
  city: CityFieldSchema,
  urls: z.array(z.string().trim().min(8).max(800)).min(1).max(25)
});

const TikTokBodySchema = z.object({
  mode: z.literal("tiktok"),
  city: CityFieldSchema,
  entries: z
    .array(
      z.object({
        url: z.string().trim().min(8).max(800),
        hint: z.string().max(200).optional()
      })
    )
    .min(1)
    .max(25)
});

const YouTubeBodySchema = z.object({
  mode: z.literal("youtube"),
  city: CityFieldSchema,
  entries: z
    .array(
      z.object({
        url: z.string().trim().min(8).max(800),
        hint: z.string().max(200).optional()
      })
    )
    .min(1)
    .max(25)
});

const InstagramBodySchema = z.object({
  mode: z.literal("instagram"),
  city: CityFieldSchema,
  entries: z
    .array(
      z.object({
        url: z.string().max(500).optional(),
        handle: z.string().max(80).optional(),
        hint: z.string().max(200).optional(),
        collectionName: z.string().max(120).optional()
      })
    )
    .min(1)
    .max(100)
});

const GeocodeBatchBodySchema = z.object({
  mode: z.literal("geocode_batch"),
  city: CityFieldSchema,
  places: z
    .array(
      z.object({
        tempId: z.string().trim().min(1).max(80),
        name: z.string().trim().min(2).max(120),
        address: z.string().max(160).optional(),
        neighborhood: z.string().max(80).optional()
      })
    )
    .min(1)
    .max(20)
});

const RequestBodySchema = z.discriminatedUnion("mode", [
  GoogleMapsBodySchema,
  TikTokBodySchema,
  YouTubeBodySchema,
  InstagramBodySchema,
  GeocodeBatchBodySchema
]);

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface GeocodeResult {
  lat: number;
  lng: number;
  address?: string;
  neighborhood?: string;
}

const CACHE_TTL_MS = 5 * 60_000;
const MAX_CACHE_ENTRIES = 200;
const MAX_UPSTREAM_JSON_BYTES = 256_000;

const tiktokOembedCache = new Map<
  string,
  CacheEntry<{
    caption?: string;
    authorName?: string;
    thumbnailUrl?: string;
    videoId?: string;
  }>
>();

const youtubeOembedCache = new Map<
  string,
  CacheEntry<{
    caption?: string;
    authorName?: string;
    isShort?: boolean;
  }>
>();

const photonCache = new Map<string, CacheEntry<GeocodeResult | null>>();

function setBoundedCache<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  value: T
) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest) map.delete(oldest);
  }
  map.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function getBoundedCache<T>(
  map: Map<string, CacheEntry<T>>,
  key: string
): T | undefined {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return undefined;
  }
  return entry.value;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < items.length) {
      const idx = nextIdx;
      nextIdx += 1;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workerCount = Math.min(limit, Math.max(1, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

const CITY_GEOCODE_CONFIG: Record<
  CitySlug,
  {
    suffix: string;
    stateLabel: string;
    biasLat: number;
    biasLon: number;
    bounds: { latMin: number; latMax: number; lngMin: number; lngMax: number };
  }
> = {
  sydney: {
    suffix: "Sydney NSW Australia",
    stateLabel: "Sydney NSW",
    biasLat: -33.8752,
    biasLon: 151.1997,
    bounds: { latMin: -34.25, latMax: -33.5, lngMin: 150.7, lngMax: 151.45 }
  },
  melbourne: {
    suffix: "Melbourne VIC Australia",
    stateLabel: "Melbourne VIC",
    biasLat: -37.8136,
    biasLon: 144.9631,
    bounds: { latMin: -38.15, latMax: -37.55, lngMin: 144.55, lngMax: 145.35 }
  }
};

async function geocodeCityPlace(
  city: CitySlug,
  name: string,
  address?: string,
  neighborhood?: string,
  deadlineMs?: number
): Promise<GeocodeResult | null> {
  const geoCfg = CITY_GEOCODE_CONFIG[city];
  const q = [name.trim(), address?.trim() || neighborhood?.trim(), geoCfg.suffix]
    .filter(Boolean)
    .join(" ");
  if (q.length < 5) return null;

  const key = `${city}:${q.toLowerCase()}`;
  const cached = getBoundedCache(photonCache, key);
  if (cached !== undefined) return cached;

  const remainingMs = deadlineMs ? deadlineMs - Date.now() : 6000;
  if (remainingMs <= 300) return null;

  let result: GeocodeResult | null = null;
  try {
    const resp = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${geoCfg.biasLat}&lon=${geoCfg.biasLon}&limit=1`,
      {
        redirect: "error",
        signal: AbortSignal.timeout(Math.min(6000, remainingMs))
      }
    );
    if (resp.ok) {
      const text = await readStreamTextBounded(resp, MAX_UPSTREAM_JSON_BYTES);
      const geo = JSON.parse(text) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            housenumber?: string;
            street?: string;
            suburb?: string;
            city?: string;
          };
        }>;
      };
      const feat = geo.features?.[0];
      const coords = feat?.geometry?.coordinates;
      if (
        coords &&
        Number.isFinite(coords[0]) &&
        Number.isFinite(coords[1]) &&
        coords[1] >= geoCfg.bounds.latMin &&
        coords[1] <= geoCfg.bounds.latMax &&
        coords[0] >= geoCfg.bounds.lngMin &&
        coords[0] <= geoCfg.bounds.lngMax
      ) {
        const p = feat.properties || {};
        const addr = [
          [p.housenumber, p.street].filter(Boolean).join(" "),
          p.suburb || p.city || neighborhood || geoCfg.stateLabel
        ]
          .filter(Boolean)
          .join(", ")
          .slice(0, 160);
        result = {
          lat: coords[1],
          lng: coords[0],
          ...(addr ? { address: addr } : {}),
          ...(p.suburb ? { neighborhood: p.suburb.slice(0, 60) } : {})
        };
      }
    }
  } catch {
    // Non-fatal geocoder fallback
  }

  setBoundedCache(photonCache, key, result);
  return result;
}

function decodeHtmlAttr(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function extractGoogleMapsTitleFromHtml(html: string): string | undefined {
  const ogMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const raw = decodeHtmlAttr(ogMatch?.[1] || titleMatch?.[1] || "").trim();
  const cleaned = raw.replace(/\s*[-·]\s*Google Maps$/i, "").trim();
  if (!cleaned || /^google maps$/i.test(cleaned)) return undefined;
  return cleaned.slice(0, 80);
}

function extractPlacesFromGoogleEntityListPayload(rawText: string): {
  title?: string;
  places: ParsedImportPlace[];
} {
  const cleaned = rawText.replace(/^\)\]\}'\s*\n?/, "").trim();
  if (!cleaned.startsWith("[")) return { places: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { places: [] };
  }

  const places: ParsedImportPlace[] = [];
  const seen = new Set<string>();
  let title: string | undefined;

  if (Array.isArray(parsed) && Array.isArray(parsed[0])) {
    const maybeTitle = parsed[0][4];
    if (typeof maybeTitle === "string" && maybeTitle.trim()) {
      title = maybeTitle.trim().slice(0, 80);
    }
  }

  const visit = (node: unknown, depth: number) => {
    if (depth > 8 || !Array.isArray(node) || places.length >= MAX_IMPORT_ITEMS) {
      return;
    }
    // Google entitylist item arrays commonly embed [null, null, lat, lng] alongside a string name/address
    let lat: number | undefined;
    let lng: number | undefined;
    const strings: string[] = [];

    for (const child of node) {
      if (
        Array.isArray(child) &&
        child.length >= 4 &&
        child[0] === null &&
        child[1] === null &&
        typeof child[2] === "number" &&
        typeof child[3] === "number" &&
        child[2] >= -90 &&
        child[2] <= 90 &&
        child[3] >= -180 &&
        child[3] <= 180 &&
        !(child[2] === 0 && child[3] === 0)
      ) {
        lat = child[2];
        lng = child[3];
      } else if (typeof child === "string" && child.trim().length >= 2) {
        strings.push(child.trim());
      }
    }

    if (lat !== undefined && lng !== undefined && strings.length > 0) {
      const candidateName = strings.find(
        (s) =>
          s.length >= 2 &&
          s.length <= 100 &&
          !/^https?:\/\//i.test(s) &&
          !/^0x[0-9a-f]+:0x[0-9a-f]+$/i.test(s)
      );
      if (candidateName) {
        const key = `${candidateName.toLowerCase()}::${lat.toFixed(4)},${lng.toFixed(4)}`;
        if (!seen.has(key)) {
          seen.add(key);
          places.push({
            tempId: `gm-list-${places.length + 1}`,
            name: candidateName,
            lat,
            lng,
            sourceUrl: `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`,
            sourcePlatform: "google_maps"
          });
        }
      }
    }

    for (const child of node) {
      if (Array.isArray(child)) visit(child, depth + 1);
    }
  };

  visit(parsed, 0);
  return { title, places };
}

function cleanTikTokCaptionToPlaceName(caption: string | undefined): string | undefined {
  if (!caption) return undefined;
  const cleaned = caption
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/#[A-Za-z0-9_]+/g, " ")
    .replace(/@[A-Za-z0-9._]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 3) return undefined;
  return cleaned.slice(0, 72);
}

function extractTikTokCollectionItemsFromHtml(
  html: string,
  collectionTitle?: string
): { title?: string; items: ParsedImportPlace[] } {
  const items: ParsedImportPlace[] = [];
  let title = collectionTitle;

  const jsonBlocks: string[] = [];
  const rehydrationMatch = html.match(
    /<script[^>]+id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (rehydrationMatch?.[1]) jsonBlocks.push(rehydrationMatch[1]);
  const sigiMatch = html.match(
    /<script[^>]+id=["']SIGI_STATE["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (sigiMatch?.[1]) jsonBlocks.push(sigiMatch[1]);

  for (const block of jsonBlocks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(block);
    } catch {
      continue;
    }

    const seenIds = new Set<string>();
    const walk = (node: unknown, depth: number) => {
      if (depth > 8 || !node || typeof node !== "object" || items.length >= 60) {
        return;
      }
      if (Array.isArray(node)) {
        for (const el of node) walk(el, depth + 1);
        return;
      }
      const obj = node as Record<string, unknown>;
      if (!title && typeof obj.collectionName === "string" && obj.collectionName.trim()) {
        title = obj.collectionName.trim().slice(0, 80);
      }
      if (
        typeof obj.id === "string" &&
        /^\d{10,24}$/.test(obj.id) &&
        typeof obj.desc === "string" &&
        !seenIds.has(obj.id)
      ) {
        seenIds.add(obj.id);
        const authorObj =
          obj.author && typeof obj.author === "object"
            ? (obj.author as Record<string, unknown>)
            : null;
        const uniqueId =
          typeof authorObj?.uniqueId === "string" &&
          /^[A-Za-z0-9._]{1,30}$/.test(authorObj.uniqueId)
            ? `@${authorObj.uniqueId}`
            : "@tiktok";
        const name = cleanTikTokCaptionToPlaceName(obj.desc) || `TikTok #${obj.id.slice(-6)}`;
        items.push({
          tempId: `tt-col-${items.length + 1}`,
          name,
          note: obj.desc.slice(0, 260),
          sourceUrl: `https://www.tiktok.com/${uniqueId}/video/${obj.id}`,
          sourcePlatform: "tiktok"
        });
      }
      for (const val of Object.values(obj)) {
        if (val && typeof val === "object") walk(val, depth + 1);
      }
    };
    walk(parsed, 0);
  }

  return { title, items };
}

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimitDistributed(`import-list:${clientIp}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many list import requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let rawBody: string;
  try {
    rawBody = await readRequestTextBounded(request, 256_000);
  } catch {
    return NextResponse.json(
      { error: "Import payload too large or unreadable." },
      { status: 400 }
    );
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsedReq = RequestBodySchema.safeParse(json);
  if (!parsedReq.success) {
    return NextResponse.json(
      { error: "Invalid import request parameters." },
      { status: 400 }
    );
  }

  const city = normalizeCitySlug(parsedReq.data.city);
  const { venues } = loadAtlasData(city);
  const warnings: string[] = [];
  const requestDeadline = Date.now() + 15_000;
  const remainingBudgetMs = (capMs: number) =>
    Math.max(0, Math.min(capMs, requestDeadline - Date.now()));

  if (parsedReq.data.mode === "geocode_batch") {
    const pairs = await mapWithConcurrency(
      parsedReq.data.places,
      3,
      async (p) => {
        if (remainingBudgetMs(1000) <= 500) {
          return [p.tempId, null] as const;
        }
        return [
          p.tempId,
          await geocodeCityPlace(
            city,
            p.name,
            p.address,
            p.neighborhood,
            requestDeadline
          )
        ] as const;
      }
    );
    const results: Record<string, GeocodeResult | null> = {};
    for (const [id, res] of pairs) {
      results[id] = res;
    }
    return NextResponse.json({ results });
  }

  if (parsedReq.data.mode === "google_maps") {
    const extracted: ParsedImportPlace[] = [];
    let suggestedTitle: string | undefined;

    for (let i = 0; i < parsedReq.data.urls.length; i += 1) {
      if (remainingBudgetMs(1000) <= 500) {
        warnings.push("Import timed out before processing all Google Maps links.");
        break;
      }
      const rawUrl = parsedReq.data.urls[i];
      let active = parseGoogleMapsUrl(rawUrl);
      if (!active) {
        warnings.push(`Skipped non-Google Maps link: ${rawUrl.slice(0, 64)}`);
        continue;
      }

      let prefetchedHtml: string | undefined;
      if (active.kind === "short_link") {
        const stepTimeout = remainingBudgetMs(8000);
        if (stepTimeout <= 500) {
          warnings.push("Import timed out before resolving remaining Google Maps links.");
          break;
        }
        try {
          const resp = await safeFetchPublicText(active.normalizedUrl, {
            timeoutMs: stepTimeout,
            maxBytes: 1_200_000,
            maxRedirects: 5,
            userAgent: "Mozilla/5.0 (compatible; WheresGoodListImporter/1.0)",
            allowedHostCheck: isAllowedGoogleMapsRedirectHost
          });
          const resolved = parseGoogleMapsUrl(resp.finalUrl);
          if (!resolved) {
            warnings.push(
              `Short link ${rawUrl.slice(0, 48)} did not resolve to a supported Google Maps page.`
            );
            continue;
          }
          active = resolved;
          prefetchedHtml = resp.text;
        } catch {
          warnings.push(`Could not resolve Google Maps short link: ${rawUrl.slice(0, 56)}`);
          continue;
        }
      }

      if (active.kind === "mymaps") {
        const stepTimeout = remainingBudgetMs(8000);
        if (stepTimeout <= 500) {
          warnings.push("Import timed out before fetching remaining Google My Maps links.");
          break;
        }
        try {
          const kmlResp = await safeFetchPublicText(active.kmlUrl, {
            timeoutMs: stepTimeout,
            maxBytes: 1_500_000,
            maxRedirects: 3,
            userAgent: "WheresGoodListImporter/1.0",
            allowedHostCheck: isAllowedGoogleMapsRedirectHost
          });
          if (kmlResp.status >= 200 && kmlResp.status < 300) {
            const kmlBundle = parseKmlImport(kmlResp.text);
            if (!suggestedTitle && kmlBundle.suggestedTitle) {
              suggestedTitle = kmlBundle.suggestedTitle;
            }
            extracted.push(...kmlBundle.items);
            if (kmlBundle.items.length === 0) {
              warnings.push("No placemarks found in that Google My Maps link (ensure the map is shared publicly).");
            }
          } else {
            warnings.push("Google My Maps returned an error (ensure the map is public/unlisted).");
          }
        } catch {
          warnings.push("Could not download KML from that Google My Maps link.");
        }
        continue;
      }

      if (active.kind === "shared_list") {
        let html = prefetchedHtml;
        if (!html && remainingBudgetMs(1000) > 500) {
          try {
            const listResp = await safeFetchPublicText(active.normalizedUrl, {
              timeoutMs: remainingBudgetMs(8000),
              maxBytes: 1_200_000,
              maxRedirects: 3,
              userAgent: "Mozilla/5.0 (compatible; WheresGoodListImporter/1.0)",
              allowedHostCheck: isAllowedGoogleMapsRedirectHost
            });
            if (parseGoogleMapsUrl(listResp.finalUrl)) {
              html = listResp.text;
            }
          } catch {
            // Non-fatal
          }
        }
        if (html) {
          const pageTitle = extractGoogleMapsTitleFromHtml(html);
          if (pageTitle && !suggestedTitle) suggestedTitle = pageTitle;
        }

        let foundListPlaces: ParsedImportPlace[] = [];
        if (remainingBudgetMs(1000) > 500) {
          try {
            const entityUrl = `https://www.google.com/maps/preview/entitylist/getlist?authuser=0&hl=en&gl=au&pb=!1m1!1s${encodeURIComponent(active.listId)}!2e2!3e2!4i500!16b1`;
            const entityResp = await safeFetchPublicText(entityUrl, {
              timeoutMs: remainingBudgetMs(8000),
              maxBytes: 1_200_000,
              maxRedirects: 2,
              userAgent: "Mozilla/5.0 (compatible; WheresGoodListImporter/1.0)",
              allowedHostCheck: isAllowedGoogleMapsRedirectHost
            });
            if (entityResp.status >= 200 && entityResp.status < 300) {
              const parsedList = extractPlacesFromGoogleEntityListPayload(entityResp.text);
              if (parsedList.title && !suggestedTitle) suggestedTitle = parsedList.title;
              foundListPlaces = parsedList.places;
            }
          } catch {
            // Shared list endpoint unavailable or gated
          }
        }

        if (foundListPlaces.length > 0) {
          extracted.push(...foundListPlaces);
        } else {
          warnings.push(
            "Shared Google Maps lists are often protected from automated reads. Export your Saved list via Google Takeout (takeout.google.com -> Saved -> CSV/JSON) and drop the file here, or paste individual Google Maps place links."
          );
        }
        continue;
      }

      if (active.kind === "short_link") {
        warnings.push(`Could not fully resolve Google Maps short link: ${rawUrl.slice(0, 56)}`);
        continue;
      }

      // Single place or coordinate link
      let placeName = active.kind === "place" ? active.placeName : undefined;
      let coords = active.coords;
      if (!placeName) {
        let html = prefetchedHtml;
        if (!html && remainingBudgetMs(1000) > 500) {
          try {
            const placeResp = await safeFetchPublicText(active.normalizedUrl, {
              timeoutMs: remainingBudgetMs(7000),
              maxBytes: 1_000_000,
              maxRedirects: 3,
              userAgent: "Mozilla/5.0 (compatible; WheresGoodListImporter/1.0)",
              allowedHostCheck: isAllowedGoogleMapsRedirectHost
            });
            if (parseGoogleMapsUrl(placeResp.finalUrl)) {
              html = placeResp.text;
              coords = coords || extractCoordsFromGoogleMapsUrl(placeResp.finalUrl);
            }
          } catch {
            // Non-fatal
          }
        }
        if (html) {
          placeName = extractGoogleMapsTitleFromHtml(html);
        }
      }

      if (placeName) {
        extracted.push({
          tempId: `gm-place-${i + 1}`,
          name: placeName,
          ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
          sourceUrl: active.normalizedUrl,
          sourcePlatform: "google_maps"
        });
      } else {
        warnings.push(`Could not extract a place name from ${rawUrl.slice(0, 60)}.`);
      }
    }

    const bounded = extracted.slice(0, MAX_IMPORT_ITEMS);
    const resolved: ResolvedImportCandidate[] = resolvePlacesAgainstAtlas(bounded, venues);
    return NextResponse.json({
      items: resolved,
      ...(suggestedTitle ? { suggestedTitle } : {}),
      warnings
    });
  }

  if (parsedReq.data.mode === "tiktok") {
    const extracted: ParsedImportPlace[] = [];
    let suggestedTitle: string | undefined;
    const videoEntries: Array<{
      index: number;
      targetUrl: string;
      username?: string;
      videoId?: string;
      hint?: string;
    }> = [];
    let collectionCount = 0;

    for (let i = 0; i < parsedReq.data.entries.length; i += 1) {
      const entry = parsedReq.data.entries[i];
      const parsed = parseTikTokImportUrl(entry.url);
      if (!parsed) {
        warnings.push(`Skipped non-TikTok URL: ${entry.url.slice(0, 60)}`);
        continue;
      }

      if (parsed.kind === "collection") {
        if (parsed.collectionTitle && !suggestedTitle) {
          suggestedTitle = parsed.collectionTitle;
        }
        collectionCount += 1;
        if (collectionCount > 3) {
          warnings.push("You can resolve up to 3 TikTok collection URLs per import.");
          continue;
        }
        if (remainingBudgetMs(1000) <= 500) {
          warnings.push("Import timed out before fetching remaining TikTok collections.");
          break;
        }
        try {
          const colResp = await safeFetchPublicText(parsed.normalizedUrl, {
            timeoutMs: remainingBudgetMs(8000),
            maxBytes: 1_500_000,
            maxRedirects: 4,
            userAgent: "Mozilla/5.0 (compatible; WheresGoodListImporter/1.0)",
            allowedHostCheck: isAllowedTikTokRedirectHost
          });
          if (!parseTikTokImportUrl(colResp.finalUrl)) {
            warnings.push("Collection link redirected outside TikTok.");
            continue;
          }
          const colData = extractTikTokCollectionItemsFromHtml(
            colResp.text,
            parsed.collectionTitle
          );
          if (colData.title && !suggestedTitle) suggestedTitle = colData.title;
          if (colData.items.length > 0) {
            extracted.push(...colData.items);
          } else {
            warnings.push(
              "TikTok collection pages require login or anti-bot verification on server fetch. Paste individual TikTok video links (with optional ' - Place Name') or upload your TikTok Data Export (user_data_tiktok.json / Favorite Videos.txt)."
            );
          }
        } catch {
          warnings.push(
            "Could not load that TikTok collection directly. Try pasting individual TikTok video URLs or uploading your TikTok Data Export JSON/TXT."
          );
        }
        continue;
      }

      if (parsed.kind === "profile") {
        warnings.push(
          `Skipped TikTok profile link @${parsed.username}; paste specific TikTok video or collection URLs.`
        );
        continue;
      }

      videoEntries.push({
        index: i,
        targetUrl:
          parsed.kind === "video" ? parsed.oembedTargetUrl : parsed.normalizedUrl,
        username: parsed.kind === "video" ? parsed.username : undefined,
        videoId: parsed.kind === "video" ? parsed.videoId : undefined,
        hint: entry.hint?.trim() || undefined
      });
    }

    const oembedResults = await mapWithConcurrency(
      videoEntries,
      4,
      async (item) => {
        let meta = getBoundedCache(tiktokOembedCache, item.targetUrl);
        if (!meta) {
          meta = {};
          const stepTimeout = remainingBudgetMs(8000);
          if (stepTimeout > 300) {
            try {
              const resp = await fetch(
                `https://www.tiktok.com/oembed?url=${encodeURIComponent(item.targetUrl)}`,
                {
                  headers: { "User-Agent": "SydneyTableBot/1.0" },
                  redirect: "error",
                  signal: AbortSignal.timeout(stepTimeout)
                }
              );
              if (resp.ok) {
                const text = await readStreamTextBounded(resp, MAX_UPSTREAM_JSON_BYTES);
                const data = JSON.parse(text) as {
                  title?: string;
                  author_name?: string;
                  thumbnail_url?: string;
                  embed_product_id?: string;
                };
                const validProductId =
                  typeof data.embed_product_id === "string" &&
                  /^\d{10,24}$/.test(data.embed_product_id)
                    ? data.embed_product_id
                    : undefined;
                const validThumb = sanitizeTikTokThumbnailUrl(data.thumbnail_url);
                meta = {
                  caption:
                    typeof data.title === "string" ? data.title.slice(0, 300) : undefined,
                  authorName:
                    typeof data.author_name === "string"
                      ? data.author_name.slice(0, 80)
                      : undefined,
                  thumbnailUrl: validThumb,
                  videoId: validProductId || item.videoId
                };
                setBoundedCache(tiktokOembedCache, item.targetUrl, meta);
              }
            } catch {
              // Non-fatal TikTok oEmbed fallback
            }
          }
        }
        return { item, meta };
      }
    );

    for (const { item, meta } of oembedResults) {
      const vid = meta.videoId || item.videoId;
      const canonicalUrl = vid
        ? `https://www.tiktok.com/${item.username ? `@${item.username}` : "@tiktok"}/video/${vid}`
        : item.targetUrl;
      const caption = meta.caption || "";
      const combined = `${item.hint || ""} ${caption}`.trim();
      const mentions = extractAtlasMentionsFromText(combined, venues);

      if (mentions.length > 0 && !item.hint) {
        for (const v of mentions) {
          extracted.push({
            tempId: `tt-${item.index}-${v.id}`,
            name: v.name,
            neighborhood: v.neighborhood,
            lat: v.lat,
            lng: v.lng,
            note: caption ? `${meta.authorName ? `@${meta.authorName}: ` : ""}${caption}`.slice(0, 260) : undefined,
            sourceUrl: canonicalUrl,
            ...(vid ? { videoId: vid } : {}),
            ...(meta.authorName ? { authorName: meta.authorName } : {}),
            ...(meta.thumbnailUrl ? { thumbnailUrl: meta.thumbnailUrl } : {}),
            sourcePlatform: "tiktok"
          });
        }
      } else {
        const placeName =
          item.hint ||
          cleanTikTokCaptionToPlaceName(caption) ||
          (vid ? `TikTok Saved #${vid.slice(-6)}` : "TikTok Saved Spot");
        extracted.push({
          tempId: `tt-${item.index}`,
          name: placeName,
          note: caption
            ? `${meta.authorName ? `${meta.authorName}: ` : ""}${caption}`.slice(0, 260)
            : undefined,
          sourceUrl: canonicalUrl,
          ...(vid ? { videoId: vid } : {}),
          ...(meta.authorName ? { authorName: meta.authorName } : {}),
          ...(meta.thumbnailUrl ? { thumbnailUrl: meta.thumbnailUrl } : {}),
          sourcePlatform: "tiktok"
        });
      }
    }

    const bounded = extracted.slice(0, MAX_IMPORT_ITEMS);
    const resolved = resolvePlacesAgainstAtlas(bounded, venues);
    return NextResponse.json({
      items: resolved,
      ...(suggestedTitle ? { suggestedTitle } : {}),
      warnings
    });
  }

  if (parsedReq.data.mode === "youtube") {
    const extracted: ParsedImportPlace[] = [];
    const ytEntries: Array<{
      index: number;
      videoId: string;
      isShort: boolean;
      targetUrl: string;
      thumbnailUrl: string;
      hint?: string;
    }> = [];

    for (let i = 0; i < parsedReq.data.entries.length; i += 1) {
      const entry = parsedReq.data.entries[i];
      const parsedYt = parseYouTubeImportUrl(entry.url);
      if (!parsedYt) {
        warnings.push(`Skipped non-YouTube URL: ${entry.url.slice(0, 60)}`);
        continue;
      }
      ytEntries.push({
        index: i,
        videoId: parsedYt.videoId,
        isShort: parsedYt.isShort,
        targetUrl: parsedYt.oembedTargetUrl,
        thumbnailUrl: parsedYt.thumbnailUrl,
        hint: entry.hint?.trim() || undefined
      });
    }

    const ytResults = await mapWithConcurrency(
      ytEntries,
      4,
      async (item) => {
        let meta = getBoundedCache(youtubeOembedCache, item.targetUrl);
        if (!meta) {
          meta = {};
          const stepTimeout = remainingBudgetMs(6000);
          if (stepTimeout > 300) {
            try {
              const resp = await fetch(
                `https://www.youtube.com/oembed?url=${encodeURIComponent(item.targetUrl)}&format=json`,
                {
                  redirect: "error",
                  signal: AbortSignal.timeout(stepTimeout)
                }
              );
              if (resp.ok) {
                const text = await readStreamTextBounded(resp, MAX_UPSTREAM_JSON_BYTES);
                const data = JSON.parse(text) as {
                  title?: string;
                  author_name?: string;
                  width?: number;
                  height?: number;
                };
                const caption =
                  typeof data.title === "string" ? data.title.slice(0, 300) : undefined;
                const portrait =
                  Number(data.height) > 0 &&
                  Number(data.width) > 0 &&
                  Number(data.height) > Number(data.width);
                meta = {
                  caption,
                  authorName:
                    typeof data.author_name === "string"
                      ? data.author_name.slice(0, 80)
                      : undefined,
                  isShort: Boolean(
                    item.isShort || portrait || (caption && /#shorts?\b/i.test(caption))
                  )
                };
                setBoundedCache(youtubeOembedCache, item.targetUrl, meta);
              }
            } catch {
              // Non-fatal YouTube oEmbed fallback
            }
          }
        }
        return { item, meta };
      }
    );

    for (const { item, meta } of ytResults) {
      const caption = meta.caption || "";
      const finalIsShort = Boolean(
        item.isShort || meta.isShort || /#shorts?\b/i.test(caption)
      );
      const canonicalUrl = finalIsShort
        ? `https://www.youtube.com/shorts/${item.videoId}`
        : `https://www.youtube.com/watch?v=${item.videoId}`;
      const combined = `${item.hint || ""} ${caption}`.trim();
      const mentions = extractAtlasMentionsFromText(combined, venues);

      if (mentions.length > 0 && !item.hint) {
        for (const v of mentions) {
          extracted.push({
            tempId: `yt-${item.index}-${v.id}`,
            name: v.name,
            neighborhood: v.neighborhood,
            lat: v.lat,
            lng: v.lng,
            note: caption
              ? `${meta.authorName ? `${meta.authorName}: ` : ""}${caption}`.slice(0, 260)
              : undefined,
            sourceUrl: canonicalUrl,
            videoId: item.videoId,
            ...(meta.authorName ? { authorName: meta.authorName } : {}),
            thumbnailUrl: item.thumbnailUrl,
            sourcePlatform: "youtube"
          });
        }
      } else {
        const placeName =
          item.hint ||
          cleanTikTokCaptionToPlaceName(caption) ||
          `YouTube Short ${item.videoId}`;
        extracted.push({
          tempId: `yt-${item.index}`,
          name: placeName,
          note: caption
            ? `${meta.authorName ? `${meta.authorName}: ` : ""}${caption}`.slice(0, 260)
            : undefined,
          sourceUrl: canonicalUrl,
          videoId: item.videoId,
          ...(meta.authorName ? { authorName: meta.authorName } : {}),
          thumbnailUrl: item.thumbnailUrl,
          sourcePlatform: "youtube"
        });
      }
    }

    const bounded = extracted.slice(0, MAX_IMPORT_ITEMS);
    const resolved = resolvePlacesAgainstAtlas(bounded, venues);
    return NextResponse.json({
      items: resolved,
      warnings
    });
  }

  // mode === "instagram"
  const igPlaces: ParsedImportPlace[] = parsedReq.data.entries.map((e, idx) => {
    const safeUrl = sanitizeImportUrl(e.url);
    const cleanHandle = e.handle?.trim().replace(/^@+/, "");
    const cleanHint = e.hint?.trim();
    const name =
      cleanHint ||
      (cleanHandle ? `@${cleanHandle}` : undefined) ||
      `Instagram Save #${idx + 1}`;
    return {
      tempId: `ig-${idx + 1}`,
      name,
      ...(cleanHandle ? { instagramHandle: cleanHandle } : {}),
      ...(e.collectionName ? { collectionName: e.collectionName.trim() } : {}),
      ...(safeUrl ? { sourceUrl: safeUrl } : {}),
      sourcePlatform: "instagram"
    };
  });

  const resolved = resolvePlacesAgainstAtlas(
    igPlaces.slice(0, MAX_IMPORT_ITEMS),
    venues
  );

  // Geocode up to 12 named unmatched spots inside selected city
  const toGeocode = resolved
    .filter(
      (r) =>
        !r.matchedVenueId &&
        !r.lat &&
        r.name.length >= 3 &&
        !/^Instagram (?:Save|Post|Reel)/i.test(r.name)
    )
    .slice(0, 12);

  if (toGeocode.length > 0) {
    const geoPairs = await mapWithConcurrency(
      toGeocode,
      3,
      async (r) => {
        if (remainingBudgetMs(1000) <= 300) {
          return [r.tempId, null] as const;
        }
        return [
          r.tempId,
          await geocodeCityPlace(
            city,
            r.name.startsWith("@") ? r.name.slice(1) : r.name,
            undefined,
            undefined,
            requestDeadline
          )
        ] as const;
      }
    );
    const geoMap = new Map(geoPairs);
    for (const r of resolved) {
      const g = geoMap.get(r.tempId);
      if (g) {
        r.lat = g.lat;
        r.lng = g.lng;
        if (!r.address && g.address) r.address = g.address;
        if (!r.neighborhood && g.neighborhood) r.neighborhood = g.neighborhood;
      }
    }
  }

  return NextResponse.json({
    items: resolved,
    warnings
  });
}
