/**
 * Deep-Link & Configurable Host Referral Builders for wheresgood.food
 * - Google Maps: restaurant/venue place query (and query_place_id when available)
 * - Instagram: direct verified venue @handle (opens native IG app)
 * - TikTok: verified /place/<slug>-<id> tagged place page or Top/Place /search?q= discovery
 * - First Table / EatClub: uses configured host referral URL verbatim when set, otherwise links
 *   to the venue's exact Sydney suburb hub (Barangaroo, Haymarket, CBD, Surry Hills).
 */

import type { CitySlug } from "./cities";
import { isSafeHttpUrl } from "./url-safety";
export {
  CITY_HUB_PLACE_QUERIES,
  ICC_SYDNEY_PLACE_QUERY,
  cleanVenueName,
  cleanVenueAddress,
  buildGoogleMapsPlaceQuery,
  buildExactGoogleMapsUrl,
  buildDirectDirectionsUrl,
  sanitizeTikTokPlaceUrl,
  buildTikTokPlaceUrl,
  buildTikTokDirectTagUrl
} from "./external-links";

export const DEFAULT_FIRST_TABLE_BASE = "https://www.firsttable.com.au/sydney";
export const DEFAULT_EATCLUB_BASE = "https://eatclub.com.au/venues/sydney";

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
    !trimmed.endsWith("eatclub.com.au/venues/sydney") &&
    !trimmed.endsWith("firsttable.com.au/melbourne") &&
    !trimmed.endsWith("eatclub.com.au/melbourne") &&
    !trimmed.endsWith("eatclub.com.au/venues/melbourne")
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
      ? "https://eatclub.com.au/venues/melbourne"
      : DEFAULT_EATCLUB_BASE;
  const fallback = safeHub || (platform === "first_table" ? cityFtBase : cityEcBase);
  return { url: fallback, isReferralActive: false };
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

export function buildYouTubeShortsSearchUrl(venueName: string): string {
  const clean = venueName.replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
  const query = `${clean || "Sydney"} Sydney food #shorts`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

export function getCreatorAvatarUrl(
  handle: string,
  platform: "x" | "tiktok" | "instagram" = "x"
): string {
  const clean = handle.replace(/^@+/, "").trim();
  if (!clean) return "";
  if (platform === "instagram" || platform === "tiktok") {
    if (
      clean.length > 30 ||
      clean.includes("..") ||
      !/^[A-Za-z0-9_](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9_])?$/.test(clean)
    ) {
      return "";
    }
    return `/api/creator-avatar?platform=${platform}&handle=${encodeURIComponent(clean.toLowerCase())}`;
  }
  if (platform === "x") {
    return /^[A-Za-z0-9_]{1,20}$/.test(clean)
      ? `https://unavatar.io/x/${encodeURIComponent(clean)}?fallback=false`
      : "";
  }
  return "";
}
