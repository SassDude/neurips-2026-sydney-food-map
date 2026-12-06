import { internalMutation, mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export const listLiveStatuses = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("venues").take(200);
  }
});

export const applyRefreshBatch = internalMutation({
  args: {
    updates: v.array(
      v.object({
        venueId: v.string(),
        name: v.string(),
        address: v.string(),
        cuisine: v.string(),
        neighborhood: v.string(),
        googlePlaceId: v.optional(v.string()),
        businessStatus: v.union(
          v.literal("OPERATIONAL"),
          v.literal("CLOSED_TEMPORARILY"),
          v.literal("CLOSED_PERMANENTLY"),
          v.literal("UNVERIFIED")
        ),
        googleRating: v.optional(v.number()),
        googleReviews: v.optional(v.number()),
        sentimentScore: v.optional(v.number()),
        hoursSummary: v.optional(v.string()),
        reviews: v.array(
          v.object({
            author: v.string(),
            rating: v.optional(v.number()),
            snippet: v.string(),
            publishedAt: v.string(),
            sourceUrl: v.optional(v.string())
          })
        )
      })
    )
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    for (const item of args.updates) {
      const existing = await ctx.db
        .query("venues")
        .withIndex("by_venueId", (q) => q.eq("venueId", item.venueId))
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          googlePlaceId: item.googlePlaceId,
          businessStatus: item.businessStatus,
          googleRating: item.googleRating,
          googleReviews: item.googleReviews,
          sentimentScore: item.sentimentScore,
          hoursSummary: item.hoursSummary,
          lastVerifiedAt: now
        });
      } else {
        await ctx.db.insert("venues", {
          venueId: item.venueId,
          name: item.name,
          address: item.address,
          cuisine: item.cuisine,
          neighborhood: item.neighborhood,
          googlePlaceId: item.googlePlaceId,
          businessStatus: item.businessStatus,
          googleRating: item.googleRating,
          googleReviews: item.googleReviews,
          sentimentScore: item.sentimentScore,
          hot30d: false,
          hoursSummary: item.hoursSummary,
          lastVerifiedAt: now
        });
      }

      if (item.businessStatus === "OPERATIONAL" && item.reviews.length > 0) {
        for (const rev of item.reviews) {
          await ctx.db.insert("venueReviews", {
            venueId: item.venueId,
            source: "google",
            author: rev.author,
            rating: rev.rating,
            snippet: rev.snippet,
            sourceUrl: rev.sourceUrl,
            publishedAt: rev.publishedAt,
            indexedAt: now
          });
        }
      }
    }
    return args.updates.length;
  }
});

export const logCronRun = internalMutation({
  args: {
    jobName: v.string(),
    status: v.union(v.literal("ok"), v.literal("skipped"), v.literal("error")),
    refreshedCount: v.number(),
    closedDetected: v.array(v.string()),
    message: v.string()
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("cronLogs", {
      ...args,
      ranAt: Date.now()
    });
  }
});

export const upsertTrendingDiscoveries = internalMutation({
  args: {
    items: v.array(
      v.object({
        externalId: v.string(),
        city: v.string(),
        source: v.union(
          v.literal("reddit"),
          v.literal("youtube"),
          v.literal("tiktok"),
          v.literal("x")
        ),
        title: v.string(),
        url: v.string(),
        author: v.string(),
        score: v.number(),
        snippet: v.string(),
        matchedVenueId: v.optional(v.string()),
        publishedAt: v.string()
      })
    )
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    let upserted = 0;
    for (const item of args.items) {
      const existing = await ctx.db
        .query("trendingDiscoveries")
        .withIndex("by_externalId", (q) => q.eq("externalId", item.externalId))
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, {
          score: item.score,
          matchedVenueId: item.matchedVenueId,
          discoveredAt: now
        });
      } else {
        await ctx.db.insert("trendingDiscoveries", {
          ...item,
          discoveredAt: now
        });
      }
      upserted += 1;
    }
    return upserted;
  }
});

export const listTrendingDiscoveries = query({
  args: { city: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const city = args.city || "sydney";
    const rows = await ctx.db
      .query("trendingDiscoveries")
      .withIndex("by_city_discovered", (q) => q.eq("city", city))
      .order("desc")
      .take(12);
    return rows.map((r) => ({
      id: r.externalId,
      city: r.city,
      source: r.source,
      title: r.title,
      url: r.url,
      author: r.author,
      score: r.score,
      snippet: r.snippet,
      matchedVenueId: r.matchedVenueId,
      publishedAt: r.publishedAt,
      discoveredAt: r.discoveredAt
    }));
  }
});

export const latestCronRuns = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("cronLogs")
      .withIndex("by_ranAt")
      .order("desc")
      .take(6);
    return rows.map((r) => ({
      jobName: r.jobName,
      status: r.status,
      refreshedCount: r.refreshedCount,
      closedDetected: r.closedDetected,
      message: r.message,
      ranAt: r.ranAt
    }));
  }
});

const ALLOWED_EXPANSION_CITIES = new Set([
  "melbourne",
  "tokyo",
  "sf",
  "london",
  "nyc"
]);

export const listCityVotes = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("cityVotes").take(500);
    const counts: Record<string, number> = {};
    const nominations: Record<
      string,
      Array<{ spot: string; socialUrl?: string; createdAt: number }>
    > = {};

    for (const r of rows) {
      counts[r.citySlug] = (counts[r.citySlug] || 0) + 1;
      if (r.spotSuggestion) {
        if (!nominations[r.citySlug]) nominations[r.citySlug] = [];
        if (nominations[r.citySlug].length < 8) {
          nominations[r.citySlug].push({
            spot: r.spotSuggestion,
            socialUrl: r.socialUrl,
            createdAt: r.createdAt
          });
        }
      }
    }

    return { counts, nominations };
  }
});

export const voteNextCity = mutation({
  args: {
    citySlug: v.string(),
    clientVoterId: v.optional(v.string()),
    spotSuggestion: v.optional(v.string()),
    socialUrl: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const slug = args.citySlug.trim().toLowerCase();
    if (!ALLOWED_EXPANSION_CITIES.has(slug)) {
      throw new Error("Unsupported expansion city.");
    }
    const authUserId = await getAuthUserId(ctx);
    const voterKey = authUserId
      ? `user:${authUserId}`
      : `guest:${(args.clientVoterId || "anon").slice(0, 64)}`;

    const cleanSpot = args.spotSuggestion
      ? args.spotSuggestion.trim().slice(0, 120)
      : undefined;
    let cleanUrl: string | undefined = undefined;
    if (args.socialUrl && args.socialUrl.trim()) {
      const raw = args.socialUrl.trim();
      if (/^https:\/\//i.test(raw)) {
        cleanUrl = raw.slice(0, 300);
      }
    }

    const existing = await ctx.db
      .query("cityVotes")
      .withIndex("by_city_voter", (q) =>
        q.eq("citySlug", slug).eq("voterKey", voterKey)
      )
      .first();

    if (existing) {
      if (cleanSpot || cleanUrl) {
        await ctx.db.patch(existing._id, {
          spotSuggestion: cleanSpot || existing.spotSuggestion,
          socialUrl: cleanUrl || existing.socialUrl
        });
      }
      return { voted: true, updated: true };
    }

    await ctx.db.insert("cityVotes", {
      citySlug: slug,
      voterKey,
      spotSuggestion: cleanSpot,
      socialUrl: cleanUrl,
      createdAt: Date.now()
    });
    return { voted: true, updated: false };
  }
});
