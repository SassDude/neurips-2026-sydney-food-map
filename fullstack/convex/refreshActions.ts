"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

// Core Sydney flagship batch audited daily for still-open status, hours, and cross-platform reviews
const DAILY_AUDIT_BATCH = [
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
  { venueId: "gumshara-ramen", name: "Gumshara Ramen", address: "9 Kimber Ln, Haymarket NSW", cuisine: "Japanese", neighborhood: "Haymarket", lat: -33.87881, lng: 151.20369 }
];

function safeUtf8Slice(raw: string, maxChars: number): string {
  const sliced = Array.from(raw).slice(0, maxChars).join("");
  return Buffer.from(sliced, "utf8").toString("utf8");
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
        const resp = await fetch(
          "https://places.googleapis.com/v1/places:searchText",
          {
            method: "POST",
            signal: AbortSignal.timeout(10000),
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
          }
        );

        if (!resp.ok) continue;
        const json = (await resp.json()) as {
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
        };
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
        message: `Verified ${updates.length} Sydney spots; ${closedDetected.length} flagged non-operational.`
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

// Venue keyword match table for cross-linking daily trending posts to our 156 Sydney pins
const VENUE_MATCHERS: Array<{ venueId: string; keywords: string[] }> = [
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

function matchSydneyVenue(text: string): string | undefined {
  const low = text.toLowerCase();
  for (const m of VENUE_MATCHERS) {
    if (m.keywords.some((kw) => low.includes(kw))) {
      return m.venueId;
    }
  }
  return undefined;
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

export const discoverDailySydneyTrends = internalAction({
  args: {},
  handler: async (ctx) => {
    const discovered: Array<{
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
    }> = [];

    const ua = "wheresgood-food-atlas/1.0 (+https://wheresgood.food)";
    const sourceNotes: string[] = [];

    // 1. Live Reddit r/FoodSydney JSON
    try {
      const resp = await fetch(
        "https://www.reddit.com/r/FoodSydney/hot.json?limit=18&raw_json=1",
        {
          headers: { "User-Agent": ua, Accept: "application/json" },
          signal: AbortSignal.timeout(10000)
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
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
        };
        const posts = (json.data?.children || [])
          .map((c) => c.data)
          .filter(
            (p): p is NonNullable<typeof p> =>
              Boolean(p && p.id && p.title && p.permalink && !p.stickied)
          )
          .slice(0, 10);

        for (const p of posts) {
          const title = (p.title || "").trim().slice(0, 180);
          const snippet = (p.selftext || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 220);
          discovered.push({
            externalId: `reddit:${p.id}`,
            city: "sydney",
            source: "reddit",
            title,
            url: `https://www.reddit.com${p.permalink}`,
            author: p.author ? `u/${p.author} · r/FoodSydney` : "r/FoodSydney",
            score: typeof p.score === "number" ? p.score : 0,
            snippet:
              snippet || "Trending community discussion on r/FoodSydney.",
            matchedVenueId: matchSydneyVenue(`${title} ${snippet}`),
            publishedAt: p.created_utc
              ? new Date(p.created_utc * 1000).toISOString()
              : new Date().toISOString()
          });
        }
        sourceNotes.push(`r/FoodSydney JSON (${posts.length})`);
      }
    } catch {
      // Fallback handled below
    }

    // 2. Live Reddit r/FoodSydney Atom RSS fallback (works if JSON endpoint throttles cloud IPs)
    if (discovered.length === 0) {
      try {
        const resp = await fetch(
          "https://www.reddit.com/r/FoodSydney/hot/.rss",
          {
            headers: { "User-Agent": ua, Accept: "application/atom+xml" },
            signal: AbortSignal.timeout(10000)
          }
        );
        if (resp.ok) {
          const xml = await resp.text();
          const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
          let rank = 1;
          for (const entry of entries.slice(0, 10)) {
            const idMatch = entry.match(/<id>(.*?)<\/id>/);
            const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
            const linkMatch = entry.match(/<link[^>]+href="([^"]+)"/);
            const authorMatch = entry.match(/<author>[\s\S]*?<name>(.*?)<\/name>/);
            const updatedMatch = entry.match(/<updated>(.*?)<\/updated>/);
            const title = titleMatch ? decodeXmlEntities(titleMatch[1]).slice(0, 180) : "";
            const url = linkMatch ? linkMatch[1] : "";
            if (!title || !/^https:\/\//i.test(url)) continue;
            discovered.push({
              externalId: `reddit-rss:${(idMatch?.[1] || url).slice(-32)}`,
              city: "sydney",
              source: "reddit",
              title,
              url,
              author: authorMatch
                ? `${decodeXmlEntities(authorMatch[1])} · r/FoodSydney`
                : "r/FoodSydney",
              score: 0,
              snippet: "Live hot thread from r/FoodSydney community feed.",
              matchedVenueId: matchSydneyVenue(title),
              publishedAt: updatedMatch?.[1] || new Date().toISOString()
            });
            rank += 1;
          }
          sourceNotes.push(`r/FoodSydney RSS (${discovered.length})`);
        }
      } catch {
        // Continue to next real feed
      }
    }

    // 3. Live Google News Sydney Restaurants & Dining RSS (real Sydney food openings/reviews)
    if (discovered.length < 10) {
      try {
        const resp = await fetch(
          "https://news.google.com/rss/search?q=Sydney+restaurant+OR+cafe+OR+bar+opening+review&hl=en-AU&gl=AU&ceid=AU:en",
          { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(10000) }
        );
        if (resp.ok) {
          const xml = await resp.text();
          const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
          let added = 0;
          for (const item of items.slice(0, 10)) {
            if (discovered.length >= 14) break;
            const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/);
            const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/);
            const sourceMatch = item.match(/<source[^>]*>([\s\S]*?)<\/source>/);
            const pubMatch = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
            const guidMatch = item.match(/<guid[^>]*>([\s\S]*?)<\/guid>/);

            const title = titleMatch ? decodeXmlEntities(titleMatch[1]).slice(0, 180) : "";
            const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
            const pubSource = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : "Sydney Dining Press";
            if (!title || !/^https:\/\//i.test(url)) continue;

            discovered.push({
              externalId: `syd-news:${(guidMatch?.[1] || url).slice(-36)}`,
              city: "sydney",
              source: "editorial",
              title,
              url,
              author: pubSource,
              score: 0,
              snippet: `Recent Sydney food & hospitality coverage via ${pubSource}.`,
              matchedVenueId: matchSydneyVenue(title),
              publishedAt: pubMatch?.[1]
                ? new Date(pubMatch[1]).toISOString()
                : new Date().toISOString()
            });
            added += 1;
          }
          sourceNotes.push(`Sydney Dining Feed (${added})`);
        }
      } catch {
        // Ignore transient network errors
      }
    }

    // 4. Sydney Editorial Food Guides RSS (Broadsheet, Good Food, Concrete Playground, Time Out)
    try {
      const edResp = await fetch(
        "https://news.google.com/rss/search?q=(site:broadsheet.com.au+OR+site:goodfood.com.au+OR+site:concreteplayground.com+OR+site:timeout.com)+Sydney+restaurant+OR+cafe+OR+bar&hl=en-AU&gl=AU&ceid=AU:en",
        { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(10000) }
      );
      if (edResp.ok) {
        const xml = await edResp.text();
        const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
        let edAdded = 0;
        for (const item of items.slice(0, 8)) {
          if (discovered.length >= 18) break;
          const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/);
          const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/);
          const sourceMatch = item.match(/<source[^>]*>([\s\S]*?)<\/source>/);
          const pubMatch = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
          const guidMatch = item.match(/<guid[^>]*>([\s\S]*?)<\/guid>/);

          const title = titleMatch ? decodeXmlEntities(titleMatch[1]).slice(0, 180) : "";
          const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
          const pubSource = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : "Sydney Editorial Guide";
          if (!title || !/^https:\/\//i.test(url)) continue;

          discovered.push({
            externalId: `syd-editorial:${(guidMatch?.[1] || url).slice(-36)}`,
            city: "sydney",
            source: "editorial",
            title,
            url,
            author: pubSource,
            score: 0,
            snippet: `Sydney guide coverage on ${pubSource}.`,
            matchedVenueId: matchSydneyVenue(title),
            publishedAt: pubMatch?.[1]
              ? new Date(pubMatch[1]).toISOString()
              : new Date().toISOString()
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

function isSafeEnvHttpsEndpoint(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password) return null;
    const h = u.hostname.toLowerCase();
    if (
      !h ||
      h === "localhost" ||
      h.endsWith(".localhost") ||
      h.endsWith(".local") ||
      h.endsWith(".internal") ||
      /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)
    ) {
      return null;
    }
    return u.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function venueMatchOverlap(targetName: string, candidateName: string): boolean {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !["the", "sydney", "nsw", "bar", "cafe", "restaurant"].includes(t));
  const a = clean(targetName);
  const b = new Set(clean(candidateName));
  if (a.length === 0 || b.size === 0) return false;
  return a.some((tok) => b.has(tok));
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

    for (const spot of DAILY_AUDIT_BATCH) {
      // 1. OpenStreetMap Overpass (Zero-Key Live Verification)
      try {
        const query = `[out:json][timeout:5];(node["name"](around:80,${spot.lat},${spot.lng});way["name"](around:80,${spot.lat},${spot.lng}););out center tags 8;`;
        const osmResp = await fetch("https://overpass-api.de/api/interpreter", {
          method: "POST",
          signal: AbortSignal.timeout(7000),
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "wheresgood-food-atlas/1.0 (+https://wheresgood.food)"
          },
          body: `data=${encodeURIComponent(query)}`
        });
        if (osmResp.ok) {
          const osmJson = (await osmResp.json()) as {
            elements?: Array<{ type?: string; id?: number; tags?: Record<string, string> }>;
          };
          const match = (osmJson.elements || []).find(
            (el) => el.tags?.name && venueMatchOverlap(spot.name, el.tags.name)
          );
          if (match && match.tags) {
            const t = match.tags;
            const osmType = match.type === "way" ? "way" : "node";
            const osmId = `${osmType}/${match.id}`;
            items.push({
              venueId: spot.venueId,
              provider: "osm",
              externalId: osmId,
              url: `https://www.openstreetmap.org/${osmId}`,
              statusNote: t.opening_hours ? "OSM verified hours" : "OSM verified pin",
              metadataJson: JSON.stringify({
                openingHours: t.opening_hours,
                website: t.website || t["contact:website"],
                phone: t.phone || t["contact:phone"],
                wheelchair: t.wheelchair,
                outdoorSeating: t.outdoor_seating,
                takeaway: t.takeaway,
                delivery: t.delivery,
                wifi: t.internet_access || t.wifi
              }).slice(0, 1200)
            });
          }
        }
      } catch {
        // Non-fatal Overpass timeout
      }

      // 2. Yelp Fusion API v3 (when YELP_API_KEY is configured)
      if (yelpKey) {
        try {
          const yResp = await fetch(
            `https://api.yelp.com/v3/businesses/search?term=${encodeURIComponent(spot.name)}&latitude=${spot.lat}&longitude=${spot.lng}&radius=400&limit=3`,
            {
              headers: { Authorization: `Bearer ${yelpKey}`, Accept: "application/json" },
              signal: AbortSignal.timeout(7000)
            }
          );
          if (yResp.ok) {
            const yJson = (await yResp.json()) as {
              businesses?: Array<{
                id?: string;
                name?: string;
                rating?: number;
                review_count?: number;
                price?: string;
                url?: string;
                is_closed?: boolean;
              }>;
            };
            const biz = (yJson.businesses || []).find(
              (b) => b.name && venueMatchOverlap(spot.name, b.name)
            );
            if (biz && biz.id) {
              const safeYelpUrl =
                biz.url && /^https:\/\/(?:www\.)?yelp\.com(?:\.au)?\//i.test(biz.url)
                  ? biz.url
                  : `https://www.yelp.com.au/search?find_desc=${encodeURIComponent(spot.name)}&find_loc=Sydney+NSW`;
              items.push({
                venueId: spot.venueId,
                provider: "yelp",
                externalId: biz.id,
                rating: biz.rating,
                maxRating: 5,
                reviewCount: biz.review_count,
                price: biz.price,
                url: safeYelpUrl,
                isClosed: Boolean(biz.is_closed),
                statusNote: "Live Yelp Fusion"
              });

              const rResp = await fetch(
                `https://api.yelp.com/v3/businesses/${encodeURIComponent(biz.id)}/reviews?limit=2&sort_by=yelp_sort`,
                {
                  headers: { Authorization: `Bearer ${yelpKey}`, Accept: "application/json" },
                  signal: AbortSignal.timeout(5000)
                }
              );
              if (rResp.ok) {
                const rJson = (await rResp.json()) as {
                  reviews?: Array<{
                    rating?: number;
                    text?: string;
                    time_created?: string;
                    user?: { name?: string };
                  }>;
                };
                for (const rev of rJson.reviews || []) {
                  if (!rev.text) continue;
                  reviews.push({
                    venueId: spot.venueId,
                    source: "yelp",
                    author: (rev.user?.name || "Yelp Diner").slice(0, 80),
                    rating: rev.rating,
                    snippet: rev.text.replace(/\s+/g, " ").trim().slice(0, 280),
                    sourceUrl: safeYelpUrl,
                    publishedAt: rev.time_created || nowIso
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
          const fResp = await fetch(
            `https://places-api.foursquare.com/places/search?query=${encodeURIComponent(spot.name)}&ll=${spot.lat},${spot.lng}&radius=400&limit=3`,
            { headers, signal: AbortSignal.timeout(7000) }
          );
          if (fResp.ok) {
            const fJson = (await fResp.json()) as {
              results?: Array<{
                fsq_place_id?: string;
                fsq_id?: string;
                name?: string;
                rating?: number;
                price?: number;
                stats?: { total_ratings?: number };
              }>;
            };
            const match = (fJson.results || []).find(
              (p) => p.name && venueMatchOverlap(spot.name, p.name)
            );
            const fsqId = match?.fsq_place_id || match?.fsq_id;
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
          const tResp = await fetch(
            `${taBase}/location/search?key=${encodeURIComponent(taKey)}&searchQuery=${encodeURIComponent(spot.name)}&latLong=${spot.lat},${spot.lng}&category=restaurants&language=en`,
            { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(7000) }
          );
          if (tResp.ok) {
            const tJson = (await tResp.json()) as {
              data?: Array<{ location_id?: string; name?: string }>;
            };
            const loc = (tJson.data || []).find(
              (d) => d.name && venueMatchOverlap(spot.name, d.name) && d.location_id
            );
            if (loc?.location_id) {
              const dResp = await fetch(
                `${taBase}/location/${encodeURIComponent(loc.location_id)}/details?key=${encodeURIComponent(taKey)}&language=en`,
                { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5000) }
              );
              if (dResp.ok) {
                const det = (await dResp.json()) as {
                  rating?: string | number;
                  num_reviews?: string | number;
                  web_url?: string;
                };
                const rNum = Number(det.rating);
                const cNum = Number(det.num_reviews);
                items.push({
                  venueId: spot.venueId,
                  provider: "tripadvisor",
                  externalId: loc.location_id,
                  rating: Number.isFinite(rNum) ? rNum : undefined,
                  maxRating: 5,
                  reviewCount: Number.isFinite(cNum) ? cNum : undefined,
                  url:
                    det.web_url && /^https:\/\/(?:www\.)?tripadvisor\.com(?:\.au)?\//i.test(det.web_url)
                      ? det.web_url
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
          const zResp = await fetch(
            `${zomatoUrl}/search?q=${encodeURIComponent(spot.name)}&lat=${spot.lat}&lon=${spot.lng}&count=2`,
            {
              headers: {
                "user-key": zomatoKey,
                Authorization: `Bearer ${zomatoKey}`,
                Accept: "application/json"
              },
              signal: AbortSignal.timeout(7000)
            }
          );
          if (zResp.ok) {
            const zJson = (await zResp.json()) as {
              restaurants?: Array<{
                restaurant?: {
                  id?: string;
                  name?: string;
                  url?: string;
                  user_rating?: { aggregate_rating?: string | number; votes?: string | number };
                };
              }>;
            };
            const r = (zJson.restaurants || [])
              .map((x) => x.restaurant)
              .find((x) => x?.name && venueMatchOverlap(spot.name, x.name));
            if (r) {
              const rating = Number(r.user_rating?.aggregate_rating);
              const votes = Number(r.user_rating?.votes);
              items.push({
                venueId: spot.venueId,
                provider: "zomato",
                externalId: r.id,
                rating: Number.isFinite(rating) && rating > 0 ? rating : undefined,
                maxRating: 5,
                reviewCount: Number.isFinite(votes) ? votes : undefined,
                url:
                  r.url && /^https:\/\/(?:www\.)?zomato\.com\//i.test(r.url)
                    ? r.url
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
