/**
 * Referral and Deep-Link Builders
 * - Google Maps links pass exact lat,lng so Maps opens straight to the pin/directions
 *   without forcing a secondary disambiguation screen.
 * - Instagram links resolve directly to verified venue handles (opens native IG app on mobile)
 *   or to Instagram's native tag explorer as fallback (never Google Search).
 * - TikTok links open direct video search (/search/video?q=...) and embed verified videos inline.
 * - EatClub and First Table links route through configurable host referral env vars.
 */

export const FIRST_TABLE_REFERRAL_URL =
  process.env.NEXT_PUBLIC_FIRST_TABLE_REFERRAL_URL ||
  "https://www.firsttable.com.au/sydney";

export const EATCLUB_REFERRAL_URL =
  process.env.NEXT_PUBLIC_EATCLUB_REFERRAL_URL ||
  "https://eatclub.com.au/sydney";

export const HOST_REFERRAL_LABEL =
  process.env.NEXT_PUBLIC_HOST_REFERRAL_LABEL || "Book via Host Referral";

export function getDealReferralUrl(
  platform: "first_table" | "eatclub",
  venueName?: string
): string {
  const base =
    platform === "first_table" ? FIRST_TABLE_REFERRAL_URL : EATCLUB_REFERRAL_URL;
  try {
    const parsed = new URL(base);
    if (!parsed.searchParams.has("utm_source")) {
      parsed.searchParams.set("utm_source", "sydney_table_neurips2026");
    }
    if (venueName && !parsed.searchParams.has("utm_content")) {
      parsed.searchParams.set(
        "utm_content",
        venueName.toLowerCase().replace(/[^a-z0-9]+/g, "-")
      );
    }
    return parsed.toString();
  } catch {
    return base;
  }
}

export function buildExactGoogleMapsUrl(
  lat: number,
  lng: number,
  name: string,
  placeId?: string
): string {
  if (placeId) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(placeId)}`;
  }
  // Using exact lat,lng jumps directly to the pinned coordinate in Google Maps mobile & web
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildDirectDirectionsUrl(
  lat: number,
  lng: number,
  originLat?: number,
  originLng?: number
): string {
  const dest = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  if (typeof originLat === "number" && typeof originLng === "number") {
    return `https://www.google.com/maps/dir/?api=1&origin=${originLat.toFixed(6)},${originLng.toFixed(6)}&destination=${dest}&travelmode=walking`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=walking`;
}

export function buildNativeInstagramUrl(
  venueName: string,
  instagramHandle?: string
): string {
  if (instagramHandle) {
    const clean = instagramHandle.replace(/^@+/, "").trim();
    if (clean) {
      return `https://www.instagram.com/${encodeURIComponent(clean)}/`;
    }
  }
  const slug = venueName
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
  return `https://www.instagram.com/explore/tags/${encodeURIComponent(slug || "sydneyfood")}/`;
}

export function buildTikTokVideoSearchUrl(venueName: string): string {
  const query = `${venueName} Sydney`;
  return `https://www.tiktok.com/search/video?q=${encodeURIComponent(query)}`;
}

export function getCreatorAvatarUrl(
  handle: string,
  platform: "x" | "tiktok" | "instagram" = "x"
): string {
  const clean = handle.replace(/^@+/, "").trim();
  if (!clean) return "";
  if (platform === "x") {
    return `https://unavatar.io/x/${encodeURIComponent(clean)}?fallback=false`;
  }
  if (platform === "instagram") {
    return `https://unavatar.io/instagram/${encodeURIComponent(clean)}?fallback=false`;
  }
  return `https://unavatar.io/${encodeURIComponent(clean)}?fallback=false`;
}
