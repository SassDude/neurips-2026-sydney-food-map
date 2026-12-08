import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readStreamTextBounded } from "./ssrf";

const X_USERNAME_RE = /^[A-Za-z0-9_]{1,15}$/;
const NUMERIC_ID_RE = /^[0-9]{1,20}$/;
const ALLOWED_X_API_HOSTS = new Set(["api.x.com", "api.twitter.com"]);
const MAX_X_RESPONSE_BYTES = 2 * 1024 * 1024;
const X_HTTP_URL_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

export interface XMentionGeo {
  coordinates?: [number, number]; // GeoJSON [lng, lat]
  placeId?: string;
  placeName?: string;
  placeFullName?: string;
  placeType?: string;
  countryCode?: string;
  country?: string;
  bbox?: [number, number, number, number]; // [westLng, southLat, eastLng, northLat]
}

export interface XMentionParentTweet {
  id: string;
  authorId?: string;
  authorHandle?: string;
  text: string;
  urls: string[];
}

export interface XMentionInput {
  id: string;
  authorId: string;
  authorHandle: string;
  authorName?: string;
  authorLocation?: string;
  conversationId?: string;
  inReplyToUserId?: string;
  text: string;
  displayTextRange?: [number, number];
  createdAt?: string;
  urls: string[];
  geo?: XMentionGeo;
  isRetweet?: boolean;
  parentTweet?: XMentionParentTweet;
  quotedTweet?: XMentionParentTweet;
}

function extractValidDisplayTextRange(
  raw: unknown
): [number, number] | undefined {
  if (!Array.isArray(raw) || raw.length !== 2) return undefined;
  const start = raw[0];
  const end = raw[1];
  if (
    typeof start === "number" &&
    typeof end === "number" &&
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    start <= end
  ) {
    return [start, end];
  }
  return undefined;
}

export interface XBotEnvConfig {
  botHandle: string;
  botUserId?: string;
  bearerToken?: string;
  userAccessToken?: string;
  apiKey?: string;
  apiSecret?: string;
  accessToken?: string;
  accessTokenSecret?: string;
  webhookSecret?: string;
  apiBase: string;
}

export function isValidTweetId(raw: string | undefined | null): boolean {
  return typeof raw === "string" && NUMERIC_ID_RE.test(raw.trim());
}

export function isValidXUsername(raw: string | undefined | null): boolean {
  if (typeof raw !== "string") return false;
  return X_USERNAME_RE.test(raw.trim().replace(/^@+/, ""));
}

export function assertAllowedXApiUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid X API URL.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== "https:" ||
    !ALLOWED_X_API_HOSTS.has(host) ||
    parsed.port !== "" ||
    parsed.username ||
    parsed.password ||
    !parsed.pathname.startsWith("/2/")
  ) {
    throw new Error("Disallowed X API endpoint URL.");
  }
  return parsed;
}

export function percentEncodeOAuth1(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

export function buildOAuth1AuthorizationHeader(params: {
  method: string;
  url: string;
  apiKey: string;
  apiSecret: string;
  accessToken: string;
  accessTokenSecret: string;
  nonce?: string;
  timestamp?: string;
}): string {
  const parsed = assertAllowedXApiUrl(params.url);
  const nonce = params.nonce ?? randomBytes(16).toString("hex");
  const timestamp =
    params.timestamp ?? String(Math.floor(Date.now() / 1000));

  const oauthParams: Array<[string, string]> = [
    ["oauth_consumer_key", params.apiKey],
    ["oauth_nonce", nonce],
    ["oauth_signature_method", "HMAC-SHA1"],
    ["oauth_timestamp", timestamp],
    ["oauth_token", params.accessToken],
    ["oauth_version", "1.0"]
  ];

  const allParams: Array<[string, string]> = [...oauthParams];
  parsed.searchParams.forEach((value, key) => {
    allParams.push([key, value]);
  });

  const encodedSorted = allParams
    .map(
      ([k, v]) =>
        [percentEncodeOAuth1(k), percentEncodeOAuth1(v)] as [string, string]
    )
    .sort((a, b) =>
      a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])
    );

  const paramString = encodedSorted.map(([k, v]) => `${k}=${v}`).join("&");
  const baseUrl = `${parsed.origin}${parsed.pathname}`;
  const signatureBaseString = [
    params.method.toUpperCase(),
    percentEncodeOAuth1(baseUrl),
    percentEncodeOAuth1(paramString)
  ].join("&");

  const signingKey = `${percentEncodeOAuth1(params.apiSecret)}&${percentEncodeOAuth1(params.accessTokenSecret)}`;
  const signature = createHmac("sha1", signingKey)
    .update(signatureBaseString)
    .digest("base64");

  const headerPairs = [
    ...oauthParams,
    ["oauth_signature", signature] as [string, string]
  ]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(
      ([k, v]) => `${percentEncodeOAuth1(k)}="${percentEncodeOAuth1(v)}"`
    );

  return `OAuth ${headerPairs.join(", ")}`;
}

