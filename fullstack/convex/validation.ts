import { ConvexError } from "convex/values";

export const STATIC_MEETUP_CAPACITIES: Record<string, number> = {
  "neurips-board-games-night": 120,
  "blackbird-neurips-warm-up": 120,
  "matcha-monday-neurips": 120,
  "cafe-compute-neurips": 120,
  "morning-coffee-cafe-alma": 120,
  "turing-neurips-after-hours": 120,
  "weights-and-whiskies": 120,
  "training-at-sunset-coogee": 120,
  "sglang-ai-infra-social": 120,
  "prolific-drinks-dinner-rocks": 120,
  "appen-happy-hour-harbour": 120,
  "camp-code-gen-harbour-cruise": 120,
  "prolific-waterfront-night-party": 120,
  "ml-for-systems-happy-hour": 120,
  "the-agent-gala": 120
};

export const KNOWN_STATIC_MEETUP_KEYS = new Set<string>(
  Object.keys(STATIC_MEETUP_CAPACITIES)
);

export const CLAIMABLE_VENUE_IDS = new Set<string>([
  "single-o",
  "sydney-fish-market",
  "ho-jiak-haymarket",
  "bistecca",
  "paramount-coffee-project",
  "firedoor",
  "the-gidley",
  "marrickville-pork-roll-darling-sq",
  "mr-wong",
  "restaurant-hubert",
  "edition-roasters",
  "bornga",
  "ramblin-rascal-tavern",
  "an-an-vietnamese-eatery",
  "reuben-hills",
  "rockpool-bar-grill",
  "gelato-messina",
  "guzman-y-gomez",
  "auvers-haymarket",
  "mr-lam",
  "taste-of-changbai",
  "ice-kirin-bar",
  "don-don",
  "letao",
  "yo-chi",
  "bar-morris",
  "homm-dessert-homme",
  "black-star-pastry",
  "sushi-hub",
  "bellucci-cucina",
  "common-supply",
  "kajiken",
  "thanon-khaosan",
  "tiva-sydney",
  "skittle-lane",
  "sydney-common",
  "hotel-cbd",
  "ace-hotel-sydney-good-chemistry-coffee",
  "old-town-hk-barangaroo",
  "alberto-s-lounge",
  "anita-gelato",
  "malibu-sydney",
  "pellegrino-2000",
  "spice-alley",
  "bar-totti-s-cbd",
  "bourke-street-bakery",
  "mamuki-bake-bar",
  "zushi",
  "balcon-by-tapavino",
  "fishbowl",
  "pool-club-at-ivy",
  "jibbi",
  "lune-croissanterie",
  "the-meat-wine-co",
  "bar-copains",
  "loulou-boulangerie",
  "chophouse",
  "flour-stone",
  "golden-century-crown-sydney",
  "haven",
  "theeca",
  "alfie-s",
  "mapo",
  "banksia-bakehouse",
  "bouillon-l-entrecôte",
  "armorica",
  "yulli-s",
  "fouratefive",
  "the-australian-the-rocks",
  "artificer",
  "shadow-baking",
  "porteño",
  "6head",
  "jinius",
  "iki-dining",
  "cho-cho-san",
  "the-apollo",
  "el-jannah",
  "tokyo-lamington",
  "saint-peter",
  "fiore-bread",
  "hearthe",
  "the-grounds-of-alexandria",
  "frangos",
  "algorithm",
  "the-shop-wine-bar",
  "north-bondi-rsl",
  "little-l-s",
  "cafe-crop",
  "butter-boy",
  "dolce-bakehouse-gelato",
  "gumshara-ramen",
  "emperors-garden-bakery",
  "chat-thai-haymarket",
  "nel-restaurant",
  "bottega-coco",
  "lotus-barangaroo",
  "humble-bakery",
  "brasserie-1930",
  "bills-surry-hills",
  "lode-pies-pastries",
  "fratelli-fresh-darling-harbour",
  "cafe-alma",
  "mumian-dining",
  "nok-nok-thai",
  "noodle-face",
  "bettys-burgers-darling-quarter",
  "champagne-bar-sofitel",
  "planar-darling-quarter",
  "blackbird-cafe",
  "nakano-darling",
  "tan-viet-haymarket",
  "xopp-darling-square",
  "chinta-ria-buddha-love",
  "lilong-darling-square",
  "baia-the-italian",
  "dopa-darling-square",
  "iiko-mazesoba",
  "shortstop-coffee-donuts",
  "banh-mi-district",
  "dae-jang-kum",
  "hansang-haymarket",
  "nicks-seafood",
  "pho-gia-hoi",
  "taste-of-shanghai-world-square",
  "the-plaza-hotel",
  "ni-hao-bar",
  "king-clarence",
  "lal-qila-darling-harbour",
  "mecca-bah",
  "1915-lanzhou-beef-noodles",
  "hustlers-sydney",
  "manjits-wharf",
  "fortress-sydney",
  "belles-hot-chicken-barangaroo",
  "osteria-luna",
  "jimmys-falafel",
  "keg-and-brew-hotel",
  "dean-and-nancy-on-22",
  "neptunes-grotto",
  "cafe-sydney",
  "city-extra",
  "pancakes-on-the-rocks",
  "harrys-cafe-de-wheels",
  "ooshman-waterloo",
  "adelaides-kitchen",
  "ap-place-cbd",
  "axil-coffee-surry-hills",
  "babas-place",
  "bar-conte",
  "batch-brewing-darling-square",
  "bessies-and-almas",
  "beta-coffee",
  "cairo-takeaway",
  "cantina-ok",
  "city-oltra",
  "clam-bar",
  "deluca-coffee",
  "diggy-doos",
  "double-tap-coffee",
  "dumpling-and-noodle-house",
  "erciyes-surry-hills",
  "fabbrica-pasta-shop",
  "funkis-koket",
  "gogyo-surry-hills",
  "good-ways-deli",
  "grandfathers-cbd",
  "gumption",
  "gyokuu-fish-market",
  "kaska-darlinghurst",
  "kiddo-coffee",
  "leible-coffee",
  "lmassif-cave",
  "lord-wolseley-hotel",
  "mamak-haymarket",
  "mecca-coffee",
  "medan-ciak",
  "mishys-surry-hills",
  "my-flower-man",
  "nichi-getsu-do",
  "ona-coffee-marrickville",
  "one-another-newtown",
  "only-coffee-project",
  "opera-bar",
  "outta-coffee",
  "overflow-room",
  "pablo-and-rustys",
  "paradiso-potts-point",
  "parami-cbd",
  "pieno-surry-hills",
  "pina-potts-point",
  "pj-obriens",
  "porkfat-haymarket",
  "primary-coffee",
  "ragazzi-wine-pasta",
  "sakura-house",
  "sample-coffee",
  "september-cafe",
  "sit-marrickville",
  "sonoma-bakery",
  "soulmate-coffee",
  "south-dowling-sandwiches",
  "stitch-coffee",
  "superfreak",
  "the-caterpillar-club",
  "the-clock-hotel",
  "the-cricketers-arms",
  "the-dolphin-hotel",
  "the-duke-of-clarence",
  "the-glenmore",
  "the-hero-of-waterloo",
  "the-lord-nelson",
  "the-old-fitz",
  "tios-cerveceria",
  "tobys-estate-chippendale",
  "vin-cenzos",
  "wine-bar-at-the-international",
  "yok-yor-thai-food-factory",
  "woodcut",
  "bella-brutta",
  "art-gallery-of-nsw",
  "athol-beach-wharf",
  "australian-museum",
  "avalon-beach",
  "balmoral-beach",
  "blackwattle-bay-sydney-uni",
  "bondi-beach",
  "bondi-icebergs-pool",
  "bondi-to-coogee-walk",
  "bradleys-head-to-chowder-bay",
  "bronte-baths",
  "camp-cove-beach",
  "clovelly-beach",
  "coogee-beach",
  "elizabeth-bay-to-rose-bay-walk",
  "freshwater-beach",
  "gordons-bay",
  "hermitage-foreshore-walk",
  "kirribilli-jacaranda-walk",
  "ku-ring-gai-chase-np",
  "maitland-bay-bouddi",
  "malabar-headland-walk",
  "manly-beach",
  "maroubra-beach",
  "mcivers-ladies-baths",
  "milk-beach",
  "minnehaha-falls-blue-mountains",
  "palm-beach-barrenjoey",
  "parsley-bay-beach",
  "queens-beach-vaucluse",
  "redleaf-beach",
  "royal-botanic-garden-mrs-macquaries",
  "shark-beach-nielsen-park",
  "shelly-beach-manly",
  "spit-to-manly-walk",
  "sydney-observatory",
  "sydney-opera-house-circular-quay",
  "tamarama-beach",
  "the-tea-cosy",
  "wattamolla-beach-rnp",
  "wylies-baths",
  "gold-class-daruma"
]);

export const ALLOWED_EXPANSION_CITIES = [
  "melbourne",
  "brisbane",
  "perth",
  "adelaide",
  "canberra",
  "gold-coast",
  "tokyo",
  "sf",
  "london",
  "nyc",
  "singapore",
  "suburb-request"
] as const;

const APPROVED_SNAPSHOT_EXACT_HOSTS = new Set([
  "places.googleapis.com",
  "upload.wikimedia.org",
  "i.ytimg.com",
  "images.unsplash.com",
  "pbs.twimg.com"
]);

const APPROVED_SNAPSHOT_SUFFIXES = [
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".tiktokcdn-eu.com"
];

const MEDIA_THUMB_SUFFIXES = [
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "tiktokcdn-eu.com",
  "tiktokcdn-in.com",
  "tiktokv.com",
  "muscdn.com",
  "ibytedtos.com",
  "byteoversea.com"
];

const ASCII_MEDIA_THUMB_HOST_RE =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

const MIN_MEETUP_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
const MAX_MEETUP_MS = Date.UTC(2027, 11, 31, 23, 59, 59);

export function cleanBoundedText(
  raw: string | undefined | null,
  maxLen: number,
  fieldLabel: string,
  minLen = 1
): string {
  const cleaned = String(raw ?? "").replace(/[\r\n\t]+/g, " ").trim();
  if (cleaned.length < minLen) {
    throw new Error(`${fieldLabel} must be at least ${minLen} character(s).`);
  }
  return cleaned.slice(0, maxLen);
}

export function validateEmail(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new ConvexError("Please enter a valid email address.");
  }
  const email = raw.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) {
    throw new ConvexError("Please enter a valid email address.");
  }
  const parts = email.split("@");
  if (parts.length !== 2) {
    throw new ConvexError("Please enter a valid email address.");
  }
  const [local, domain] = parts;
  if (
    !local ||
    local.length > 64 ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..") ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)
  ) {
    throw new ConvexError("Please enter a valid email address.");
  }
  if (!domain || domain.length < 4 || domain.length > 253) {
    throw new ConvexError("Please enter a valid email address.");
  }
  const labels = domain.split(".");
  if (labels.length < 2) {
    throw new ConvexError("Please enter a valid email address.");
  }
  const labelRe = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  for (const label of labels) {
    if (!label || label.length > 63 || !labelRe.test(label)) {
      throw new ConvexError("Please enter a valid email address.");
    }
  }
  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(tld)) {
    throw new ConvexError("Please enter a valid email address.");
  }
  return email;
}

export function deriveIdentityFromUserRecord(
  user: { name?: unknown; email?: unknown } | null
): { displayName: string; handle: string } {
  const rawName =
    typeof user?.name === "string" && user.name.trim()
      ? user.name.trim()
      : "Member";
  const displayName = rawName.replace(/[\r\n\t]+/g, " ").trim().slice(0, 48) || "Member";
  const slug = displayName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24) || "member";
  return {
    displayName,
    handle: `@${slug}`
  };
}

export function isValidSnapshotImageUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("data:")) {
    return (
      trimmed.length <= 350_000 &&
      /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
    );
  }
  if (trimmed.length > 500) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (APPROVED_SNAPSHOT_EXACT_HOSTS.has(host)) return true;
    return APPROVED_SNAPSHOT_SUFFIXES.some((sfx) => host.endsWith(sfx));
  } catch {
    return false;
  }
}

export function validateSnapshotImageUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!isValidSnapshotImageUrl(trimmed)) {
    throw new Error(
      "Snapshot imageUrl must be a bounded HTTPS approved CDN URL or JPEG/PNG/WEBP data URL."
    );
  }
  return trimmed;
}

