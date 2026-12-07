import creatorAvatarsJson from "../../data/creator_avatars.json" with { type: "json" };
import type { Venue } from "./types";
import { isSafeHttpUrl, toSafeXCitationUrl } from "./url-safety.ts";

export type CreatorPlatform = "x" | "tiktok" | "instagram";

export interface ResolvedRecommender {
  handle: string;
  platform: CreatorPlatform;
  url?: string;
}

type AvatarManifest = Partial<
  Record<CreatorPlatform, Record<string, string>>
>;

const AVATAR_MANIFEST = creatorAvatarsJson as AvatarManifest;

const CREATOR_HANDLE_RE = /^[A-Za-z0-9_](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9_])?$/;
const X_HANDLE_RE = /^[A-Za-z0-9_]{1,20}$/;
const BUNDLED_AVATAR_REL_RE =
  /^avatars\/(?:instagram|tiktok|x)\/[a-z0-9._-]+\.(?:jpg|jpeg|png|webp)$/;

const TIKTOK_AVATAR_HOST_SUFFIXES = [
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".tiktokcdn-eu.com",
  ".tiktokcdn-in.com",
  ".tiktokv.com",
  ".muscdn.com",
  ".ibytedtos.com",
  ".byteoversea.com"
];

export function normalizeCreatorHandle(raw: string | undefined | null): string {
  return (raw || "").trim().replace(/^@+/, "");
}

export function isValidInstagramHandle(raw: string | undefined | null): boolean {
  const clean = normalizeCreatorHandle(raw);
  if (!clean || clean.length > 30 || clean.includes("..")) {
    return false;
  }
  return CREATOR_HANDLE_RE.test(clean);
}

export function isValidTikTokHandle(raw: string | undefined | null): boolean {
  return isValidInstagramHandle(raw);
}

export function isAllowedInstagramProfileHost(hostname: string): boolean {
  const host = hostname.replace(/\.+$/, "").toLowerCase();
  return host === "instagram.com" || host === "www.instagram.com";
}

export function isAllowedInstagramAvatarHost(hostname: string): boolean {
  const host = hostname.replace(/\.+$/, "").toLowerCase();
  return (
    host === "cdninstagram.com" ||
    host.endsWith(".cdninstagram.com") ||
    host.endsWith(".fbcdn.net")
  );
}

export function isAllowedTikTokEmbedHost(hostname: string): boolean {
  const host = hostname.replace(/\.+$/, "").toLowerCase();
  return host === "tiktok.com" || host === "www.tiktok.com";
}

export function isAllowedTikTokAvatarHost(hostname: string): boolean {
  const host = hostname.replace(/\.+$/, "").toLowerCase();
  return (
    host === "tiktokcdn.com" ||
    TIKTOK_AVATAR_HOST_SUFFIXES.some((sfx) => host.endsWith(sfx))
  );
}

export function isSafeBundledAvatarRelPath(relPath: string): boolean {
  return (
    typeof relPath === "string" &&
    !relPath.includes("..") &&
    BUNDLED_AVATAR_REL_RE.test(relPath)
  );
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : "";
    });
}

function unescapeJsonUrl(raw: string): string {
  return raw
    .replace(/\\\//g, "/")
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : "";
    });
}

function isSafeHttpsUrlForHost(
  rawUrl: string,
  hostCheck: (hostname: string) => boolean
): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      (parsed.port !== "" && parsed.port !== "443") ||
      !hostCheck(parsed.hostname)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function parseTagAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let attrMatch: RegExpExecArray | null;
  while ((attrMatch = attrRe.exec(tag)) !== null) {
    const key = attrMatch[1].toLowerCase();
    attrs[key] = attrMatch[2] ?? attrMatch[3] ?? "";
  }
  return attrs;
}

export function extractInstagramOgImage(htmlText: string): string | null {
  if (!htmlText) return null;
  const metaTagRe = /<meta\b[^>]*>/gi;

  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = metaTagRe.exec(htmlText)) !== null) {
    const attrs = parseTagAttrs(tagMatch[0]);
    if ((attrs.property || "").toLowerCase() !== "og:image") {
      continue;
    }
    const decoded = decodeHtmlEntities(attrs.content || "").trim();
    const validated = isSafeHttpsUrlForHost(decoded, isAllowedInstagramAvatarHost);
    if (validated) {
      return validated;
    }
  }

  return null;
}

