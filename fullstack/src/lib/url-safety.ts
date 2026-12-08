const APPROVED_IMAGE_EXACT_HOSTS = new Set([
  "places.googleapis.com",
  "upload.wikimedia.org",
  "i.ytimg.com",
  "images.unsplash.com",
  "pbs.twimg.com"
]);

const APPROVED_IMAGE_HOST_SUFFIXES = [
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".tiktokcdn-eu.com"
];

const TIKTOK_THUMB_HOST_SUFFIXES = [
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "tiktokcdn-eu.com",
  "tiktokcdn-in.com",
  "tiktokv.com",
  "muscdn.com",
  "ibytedtos.com",
  "byteoversea.com"
];

const ASCII_THUMB_HOST_RE =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

export const MAX_SNAPSHOT_DATA_URL_LENGTH = 350_000;

export function isSafeHttpUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return (
      (u.protocol === "https:" || u.protocol === "http:") &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}

export function isSafeSnapshotImageUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;

  if (trimmed.startsWith("data:")) {
    return (
      trimmed.length <= MAX_SNAPSHOT_DATA_URL_LENGTH &&
      /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
    );
  }

  if (trimmed.length > 500) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (APPROVED_IMAGE_EXACT_HOSTS.has(host)) return true;
    return APPROVED_IMAGE_HOST_SUFFIXES.some((sfx) => host.endsWith(sfx));
  } catch {
    return false;
  }
}

export function isSafeReviewPhotoUrl(
  raw: string | undefined | null,
  allowLocalHttp = false
): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;

  if (trimmed.startsWith("data:")) {
    return (
      trimmed.length <= MAX_SNAPSHOT_DATA_URL_LENGTH &&
      /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
    );
  }

  if (trimmed.length > 500) return false;
  try {
    const u = new URL(trimmed);
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    const isStoragePath = u.pathname.startsWith("/api/storage/");
    if (!isStoragePath) return false;

    if (
      u.protocol === "https:" &&
      host.endsWith(".convex.cloud") &&
      host.length > ".convex.cloud".length
    ) {
      return true;
    }

    if (
      allowLocalHttp &&
      u.protocol === "http:" &&
      (host === "127.0.0.1" || host === "localhost")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export const TIKTOK_PLAYER_QUERY = "?description=1&music_info=1";

export function buildTikTokEmbedUrl(videoId: string): string {
  return `https://www.tiktok.com/player/v1/${videoId}${TIKTOK_PLAYER_QUERY}`;
}

const VENUE_TOKEN_STOPWORDS = new Set([
  "the",
  "and",
  "bar",
  "grill",
  "sydney",
  "melbourne",
  "haymarket",
  "surry",
  "hills",
  "darling",
  "fitzroy",
  "collingwood",
  "carlton",
  "richmond",
  "south",
  "yarra",
  "footscray",
  "brunswick",
  "cbd",
  "north",
  "prahran",
  "windsor",
  "kilda",
  "restaurant",
  "eatery",
  "cafe",
  "coffee",
  "bakery",
  "wine",
  "deli",
  "house",
  "kitchen",
  "bistro",
  "hotel"
]);

export function buildVenueMatchTokens(venueName: string): string[] {
  const cleanName = venueName.replace(/\(.*?\)/g, " ").trim() || venueName;
  const rawTokens = cleanName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  const filtered = rawTokens.filter((t) => !VENUE_TOKEN_STOPWORDS.has(t));
  return filtered.length > 0 ? filtered : rawTokens;
}

export function isSafeEmbedUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password || u.hash || u.port) {
      return false;
    }
    const host = u.hostname.toLowerCase();
    if (host === "www.youtube-nocookie.com") {
      return !u.search && /^\/embed\/[A-Za-z0-9_-]{11}$/.test(u.pathname);
    }
    if (host === "www.tiktok.com") {
      if (!u.search && /^\/embed\/v2\/\d{10,24}$/.test(u.pathname)) {
        return true;
      }
      if (/^\/player\/v1\/\d{10,24}$/.test(u.pathname)) {
        return u.search === "" || u.search === TIKTOK_PLAYER_QUERY;
      }
      return false;
    }
    if (host === "www.instagram.com") {
      return (
        !u.search &&
        /^\/(?:reel|p)\/[A-Za-z0-9_-]{5,20}\/embed\/?$/.test(u.pathname)
      );
    }
    return false;
  } catch {
    return false;
  }
}