export function computeWebhookCrcResponse(
  crcToken: string,
  secret: string
): string {
  const digest = createHmac("sha256", secret)
    .update(crcToken)
    .digest("base64");
  return `sha256=${digest}`;
}

export function verifyWebhookSignature(
  rawBody: string | Buffer,
  headerValue: string | null,
  secret: string
): boolean {
  if (!secret || !headerValue) return false;
  const trimmed = headerValue.trim();
  if (!trimmed.startsWith("sha256=")) return false;
  const expected = `sha256=${createHmac("sha256", secret).update(rawBody).digest("base64")}`;
  const a = Buffer.from(trimmed, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function getXBotConfigFromEnv(
  env: Record<string, string | undefined> = process.env
): XBotEnvConfig {
  const rawHandle = (env.X_BOT_HANDLE || "wheresgoodfood")
    .trim()
    .replace(/^@+/, "");
  const botHandle = X_USERNAME_RE.test(rawHandle)
    ? rawHandle
    : "wheresgoodfood";
  const rawBotId = env.X_BOT_USER_ID?.trim();
  const botUserId = isValidTweetId(rawBotId) ? rawBotId : undefined;
  const apiKey = (env.X_API_KEY || env.X_CONSUMER_KEY)?.trim() || undefined;
  const apiSecret =
    (env.X_API_SECRET || env.X_CONSUMER_SECRET)?.trim() || undefined;
  const accessToken = env.X_ACCESS_TOKEN?.trim() || undefined;
  const accessTokenSecret = env.X_ACCESS_TOKEN_SECRET?.trim() || undefined;

  return {
    botHandle,
    botUserId,
    bearerToken: env.X_BEARER_TOKEN?.trim() || undefined,
    userAccessToken: env.X_USER_ACCESS_TOKEN?.trim() || undefined,
    apiKey,
    apiSecret,
    accessToken,
    accessTokenSecret,
    webhookSecret:
      env.X_WEBHOOK_SECRET?.trim() || apiSecret || undefined,
    apiBase: "https://api.x.com/2"
  };
}

export class XApiHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "XApiHttpError";
    this.status = status;
  }
}

export function computePkceCodeChallenge(verifier: string): string {
  const clean = verifier.trim();
  if (!clean) {
    throw new Error("PKCE code_verifier is required.");
  }
  return createHash("sha256").update(clean, "utf8").digest("base64url");
}

export function buildXOAuth2AuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  scopes?: string | string[];
}): string {
  const clientId = params.clientId.trim();
  const state = params.state.trim();
  const codeChallenge = params.codeChallenge.trim();
  if (!clientId || !state || !codeChallenge) {
    throw new Error("Missing required OAuth 2.0 authorization parameters.");
  }
  const parsedRedirect = new URL(params.redirectUri.trim());
  if (
    parsedRedirect.protocol !== "https:" ||
    parsedRedirect.username ||
    parsedRedirect.password
  ) {
    throw new Error("OAuth 2.0 redirectUri must be HTTPS.");
  }

  const rawScopes = Array.isArray(params.scopes)
    ? params.scopes.join(" ")
    : params.scopes ??
      "tweet.read tweet.write users.read media.write offline.access";
  const scopeStr = rawScopes
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
  if (!scopeStr) {
    throw new Error("OAuth 2.0 scopes cannot be empty.");
  }

  const qs = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: parsedRedirect.toString(),
    scope: scopeStr,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256"
  });
  return `https://x.com/i/oauth2/authorize?${qs.toString()}`;
}

export function hasXOAuth1Credentials(config: XBotEnvConfig): boolean {
  return Boolean(
    config.apiKey &&
      config.apiSecret &&
      config.accessToken &&
      config.accessTokenSecret
  );
}

