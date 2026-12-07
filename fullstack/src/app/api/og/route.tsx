import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { CITY_CONFIGS, parseCitySlug, type CitySlug } from "@/lib/cities";
import { loadAtlasData, loadMultiCityAtlasData } from "@/lib/venues-data";
import {
  resolveCatalogArea,
  resolveCatalogCreator,
  resolveCatalogCuisine,
  resolveCatalogVenue
} from "@/lib/catalog-filters";
import { resolvePublicListForShare } from "@/lib/public-list-resolver";
import { computeBench } from "@/lib/bench";
import { getCityClock, getCityOpenStatus } from "@/lib/hours";
import { resolvePublicMeetupById } from "@/lib/agent-live";
import type { Venue } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

function formatDist(km: number): string {
  if (km < 1) return `${Math.max(40, Math.round(km * 1000))}m`;
  return `${km.toFixed(1)}km`;
}

function formatCityClockLabel(city: CitySlug): string {
  const clk = getCityClock(city);
  const h24 = Math.floor(clk.hourFloat);
  const mins = Math.floor((clk.hourFloat - h24) * 60);
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const code = city === "melbourne" ? "MEL" : "SYD";
  return `${h12}:${String(mins).padStart(2, "0")} ${suffix} ${code}`;
}

function cleanText(val: string | null, maxLen: number): string {
  if (!val) return "";
  return val
    .replace(/[\r\n\t<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function clampCoord(
  raw: string | null,
  min: number,
  max: number,
  fallback: number
): { value: number; isCustom: boolean } {
  if (!raw) return { value: fallback, isCustom: false };
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) {
    return { value: fallback, isCustom: false };
  }
  return { value: n, isCustom: true };
}

function formatCompactOpenLabel(raw: string): string {
  return raw
    .replace(/^Open now\s*·\s*until\s*/i, "Open til ")
    .replace(/^Open now\s*·\s*/i, "")
    .replace(/^Closed\s*·\s*/i, "")
    .replace(/:00\s*(AM|PM)/gi, (_, ap: string) => ap.toLowerCase())
    .replace(/\s+(AM|PM)/gi, (_, ap: string) => ap.toLowerCase());
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}...`;
}

function clampInt(
  raw: string | null,
  min: number,
  max: number,
  fallback: number
): number {
  if (!raw) return fallback;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

const ESRI_TILE_ORIGIN = "https://server.arcgisonline.com";
const MAX_OG_TILE_BYTES = 512 * 1024;
const OG_TILE_SIZE = 256;

interface BasemapTileOverlay {
  key: string;
  left: number;
  top: number;
  baseDataUri: string;
  refDataUri: string | null;
}

interface CreatorBasemapResult {
  tiles: BasemapTileOverlay[];
  project: (lat: number, lng: number) => { x: number; y: number };
}

function latLngToWorldPx(lat: number, lng: number, zoom: number): { wx: number; wy: number } {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const worldSize = OG_TILE_SIZE * Math.pow(2, zoom);
  const wx = ((lng + 180) / 360) * worldSize;
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const wy =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize;
  return { wx, wy };
}

async function fetchEsriTileDataUri(
  layer: "Canvas/World_Light_Gray_Base" | "Canvas/World_Light_Gray_Reference",
  z: number,
  x: number,
  y: number,
  timeoutMs = 2200
): Promise<string | null> {
  if (!Number.isInteger(z) || z < 11 || z > 15) return null;
  const limit = 1 << z;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= limit || y < 0 || y >= limit) {
    return null;
  }
  const url = `${ESRI_TILE_ORIGIN}/ArcGIS/rest/services/${layer}/MapServer/tile/${z}/${y}/${x}`;
  try {
    const parsed = new URL(url);
    if (parsed.origin !== ESRI_TILE_ORIGIN) return null;
    const res = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
      headers: {
        "User-Agent": "wheresgood-food-og/1.0 (+https://wheresgood.food)"
      }
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_OG_TILE_BYTES) return null;
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng =
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47;
    if (!isJpeg && !isPng) return null;
    const mime = isPng ? "image/png" : "image/jpeg";
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

async function fetchCreatorBasemapTiles(
  points: Array<{ lat: number; lng: number }>,
  frameW: number,
  frameH: number
): Promise<CreatorBasemapResult | null> {
  if (points.length === 0) return null;

  const usableW = frameW * 0.68;
  const usableH = frameH * 0.64;
  let chosenZoom = 11;
  let centerWx = 0;
  let centerWy = 0;

  for (let z = 15; z >= 11; z--) {
    const projected = points.map((p) => latLngToWorldPx(p.lat, p.lng, z));
    const minWx = Math.min(...projected.map((p) => p.wx));
    const maxWx = Math.max(...projected.map((p) => p.wx));
    const minWy = Math.min(...projected.map((p) => p.wy));
    const maxWy = Math.max(...projected.map((p) => p.wy));
    centerWx = (minWx + maxWx) / 2;
    centerWy = (minWy + maxWy) / 2;
    chosenZoom = z;
    if (maxWx - minWx <= usableW && maxWy - minWy <= usableH) {
      break;
    }
  }

  const tlWx = centerWx - frameW / 2;
  const tlWy = centerWy - frameH / 2;
  const txMin = Math.floor(tlWx / OG_TILE_SIZE);
  const txMax = Math.floor((tlWx + frameW - 1) / OG_TILE_SIZE);
  const tyMin = Math.floor(tlWy / OG_TILE_SIZE);
  const tyMax = Math.floor((tlWy + frameH - 1) / OG_TILE_SIZE);
  const nTiles = 1 << chosenZoom;

  const coords: Array<{ tx: number; ty: number; wrappedX: number }> = [];
  for (let tx = txMin; tx <= txMax; tx++) {
    const wrappedX = ((tx % nTiles) + nTiles) % nTiles;
    for (let ty = tyMin; ty <= tyMax; ty++) {
      if (ty >= 0 && ty < nTiles) {
        coords.push({ tx, ty, wrappedX });
      }
    }
  }
  if (coords.length === 0 || coords.length > 12) return null;

  const fetched = await Promise.all(
    coords.map(async ({ tx, ty, wrappedX }) => {
      const [baseDataUri, refDataUri] = await Promise.all([
        fetchEsriTileDataUri("Canvas/World_Light_Gray_Base", chosenZoom, wrappedX, ty),
        fetchEsriTileDataUri("Canvas/World_Light_Gray_Reference", chosenZoom, wrappedX, ty)
      ]);
      return { tx, ty, baseDataUri, refDataUri };
    })
  );

  const okTiles = fetched.filter(
    (t): t is { tx: number; ty: number; baseDataUri: string; refDataUri: string | null } =>
      Boolean(t.baseDataUri)
  );
  if (okTiles.length === 0 || okTiles.length * 2 < coords.length) {
    return null;
  }

  return {
    tiles: okTiles.map((t) => ({
      key: `${chosenZoom}-${t.tx}-${t.ty}`,
      left: Math.round(t.tx * OG_TILE_SIZE - tlWx),
      top: Math.round(t.ty * OG_TILE_SIZE - tlWy),
      baseDataUri: t.baseDataUri,
      refDataUri: t.refDataUri
    })),
    project: (lat: number, lng: number) => {
      const { wx, wy } = latLngToWorldPx(lat, lng, chosenZoom);
      return {
        x: Math.max(20, Math.min(frameW - 20, wx - tlWx)),
        y: Math.max(34, Math.min(frameH - 28, wy - tlWy))
      };
    }
  };
}

function pickTopConsensusKey(
  spotVotes: Record<string, { score: number; mustGo: number }> | undefined
): string | null {
  if (!spotVotes) return null;
  let bestKey: string | null = null;
  let bestScore = 0;
  let bestMustGo = -1;
  for (const [key, summary] of Object.entries(spotVotes)) {
    if (!summary || summary.score <= 0) continue;
    if (
      summary.score > bestScore ||
      (summary.score === bestScore && summary.mustGo > bestMustGo)
    ) {
      bestKey = key;
      bestScore = summary.score;
      bestMustGo = summary.mustGo;
    }
  }
  return bestKey;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const requestedCity = parseCitySlug(searchParams.get("city"));

  if (searchParams.get("mode") === "passport") {
    const dinerName = cleanText(searchParams.get("name"), 28) || "Sydney Diner";
    const visited = clampInt(searchParams.get("visited"), 0, 250, 0);
    const goAgain = clampInt(searchParams.get("goAgain"), 0, 250, 0);
    const convPct = clampInt(searchParams.get("conv"), 0, 100, 0);
    const crewCount = clampInt(searchParams.get("crew"), 0, 99, 0);
    const topCuisine =
      cleanText(searchParams.get("cuisine"), 36) || "Sydney Dining";
    const topSuburb =
      cleanText(searchParams.get("suburb"), 28) || "Darling Harbour";
    const favoriteSpot =
      cleanText(searchParams.get("top"), 38) || "Exploring ICC Sydney";
    const topDishes =
      cleanText(searchParams.get("dishes"), 48) || "Curating standout plates";

    return new ImageResponse(
      (
        <div
          style={{
            width: "1200px",
            height: "630px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            backgroundColor: "#F8F3EC",
            color: "#161413",
            padding: "48px 56px",
            fontFamily:
              "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
            position: "relative",
            overflow: "hidden"
          }}
        >
          {/* Top header row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%"
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                backgroundColor: "#FFFFFF",
                border: "1.5px solid #E2D7CA",
                borderRadius: "999px",
                padding: "10px 20px"
              }}
            >
              <div
                style={{
                  width: "12px",
                  height: "12px",
                  borderRadius: "999px",
                  backgroundColor: "#1F7A54",
                  display: "flex"
                }}
              />
              <span
                style={{
                  fontSize: "16px",
                  fontWeight: 800,
                  letterSpacing: "0.06em",
                  color: "#161413"
                }}
              >
                SYDNEY FOOD WRAPPED · NEURIPS 2026
              </span>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                backgroundColor: "#161413",
                color: "#FFFFFF",
                borderRadius: "999px",
                padding: "10px 20px",
                fontSize: "16px",
                fontWeight: 700
              }}
            >
              wheresgood.food
            </div>
          </div>

          {/* Center headline & 4 stat tiles */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "24px",
              width: "100%"
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px"
              }}
            >
              <span
                style={{
                  fontSize: "48px",
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: "#161413"
                }}
              >
                {dinerName}&apos;s Dining Passport
              </span>
              <span
                style={{
                  fontSize: "22px",
                  fontWeight: 500,
                  color: "#575049"
                }}
              >
                Tracked visits, conversion &amp; curated favorites around ICC Sydney
              </span>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "row",
                gap: "18px",
                width: "100%"
              }}
            >
              {[
                {
                  label: "SPOTS VISITED",
                  value: String(visited),
                  accent: "#1F7A54"
                },
                {
                  label: "WOULD GO AGAIN",
                  value: String(goAgain),
                  accent: "#EA580C"
                },
                {
                  label: "PLAN -> VISIT",
                  value: `${convPct}%`,
                  accent: "#161413"
                },
                {
                  label: "DINING CREW",
                  value: String(crewCount),
                  accent: "#B45309"
                }
              ].map((tile) => (
                <div
                  key={tile.label}
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    backgroundColor: "#FFFFFF",
                    border: "1.5px solid #E2D7CA",
                    borderRadius: "22px",
                    padding: "22px 24px",
                    minHeight: "136px"
                  }}
                >
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                      color: "#70685F"
                    }}
                  >
                    {tile.label}
                  </span>
                  <span
                    style={{
                      fontSize: "46px",
                      fontWeight: 800,
                      color: tile.accent
                    }}
                  >
                    {tile.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Taste Signature bottom strip */}
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              gap: "18px",
              width: "100%",
              backgroundColor: "#161413",
              color: "#FFFFFF",
              borderRadius: "24px",
              padding: "22px 28px",
              alignItems: "center",
              justifyContent: "space-between"
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", flex: 1 }}>
              <span style={{ fontSize: "12px", fontWeight: 700, color: "#9CA3AF" }}>
                TOP CUISINE
              </span>
              <span style={{ fontSize: "20px", fontWeight: 700, color: "#FFFFFF" }}>
                {topCuisine}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", flex: 1 }}>
              <span style={{ fontSize: "12px", fontWeight: 700, color: "#9CA3AF" }}>
                HOME BASE
              </span>
              <span style={{ fontSize: "20px", fontWeight: 700, color: "#FFFFFF" }}>
                {topSuburb}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", flex: 1.2 }}>
              <span style={{ fontSize: "12px", fontWeight: 700, color: "#9CA3AF" }}>
                FAVORITE SPOT
              </span>
              <span style={{ fontSize: "20px", fontWeight: 700, color: "#FDBA74" }}>
                {favoriteSpot}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", flex: 1.2 }}>
              <span style={{ fontSize: "12px", fontWeight: 700, color: "#9CA3AF" }}>
                STANDOUT DISHES
              </span>
              <span style={{ fontSize: "18px", fontWeight: 600, color: "#86EFAC" }}>
                {topDishes}
              </span>
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          "Cache-Control": "public, max-age=300"
        }
      }
    );
  }

  const matchedList = await resolvePublicListForShare(
    cleanText(searchParams.get("list"), 64)
  );
  const city = matchedList?.city ?? requestedCity;
  const cfg = CITY_CONFIGS[city];
  const defaultLat = cfg.center.lat;
  const defaultLng = cfg.center.lng;

  const latParsed = clampCoord(
    searchParams.get("lat"),
    cfg.bounds.minLat - 0.1,
    cfg.bounds.maxLat + 0.1,
    defaultLat
  );
  const lngParsed = clampCoord(
    searchParams.get("lng"),
    cfg.bounds.minLng - 0.1,
    cfg.bounds.maxLng + 0.1,
    defaultLng
  );

  // Only read Vercel edge IP geolocation headers when running on Vercel
  const ipLat = process.env.VERCEL
    ? clampCoord(
        req.headers.get("x-vercel-ip-latitude"),
        cfg.bounds.minLat,
        cfg.bounds.maxLat,
        defaultLat
      )
    : { value: defaultLat, isCustom: false };
  const ipLng = process.env.VERCEL
    ? clampCoord(
        req.headers.get("x-vercel-ip-longitude"),
        cfg.bounds.minLng,
        cfg.bounds.maxLng,
        defaultLng
      )
    : { value: defaultLng, isCustom: false };

  const { venues } = loadAtlasData(city);
  const { allVenues } = loadMultiCityAtlasData();
  const dining = venues.filter(
    (v) =>
      v.tier !== "hq" &&
      v.tier !== "precinct" &&
      v.business_status !== "CLOSED_PERMANENTLY"
  );
  const allDining = allVenues.filter(
    (v) =>
      v.tier !== "hq" &&
      v.tier !== "precinct" &&
      v.business_status !== "CLOSED_PERMANENTLY"
  );

  const tableParam = cleanText(searchParams.get("table"), 80);
  const matchedMeetup = tableParam
    ? await resolvePublicMeetupById(tableParam)
    : null;

  const matchedCuisine = resolveCatalogCuisine(
    dining,
    cleanText(searchParams.get("cuisine"), 40)
  );
  const areaParam =
    resolveCatalogArea(dining, cleanText(searchParams.get("area"), 32)) || "";
  const requestedVenue = resolveCatalogVenue(
    dining,
    cleanText(searchParams.get("venue"), 64)
  );
  const matchedVenue =
    requestedVenue ||
    (matchedMeetup?.venueId
      ? resolveCatalogVenue(dining, matchedMeetup.venueId)
      : undefined);
  const creatorParam =
    resolveCatalogCreator(dining, cleanText(searchParams.get("creator"), 36)) || "";
  const cuisineParam = matchedCuisine?.label || "";

  const listCustomVenues: Venue[] = matchedList
    ? matchedList.customPlaces
        .filter(
          (p) =>
            typeof p.lat === "number" &&
            typeof p.lng === "number" &&
            Number.isFinite(p.lat) &&
            Number.isFinite(p.lng)
        )
        .map((p, idx) => ({
          id: p.id,
          city,
          canonical_name: p.name,
          name: p.name,
          rank: 9000 + idx,
          tier: "custom",
          citations: 1,
          recent_30d_mentions: 0,
          hot_30d: false,
          business_status: "OPERATIONAL",
          last_verified_label: "Custom List Spot",
          category: p.cuisine || "Custom Spot",
          cuisine: p.cuisine || "Modern Australian",
          neighborhood: p.neighborhood || cfg.name,
          address: p.address || `${cfg.name} Australia`,
          lat: p.lat!,
          lng: p.lng!,
          dist_km: 0,
          walk_min: 0,
          transit_label: "List spot",
          tips: p.note || "",
          pros: [],
          dietary_tags: [],
          sources: ["custom"],
          handles: [],
          creators: [],
          photos: [],
          tiktok_videos: [],
          instagram_reels: [],
          youtube_videos: [],
          featured_reviews: [],
          urls: {
            google_maps_exact: "https://wheresgood.food",
            directions_from_here: "https://wheresgood.food",
            directions_from_icc: "https://wheresgood.food",
            apple_maps: "https://wheresgood.food",
            tiktok_search: "https://wheresgood.food",
            instagram_direct: "https://wheresgood.food",
            google_reviews: "https://wheresgood.food",
            opentable_search: "https://wheresgood.food",
            yelp_search: "https://wheresgood.food",
            zomato_search: "https://wheresgood.food",
            tripadvisor_search: "https://wheresgood.food",
            foursquare_search: "https://wheresgood.food",
            resy_search: "https://wheresgood.food",
            broadsheet_search: "https://wheresgood.food",
            goodfood_search: "https://wheresgood.food",
            timeout_search: "https://wheresgood.food",
            concrete_playground_search: "https://wheresgood.food",
            ubereats_search: "https://wheresgood.food",
            doordash_search: "https://wheresgood.food",
            uber_ride: "https://wheresgood.food",
            osm_map: "https://wheresgood.food"
          }
        }))
    : [];

  const listMatchedVenues: Venue[] = matchedList
    ? [
        ...matchedList.venueIds
          .map((id) => allDining.find((v) => v.id === id))
          .filter((v): v is Venue => Boolean(v)),
        ...listCustomVenues
      ]
    : [];

  // Anchor resolution priority:
  // 1. Focused ?venue=<id>
  // 2. Shared ?list=<id> centroid
  // 3. Explicit ?lat & ?lng (Share Near Me link)
  // 4. Explicit ?area=<neighborhood> centroid
  // 5. Vercel IP geolocation if request is inside active city bounds
  // 6. Default city hub anchor
  let anchorLat = latParsed.value;
  let anchorLng = lngParsed.value;
  const hasExplicitGps = latParsed.isCustom && lngParsed.isCustom;
  const hasCityIp =
    !matchedMeetup &&
    !matchedVenue &&
    !matchedList &&
    !creatorParam &&
    !hasExplicitGps &&
    !areaParam &&
    ipLat.isCustom &&
    ipLng.isCustom;
  const hasCustomGps = !matchedVenue && (hasExplicitGps || hasCityIp);

  if (hasCityIp) {
    anchorLat = ipLat.value;
    anchorLng = ipLng.value;
  }

  let resolvedArea = areaParam;
  if (matchedList && listMatchedVenues.length > 0) {
    anchorLat =
      listMatchedVenues.reduce((acc, v) => acc + v.lat, 0) /
      listMatchedVenues.length;
    anchorLng =
      listMatchedVenues.reduce((acc, v) => acc + v.lng, 0) /
      listMatchedVenues.length;
    resolvedArea = listMatchedVenues[0].neighborhood;
  } else if (!hasExplicitGps && areaParam) {
    const areaMatches = dining.filter(
      (v) => v.neighborhood.toLowerCase() === areaParam.toLowerCase()
    );
    if (areaMatches.length > 0) {
      anchorLat =
        areaMatches.reduce((acc, v) => acc + v.lat, 0) / areaMatches.length;
      anchorLng =
        areaMatches.reduce((acc, v) => acc + v.lng, 0) / areaMatches.length;
    }
  } else if (!matchedVenue && !resolvedArea && hasCustomGps) {
    let bestD = Infinity;
    for (const v of dining) {
      const d = haversineKm(anchorLat, anchorLng, v.lat, v.lng);
      if (d < bestD) {
        bestD = d;
        resolvedArea = v.neighborhood;
      }
    }
  }

  if (matchedVenue) {
    anchorLat = matchedVenue.lat;
    anchorLng = matchedVenue.lng;
    resolvedArea = matchedVenue.neighborhood;
  }

  // Enrich with live city open status, RestaurantBench, and distance from final anchor
  const enriched = dining.map((v) => {
    const open = getCityOpenStatus(v);
    const bench = computeBench(v);
    const distKm = haversineKm(anchorLat, anchorLng, v.lat, v.lng);
    return { venue: v, open, bench, distKm };
  });

  // Single-venue focus mode if ?venue=<id>
  const focused = matchedVenue
    ? enriched.find((e) => e.venue.id === matchedVenue.id)
    : undefined;

  // Apply validated list, cuisine, or creator filter
  let pool = enriched;
  if (matchedList && listMatchedVenues.length > 0) {
    pool = listMatchedVenues.map((v) => ({
      venue: v,
      open: getCityOpenStatus(v),
      bench: computeBench(v),
      distKm: haversineKm(anchorLat, anchorLng, v.lat, v.lng)
    }));
  } else if (matchedCuisine) {
    const cLow = cuisineParam.toLowerCase();
    const filtered = enriched.filter(
      (e) =>
        e.venue.cuisine.toLowerCase() === cLow ||
        e.venue.category.toLowerCase() === cLow ||
        (matchedCuisine.isBarFilter &&
          (e.venue.cuisine.toLowerCase().includes("bar") ||
            e.venue.category.toLowerCase().includes("bar")))
    );
    if (filtered.length > 0) pool = filtered;
  } else if (creatorParam) {
    const targetHandle = creatorParam.replace(/^@+/, "").toLowerCase();
    const filtered = enriched.filter(
      (e) =>
        e.venue.handles.some(
          (h) => h.handle.replace(/^@+/, "").toLowerCase() === targetHandle
        ) ||
        e.venue.creators.some(
          (c) => c.handle.replace(/^@+/, "").toLowerCase() === targetHandle
        )
    );
    if (filtered.length > 0) {
      if (!matchedVenue && !matchedList && !hasExplicitGps && !areaParam) {
        anchorLat =
          filtered.reduce((acc, e) => acc + e.venue.lat, 0) / filtered.length;
        anchorLng =
          filtered.reduce((acc, e) => acc + e.venue.lng, 0) / filtered.length;
        pool = filtered.map((e) => ({
          ...e,
          distKm: haversineKm(anchorLat, anchorLng, e.venue.lat, e.venue.lng)
        }));
      } else {
        pool = filtered;
      }
    }
  }

  const isCreatorMode = Boolean(
    creatorParam &&
      !matchedMeetup &&
      !matchedVenue &&
      !matchedList &&
      !matchedCuisine
  );
  const openCountNow = pool.filter((e) => e.open.isOpenNow).length;
  const topConsensusKey = pickTopConsensusKey(matchedList?.spotVotes);

  // Rank candidates: open right now first, then combine proximity + RestaurantBench score
  const ranked = [...pool].sort((a, b) => {
    if (focused) {
      if (a.venue.id === focused.venue.id) return -1;
      if (b.venue.id === focused.venue.id) return 1;
    }
    if (matchedList?.spotVotes) {
      if (topConsensusKey) {
        if (a.venue.id === topConsensusKey) return -1;
        if (b.venue.id === topConsensusKey) return 1;
      }
      const sa = matchedList.spotVotes[a.venue.id]?.score ?? 0;
      const sb = matchedList.spotVotes[b.venue.id]?.score ?? 0;
      if (sb !== sa) return sb - sa;
    }
    if (a.open.isOpenNow !== b.open.isOpenNow) return a.open.isOpenNow ? -1 : 1;
    const areaBonusA =
      resolvedArea &&
      a.venue.neighborhood.toLowerCase().includes(resolvedArea.toLowerCase())
        ? 18
        : 0;
    const areaBonusB =
      resolvedArea &&
      b.venue.neighborhood.toLowerCase().includes(resolvedArea.toLowerCase())
        ? 18
        : 0;
    const distWeight = hasCustomGps || resolvedArea ? 28 : 22;
    const scoreA = a.bench.score + areaBonusA - a.distKm * distWeight;
    const scoreB = b.bench.score + areaBonusB - b.distKm * distWeight;
    return scoreB - scoreA;
  });

  const topThree = ranked.slice(0, 3);
  const mapDots = isCreatorMode ? ranked : ranked.slice(0, 12);

  // For creator mode, try fetching Esri Light Gray basemap covering ALL creator picks
  const tileFrameW = 494;
  const tileFrameH = 248;
  const creatorTiles = isCreatorMode
    ? await fetchCreatorBasemapTiles(
        pool.map((e) => ({ lat: e.venue.lat, lng: e.venue.lng })),
        tileFrameW,
        tileFrameH
      )
    : null;

  // Project real lat/lng onto the 470x215 radar map canvas (or 494x248 basemap canvas when creator tiles loaded)
  const mapW = creatorTiles ? tileFrameW : 470;
  const mapH = creatorTiles ? tileFrameH : 215;
  const maxDist = Math.max(
    1.1,
    ...(isCreatorMode ? pool : topThree).map((t) => t.distKm * (isCreatorMode ? 1.25 : 1.35))
  );
  const kmPerLng = 111.32 * Math.cos((anchorLat * Math.PI) / 180);
  const projectPoint = (lat: number, lng: number) => {
    if (creatorTiles) {
      return creatorTiles.project(lat, lng);
    }
    const dyKm = (lat - anchorLat) * 111.32;
    const dxKm = (lng - anchorLng) * kmPerLng;
    const scaleX = (mapW * 0.4) / maxDist;
    const scaleY = (mapH * 0.39) / maxDist;
    const x = Math.max(28, Math.min(mapW - 28, mapW / 2 + dxKm * scaleX));
    const y = Math.max(26, Math.min(mapH - 26, mapH / 2 - dyKm * scaleY));
    return { x, y };
  };

  // De-overlap Top 3 pin coordinates so adjacent spots (e.g. Haymarket neighbours) never hide each other
  const topThreePts = topThree.map((item) =>
    projectPoint(item.venue.lat, item.venue.lng)
  );
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < topThreePts.length; i++) {
      for (let j = i + 1; j < topThreePts.length; j++) {
        const dx = topThreePts[j].x - topThreePts[i].x;
        const dy = topThreePts[j].y - topThreePts[i].y;
        const dist = Math.hypot(dx, dy);
        const minGap = 32;
        if (dist < minGap) {
          const angle = dist > 0.1 ? Math.atan2(dy, dx) : (j * 2.1);
          const push = (minGap - dist) / 2 + 2;
          topThreePts[i].x = Math.max(28, Math.min(mapW - 28, topThreePts[i].x - Math.cos(angle) * push));
          topThreePts[i].y = Math.max(26, Math.min(mapH - 26, topThreePts[i].y - Math.sin(angle) * push));
          topThreePts[j].x = Math.max(28, Math.min(mapW - 28, topThreePts[j].x + Math.cos(angle) * push));
          topThreePts[j].y = Math.max(26, Math.min(mapH - 26, topThreePts[j].y + Math.sin(angle) * push));
        }
      }
    }
  }

  // Dynamic editorial copy (Style #2: tight local open-now radar look across all links)
  const clockLabel = formatCityClockLabel(city);
  const isBarMode = Boolean(matchedCuisine?.isBarFilter);
  const brandLabel = isBarMode ? "wheresgood.bar" : "wheresgood.food";

  const hubAnchorLabel = city === "melbourne" ? "Flinders St CBD" : "ICC Sydney";
  const displayArea = resolvedArea || hubAnchorLabel;
  let headline =
    openCountNow > 0
      ? `Open near ${truncate(displayArea, 18)} right now.`
      : `Top spots near ${truncate(displayArea, 18)}.`;
  let subline = `Sorted by live distance & RestaurantBench · ${clockLabel}`;
  let radarLabel = `NEAR ${displayArea.toUpperCase()}`;

  if (matchedMeetup) {
    headline = truncate(matchedMeetup.title, 40);
    subline = `${truncate(matchedMeetup.venueName, 24)} · ${truncate(matchedMeetup.neighborhood, 18)} · Hosted by ${truncate(matchedMeetup.hostName, 20)}`;
    radarLabel = `TABLE · ${matchedMeetup.neighborhood.toUpperCase()}`;
  } else if (focused) {
    headline = truncate(focused.venue.name, 34);
    subline = `${focused.venue.neighborhood} · ${focused.venue.cuisine} · Bench ${focused.bench.grade} (${focused.bench.score}/100)`;
    radarLabel = focused.venue.neighborhood.toUpperCase();
  } else if (matchedList) {
    const totalSpots =
      matchedList.venueIds.length + matchedList.customPlaces.length;
    const topSpotName = topConsensusKey
      ? listMatchedVenues.find((v) => v.id === topConsensusKey)?.name ||
        matchedList.customPlaces.find((c) => c.id === topConsensusKey)?.name
      : undefined;
    const collabEditors = matchedList.collaborative
      ? `${(matchedList.collaborators?.length ?? 0) + 1} editors`
      : "";
    headline = truncate(matchedList.title, 34);
    subline = [
      `Curated by ${matchedList.authorHandle}`,
      `${totalSpots} ${cfg.name} spots`,
      collabEditors,
      topSpotName ? `★ Top Pick: ${truncate(topSpotName, 20)}` : "",
      !topSpotName && matchedList.attachedVideos.length > 0
        ? `${matchedList.attachedVideos.length} reels`
        : "",
      matchedList.exportCount > 0
        ? `${matchedList.exportCount} Maps exports`
        : ""
    ]
      .filter(Boolean)
      .join(" · ");
    radarLabel = matchedList.collaborative ? "COLLAB GROUP LIST" : "CURATED LIST";
  } else if (isBarMode) {
    headline =
      openCountNow > 0
        ? `${cfg.name} bars open right now.`
        : `${cfg.name}'s best bars & late-night dens.`;
    subline = `Sorted by live distance & RestaurantBench · ${clockLabel}`;
    radarLabel = resolvedArea
      ? `BARS · ${resolvedArea.toUpperCase()}`
      : `BARS · ${cfg.name.toUpperCase()} CBD`;
  } else if (creatorParam) {
    const uniqueSuburbs = Math.max(
      1,
      new Set(pool.map((e) => e.venue.neighborhood).filter(Boolean)).size
    );
    const suburbWord = uniqueSuburbs === 1 ? "suburb" : "suburbs";
    headline = `${truncate(creatorParam, 22)}'s ${cfg.name} map.`;
    subline = `${pool.length} verified picks across ${uniqueSuburbs} ${suburbWord} · ${openCountNow} open now`;
    radarLabel = `${pool.length} PICKS MAPPED`;
  } else if (cuisineParam && cuisineParam.toLowerCase() !== "all") {
    headline = `Best ${truncate(cuisineParam, 22)} open now.`;
    subline = `Sorted by live distance & RestaurantBench · ${clockLabel}`;
    radarLabel = cuisineParam.toUpperCase();
  }

  const radarFooterRight = isCreatorMode
    ? creatorTiles
      ? pool.length > 3
        ? `ALL ${pool.length} PINS · © Esri`
        : `${pool.length} PICKS · © Esri`
      : pool.length > 3
        ? `ALL ${pool.length} PINS PLOTTED`
        : `${pool.length} VERIFIED PICKS`
    : "TOP 3 CLOSEST OPEN";

  const coordsText = `${Math.abs(anchorLat).toFixed(3)}° S  ${anchorLng.toFixed(3)}° E`;
  const dealCount = dining.filter((v: Venue) => Boolean(v.deal)).length;
  const badgeText =
    city === "melbourne" ? "MELBOURNE · LIVE ATLAS" : "SYDNEY · NEURIPS 26";
  const seatsLeft = matchedMeetup
    ? Math.max(0, matchedMeetup.seatsTotal - matchedMeetup.rsvpCount)
    : 0;
  const topLeftDotPositive = matchedMeetup
    ? matchedMeetup.isOfficialSideEvent || seatsLeft > 0
    : openCountNow > 0;
  const topLeftPillText = matchedMeetup
    ? `TABLE · ${truncate(`${matchedMeetup.dateGroup} · ${matchedMeetup.timeLabel}`.toUpperCase(), 22)}`
    : `LIVE · ${clockLabel}`;
  const topRightPillPositive = matchedMeetup
    ? matchedMeetup.isOfficialSideEvent || seatsLeft > 0
    : openCountNow > 0;
  const topRightPillText = matchedMeetup
    ? matchedMeetup.isOfficialSideEvent
      ? "NEURIPS SIDE-EVENT"
      : seatsLeft > 0
        ? `${seatsLeft} OF ${matchedMeetup.seatsTotal} SEAT${seatsLeft === 1 ? "" : "S"} LEFT`
        : "TABLE FULL"
    : openCountNow > 0
      ? `${openCountNow} OPEN NOW`
      : "NEXT OPEN SOON";
  const dealPillText = matchedMeetup
    ? matchedMeetup.bookingMode === "host_first_table"
      ? "50% Off First Table"
      : matchedMeetup.bookingMode === "host_eatclub"
        ? "EatClub Group Deal"
        : "RSVP on wheresgood.food"
    : dealCount > 0
      ? `${dealCount} Deals · 50% Off`
      : "Social & Local Picks";

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "row",
          backgroundColor: "#F8F3EC",
          color: "#161413",
          fontFamily:
            "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
          position: "relative",
          overflow: "hidden"
        }}
      >
        {/* Subtle dot-matrix paper texture on left */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "650px",
            height: "630px",
            display: "flex",
            backgroundImage:
              "radial-gradient(#D9CFC3 1.25px, transparent 1.25px)",
            backgroundSize: "26px 26px",
            opacity: 0.55
          }}
        />

        {/* LEFT COLUMN: Editorial Typographic Poster */}
        <div
          style={{
            width: "630px",
            height: "630px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "46px 48px 44px 54px",
            position: "relative"
          }}
        >
          {/* Top live pulse pill + open counter */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%"
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                backgroundColor: "#FFFFFF",
                border: "1.5px solid #E2D7CA",
                borderRadius: "999px",
                padding: "8px 16px"
              }}
            >
              <div
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "999px",
                  backgroundColor: topLeftDotPositive ? "#10B981" : "#F59E0B",
                  display: "flex"
                }}
              />
              <span
                style={{
                  fontSize: "15px",
                  fontWeight: 700,
                  color: "#161413",
                  letterSpacing: "0.04em"
                }}
              >
                {topLeftPillText}
              </span>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                backgroundColor: topRightPillPositive ? "#ECFDF5" : "#FEF3C7",
                border:
                  topRightPillPositive
                    ? "1.5px solid #A7F3D0"
                    : "1.5px solid #FDE68A",
                borderRadius: "999px",
                padding: "8px 16px",
                fontSize: "14px",
                fontWeight: 800,
                color: topRightPillPositive ? "#065F46" : "#92400E",
                letterSpacing: "0.03em"
              }}
            >
              {topRightPillText}
            </div>
          </div>

          {/* Middle Brand + Headline */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "16px"
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px"
              }}
            >
              <span
                style={{
                  fontSize: "30px",
                  fontWeight: 800,
                  color: "#C83E5B",
                  letterSpacing: "-0.03em"
                }}
              >
                {brandLabel}
              </span>
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 700,
                  color: "#78716C",
                  backgroundColor: "#EFE7DD",
                  padding: "4px 12px",
                  borderRadius: "999px",
                  letterSpacing: "0.05em",
                  textTransform: "uppercase"
                }}
              >
                {badgeText}
              </span>
            </div>

            <h1
              style={{
                margin: 0,
                fontSize: "52px",
                fontWeight: 800,
                lineHeight: 1.06,
                letterSpacing: "-0.04em",
                color: "#161413"
              }}
            >
              {headline}
            </h1>

            <p
              style={{
                margin: 0,
                fontSize: "19px",
                lineHeight: 1.4,
                color: "#57534E",
                maxWidth: "510px"
              }}
            >
              {subline}
            </p>
          </div>

          {/* Bottom Editorial Metadata Footer */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1.5px solid #E2D7CA",
              paddingTop: "20px"
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px"
              }}
            >
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 700,
                  color: "#78716C",
                  letterSpacing: "0.08em",
                  fontFamily: "monospace"
                }}
              >
                {coordsText}
              </span>
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "#161413"
                }}
              >
                {venues.length} Verified Pins · RestaurantBench
              </span>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                backgroundColor: "#161413",
                color: "#F8F3EC",
                borderRadius: "999px",
                padding: "9px 18px",
                fontSize: "14px",
                fontWeight: 700
              }}
            >
              {dealPillText}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Dark Architectural Radar Card + Live Top 3 Open Nearby */}
        <div
          style={{
            width: "570px",
            height: "630px",
            display: "flex",
            padding: "26px 28px 26px 0px"
          }}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              backgroundColor: "#151413",
              borderRadius: "28px",
              border: "1.5px solid #2A2725",
              padding: "24px",
              color: "#FAF7F2"
            }}
          >
            {/* Top Radar / Basemap Graphic */}
            <div
              style={{
                width: "100%",
                height: "248px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                backgroundColor: creatorTiles ? "#EAE7E1" : "#1D1B1A",
                borderRadius: "20px",
                border: creatorTiles ? "1px solid #D9CFC3" : "1px solid #2D2A28",
                padding: "14px 16px",
                position: "relative",
                overflow: "hidden"
              }}
            >
              {/* Basemap Esri Light Gray tiles when creator basemap is loaded */}
              {creatorTiles ? (
                <div
                  style={{
                    position: "absolute",
                    top: "0px",
                    left: "0px",
                    width: `${tileFrameW}px`,
                    height: `${tileFrameH}px`,
                    display: "flex",
                    overflow: "hidden"
                  }}
                >
                  {creatorTiles.tiles.map((t) => (
                    <img
                      key={`base-${t.key}`}
                      src={t.baseDataUri}
                      alt=""
                      width={256}
                      height={256}
                      style={{
                        position: "absolute",
                        left: `${t.left}px`,
                        top: `${t.top}px`
                      }}
                    />
                  ))}
                  {creatorTiles.tiles.map((t) =>
                    t.refDataUri ? (
                      <img
                        key={`ref-${t.key}`}
                        src={t.refDataUri}
                        alt=""
                        width={256}
                        height={256}
                        style={{
                          position: "absolute",
                          left: `${t.left}px`,
                          top: `${t.top}px`
                        }}
                      />
                    ) : null
                  )}
                </div>
              ) : null}

              {/* Crisp SVG Radar Grid + Concentric Distance Rings + Real Projected Pins */}
              <svg
                width={mapW}
                height={mapH}
                viewBox={`0 0 ${mapW} ${mapH}`}
                style={{
                  position: "absolute",
                  top: creatorTiles ? "0px" : "16px",
                  left: creatorTiles ? "0px" : "12px"
                }}
              >
                {!creatorTiles ? (
                  <g>
                    {/* Architectural grid lines */}
                    {[94, 188, 282, 376].map((x) => (
                      <line
                        key={`vx-${x}`}
                        x1={x}
                        y1={0}
                        x2={x}
                        y2={mapH}
                        stroke="#292624"
                        strokeWidth="1"
                      />
                    ))}
                    {[54, 108, 162].map((y) => (
                      <line
                        key={`hy-${y}`}
                        x1={0}
                        y1={y}
                        x2={mapW}
                        y2={y}
                        stroke="#292624"
                        strokeWidth="1"
                      />
                    ))}

                    {/* Concentric proximity radar rings */}
                    <circle
                      cx={mapW / 2}
                      cy={mapH / 2}
                      r={46}
                      fill="none"
                      stroke="#36322F"
                      strokeDasharray="4 4"
                      strokeWidth="1.2"
                    />
                    <circle
                      cx={mapW / 2}
                      cy={mapH / 2}
                      r={92}
                      fill="none"
                      stroke="#2E2A27"
                      strokeDasharray="4 6"
                      strokeWidth="1.2"
                    />
                    <circle
                      cx={mapW / 2}
                      cy={mapH / 2}
                      r={142}
                      fill="none"
                      stroke="#252220"
                      strokeWidth="1"
                    />
                  </g>
                ) : null}

                {/* Surrounding background venue dots */}
                {mapDots.slice(3).map((item) => {
                  const pt = projectPoint(item.venue.lat, item.venue.lng);
                  return (
                    <circle
                      key={item.venue.id}
                      cx={pt.x}
                      cy={pt.y}
                      r={isCreatorMode ? 5 : 4}
                      fill={
                        isCreatorMode
                          ? "#C8286B"
                          : item.open.isOpenNow
                            ? "#78716C"
                            : "#44403C"
                      }
                      stroke={isCreatorMode ? "#FFFDF9" : "none"}
                      strokeWidth={isCreatorMode ? "1.5" : "0"}
                    />
                  );
                })}

                {/* Anchor / User GPS beacon at center (or city hub if visible on creator map) */}
                {!creatorTiles ? (
                  <g>
                    <circle
                      cx={mapW / 2}
                      cy={mapH / 2}
                      r={15}
                      fill="#38BDF8"
                      fillOpacity="0.18"
                    />
                    <circle
                      cx={mapW / 2}
                      cy={mapH / 2}
                      r={6.5}
                      fill="#38BDF8"
                      stroke="#FAF7F2"
                      strokeWidth="2.2"
                    />
                  </g>
                ) : null}

                {/* Top 3 dashed radar vectors + subtle halos */}
                {topThree.map((item, idx) => {
                  const pt = topThreePts[idx];
                  return (
                    <g key={item.venue.id}>
                      {!creatorTiles ? (
                        <line
                          x1={mapW / 2}
                          y1={mapH / 2}
                          x2={pt.x}
                          y2={pt.y}
                          stroke="#E14B68"
                          strokeOpacity="0.4"
                          strokeWidth="1.5"
                          strokeDasharray="3 3"
                        />
                      ) : null}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={18}
                        fill="#E14B68"
                        fillOpacity="0.24"
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Satori-crisp numbered pin badges positioned over de-overlapped coords (draw #1 last on top) */}
              {[...topThree]
                .map((item, idx) => ({ item, idx, pt: topThreePts[idx] }))
                .reverse()
                .map(({ item, idx, pt }) => (
                  <div
                    key={`pin-${item.venue.id}`}
                    style={{
                      position: "absolute",
                      left: `${Math.round((creatorTiles ? 0 : 12) + pt.x - 13)}px`,
                      top: `${Math.round((creatorTiles ? 0 : 16) + pt.y - 13)}px`,
                      width: "26px",
                      height: "26px",
                      borderRadius: "999px",
                      backgroundColor: idx === 0 ? "#E14B68" : "#B83550",
                      border: "2.5px solid #FAF7F2",
                      color: "#FFFFFF",
                      fontSize: "13px",
                      fontWeight: 800,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    {idx + 1}
                  </div>
                ))}

              {/* Radar header pills */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  position: "relative"
                }}
              >
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    color: "#D6D3D1",
                    backgroundColor: "rgba(21,20,19,0.86)",
                    padding: "4px 10px",
                    borderRadius: "999px",
                    border: "1px solid #35312E",
                    letterSpacing: "0.08em",
                    fontFamily: "monospace"
                  }}
                >
                  {truncate(radarLabel, 24)}
                </span>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "11px",
                    fontWeight: 700,
                    color: "#38BDF8",
                    backgroundColor: "rgba(21,20,19,0.86)",
                    padding: "4px 10px",
                    borderRadius: "999px",
                    border: "1px solid #2C3E4A",
                    fontFamily: "monospace"
                  }}
                >
                  <div
                    style={{
                      width: "7px",
                      height: "7px",
                      borderRadius: "999px",
                      backgroundColor: "#38BDF8",
                      display: "flex"
                    }}
                  />
                  <span>{hasCustomGps ? "YOU" : isCreatorMode ? "CENTROID" : "ANCHOR"}</span>
                </div>
              </div>

              {/* Radar bottom distance scale */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  position: "relative"
                }}
              >
                <span
                  style={{
                    fontSize: "11px",
                    color: "#D6D3D1",
                    backgroundColor: creatorTiles ? "rgba(21,20,19,0.82)" : "transparent",
                    padding: creatorTiles ? "3px 8px" : "0px",
                    borderRadius: "999px",
                    fontFamily: "monospace"
                  }}
                >
                  {isCreatorMode ? `${pool.length} SPOTS` : `RADIUS · ${maxDist.toFixed(1)} KM`}
                </span>
                <span
                  style={{
                    fontSize: "11px",
                    color: "#F4A4B4",
                    backgroundColor: creatorTiles ? "rgba(21,20,19,0.82)" : "transparent",
                    padding: creatorTiles ? "3px 8px" : "0px",
                    borderRadius: "999px",
                    fontWeight: 700,
                    fontFamily: "monospace"
                  }}
                >
                  {radarFooterRight}
                </span>
              </div>
            </div>

            {/* Bottom Stacked List: Top 3 Real Open-Now Spots */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                marginTop: "14px"
              }}
            >
              {topThree.map((item, idx) => (
                <div
                  key={item.venue.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    backgroundColor: "#1F1D1B",
                    border:
                      idx === 0
                        ? "1.5px solid #592732"
                        : "1px solid #2D2A28",
                    borderRadius: "16px",
                    padding: "13px 16px"
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "13px",
                      maxWidth: "330px"
                    }}
                  >
                    <div
                      style={{
                        width: "30px",
                        height: "30px",
                        borderRadius: "999px",
                        backgroundColor: idx === 0 ? "#E14B68" : "#2D2A28",
                        color: "#FFFFFF",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "14px",
                        fontWeight: 800,
                        flexShrink: 0
                      }}
                    >
                      {idx + 1}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "3px"
                      }}
                    >
                      <span
                        style={{
                          fontSize: "18px",
                          fontWeight: 700,
                          color: "#FAF7F2",
                          lineHeight: 1.15
                        }}
                      >
                        {truncate(item.venue.name, 26)}
                      </span>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "7px",
                          fontSize: "13px",
                          color: "#A8A29E"
                        }}
                      >
                        <div
                          style={{
                            width: "7px",
                            height: "7px",
                            borderRadius: "999px",
                            backgroundColor: item.open.isOpenNow
                              ? "#34D399"
                              : "#FBBF24",
                            display: "flex"
                          }}
                        />
                        <span>
                          {truncate(item.venue.neighborhood, 16)} ·{" "}
                          {truncate(formatCompactOpenLabel(item.open.label), 24)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      flexShrink: 0
                    }}
                  >
                    <span
                      style={{
                        fontSize: "13px",
                        fontWeight: 600,
                        color: "#D6D3D1",
                        fontFamily: "monospace"
                      }}
                    >
                      {formatDist(item.distKm)}
                    </span>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        backgroundColor: item.venue.deal
                          ? "#064E3B"
                          : "#2B2224",
                        border: item.venue.deal
                          ? "1px solid #10B981"
                          : "1px solid #592732",
                        color: item.venue.deal ? "#6EE7B7" : "#FDA4AF",
                        borderRadius: "999px",
                        padding: "4px 10px",
                        fontSize: "13px",
                        fontWeight: 800
                      }}
                    >
                      {item.venue.deal
                        ? "50% DEAL"
                        : `${item.bench.grade} · ${item.bench.score}`}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        // Never cache IP-personalized radar images in shared CDN caches
        "Cache-Control": hasCityIp
          ? "private, no-store"
          : matchedMeetup
            ? "public, max-age=30, s-maxage=60, stale-while-revalidate=120"
            : "public, max-age=120, s-maxage=300, stale-while-revalidate=600"
      }
    }
  );
}