export function validateVenueMediaThumbnail(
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
    if (!ASCII_MEDIA_THUMB_HOST_RE.test(host)) return undefined;
    if (host === "i.ytimg.com" || host === "upload.wikimedia.org") {
      return `https://${host}${u.pathname}`;
    }
    if (
      MEDIA_THUMB_SUFFIXES.some(
        (sfx) => host === sfx || host.endsWith(`.${sfx}`)
      )
    ) {
      return `https://${host}${u.pathname}`;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function buildCanonicalVenueMedia(
  mediaType:
    | "tiktok_video"
    | "instagram_reel"
    | "instagram_post"
    | "youtube_video",
  rawExternalId: string,
  rawThumbnailUrl?: string
): {
  externalId: string;
  url: string;
  embedUrl: string;
  thumbnailUrl?: string;
} {
  const externalId = rawExternalId.trim();
  if (mediaType === "tiktok_video") {
    if (!/^\d{10,24}$/.test(externalId)) {
      throw new Error("Invalid TikTok video ID.");
    }
    return {
      externalId,
      url: `https://www.tiktok.com/@tiktok/video/${externalId}`,
      embedUrl: `https://www.tiktok.com/player/v1/${externalId}?description=1&music_info=1`,
      thumbnailUrl: validateVenueMediaThumbnail(rawThumbnailUrl)
    };
  }
  if (mediaType === "instagram_reel" || mediaType === "instagram_post") {
    if (!/^[A-Za-z0-9_-]{5,20}$/.test(externalId)) {
      throw new Error("Invalid Instagram shortcode.");
    }
    const segment = mediaType === "instagram_post" ? "p" : "reel";
    return {
      externalId,
      url: `https://www.instagram.com/${segment}/${externalId}/`,
      embedUrl: `https://www.instagram.com/${segment}/${externalId}/embed/`,
      thumbnailUrl: undefined
    };
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(externalId)) {
    throw new Error("Invalid YouTube video ID.");
  }
  return {
    externalId,
    url: `https://www.youtube.com/watch?v=${externalId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${externalId}`,
    thumbnailUrl:
      validateVenueMediaThumbnail(rawThumbnailUrl) ||
      `https://i.ytimg.com/vi/${externalId}/hqdefault.jpg`
  };
}

export function validateStartsAtIso(raw: string): string {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(trimmed)) {
    throw new Error("Meetup startsAtIso must be a valid ISO-8601 timestamp.");
  }
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms) || ms < MIN_MEETUP_MS || ms > MAX_MEETUP_MS) {
    throw new Error("Meetup date must fall within the active 2026-2027 window.");
  }
  return new Date(ms).toISOString();
}

export function validateSeatsTotal(n: number): number {
  if (!Number.isInteger(n) || n < 2 || n > 30) {
    throw new Error("Meetup seatsTotal must be an integer between 2 and 30.");
  }
  return n;
}

export function validateVenueIds(
  ids: string[],
  maxCount = 100,
  allowEmpty = false
): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const id of ids) {
    const t = id.trim().slice(0, 80);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    clean.push(t);
    if (clean.length >= maxCount) break;
  }
  if (!allowEmpty && clean.length === 0) {
    throw new Error("Please select at least one venue.");
  }
  return clean;
}

const RESEND_DOMAIN_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function generateNumericOtp(length = 8): string {
  if (!Number.isInteger(length) || length < 6 || length > 12) {
    throw new Error("OTP length must be between 6 and 12 digits.");
  }
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error("Secure random generator is unavailable.");
  }
  const maxUnbiased = Math.floor(0x100000000 / 10) * 10;
  const buf = new Uint32Array(length);
  let digits = "";
  while (digits.length < length) {
    cryptoObj.getRandomValues(buf);
    for (let i = 0; i < buf.length && digits.length < length; i += 1) {
      if (buf[i] < maxUnbiased) {
        digits += String(buf[i] % 10);
      }
    }
  }
  return digits;
}

export function resolveResendFromAddress(rawDomain?: string | null): string {
  const cleaned = String(rawDomain ?? "").trim().toLowerCase();
  const domain =
    cleaned && cleaned.length <= 253 && RESEND_DOMAIN_RE.test(cleaned)
      ? cleaned
      : "wheresgood.food";
  return `wheresgood.food <auth@${domain}>`;
}

export function escapeHtmlBasic(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function normalizeOtpCode(raw: unknown): string {
  const cleaned = String(raw ?? "").replace(/\s+/g, "");
  if (!/^\d{8}$/.test(cleaned)) {
    throw new ConvexError("Please enter the 8-digit code from your email.");
  }
  return cleaned;
}

export function isValidResendApiKey(raw: unknown): boolean {
  return (
    typeof raw === "string" &&
    !/[\r\n]/.test(raw) &&
    raw.trim().length > 0
  );
}

export async function verifyCredentialsSafely(
  retrieveFn: () => Promise<unknown>
): Promise<boolean> {
  try {
    const retrieved = await retrieveFn();
    return retrieved !== null;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message === "InvalidSecret" || err.message === "InvalidAccountId")
    ) {
      return false;
    }
    if (
      err instanceof Error &&
      (err.message === "TooManyFailedAttempts" ||
        /too many failed attempts/i.test(err.message))
    ) {
      throw new ConvexError("TooManyFailedAttempts");
    }
    throw err;
  }
}

const ALLOWED_PASSWORD_FLOWS = new Set<string>([
  "signIn",
  "signUp",
  "email-verification",
  "reset",
  "reset-verification"
]);

/**
 * Enforce strict per-flow parameter allowlists and strip unexpected keys
 * (such as `redirectTo`, `phone`, or `verifier`) before delegating to Password.
 */
export function sanitizePasswordFlowParams(
  rawParams: Record<string, unknown>,
  email: string
): Record<string, unknown> {
  const flow = rawParams?.flow;
  if (typeof flow !== "string" || !ALLOWED_PASSWORD_FLOWS.has(flow)) {
    throw new ConvexError("Invalid auth flow");
  }
  if (flow === "signIn") {
    if (rawParams.code !== undefined) {
      throw new ConvexError("Invalid code");
    }
    return {
      flow: "signIn",
      email,
      ...(rawParams.password !== undefined
        ? { password: rawParams.password }
        : {})
    };
  }
  if (flow === "signUp") {
    if (rawParams.code !== undefined) {
      throw new ConvexError("Invalid code");
    }
    return {
      flow: "signUp",
      email,
      ...(rawParams.password !== undefined
        ? { password: rawParams.password }
        : {}),
      ...(typeof rawParams.name === "string" ? { name: rawParams.name } : {})
    };
  }
  if (flow === "email-verification") {
    if (typeof rawParams.code !== "string") {
      throw new ConvexError("Could not verify code");
    }
    const cleanedCode = rawParams.code.replace(/\s+/g, "");
    if (!/^\d{8}$/.test(cleanedCode)) {
      throw new ConvexError("Could not verify code");
    }
    return {
      flow: "email-verification",
      email,
      code: cleanedCode
    };
  }
  if (flow === "reset") {
    return {
      flow: "reset",
      email
    };
  }
  if (typeof rawParams.code !== "string") {
    throw new ConvexError("Could not verify code");
  }
  const cleanedCode = rawParams.code.replace(/\s+/g, "");
  if (!/^\d{8}$/.test(cleanedCode)) {
    throw new ConvexError("Could not verify code");
  }
  return {
    flow: "reset-verification",
    email,
    code: cleanedCode,
    ...(rawParams.newPassword !== undefined
      ? { newPassword: rawParams.newPassword }
      : {})
  };
}

export interface PasswordAuthorizeProviderLike<TAuthorize> {
  authorize: TAuthorize;
  options?: { authorize?: TAuthorize } & Record<string, unknown>;
}

/**
 * Wrap a `@convex-dev/auth` Credentials/Password provider while ensuring the
 * wrapped `authorize` handler survives `providerDefaults` (`merge(provider, provider.options)`)
 * and delegates to the inner `options.authorize` implementation rather than the
 * outer `async () => null` placeholder.
 */
export function wrapPasswordAuthorize<
  TAuthorize extends (...args: never[]) => unknown,
  TProvider extends PasswordAuthorizeProviderLike<TAuthorize>
>(
  baseProvider: TProvider,
  wrap: (realAuthorize: TAuthorize) => TAuthorize
): TProvider {
  const realAuthorize =
    baseProvider.options && typeof baseProvider.options.authorize === "function"
      ? baseProvider.options.authorize
      : baseProvider.authorize;
  const wrappedAuthorize = wrap(realAuthorize);
  if (baseProvider.options && typeof baseProvider.options === "object") {
    return {
      ...baseProvider,
      authorize: wrappedAuthorize,
      options: {
        ...baseProvider.options,
        authorize: wrappedAuthorize
      }
    };
  }
  return {
    ...baseProvider,
    authorize: wrappedAuthorize
  };
}

/**
 * Enforce per-recipient and global OTP rate limits, parameter allowlists,
 * credential verification prior to quota/code mutation, and uniform wire error
 * handling before delegating password flows to Password `authorize`.
 */
export function wrapUniformResetAuthorize<
  TProvider extends {
    authorize: (params: Record<string, any>, ctx: any) => Promise<any>;
    options?: Record<string, any>;
  }
