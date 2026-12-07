import { NextResponse } from "next/server";
import {
  detectAllowedImageMime,
  extractInstagramOgImage,
  extractTikTokEmbedAvatar,
  getBundledCreatorAvatarPath,
  isAllowedInstagramAvatarHost,
  isAllowedInstagramProfileHost,
  isAllowedTikTokAvatarHost,
  isAllowedTikTokEmbedHost,
  isValidInstagramHandle,
  isValidTikTokHandle,
  normalizeCreatorHandle
} from "@/lib/creator-avatars";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { safeFetchPublicBuffer, safeFetchPublicText } from "@/lib/ssrf";

export const runtime = "nodejs";

const USER_AGENT = "wheresgood.food/1.0 (+https://wheresgood.food)";
const MAX_CACHE_ENTRIES = 300;
const HIT_TTL_MS = 12 * 60 * 60_000;
const MISS_TTL_MS = 10 * 60_000;

interface AvatarCacheEntry {
  hit: boolean;
  body?: Buffer;
  mime?: "image/jpeg" | "image/png" | "image/webp";
  expiresAt: number;
}

const avatarCache = new Map<string, AvatarCacheEntry>();
const inflightLookups = new Map<string, Promise<AvatarCacheEntry>>();

function setCacheEntry(key: string, entry: AvatarCacheEntry): void {
  avatarCache.delete(key);
  if (avatarCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = avatarCache.keys().next().value;
    if (oldest) avatarCache.delete(oldest);
  }
  avatarCache.set(key, entry);
}

async function resolveProfileAvatar(
  pageUrl: string,
  pageHostCheck: (hostname: string) => boolean,
  extractor: (htmlText: string) => string | null,
  avatarHostCheck: (hostname: string) => boolean
): Promise<AvatarCacheEntry> {
  try {
    const htmlResp = await safeFetchPublicText(pageUrl, {
      allowedHostCheck: pageHostCheck,
      userAgent: USER_AGENT,
      timeoutMs: 7000,
      maxBytes: 2_000_000,
      maxRedirects: 2
    });
    if (htmlResp.status !== 200) {
      return { hit: false, expiresAt: Date.now() + MISS_TTL_MS };
    }

    const avatarUrl = extractor(htmlResp.text);
    if (!avatarUrl) {
      return { hit: false, expiresAt: Date.now() + MISS_TTL_MS };
    }

    const imgResp = await safeFetchPublicBuffer(avatarUrl, avatarHostCheck, {
      userAgent: USER_AGENT,
      timeoutMs: 7000,
      maxBytes: 512_000,
      maxRedirects: 2
    });
    if (imgResp.status !== 200) {
      return { hit: false, expiresAt: Date.now() + MISS_TTL_MS };
    }

    const mime = detectAllowedImageMime(imgResp.body);
    if (!mime) {
      return { hit: false, expiresAt: Date.now() + MISS_TTL_MS };
    }

    return {
      hit: true,
      body: imgResp.body,
      mime,
      expiresAt: Date.now() + HIT_TTL_MS
    };
  } catch {
    return { hit: false, expiresAt: Date.now() + MISS_TTL_MS };
  }
}

async function resolveInstagramAvatar(cleanHandle: string): Promise<AvatarCacheEntry> {
  return resolveProfileAvatar(
    `https://www.instagram.com/${cleanHandle}/`,
    isAllowedInstagramProfileHost,
    extractInstagramOgImage,
    isAllowedInstagramAvatarHost
  );
}

async function resolveTikTokAvatar(cleanHandle: string): Promise<AvatarCacheEntry> {
  return resolveProfileAvatar(
    `https://www.tiktok.com/embed/@${cleanHandle}`,
    isAllowedTikTokEmbedHost,
    extractTikTokEmbedAvatar,
    isAllowedTikTokAvatarHost
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const platform = (searchParams.get("platform") || "").trim().toLowerCase();
  const rawHandle = searchParams.get("handle") || "";

  const validPlatform = platform === "instagram" || platform === "tiktok";
  const validHandle =
    platform === "instagram"
      ? isValidInstagramHandle(rawHandle)
      : platform === "tiktok"
        ? isValidTikTokHandle(rawHandle)
        : false;

  if (!validPlatform || !validHandle) {
    return new NextResponse(null, {
      status: 400,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }

  const clean = normalizeCreatorHandle(rawHandle).toLowerCase();
  const bundled = getBundledCreatorAvatarPath(clean, platform);
  if (bundled) {
    return NextResponse.redirect(new URL(bundled, request.url), {
      status: 307,
      headers: {
        "Cache-Control": "public, max-age=86400"
      }
    });
  }

  const rl = await checkRateLimitDistributed(
    `creator-avatar:${getClientIp(request)}`,
    120,
    60_000
  );
  if (!rl.allowed) {
    return new NextResponse(null, {
      status: 429,
      headers: {
        "Retry-After": String(rl.retryAfterSec),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }

  const cacheKey = `${platform}:${clean}`;
  const now = Date.now();
  const cached = avatarCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    avatarCache.delete(cacheKey);
    avatarCache.set(cacheKey, cached);
    if (cached.hit && cached.body && cached.mime) {
      return new NextResponse(new Uint8Array(cached.body), {
        status: 200,
        headers: {
          "Content-Type": cached.mime,
          "Cache-Control":
            "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
    // Return 204 so <img onError> triggers initials fallback without console/HTTP 404 noise.
    return new NextResponse(null, {
      status: 204,
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=600",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }

  let pending = inflightLookups.get(cacheKey);
  if (!pending) {
    pending = (
      platform === "tiktok"
        ? resolveTikTokAvatar(clean)
        : resolveInstagramAvatar(clean)
    ).finally(() => {
      inflightLookups.delete(cacheKey);
    });
    inflightLookups.set(cacheKey, pending);
  }

  const entry = await pending;
  setCacheEntry(cacheKey, entry);

  if (entry.hit && entry.body && entry.mime) {
    return new NextResponse(new Uint8Array(entry.body), {
      status: 200,
      headers: {
        "Content-Type": entry.mime,
        "Cache-Control":
          "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }

  // Return 204 so <img onError> triggers initials fallback without console/HTTP 404 noise.
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=600",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
