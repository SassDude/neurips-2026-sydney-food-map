"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

// Core Sydney & Melbourne flagship batch audited daily for still-open status, hours, and cross-platform reviews
const DAILY_AUDIT_BATCH: Array<{
  venueId: string;
  name: string;
  address: string;
  cuisine: string;
  neighborhood: string;
  lat?: number;
  lng?: number;
}> = [
  { venueId: "single-o", name: "Single O", address: "60-64 Reservoir St, Surry Hills NSW", cuisine: "Coffee & Brunch", neighborhood: "Surry Hills", lat: -33.88118, lng: 151.209681 },
  { venueId: "sydney-fish-market", name: "Sydney Fish Market", address: "Blackwattle Bay, Sydney NSW", cuisine: "Seafood & Oysters", neighborhood: "Pyrmont", lat: -33.87438, lng: 151.190668 },
  { venueId: "ho-jiak-haymarket", name: "Ho Jiak Haymarket", address: "92 Hay St, Haymarket NSW", cuisine: "Malaysian & SE Asian", neighborhood: "Haymarket", lat: -33.8793, lng: 151.203676 },
  { venueId: "bistecca", name: "Bistecca", address: "3 Dalley St, Sydney NSW", cuisine: "Steakhouse & Grill", neighborhood: "Sydney CBD", lat: -33.86415, lng: 151.2078 },
  { venueId: "paramount-coffee-project", name: "Paramount Coffee Project", address: "80 Commonwealth St, Surry Hills NSW", cuisine: "Coffee & Brunch", neighborhood: "Surry Hills", lat: -33.879463, lng: 151.211107 },
  { venueId: "firedoor", name: "Firedoor", address: "23-33 Mary St, Surry Hills NSW", cuisine: "Steakhouse & Grill", neighborhood: "Surry Hills", lat: -33.881561, lng: 151.209892 },
  { venueId: "the-gidley", name: "The Gidley", address: "161 King St, Sydney NSW", cuisine: "Steakhouse & Grill", neighborhood: "Sydney CBD", lat: -33.86918, lng: 151.20985 },
  { venueId: "mr-wong", name: "Mr. Wong", address: "3 Bridge Ln, Sydney NSW", cuisine: "Chinese & Cantonese", neighborhood: "Sydney CBD", lat: -33.86405, lng: 151.20815 },
  { venueId: "restaurant-hubert", name: "Restaurant Hubert", address: "15 Bligh St, Sydney NSW", cuisine: "French & Italian", neighborhood: "Sydney CBD", lat: -33.86544, lng: 151.21048 },
  { venueId: "gelato-messina", name: "Gelato Messina", address: "Darling Square, Sydney NSW", cuisine: "Gelato & Desserts", neighborhood: "Haymarket", lat: -33.862134, lng: 151.20988 },
  { venueId: "chat-thai-haymarket", name: "Chat Thai Haymarket", address: "20 Campbell St, Haymarket NSW", cuisine: "Malaysian & SE Asian", neighborhood: "Haymarket", lat: -33.87912, lng: 151.20638 },
  { venueId: "gumshara-ramen", name: "Gumshara Ramen", address: "9 Kimber Ln, Haymarket NSW", cuisine: "Japanese", neighborhood: "Haymarket", lat: -33.87881, lng: 151.20369 },
  { venueId: "lune-fitzroy", name: "Lune Croissanterie", address: "119 Rose St, Fitzroy VIC", cuisine: "Bakery & Croissants", neighborhood: "Fitzroy" },
  { venueId: "patricia-coffee", name: "Patricia Coffee Brewers", address: "493 Little Bourke St, Melbourne VIC", cuisine: "Coffee & Brunch", neighborhood: "Melbourne CBD" },
  { venueId: "bakemono-bakers", name: "Bakemono Bakers", address: "273 Little Lonsdale St, Melbourne VIC", cuisine: "Bakery & Croissants", neighborhood: "Melbourne CBD" },
  { venueId: "gimlet-cavendish-house", name: "Gimlet at Cavendish House", address: "33 Russell St, Melbourne VIC", cuisine: "French & Italian", neighborhood: "Melbourne CBD" },
  { venueId: "soi-38", name: "Soi 38", address: "38 Royal Ln, Melbourne VIC", cuisine: "Malaysian & SE Asian", neighborhood: "Melbourne CBD" },
  { venueId: "supernormal-melbourne", name: "Supernormal", address: "180 Flinders Ln, Melbourne VIC", cuisine: "Malaysian & SE Asian", neighborhood: "Melbourne CBD" },
  { venueId: "embla-melbourne", name: "Embla", address: "122 Russell St, Melbourne VIC", cuisine: "Pubs & Wine Bars", neighborhood: "Melbourne CBD" },
  { venueId: "proud-mary", name: "Proud Mary", address: "172 Oxford St, Collingwood VIC", cuisine: "Coffee & Brunch", neighborhood: "Collingwood" }
];

function safeUtf8Slice(raw: string, maxChars: number): string {
  const sliced = Array.from(raw).slice(0, maxChars).join("");
  return Buffer.from(sliced, "utf8").toString("utf8");
}

const MAX_UPSTREAM_BODY_BYTES = 256 * 1024;

async function readResponseTextBounded(
  resp: Response,
  maxBytes = MAX_UPSTREAM_BODY_BYTES
): Promise<string> {
  if (!resp.body) {
    const fallback = await resp.text();
    if (Buffer.byteLength(fallback, "utf8") > maxBytes) {
      throw new Error("Upstream response exceeded size limit");
    }
    return fallback;
  }
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("Upstream response exceeded size limit");
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

async function fetchTextBounded(
  url: string,
  init: RequestInit = {},
  timeoutMs = 9000,
  maxBytes = MAX_UPSTREAM_BODY_BYTES
): Promise<string | null> {
  const resp = await fetch(url, {
    ...init,
    redirect: "error",
    signal: init.signal ?? AbortSignal.timeout(timeoutMs)
  });
  if (!resp.ok) return null;
  return await readResponseTextBounded(resp, maxBytes);
}

async function fetchJsonBounded<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 9000,
  maxBytes = MAX_UPSTREAM_BODY_BYTES
): Promise<T | null> {
  const text = await fetchTextBounded(url, init, timeoutMs, maxBytes);
  if (text === null) return null;
  return JSON.parse(text) as T;
}

function safeHttpsExternalUrl(
  raw: string | undefined | null,
  maxLen = 500
): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