>(
  baseProvider: TProvider,
  deps: {
    consumeRateLimit: (
      email: string,
      purpose: "verify" | "reset",
      ctx: Parameters<TProvider["authorize"]>[1]
    ) => Promise<{ allowed: boolean; retryAfterSec: number }>;
    consumeGlobalRateLimit?: (
      email: string,
      purpose: "verify" | "reset",
      ctx: Parameters<TProvider["authorize"]>[1]
    ) => Promise<{ allowed: boolean; retryAfterSec: number }>;
    consumeBothRateLimit?: (
      email: string,
      purpose: "verify" | "reset",
      ctx: Parameters<TProvider["authorize"]>[1]
    ) => Promise<{ allowed: boolean; retryAfterSec: number }>;
    inspectAccount?: (
      email: string,
      ctx: Parameters<TProvider["authorize"]>[1]
    ) => Promise<{ accountExists: boolean; emailVerified: boolean }>;
    verifyPasswordCredentials?: (
      email: string,
      secret: string,
      ctx: Parameters<TProvider["authorize"]>[1]
    ) => Promise<boolean>;
    isResendConfigured?: () => boolean;
    validatePassword?: (password: unknown) => void;
    preCheckedResetCtx: WeakSet<object>;
    preCheckedVerifyCtx: WeakSet<object>;
    unknownEmailPaddingMs?: number;
  }
): TProvider {
  const paddingMs = deps.unknownEmailPaddingMs ?? 250;
  const padRemaining = async (startedAt: number) => {
    const remainingMs = paddingMs - (Date.now() - startedAt);
    if (remainingMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, remainingMs));
    }
  };
  type AuthorizeFn = TProvider["authorize"];
  type Ctx = Parameters<AuthorizeFn>[1];
  return wrapPasswordAuthorize<AuthorizeFn, TProvider>(
    baseProvider,
    (realAuthorize) => {
      return (async (
        rawParams: Record<string, any>,
        ctx: Ctx
      ) => {
        const raw =
          rawParams && typeof rawParams === "object" ? rawParams : {};
        const email = validateEmail(raw.email);
        const safeParams = sanitizePasswordFlowParams(raw, email);
        const flow = safeParams.flow;
        const startedAt = Date.now();

        if (flow === "email-verification") {
          if (deps.inspectAccount) {
            const acct = await deps.inspectAccount(email, ctx);
            if (!acct.accountExists || acct.emailVerified) {
              await padRemaining(startedAt);
              throw new ConvexError("Could not verify code");
            }
          }
          try {
            const res = await realAuthorize(safeParams, ctx);
            if (res === null) {
              await padRemaining(startedAt);
              throw new ConvexError("Could not verify code");
            }
            return res;
          } catch (err) {
            if (
              err instanceof Error &&
              (/InvalidAccountId/i.test(err.message) ||
                err.message === "Invalid code" ||
                err.message === "Could not verify code")
            ) {
              await padRemaining(startedAt);
              throw new ConvexError("Could not verify code");
            }
            throw err;
          }
        }

        if (flow === "reset-verification") {
          deps.validatePassword?.(safeParams.newPassword);
          if (deps.inspectAccount) {
            const acct = await deps.inspectAccount(email, ctx);
            if (!acct.accountExists) {
              await padRemaining(startedAt);
              throw new ConvexError("Could not verify code");
            }
          }
          try {
            return await realAuthorize(safeParams, ctx);
          } catch (err) {
            if (
              err instanceof Error &&
              (/InvalidAccountId/i.test(err.message) ||
                err.message === "Invalid code" ||
                err.message === "Could not verify code")
            ) {
              await padRemaining(startedAt);
              throw new ConvexError("Could not verify code");
            }
            throw err;
          }
        }

        if (flow === "reset") {
          const rl = await deps.consumeRateLimit(email, "reset", ctx);
          if (!rl.allowed) {
            throw new ConvexError(
              `Please wait ${rl.retryAfterSec}s before requesting another code.`
            );
          }
          if (deps.inspectAccount) {
            const acct = await deps.inspectAccount(email, ctx);
            if (!acct.accountExists) {
              await padRemaining(startedAt);
              return null;
            }
          }
          if (deps.isResendConfigured && !deps.isResendConfigured()) {
            console.warn("[auth-email] reset OTP suppressed: not_configured");
            await padRemaining(startedAt);
            return null;
          }
          if (deps.consumeGlobalRateLimit) {
            const globalRl = await deps.consumeGlobalRateLimit(
              email,
              "reset",
              ctx
            );
            if (!globalRl.allowed) {
              console.warn(
                "[auth-email-rl] global cap reached; suppressing uniform send:",
                "reset"
              );
              await padRemaining(startedAt);
              return null;
            }
          }
          if (ctx && typeof ctx === "object") {
            deps.preCheckedResetCtx.add(ctx);
          }
          try {
            const res = await realAuthorize(safeParams, ctx);
            await padRemaining(startedAt);
            return res;
          } catch (err) {
            if (
              err instanceof Error &&
              (/InvalidAccountId/i.test(err.message) ||
                /Missing environment variable/i.test(err.message) ||
                /Unable to send verification email|Email delivery is temporarily unavailable/i.test(
                  err.message
                ))
            ) {
              console.warn(
                "[auth-email] reset OTP suppressed:",
                /InvalidAccountId/i.test(err.message)
                  ? "account_missing"
                  : /Missing environment variable/i.test(err.message)
                    ? "config_error"
                    : "delivery_failed"
              );
              await padRemaining(startedAt);
              return null;
            }
            throw err;
          } finally {
            if (ctx && typeof ctx === "object") {
              deps.preCheckedResetCtx.delete(ctx);
            }
          }
        }

        if (flow === "signIn") {
          if (deps.inspectAccount) {
            if (typeof safeParams.password !== "string") {
              throw new ConvexError("Invalid credentials");
            }
            const acct = await deps.inspectAccount(email, ctx);
            if (!acct.accountExists) {
              throw new ConvexError("Invalid credentials");
            }
            if (!acct.emailVerified) {
              if (deps.verifyPasswordCredentials) {
                const ok = await deps.verifyPasswordCredentials(
                  email,
                  safeParams.password,
                  ctx
                );
                if (!ok) {
                  throw new ConvexError("Invalid credentials");
                }
              }
              if (deps.isResendConfigured && !deps.isResendConfigured()) {
                throw new ConvexError(
                  "Email delivery is temporarily unavailable. Please try again shortly."
                );
              }
              const rl = deps.consumeBothRateLimit
                ? await deps.consumeBothRateLimit(email, "verify", ctx)
                : await deps.consumeRateLimit(email, "verify", ctx);
              if (!rl.allowed) {
                throw new ConvexError(
                  `Please wait ${rl.retryAfterSec}s before requesting another code.`
                );
              }
              if (ctx && typeof ctx === "object") {
                deps.preCheckedVerifyCtx.add(ctx);
              }
              try {
                return await realAuthorize(safeParams, ctx);
              } catch (err) {
                if (
                  err instanceof Error &&
                  (err.message === "TooManyFailedAttempts" ||
                    /too many failed attempts/i.test(err.message))
                ) {
                  throw new ConvexError("TooManyFailedAttempts");
                }
                if (
                  err instanceof Error &&
                  (err.message === "InvalidSecret" ||
                    err.message === "InvalidAccountId")
                ) {
                  throw new ConvexError("Invalid credentials");
                }
                throw err;
              } finally {
                if (ctx && typeof ctx === "object") {
                  deps.preCheckedVerifyCtx.delete(ctx);
                }
              }
            }
            try {
              return await realAuthorize(safeParams, ctx);
            } catch (err) {
              if (
                err instanceof Error &&
                (err.message === "TooManyFailedAttempts" ||
                  /too many failed attempts/i.test(err.message))
              ) {
                throw new ConvexError("TooManyFailedAttempts");
              }
              if (
                err instanceof Error &&
                (err.message === "InvalidSecret" ||
                  err.message === "InvalidAccountId")
              ) {
                throw new ConvexError("Invalid credentials");
              }
              throw err;
            }
          }
          return await realAuthorize(safeParams, ctx);
        }

        // flow === "signUp"
        deps.validatePassword?.(safeParams.password);
        if (deps.inspectAccount) {
          const acct = await deps.inspectAccount(email, ctx);
          if (acct.accountExists && acct.emailVerified) {
            try {
              return await realAuthorize(safeParams, ctx);
            } catch (err) {
              if (
                err instanceof Error &&
                (err.message === "TooManyFailedAttempts" ||
                  /too many failed attempts/i.test(err.message))
              ) {
                throw new ConvexError("TooManyFailedAttempts");
              }
              if (
                err instanceof Error &&
                (/already exists/i.test(err.message) ||
                  err.message === "InvalidSecret" ||
                  err.message === "InvalidAccountId")
              ) {
                throw new ConvexError("Account already exists");
              }
              throw err;
            }
          }
          if (acct.accountExists && !acct.emailVerified) {
            if (
              typeof safeParams.password !== "string" ||
              (deps.verifyPasswordCredentials &&
                !(await deps.verifyPasswordCredentials(
                  email,
                  safeParams.password,
                  ctx
                )))
            ) {
              throw new ConvexError("Account already exists");
            }
          }
          if (deps.isResendConfigured && !deps.isResendConfigured()) {
            throw new ConvexError(
              "Email delivery is temporarily unavailable. Please try again shortly."
            );
          }
          const rl = deps.consumeBothRateLimit
            ? await deps.consumeBothRateLimit(email, "verify", ctx)
            : await deps.consumeRateLimit(email, "verify", ctx);
          if (!rl.allowed) {
            throw new ConvexError(
              `Please wait ${rl.retryAfterSec}s before requesting another code.`
            );
          }
          if (ctx && typeof ctx === "object") {
            deps.preCheckedVerifyCtx.add(ctx);
          }
          try {
            return await realAuthorize(safeParams, ctx);
          } catch (err) {
            if (
              err instanceof Error &&
              (err.message === "TooManyFailedAttempts" ||
                /too many failed attempts/i.test(err.message))
            ) {
              throw new ConvexError("TooManyFailedAttempts");
            }
            if (err instanceof Error && /already exists/i.test(err.message)) {
              throw new ConvexError("Account already exists");
            }
            throw err;
          } finally {
            if (ctx && typeof ctx === "object") {
              deps.preCheckedVerifyCtx.delete(ctx);
            }
          }
        }
        return await realAuthorize(safeParams, ctx);
      }) as AuthorizeFn;
    }
  );
}

/** Validate and normalize a Google OIDC profile while preserving email_verified. */
export function mapGoogleOAuthProfile(profile: {
  sub?: unknown;
  id?: unknown;
  name?: unknown;
  email?: unknown;
  email_verified?: unknown;
  picture?: unknown;
}): {
  id: string;
  name: string;
  email?: string;
  image?: string;
  emailVerified: boolean;
} {
  const rawId =
    typeof profile.sub === "string" && profile.sub.trim()
      ? profile.sub.trim()
      : "";
  if (!rawId) {
    throw new Error("Google profile is missing a valid account subject.");
  }
  const email =
    typeof profile.email === "string" && profile.email.trim()
      ? validateEmail(profile.email)
      : undefined;
  const emailVerified = Boolean(email) && profile.email_verified === true;
  const rawName =
    typeof profile.name === "string" && profile.name.trim()
      ? profile.name
      : "Member";
  const name = cleanBoundedText(rawName, 80, "Display name", 1);
  let image: string | undefined;
  if (typeof profile.picture === "string" && profile.picture.trim()) {
    try {
      const parsed = new URL(profile.picture.trim());
      if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
        image = parsed.toString().slice(0, 500);
      }
    } catch {
      image = undefined;
    }
  }
  return {
    id: rawId,
    name,
    ...(email ? { email } : {}),
    ...(image ? { image } : {}),
    emailVerified
  };
}

const COMMUNITY_COORDINATE_BOUNDS: Record<
  string,
  { minLat: number; maxLat: number; minLng: number; maxLng: number }
> = {
  sydney: { minLat: -34.25, maxLat: -33.5, minLng: 150.7, maxLng: 151.45 },
  melbourne: { minLat: -38.1, maxLat: -37.55, minLng: 144.65, maxLng: 145.35 },
  tokyo: { minLat: 35.45, maxLat: 35.9, minLng: 139.45, maxLng: 140.0 },
  sf: { minLat: 37.6, maxLat: 37.9, minLng: -122.55, maxLng: -122.3 },
  london: { minLat: 51.3, maxLat: 51.7, minLng: -0.4, maxLng: 0.25 },
  nyc: { minLat: 40.5, maxLat: 40.95, minLng: -74.15, maxLng: -73.7 }
};

/** Validate finite coordinates within the declared community city bounding box. */
export function isValidCommunityCoords(
  city: string,
  lat: number,
  lng: number
): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const bounds = COMMUNITY_COORDINATE_BOUNDS[city.trim().toLowerCase()];
  if (!bounds) return false;
  return (
    lat >= bounds.minLat &&
    lat <= bounds.maxLat &&
    lng >= bounds.minLng &&
    lng <= bounds.maxLng
  );
}

const COMMUNITY_SOURCE_ALLOWLIST = new Set([
  "instagram.com",
  "tiktok.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "youtu.be",
  "reddit.com",
  "google.com",
  "maps.app.goo.gl",
  "goo.gl",
  "yelp.com",
  "broadsheet.com.au",
  "timeout.com",
  "concreteplayground.com",
  "goodfood.com.au",
  "gourmettraveller.com.au",
  "theurbanlist.com",
  "sitchu.com.au",
  "worlds101best.com",
  "worldbeststeaks.com",
  "theworldsbestburgers.com",
  "burgerdudes.se",
  "theworlds100bestcoffeeshops.com",
  "theworlds50best.com",
  "the50.com",
  "smh.com.au",
  "theage.com.au"
]);

const LIST_PLACE_SOURCE_ALLOWLIST = new Set([
  ...COMMUNITY_SOURCE_ALLOWLIST,
  "google.com.au",
  "maps.apple.com",
  "instagr.am",
  "tripadvisor.com",
  "tripadvisor.com.au",
  "foursquare.com",
  "opentable.com",
  "sevenrooms.com",
  "resy.com",
  "tiktokv.com"
]);

const ALLOWED_LIST_PLACE_PLATFORMS = new Set([
  "manual",
  "csv",
  "google_maps",
  "tiktok",
  "instagram",
  "youtube"
] as const);