export function extractTikTokEmbedAvatar(htmlText: string): string | null {
  if (!htmlText) return null;
  const jsonMatch = /"avatarThumbUrl"\s*:\s*"([^"]+)"/.exec(htmlText);
  if (jsonMatch) {
    const validated = isSafeHttpsUrlForHost(
      unescapeJsonUrl(jsonMatch[1]),
      isAllowedTikTokAvatarHost
    );
    if (validated) return validated;
  }

  const imgTagRe = /<img\b[^>]*>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgTagRe.exec(htmlText)) !== null) {
    const attrs = parseTagAttrs(imgMatch[0]);
    if (attrs["data-e2e"] === "creator-profile-userInfo-Avatar") {
      const decoded = decodeHtmlEntities(attrs.src || "");
      const validated = isSafeHttpsUrlForHost(decoded, isAllowedTikTokAvatarHost);
      if (validated) return validated;
    }
  }
  return null;
}

export function detectAllowedImageMime(
  buf: Uint8Array
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (!buf || buf.length < 3) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function getBundledCreatorAvatarPath(
  handle: string,
  platform: CreatorPlatform
): string | null {
  const clean = normalizeCreatorHandle(handle).toLowerCase();
  if (!clean) return null;

  const platformMap = AVATAR_MANIFEST[platform];
  const direct = platformMap?.[clean];
  if (direct && isSafeBundledAvatarRelPath(direct)) {
    return `/${direct}`;
  }

  // Dual IG + TikTok creators reuse verified bundled avatars across both platforms.
  if (platform === "tiktok") {
    const igFallback = AVATAR_MANIFEST.instagram?.[clean];
    if (igFallback && isSafeBundledAvatarRelPath(igFallback)) {
      return `/${igFallback}`;
    }
  }
  if (platform === "instagram") {
    const ttFallback = AVATAR_MANIFEST.tiktok?.[clean];
    if (ttFallback && isSafeBundledAvatarRelPath(ttFallback)) {
      return `/${ttFallback}`;
    }
  }

  return null;
}

export function getCreatorAvatarUrl(
  handle: string,
  platform: CreatorPlatform = "x"
): string {
  const clean = normalizeCreatorHandle(handle);
  if (!clean) return "";

  const bundled = getBundledCreatorAvatarPath(clean, platform);
  if (bundled) {
    return bundled;
  }

  if (platform === "instagram") {
    return isValidInstagramHandle(clean)
      ? `/api/creator-avatar?platform=instagram&handle=${encodeURIComponent(clean.toLowerCase())}`
      : "";
  }

  if (platform === "tiktok") {
    return isValidTikTokHandle(clean)
      ? `/api/creator-avatar?platform=tiktok&handle=${encodeURIComponent(clean.toLowerCase())}`
      : "";
  }

  if (platform === "x") {
    return X_HANDLE_RE.test(clean)
      ? `https://unavatar.io/x/${encodeURIComponent(clean)}?fallback=false`
      : "";
  }

  return "";
}

function detectSocialUrlPlatform(
  handle: string,
  rawUrl: string | undefined | null
): { platform?: CreatorPlatform; safeUrl?: string; urlBackedX?: boolean } {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return {};
  const safeX = toSafeXCitationUrl(handle, trimmed);
  if (safeX) {
    return { platform: "x", safeUrl: safeX, urlBackedX: true };
  }
  if (!isSafeHttpUrl(trimmed)) return {};
  try {
    const host = new URL(trimmed).hostname.replace(/^www\./, "").toLowerCase();
    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
      return { platform: "tiktok", safeUrl: trimmed };
    }
    if (host === "instagram.com" || host.endsWith(".instagram.com")) {
      return { platform: "instagram", safeUrl: trimmed };
    }
    if (host === "x.com" || host === "twitter.com") {
      return { platform: "x" };
    }
  } catch {
    return {};
  }
  return { safeUrl: trimmed };
}

interface CreatorAccum {
  handle: string;
  hasUrlBackedX: boolean;
  hasInstagram: boolean;
  hasTikTok: boolean;
  hasX: boolean;
  xUrl?: string;
  igUrl?: string;
  ttUrl?: string;
  anyUrl?: string;
}