function safeIsoDate(raw: string | undefined, fallbackIso: string): string {
  if (!raw) return fallbackIso;
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? new Date(ts).toISOString() : fallbackIso;
}

function sanitizePathSegmentId(
  raw: string | undefined | null,
  pattern: RegExp = /^[A-Za-z0-9_-]{1,128}$/
): string | null {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s || s === "." || s === ".." || !pattern.test(s)) return null;
  return s;
}

function cleanPhoneNumber(raw: string | undefined | null): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!/^\+?[0-9(][0-9 ().\-]{5,24}$/.test(trimmed)) return undefined;
  const digits = trimmed.replace(/[^0-9]/g, "");
  if (digits.length < 6 || digits.length > 20) return undefined;
  return trimmed;
}

export const refreshOpenStatusAndReviews = internalAction({
  args: {},
  handler: async (ctx) => {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "daily-google-places-open-audit",
        status: "skipped",
        refreshedCount: 0,
        closedDetected: [],
        message: "Places open audit skipped."
      });
      return;
    }

    const updates = [];
    const closedDetected: string[] = [];

    try {
      for (const spot of DAILY_AUDIT_BATCH) {
        const json = await fetchJsonBounded<{
          places?: Array<{
            id?: string;
            businessStatus?: string;
            rating?: number;
            userRatingCount?: number;
            googleMapsUri?: string;
            regularOpeningHours?: { weekdayDescriptions?: string[] };
            reviews?: Array<{
              rating?: number;
              text?: { text?: string };
              publishTime?: string;
              authorAttribution?: { displayName?: string };
            }>;
          }>;
        }>(
          "https://places.googleapis.com/v1/places:searchText",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": apiKey,
              "X-Goog-FieldMask":
                "places.id,places.businessStatus,places.rating,places.userRatingCount,places.regularOpeningHours,places.googleMapsUri,places.reviews"
            },
            body: JSON.stringify({
              textQuery: `${spot.name}, ${spot.address}`,
              languageCode: "en",
              maxResultCount: 1
            })
          },
          10000
        );

        if (!json) continue;
        const place = json.places?.[0];
        if (!place) continue;

        const rawStatus = place.businessStatus || "OPERATIONAL";
        const businessStatus:
          | "OPERATIONAL"
          | "CLOSED_TEMPORARILY"
          | "CLOSED_PERMANENTLY"
          | "UNVERIFIED" =
          rawStatus === "CLOSED_PERMANENTLY" ||
          rawStatus === "CLOSED_TEMPORARILY" ||
          rawStatus === "OPERATIONAL"
            ? rawStatus
            : "UNVERIFIED";

        if (businessStatus !== "OPERATIONAL") {
          closedDetected.push(`${spot.name} (${businessStatus})`);
        }

        const topReviews = (place.reviews || [])
          .filter((r) => Boolean(r.text?.text))
          .slice(0, 3)
          .map((r) => ({
            author:
              typeof r.authorAttribution?.displayName === "string" &&
              r.authorAttribution.displayName.trim()
                ? safeUtf8Slice(r.authorAttribution.displayName.trim(), 80)
                : "Google Local Guide",
            ...(typeof r.rating === "number" && Number.isFinite(r.rating)
              ? { rating: r.rating }
              : {}),
            snippet: safeUtf8Slice(String(r.text?.text || ""), 280),
            publishedAt:
              typeof r.publishTime === "string" && r.publishTime
                ? r.publishTime
                : new Date().toISOString(),
            ...(typeof place.googleMapsUri === "string" &&
            place.googleMapsUri.startsWith("https://")
              ? { sourceUrl: place.googleMapsUri }
              : {})
          }));

        const hoursText =
          Array.isArray(place.regularOpeningHours?.weekdayDescriptions) &&
          place.regularOpeningHours.weekdayDescriptions.length > 0
            ? safeUtf8Slice(
                place.regularOpeningHours.weekdayDescriptions
                  .slice(0, 2)
                  .join(" · "),
                200
              )
            : undefined;

        updates.push({
          venueId: spot.venueId,
          name: spot.name,
          address: spot.address,
          cuisine: spot.cuisine,
          neighborhood: spot.neighborhood,
          ...(typeof place.id === "string" && place.id
            ? { googlePlaceId: place.id }
            : {}),
          businessStatus,
          ...(typeof place.rating === "number" && Number.isFinite(place.rating)
            ? {
                googleRating: place.rating,
                sentimentScore: Math.round((place.rating / 5) * 100)
              }
            : {}),
          ...(typeof place.userRatingCount === "number" &&
          Number.isFinite(place.userRatingCount)
            ? { googleReviews: place.userRatingCount }
            : {}),
          ...(hoursText ? { hoursSummary: hoursText } : {}),
          reviews: topReviews
        });
      }

      await ctx.runMutation(internal.venues.applyRefreshBatch, { updates });
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "daily-google-places-open-audit",
        status: "ok",
        refreshedCount: updates.length,
        closedDetected,
        message: `Verified ${updates.length} Sydney & Melbourne spots; ${closedDetected.length} flagged non-operational.`
      });
    } catch (err) {
      console.error("daily-google-places-open-audit error:", err);
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "daily-google-places-open-audit",
        status: "error",
        refreshedCount: updates.length,
        closedDetected,
        message: "Places open audit failed."
      });
    }
  }
});

type VenueMatcher = { venueId: string; keywords: string[] };