/** Sanitize imported/custom list place URLs with Google Takeout HTTP->HTTPS upgrade. */
export function sanitizeListPlaceSourceUrl(
  raw: string | undefined | null
): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  let candidate = raw.trim();
  if (/^http:\/\/(?:maps\.google\.com(?:\/|$)|www\.google\.com\/maps(?:\/|$))/i.test(candidate)) {
    candidate = `https://${candidate.slice("http://".length)}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      return undefined;
    }
    const host = parsed.hostname.toLowerCase();
    for (const domain of LIST_PLACE_SOURCE_ALLOWLIST) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        return parsed.toString().slice(0, 350);
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export interface ValidatedCustomPlace {
  id: string;
  name: string;
  neighborhood?: string;
  cuisine?: string;
  address?: string;
  lat?: number;
  lng?: number;
  note?: string;
  sourceUrl?: string;
  sourcePlatform:
    | "manual"
    | "csv"
    | "google_maps"
    | "tiktok"
    | "instagram"
    | "youtube";
}

/** Validate, bound, sanitize, and deduplicate custom/imported places on user lists. */
export function validateCustomPlaces(
  places: unknown,
  maxCount = 150
): ValidatedCustomPlace[] {
  if (places === undefined || places === null) return [];
  if (!Array.isArray(places)) {
    throw new Error("Custom places must be provided as an array.");
  }

  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const clean: ValidatedCustomPlace[] = [];

  for (let i = 0; i < places.length; i += 1) {
    if (clean.length >= maxCount) break;
    const raw = places[i];
    if (!raw || typeof raw !== "object") continue;
    const obj = raw as Record<string, unknown>;

    const name = cleanBoundedText(
      typeof obj.name === "string" ? obj.name : "",
      100,
      "Place name",
      1
    );
    const nameKey = name.toLowerCase();

    const rawId =
      typeof obj.id === "string" && obj.id.trim()
        ? cleanBoundedText(obj.id, 80, "Place id", 1)
        : `custom-${clean.length + 1}-${nameKey.replace(/[^a-z0-9]/g, "").slice(0, 24) || "spot"}`;

    if (seenIds.has(rawId) || seenNames.has(nameKey)) continue;
    seenIds.add(rawId);
    seenNames.add(nameKey);

    const neighborhood =
      typeof obj.neighborhood === "string" && obj.neighborhood.trim()
        ? cleanBoundedText(obj.neighborhood, 60, "Neighborhood", 1)
        : undefined;
    const cuisine =
      typeof obj.cuisine === "string" && obj.cuisine.trim()
        ? cleanBoundedText(obj.cuisine, 50, "Cuisine", 1)
        : undefined;
    const address =
      typeof obj.address === "string" && obj.address.trim()
        ? cleanBoundedText(obj.address, 160, "Address", 1)
        : undefined;
    const note =
      typeof obj.note === "string" && obj.note.trim()
        ? cleanBoundedText(obj.note, 280, "Note", 1)
        : undefined;

    const rawLat = obj.lat;
    const rawLng = obj.lng;
    const validCoords =
      typeof rawLat === "number" &&
      typeof rawLng === "number" &&
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLng) &&
      rawLat >= -90 &&
      rawLat <= 90 &&
      rawLng >= -180 &&
      rawLng <= 180 &&
      !(rawLat === 0 && rawLng === 0);

    const sourceUrl =
      typeof obj.sourceUrl === "string"
        ? sanitizeListPlaceSourceUrl(obj.sourceUrl)
        : undefined;

    const rawPlatform =
      typeof obj.sourcePlatform === "string" ? obj.sourcePlatform.trim() : "";
    const sourcePlatform = ALLOWED_LIST_PLACE_PLATFORMS.has(
      rawPlatform as ValidatedCustomPlace["sourcePlatform"]
    )
      ? (rawPlatform as ValidatedCustomPlace["sourcePlatform"])
      : "manual";

    clean.push({
      id: rawId,
      name,
      ...(neighborhood ? { neighborhood } : {}),
      ...(cuisine ? { cuisine } : {}),
      ...(address ? { address } : {}),
      ...(validCoords ? { lat: rawLat, lng: rawLng } : {}),
      ...(note ? { note } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
      sourcePlatform
    });
  }

  return clean;
}

/** Restrict community venue links to HTTPS, credential-free, allowlisted hosts. */
export function sanitizeCommunitySourceUrl(
  raw: string | undefined | null
): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      return undefined;
    }
    const host = parsed.hostname.toLowerCase();
    for (const domain of COMMUNITY_SOURCE_ALLOWLIST) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        return parsed.toString().slice(0, 300);
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** Normalize and validate Instagram handles (alphanumeric, underscores, interior dots). */
export function cleanInstagramHandle(
  raw: string | undefined | null
): string | undefined {
  if (!raw) return undefined;
  const stripped = raw.trim().replace(/^@+/, "");
  if (!stripped) return undefined;
  if (
    stripped.length > 30 ||
    stripped.includes("..") ||
    !/^[A-Za-z0-9_](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9_])?$/.test(stripped)
  ) {
    throw new Error("Instagram handle contains invalid characters.");
  }
  return stripped;
}

export const KNOWN_SEED_LISTS: Record<
  string,
  { title: string; spotCount: number }
> = {
  "seed-icc-walk": {
    title: "Skip Darling Harbour Tourist Traps (<15m walk from ICC)",
    spotCount: 5
  },
  "seed-steak-jazz": {
    title: "Sydney Basement Steakhouses & Late-Night Jazz",
    spotCount: 5
  },
  "seed-slugell-local-sydney": {
    title: "Natalie's Local's Guide to Sydney (Beaches, Ocean Pools & Walks)",
    spotCount: 14
  },
  "seed-melb-laneways": {
    title: "Melbourne CBD Laneway Icons (Coffee, Boat Noodles & Wine)",
    spotCount: 5
  },
  "seed-melb-fitzroy-crawl": {
    title: "Fitzroy & Collingwood Morning-to-Midnight Crawl",
    spotCount: 5
  },
  "seed-sydney-worlds-best-burgers": {
    title: "World's Best Burgers · Sydney & Broadsheet Icons",
    spotCount: 6
  },
  "seed-melb-worlds-best-burgers": {
    title: "World's Best Burgers · Melbourne & Broadsheet Picks",
    spotCount: 5
  }
};

export const KNOWN_SEED_LIST_KEYS = new Set<string>(
  Object.keys(KNOWN_SEED_LISTS)
);

export const ALLOWED_LIST_EXPORT_FORMATS = new Set([
  "kml",
  "csv",
  "google_maps_route",
  "google_maps_links"
] as const);

export type ListExportFormatValue =
  | "kml"
  | "csv"
  | "google_maps_route"
  | "google_maps_links";

export function validateListExportFormat(raw: string): ListExportFormatValue {
  const cleaned = raw.trim();
  if (!ALLOWED_LIST_EXPORT_FORMATS.has(cleaned as ListExportFormatValue)) {
    throw new Error("Unsupported list export format.");
  }
  return cleaned as ListExportFormatValue;
}

export function sanitizeClientExportKey(
  raw: string | undefined | null
): string {
  if (!raw) return "global";
  const cleaned = raw.trim();
  if (!/^[A-Za-z0-9_-]{8,48}$/.test(cleaned)) {
    return "global";
  }
  return cleaned;
}

export const MAX_REVIEW_PHOTO_BYTES = 2_500_000;

export const ALLOWED_REVIEW_PHOTO_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

export function validateReviewVenueId(raw: string): string {
  const cleaned = cleanBoundedText(raw, 80, "venueId", 1);
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,79}$/u.test(cleaned)) {
    throw new Error("Invalid venueId format.");
  }
  return cleaned;
}

export interface ValidatedListAttachedVideo {
  venueId?: string;
  placeName: string;
  platform: "tiktok" | "instagram" | "youtube";
  externalId: string;
  url: string;
  embedUrl: string;
  author?: string;
  caption?: string;
  thumbnailUrl?: string;
}

/** Validate, canonicalize, bound, and deduplicate social/video clips attached to user lists. */
export function validateListAttachedVideos(
  rawVideos: unknown,
  maxCount = 60
): ValidatedListAttachedVideo[] {
  if (rawVideos === undefined || rawVideos === null) return [];
  if (!Array.isArray(rawVideos)) {
    throw new Error("Attached videos must be provided as an array.");
  }

  const seen = new Set<string>();
  const clean: ValidatedListAttachedVideo[] = [];

  for (const item of rawVideos) {
    if (clean.length >= maxCount) break;
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    const rawPlatform =
      typeof obj.platform === "string" ? obj.platform.trim() : "";
    if (
      rawPlatform !== "tiktok" &&
      rawPlatform !== "instagram" &&
      rawPlatform !== "youtube"
    ) {
      throw new Error("Unsupported attached video platform.");
    }

    const mediaType =
      rawPlatform === "tiktok"
        ? "tiktok_video"
        : rawPlatform === "instagram"
          ? "instagram_reel"
          : "youtube_video";

    const rawExternalId =
      typeof obj.externalId === "string" ? obj.externalId : "";
    const rawThumb =
      typeof obj.thumbnailUrl === "string" ? obj.thumbnailUrl : undefined;
    const canonical = buildCanonicalVenueMedia(
      mediaType,
      rawExternalId,
      rawThumb
    );

    const dedupeKey = `${rawPlatform}:${canonical.externalId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const placeName = cleanBoundedText(
      typeof obj.placeName === "string" ? obj.placeName : "",
      100,
      "Place name",
      1
    );
    const venueId =
      typeof obj.venueId === "string" && obj.venueId.trim()
        ? cleanBoundedText(obj.venueId, 80, "venueId", 1)
        : undefined;
    const author =
      typeof obj.author === "string" && obj.author.trim()
        ? cleanBoundedText(obj.author, 80, "Author", 1)
        : undefined;
    const caption =
      typeof obj.caption === "string" && obj.caption.trim()
        ? cleanBoundedText(obj.caption, 240, "Caption", 1)
        : undefined;

    const canonicalUrl =
      rawPlatform === "youtube" &&
      typeof obj.url === "string" &&
      obj.url.includes("/shorts/")
        ? `https://www.youtube.com/shorts/${canonical.externalId}`
        : canonical.url;

    clean.push({
      ...(venueId ? { venueId } : {}),
      placeName,
      platform: rawPlatform,
      externalId: canonical.externalId,
      url: canonicalUrl,
      embedUrl: canonical.embedUrl,
      ...(author ? { author } : {}),
      ...(caption ? { caption } : {}),
      ...(canonical.thumbnailUrl ? { thumbnailUrl: canonical.thumbnailUrl } : {})
    });
  }

  return clean;
}

export function validateReviewRating(raw: number): number {
  if (!Number.isInteger(raw) || raw < 1 || raw > 5) {
    throw new Error("Rating must be a whole number between 1 and 5.");
  }
  return raw;
}

export function validateReviewPhotoMetadata(
  meta: { contentType?: string | null; size?: number | null } | null
): void {
  if (!meta) {
    throw new Error("Uploaded photo could not be found in storage.");
  }
  const contentType = (meta.contentType || "").trim().toLowerCase();
  if (!ALLOWED_REVIEW_PHOTO_MIME_TYPES.has(contentType)) {
    throw new Error("Review photos must be JPEG, PNG, or WebP images.");
  }
  if (
    typeof meta.size !== "number" ||
    !Number.isFinite(meta.size) ||
    meta.size <= 0 ||
    meta.size > MAX_REVIEW_PHOTO_BYTES
  ) {
    throw new Error("Review photo must be non-empty and under 2.5 MB.");
  }
}

export function validateCompanions(raw: string[] | undefined): string[] {
  if (!raw || raw.length === 0) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    const collapsed = String(item ?? "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!collapsed) continue;
    const bounded = cleanBoundedText(collapsed, 48, "Companion name", 1);
    const key = bounded.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(bounded);
    if (clean.length >= 12) break;
  }
  return clean;
}

export function validateDistanceMeters(
  raw: number | undefined
): number | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || raw > 50_000) {
    throw new Error("Distance must be between 0 and 50,000 meters.");
  }
  return Math.round(raw);
}

export function validateDishes(raw: string[] | undefined): string[] {
  if (!raw || raw.length === 0) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    const collapsed = String(item ?? "")
      .replace(/[\r\n\t<>]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!collapsed) continue;
    const bounded = cleanBoundedText(collapsed, 40, "Dish name", 1);
    const key = bounded.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(bounded);
    if (clean.length >= 8) break;
  }
  return clean;
}

export function validateWaitTier(
  raw: string | undefined
): "no_wait" | "wait_15" | "wait_30_plus" | undefined {
  if (raw === undefined) return undefined;
  if (raw === "no_wait" || raw === "wait_15" || raw === "wait_30_plus") {
    return raw;
  }
  throw new Error("Wait tier must be no_wait, wait_15, or wait_30_plus.");
}

const PUSH_KEY_B64U_RE = /^[A-Za-z0-9_-]{12,256}=*$/;

export function validatePushSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): { endpoint: string; p256dh: string; auth: string } {
  const rawEndpoint = String(input?.endpoint ?? "").trim();
  if (!rawEndpoint || rawEndpoint.length > 512) {
    throw new Error("Invalid push subscription endpoint length.");
  }
  let parsed: URL;
  try {
    parsed = new URL(rawEndpoint);
  } catch {
    throw new Error("Invalid push subscription endpoint URL.");
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new Error("Push endpoint must use HTTPS without credentials.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.startsWith("[") ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
    host.includes(":")
  ) {
    throw new Error("Push endpoint host must be a public HTTPS hostname.");
  }

  const p256dh = String(input?.p256dh ?? "").trim();
  const auth = String(input?.auth ?? "").trim();
  if (p256dh.length < 20 || !PUSH_KEY_B64U_RE.test(p256dh)) {
    throw new Error("Invalid push subscription p256dh key.");
  }
  if (!PUSH_KEY_B64U_RE.test(auth)) {
    throw new Error("Invalid push subscription auth key.");
  }
  return {
    endpoint: parsed.toString(),
    p256dh,
    auth
  };
}

export const NEURIPS_RESEARCH_TRACKS = [
  "Any / Open",
  "RL & Agents",
  "LLM Safety & Alignment",
  "Multimodal & Vision",
  "AI Systems & Infra",
  "Theory & Optimization",
  "Founders & Applied AI",
  "Bio & Science AI"
] as const;

const RESEARCH_TRACK_SET = new Set<string>(NEURIPS_RESEARCH_TRACKS);

export function validateResearchTrack(
  raw: string | undefined | null
): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return undefined;
  if (RESEARCH_TRACK_SET.has(trimmed)) return trimmed;
  return undefined;
}

function isDisallowedProfileHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (
    !h ||
    !h.includes(".") ||
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return true;
  }
  const clean = h.startsWith("[") && h.endsWith("]") ? h.slice(1, -1) : h;
  if (clean.includes(":")) return true; // Disallow literal IPv6 hosts in profile URLs
  const ipv4 = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return true;
    }
  }
  return false;
}

