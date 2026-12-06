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

export type SocialPlatform = "tiktok" | "instagram" | "youtube" | "x";

const YOUTUBE_SHORT_AND_VIDEO_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be"
]);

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
    if (YOUTUBE_SHORT_AND_VIDEO_HOSTS.has(host)) {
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
      shortcode: string;
      sourceUrl: string;
      embedUrl: string;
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
    } else {
      const shortsMatch = pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})\/?$/);
      if (shortsMatch) {
        videoId = shortsMatch[1];
        isShort = true;
      } else if (pathname === "/watch" || pathname === "/watch/") {
        const vParam = parsed.searchParams.get("v");
        if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) {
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

const X_CITATION_HOSTS = new Set([
  "x.com",
  "www.x.com",
  "twitter.com",
  "www.twitter.com"
]);

export function isSafeXCitationUrl(
  handle: string | undefined | null,
  rawUrl: string | undefined | null
): boolean {
  const uname = (handle || "").trim().replace(/^@+/, "");
  if (!uname || !rawUrl) return false;
  try {
    const u = new URL(rawUrl.trim());
    if (
      (u.protocol !== "https:" && u.protocol !== "http:") ||
      u.username ||
      u.password
    ) {
      return false;
    }
    if (!X_CITATION_HOSTS.has(u.hostname.toLowerCase())) return false;
    const m = u.pathname.match(
      /^\/([A-Za-z0-9_]{1,15})(?:\/status\/\d{1,25})?\/?$/
    );
    return Boolean(m && m[1].toLowerCase() === uname.toLowerCase());
  } catch {
    return false;
  }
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