// Venue keyword match tables for cross-linking daily trending posts
const SYDNEY_VENUE_MATCHERS: VenueMatcher[] = [
  { venueId: "bistecca", keywords: ["bistecca"] },
  { venueId: "the-gidley", keywords: ["the gidley", "gidley"] },
  { venueId: "restaurant-hubert", keywords: ["restaurant hubert", "hubert"] },
  { venueId: "mr-wong", keywords: ["mr wong", "mr. wong"] },
  { venueId: "firedoor", keywords: ["firedoor"] },
  { venueId: "single-o", keywords: ["single o"] },
  { venueId: "lune-croissanterie", keywords: ["lune croissant", "lune sydney", "lune martin place"] },
  { venueId: "ho-jiak-haymarket", keywords: ["ho jiak"] },
  { venueId: "sydney-fish-market", keywords: ["sydney fish market", "blackwattle bay"] },
  { venueId: "gelato-messina", keywords: ["gelato messina", "messina"] },
  { venueId: "gumshara-ramen", keywords: ["gumshara"] },
  { venueId: "chat-thai-haymarket", keywords: ["chat thai"] },
  { venueId: "marrickville-pork-roll-darling-sq", keywords: ["marrickville pork roll"] },
  { venueId: "paramount-coffee-project", keywords: ["paramount coffee"] },
  { venueId: "ap-bakery-surry-hills", keywords: ["ap bakery", "a.p bakery"] },
  { venueId: "ramblin-rascal-tavern", keywords: ["ramblin rascal"] },
  { venueId: "cantina-ok", keywords: ["cantina ok"] },
  { venueId: "the-baxter-inn", keywords: ["baxter inn"] },
  { venueId: "lankan-filling-station", keywords: ["lankan filling"] },
  { venueId: "pina-potts-point", keywords: ["pina potts point"] },
  { venueId: "bornga", keywords: ["bornga"] },
  { venueId: "rockpool-bar-grill", keywords: ["rockpool"] },
  { venueId: "lotus-barangaroo", keywords: ["lotus barangaroo"] },
  { venueId: "edition-roasters", keywords: ["edition roasters"] },
  { venueId: "bar-totti-s-cbd", keywords: ["bar totti", "totti's", "tottis"] },
  { venueId: "reuben-hills", keywords: ["reuben hills"] },
  { venueId: "an-an-vietnamese-eatery", keywords: ["an an vietnamese"] },
  { venueId: "homm-dessert-homme", keywords: ["homm dessert"] },
  { venueId: "yo-chi", keywords: ["yo-chi", "yo chi"] },
  { venueId: "auvers-haymarket", keywords: ["auvers"] },
  { venueId: "xopp-darling-square", keywords: ["xopp"] },
  { venueId: "iiko-mazesoba", keywords: ["iiko mazesoba"] },
  { venueId: "dopa-darling-square", keywords: ["dopa"] },
  { venueId: "shortstop-coffee-donuts", keywords: ["shortstop"] },
  { venueId: "king-clarence", keywords: ["king clarence"] },
  { venueId: "alfie-s", keywords: ["alfie's", "alfies"] },
  { venueId: "pellegrino-2000", keywords: ["pellegrino 2000"] },
  { venueId: "alberto-s-lounge", keywords: ["alberto's lounge"] },
  { venueId: "loulou-boulangerie", keywords: ["loulou boulangerie"] },
  { venueId: "banksia-bakehouse", keywords: ["banksia bakehouse"] },
  { venueId: "black-star-pastry", keywords: ["black star pastry"] },
  { venueId: "bills-surry-hills", keywords: ["bills surry hills"] },
  { venueId: "saint-peter", keywords: ["saint peter"] },
  { venueId: "cho-cho-san", keywords: ["cho cho san"] },
  { venueId: "the-apollo", keywords: ["the apollo"] }
];

const MELBOURNE_VENUE_MATCHERS: VenueMatcher[] = [
  { venueId: "lune-fitzroy", keywords: ["lune croissanterie", "lune fitzroy", "lune rose st"] },
  { venueId: "patricia-coffee", keywords: ["patricia coffee"] },
  { venueId: "bakemono-bakers", keywords: ["bakemono"] },
  { venueId: "gimlet-cavendish-house", keywords: ["gimlet"] },
  { venueId: "soi-38", keywords: ["soi 38"] },
  { venueId: "supernormal-melbourne", keywords: ["supernormal"] },
  { venueId: "embla-melbourne", keywords: ["embla"] },
  { venueId: "higher-ground", keywords: ["higher ground"] },
  { venueId: "proud-mary", keywords: ["proud mary"] },
  { venueId: "pidapipo-degraves", keywords: ["pidapipo", "pidapipó"] },
  { venueId: "tipo-00", keywords: ["tipo 00"] },
  { venueId: "marion-wine-bar", keywords: ["marion wine"] },
  { venueId: "caretakers-cottage", keywords: ["caretaker's cottage", "caretakers cottage"] },
  { venueId: "hakata-gensuke-cbd", keywords: ["hakata gensuke"] },
  { venueId: "shandong-mama", keywords: ["shandong mama"] },
  { venueId: "hectors-deli", keywords: ["hector's deli", "hectors deli"] },
  { venueId: "khao-soi", keywords: ["khao soi"] }
];

function matchVenue(text: string, matchers: VenueMatcher[]): string | undefined {
  const low = text.toLowerCase();
  for (const m of matchers) {
    if (m.keywords.some((kw) => low.includes(kw))) {
      return m.venueId;
    }
  }
  return undefined;
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}