export function sanitizePublicProfileUrl(
  raw: string | undefined | null
): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 250) return undefined;
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== "http" && scheme !== "https") return undefined;
  } else if (!trimmed.includes(".") || /\s/.test(trimmed)) {
    return undefined;
  }
  try {
    const parsed = new URL(schemeMatch ? trimmed : `https://${trimmed}`);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.username ||
      parsed.password ||
      isDisallowedProfileHost(parsed.hostname)
    ) {
      return undefined;
    }
    const out = parsed.toString();
    return out.length <= 250 ? out : undefined;
  } catch {
    return undefined;
  }
}

export function sanitizeProfileSocials(
  raw:
    | {
        affiliation?: string;
        researchTrack?: string;
        xHandle?: string;
        scholarUrl?: string;
        githubUrl?: string;
        linkedinUrl?: string;
        websiteUrl?: string;
      }
    | undefined
    | null
):
  | {
      affiliation?: string;
      researchTrack?: string;
      xHandle?: string;
      scholarUrl?: string;
      githubUrl?: string;
      linkedinUrl?: string;
      websiteUrl?: string;
    }
  | undefined {
  if (!raw || typeof raw !== "object") return undefined;

  const affiliationRaw = String(raw.affiliation ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  const affiliation = affiliationRaw ? affiliationRaw.slice(0, 80) : undefined;
  const researchTrack = validateResearchTrack(raw.researchTrack);

  let xHandle: string | undefined;
  if (raw.xHandle) {
    let cand = String(raw.xHandle).trim();
    if (/^(https?:\/\/)?(www\.)?(x\.com|twitter\.com)\//i.test(cand)) {
      const safe = sanitizePublicProfileUrl(cand);
      cand = safe ? new URL(safe).pathname.split("/").filter(Boolean)[0] || "" : "";
    }
    const stripped = cand.replace(/^@+/, "");
    if (/^[A-Za-z0-9_]{1,20}$/.test(stripped)) {
      xHandle = `@${stripped}`;
    }
  }

  let githubUrl: string | undefined;
  if (raw.githubUrl) {
    const ghTrim = String(raw.githubUrl).trim();
    const bare = ghTrim.match(/^@?([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)$/);
    if (bare) {
      githubUrl = `https://github.com/${bare[1]}`;
    } else {
      const safe = sanitizePublicProfileUrl(ghTrim);
      if (safe) {
        const host = new URL(safe).hostname.toLowerCase();
        if (host === "github.com" || host.endsWith(".github.com")) {
          githubUrl = safe;
        }
      }
    }
  }

  let linkedinUrl: string | undefined;
  if (raw.linkedinUrl) {
    const liTrim = String(raw.linkedinUrl).trim();
    const slug = liTrim.match(
      /^(?:\/?(?:in|company)\/)?@?([A-Za-z0-9_-]{2,100})\/?$/
    );
    if (slug && !liTrim.includes(".")) {
      const prefix = liTrim.replace(/^\/+/, "").startsWith("company/")
        ? "company"
        : "in";
      linkedinUrl = `https://www.linkedin.com/${prefix}/${slug[1]}`;
    } else {
      const safe = sanitizePublicProfileUrl(liTrim);
      if (safe) {
        const host = new URL(safe).hostname.toLowerCase();
        if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
          linkedinUrl = safe;
        }
      }
    }
  }

  const scholarUrl = sanitizePublicProfileUrl(raw.scholarUrl);
  const websiteUrl = sanitizePublicProfileUrl(raw.websiteUrl);

  const out: {
    affiliation?: string;
    researchTrack?: string;
    xHandle?: string;
    scholarUrl?: string;
    githubUrl?: string;
    linkedinUrl?: string;
    websiteUrl?: string;
  } = {};
  if (affiliation) out.affiliation = affiliation;
  if (researchTrack) out.researchTrack = researchTrack;
  if (xHandle) out.xHandle = xHandle;
  if (scholarUrl) out.scholarUrl = scholarUrl;
  if (githubUrl) out.githubUrl = githubUrl;
  if (linkedinUrl) out.linkedinUrl = linkedinUrl;
  if (websiteUrl) out.websiteUrl = websiteUrl;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Custom Convex Auth `createOrUpdateUser` callback helper that strictly isolates
 * accounts across providers (matching `allowDangerousEmailAccountLinking: false`)
 * so unverified credentials sign-ups can never link to or overwrite an existing
 * verified OAuth user's profile or attach unverified credentials to that userId.
 */
export async function createOrUpdateIsolatedUser<TUserId extends string>(
  ctx: {
    db: {
      get?: (id: TUserId) => Promise<Record<string, unknown> | null>;
      patch: (id: TUserId, value: Record<string, unknown>) => Promise<void>;
      insert: (
        table: "users",
        value: Record<string, unknown>
      ) => Promise<string>;
    };
  },
  args: {
    existingUserId: TUserId | null;
    type: "oauth" | "credentials" | "email" | "phone" | "verification";
    profile: Record<string, unknown> & {
      email?: string;
      phone?: string;
      emailVerified?: boolean;
      phoneVerified?: boolean;
    };
  }
): Promise<TUserId> {
  const {
    emailVerified: rawEmailVerified,
    phoneVerified: rawPhoneVerified,
    ...restProfile
  } = args.profile;

  if (
    (args.type === "email" || args.type === "verification") &&
    args.existingUserId === null
  ) {
    throw new Error("InvalidAccountId");
  }
  if (args.type === "email" && args.existingUserId !== null) {
    return args.existingUserId;
  }

  const emailVerified =
    args.type !== "credentials" && rawEmailVerified === true;
  const phoneVerified =
    args.type !== "credentials" && rawPhoneVerified === true;

  const cleanProfile = Object.fromEntries(
    Object.entries(restProfile).filter(
      ([key, value]) => key !== "id" && value !== undefined
    )
  );

  const userData: Record<string, unknown> = {
    ...cleanProfile,
    ...(emailVerified ? { emailVerificationTime: Date.now() } : {}),
    ...(phoneVerified ? { phoneVerificationTime: Date.now() } : {})
  };

  if (args.existingUserId !== null) {
    const patchData: Record<string, unknown> = { ...userData };
    const emailFieldPresent = "email" in cleanProfile;
    const phoneFieldPresent = "phone" in cleanProfile;

    if (
      args.type === "oauth" &&
      !emailVerified &&
      (emailFieldPresent || rawEmailVerified === false)
    ) {
      patchData.emailVerificationTime = undefined;
    } else if (
      args.type === "credentials" &&
      typeof cleanProfile.email === "string" &&
      ctx.db.get
    ) {
      const existing = await ctx.db.get(args.existingUserId);
      if (existing && existing.email !== cleanProfile.email) {
        patchData.emailVerificationTime = undefined;
      }
    }

    if (
      args.type === "oauth" &&
      !phoneVerified &&
      (phoneFieldPresent || rawPhoneVerified === false)
    ) {
      patchData.phoneVerificationTime = undefined;
    } else if (
      args.type === "credentials" &&
      typeof cleanProfile.phone === "string" &&
      ctx.db.get
    ) {
      const existing = await ctx.db.get(args.existingUserId);
      if (existing && existing.phone !== cleanProfile.phone) {
        patchData.phoneVerificationTime = undefined;
      }
    }

    await ctx.db.patch(args.existingUserId, patchData);
    return args.existingUserId;
  }

  return (await ctx.db.insert("users", userData)) as TUserId;
}

const ADJACENT_SYDNEY_AREAS: Record<string, string[]> = {
  "Darling Harbour / ICC Sydney": [
    "Haymarket / Chinatown / Ultimo",
    "CBD / Barangaroo / Circular Quay",
    "Pyrmont / Glebe"
  ],
  "CBD / Barangaroo / Circular Quay": [
    "Darling Harbour / ICC Sydney",
    "Haymarket / Chinatown / Ultimo",
    "Surry Hills / Darlinghurst",
    "Pyrmont / Glebe"
  ],
  "Haymarket / Chinatown / Ultimo": [
    "Darling Harbour / ICC Sydney",
    "CBD / Barangaroo / Circular Quay",
    "Surry Hills / Darlinghurst",
    "Pyrmont / Glebe"
  ],
  "Surry Hills / Darlinghurst": [
    "CBD / Barangaroo / Circular Quay",
    "Haymarket / Chinatown / Ultimo",
    "Newtown / Marrickville / Inner West"
  ],
  "Pyrmont / Glebe": [
    "Darling Harbour / ICC Sydney",
    "Haymarket / Chinatown / Ultimo",
    "CBD / Barangaroo / Circular Quay",
    "Newtown / Marrickville / Inner West"
  ],
  "Newtown / Marrickville / Inner West": [
    "Pyrmont / Glebe",
    "Surry Hills / Darlinghurst"
  ],
  "Bondi / Coogee / Eastern Suburbs": ["Surry Hills / Darlinghurst"]
};

const COMPLEMENTARY_VIBE_PAIRS = new Set<string>([
  "Casual research chat (no pitch decks)::Solo traveller friendly table",
  "Casual research chat (no pitch decks)::Founders, AI infra & engineering",
  "Casual research chat (no pitch decks)::Quiet 1-on-1 specialty coffee",
  "Foodie deep-dive (split the best dishes)::Post-poster late-night bite & drinks",
  "Foodie deep-dive (split the best dishes)::Solo traveller friendly table",
  "Post-poster late-night bite & drinks::Solo traveller friendly table"
]);

function budgetTierRank(tier: string | undefined): number {
  const cleaned = (tier || "$$").trim();
  if (cleaned === "$") return 1;
  if (cleaned === "$$") return 2;
  if (cleaned === "$$$") return 3;
  return 2;
}

export interface TableDropCandidateLike {
  _id: string;
  timeWindow: string;
  area: string;
  lookingFor: string;
  preferredCuisines: string[];
  groupSize: number;
  budgetTier: "$" | "$$" | "$$$";
  dietary: string;
  firstTableOptIn: boolean;
  researchTrack?: string;
}

export interface TableConfirmationRecord {
  profileId: string;
  status: "pending" | "confirmed" | "declined";
  updatedAt: number;
}

export interface TableChatMessageRecord {
  id: string;
  authorName: string;
  authorHandle: string;
  text: string;
  createdAt: number;
}

export interface TableMatchRowLike<TUserId extends string = string> {
  matchKey: string;
  timeWindow: string;
  venueId?: string;
  captainHandle?: string;
  captainUserId?: TUserId;
  bookingStatus: "unbooked" | "booked";
  bookingNote?: string;
  revealedEarly: boolean;
  confirmations: TableConfirmationRecord[];
  messages: TableChatMessageRecord[];
}

export function isDropCompatibleWithSeed(
  candidate: TableDropCandidateLike,
  seed: TableDropCandidateLike
): boolean {
  if (candidate.timeWindow !== seed.timeWindow) return false;
  if ((candidate.groupSize === 2) !== (seed.groupSize === 2)) return false;

  const bA = budgetTierRank(candidate.budgetTier);
  const bB = budgetTierRank(seed.budgetTier);
  if (Math.abs(bA - bB) >= 2) return false;

  const dA = (candidate.dietary || "No restrictions").trim() || "No restrictions";
  const dB = (seed.dietary || "No restrictions").trim() || "No restrictions";
  let dietaryScore = 0;
  if (dA === dB || dA === "No restrictions" || dB === "No restrictions") {
    dietaryScore = 5;
  } else if (
    (dA === "Vegan" && dB === "Vegetarian") ||
    (dA === "Vegetarian" && dB === "Vegan")
  ) {
    dietaryScore = 4;
  } else {
    return false;
  }

  let score = dietaryScore;

  if (candidate.area === seed.area) {
    score += 25;
  } else if (ADJACENT_SYDNEY_AREAS[candidate.area]?.includes(seed.area)) {
    score += 14;
  } else {
    score += 4;
  }

  const sharedCuisines = candidate.preferredCuisines.filter((c) =>
    seed.preferredCuisines.includes(c)
  );
  if (sharedCuisines.length >= 2) {
    score += 20;
  } else if (sharedCuisines.length === 1) {
    score += 14;
  }

  if (candidate.lookingFor === seed.lookingFor) {
    score += 15;
  } else if (
    COMPLEMENTARY_VIBE_PAIRS.has(`${candidate.lookingFor}::${seed.lookingFor}`) ||
    COMPLEMENTARY_VIBE_PAIRS.has(`${seed.lookingFor}::${candidate.lookingFor}`)
  ) {
    score += 9;
  } else {
    score += 4;
  }

  score += bA === bB ? 8 : 3;

  if (candidate.firstTableOptIn && seed.firstTableOptIn) {
    score += 2;
  } else if (!candidate.firstTableOptIn && !seed.firstTableOptIn) {
    score += 1;
  }

  const trackA = validateResearchTrack(candidate.researchTrack);
  const trackB = validateResearchTrack(seed.researchTrack);
  if (
    trackA &&
    trackB &&
    trackA !== "Any / Open" &&
    trackB !== "Any / Open" &&
    trackA.toLowerCase() === trackB.toLowerCase()
  ) {
    score += 6;
  }

  return score >= 28;
}

export function computeNextTableMatchState<TUserId extends string>(input: {
  userId: TUserId;
  callerName: string;
  callerHandle: string;
  myDrop: TableDropCandidateLike;
  seedRow: TableDropCandidateLike;
  matchKey: string;
  timeWindow: string;
  sameWindowMatches: TableMatchRowLike<TUserId>[];
  existing: TableMatchRowLike<TUserId> | null;
  args: {
    venueId?: string;
    captainHandle?: string;
    bookingStatus: "unbooked" | "booked";
    bookingNote?: string;
    revealedEarly: boolean;
    confirmations: TableConfirmationRecord[];
    messages: TableChatMessageRecord[];
  };
  now: number;
}): TableMatchRowLike<TUserId> & { updatedAt: number } {
  const cleanTimeWindow = cleanBoundedText(input.timeWindow, 80, "timeWindow");
  const cleanMatchKey = cleanBoundedText(input.matchKey, 140, "matchKey");
  if (!cleanMatchKey.startsWith(`${cleanTimeWindow}::`)) {
    throw new Error("Invalid table match key for this drop slot.");
  }
  if (
    input.myDrop.timeWindow !== cleanTimeWindow ||
    input.seedRow.timeWindow !== cleanTimeWindow
  ) {
    throw new Error("Matched table seed not found for this drop slot.");
  }
  if ((input.myDrop.groupSize === 2) !== (input.seedRow.groupSize === 2)) {
    throw new Error("Your drop preference does not match this table bucket.");
  }

  const myDropId = String(input.myDrop._id);
  const seedDropId = String(input.seedRow._id);

  // Build persisted confirmations FIRST so prior declined lockout is evaluated before caller args.
  const confById = new Map<string, TableConfirmationRecord>();
  for (const entry of input.existing?.confirmations ?? []) {
    confById.set(entry.profileId, entry);
  }
  const priorConf = confById.get(myDropId);
  if (priorConf?.status === "declined") {
    throw new Error(
      "You have declined this table and can no longer modify or post to it."
    );
  }

  // Block callers who are actively seated or serving as captain on another table in the same slot.
  const activeElsewhere = input.sameWindowMatches.some(
    (row) =>
      row.matchKey !== cleanMatchKey &&
      (row.captainUserId === input.userId ||
        row.confirmations.some(
          (c) => c.profileId === myDropId && c.status !== "declined"
        ))
  );
  if (activeElsewhere) {
    throw new Error(
      "You are already active on another matched table in this time slot."
    );
  }

  // Non-seed newcomers must pass compatibility and seat-capacity gates.
  if (myDropId !== seedDropId && !priorConf) {
    if (!isDropCompatibleWithSeed(input.myDrop, input.seedRow)) {
      throw new Error(
        "Your drop profile is not compatible with this matched table."
      );
    }
    const targetCap =
      input.seedRow.groupSize === 2
        ? 2
        : Math.max(4, Math.min(6, Math.trunc(input.seedRow.groupSize)));
    const activeSeats = new Set<string>([seedDropId]);
    for (const c of input.existing?.confirmations ?? []) {
      if (c.status !== "declined") {
        activeSeats.add(c.profileId);
      }
    }
    if (activeSeats.size >= targetCap) {
      throw new Error("This matched table is already full.");
    }
  }

  const mySubmittedConf = input.args.confirmations.find(
    (c) => c.profileId === myDropId
  );

  const existingMessages = [...(input.existing?.messages ?? [])];
  const existingMsgIds = new Set(existingMessages.map((m) => m.id));
  const newlySubmitted = input.args.messages.filter(
    (m) => !existingMsgIds.has(m.id)
  );

  const existingCaptainUserId = input.existing?.captainUserId;
  const existingCaptainHandle = input.existing?.captainHandle;
  const hasCaptain = Boolean(existingCaptainUserId || existingCaptainHandle);
  const isCaptain = Boolean(
    existingCaptainUserId && existingCaptainUserId === input.userId
  );

  // A call submitting status: "declined" can only mark the caller declined (and release captaincy if caller holds captainUserId).
  if (mySubmittedConf?.status === "declined") {
    if (newlySubmitted.length > 0) {
      throw new Error(
        "Attendees who declined this table cannot post in its chat."
      );
    }
    confById.set(myDropId, {
      profileId: myDropId,
      status: "declined",
      updatedAt: input.now
    });
    return {
      matchKey: cleanMatchKey,
      timeWindow: cleanTimeWindow,
      venueId: input.existing?.venueId,
      captainHandle: isCaptain ? undefined : existingCaptainHandle,
      captainUserId: isCaptain ? undefined : existingCaptainUserId,
      bookingStatus: input.existing?.bookingStatus ?? "unbooked",
      bookingNote: input.existing?.bookingNote,
      revealedEarly: Boolean(input.existing?.revealedEarly),
      confirmations: Array.from(confById.values()).slice(0, 12),
      messages: existingMessages.slice(-50),
      updatedAt: input.now
    };
  }

  let cleanVenueId: string | undefined;
  if (input.args.venueId !== undefined && input.args.venueId.trim() !== "") {
    const vid = input.args.venueId.trim();
    if (!CLAIMABLE_VENUE_IDS.has(vid)) {
      throw new Error("Selected venue is not an approved Sydney venue.");
    }
    cleanVenueId = vid;
  }

  const cleanBookingNote =
    input.args.bookingNote !== undefined
      ? input.args.bookingNote.trim()
        ? cleanBoundedText(input.args.bookingNote, 200, "bookingNote", 0)
        : undefined
      : input.existing?.bookingNote;

  if (mySubmittedConf) {
    confById.set(myDropId, {
      profileId: myDropId,
      status: mySubmittedConf.status,
      updatedAt: input.now
    });
  } else if (!priorConf) {
    confById.set(myDropId, {
      profileId: myDropId,
      status: "pending",
      updatedAt: input.now
    });
  }
  const mergedConfirmations = Array.from(confById.values()).slice(0, 12);

  let nextCaptainHandle = existingCaptainHandle;
  let nextCaptainUserId = existingCaptainUserId;
  if (input.args.captainHandle === undefined) {
    if (isCaptain) {
      nextCaptainHandle = undefined;
      nextCaptainUserId = undefined;
    }
  } else if (!hasCaptain) {
    nextCaptainHandle = input.callerHandle;
    nextCaptainUserId = input.userId;
  }
  if (
    input.args.bookingStatus === "booked" &&
    !nextCaptainHandle &&
    !nextCaptainUserId
  ) {
    nextCaptainHandle = input.callerHandle;
    nextCaptainUserId = input.userId;
  }

  const canEditBooking = !hasCaptain || isCaptain;
  const nextBookingStatus = canEditBooking
    ? input.args.bookingStatus
    : (input.existing?.bookingStatus ?? "unbooked");
  const nextBookingNote = canEditBooking
    ? cleanBookingNote
    : input.existing?.bookingNote;

  if (newlySubmitted.length > 0) {
    const latest = newlySubmitted[newlySubmitted.length - 1];
    const msgText = cleanBoundedText(latest.text, 280, "message", 1);
    existingMessages.push({
      id: `msg-${input.now}-${myDropId.slice(-6)}`,
      authorName: input.callerName,
      authorHandle: input.callerHandle,
      text: msgText,
      createdAt: input.now
    });
  }

  return {
    matchKey: cleanMatchKey,
    timeWindow: cleanTimeWindow,
    venueId: cleanVenueId ?? input.existing?.venueId,
    captainHandle: nextCaptainHandle,
    captainUserId: nextCaptainUserId,
    bookingStatus: nextBookingStatus,
    bookingNote: nextBookingNote,
    revealedEarly: Boolean(input.existing?.revealedEarly || input.args.revealedEarly),
    confirmations: mergedConfirmations,
    messages: existingMessages.slice(-50),
    updatedAt: input.now
  };
}

/**
 * Project a `tableMatches` document for a viewer, redacting private table chat
 * messages and booking confirmation notes unless the caller is an authenticated,
 * non-declined member, table seed, or captain for that drop time window.
 */
export function projectTableMatchForViewer<TUserId extends string = string>(
  row: TableMatchRowLike<TUserId> & { updatedAt: number },
  viewerUserId: TUserId | null | undefined,
  viewerDropIdsByWindow: ReadonlyMap<string, ReadonlySet<string>>
): {
  matchKey: string;
  timeWindow: string;
  venueId: string | undefined;
  captainHandle: string | undefined;
  bookingStatus: "unbooked" | "booked";
  bookingNote: string | undefined;
  revealedEarly: boolean;
  confirmations: TableConfirmationRecord[];
  messages: TableChatMessageRecord[];
  updatedAt: number;
} {
  const viewerDropIds = viewerUserId
    ? viewerDropIdsByWindow.get(row.timeWindow)
    : undefined;
  const seedDropId = row.matchKey.startsWith(`${row.timeWindow}::`)
    ? row.matchKey.slice(row.timeWindow.length + 2)
    : null;
  const isDeclined = Boolean(
    viewerDropIds &&
      row.confirmations.some(
        (c) => viewerDropIds.has(c.profileId) && c.status === "declined"
      )
  );
  const isCaptain = Boolean(
    viewerUserId && row.captainUserId && row.captainUserId === viewerUserId
  );
  const isSeed = Boolean(
    viewerDropIds && seedDropId && viewerDropIds.has(seedDropId)
  );
  const isMember = Boolean(
    viewerDropIds &&
      row.confirmations.some(
        (c) => viewerDropIds.has(c.profileId) && c.status !== "declined"
      )
  );
  const canViewPrivate =
    Boolean(viewerUserId) && !isDeclined && (isCaptain || isSeed || isMember);

  return {
    matchKey: row.matchKey,
    timeWindow: row.timeWindow,
    venueId: row.venueId,
    captainHandle: row.captainHandle,
    bookingStatus: row.bookingStatus,
    bookingNote: canViewPrivate ? row.bookingNote : undefined,
    revealedEarly: row.revealedEarly,
    confirmations: row.confirmations,
    messages: canViewPrivate ? row.messages : [],
    updatedAt: row.updatedAt
  };
}

/**
 * Determine whether a row modified during a resumable ascending `_creationTime`
 * backfill has already been scanned (or postdates the snapshot cutoff) and
 * therefore needs live delta reconciliation.
 */
export function isBackfillRowAccountedFor(
  row: { _creationTime: number; _id: string },
  watermark: {
    cutoffCreationTime: number;
    scannedUpTo: number;
    scannedLastId?: string;
  }
): boolean {
  if (row._creationTime > watermark.cutoffCreationTime) {
    return true;
  }
  if (row._creationTime < watermark.scannedUpTo) {
    return true;
  }
  if (
    row._creationTime === watermark.scannedUpTo &&
    watermark.scannedLastId !== undefined &&
    row._id <= watermark.scannedLastId
  ) {
    return true;
  }
  return false;
}

/** Compute exact `{ going, interested }` counter deltas for a meetup RSVP transition. */
export function computeMeetupDeltaForTransition(
  prevStatus: "going" | "interested" | null,
  nextStatus: "going" | "interested" | null
): { going: number; interested: number } {
  let going = 0;
  let interested = 0;
  if (prevStatus === "going") going -= 1;
  if (prevStatus === "interested") interested -= 1;
  if (nextStatus === "going") going += 1;
  if (nextStatus === "interested") interested += 1;
  return { going, interested };
}

/**
 * Determine whether a newly inserted verified city vote during an active `by_city_voter`
 * backfill should increment `liveDelta` immediately (either postdating `cutoffCreationTime`
 * or sorting at/before the last scanned `voterKey`, so future pages will not count it).
 */
export function shouldIncrementCityVoteLiveDelta(
  row: { voterKey: string; _creationTime: number },
  watermark: { cutoffCreationTime: number; scannedLastVoterKey?: string }
): boolean {
  if (row._creationTime > watermark.cutoffCreationTime) {
    return true;
  }
  if (
    watermark.scannedLastVoterKey !== undefined &&
    row.voterKey <= watermark.scannedLastVoterKey
  ) {
    return true;
  }
  return false;
}

export const MAX_COLLABORATORS_PER_LIST = 25;

export function sanitizeListInviteCode(
  raw: string | undefined | null
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function generateInviteCodeHex(): string {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error("Secure random generator is unavailable.");
  }
  const bytes = new Uint8Array(12);
  cryptoObj.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export const ALLOWED_SPOT_VOTES = new Set([
  "must_go",
  "maybe",
  "pass"
] as const);

export type SpotVoteValue = "must_go" | "maybe" | "pass";

export function validateSpotVote(raw: string): SpotVoteValue {
  const cleaned = String(raw ?? "").trim();
  if (!ALLOWED_SPOT_VOTES.has(cleaned as SpotVoteValue)) {
    throw new Error("Spot vote must be must_go, maybe, or pass.");
  }
  return cleaned as SpotVoteValue;
}

export function validateSpotKey(raw: string): string {
  const cleaned = cleanBoundedText(raw, 80, "spotKey", 1);
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(cleaned)) {
    throw new Error("Invalid spot key format.");
  }
  return cleaned;
}

export function sanitizeSpotVoteNote(
  raw: string | undefined | null
): string | undefined {
  if (!raw) return undefined;
  const collapsed = String(raw)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!collapsed) return undefined;
  return cleanBoundedText(collapsed, 120, "Vote note", 1);
}

export function computeSpotConsensusScore(counts: {
  mustGo: number;
  maybe: number;
  pass: number;
}): number {
  return counts.mustGo * 3 + counts.maybe - counts.pass * 2;
}

export function validateListCity(
  raw: string | undefined | null
): "sydney" | "melbourne" {
  const cleaned = String(raw ?? "").trim().toLowerCase();
  if (cleaned === "melbourne" || cleaned === "melb") return "melbourne";
  return "sydney";
}

export const MAX_USER_BOOKINGS = 60;
const MIN_BOOKING_MS = Date.UTC(2025, 0, 1, 0, 0, 0);
const MAX_BOOKING_MS = Date.UTC(2028, 11, 31, 23, 59, 59);

/**
 * Parse a local `YYYY-MM-DDTHH:mm` booking timestamp in the venue's city timezone
 * (`Australia/Sydney` or `Australia/Melbourne`) into UTC epoch milliseconds.
 */
export function parseCityLocalDateTimeMs(
  dateTimeLocal: string,
  city: "sydney" | "melbourne" = "sydney"
): number {
  const cleaned = String(dateTimeLocal ?? "").trim();
  const match = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) {
    throw new Error("Booking dateTimeLocal must use YYYY-MM-DDTHH:mm format.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const verify = new Date(utcGuess);
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    throw new Error("Invalid booking calendar date or time.");
  }

  const timeZone =
    city === "melbourne" ? "Australia/Melbourne" : "Australia/Sydney";
  let offsetMinutes = 11 * 60;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date(utcGuess));
    const getNum = (t: string) =>
      Number(parts.find((p) => p.type === t)?.value ?? NaN);
    const tzWallUtc = Date.UTC(
      getNum("year"),
      getNum("month") - 1,
      getNum("day"),
      getNum("hour"),
      getNum("minute"),
      getNum("second")
    );
    if (Number.isFinite(tzWallUtc)) {
      offsetMinutes = Math.round((tzWallUtc - utcGuess) / 60_000);
    }
  } catch {
    // Default AEDT (+11:00)
  }

  let resolvedMs = utcGuess - offsetMinutes * 60_000;
  // Refine once across DST transitions
  try {
    const parts2 = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date(resolvedMs));
    const getNum = (t: string) =>
      Number(parts2.find((p) => p.type === t)?.value ?? NaN);
    const tzWallUtc2 = Date.UTC(
      getNum("year"),
      getNum("month") - 1,
      getNum("day"),
      getNum("hour"),
      getNum("minute"),
      getNum("second")
    );
    if (Number.isFinite(tzWallUtc2)) {
      const offsetMinutes2 = Math.round((tzWallUtc2 - resolvedMs) / 60_000);
      resolvedMs = utcGuess - offsetMinutes2 * 60_000;
    }
  } catch {
    // keep first pass
  }

  if (
    !Number.isFinite(resolvedMs) ||
    resolvedMs < MIN_BOOKING_MS ||
    resolvedMs > MAX_BOOKING_MS
  ) {
    throw new Error("Booking timestamp is outside the supported 2025-2028 range.");
  }
  return resolvedMs;
}