export function hasXReadCredentials(config: XBotEnvConfig): boolean {
  return Boolean(
    config.bearerToken ||
      config.userAccessToken ||
      hasXOAuth1Credentials(config)
  );
}

export function hasXWriteCredentials(config: XBotEnvConfig): boolean {
  return Boolean(
    config.userAccessToken ||
      hasXOAuth1Credentials(config)
  );
}

function getAuthHeaderForRead(
  config: XBotEnvConfig,
  method: string,
  url: string
): string | null {
  if (
    config.apiKey &&
    config.apiSecret &&
    config.accessToken &&
    config.accessTokenSecret
  ) {
    return buildOAuth1AuthorizationHeader({
      method,
      url,
      apiKey: config.apiKey,
      apiSecret: config.apiSecret,
      accessToken: config.accessToken,
      accessTokenSecret: config.accessTokenSecret
    });
  }
  if (config.userAccessToken) return `Bearer ${config.userAccessToken}`;
  if (config.bearerToken) return `Bearer ${config.bearerToken}`;
  return null;
}

function getAuthHeaderForWrite(
  config: XBotEnvConfig,
  method: string,
  url: string
): string | null {
  if (
    config.apiKey &&
    config.apiSecret &&
    config.accessToken &&
    config.accessTokenSecret
  ) {
    return buildOAuth1AuthorizationHeader({
      method,
      url,
      apiKey: config.apiKey,
      apiSecret: config.apiSecret,
      accessToken: config.accessToken,
      accessTokenSecret: config.accessTokenSecret
    });
  }
  if (config.userAccessToken) return `Bearer ${config.userAccessToken}`;
  return null;
}

export async function resolveBotUserId(
  config: XBotEnvConfig,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<string> {
  if (config.botUserId && isValidTweetId(config.botUserId)) {
    return config.botUserId;
  }
  if (!X_USERNAME_RE.test(config.botHandle)) {
    throw new Error("Invalid X bot handle.");
  }
  const url = `${config.apiBase}/users/by/username/${encodeURIComponent(config.botHandle)}`;
  assertAllowedXApiUrl(url);
  const authHeader = getAuthHeaderForRead(config, "GET", url);
  if (!authHeader) {
    throw new Error("Missing X API read credentials.");
  }

  const resp = await fetchImpl(url, {
    method: "GET",
    headers: {
      Authorization: authHeader,
      Accept: "application/json",
      "User-Agent": "wheresgood-x-bot/1.0"
    },
    redirect: "error",
    signal: AbortSignal.timeout(12_000)
  });
  const text = await readStreamTextBounded(resp, MAX_X_RESPONSE_BYTES);
  if (!resp.ok) {
    throw new XApiHttpError(
      `Failed to resolve bot user ID (HTTP ${resp.status}).`,
      resp.status
    );
  }
  const json = JSON.parse(text) as { data?: { id?: string } };
  const id = json.data?.id;
  if (!isValidTweetId(id)) {
    throw new Error("X API returned invalid bot user ID.");
  }
  return id!;
}

function extractUrlsFromTweetEntities(
  rawText: string,
  entities: unknown
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const tcoMapped = new Set<string>();

  if (entities && typeof entities === "object") {
    const rawUrls = (entities as { urls?: unknown }).urls;
    if (Array.isArray(rawUrls)) {
      for (const entry of rawUrls) {
        if (!entry || typeof entry !== "object") continue;
        const obj = entry as {
          url?: unknown;
          expanded_url?: unknown;
          unwound_url?: unknown;
        };
        const shortUrl = typeof obj.url === "string" ? obj.url.trim() : "";
        const expanded =
          typeof obj.unwound_url === "string" && obj.unwound_url.trim()
            ? obj.unwound_url.trim()
            : typeof obj.expanded_url === "string" && obj.expanded_url.trim()
              ? obj.expanded_url.trim()
              : "";
        if (shortUrl && expanded && shortUrl !== expanded) {
          tcoMapped.add(shortUrl);
        }
        const cand = expanded || shortUrl;
        if (cand && /^https?:\/\//i.test(cand) && !seen.has(cand)) {
          try {
            const parsed = new URL(cand);
            if (parsed.hostname.toLowerCase() === "t.co") continue;
            seen.add(cand);
            out.push(cand);
          } catch {
            // ignore invalid URL
          }
        }
      }
    }
  }

  const inlineMatches = rawText.match(X_HTTP_URL_RE) ?? [];
  for (const found of inlineMatches) {
    const cleaned = found.replace(/[.,;:!?)]+$/, "");
    if (!cleaned || tcoMapped.has(cleaned) || seen.has(cleaned)) continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.hostname.toLowerCase() === "t.co") continue;
      seen.add(cleaned);
      out.push(cleaned);
    } catch {
      // ignore invalid URL
    }
  }

  return out;
}

