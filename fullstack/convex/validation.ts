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
  "yok-yor-thai-food-factory"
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
    throw new Error("Invalid flow");
  }
  if (flow === "signIn") {
    if (rawParams.code !== undefined) {
      throw new Error("Invalid code");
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
      throw new Error("Invalid code");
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
      throw new Error("Could not verify code");
    }
    const cleanedCode = rawParams.code.replace(/\s+/g, "");
    if (!/^\d{8}$/.test(cleanedCode)) {
      throw new Error("Could not verify code");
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
    throw new Error("Could not verify code");
  }
  const cleanedCode = rawParams.code.replace(/\s+/g, "");
  if (!/^\d{8}$/.test(cleanedCode)) {
    throw new Error("Could not verify code");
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
              throw new Error("Could not verify code");
            }
          }
          try {
            const res = await realAuthorize(safeParams, ctx);
            if (res === null) {
              await padRemaining(startedAt);
              throw new Error("Could not verify code");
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
              throw new Error("Could not verify code");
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
              throw new Error("Could not verify code");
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
              throw new Error("Could not verify code");
            }
            throw err;
          }
        }

        if (flow === "reset") {
          const rl = await deps.consumeRateLimit(email, "reset", ctx);
          if (!rl.allowed) {
            throw new Error(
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
              throw new Error("Invalid credentials");
            }
            const acct = await deps.inspectAccount(email, ctx);
            if (!acct.accountExists) {
              throw new Error("Invalid credentials");
            }
            if (!acct.emailVerified) {
              if (deps.verifyPasswordCredentials) {
                const ok = await deps.verifyPasswordCredentials(
                  email,
                  safeParams.password,
                  ctx
                );
                if (!ok) {
                  throw new Error("Invalid credentials");
                }
              }
              if (deps.isResendConfigured && !deps.isResendConfigured()) {
                throw new Error(
                  "Email delivery is temporarily unavailable. Please try again shortly."
                );
              }
              const rl = deps.consumeBothRateLimit
                ? await deps.consumeBothRateLimit(email, "verify", ctx)
                : await deps.consumeRateLimit(email, "verify", ctx);
              if (!rl.allowed) {
                throw new Error(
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
                  (err.message === "InvalidSecret" ||
                    err.message === "InvalidAccountId")
                ) {
                  throw new Error("Invalid credentials");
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
                (err.message === "InvalidSecret" ||
                  err.message === "InvalidAccountId")
              ) {
                throw new Error("Invalid credentials");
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
                throw new Error("TooManyFailedAttempts");
              }
              if (
                err instanceof Error &&
                (/already exists/i.test(err.message) ||
                  err.message === "InvalidSecret" ||
                  err.message === "InvalidAccountId")
              ) {
                throw new Error("Account already exists");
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
              throw new Error("Account already exists");
            }
          }
          if (deps.isResendConfigured && !deps.isResendConfigured()) {
            throw new Error(
              "Email delivery is temporarily unavailable. Please try again shortly."
            );
          }
          const rl = deps.consumeBothRateLimit
            ? await deps.consumeBothRateLimit(email, "verify", ctx)
            : await deps.consumeRateLimit(email, "verify", ctx);
          if (!rl.allowed) {
            throw new Error(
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
              throw new Error("TooManyFailedAttempts");
            }
            if (err instanceof Error && /already exists/i.test(err.message)) {
              throw new Error("Account already exists");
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
      : typeof profile.id === "string" && profile.id.trim()
        ? profile.id.trim()
        : "";
  if (!rawId) {
    throw new Error("Google profile is missing a valid account subject.");
  }
  const emailVerified = profile.email_verified === true;
  const email =
    typeof profile.email === "string" && profile.email.trim()
      ? validateEmail(profile.email)
      : undefined;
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
  "goodfood.com.au"
]);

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

/**
 * Custom Convex Auth `createOrUpdateUser` callback helper that strictly isolates
 * accounts across providers (matching `allowDangerousEmailAccountLinking: false`)
 * so unverified credentials sign-ups can never link to or overwrite an existing
 * verified OAuth user's profile or attach unverified credentials to that userId.
 */
export async function createOrUpdateIsolatedUser<TUserId extends string>(
  ctx: {
    db: {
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

  const userData: Record<string, unknown> = {
    ...restProfile,
    ...(emailVerified ? { emailVerificationTime: Date.now() } : {}),
    ...(phoneVerified ? { phoneVerificationTime: Date.now() } : {})
  };
  delete userData.id;

  if (args.existingUserId !== null) {
    await ctx.db.patch(args.existingUserId, userData);
    return args.existingUserId;
  }

  return (await ctx.db.insert("users", userData)) as TUserId;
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