export function sanitizeTikTokThumbnailUrl(
  raw: string | undefined | null
): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 500 ||
    trimmed.includes("\\") ||
    /[\u0000-\u0020\u007f]/.test(trimmed)
  ) {
    return undefined;
  }
  try {
    const u = new URL(trimmed);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      u.search ||
      u.hash ||
      u.pathname.length <= 1 ||
      u.pathname.includes("\\")
    ) {
      return undefined;
    }
    const host = u.hostname.toLowerCase();
    if (!ASCII_THUMB_HOST_RE.test(host)) return undefined;
    if (
      !TIKTOK_THUMB_HOST_SUFFIXES.some(
        (sfx) => host === sfx || host.endsWith(`.${sfx}`)
      )
    ) {
      return undefined;
    }
    return `https://${host}${u.pathname}`;
  } catch {
    return undefined;
  }
}

export function isAllowedTikTokThumbnailUrl(raw: string | undefined | null): boolean {
  return sanitizeTikTokThumbnailUrl(raw) !== undefined;
}

export type SocialPlatform = "tiktok" | "instagram" | "youtube" | "x";

const YOUTUBE_SHORT_AND_VIDEO_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be"
]);

export function isAllowedTikTokRedirectHost(hostname: string): boolean {
  const host = hostname.replace(/\.+$/, "").toLowerCase();
  return host === "tiktok.com" || host.endsWith(".tiktok.com");
}

export function isAllowedInstagramRedirectHost(hostname: string): boolean {
  const host = hostname.replace(/\.+$/, "").toLowerCase();
  return (
    host === "instagram.com" ||
    host.endsWith(".instagram.com") ||
    host === "instagr.am"
  );
}

const GOOGLE_MAPS_REDIRECT_HOSTS = new Set([
  "share.google",
  "maps.app.goo.gl",
  "goo.gl",
  "google.com",
  "www.google.com",
  "maps.google.com",
  "google.com.au",
  "www.google.com.au",
  "maps.google.com.au"
]);

export function isAllowedGoogleMapsRedirectHost(hostname: string): boolean {
  const host = hostname.replace(/\.+$/, "").toLowerCase();
  return GOOGLE_MAPS_REDIRECT_HOSTS.has(host);
}

export function parseSocialUrl(raw: string): {
  platform: SocialPlatform;
  parsed: URL;
} | null {
  try {
    const parsed = new URL(raw.trim());
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
      return { platform: "tiktok", parsed };
    }
    if (
      host === "instagram.com" ||
      host.endsWith(".instagram.com") ||
      host === "instagr.am"
    ) {
      return { platform: "instagram", parsed };
    }
    if (YOUTUBE_SHORT_AND_VIDEO_HOSTS.has(host) || host.endsWith(".youtube.com")) {
      return { platform: "youtube", parsed };
    }
    if (
      host === "x.com" ||
      host.endsWith(".x.com") ||
      host === "twitter.com" ||
      host.endsWith(".twitter.com")
    ) {
      return { platform: "x", parsed };
    }
    return null;
  } catch {
    return null;
  }
}

export type SupportedSocialPost =
  | {
      platform: "tiktok";
      isShortLink: boolean;
      videoId?: string;
      username?: string;
      oembedTargetUrl: string;
      sourceUrl?: string;
    }
  | {
      platform: "instagram";
      isShortLink?: false;
      shortcode: string;
      kind: "reel" | "post";
      sourceUrl: string;
      embedUrl: string;
    }
  | {
      platform: "instagram";
      isShortLink: true;
      shareTargetUrl: string;
      sourceUrl?: undefined;
    }
  | {
      platform: "youtube";
      videoId: string;
      isShort: boolean;
      oembedTargetUrl: string;
      sourceUrl: string;
      embedUrl: string;
      thumbnailUrl: string;
    }
  | {
      platform: "x";
      handle: string;
      statusId: string;
      sourceUrl: string;
    };