export function parseV2MentionsPayload(payload: unknown): XMentionInput[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as {
    data?: unknown[];
    includes?: {
      users?: Array<{ id?: string; username?: string; name?: string; location?: string }>;
      places?: Array<{
        id?: string;
        name?: string;
        full_name?: string;
        place_type?: string;
        country_code?: string;
        country?: string;
        geo?: { bbox?: number[] };
      }>;
      tweets?: Array<{
        id?: string;
        author_id?: string;
        text?: string;
        entities?: unknown;
      }>;
    };
  };

  if (!Array.isArray(obj.data)) return [];

  const usersById = new Map<
    string,
    { username: string; name?: string; location?: string }
  >();
  for (const u of obj.includes?.users ?? []) {
    if (u && typeof u.id === "string" && typeof u.username === "string") {
      usersById.set(u.id, {
        username: u.username,
        name: u.name,
        location: u.location
      });
    }
  }

  const placesById = new Map<string, XMentionGeo>();
  for (const p of obj.includes?.places ?? []) {
    if (!p || typeof p.id !== "string") continue;
    const rawBbox = p.geo?.bbox;
    const validBbox =
      Array.isArray(rawBbox) &&
      rawBbox.length === 4 &&
      rawBbox.every((n) => typeof n === "number" && Number.isFinite(n))
        ? ([rawBbox[0], rawBbox[1], rawBbox[2], rawBbox[3]] as [
            number,
            number,
            number,
            number
          ])
        : undefined;
    placesById.set(p.id, {
      placeId: p.id,
      placeName: p.name,
      placeFullName: p.full_name,
      placeType: p.place_type,
      countryCode: p.country_code,
      country: p.country,
      ...(validBbox ? { bbox: validBbox } : {})
    });
  }

  const includedTweetsById = new Map<string, XMentionParentTweet>();
  for (const t of obj.includes?.tweets ?? []) {
    if (!t || typeof t.id !== "string" || !isValidTweetId(t.id)) continue;
    const author = t.author_id ? usersById.get(t.author_id) : undefined;
    const rawText = typeof t.text === "string" ? t.text : "";
    includedTweetsById.set(t.id, {
      id: t.id,
      authorId: t.author_id,
      authorHandle: author ? `@${author.username}` : undefined,
      text: rawText,
      urls: extractUrlsFromTweetEntities(rawText, t.entities)
    });
  }

  const out: XMentionInput[] = [];
  for (const raw of obj.data) {
    if (!raw || typeof raw !== "object") continue;
    const t = raw as {
      id?: string;
      author_id?: string;
      conversation_id?: string;
      in_reply_to_user_id?: string;
      text?: string;
      display_text_range?: unknown;
      created_at?: string;
      entities?: unknown;
      geo?: {
        place_id?: string;
        coordinates?: { type?: string; coordinates?: unknown };
      };
      referenced_tweets?: Array<{ type?: string; id?: string }>;
    };
    if (!isValidTweetId(t.id) || !isValidTweetId(t.author_id)) continue;
    const user = usersById.get(t.author_id!);
    const username = user?.username ?? "unknown";
    if (!X_USERNAME_RE.test(username)) continue;

    const rawText = typeof t.text === "string" ? t.text : "";
    const displayTextRange = extractValidDisplayTextRange(t.display_text_range);
    const refs = Array.isArray(t.referenced_tweets) ? t.referenced_tweets : [];
    const isRetweet = refs.some((r) => r.type === "retweeted");
    const repliedRef = refs.find((r) => r.type === "replied_to");
    const quotedRef = refs.find((r) => r.type === "quoted");

    const placeGeo = t.geo?.place_id
      ? placesById.get(t.geo.place_id)
      : undefined;
    const rawCoords = t.geo?.coordinates?.coordinates;
    const validCoords =
      Array.isArray(rawCoords) &&
      rawCoords.length === 2 &&
      typeof rawCoords[0] === "number" &&
      typeof rawCoords[1] === "number" &&
      Number.isFinite(rawCoords[0]) &&
      Number.isFinite(rawCoords[1])
        ? ([rawCoords[0], rawCoords[1]] as [number, number])
        : undefined;

    const geo: XMentionGeo | undefined =
      placeGeo || validCoords
        ? {
            ...(placeGeo ?? {}),
            ...(validCoords ? { coordinates: validCoords } : {})
          }
        : undefined;

    out.push({
      id: t.id!,
      authorId: t.author_id!,
      authorHandle: `@${username}`,
      authorName: user?.name,
      authorLocation: user?.location,
      conversationId: isValidTweetId(t.conversation_id)
        ? t.conversation_id
        : undefined,
      inReplyToUserId: isValidTweetId(t.in_reply_to_user_id)
        ? t.in_reply_to_user_id
        : undefined,
      text: rawText,
      ...(displayTextRange ? { displayTextRange } : {}),
      createdAt: t.created_at,
      urls: extractUrlsFromTweetEntities(rawText, t.entities),
      ...(geo ? { geo } : {}),
      ...(isRetweet ? { isRetweet: true } : {}),
      ...(repliedRef?.id && includedTweetsById.has(repliedRef.id)
        ? { parentTweet: includedTweetsById.get(repliedRef.id) }
        : {}),
      ...(quotedRef?.id && includedTweetsById.has(quotedRef.id)
        ? { quotedTweet: includedTweetsById.get(quotedRef.id) }
        : {})
    });
  }

  out.sort((a, b) => {
    const ba = BigInt(a.id);
    const bb = BigInt(b.id);
    return ba < bb ? -1 : ba > bb ? 1 : 0;
  });

  return out;
}