function pickPreferredPlatform(acc: CreatorAccum): CreatorPlatform {
  if (acc.hasUrlBackedX) return "x";
  if (acc.hasInstagram) return "instagram";
  if (acc.hasTikTok) return "tiktok";
  if (acc.hasX) return "x";
  return "x";
}

function mergeVenueIntoCreatorMap(
  map: Map<string, CreatorAccum>,
  venue: Pick<Venue, "handles" | "creators">
): void {
  const ensure = (displayHandle: string): CreatorAccum | null => {
    const trimmed = (displayHandle || "").trim();
    const key = normalizeCreatorHandle(trimmed).toLowerCase();
    if (!key) return null;
    const normalizedDisplay = trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
    let existing = map.get(key);
    if (!existing) {
      existing = {
        handle: normalizedDisplay,
        hasUrlBackedX: false,
        hasInstagram: false,
        hasTikTok: false,
        hasX: false
      };
      map.set(key, existing);
    }
    return existing;
  };

  for (const c of venue.creators || []) {
    const acc = ensure(c.handle);
    if (!acc) continue;
    if (c.platform === "instagram") {
      acc.hasInstagram = true;
      if (isSafeHttpUrl(c.url)) {
        const u = c.url.trim();
        acc.igUrl = acc.igUrl || u;
        acc.anyUrl = acc.anyUrl || u;
      }
    } else if (c.platform === "tiktok") {
      acc.hasTikTok = true;
      if (isSafeHttpUrl(c.url)) {
        const u = c.url.trim();
        acc.ttUrl = acc.ttUrl || u;
        acc.anyUrl = acc.anyUrl || u;
      }
    } else if (c.platform === "x") {
      acc.hasX = true;
      const safeX = toSafeXCitationUrl(acc.handle, c.url);
      if (safeX) {
        acc.hasUrlBackedX = true;
        acc.xUrl = acc.xUrl || safeX;
        acc.anyUrl = acc.anyUrl || safeX;
      }
    }
  }

  for (const h of venue.handles || []) {
    const acc = ensure(h.handle);
    if (!acc) continue;
    const info = detectSocialUrlPlatform(acc.handle, h.url);
    if (info.platform === "tiktok") {
      acc.hasTikTok = true;
      if (info.safeUrl) {
        acc.ttUrl = acc.ttUrl || info.safeUrl;
        acc.anyUrl = acc.anyUrl || info.safeUrl;
      }
    } else if (info.platform === "instagram") {
      acc.hasInstagram = true;
      if (info.safeUrl) {
        acc.igUrl = acc.igUrl || info.safeUrl;
        acc.anyUrl = acc.anyUrl || info.safeUrl;
      }
    } else if (info.platform === "x") {
      acc.hasX = true;
      if (info.urlBackedX && info.safeUrl) {
        acc.hasUrlBackedX = true;
        acc.xUrl = acc.xUrl || info.safeUrl;
        acc.anyUrl = acc.anyUrl || info.safeUrl;
      }
    } else if (info.safeUrl) {
      acc.anyUrl = acc.anyUrl || info.safeUrl;
    }
  }
}

export function resolveVenueRecommenders(
  venue: Pick<Venue, "handles" | "creators">
): ResolvedRecommender[] {
  const map = new Map<string, CreatorAccum>();
  mergeVenueIntoCreatorMap(map, venue);

  const out: ResolvedRecommender[] = [];
  for (const acc of map.values()) {
    const platform = pickPreferredPlatform(acc);
    const url =
      platform === "x"
        ? acc.xUrl
        : platform === "instagram"
          ? acc.igUrl || acc.anyUrl
          : acc.ttUrl || acc.anyUrl;
    out.push({
      handle: acc.handle,
      platform,
      url
    });
  }
  return out;
}

export function resolveCatalogCreatorPlatforms(
  venues: Array<Pick<Venue, "handles" | "creators">>
): Map<string, CreatorPlatform> {
  const map = new Map<string, CreatorAccum>();
  for (const venue of venues) {
    mergeVenueIntoCreatorMap(map, venue);
  }
  const out = new Map<string, CreatorPlatform>();
  for (const [key, acc] of map.entries()) {
    out.set(key, pickPreferredPlatform(acc));
  }
  return out;
}