function inferTrendSource(title: string): "tiktok" | "youtube" | "x" {
  const low = title.toLowerCase();
  if (low.includes("tiktok")) return "tiktok";
  if (low.includes("youtube")) return "youtube";
  return "x";
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type DiscoveredTrendItem = {
  externalId: string;
  city: string;
  source: "reddit" | "youtube" | "tiktok" | "x" | "editorial";
  title: string;
  url: string;
  author: string;
  score: number;
  snippet: string;
  matchedVenueId?: string;
  publishedAt: string;
};

async function runCityTrendDiscovery(opts: {
  city: "sydney" | "melbourne";
  cityLabel: string;
  redditJsonUrl: string;
  redditRssUrl: string;
  redditLabel: string;
  newsFeedUrl: string;
  matchers: VenueMatcher[];
}): Promise<{ discovered: DiscoveredTrendItem[]; sourceNotes: string[] }> {
  const discovered: DiscoveredTrendItem[] = [];
  const seenExtIds = new Set<string>();
  const ua = "wheresgood-food-atlas/1.0 (+https://wheresgood.food)";
  const sourceNotes: string[] = [];
  const nowFallback = new Date().toISOString();

  const pushUnique = (item: DiscoveredTrendItem) => {
    const safeUrl = safeHttpsExternalUrl(item.url);
    if (!safeUrl || !isSafeHttpsUrl(safeUrl) || seenExtIds.has(item.externalId)) return;
    seenExtIds.add(item.externalId);
    discovered.push({ ...item, url: safeUrl });
  };

  // 1. Reddit JSON
  try {
    const json = await fetchJsonBounded<{
      data?: {
        children?: Array<{
          data?: {
            id?: string;
            title?: string;
            permalink?: string;
            author?: string;
            score?: number;
            selftext?: string;
            created_utc?: number;
            stickied?: boolean;
          };
        }>;
      };
    }>(
      opts.redditJsonUrl,
      { headers: { "User-Agent": ua, Accept: "application/json" } },
      10000
    );
    if (json) {
      const posts = (json.data?.children || [])
        .map((c) => c.data)
        .filter(
          (p): p is NonNullable<typeof p> =>
            Boolean(
              p &&
                p.id &&
                p.title &&
                p.permalink &&
                p.permalink.startsWith("/") &&
                !p.stickied
            )
        )
        .slice(0, 10);

      for (const p of posts) {
        const title = safeUtf8Slice((p.title || "").trim(), 180);
        const snippet = safeUtf8Slice(
          (p.selftext || "").replace(/\s+/g, " ").trim(),
          220
        );
        if (!title) continue;
        pushUnique({
          externalId: `reddit:${opts.city}:${p.id}`,
          city: opts.city,
          source: "reddit",
          title,
          url: `https://www.reddit.com${p.permalink}`,
          author: p.author
            ? `u/${safeUtf8Slice(p.author, 50)} · ${opts.redditLabel}`
            : opts.redditLabel,
          score: typeof p.score === "number" ? p.score : 0,
          snippet:
            snippet || `Trending community discussion on ${opts.redditLabel}.`,
          matchedVenueId: matchVenue(`${title} ${snippet}`, opts.matchers),
          publishedAt:
            typeof p.created_utc === "number" && Number.isFinite(p.created_utc)
              ? new Date(p.created_utc * 1000).toISOString()
              : nowFallback
        });
      }
      sourceNotes.push(`${opts.redditLabel} JSON (${posts.length})`);
    }
  } catch {
    // Fallback handled below
  }

  // 2. Reddit Atom RSS fallback
  if (discovered.length === 0) {
    try {
      const xml = await fetchTextBounded(
        opts.redditRssUrl,
        { headers: { "User-Agent": ua, Accept: "application/atom+xml" } },
        10000
      );
      if (xml) {
        const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
        let added = 0;
        for (const entry of entries.slice(0, 10)) {
          const idMatch = entry.match(/<id>(.*?)<\/id>/);
          const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
          const linkMatch = entry.match(/<link[^>]+href="([^"]+)"/);
          const authorMatch = entry.match(/<author>[\s\S]*?<name>(.*?)<\/name>/);
          const updatedMatch = entry.match(/<updated>(.*?)<\/updated>/);
          const title = titleMatch
            ? safeUtf8Slice(decodeXmlEntities(titleMatch[1]), 180)
            : "";
          const url = linkMatch
            ? safeHttpsExternalUrl(decodeXmlEntities(linkMatch[1]))
            : undefined;
          if (!title || !url) continue;
          pushUnique({
            externalId: `reddit-rss:${opts.city}:${(idMatch?.[1] || url).slice(-32)}`,
            city: opts.city,
            source: "reddit",
            title,
            url,
            author: authorMatch
              ? `${safeUtf8Slice(decodeXmlEntities(authorMatch[1]), 60)} · ${opts.redditLabel}`
              : opts.redditLabel,
            score: 0,
            snippet: `Live hot thread from ${opts.redditLabel} community feed.`,
            matchedVenueId: matchVenue(title, opts.matchers),
            publishedAt: safeIsoDate(updatedMatch?.[1], nowFallback)
          });
          added += 1;
        }
        sourceNotes.push(`${opts.redditLabel} RSS (${added})`);
      }
    } catch {
      // Continue to news feed
    }
  }

  // 3. Google News local dining RSS
  if (discovered.length < 8) {
    try {
      const xml = await fetchTextBounded(
        opts.newsFeedUrl,
        { headers: { "User-Agent": ua } },
        10000
      );
      if (xml) {
        const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
        let added = 0;
        for (const item of items.slice(0, 10)) {
          if (discovered.length >= 12) break;
          const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/);
          const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/);
          const sourceMatch = item.match(/<source[^>]*>([\s\S]*?)<\/source>/);
          const pubMatch = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
          const guidMatch = item.match(/<guid[^>]*>([\s\S]*?)<\/guid>/);

          const title = titleMatch
            ? safeUtf8Slice(decodeXmlEntities(titleMatch[1]), 180)
            : "";
          const url = linkMatch
            ? safeHttpsExternalUrl(decodeXmlEntities(linkMatch[1]))
            : undefined;
          const pubSource = sourceMatch
            ? safeUtf8Slice(decodeXmlEntities(sourceMatch[1]), 60)
            : `${opts.cityLabel} Dining Press`;
          if (!title || !url) continue;

          pushUnique({
            externalId: `${opts.city}-news:${(guidMatch?.[1] || url).slice(-36)}`,
            city: opts.city,
            source: inferTrendSource(title),
            title,
            url,
            author: pubSource,
            score: 0,
            snippet: `Recent ${opts.cityLabel} food & hospitality coverage via ${pubSource}.`,
            matchedVenueId: matchVenue(title, opts.matchers),
            publishedAt: safeIsoDate(pubMatch?.[1], nowFallback)
          });
          added += 1;
        }
        sourceNotes.push(`${opts.cityLabel} Dining Feed (${added})`);
      }
    } catch {
      // Ignore transient network errors
    }
  }

  return { discovered, sourceNotes };
}

