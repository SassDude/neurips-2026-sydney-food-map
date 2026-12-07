/**
 * Pure, dependency-free formatting, sanitization, conference catalog, and
 * RFC 5849 OAuth 1.0a signing helpers for `@wheresgoodfood` group-search tweets.
 *
 * Keep this module free of relative imports and Node built-ins so it executes
 * identically in Convex V8, Convex Node, Next.js browser/server, and tests.
 */

export type GroupTweetCity = "sydney" | "melbourne";

export type ConferenceId =
  | "neurips_2026"
  | "ai_engineer"
  | "other_sydney"
  | "melbourne";

export interface ConferenceOption {
  id: ConferenceId;
  label: string;
  shortName: string;
  tweetTag: string;
  article: "a" | "an";
  cities: GroupTweetCity[];
}

export const CONFERENCE_OPTIONS: readonly ConferenceOption[] = [
  {
    id: "neurips_2026",
    label: "NeurIPS 2026 (ICC Sydney)",
    shortName: "NeurIPS 2026",
    tweetTag: "#NeurIPS2026",
    article: "a",
    cities: ["sydney"]
  },
  {
    id: "ai_engineer",
    label: "AI Engineer (@aidotengineer)",
    shortName: "AI Engineer",
    tweetTag: "AI Engineer (@aidotengineer)",
    article: "an",
    cities: ["sydney", "melbourne"]
  },
  {
    id: "other_sydney",
    label: "Other / Visiting Sydney",
    shortName: "Sydney",
    tweetTag: "#SydneyFood",
    article: "a",
    cities: ["sydney"]
  },
  {
    id: "melbourne",
    label: "Melbourne Dining",
    shortName: "Melbourne",
    tweetTag: "#MelbourneFood",
    article: "a",
    cities: ["melbourne"]
  }
] as const;

const CONFERENCE_BY_ID = new Map<ConferenceId, ConferenceOption>(
  CONFERENCE_OPTIONS.map((opt) => [opt.id, opt])
);

const RESERVED_X_HANDLES = new Set<string>([
  "wheresgoodfood",
  "home",
  "explore",
  "search",
  "intent",
  "i",
  "settings",
  "notifications",
  "messages",
  "compose",
  "login",
  "signup",
  "share"
]);

export const X_MAX_WEIGHTED_CHARS = 280;