export function parseSupportedSocialPost(raw: string): SupportedSocialPost | null {
  const social = parseSocialUrl(raw);
  if (!social) return null;

  const { platform, parsed } = social;
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  if (platform === "youtube") {
    let videoId: string | undefined;
    let isShort = false;
    if (host === "youtu.be") {
      const m = pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/);
      videoId = m?.[1];
    } else if (YOUTUBE_SHORT_AND_VIDEO_HOSTS.has(host)) {
      const pathMatch = pathname.match(
        /^\/(shorts|embed|live)\/([A-Za-z0-9_-]{11})\/?$/
      );
      if (pathMatch) {
        videoId = pathMatch[2];
        isShort = pathMatch[1] === "shorts";
      } else if (pathname === "/watch" || pathname === "/watch/") {
        const vParam = parsed.searchParams.get("v")?.trim() ?? "";
        if (/^[A-Za-z0-9_-]{11}$/.test(vParam)) {
          videoId = vParam;
        }
      }
    }
    if (!videoId) return null;
    const sourceUrl = isShort
      ? `https://www.youtube.com/shorts/${videoId}`
      : `https://www.youtube.com/watch?v=${videoId}`;
    return {
      platform: "youtube",
      videoId,
      isShort,
      oembedTargetUrl: sourceUrl,
      sourceUrl,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    };
  }

  if (platform === "instagram") {
    const shareMatch = pathname.match(
      /^\/share\/(?:(?:reel|p)\/)?([A-Za-z0-9_-]{5,40})\/?$/
    );
    if (shareMatch) {
      return {
        platform: "instagram",
        isShortLink: true,
        shareTargetUrl: `https://www.instagram.com${pathname}`
      };
    }

    const m = pathname.match(
      /^\/(?:[A-Za-z0-9._]{1,30}\/)?(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,20})\/?$/i
    );
    if (!m) return null;
    const rawType = m[1].toLowerCase();
    const shortcode = m[2];
    const kind: "reel" | "post" =
      rawType === "p" || rawType === "tv" ? "post" : "reel";
    const segment = kind === "post" ? "p" : "reel";
    return {
      platform: "instagram",
      isShortLink: false,
      shortcode,
      kind,
      sourceUrl: `https://www.instagram.com/${segment}/${shortcode}/`,
      embedUrl: `https://www.instagram.com/${segment}/${shortcode}/embed/`
    };
  }

  if (platform === "x") {
    const m = pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,25})\/?$/);
    if (!m) return null;
    const handle = m[1];
    const statusId = m[2];
    return {
      platform: "x",
      handle,
      statusId,
      sourceUrl: `https://x.com/${handle}/status/${statusId}`
    };
  }

  // TikTok short links
  if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    const shortMatch = pathname.match(/^\/([A-Za-z0-9_-]{6,24})\/?$/);
    if (!shortMatch) return null;
    return {
      platform: "tiktok",
      isShortLink: true,
      oembedTargetUrl: `https://${host}/${shortMatch[1]}/`
    };
  }
  if (host === "tiktok.com" || host === "www.tiktok.com" || host === "m.tiktok.com") {
    const shortTMatch = pathname.match(/^\/t\/([A-Za-z0-9_-]{6,24})\/?$/);
    if (shortTMatch) {
      return {
        platform: "tiktok",
        isShortLink: true,
        oembedTargetUrl: `https://www.tiktok.com/t/${shortTMatch[1]}/`
      };
    }
    const videoMatch = pathname.match(
      /^\/(?:@([A-Za-z0-9._]{1,30})\/)?(?:video|photo)\/(\d{10,24})\/?$/
    );
    if (videoMatch) {
      const username = videoMatch[1];
      const videoId = videoMatch[2];
      const userSeg = username ? `@${username}` : "@tiktok";
      return {
        platform: "tiktok",
        isShortLink: false,
        videoId,
        username,
        oembedTargetUrl: `https://www.tiktok.com/${userSeg}/video/${videoId}`,
        sourceUrl: `https://www.tiktok.com/${userSeg}/video/${videoId}`
      };
    }
    const embedMatch = pathname.match(
      /^\/(?:embed\/v2|player\/v1)\/(\d{10,24})\/?$/
    );
    if (embedMatch) {
      const videoId = embedMatch[1];
      return {
        platform: "tiktok",
        isShortLink: false,
        videoId,
        oembedTargetUrl: `https://www.tiktok.com/@tiktok/video/${videoId}`,
        sourceUrl: `https://www.tiktok.com/@tiktok/video/${videoId}`
      };
    }
  }

  return null;
}