export const discoverDailySydneyTrends = internalAction({
  args: {},
  handler: async (ctx) => {
    const ua = "wheresgood-food-atlas/1.0 (+https://wheresgood.food)";
    const { discovered, sourceNotes } = await runCityTrendDiscovery({
      city: "sydney",
      cityLabel: "Sydney",
      redditJsonUrl:
        "https://www.reddit.com/r/FoodSydney/hot.json?limit=18&raw_json=1",
      redditRssUrl: "https://www.reddit.com/r/FoodSydney/hot/.rss",
      redditLabel: "r/FoodSydney",
      newsFeedUrl:
        "https://news.google.com/rss/search?q=Sydney+restaurant+OR+cafe+OR+bar+opening+review&hl=en-AU&gl=AU&ceid=AU:en",
      matchers: SYDNEY_VENUE_MATCHERS
    });

    // 4. Sydney Editorial Food Guides RSS (Broadsheet, Good Food, Concrete Playground, Time Out, Gourmet Traveller, Urban List, Sitchu)
    try {
      const xml = await fetchTextBounded(
        "https://news.google.com/rss/search?q=(site:broadsheet.com.au+OR+site:goodfood.com.au+OR+site:concreteplayground.com+OR+site:timeout.com+OR+site:gourmettraveller.com.au+OR+site:theurbanlist.com+OR+site:sitchu.com.au)+Sydney+restaurant+OR+cafe+OR+bar+OR+burger&hl=en-AU&gl=AU&ceid=AU:en",
        { headers: { "User-Agent": ua } },
        10000
      );
      if (xml) {
        const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
        const nowFallback = new Date().toISOString();
        let edAdded = 0;
        for (const item of items.slice(0, 8)) {
          if (discovered.length >= 18) break;
          const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/);
          const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/);
          const sourceMatch = item.match(/<source[^>]*>([\s\S]*?)<\/source>/);
          const pubMatch = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
          const guidMatch = item.match(/<guid[^>]*>([\s\S]*?)<\/guid>/);

          const title = titleMatch
            ? safeUtf8Slice(decodeXmlEntities(titleMatch[1]), 180)
            : "";
          const url = linkMatch
            ? safeHttpsExternalUrl(decodeXmlEntities(linkMatch[1]))
            : undefined;
          const pubSource = sourceMatch
            ? safeUtf8Slice(decodeXmlEntities(sourceMatch[1]), 60)
            : "Sydney Editorial Guide";
          if (!title || !url) continue;

          discovered.push({
            externalId: `syd-editorial:${(guidMatch?.[1] || url).slice(-36)}`,
            city: "sydney",
            source: "editorial",
            title,
            url,
            author: pubSource,
            score: 0,
            snippet: `Sydney guide coverage on ${pubSource}.`,
            matchedVenueId: matchVenue(title, SYDNEY_VENUE_MATCHERS),
            publishedAt: safeIsoDate(pubMatch?.[1], nowFallback)
          });
          edAdded += 1;
        }
        if (edAdded > 0) sourceNotes.push(`Editorial Guides (${edAdded})`);
      }
    } catch {
      // Ignore transient network errors
    }

    if (discovered.length > 0) {
      await ctx.runMutation(internal.venues.upsertTrendingDiscoveries, {
        items: discovered
      });
    }

    await ctx.runMutation(internal.venues.logCronRun, {
      jobName: "daily-sydney-trend-discovery",
      status: discovered.length > 0 ? "ok" : "skipped",
      refreshedCount: discovered.length,
      closedDetected: [],
      message:
        discovered.length > 0
          ? `Indexed ${discovered.length} live Sydney food posts (${sourceNotes.join(", ")}).`
          : "No new live Sydney trend posts returned on this run."
    });
  }
});

