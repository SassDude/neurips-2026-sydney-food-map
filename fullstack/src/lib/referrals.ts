/**
 * Deep-Link & Configurable Host Referral Builders for wheresgood.food
 * - Google Maps: restaurant/venue place query (and query_place_id when available)
 * - Instagram: direct verified venue @handle (opens native IG app)
 * - TikTok: verified /place/<slug>-<id> tagged place page or Top/Place /search?q= discovery
 * - First Table / EatClub: uses configured host referral URL verbatim when set, otherwise links
 *   to the venue's exact Sydney suburb hub (Barangaroo, Haymarket, CBD, Surry Hills).
 */

import { isSafeHttpUrl } from "./url-safety";
export {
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
    !trimmed.endsWith("eatclub.com.au/sydney")
  );
}

export function getDealReferralUrl(
  platform: "first_table" | "eatclub",
  venueName?: string,
  venueHubUrl?: string,
  runtimeOverride?: string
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

  // Fallback to exact Sydney suburb hub when no custom host invite URL is set yet
  const safeHub = venueHubUrl && isSafeHttpUrl(venueHubUrl) ? venueHubUrl.trim() : "";
  const fallback =
    safeHub ||
    (platform === "first_table"
      ? DEFAULT_FIRST_TABLE_BASE
      : DEFAULT_EATCLUB_BASE);
  return { url: fallback, isReferralActive: false };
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