export async function fetchMentions(
  config: XBotEnvConfig,
  opts: { userId: string; sinceId?: string | null; maxResults?: number },
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<XMentionInput[]> {
  if (!isValidTweetId(opts.userId)) {
    throw new Error("Invalid bot userId.");
  }
  const maxResults = Math.min(100, Math.max(5, Math.floor(opts.maxResults ?? 20)));
  const search = new URLSearchParams({
    max_results: String(maxResults),
    "tweet.fields":
      "created_at,author_id,conversation_id,in_reply_to_user_id,referenced_tweets,entities,geo,public_metrics",
    expansions:
      "author_id,geo.place_id,referenced_tweets.id,referenced_tweets.id.author_id",
    "place.fields": "full_name,name,country,country_code,geo,place_type",
    "user.fields": "username,name,location"
  });
  if (opts.sinceId && isValidTweetId(opts.sinceId)) {
    search.set("since_id", opts.sinceId.trim());
  }

  const url = `${config.apiBase}/users/${opts.userId.trim()}/mentions?${search.toString()}`;
  assertAllowedXApiUrl(url);
  const authHeader = getAuthHeaderForRead(config, "GET", url);
  if (!authHeader) {
    throw new Error("Missing X API read credentials.");
  }

  const resp = await fetchImpl(url, {
    method: "GET",
    headers: {
      Authorization: authHeader,
      Accept: "application/json",
      "User-Agent": "wheresgood-x-bot/1.0"
    },
    redirect: "error",
    signal: AbortSignal.timeout(12_000)
  });

  const text = await readStreamTextBounded(resp, MAX_X_RESPONSE_BYTES);
  if (!resp.ok) {
    throw new XApiHttpError(
      `X API mentions fetch failed (HTTP ${resp.status}).`,
      resp.status
    );
  }

  const payload = JSON.parse(text) as unknown;
  return parseV2MentionsPayload(payload);
}

export async function postReplyTweet(
  config: XBotEnvConfig,
  args: { inReplyToTweetId: string; text: string },
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{ tweetId: string; text: string }> {
  if (!isValidTweetId(args.inReplyToTweetId)) {
    throw new Error("Invalid target tweet ID for reply.");
  }
  const fittedText =
    measureWeightedTweetLength(args.text) <= 280
      ? args.text
      : fitReplyToTweetLimit(args.text.split("\n"), 278);

  const url = `${config.apiBase}/tweets`;
  assertAllowedXApiUrl(url);
  const authHeader = getAuthHeaderForWrite(config, "POST", url);
  if (!authHeader) {
    throw new Error("Missing X API user write credentials.");
  }

  const resp = await fetchImpl(url, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "wheresgood-x-bot/1.0"
    },
    body: JSON.stringify({
      text: fittedText,
      reply: {
        in_reply_to_tweet_id: args.inReplyToTweetId.trim()
      }
    }),
    redirect: "error",
    signal: AbortSignal.timeout(12_000)
  });

  const respText = await readStreamTextBounded(resp, MAX_X_RESPONSE_BYTES);
  if (!resp.ok) {
    throw new XApiHttpError(
      `X API reply post failed (HTTP ${resp.status}).`,
      resp.status
    );
  }
  const parsed = JSON.parse(respText) as { data?: { id?: string } };
  const replyId = parsed.data?.id;
  if (!isValidTweetId(replyId)) {
    throw new Error("X API reply post returned invalid tweet ID.");
  }
  return { tweetId: replyId!, text: fittedText };
}