function isPrivateOrSpecialIpLiteral(hostRaw: string): boolean {
  const h = hostRaw.replace(/^\[|\]$/g, "").toLowerCase();
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) {
    const parts = h.split(".").map(Number);
    if (parts.some((p) => p < 0 || p > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (h.includes(":")) {
    if (h === "::" || h === "::1") return true;
    if (
      h.startsWith("::ffff:") ||
      h.startsWith("fc") ||
      h.startsWith("fd") ||
      h.startsWith("fe8") ||
      h.startsWith("fe9") ||
      h.startsWith("fea") ||
      h.startsWith("feb") ||
      h.startsWith("ff") ||
      h.startsWith("64:ff9b:") ||
      h.startsWith("2002:") ||
      h.startsWith("2001::") ||
      h.startsWith("2001:db8:")
    ) {
      return true;
    }
  }
  return false;
}

function isSafeEnvHttpsEndpoint(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) {
      return null;
    }
    const h = u.hostname.replace(/\.+$/, "").toLowerCase();
    if (
      !h ||
      h === "localhost" ||
      h.endsWith(".localhost") ||
      h.endsWith(".local") ||
      h.endsWith(".internal") ||
      h.endsWith(".arpa") ||
      isPrivateOrSpecialIpLiteral(h)
    ) {
      return null;
    }
    return `${u.origin}${u.pathname}`.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

const CRON_STOPWORDS = new Set([
  "the", "and", "of", "at", "in", "on", "by", "sydney", "nsw", "australia",
  "restaurant", "bar", "cafe", "coffee", "kitchen", "bistro", "dining",
  "eatery", "grill", "house", "hotel", "pub", "lounge", "shop", "store", "cbd"
]);
const CRON_SUBURB_TOKENS = new Set([
  "haymarket", "surry", "hills", "barangaroo", "darling", "harbour",
  "square", "quarter", "potts", "point", "newtown", "pyrmont", "circular",
  "quay", "bondi", "waterloo", "marrickville", "alexandria", "world",
  "paddington", "chippendale", "chatswood", "manly", "town", "hall", "rocks",
  "cbd", "sydney"
]);
const CRON_BRANCH_QUALIFIERS = [
  "haymarket", "town hall", "surry hills", "darling square", "darling harbour",
  "darling quarter", "barangaroo", "potts point", "newtown", "pyrmont",
  "circular quay", "bondi", "waterloo", "marrickville", "alexandria",
  "world square", "paddington", "chippendale", "chatswood", "manly", "the rocks"
];

function scoreCronVenueNameMatch(targetName: string, candidateName: string): number {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/['’]s\b/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const cleanA = norm(targetName.split("(")[0]);
  const cleanB = norm(candidateName.split("(")[0]);
  if (cleanA.length < 3 || cleanB.length < 3) return 0;

  const targetQuals = CRON_BRANCH_QUALIFIERS.filter((q) => cleanA.includes(q));
  const candQuals = CRON_BRANCH_QUALIFIERS.filter((q) => cleanB.includes(q));
  if (targetQuals.length > 0 && candQuals.length > 0 && !targetQuals.some((q) => candQuals.includes(q))) {
    return 0;
  }
  if (cleanA === cleanB) return 240;

  const rawA = cleanA.split(" ").filter((t) => t.length >= 2);
  const rawB = cleanB.split(" ").filter((t) => t.length >= 2);
  if (rawA.length === 0 || rawB.length === 0) return 0;

  const meaningfulA = rawA.filter((t) => !CRON_STOPWORDS.has(t));
  const meaningfulB = rawB.filter((t) => !CRON_STOPWORDS.has(t));
  if (meaningfulB.length === 0) {
    const rawBSet = new Set(rawB);
    return meaningfulA.length === 0 && rawA.every((t) => rawBSet.has(t)) ? 140 : 0;
  }

  const brandA = meaningfulA.filter((t) => !CRON_SUBURB_TOKENS.has(t));
  const requiredA = brandA.length > 0 ? brandA : rawA;
  const meaningfulBSet = new Set(meaningfulB);
  const overlap = requiredA.filter((t) => meaningfulBSet.has(t)).length;
  if (overlap === 0) return 0;

  if (requiredA.length === 1) {
    if (requiredA[0].length < 4 && rawA.some((t) => !new Set(rawB).has(t))) return 0;
    const unionSize = new Set([...meaningfulA, ...meaningfulB]).size || 1;
    return Math.round(120 + (overlap / unionSize) * 80);
  }
  const ratio = overlap / requiredA.length;
  if (ratio < 0.6) return 0;
  const unionSize = new Set([...meaningfulA, ...meaningfulB]).size || 1;
  const jaccard = meaningfulA.filter((t) => meaningfulBSet.has(t)).length / unionSize;
  return Math.round(120 + ratio * 60 + jaccard * 50);
}

function venueMatchOverlap(targetName: string, candidateName: string): boolean {
  return scoreCronVenueNameMatch(targetName, candidateName) > 0;
}

function approxCronMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * 111_320;
  const dLng = (lng2 - lng1) * 92_400;
  return Math.hypot(dLat, dLng);
}

export const refreshMultiPlatformIntegrations = internalAction({
  args: {},
  handler: async (ctx) => {
    const yelpKey = process.env.YELP_API_KEY?.trim();
    const fsqKey = process.env.FSQ_API_KEY?.trim();
    const taKey = process.env.TRIPADVISOR_API_KEY?.trim();
    const taBase =
      isSafeEnvHttpsEndpoint(process.env.TRIPADVISOR_API_BASE) ||
      "https://api.content.tripadvisor.com/api/v1";
    const zomatoUrl = isSafeEnvHttpsEndpoint(process.env.ZOMATO_API_URL);
    const zomatoKey = process.env.ZOMATO_API_KEY?.trim();

    const items: Array<{
      venueId: string;
      provider: "yelp" | "zomato" | "opentable" | "foursquare" | "tripadvisor" | "osm";
      externalId?: string;
      rating?: number;
      maxRating?: number;
      reviewCount?: number;
      price?: string;
      url: string;
      isClosed?: boolean;
      statusNote?: string;
      metadataJson?: string;
    }> = [];

    const reviews: Array<{
      venueId: string;
      source: "yelp" | "zomato" | "foursquare" | "tripadvisor" | "opentable";
      author: string;
      rating?: number;
      snippet: string;
      sourceUrl?: string;
      publishedAt: string;
    }> = [];

    const nowIso = new Date().toISOString();

    for (const spot of DAILY_AUDIT_BATCH.filter(
      (s): s is typeof s & { lat: number; lng: number } =>
        typeof s.lat === "number" && typeof s.lng === "number"
    )) {
      // 1. OpenStreetMap Overpass (Zero-Key Live Verification)
      try {
        const query = `[out:json][timeout:5];(node["name"](around:80,${spot.lat},${spot.lng});way["name"](around:80,${spot.lat},${spot.lng}););out center tags 10;`;
        const osmJson = await fetchJsonBounded<{
          elements?: Array<{
            type?: string;
            id?: number;
            lat?: number;
            lon?: number;
            center?: { lat?: number; lon?: number };
            tags?: Record<string, string>;
          }>;
        }>(
          "https://overpass-api.de/api/interpreter",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              "User-Agent": "wheresgood-food-atlas/1.0 (+https://wheresgood.food)"
            },
            body: `data=${encodeURIComponent(query)}`
          },
          7000
        );
        if (osmJson) {
          let bestOsm: {
            el: NonNullable<typeof osmJson.elements>[number];
            score: number;
          } | null = null;
          for (const el of osmJson.elements || []) {
            const tags = el.tags;
            if (!tags?.name) continue;
            if (
              typeof el.id !== "number" ||
              !Number.isSafeInteger(el.id) ||
              el.id <= 0
            ) {
              continue;
            }
            const nameScore = scoreCronVenueNameMatch(spot.name, tags.name);
            if (nameScore <= 0) continue;
            const eLat = typeof el.lat === "number" ? el.lat : el.center?.lat;
            const eLng = typeof el.lon === "number" ? el.lon : el.center?.lon;
            const dist =
              typeof eLat === "number" && typeof eLng === "number"
                ? approxCronMeters(spot.lat, spot.lng, eLat, eLng)
                : 50;
            let richness = 0;
            if (tags.opening_hours) richness += 8;
            if (tags.website || tags["contact:website"]) richness += 6;
            if (tags.phone || tags["contact:phone"]) richness += 4;
            if (tags.wheelchair) richness += 3;
            if (tags.outdoor_seating) richness += 3;
            const score =
              nameScore + (100 - Math.min(90, dist)) + Math.min(30, richness);
            if (!bestOsm || score > bestOsm.score) {
              bestOsm = { el, score };
            }
          }
          if (bestOsm && bestOsm.el.tags) {
            const t = bestOsm.el.tags;
            const osmType = bestOsm.el.type === "way" ? "way" : "node";
            const osmId = `${osmType}/${bestOsm.el.id}`;
            const safeSite = safeHttpsExternalUrl(
              t.website || t["contact:website"],
              300
            );
            const safePhone = cleanPhoneNumber(t.phone || t["contact:phone"]);
            const metaPayload = {
              openingHours: t.opening_hours
                ? safeUtf8Slice(t.opening_hours, 140)
                : undefined,
              website: safeSite,
              phone: safePhone,
              wheelchair: t.wheelchair ? safeUtf8Slice(t.wheelchair, 32) : undefined,
              outdoorSeating: t.outdoor_seating
                ? safeUtf8Slice(t.outdoor_seating, 32)
                : undefined,
              takeaway: t.takeaway ? safeUtf8Slice(t.takeaway, 32) : undefined,
              delivery: t.delivery ? safeUtf8Slice(t.delivery, 32) : undefined,
              wifi:
                t.internet_access || t.wifi
                  ? safeUtf8Slice(t.internet_access || t.wifi || "", 32)
                  : undefined
            };
            items.push({
              venueId: spot.venueId,
              provider: "osm",
              externalId: osmId,
              url: `https://www.openstreetmap.org/${osmId}`,
              statusNote: t.opening_hours ? "OSM hours tag" : "OSM pin",
              metadataJson: JSON.stringify(metaPayload)
            });
          }
        }
      } catch {
        // Non-fatal Overpass timeout
      }

      // 2. Yelp Fusion API v3 (when YELP_API_KEY is configured)
      if (yelpKey) {
        try {
          const yJson = await fetchJsonBounded<{
            businesses?: Array<{
              id?: string;
              name?: string;
              rating?: number;
              review_count?: number;
              price?: string;
              url?: string;
              is_closed?: boolean;
            }>;
          }>(
            `https://api.yelp.com/v3/businesses/search?term=${encodeURIComponent(spot.name)}&latitude=${spot.lat}&longitude=${spot.lng}&radius=400&limit=3`,
            {
              headers: { Authorization: `Bearer ${yelpKey}`, Accept: "application/json" }
            },
            7000
          );
          if (yJson) {
            const biz = (yJson.businesses || []).find(
              (b) => b.name && venueMatchOverlap(spot.name, b.name)
            );
            const yelpId = sanitizePathSegmentId(biz?.id);
            if (biz && yelpId) {
              const parsedYelpUrl = safeHttpsExternalUrl(biz.url);
              const safeYelpUrl =
                parsedYelpUrl &&
                /^https:\/\/(?:www\.)?yelp\.com(?:\.au)?\//i.test(parsedYelpUrl)
                  ? parsedYelpUrl
                  : `https://www.yelp.com.au/search?find_desc=${encodeURIComponent(spot.name)}&find_loc=Sydney+NSW`;
              items.push({
                venueId: spot.venueId,
                provider: "yelp",
                externalId: yelpId,
                rating: biz.rating,
                maxRating: 5,
                reviewCount: biz.review_count,
                price: biz.price,
                url: safeYelpUrl,
                isClosed: Boolean(biz.is_closed),
                statusNote: "Live Yelp Fusion"
              });

              const rJson = await fetchJsonBounded<{
                reviews?: Array<{
                  rating?: number;
                  text?: string;
                  time_created?: string;
                  user?: { name?: string };
                }>;
              }>(
                `https://api.yelp.com/v3/businesses/${encodeURIComponent(yelpId)}/reviews?limit=2&sort_by=yelp_sort`,
                {
                  headers: { Authorization: `Bearer ${yelpKey}`, Accept: "application/json" }
                },
                5000
              );
              if (rJson) {
                for (const rev of rJson.reviews || []) {
                  if (!rev.text) continue;
                  reviews.push({
                    venueId: spot.venueId,
                    source: "yelp",
                    author: safeUtf8Slice(rev.user?.name || "Yelp Diner", 80),
                    rating:
                      typeof rev.rating === "number" && Number.isFinite(rev.rating)
                        ? rev.rating
                        : undefined,
                    snippet: safeUtf8Slice(rev.text.replace(/\s+/g, " ").trim(), 280),
                    sourceUrl: safeYelpUrl,
                    publishedAt: safeIsoDate(rev.time_created, nowIso)
                  });
                }
              }
            }
          }
        } catch {
          // Ignore transient Yelp error
        }
      }

      // 3. Foursquare Places API 2025-06-17 (when FSQ_API_KEY is configured)
      if (fsqKey) {
        try {
          const headers = {
            Authorization: `Bearer ${fsqKey}`,
            "X-Places-Api-Version": "2025-06-17",
            Accept: "application/json"
          };
          const fJson = await fetchJsonBounded<{
            results?: Array<{
              fsq_place_id?: string;
              fsq_id?: string;
              name?: string;
              rating?: number;
              price?: number;
              stats?: { total_ratings?: number };
            }>;
          }>(
            `https://places-api.foursquare.com/places/search?query=${encodeURIComponent(spot.name)}&ll=${spot.lat},${spot.lng}&radius=400&limit=3`,
            { headers },
            7000
          );
          if (fJson) {
            const match = (fJson.results || []).find(
              (p) => p.name && venueMatchOverlap(spot.name, p.name)
            );
            const fsqId = sanitizePathSegmentId(match?.fsq_place_id || match?.fsq_id);
            if (match && fsqId) {
              items.push({
                venueId: spot.venueId,
                provider: "foursquare",
                externalId: fsqId,
                rating: match.rating,
                maxRating: 10,
                reviewCount: match.stats?.total_ratings,
                price:
                  typeof match.price === "number" && match.price >= 1 && match.price <= 4
                    ? "$".repeat(match.price)
                    : undefined,
                url: `https://foursquare.com/v/${encodeURIComponent(fsqId)}`,
                statusNote: "Live Foursquare Places"
              });
            }
          }
        } catch {
          // Ignore transient Foursquare error
        }
      }

      // 4. TripAdvisor Content / Terra API (when TRIPADVISOR_API_KEY is configured)
      if (taKey) {
        try {
          const tJson = await fetchJsonBounded<{
            data?: Array<{ location_id?: string; name?: string }>;
          }>(
            `${taBase}/location/search?key=${encodeURIComponent(taKey)}&searchQuery=${encodeURIComponent(spot.name)}&latLong=${spot.lat},${spot.lng}&category=restaurants&language=en`,
            { headers: { Accept: "application/json" } },
            7000
          );
          if (tJson) {
            const loc = (tJson.data || []).find(
              (d) => d.name && venueMatchOverlap(spot.name, d.name) && d.location_id
            );
            const taLocId = sanitizePathSegmentId(loc?.location_id, /^\d{1,16}$/);
            if (loc && taLocId) {
              const det = await fetchJsonBounded<{
                rating?: string | number;
                num_reviews?: string | number;
                web_url?: string;
              }>(
                `${taBase}/location/${encodeURIComponent(taLocId)}/details?key=${encodeURIComponent(taKey)}&language=en`,
                { headers: { Accept: "application/json" } },
                5000
              );
              if (det) {
                const rNum = Number(det.rating);
                const cNum = Number(det.num_reviews);
                const parsedTaUrl = safeHttpsExternalUrl(det.web_url);
                items.push({
                  venueId: spot.venueId,
                  provider: "tripadvisor",
                  externalId: taLocId,
                  rating: Number.isFinite(rNum) ? rNum : undefined,
                  maxRating: 5,
                  reviewCount: Number.isFinite(cNum) ? cNum : undefined,
                  url:
                    parsedTaUrl &&
                    /^https:\/\/(?:www\.)?tripadvisor\.com(?:\.au)?\//i.test(parsedTaUrl)
                      ? parsedTaUrl
                      : `https://www.tripadvisor.com.au/Search?q=${encodeURIComponent(spot.name + " Sydney")}`,
                  statusNote: "Live TripAdvisor"
                });
              }
            }
          }
        } catch {
          // Ignore transient TripAdvisor error
        }
      }

      // 5. Zomato Partner Bridge (when ZOMATO_API_URL + ZOMATO_API_KEY are configured)
      if (zomatoUrl && zomatoKey) {
        try {
          const zJson = await fetchJsonBounded<{
            restaurants?: Array<{
              restaurant?: {
                id?: string;
                name?: string;
                url?: string;
                user_rating?: { aggregate_rating?: string | number; votes?: string | number };
              };
            }>;
          }>(
            `${zomatoUrl}/search?q=${encodeURIComponent(spot.name)}&lat=${spot.lat}&lon=${spot.lng}&count=2`,
            {
              headers: {
                "user-key": zomatoKey,
                Authorization: `Bearer ${zomatoKey}`,
                Accept: "application/json"
              }
            },
            7000
          );
          if (zJson) {
            const r = (zJson.restaurants || [])
              .map((x) => x.restaurant)
              .find((x) => x?.name && venueMatchOverlap(spot.name, x.name));
            if (r) {
              const rating = Number(r.user_rating?.aggregate_rating);
              const votes = Number(r.user_rating?.votes);
              const parsedZomUrl = safeHttpsExternalUrl(r.url);
              items.push({
                venueId: spot.venueId,
                provider: "zomato",
                externalId: r.id,
                rating: Number.isFinite(rating) && rating > 0 ? rating : undefined,
                maxRating: 5,
                reviewCount: Number.isFinite(votes) ? votes : undefined,
                url:
                  parsedZomUrl && /^https:\/\/(?:www\.)?zomato\.com\//i.test(parsedZomUrl)
                    ? parsedZomUrl
                    : `https://www.zomato.com/sydney/restaurants?q=${encodeURIComponent(spot.name)}`,
                statusNote: "Live Zomato Partner"
              });
            }
          }
        } catch {
          // Ignore transient Zomato bridge error
        }
      }
    }

    if (items.length > 0 || reviews.length > 0) {
      await ctx.runMutation(internal.venues.upsertVenueIntegrationsBatch, {
        items,
        reviews
      });
    }

    await ctx.runMutation(internal.venues.logCronRun, {
      jobName: "daily-multi-platform-sync",
      status: items.length > 0 ? "ok" : "skipped",
      refreshedCount: items.length,
      closedDetected: [],
      message: `Synced ${items.length} platform records and ${reviews.length} reviews across OSM/Yelp/FSQ/TA/Zomato.`
    });
  }
});