export function validateBookingGuests(guests: number): number {
  if (!Number.isInteger(guests) || guests < 1 || guests > 20) {
    throw new Error("Booking guest count must be an integer between 1 and 20.");
  }
  return guests;
}

export function validateOptionalHttpsBookingUrl(
  raw: string | undefined | null
): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 500) {
    throw new Error("Booking URL exceeds 500 character limit.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Booking URL must be a valid HTTPS URL.");
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new Error("Booking URL must be an HTTPS URL with no credentials.");
  }
  return parsed.toString();
}

export function selectDueBookingReminderWindow(
  startsAtMs: number,
  nowMs: number,
  reminder2hSentAt?: number,
  reminder30mSentAt?: number
): "2h" | "30m" | null {
  if (!Number.isFinite(startsAtMs) || !Number.isFinite(nowMs)) return null;
  const msUntilStart = startsAtMs - nowMs;
  if (msUntilStart >= -5 * 60_000 && msUntilStart <= 45 * 60_000) {
    return reminder30mSentAt ? null : "30m";
  }
  if (msUntilStart > 45 * 60_000 && msUntilStart <= 135 * 60_000) {
    return reminder2hSentAt ? null : "2h";
  }
  return null;
}

export const FEEDBACK_CATEGORIES = [
  "bug",
  "feature",
  "wrong_info",
  "missing_spot",
  "ux"
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

const FEEDBACK_CATEGORY_SET = new Set<string>(FEEDBACK_CATEGORIES);
const FEEDBACK_KEY_RE = /^fb-\d{8}-[a-z0-9]{6,12}$/;
const FEEDBACK_BRANCH_RE = /^feedback\/fb-\d{8}-[a-z0-9]{6,12}$/;
const FEEDBACK_PR_URL_RE =
  /^https:\/\/github\.com\/SassDude\/neurips-2026-sydney-food-map\/pull\/\d+$/;

export function validateFeedbackCategory(raw: unknown): FeedbackCategory {
  if (typeof raw !== "string" || !FEEDBACK_CATEGORY_SET.has(raw)) {
    throw new ConvexError("Unsupported feedback category.");
  }
  return raw as FeedbackCategory;
}

export function validateFeedbackRating(raw: unknown): number | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1 || raw > 5) {
    throw new ConvexError("Feedback rating must be an integer between 1 and 5.");
  }
  return raw;
}

