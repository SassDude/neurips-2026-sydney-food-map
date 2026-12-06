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
  "ooshman-waterloo"
]);

export const ALLOWED_EXPANSION_CITIES = [
  "melbourne",
  "tokyo",
  "sf",
  "london",
  "nyc"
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
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".tiktokcdn-eu.com",
  ".muscdn.com",
  ".ibytedtos.com",
  ".byteoversea.com"
];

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
    throw new Error("A valid email address is required.");
  }
  const email = raw.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) {
    throw new Error("Please enter a valid email address.");
  }
  const parts = email.split("@");
  if (parts.length !== 2) {
    throw new Error("Please enter a valid email address.");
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
    throw new Error("Please enter a valid email address.");
  }
  if (!domain || domain.length < 4 || domain.length > 253) {
    throw new Error("Please enter a valid email address.");
  }
  const labels = domain.split(".");
  if (labels.length < 2) {
    throw new Error("Please enter a valid email address.");
  }
  const labelRe = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  for (const label of labels) {
    if (!label || label.length > 63 || !labelRe.test(label)) {
      throw new Error("Please enter a valid email address.");
    }
  }
  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(tld)) {
    throw new Error("Please enter a valid email address.");
  }
  return email;
}

export function deriveIdentityFromUserRecord(
  user: { name?: unknown; email?: unknown } | null
): { displayName: string; handle: string } {
  const email = typeof user?.email === "string" ? user.email.trim() : "";
  const rawName =
    typeof user?.name === "string" && user.name.trim()
      ? user.name.trim()
      : email.split("@")[0] || "Member";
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
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    const host = u.hostname.toLowerCase();
    if (host === "i.ytimg.com" || host === "upload.wikimedia.org") return trimmed;
    if (MEDIA_THUMB_SUFFIXES.some((sfx) => host.endsWith(sfx))) return trimmed;
  } catch {
    return undefined;
  }
  return undefined;
}

export function buildCanonicalVenueMedia(
  mediaType: "tiktok_video" | "instagram_reel" | "youtube_video",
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
      embedUrl: `https://www.tiktok.com/embed/v2/${externalId}`,
      thumbnailUrl: validateVenueMediaThumbnail(rawThumbnailUrl)
    };
  }
  if (mediaType === "instagram_reel") {
    if (!/^[A-Za-z0-9_-]{5,20}$/.test(externalId)) {
      throw new Error("Invalid Instagram reel shortcode.");
    }
    return {
      externalId,
      url: `https://www.instagram.com/reel/${externalId}/`,
      embedUrl: `https://www.instagram.com/reel/${externalId}/embed/`,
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

export function validateVenueIds(ids: string[], maxCount = 100): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const id of ids) {
    const t = id.trim().slice(0, 80);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    clean.push(t);
    if (clean.length >= maxCount) break;
  }
  if (clean.length === 0) {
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
    throw new Error("Please enter the 8-digit code from your email.");
  }
  return cleaned;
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
 * Enforce per-recipient rate limiting and uniform unknown-account error handling
 * before delegating `reset` / resend `email-verification` flows to Password `authorize`.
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
    preCheckedResetCtx: WeakSet<object>;
    preCheckedVerifyCtx: WeakSet<object>;
    unknownEmailPaddingMs?: number;
  }
): TProvider {
  const paddingMs = deps.unknownEmailPaddingMs ?? 250;
  type AuthorizeFn = TProvider["authorize"];
  type Ctx = Parameters<AuthorizeFn>[1];
  return wrapPasswordAuthorize<AuthorizeFn, TProvider>(
    baseProvider,
    (realAuthorize) => {
      return (async (
        params: Record<string, any>,
        ctx: Ctx
      ) => {
        const flow = params.flow;
        const isResetRequest = flow === "reset";
        const isVerifyResend =
          flow === "email-verification" && params.code === undefined;
        if (!isResetRequest && !isVerifyResend) {
          return await realAuthorize(params, ctx);
        }

        const email = validateEmail(params.email);
        params.email = email;
        const purpose = isResetRequest ? "reset" : "verify";
        const rl = await deps.consumeRateLimit(email, purpose, ctx);
        if (!rl.allowed) {
          throw new Error(
            `Please wait ${rl.retryAfterSec}s before requesting another code.`
          );
        }

        const startedAt = Date.now();
        const preCheckedSet = isResetRequest
          ? deps.preCheckedResetCtx
          : deps.preCheckedVerifyCtx;
        preCheckedSet.add(ctx);
        try {
          return await realAuthorize(params, ctx);
        } catch (err) {
          if (err instanceof Error && /InvalidAccountId/i.test(err.message)) {
            const remainingMs = paddingMs - (Date.now() - startedAt);
            if (remainingMs > 0) {
              await new Promise((resolve) => setTimeout(resolve, remainingMs));
            }
            return null;
          }
          throw err;
        } finally {
          preCheckedSet.delete(ctx);
        }
      }) as AuthorizeFn;
    }
  );
}