export interface ParsedSharedMapsUrl {
  provider: "google_maps" | "apple_maps";
  isShortLink: boolean;
  canonicalUrl: string;
  placeQuery?: string;
  lat?: number;
  lng?: number;
}

function parseLatLngPair(
  rawLat: string | undefined | null,
  rawLng: string | undefined | null
): { lat: number; lng: number } | null {
  if (!rawLat || !rawLng) return null;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

function cleanMapsPlaceQuery(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const cleaned = decoded
    .replace(/\+/g, " ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return undefined;
  // Ignore raw coordinate strings such as "-33.8752, 151.1997"
  if (/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(cleaned)) {
    return undefined;
  }
  return cleaned.slice(0, 200);
}

export function parseSharedMapsUrl(raw: string): ParsedSharedMapsUrl | null {
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.username ||
    parsed.password
  ) {
    return null;
  }

  const host = parsed.hostname.replace(/\.+$/, "").toLowerCase();
  const pathname = parsed.pathname;

  if (host === "maps.app.goo.gl") {
    if (!/^\/[A-Za-z0-9_-]{4,40}\/?$/.test(pathname)) return null;
    return {
      provider: "google_maps",
      isShortLink: true,
      canonicalUrl: `https://maps.app.goo.gl${pathname}`
    };
  }

  if (host === "goo.gl") {
    if (!/^\/maps\/[A-Za-z0-9_-]{4,40}\/?$/.test(pathname)) return null;
    return {
      provider: "google_maps",
      isShortLink: true,
      canonicalUrl: `https://goo.gl${pathname}`
    };
  }

  const isGoogleMapsHost =
    host === "maps.google.com" ||
    host === "maps.google.com.au" ||
    ((host === "google.com" ||
      host === "www.google.com" ||
      host === "google.com.au" ||
      host === "www.google.com.au") &&
      (pathname === "/maps" || pathname.startsWith("/maps/")));

  if (isGoogleMapsHost) {
    let lat: number | undefined;
    let lng: number | undefined;

    const dataPinMatch = `${pathname}${parsed.search}`.match(
      /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/
    );
    const atCoordMatch = pathname.match(
      /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/
    );
    const llParam = parsed.searchParams.get("ll") || parsed.searchParams.get("center");
    const llMatch = llParam?.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    const qCoordMatch = (
      parsed.searchParams.get("q") || parsed.searchParams.get("query") || ""
    ).match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);

    const coords =
      (dataPinMatch && parseLatLngPair(dataPinMatch[1], dataPinMatch[2])) ||
      (atCoordMatch && parseLatLngPair(atCoordMatch[1], atCoordMatch[2])) ||
      (llMatch && parseLatLngPair(llMatch[1], llMatch[2])) ||
      (qCoordMatch && parseLatLngPair(qCoordMatch[1], qCoordMatch[2])) ||
      null;

    if (coords) {
      lat = coords.lat;
      lng = coords.lng;
    }

    const placePathMatch = pathname.match(/\/maps\/place\/([^/]+)/);
    const placeQuery =
      cleanMapsPlaceQuery(placePathMatch?.[1]) ||
      cleanMapsPlaceQuery(parsed.searchParams.get("q")) ||
      cleanMapsPlaceQuery(parsed.searchParams.get("query")) ||
      cleanMapsPlaceQuery(parsed.searchParams.get("destination"));

    return {
      provider: "google_maps",
      isShortLink: false,
      canonicalUrl: parsed.toString().slice(0, 800),
      ...(placeQuery ? { placeQuery } : {}),
      ...(lat !== undefined && lng !== undefined ? { lat, lng } : {})
    };
  }

  if (host === "maps.apple.com" || host === "beta.maps.apple.com") {
    const placeQuery =
      cleanMapsPlaceQuery(parsed.searchParams.get("q")) ||
      cleanMapsPlaceQuery(parsed.searchParams.get("name")) ||
      cleanMapsPlaceQuery(parsed.searchParams.get("address"));
    const llRaw =
      parsed.searchParams.get("ll") ||
      parsed.searchParams.get("coordinate") ||
      parsed.searchParams.get("sll") ||
      "";
    const llMatch = llRaw.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    const coords = llMatch ? parseLatLngPair(llMatch[1], llMatch[2]) : null;
    return {
      provider: "apple_maps",
      isShortLink: false,
      canonicalUrl: parsed.toString().slice(0, 800),
      ...(placeQuery ? { placeQuery } : {}),
      ...(coords ? { lat: coords.lat, lng: coords.lng } : {})
    };
  }

  return null;
}