export const discoverDailyMelbourneTrends = internalAction({
  args: {},
  handler: async (ctx) => {
    const ua = "wheresgood-food-atlas/1.0 (+https://wheresgood.food)";
    const { discovered, sourceNotes } = await runCityTrendDiscovery({
      city: "melbourne",
      cityLabel: "Melbourne",
      redditJsonUrl:
        "https://www.reddit.com/r/melbourne/search.json?q=restaurant+OR+cafe+OR+food+OR+bakery+OR+ramen&restrict_sr=1&sort=hot&limit=15&raw_json=1",
      redditRssUrl:
        "https://www.reddit.com/r/melbourne/search.rss?q=restaurant+OR+cafe+OR+food+OR+bakery&restrict_sr=1&sort=hot",
      redditLabel: "r/melbourne",
      newsFeedUrl:
        "https://news.google.com/rss/search?q=Melbourne+restaurant+OR+cafe+OR+bakery+OR+bar+opening+review&hl=en-AU&gl=AU&ceid=AU:en",
      matchers: MELBOURNE_VENUE_MATCHERS
    });

    // Melbourne Editorial Food Guides RSS (Broadsheet, Good Food, Concrete Playground, Time Out, Gourmet Traveller, Urban List, Sitchu)
    try {
      const xml = await fetchTextBounded(
        "https://news.google.com/rss/search?q=(site:broadsheet.com.au+OR+site:goodfood.com.au+OR+site:concreteplayground.com+OR+site:timeout.com+OR+site:gourmettraveller.com.au+OR+site:theurbanlist.com+OR+site:sitchu.com.au)+Melbourne+restaurant+OR+cafe+OR+bar+OR+burger&hl=en-AU&gl=AU&ceid=AU:en",
        { headers: { "User-Agent": ua } },
        10000
      );
      if (xml) {
        const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
        const nowFallback = new Date().toISOString();
        let edAdded = 0;
        for (const item of items.slice(0, 8)) {
          if (discovered.length >= 18) break;
          const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/);
          const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/);
          const sourceMatch = item.match(/<source[^>]*>([\s\S]*?)<\/source>/);
          const pubMatch = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
          const guidMatch = item.match(/<guid[^>]*>([\s\S]*?)<\/guid>/);

          const title = titleMatch
            ? safeUtf8Slice(decodeXmlEntities(titleMatch[1]), 180)
            : "";
          const url = linkMatch
            ? safeHttpsExternalUrl(decodeXmlEntities(linkMatch[1]))
            : undefined;
          const pubSource = sourceMatch
            ? safeUtf8Slice(decodeXmlEntities(sourceMatch[1]), 60)
            : "Melbourne Editorial Guide";
          if (!title || !url) continue;

          discovered.push({
            externalId: `mel-editorial:${(guidMatch?.[1] || url).slice(-36)}`,
            city: "melbourne",
            source: "editorial",
            title,
            url,
            author: pubSource,
            score: 0,
            snippet: `Melbourne guide coverage on ${pubSource}.`,
            matchedVenueId: matchVenue(title, MELBOURNE_VENUE_MATCHERS),
            publishedAt: safeIsoDate(pubMatch?.[1], nowFallback)
          });
          edAdded += 1;
        }
        if (edAdded > 0) sourceNotes.push(`Editorial Guides (${edAdded})`);
      }
    } catch {
      // Ignore transient network errors
    }

    if (discovered.length > 0) {
      await ctx.runMutation(internal.venues.upsertTrendingDiscoveries, {
        items: discovered
      });
    }

    await ctx.runMutation(internal.venues.logCronRun, {
      jobName: "daily-melbourne-trend-discovery",
      status: discovered.length > 0 ? "ok" : "skipped",
      refreshedCount: discovered.length,
      closedDetected: [],
      message:
        discovered.length > 0
          ? `Indexed ${discovered.length} live Melbourne food posts (${sourceNotes.join(", ")}).`
          : "No new live Melbourne trend posts returned on this run."
    });
  }
});
