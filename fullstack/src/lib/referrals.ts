/**
 * Deep-Link & Configurable Host Referral Builders for wheresgood.food
 * - Google Maps: exact coordinates (zero disambiguation screen)
 * - Instagram: direct verified venue @handle (opens native IG app)
 * - TikTok: direct /tag/<slug> hashtag video feed (opens playable videos on mobile & web)
 * - First Table / EatClub: uses configured host referral URL verbatim when set, otherwise links
 *   to the venue's exact Sydney suburb hub (Barangaroo, Haymarket, CBD, Surry Hills).
 */

import type { CitySlug } from "./cities";
import { isSafeHttpUrl } from "./url-safety";

export const DEFAULT_FIRST_TABLE_BASE = "https://www.firsttable.com.au/sydney";
export const DEFAULT_EATCLUB_BASE = "https://eatclub.com.au/sydney";

export const ENV_FIRST_TABLE_REFERRAL =
  process.env.NEXT_PUBLIC_FIRST_TABLE_REFERRAL_URL || "";

export const ENV_EATCLUB_REFERRAL =
  process.env.NEXT_PUBLIC_EATCLUB_REFERRAL_URL || "";

export const HOST_REFERRAL_LABEL =
  process.env.NEXT_PUBLIC_HOST_REFERRAL_LABEL || "Host Referral";

export function isCustomReferralUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || !isSafeHttpUrl(trimmed)) return false;
  return (
    trimmed !== DEFAULT_FIRST_TABLE_BASE &&
    trimmed !== DEFAULT_EATCLUB_BASE &&
    !trimmed.endsWith("firsttable.com.au/sydney") &&
    !trimmed.endsWith("eatclub.com.au/sydney") &&
    !trimmed.endsWith("firsttable.com.au/melbourne") &&
    !trimmed.endsWith("eatclub.com.au/melbourne")
  );
}

export function getDealReferralUrl(
  platform: "first_table" | "eatclub",
  venueName?: string,
  venueHubUrl?: string,
  runtimeOverride?: string,
  city: CitySlug = "sydney"
): { url: string; isReferralActive: boolean } {
  const envUrl =
    platform === "first_table" ? ENV_FIRST_TABLE_REFERRAL : ENV_EATCLUB_REFERRAL;
  const candidate =
    (runtimeOverride && isCustomReferralUrl(runtimeOverride)
      ? runtimeOverride
      : "") || (isCustomReferralUrl(envUrl) ? envUrl : "");

  if (candidate) {
    // Preserve exact referral shortlinks (EatClub links.eatclub.com.au) and promo query params
    // (First Table ?code=...&city=...) untouched so partner attribution always tracks cleanly.
    return { url: candidate.trim(), isReferralActive: true };
  }

  // Fallback to exact city suburb hub when no custom host invite URL is set yet
  const safeHub = venueHubUrl && isSafeHttpUrl(venueHubUrl) ? venueHubUrl.trim() : "";
  const cityFtBase =
    city === "melbourne"
      ? "https://www.firsttable.com.au/melbourne"
      : DEFAULT_FIRST_TABLE_BASE;
  const cityEcBase =
    city === "melbourne"
      ? "https://eatclub.com.au/melbourne"
      : DEFAULT_EATCLUB_BASE;
  const fallback = safeHub || (platform === "first_table" ? cityFtBase : cityEcBase);
  return { url: fallback, isReferralActive: false };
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
  instagramHandle?: string,
  city: CitySlug = "sydney"
): string {
  if (instagramHandle) {
    const clean = instagramHandle.replace(/^@+/, "").trim();
    if (/^[A-Za-z0-9._]{1,30}$/.test(clean)) {
      return `https://www.instagram.com/${clean}/`;
    }
  }
  const slug = venueName
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
  const fallbackSlug = city === "melbourne" ? "melbournefood" : "sydneyfood";
  return `https://www.instagram.com/explore/tags/${encodeURIComponent(slug || fallbackSlug)}/`;
}

export function buildTikTokDirectTagUrl(
  venueName: string,
  city: CitySlug = "sydney"
): string {
  // TikTok /tag/<slug> loads playable hashtag videos directly on mobile & desktop
  // (unlike /search?q= which drops the query into the generic home feed on mobile).
  const base = venueName
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
  const suffix = city === "melbourne" ? "melbourne" : "sydney";
  const tag = base.includes(suffix) ? base : `${base}${suffix}`;
  return `https://www.tiktok.com/tag/${encodeURIComponent(tag || `${suffix}food`)}`;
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