export function validateFeedbackKey(raw: unknown): string {
  if (typeof raw !== "string" || !FEEDBACK_KEY_RE.test(raw.trim())) {
    throw new ConvexError("Invalid feedback key.");
  }
  return raw.trim();
}

export function validateFeedbackBranchName(raw: unknown): string {
  if (typeof raw !== "string" || !FEEDBACK_BRANCH_RE.test(raw.trim())) {
    throw new ConvexError("Invalid feedback branch name.");
  }
  return raw.trim();
}

export function validateFeedbackPrUrl(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new ConvexError("Invalid feedback PR URL.");
  }
  const trimmed = raw.trim();
  if (!FEEDBACK_PR_URL_RE.test(trimmed)) {
    throw new ConvexError("Invalid feedback PR URL.");
  }
  return trimmed;
}

export function cleanFeedbackDetails(
  raw: unknown,
  maxLen = 2000,
  minLen = 10
): string {
  const cleaned = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  if (cleaned.length < minLen) {
    throw new ConvexError(
      `Feedback details must be at least ${minLen} characters.`
    );
  }
  return cleaned.slice(0, maxLen);
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const OFFER_RADIUS_MIN_KM = 0.25;
export const OFFER_RADIUS_MAX_KM = 25;
export const OFFER_RADIUS_DEFAULT_KM = 2;

export function validateOfferRadiusKm(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw new Error("Offer radius must be a valid number in kilometres.");
  }
  if (raw < OFFER_RADIUS_MIN_KM || raw > OFFER_RADIUS_MAX_KM) {
    throw new Error(
      `Offer radius must be between ${OFFER_RADIUS_MIN_KM} and ${OFFER_RADIUS_MAX_KM} km.`
    );
  }
  return Math.round(raw * 100) / 100;
}

export function validateOfferCouponCode(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .replace(/\s+/g, "")
    .trim()
    .toUpperCase();
  if (!/^[A-Z0-9_-]{3,24}$/.test(cleaned)) {
    throw new Error(
      "Coupon code must be 3–24 uppercase letters, numbers, hyphens, or underscores."
    );
  }
  return cleaned;
}

export function validateOfferTargetMode(raw: unknown): "nearby" | "all" {
  if (raw === undefined || raw === null || raw === "") {
    return "nearby";
  }
  if (raw === "nearby" || raw === "all") {
    return raw;
  }
  throw new Error("Offer target mode must be 'nearby' or 'all'.");
}

export function validateOfferNotifyMode(
  raw: unknown
): "nearby_only" | "all_city" {
  if (raw === undefined || raw === null || raw === "") {
    return "nearby_only";
  }
  if (raw === "nearby_only" || raw === "all_city") {
    return raw;
  }
  throw new Error("Notify mode must be 'nearby_only' or 'all_city'.");
}

/** Quantize coordinate to ~220m grid so exact street GPS is never persisted server-side. */
export function quantizeCoarseCoord(val: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) {
    throw new Error("Coordinate must be a finite number.");
  }
  return Math.round(val * 500) / 500;
}

export function haversineKmServer(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function doesSubscriberMatchOffer(
  subscriber: {
    city: "sydney" | "melbourne";
    enabled: boolean;
    notifyMode: "nearby_only" | "all_city";
    radiusKm: number;
    channelPush: boolean;
    channelEmail: boolean;
    coarseLat?: number;
    coarseLng?: number;
  },
  offer: {
    city: "sydney" | "melbourne";
    targetMode: "nearby" | "all";
    radiusKm: number;
    lat: number;
    lng: number;
  }
): { matched: boolean; distanceKm: number | null } {
  if (
    !subscriber.enabled ||
    subscriber.city !== offer.city ||
    (!subscriber.channelPush && !subscriber.channelEmail)
  ) {
    return { matched: false, distanceKm: null };
  }

  const hasCoords =
    typeof subscriber.coarseLat === "number" &&
    Number.isFinite(subscriber.coarseLat) &&
    typeof subscriber.coarseLng === "number" &&
    Number.isFinite(subscriber.coarseLng);

  const distanceKm = hasCoords
    ? Math.round(
        haversineKmServer(
          subscriber.coarseLat!,
          subscriber.coarseLng!,
          offer.lat,
          offer.lng
        ) * 100
      ) / 100
    : null;

  if (subscriber.notifyMode === "nearby_only") {
    if (distanceKm === null) {
      return { matched: false, distanceKm: null };
    }
    const maxRadius =
      offer.targetMode === "nearby"
        ? Math.min(offer.radiusKm, subscriber.radiusKm)
        : subscriber.radiusKm;
    return { matched: distanceKm <= maxRadius, distanceKm };
  }

  // subscriber.notifyMode === "all_city"
  if (offer.targetMode === "all") {
    return { matched: true, distanceKm };
  }
  if (distanceKm === null) {
    return { matched: false, distanceKm: null };
  }
  return { matched: distanceKm <= offer.radiusKm, distanceKm };
}

export function formatOfferReachBucket(count: number): {
  label: string;
  exactCount: number | null;
} {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (safeCount === 0) {
    return { label: "0 matching subscribers yet", exactCount: 0 };
  }
  if (safeCount <= 2) {
    return { label: "1–2 matching subscribers", exactCount: null };
  }
  return { label: `${safeCount} matching subscribers`, exactCount: safeCount };
}

export function generateUnsubscribeTokenHex(): string {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error("Secure random generator is unavailable.");
  }
  const bytes = new Uint8Array(16);
  cryptoObj.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function sanitizeUnsubscribeToken(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^[a-f0-9]{32}$/i.test(trimmed)) {
    return null;
  }
  return trimmed.toLowerCase();
}

export function sanitizeOwnerBookingUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.port
    ) {
      return undefined;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.startsWith("[") ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
      !host.includes(".")
    ) {
      return undefined;
    }
    const serialized = parsed.toString();
    return serialized.length <= 300 ? serialized : undefined;
  } catch {
    return undefined;
  }
}

export type OfferRewardType = "percent_off" | "amount_off" | "free_item" | "custom";
export type OfferQualifierType = "instant" | "meal_count" | "spend_threshold";
export type OfferSpendMode = "cumulative" | "single_visit";

export const OFFER_MIN_MEALS = 2;
export const OFFER_MAX_MEALS = 50;
export const OFFER_MIN_SPEND_AUD = 5;
export const OFFER_MAX_SPEND_AUD = 5000;
export const OFFER_MAX_LOG_MEALS_PER_VISIT = 5;
export const OFFER_MAX_LOG_SPEND_PER_VISIT = 2000;
export const OFFER_SELF_LOG_COOLDOWN_MS = 2 * 3600_000;

export interface NormalizedOfferCouponConfig {
  rewardType: OfferRewardType;
  discountPercent?: number;
  discountAmountAud?: number;
  freeItemName?: string;
  qualifierType: OfferQualifierType;
  requiredMeals?: number;
  requiredSpendAud?: number;
  spendMode?: OfferSpendMode;
}

export function validateOfferCouponConfig(raw: {
  rewardType?: unknown;
  discountPercent?: unknown;
  discountAmountAud?: unknown;
  freeItemName?: unknown;
  qualifierType?: unknown;
  requiredMeals?: unknown;
  requiredSpendAud?: unknown;
  spendMode?: unknown;
}): NormalizedOfferCouponConfig {
  const rawReward =
    raw.rewardType === undefined || raw.rewardType === null || raw.rewardType === ""
      ? "custom"
      : raw.rewardType;
  if (
    rawReward !== "percent_off" &&
    rawReward !== "amount_off" &&
    rawReward !== "free_item" &&
    rawReward !== "custom"
  ) {
    throw new Error(
      "Reward type must be 'percent_off', 'amount_off', 'free_item', or 'custom'."
    );
  }

  let discountPercent: number | undefined;
  let discountAmountAud: number | undefined;
  let freeItemName: string | undefined;

  if (rawReward === "percent_off") {
    if (
      typeof raw.discountPercent !== "number" ||
      !Number.isInteger(raw.discountPercent) ||
      raw.discountPercent < 1 ||
      raw.discountPercent > 100
    ) {
      throw new Error("Discount percentage must be a whole number from 1 to 100.");
    }
    discountPercent = raw.discountPercent;
  } else if (rawReward === "amount_off") {
    if (
      typeof raw.discountAmountAud !== "number" ||
      !Number.isFinite(raw.discountAmountAud) ||
      raw.discountAmountAud < 1 ||
      raw.discountAmountAud > 500
    ) {
      throw new Error("Discount dollar amount must be between $1 and $500.");
    }
    discountAmountAud = Math.round(raw.discountAmountAud * 100) / 100;
  } else if (rawReward === "free_item") {
    freeItemName = cleanBoundedText(
      typeof raw.freeItemName === "string" ? raw.freeItemName : undefined,
      80,
      "Free food/item name",
      2
    );
  }

  const rawQualifier =
    raw.qualifierType === undefined ||
    raw.qualifierType === null ||
    raw.qualifierType === ""
      ? "instant"
      : raw.qualifierType;
  if (
    rawQualifier !== "instant" &&
    rawQualifier !== "meal_count" &&
    rawQualifier !== "spend_threshold"
  ) {
    throw new Error(
      "Offer qualifier must be 'instant', 'meal_count', or 'spend_threshold'."
    );
  }

  let requiredMeals: number | undefined;
  let requiredSpendAud: number | undefined;
  let spendMode: OfferSpendMode | undefined;

  if (rawQualifier === "meal_count") {
    if (
      typeof raw.requiredMeals !== "number" ||
      !Number.isInteger(raw.requiredMeals) ||
      raw.requiredMeals < OFFER_MIN_MEALS ||
      raw.requiredMeals > OFFER_MAX_MEALS
    ) {
      throw new Error(
        `Required meal count must be a whole number between ${OFFER_MIN_MEALS} and ${OFFER_MAX_MEALS}.`
      );
    }
    requiredMeals = raw.requiredMeals;
  } else if (rawQualifier === "spend_threshold") {
    if (
      typeof raw.requiredSpendAud !== "number" ||
      !Number.isFinite(raw.requiredSpendAud) ||
      raw.requiredSpendAud < OFFER_MIN_SPEND_AUD ||
      raw.requiredSpendAud > OFFER_MAX_SPEND_AUD
    ) {
      throw new Error(
        `Required spend must be between $${OFFER_MIN_SPEND_AUD} and $${OFFER_MAX_SPEND_AUD}.`
      );
    }
    requiredSpendAud = Math.round(raw.requiredSpendAud * 100) / 100;
    const rawSpendMode =
      raw.spendMode === undefined || raw.spendMode === null || raw.spendMode === ""
        ? "cumulative"
        : raw.spendMode;
    if (rawSpendMode !== "cumulative" && rawSpendMode !== "single_visit") {
      throw new Error("Spend mode must be 'cumulative' or 'single_visit'.");
    }
    spendMode = rawSpendMode;
  }

  return {
    rewardType: rawReward,
    ...(discountPercent !== undefined ? { discountPercent } : {}),
    ...(discountAmountAud !== undefined ? { discountAmountAud } : {}),
    ...(freeItemName !== undefined ? { freeItemName } : {}),
    qualifierType: rawQualifier,
    ...(requiredMeals !== undefined ? { requiredMeals } : {}),
    ...(requiredSpendAud !== undefined ? { requiredSpendAud } : {}),
    ...(spendMode !== undefined ? { spendMode } : {})
  };
}

export function validateOfferStaffPin(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const cleaned = String(raw).trim().toUpperCase();
  if (!cleaned) return undefined;
  if (!/^[A-Z0-9]{4,8}$/.test(cleaned)) {
    throw new Error("Staff counter PIN must be 4–8 letters or numbers.");
  }
  return cleaned;
}

export function applyOfferProgressUpdate(
  current: {
    mealsLogged: number;
    spendLoggedAud: number;
    totalMealsAllTime: number;
    totalSpendAllTimeAud: number;
    unlockedRewards: number;
  },
  config: {
    qualifierType: "meal_count" | "spend_threshold";
    requiredMeals?: number;
    requiredSpendAud?: number;
    spendMode?: OfferSpendMode;
  },
  input: {
    mealsDelta?: number;
    spendAmountAud?: number;
  }
): {
  mealsLogged: number;
  spendLoggedAud: number;
  totalMealsAllTime: number;
  totalSpendAllTimeAud: number;
  unlockedRewards: number;
  newlyUnlockedCount: number;
} {
  let mealsLogged = Number.isFinite(current.mealsLogged)
    ? Math.max(0, Math.floor(current.mealsLogged))
    : 0;
  let spendLoggedAud = Number.isFinite(current.spendLoggedAud)
    ? Math.max(0, Math.round(current.spendLoggedAud * 100) / 100)
    : 0;
  let totalMealsAllTime = Number.isFinite(current.totalMealsAllTime)
    ? Math.max(0, Math.floor(current.totalMealsAllTime))
    : 0;
  let totalSpendAllTimeAud = Number.isFinite(current.totalSpendAllTimeAud)
    ? Math.max(0, Math.round(current.totalSpendAllTimeAud * 100) / 100)
    : 0;
  let newlyUnlockedCount = 0;

  if (config.qualifierType === "meal_count") {
    const reqMeals = config.requiredMeals;
    if (
      typeof reqMeals !== "number" ||
      !Number.isInteger(reqMeals) ||
      reqMeals < OFFER_MIN_MEALS
    ) {
      throw new Error("Offer is missing a valid meal goal.");
    }
    const delta = input.mealsDelta ?? 1;
    if (
      typeof delta !== "number" ||
      !Number.isInteger(delta) ||
      delta < 1 ||
      delta > OFFER_MAX_LOG_MEALS_PER_VISIT
    ) {
      throw new Error(
        `Meals per log must be a whole number from 1 to ${OFFER_MAX_LOG_MEALS_PER_VISIT}.`
      );
    }
    mealsLogged += delta;
    totalMealsAllTime += delta;
    while (mealsLogged >= reqMeals) {
      newlyUnlockedCount += 1;
      mealsLogged -= reqMeals;
    }
  } else {
    const reqSpend = config.requiredSpendAud;
    if (
      typeof reqSpend !== "number" ||
      !Number.isFinite(reqSpend) ||
      reqSpend < OFFER_MIN_SPEND_AUD
    ) {
      throw new Error("Offer is missing a valid spend threshold.");
    }
    const rawSpend = input.spendAmountAud;
    if (
      typeof rawSpend !== "number" ||
      !Number.isFinite(rawSpend) ||
      rawSpend < 1 ||
      rawSpend > OFFER_MAX_LOG_SPEND_PER_VISIT
    ) {
      throw new Error(
        `Spend amount must be between $1 and $${OFFER_MAX_LOG_SPEND_PER_VISIT}.`
      );
    }
    const cleanSpend = Math.round(rawSpend * 100) / 100;
    totalSpendAllTimeAud =
      Math.round((totalSpendAllTimeAud + cleanSpend) * 100) / 100;
    if (config.spendMode === "single_visit") {
      if (cleanSpend >= reqSpend - 1e-9) {
        newlyUnlockedCount = 1;
      }
      spendLoggedAud = 0;
    } else {
      spendLoggedAud = Math.round((spendLoggedAud + cleanSpend) * 100) / 100;
      while (spendLoggedAud >= reqSpend - 1e-9) {
        newlyUnlockedCount += 1;
        spendLoggedAud = Math.max(
          0,
          Math.round((spendLoggedAud - reqSpend) * 100) / 100
        );
      }
    }
  }

  return {
    mealsLogged,
    spendLoggedAud,
    totalMealsAllTime,
    totalSpendAllTimeAud,
    unlockedRewards: Math.max(0, current.unlockedRewards) + newlyUnlockedCount,
    newlyUnlockedCount
  };
}

export function formatOfferRuleSummaryServer(offer: {
  title?: string;
  badgeLabel?: string;
  rewardType?: OfferRewardType;
  discountPercent?: number;
  discountAmountAud?: number;
  freeItemName?: string;
  qualifierType?: OfferQualifierType;
  requiredMeals?: number;
  requiredSpendAud?: number;
  spendMode?: OfferSpendMode;
}): string {
  let rewardLabel: string;
  if (
    offer.rewardType === "percent_off" &&
    typeof offer.discountPercent === "number"
  ) {
    rewardLabel = `${offer.discountPercent}% Off`;
  } else if (
    offer.rewardType === "amount_off" &&
    typeof offer.discountAmountAud === "number"
  ) {
    const amt = Number.isInteger(offer.discountAmountAud)
      ? String(offer.discountAmountAud)
      : offer.discountAmountAud.toFixed(2);
    rewardLabel = `$${amt} Off`;
  } else if (offer.rewardType === "free_item" && offer.freeItemName) {
    rewardLabel = `Free ${offer.freeItemName}`;
  } else {
    rewardLabel = offer.badgeLabel || offer.title || "Shop Perk";
  }

  if (
    offer.qualifierType === "meal_count" &&
    typeof offer.requiredMeals === "number"
  ) {
    return `Buy ${offer.requiredMeals} meals → ${rewardLabel}`;
  }
  if (
    offer.qualifierType === "spend_threshold" &&
    typeof offer.requiredSpendAud === "number"
  ) {
    const spendStr = Number.isInteger(offer.requiredSpendAud)
      ? String(offer.requiredSpendAud)
      : offer.requiredSpendAud.toFixed(2);
    return offer.spendMode === "single_visit"
      ? `Spend $${spendStr}+ in 1 visit → ${rewardLabel}`
      : `Spend $${spendStr} total → ${rewardLabel}`;
  }
  return rewardLabel;
}
