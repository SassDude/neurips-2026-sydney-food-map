import type { CitySlug } from "./cities";

export const MAX_SHARED_SHORTLIST_SPOTS = 30;
export const MAX_SHARED_SHORTLIST_TITLE = 60;

const SAFE_VENUE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

/**
 * Strip ASCII control characters and angle brackets from shared shortlist titles
 * so rendered banners and URL previews cannot carry injected markup.
 */
export function sanitizeShortlistTitle(
  raw: string | null | undefined,
  fallback = "Shared Shortlist"
): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SHARED_SHORTLIST_TITLE);
  return cleaned || fallback;
}

/**
 * Build a stateless, zero-account shareable URL (`/?spots=id1,id2,...`)
 * containing deduplicated, format-validated venue IDs and an optional title.
 */
export function buildShortlistShareUrl({
  origin,
  city,
  venueIds,
  title
}: {
  origin: string;
  city: CitySlug;
  venueIds: string[];
  title?: string;
}): string {
  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const rawId of venueIds) {
    const id = typeof rawId === "string" ? rawId.trim() : "";
    if (!id || !SAFE_VENUE_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    uniqueIds.push(id);
    if (uniqueIds.length >= MAX_SHARED_SHORTLIST_SPOTS) break;
  }

  const basePath = city === "melbourne" ? "/melbourne" : "/";
  const cleanOrigin = origin.replace(/\/+$/, "");
  if (uniqueIds.length === 0) {
    return `${cleanOrigin}${basePath}`;
  }

  const params = new URLSearchParams();
  params.set("spots", uniqueIds.join(","));
  const cleanTitle = sanitizeShortlistTitle(title, "");
  if (cleanTitle) {
    params.set("title", cleanTitle);
  }
  return `${cleanOrigin}${basePath}?${params.toString()}`;
}

/**
 * Parse a read-only `?spots=...` shortlist deep-link, filtering strictly against
 * known non-HQ venue IDs in the target city and never mutating storage.
 */
export function parseShortlistShareParams(
  search: string,
  validVenueIds: ReadonlySet<string>
): { venueIds: string[]; title: string } | null {
  try {
    const params = new URLSearchParams(search);
    const rawSpots = params.get("spots");
    if (!rawSpots || !rawSpots.trim()) return null;

    const uniqueIds: string[] = [];
    const seen = new Set<string>();
    for (const part of rawSpots.split(",")) {
      const id = part.trim();
      if (!id || !SAFE_VENUE_ID_RE.test(id) || seen.has(id)) continue;
      if (!validVenueIds.has(id)) continue;
      seen.add(id);
      uniqueIds.push(id);
      if (uniqueIds.length >= MAX_SHARED_SHORTLIST_SPOTS) break;
    }

    if (uniqueIds.length === 0) return null;
    return {
      venueIds: uniqueIds,
      title: sanitizeShortlistTitle(params.get("title"), "Shared Shortlist")
    };
  } catch {
    return null;
  }
}