function parseWebhookSingleTweet(raw: unknown): XMentionParentTweet | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as {
    id_str?: string;
    id?: string | number;
    full_text?: string;
    text?: string;
    user?: { id_str?: string; screen_name?: string };
    entities?: unknown;
  };
  const tid = String(obj.id_str ?? obj.id ?? "").trim();
  if (!isValidTweetId(tid)) return undefined;
  const text = String(obj.full_text ?? obj.text ?? "");
  const screenName = obj.user?.screen_name;
  return {
    id: tid,
    authorId: isValidTweetId(obj.user?.id_str) ? obj.user?.id_str : undefined,
    authorHandle:
      screenName && X_USERNAME_RE.test(screenName)
        ? `@${screenName}`
        : undefined,
    text,
    urls: extractUrlsFromTweetEntities(text, obj.entities)
  };
}

export function parseAccountActivityWebhookPayload(
  payload: unknown
): XMentionInput[] {
  if (!payload || typeof payload !== "object") return [];
  const events = (payload as { tweet_create_events?: unknown }).tweet_create_events;
  if (!Array.isArray(events)) return [];

  const out: XMentionInput[] = [];
  for (const item of events) {
    if (!item || typeof item !== "object") continue;
    const ev = item as {
      id_str?: string;
      id?: string | number;
      full_text?: string;
      text?: string;
      display_text_range?: unknown;
      created_at?: string;
      in_reply_to_status_id_str?: string;
      in_reply_to_user_id_str?: string;
      retweeted_status?: unknown;
      quoted_status?: unknown;
      user?: {
        id_str?: string;
        screen_name?: string;
        name?: string;
        location?: string;
      };
      entities?: unknown;
      coordinates?: { coordinates?: unknown };
      geo?: { coordinates?: unknown };
      place?: {
        id?: string;
        name?: string;
        full_name?: string;
        place_type?: string;
        country_code?: string;
        country?: string;
        bounding_box?: { coordinates?: unknown };
      };
    };

    const tid = String(ev.id_str ?? ev.id ?? "").trim();
    const authorId = String(ev.user?.id_str ?? "").trim();
    const screenName = String(ev.user?.screen_name ?? "").trim();
    if (!isValidTweetId(tid) || !isValidTweetId(authorId) || !X_USERNAME_RE.test(screenName)) {
      continue;
    }

    const text = String(ev.full_text ?? ev.text ?? "");
    const displayTextRange = extractValidDisplayTextRange(ev.display_text_range);
    let coords: [number, number] | undefined;
    const geoJsonCoords = ev.coordinates?.coordinates;
    if (
      Array.isArray(geoJsonCoords) &&
      geoJsonCoords.length === 2 &&
      typeof geoJsonCoords[0] === "number" &&
      typeof geoJsonCoords[1] === "number"
    ) {
      coords = [geoJsonCoords[0], geoJsonCoords[1]];
    } else if (
      Array.isArray(ev.geo?.coordinates) &&
      ev.geo.coordinates.length === 2 &&
      typeof ev.geo.coordinates[0] === "number" &&
      typeof ev.geo.coordinates[1] === "number"
    ) {
      // Legacy v1.1 `geo.coordinates` is [lat, lng]; convert to GeoJSON [lng, lat].
      coords = [ev.geo.coordinates[1], ev.geo.coordinates[0]];
    }

    let bbox: [number, number, number, number] | undefined;
    const ring = (ev.place?.bounding_box?.coordinates as unknown[] | undefined)?.[0];
    if (Array.isArray(ring) && ring.length >= 3) {
      const lngs: number[] = [];
      const lats: number[] = [];
      for (const pt of ring) {
        if (
          Array.isArray(pt) &&
          pt.length === 2 &&
          typeof pt[0] === "number" &&
          typeof pt[1] === "number"
        ) {
          lngs.push(pt[0]);
          lats.push(pt[1]);
        }
      }
      if (lngs.length > 0 && lats.length > 0) {
        bbox = [
          Math.min(...lngs),
          Math.min(...lats),
          Math.max(...lngs),
          Math.max(...lats)
        ];
      }
    }

    const geo: XMentionGeo | undefined =
      coords || ev.place
        ? {
            ...(coords ? { coordinates: coords } : {}),
            ...(ev.place
              ? {
                  placeId: ev.place.id,
                  placeName: ev.place.name,
                  placeFullName: ev.place.full_name,
                  placeType: ev.place.place_type,
                  countryCode: ev.place.country_code,
                  country: ev.place.country,
                  ...(bbox ? { bbox } : {})
                }
              : {})
          }
        : undefined;

    const quotedTweet = parseWebhookSingleTweet(ev.quoted_status);

    out.push({
      id: tid,
      authorId,
      authorHandle: `@${screenName}`,
      authorName: ev.user?.name,
      authorLocation: ev.user?.location,
      inReplyToUserId: isValidTweetId(ev.in_reply_to_user_id_str)
        ? ev.in_reply_to_user_id_str
        : undefined,
      text,
      ...(displayTextRange ? { displayTextRange } : {}),
      createdAt: ev.created_at,
      urls: extractUrlsFromTweetEntities(text, ev.entities),
      ...(geo ? { geo } : {}),
      ...(ev.retweeted_status ? { isRetweet: true } : {}),
      ...(quotedTweet ? { quotedTweet } : {})
    });
  }

  return out;
}

