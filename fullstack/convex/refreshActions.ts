"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

// Core Sydney flagship batch audited daily for still-open status, hours, and best reviews
const DAILY_AUDIT_BATCH = [
  { venueId: "single-o", name: "Single O", address: "60-64 Reservoir St, Surry Hills NSW", cuisine: "Coffee & Brunch", neighborhood: "Surry Hills" },
  { venueId: "sydney-fish-market", name: "Sydney Fish Market", address: "Blackwattle Bay, Sydney NSW", cuisine: "Seafood & Oysters", neighborhood: "Pyrmont" },
  { venueId: "ho-jiak-haymarket", name: "Ho Jiak Haymarket", address: "92 Hay St, Haymarket NSW", cuisine: "Malaysian & SE Asian", neighborhood: "Haymarket" },
  { venueId: "bistecca", name: "Bistecca", address: "3 Dalley St, Sydney NSW", cuisine: "Steakhouse & Grill", neighborhood: "Sydney CBD" },
  { venueId: "paramount-coffee-project", name: "Paramount Coffee Project", address: "80 Commonwealth St, Surry Hills NSW", cuisine: "Coffee & Brunch", neighborhood: "Surry Hills" },
  { venueId: "firedoor", name: "Firedoor", address: "23-33 Mary St, Surry Hills NSW", cuisine: "Steakhouse & Grill", neighborhood: "Surry Hills" },
  { venueId: "the-gidley", name: "The Gidley", address: "161 King St, Sydney NSW", cuisine: "Steakhouse & Grill", neighborhood: "Sydney CBD" },
  { venueId: "mr-wong", name: "Mr. Wong", address: "3 Bridge Ln, Sydney NSW", cuisine: "Chinese & Cantonese", neighborhood: "Sydney CBD" },
  { venueId: "restaurant-hubert", name: "Restaurant Hubert", address: "15 Bligh St, Sydney NSW", cuisine: "French & Italian", neighborhood: "Sydney CBD" },
  { venueId: "gelato-messina", name: "Gelato Messina", address: "Darling Square, Sydney NSW", cuisine: "Gelato & Desserts", neighborhood: "Haymarket" },
  { venueId: "chat-thai-haymarket", name: "Chat Thai Haymarket", address: "20 Campbell St, Haymarket NSW", cuisine: "Malaysian & SE Asian", neighborhood: "Haymarket" },
  { venueId: "gumshara", name: "Gumshara", address: "9 Kimber Ln, Haymarket NSW", cuisine: "Japanese", neighborhood: "Haymarket" }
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
  { venueId: "gumshara", keywords: ["gumshara"] },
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
  { venueId: "rockpool-bar-and-grill", keywords: ["rockpool"] },
  { venueId: "lotus-barangaroo", keywords: ["lotus barangaroo"] }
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
      source: "reddit" | "youtube" | "tiktok" | "x";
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
    if (discovered.length < 8) {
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
            if (discovered.length >= 12) break;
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
              source: "x",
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
