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
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".tiktokcdn-eu.com",
  ".muscdn.com",
  ".ibytedtos.com",
  ".byteoversea.com"
];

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

export function isSafeEmbedUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    if (u.search || u.hash) return false;
    const host = u.hostname.toLowerCase();
    if (host === "www.youtube-nocookie.com") {
      return /^\/embed\/[A-Za-z0-9_-]{11}$/.test(u.pathname);
    }
    if (host === "www.tiktok.com") {
      return /^\/embed\/v2\/\d{10,24}$/.test(u.pathname);
    }
    if (host === "www.instagram.com") {
      return /^\/reel\/[A-Za-z0-9_-]{5,20}\/embed\/?$/.test(u.pathname);
    }
    return false;
  } catch {
    return false;
  }
}

export function isAllowedTikTokThumbnailUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    return TIKTOK_THUMB_HOST_SUFFIXES.some((sfx) => host.endsWith(sfx));
  } catch {
    return false;
  }
}

export type SocialPlatform = "tiktok" | "instagram" | "x";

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
      shortcode: string;
      sourceUrl: string;
      embedUrl: string;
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

  if (platform === "instagram") {
    const m = pathname.match(
      /^\/(?:[A-Za-z0-9._]{1,30}\/)?(?:reel|p|tv)\/([A-Za-z0-9_-]{5,20})\/?$/
    );
    if (!m) return null;
    const shortcode = m[1];
    return {
      platform: "instagram",
      shortcode,
      sourceUrl: `https://www.instagram.com/reel/${shortcode}/`,
      embedUrl: `https://www.instagram.com/reel/${shortcode}/embed/`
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
    const shortMatch = pathname.match(/^\/([A-Za-z0-9]{6,20})\/?$/);
    if (!shortMatch) return null;
    return {
      platform: "tiktok",
      isShortLink: true,
      oembedTargetUrl: `https://${host}/${shortMatch[1]}/`
    };
  }
  if (host === "tiktok.com" || host === "www.tiktok.com" || host === "m.tiktok.com") {
    const shortTMatch = pathname.match(/^\/t\/([A-Za-z0-9]{6,20})\/?$/);
    if (shortTMatch) {
      return {
        platform: "tiktok",
        isShortLink: true,
        oembedTargetUrl: `https://www.tiktok.com/t/${shortTMatch[1]}/`
      };
    }
    const videoMatch = pathname.match(
      /^\/(?:@([A-Za-z0-9._]{1,30})\/)?video\/(\d{10,24})\/?$/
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
