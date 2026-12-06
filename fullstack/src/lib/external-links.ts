/**
 * Pure place-based external deep-link builders for Google Maps and TikTok Places (multi-city).
 * Kept dependency-free so both Next.js/TypeScript and Node --experimental-strip-types tests can import it directly.
 */

export const CITY_HUB_PLACE_QUERIES: Record<string, string> = {
  sydney: "ICC Sydney, 14 Darling Dr, Sydney NSW 2000",
  melbourne: "Flinders St Station, Flinders St, Melbourne VIC 3000"
};

export const ICC_SYDNEY_PLACE_QUERY = CITY_HUB_PLACE_QUERIES.sydney;

const TIKTOK_PLACE_HOST_ALLOWLIST = new Set(["tiktok.com", "www.tiktok.com"]);
const TIKTOK_PLACE_PATH_RE = /^\/place\/[A-Za-z0-9._%-]+-\d{10,24}\/?$/;
const TIKTOK_PLACE_ID_RE = /^\d{10,24}$/;
const GENERIC_LOCALITIES = new Set([
  "cbd",
  "sydney cbd",
  "sydney",
  "melbourne cbd",
  "melbourne",
  "multiple locations"
]);

export function cityDisplayName(city?: string): string {
  return String(city || "").trim().toLowerCase() === "melbourne"
    ? "Melbourne"
    : "Sydney";
}

export function cleanVenueName(name: string): string {
  const raw = String(name || "").trim();
  const cleaned = raw.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  return cleaned || raw;
}

export function cleanVenueAddress(address?: string): string {
  const raw = String(address || "").trim();
  return raw
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+,/g, ",")
    .replace(/\s+/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "");
}

export function buildGoogleMapsPlaceQuery(
  name: string,
  address?: string,
  neighborhood?: string,
  city?: string
): string {
  const cleanName = cleanVenueName(name);
  const cleanAddr = cleanVenueAddress(address);
  if (cleanName && cleanAddr) {
    if (cleanAddr.toLowerCase().startsWith(cleanName.toLowerCase())) {
      return cleanAddr;
    }
    return `${cleanName}, ${cleanAddr}`;
  }
  if (cleanName) {
    const cityName = cityDisplayName(city);
    const locality = String(neighborhood || "").split("/")[0].trim();
    const parts = [cleanName];
    if (
      locality &&
      !GENERIC_LOCALITIES.has(locality.toLowerCase()) &&
      !cleanName.toLowerCase().includes(locality.toLowerCase())
    ) {
      parts.push(locality);
    }
    let joined = parts.join(", ");
    if (!joined.toLowerCase().includes(cityName.toLowerCase())) {
      joined = `${joined}, ${cityName}`;
    }
    return joined;
  }
  return cleanAddr;
}

export function buildExactGoogleMapsUrl(
  lat: number,
  lng: number,
  name: string,
  placeId?: string,
  address?: string,
  neighborhood?: string,
  city?: string
): string {
  const query = buildGoogleMapsPlaceQuery(name, address, neighborhood, city);
  if (query) {
    const pid = String(placeId || "").trim();
    if (pid) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}&query_place_id=${encodeURIComponent(pid)}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildDirectDirectionsUrl(
  lat: number,
  lng: number,
  originLat?: number,
  originLng?: number,
  destinationName?: string,
  destinationAddress?: string,
  destinationNeighborhood?: string,
  destinationPlaceId?: string,
  originQuery?: string,
  city?: string
): string {
  const destQuery =
    destinationName || destinationAddress
      ? buildGoogleMapsPlaceQuery(
          destinationName || "",
          destinationAddress,
          destinationNeighborhood,
          city
        )
      : "";
  const dest = destQuery
    ? encodeURIComponent(destQuery)
    : `${lat.toFixed(6)},${lng.toFixed(6)}`;
  const pid = String(destinationPlaceId || "").trim();
  const placeParam =
    destQuery && pid ? `&destination_place_id=${encodeURIComponent(pid)}` : "";

  const cleanOriginQuery = String(originQuery || "").trim();
  if (cleanOriginQuery) {
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(cleanOriginQuery)}&destination=${dest}${placeParam}&travelmode=walking`;
  }
  if (typeof originLat === "number" && typeof originLng === "number") {
    return `https://www.google.com/maps/dir/?api=1&origin=${originLat.toFixed(6)},${originLng.toFixed(6)}&destination=${dest}${placeParam}&travelmode=walking`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}${placeParam}&travelmode=walking`;
}

export function sanitizeTikTokPlaceUrl(rawUrl?: string): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || trimmed.includes("?") || trimmed.includes("#")) return "";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      TIKTOK_PLACE_HOST_ALLOWLIST.has(host) &&
      !parsed.search &&
      !parsed.hash &&
      TIKTOK_PLACE_PATH_RE.test(parsed.pathname)
    ) {
      return `https://www.tiktok.com${parsed.pathname.replace(/\/+$/, "")}`;
    }
  } catch {
    return "";
  }
  return "";
}

export function buildTikTokPlaceUrl(
  venueName: string,
  neighborhood?: string,
  city?: string,
  tiktokPlaceUrl?: string,
  tiktokPlaceId?: string
): string {
  const direct = sanitizeTikTokPlaceUrl(tiktokPlaceUrl);
  if (direct) return direct;

  const cityName = cityDisplayName(city);
  const pid = String(tiktokPlaceId || "").trim();
  if (TIKTOK_PLACE_ID_RE.test(pid)) {
    const slug =
      cleanVenueName(venueName)
        .replace(/[^A-Za-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || `${cityName}-Place`;
    return `https://www.tiktok.com/place/${encodeURIComponent(slug)}-${pid}`;
  }

  const cleanName = cleanVenueName(venueName);
  let locality = String(neighborhood || "").split("/")[0].trim();
  if (
    !locality ||
    GENERIC_LOCALITIES.has(locality.toLowerCase()) ||
    cleanName.toLowerCase().includes(locality.toLowerCase()) ||
    cleanName.toLowerCase().includes(cityName.toLowerCase())
  ) {
    locality = "";
  }
  let query =
    [cleanName, locality].filter(Boolean).join(" ").trim() || `${cityName} food`;
  if (!query.toLowerCase().includes(cityName.toLowerCase())) {
    query = `${query} ${cityName}`;
  }
  return `https://www.tiktok.com/search?q=${encodeURIComponent(query)}`;
}

export function buildTikTokDirectTagUrl(
  venueName: string,
  city?: string
): string {
  return buildTikTokPlaceUrl(venueName, undefined, city);
}