const TIKTOK_HANDLE_RE = /^[A-Za-z0-9._]{1,30}$/;

/** Extract a safe TikTok @handle only from provider-confirmed oEmbed metadata. */
export function extractTikTokAuthorHandle(
  rawAuthorUrl?: string,
  rawAuthorUniqueId?: string
): string | undefined {
  if (typeof rawAuthorUrl === "string" && rawAuthorUrl.trim()) {
    try {
      const u = new URL(rawAuthorUrl.trim());
      const host = u.hostname.toLowerCase();
      if (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        (host === "tiktok.com" ||
          host === "www.tiktok.com" ||
          host === "m.tiktok.com")
      ) {
        const m = u.pathname.match(/^\/@([A-Za-z0-9._]{1,30})\/?$/);
        if (m) return m[1];
      }
    } catch {
      // Ignore malformed author URL and check author_unique_id fallback
    }
  }
  if (typeof rawAuthorUniqueId === "string" && rawAuthorUniqueId.trim()) {
    const cleaned = rawAuthorUniqueId.trim().replace(/^@+/, "");
    if (TIKTOK_HANDLE_RE.test(cleaned)) {
      return cleaned;
    }
  }
  return undefined;
}

/**
 * Resolve a TikTok source URL from provider-confirmed author identity or validated
 * provider short link without fabricating `@tiktok` or trusting unverified path handles.
 */
export function resolveTikTokSourceUrl(args: {
  videoId: string;
  isShortLink: boolean;
  oembedTargetUrl: string;
  providerAuthorHandle?: string;
}): string | undefined {
  if (
    typeof args.providerAuthorHandle === "string" &&
    TIKTOK_HANDLE_RE.test(args.providerAuthorHandle)
  ) {
    return `https://www.tiktok.com/@${args.providerAuthorHandle}/video/${args.videoId}`;
  }
  if (args.isShortLink) {
    return args.oembedTargetUrl;
  }
  return undefined;
}

export interface TikTokCollectionPost {
  platform: "tiktok";
  owner: string;
  name: string;
  collectionId: string;
  sourceUrl: string;
}

export function parseTikTokCollectionUrl(raw: string): TikTokCollectionPost | null {
  const social = parseSocialUrl(raw);
  if (!social || social.platform !== "tiktok") return null;
  const host = social.parsed.hostname.toLowerCase();
  if (host !== "tiktok.com" && host !== "www.tiktok.com" && host !== "m.tiktok.com") {
    return null;
  }
  const match = social.parsed.pathname.match(
    /^\/@([A-Za-z0-9._]{1,30})\/collection\/([A-Za-z0-9._%-]+)-(\d{10,24})\/?$/
  );
  if (!match) return null;
  const owner = match[1];
  let decodedSlug = match[2];
  try {
    decodedSlug = decodeURIComponent(match[2]);
  } catch {
    decodedSlug = match[2];
  }
  const cleanSlug = decodedSlug.slice(0, 100);
  const collectionId = match[3];
  return {
    platform: "tiktok",
    owner,
    name: cleanSlug.replace(/[-_]+/g, " ").trim() || "TikTok Collection",
    collectionId,
    sourceUrl: `https://www.tiktok.com/@${owner}/collection/${encodeURIComponent(cleanSlug)}-${collectionId}`
  };
}