const X_TCO_URL_WEIGHT = 23;
const URL_IN_TEXT_RE = /https?:\/\/\S+/gi;
const BARE_WWW_RE = /\bwww\.\S+/gi;
const CONTROL_OR_ZW_RE = /[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g;
const EMBEDDED_MENTION_RE = /(^|[\s([{"',;:])@+([A-Za-z0-9_]+)/g;
const SAFE_MEETUP_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

export function getConferenceOptionsForCity(
  city?: GroupTweetCity
): ConferenceOption[] {
  const target: GroupTweetCity = city === "melbourne" ? "melbourne" : "sydney";
  return CONFERENCE_OPTIONS.filter((opt) => opt.cities.includes(target));
}

export function validateConferenceId(
  raw?: string | null,
  city?: GroupTweetCity
): ConferenceId {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (CONFERENCE_BY_ID.has(trimmed as ConferenceId)) {
    return trimmed as ConferenceId;
  }
  return city === "melbourne" ? "melbourne" : "neurips_2026";
}

export function getConferenceOption(
  id?: string | null,
  city?: GroupTweetCity
): ConferenceOption {
  const resolved = validateConferenceId(id, city);
  return CONFERENCE_BY_ID.get(resolved)!;
}

export function normalizeGroupXHandle(
  raw?: string | null
): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return undefined;

  let candidate = trimmed;
  if (/^(https?:\/\/)?(www\.)?(x\.com|twitter\.com)\//i.test(trimmed)) {
    const urlStr = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    try {
      const parsed = new URL(urlStr);
      if (
        (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
        parsed.username ||
        parsed.password
      ) {
        return undefined;
      }
      const host = parsed.hostname.toLowerCase();
      if (
        host !== "x.com" &&
        host !== "www.x.com" &&
        host !== "twitter.com" &&
        host !== "www.twitter.com"
      ) {
        return undefined;
      }
      const seg = parsed.pathname.split("/").filter(Boolean)[0];
      if (!seg) return undefined;
      candidate = seg;
    } catch {
      return undefined;
    }
  } else if (/[:/\s]/.test(trimmed)) {
    return undefined;
  }

  const stripped = candidate.replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{1,15}$/.test(stripped)) {
    return undefined;
  }
  if (RESERVED_X_HANDLES.has(stripped.toLowerCase())) {
    return undefined;
  }
  return `@${stripped}`;
}

export function sanitizeTweetTextFragment(
  raw: string | undefined | null,
  maxLen: number
): string {
  if (typeof raw !== "string" || maxLen <= 0) return "";
  let cleaned = raw
    .replace(CONTROL_OR_ZW_RE, " ")
    .replace(URL_IN_TEXT_RE, " ")
    .replace(BARE_WWW_RE, " ")
    .replace(EMBEDDED_MENTION_RE, "$1$2")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxLen) return cleaned;
  if (maxLen === 1) return "…";
  cleaned = cleaned.slice(0, maxLen - 1).trimEnd();
  return cleaned ? `${cleaned}…` : "";
}

export function countXWeightedLength(text: string): number {
  const placeholder = "x".repeat(X_TCO_URL_WEIGHT);
  const normalized = text.replace(URL_IN_TEXT_RE, placeholder);
  let weight = 0;
  for (const ch of normalized) {
    const cp = ch.codePointAt(0) ?? 0;
    weight += cp > 0xffff ? 2 : 1;
  }
  return weight;
}

export interface TableDropTweetInput {
  sourceType: "table_drop";
  city?: GroupTweetCity;
  conference?: string | null;
  requesterXHandle: string;
  area: string;
  lookingFor: string;
  preferredCuisines: string[];
  timeWindow: string;
  groupSize: number;
  budgetTier: string;
  dietary?: string;
  firstTableOptIn?: boolean;
  vibeNote?: string;
  researchTrack?: string;
}

export interface MeetupTweetInput {
  sourceType: "meetup";
  sourceId?: string;
  city?: GroupTweetCity;
  conference?: string | null;
  requesterXHandle: string;
  title: string;
  venueName: string;
  neighborhood: string;
  dateGroup: string;
  timeLabel: string;
  seatsTotal: number;
  bookingMode:
    | "standard"
    | "host_first_table"
    | "host_eatclub"
    | "official_side_event";
  description?: string;
}

export type GroupTweetInput = TableDropTweetInput | MeetupTweetInput;

function truncateWithEllipsis(text: string, maxChars: number): string {
  if (maxChars <= 0) return "";
  if (maxChars === 1) return "…";
  const chars = Array.from(text);
  if (chars.length <= maxChars) return text;
  return `${chars.slice(0, maxChars - 1).join("").trimEnd()}…`;
}

function fitSegmentsWithinLimit(args: {
  intro: string;
  segments: string[];
  ctaPrefix: string;
  joinUrl: string;
}): string {
  const assemble = (segs: string[]) => {
    const detail = segs.filter(Boolean).join(" · ");
    return detail
      ? `${args.intro} — ${detail}${args.ctaPrefix}${args.joinUrl}`
      : `${args.intro}${args.ctaPrefix}${args.joinUrl}`;
  };

  const active = args.segments.filter(Boolean);
  let candidate = assemble(active);
  if (countXWeightedLength(candidate) <= X_MAX_WEIGHTED_CHARS) {
    return candidate;
  }

  while (active.length > 1) {
    active.pop();
    candidate = assemble(active);
    if (countXWeightedLength(candidate) <= X_MAX_WEIGHTED_CHARS) {
      return candidate;
    }
  }

  if (active.length === 1) {
    const base = active[0];
    const chars = Array.from(base);
    for (let len = chars.length - 1; len >= 1; len -= 1) {
      const trimmed = truncateWithEllipsis(base, len);
      candidate = assemble([trimmed]);
      if (countXWeightedLength(candidate) <= X_MAX_WEIGHTED_CHARS) {
        return candidate;
      }
    }
  }

  const noDetails = assemble([]);
  if (countXWeightedLength(noDetails) <= X_MAX_WEIGHTED_CHARS) {
    return noDetails;
  }

  const introChars = Array.from(args.intro);
  for (let len = introChars.length - 1; len >= 1; len -= 1) {
    const trimmedIntro = truncateWithEllipsis(args.intro, len);
    const out = `${trimmedIntro}${args.ctaPrefix}${args.joinUrl}`;
    if (countXWeightedLength(out) <= X_MAX_WEIGHTED_CHARS) {
      return out;
    }
  }
  return `${args.ctaPrefix.trimStart()}${args.joinUrl}`;
}

export function formatGroupRequestTweet(input: GroupTweetInput): string {
  const handle = normalizeGroupXHandle(input.requesterXHandle);
  if (!handle) {
    throw new Error("A valid requester X handle is required.");
  }
  const city: GroupTweetCity =
    input.city === "melbourne" ? "melbourne" : "sydney";
  const conf = getConferenceOption(input.conference, city);

  if (input.sourceType === "table_drop") {
    const groupSize = Number.isFinite(input.groupSize)
      ? Math.max(2, Math.min(12, Math.round(input.groupSize)))
      : 4;
    const budget = sanitizeTweetTextFragment(input.budgetTier, 6) || "$$";
    const intro = `🍽️ ${handle} is looking for ${conf.article} ${conf.tweetTag} group (${groupSize} seats, ${budget})`;

    const lookingFor =
      sanitizeTweetTextFragment(input.lookingFor, 70) ||
      "dinner/coffee companions";
    const cuisines = Array.isArray(input.preferredCuisines)
      ? input.preferredCuisines
          .slice(0, 2)
          .map((c) => sanitizeTweetTextFragment(c, 28))
          .filter(Boolean)
          .join("/")
      : "";
    const areaShort = sanitizeTweetTextFragment(
      String(input.area ?? "").split("/")[0] ?? "",
      32
    );
    const timeWindow = sanitizeTweetTextFragment(input.timeWindow, 40);
    const dietary =
      input.dietary && input.dietary !== "No restrictions"
        ? sanitizeTweetTextFragment(input.dietary, 24)
        : "";
    const firstTable = input.firstTableOptIn ? "50% First Table" : "";
    const researchTrack =
      input.researchTrack && input.researchTrack !== "Any / Open"
        ? sanitizeTweetTextFragment(input.researchTrack, 32)
        : "";
    const rawVibe = sanitizeTweetTextFragment(input.vibeNote, 60);
    const vibe =
      rawVibe &&
      rawVibe.toLowerCase() !==
        "in sydney for neurips week and down for great food."
        ? rawVibe
        : "";

    const joinUrl =
      city === "melbourne"
        ? "https://wheresgood.food/?tab=match&city=melbourne"
        : "https://wheresgood.food/?tab=match";

    return fitSegmentsWithinLimit({
      intro,
      segments: [
        lookingFor,
        cuisines,
        areaShort,
        timeWindow,
        dietary,
        firstTable,
        researchTrack,
        vibe
      ],
      ctaPrefix: ". Join: ",
      joinUrl
    });
  }

  const seatsTotal = Number.isFinite(input.seatsTotal)
    ? Math.max(2, Math.min(120, Math.round(input.seatsTotal)))
    : 4;
  const venueName =
    sanitizeTweetTextFragment(input.venueName, 45) ||
    (city === "melbourne" ? "Melbourne spot" : "Sydney spot");
  const neighborhood = sanitizeTweetTextFragment(input.neighborhood, 28);
  const dealTag =
    input.bookingMode === "host_first_table"
      ? " · 50% First Table"
      : input.bookingMode === "host_eatclub"
        ? " · EatClub"
        : "";
  const locSummary = neighborhood
    ? `${neighborhood}, ${seatsTotal} seats${dealTag}`
    : `${seatsTotal} seats${dealTag}`;
  const intro = `🍽️ ${handle} is hosting ${conf.article} ${conf.tweetTag} group table at ${venueName} (${locSummary})`;

  const dateGroup = sanitizeTweetTextFragment(input.dateGroup, 24);
  const timeLabel = sanitizeTweetTextFragment(input.timeLabel, 16);
  const when =
    dateGroup && timeLabel
      ? `${dateGroup} at ${timeLabel}`
      : dateGroup || timeLabel;

  const desc = sanitizeTweetTextFragment(input.description, 85);
  const title = sanitizeTweetTextFragment(input.title, 70);
  const genericTitles = new Set([
    venueName.toLowerCase(),
    `table at ${venueName.toLowerCase()}`,
    `neurips table at ${venueName.toLowerCase()}`,
    `melbourne table at ${venueName.toLowerCase()}`
  ]);
  const intentDetail =
    desc || (!genericTitles.has(title.toLowerCase()) ? title : "");

  const rawSourceId = typeof input.sourceId === "string" ? input.sourceId.trim() : "";
  const safeSourceId = SAFE_MEETUP_ID_RE.test(rawSourceId) ? rawSourceId : "";
  const joinUrl = `https://wheresgood.food/?tab=meetups${
    safeSourceId ? `&table=${encodeURIComponent(safeSourceId)}` : ""
  }${city === "melbourne" ? "&city=melbourne" : ""}`;

  return fitSegmentsWithinLimit({
    intro,
    segments: [intentDetail, when],
    ctaPrefix: ". Claim a seat: ",
    joinUrl
  });
}

export function buildXIntentPostUrl(tweetText: string): string {
  const qs = new URLSearchParams({ text: tweetText });
  return `https://x.com/intent/post?${qs.toString()}`;
}

function fnv1a32(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function computeGroupTweetDedupeKey(args: {
  userId: string;
  sourceType: "table_drop" | "meetup";
  requesterXHandle: string;
  conference: ConferenceId;
  fingerprint: string;
}): string {
  const normalized = [
    args.userId.trim(),
    args.sourceType,
    args.requesterXHandle.trim().toLowerCase(),
    args.conference,
    args.fingerprint.trim().toLowerCase()
  ].join("|");
  const partA = fnv1a32(normalized, 0x811c9dc5);
  const partB = fnv1a32(`v2:${normalized}`, 0x9e3779b9);
  return `${args.userId.trim()}:${args.sourceType}:${partA}${partB}`;
}

export function rfc3986Encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

export function buildOAuth1SignatureBaseString(params: {
  method: string;
  url: string;
  oauthParams: Record<string, string>;
}): string {
  const pairs = Object.entries(params.oauthParams)
    .map(
      ([k, v]) => [rfc3986Encode(k), rfc3986Encode(v)] as const
    )
    .sort((a, b) => {
      if (a[0] < b[0]) return -1;
      if (a[0] > b[0]) return 1;
      if (a[1] < b[1]) return -1;
      if (a[1] > b[1]) return 1;
      return 0;
    });
  const paramString = pairs.map(([k, v]) => `${k}=${v}`).join("&");
  return `${params.method.toUpperCase()}&${rfc3986Encode(params.url)}&${rfc3986Encode(paramString)}`;
}

export function buildOAuth1AuthorizationHeader(params: {
  method: string;
  url: string;
  apiKey: string;
  apiSecret: string;
  accessToken: string;
  accessTokenSecret: string;
  nonce: string;
  timestampSec: string;
  signHmacSha1Base64: (signingKey: string, baseString: string) => string;
}): string {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: params.apiKey,
    oauth_nonce: params.nonce,
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: params.timestampSec,
    oauth_token: params.accessToken,
    oauth_version: "1.0"
  };

  const baseString = buildOAuth1SignatureBaseString({
    method: params.method,
    url: params.url,
    oauthParams
  });
  const signingKey = `${rfc3986Encode(params.apiSecret)}&${rfc3986Encode(params.accessTokenSecret)}`;
  const signature = params.signHmacSha1Base64(signingKey, baseString);

  const headerPairs = Object.entries({
    ...oauthParams,
    oauth_signature: signature
  })
    .map(([k, v]) => [rfc3986Encode(k), rfc3986Encode(v)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => `${k}="${v}"`)
    .join(", ");

  return `OAuth ${headerPairs}`;
}