export function stripUnsafeMentions(raw: string): string {
  return String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ")
    .replace(/@([A-Za-z0-9_.-]+)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function measureWeightedTweetLength(text: string): number {
  let total = 0;
  let lastIndex = 0;
  X_HTTP_URL_RE.lastIndex = 0;

  const measureSegment = (seg: string): number => {
    let sum = 0;
    for (const ch of seg) {
      const cp = ch.codePointAt(0) ?? 0;
      sum += cp <= 0x7f ? 1 : 2;
    }
    return sum;
  };

  let match: RegExpExecArray | null;
  while ((match = X_HTTP_URL_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      total += measureSegment(text.slice(lastIndex, match.index));
    }
    total += 23;
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    total += measureSegment(text.slice(lastIndex));
  }
  return total;
}

function truncateLineWithoutCuttingUrl(line: string, maxWeight: number): string {
  if (measureWeightedTweetLength(line) <= maxWeight) return line;
  const words = line.split(/\s+/);
  let out = "";
  for (const word of words) {
    const candidate = out ? `${out} ${word}` : word;
    if (measureWeightedTweetLength(`${candidate}...`) <= maxWeight) {
      out = candidate;
    } else {
      break;
    }
  }
  if (out) return `${out}...`;

  // Fallback character-by-character safe truncation when no space fits (skip if it's a pure URL)
  if (/^https?:\/\//i.test(line.trim())) {
    return line.trim();
  }
  let chars = "";
  for (const ch of line) {
    if (measureWeightedTweetLength(`${chars}${ch}...`) > maxWeight) break;
    chars += ch;
  }
  return chars ? `${chars}...` : "";
}

export function fitReplyToTweetLimit(
  lines: string[],
  maxWeight = 278
): string {
  const cleanedLines = lines
    .map((l) => l.replace(/[\r\n]+/g, " ").trim())
    .filter(Boolean);
  if (cleanedLines.length === 0) return "";

  const chosen: string[] = [];
  for (const line of cleanedLines) {
    const candidate = [...chosen, line].join("\n");
    if (measureWeightedTweetLength(candidate) <= maxWeight) {
      chosen.push(line);
    } else if (chosen.length === 0) {
      chosen.push(truncateLineWithoutCuttingUrl(line, maxWeight));
      break;
    } else {
      // Allow trailing short link lines if room can be made or skip oversized middle items
      continue;
    }
  }

  let result = chosen.join("\n");
  if (measureWeightedTweetLength(result) > maxWeight) {
    result = truncateLineWithoutCuttingUrl(result, maxWeight);
  }
  return result;
}