const X_CITATION_HOSTS = new Set([
  "x.com",
  "www.x.com",
  "twitter.com",
  "www.twitter.com"
]);

export function toSafeXCitationUrl(
  handle: string | undefined | null,
  rawUrl: string | undefined | null
): string | null {
  const uname = (handle || "").trim().replace(/^@+/, "");
  if (!uname || !rawUrl) return null;
  try {
    const u = new URL(rawUrl.trim());
    if (
      (u.protocol !== "https:" && u.protocol !== "http:") ||
      u.username ||
      u.password
    ) {
      return null;
    }
    if (!X_CITATION_HOSTS.has(u.hostname.toLowerCase())) return null;
    const m = u.pathname.match(
      /^\/([A-Za-z0-9_]{1,15})(?:\/status\/(\d{1,25}))?\/?$/
    );
    if (!m || m[1].toLowerCase() !== uname.toLowerCase()) return null;
    return `https://x.com/${m[1]}${m[2] ? `/status/${m[2]}` : ""}`;
  } catch {
    return null;
  }
}

export function isSafeXCitationUrl(
  handle: string | undefined | null,
  rawUrl: string | undefined | null
): boolean {
  return toSafeXCitationUrl(handle, rawUrl) !== null;
}

/** Normalize a Convex backend URL without trailing slashes or query/hash parts. */
export function normalizeConvexUrl(
  raw: string | undefined | null,
  allowLocalHttp = false
): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;
    const isAllowedHttps = parsed.protocol === "https:";
    const isAllowedLocalHttp =
      allowLocalHttp &&
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (!isAllowedHttps && !isAllowedLocalHttp) return null;
    // ConvexReactClient concatenates `${address}/api/<ver>/sync` directly,
    // so reject query/hash and strip trailing slashes to prevent `//api/.../sync` 404s.
    if (parsed.search || parsed.hash) return null;
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export const EDITORIAL_OUTLET_HOSTS: readonly string[] = [
  "broadsheet.com.au",
  "goodfood.com.au",
  "smh.com.au",
  "theage.com.au",
  "timeout.com",
  "concreteplayground.com",
  "gourmettraveller.com.au",
  "theurbanlist.com",
  "sitchu.com.au",
  "worlds101best.com",
  "worldbeststeaks.com",
  "theworldsbestburgers.com",
  "burgerdudes.se",
  "theworlds100bestcoffeeshops.com",
  "theworlds50best.com",
  "the50.com"
];

export function isSafeEditorialUrl(raw: string | undefined | null): boolean {
  return isSafeProviderUrl(raw, EDITORIAL_OUTLET_HOSTS);
}

export function isSafeProviderUrl(
  raw: string | undefined | null,
  allowedHosts: readonly string[]
): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 600) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    return allowedHosts.some((allowed) => {
      const h = allowed.toLowerCase();
      return host === h || host.endsWith(`.${h}`);
    });
  } catch {
    return false;
  }
}

export function sanitizePhoneHref(
  raw: string | undefined | null
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\+?[0-9(][0-9\s().-]{5,24}$/.test(trimmed)) return null;
  const cleaned = trimmed.replace(/[^0-9+]/g, "");
  if (!/^\+?[0-9]{6,20}$/.test(cleaned)) return null;
  return `tel:${cleaned}`;
}

export type DiningPlatform =
  | "yelp"
  | "zomato"
  | "opentable"
  | "sevenrooms"
  | "resy"
  | "nowbookit"
  | "tripadvisor"
  | "foursquare";

export interface ParsedDiningPlatformUrl {
  platform: DiningPlatform;
  sourceUrl: string;
  extractedNameHint?: string;
  externalId?: string;
}

const DINING_PLATFORM_HOSTS: Array<{
  platform: DiningPlatform;
  hosts: readonly string[];
}> = [
  { platform: "yelp", hosts: ["yelp.com", "yelp.com.au"] },
  { platform: "zomato", hosts: ["zomato.com"] },
  { platform: "opentable", hosts: ["opentable.com", "opentable.com.au"] },
  { platform: "sevenrooms", hosts: ["sevenrooms.com"] },
  { platform: "resy", hosts: ["resy.com"] },
  { platform: "nowbookit", hosts: ["nowbookit.com"] },
  { platform: "tripadvisor", hosts: ["tripadvisor.com", "tripadvisor.com.au"] },
  { platform: "foursquare", hosts: ["foursquare.com"] }
];

function slugToHint(slug: string): string | undefined {
  const words = slug
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b(?:sydney|nsw|australia|reservations|restaurant|review|reviews|g\d+|d\d+)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return words.length >= 2 ? words.slice(0, 80) : undefined;
}

export function parseDiningPlatformUrl(
  raw: string
): ParsedDiningPlatformUrl | null {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.username ||
    parsed.password
  ) {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const matchedEntry = DINING_PLATFORM_HOSTS.find((entry) =>
    entry.hosts.some((h) => host === h || host.endsWith(`.${h}`))
  );
  if (!matchedEntry) return null;

  const { platform } = matchedEntry;
  const pathname = parsed.pathname.replace(/\/+$/, "");
  if (!pathname || pathname === "/") return null;

  const canonicalUrl = `https://${host}${pathname}`;
  const segs = pathname.split("/").filter(Boolean);

  if (platform === "yelp") {
    if (segs[0] === "biz" && segs[1] && /^[A-Za-z0-9_-]{2,120}$/.test(segs[1])) {
      return {
        platform,
        sourceUrl: canonicalUrl,
        externalId: segs[1],
        extractedNameHint: slugToHint(segs[1])
      };
    }
    return null;
  }

  if (platform === "zomato") {
    // e.g. /sydney/single-o-surry-hills or /city/restaurant-slug
    if (segs.length >= 2 && !["restaurants", "search", "explore"].includes(segs[1].toLowerCase())) {
      return {
        platform,
        sourceUrl: canonicalUrl,
        extractedNameHint: slugToHint(segs[1])
      };
    }
    return null;
  }

  if (platform === "opentable") {
    if (segs[0] === "r" && segs[1]) {
      return {
        platform,
        sourceUrl: canonicalUrl,
        externalId: parsed.searchParams.get("restref") || undefined,
        extractedNameHint: slugToHint(segs[1])
      };
    }
    if (segs[0] === "restaurant" && segs[1] === "profile" && segs[2]) {
      return {
        platform,
        sourceUrl: canonicalUrl,
        externalId: segs[2]
      };
    }
    return null;
  }

  if (platform === "sevenrooms") {
    if (segs[0] === "reservations" && segs[1]) {
      return {
        platform,
        sourceUrl: canonicalUrl,
        externalId: segs[1],
        extractedNameHint: slugToHint(segs[1])
      };
    }
    return null;
  }

  if (platform === "resy") {
    const venuesIdx = segs.indexOf("venues");
    if (venuesIdx !== -1 && segs[venuesIdx + 1]) {
      return {
        platform,
        sourceUrl: canonicalUrl,
        externalId: segs[venuesIdx + 1],
        extractedNameHint: slugToHint(segs[venuesIdx + 1])
      };
    }
    return null;
  }

  if (platform === "nowbookit") {
    return {
      platform,
      sourceUrl: canonicalUrl,
      extractedNameHint: segs[segs.length - 1] ? slugToHint(segs[segs.length - 1]) : undefined
    };
  }

  if (platform === "tripadvisor") {
    const m = pathname.match(/^\/Restaurant_Review-g\d+-d(\d+)-Reviews-([A-Za-z0-9_-]+)/i);
    if (m) {
      return {
        platform,
        sourceUrl: canonicalUrl,
        externalId: m[1],
        extractedNameHint: slugToHint(m[2])
      };
    }
    return null;
  }

  if (platform === "foursquare") {
    if (segs[0] === "v" && segs.length >= 2) {
      const idSeg = segs[segs.length - 1];
      const nameSeg = segs.length >= 3 ? segs[1] : undefined;
      return {
        platform,
        sourceUrl: canonicalUrl,
        externalId: /^[A-Za-z0-9]{10,40}$/.test(idSeg) ? idSeg : undefined,
        extractedNameHint: nameSeg ? slugToHint(nameSeg) : undefined
      };
    }
    return null;
  }

  return null;
}
