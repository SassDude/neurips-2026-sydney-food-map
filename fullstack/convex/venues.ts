import {
  internalMutation,
  mutation,
  query,
  type MutationCtx
} from "./_generated/server";
import { v } from "convex/values";
import { getActiveAuthUserId } from "./authHelpers";
import { ALLOWED_EXPANSION_CITIES, cleanBoundedText } from "./validation";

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
      ranAt: r.ranAt
    }));
  }
});

const ALLOWED_CITY_SET = new Set<string>(ALLOWED_EXPANSION_CITIES);

function sanitizeVoteSocialUrl(raw: string | undefined): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
      return parsed.toString().slice(0, 300);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function computeExactVerifiedCityVotes(ctx: MutationCtx, slug: string): Promise<number> {
  const rows = await ctx.db
    .query("cityVotes")
    .withIndex("by_city", (q) => q.eq("citySlug", slug))
    .collect();
  return rows.filter((r) => r.voterKey.startsWith("user:")).length;
}

async function getOrInitCityVoteCount(ctx: MutationCtx, slug: string) {
  const existing = await ctx.db
    .query("cityVoteCounts")
    .withIndex("by_city", (q) => q.eq("citySlug", slug))
    .first();
  if (existing) return existing;

  const verifiedCount = await computeExactVerifiedCityVotes(ctx, slug);
  const now = Date.now();
  const id = await ctx.db.insert("cityVoteCounts", {
    citySlug: slug,
    verifiedCount,
    updatedAt: now
  });
  return {
    _id: id,
    citySlug: slug,
    verifiedCount,
    updatedAt: now
  };
}

export const backfillCityVoteCounts = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    for (const slug of ALLOWED_EXPANSION_CITIES) {
      const verifiedCount = await computeExactVerifiedCityVotes(ctx, slug);
      const existing = await ctx.db
        .query("cityVoteCounts")
        .withIndex("by_city", (q) => q.eq("citySlug", slug))
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, {
          verifiedCount,
          updatedAt: now
        });
      } else {
        await ctx.db.insert("cityVoteCounts", {
          citySlug: slug,
          verifiedCount,
          updatedAt: now
        });
      }
    }
    return ALLOWED_EXPANSION_CITIES.length;
  }
});

export const listCityVotes = query({
  args: {},
  handler: async (ctx) => {
    const counts: Record<string, number> = {};
    const nominations: Record<
      string,
      Array<{ spot: string; socialUrl?: string; createdAt: number }>
    > = {};

    for (const slug of ALLOWED_EXPANSION_CITIES) {
      const counter = await ctx.db
        .query("cityVoteCounts")
        .withIndex("by_city", (q) => q.eq("citySlug", slug))
        .first();

      if (counter) {
        counts[slug] = counter.verifiedCount;
        const recentRows = await ctx.db
          .query("cityVotes")
          .withIndex("by_city", (q) => q.eq("citySlug", slug))
          .order("desc")
          .take(50);
        for (const r of recentRows) {
          if (!r.voterKey.startsWith("user:") || !r.spotSuggestion) continue;
          if (!nominations[slug]) nominations[slug] = [];
          if (nominations[slug].length < 8) {
            nominations[slug].push({
              spot: r.spotSuggestion,
              socialUrl: sanitizeVoteSocialUrl(r.socialUrl),
              createdAt: r.createdAt
            });
          }
        }
      } else {
        const rows = await ctx.db
          .query("cityVotes")
          .withIndex("by_city", (q) => q.eq("citySlug", slug))
          .order("desc")
          .take(500);
        let verifiedTotal = 0;
        for (const r of rows) {
          if (!r.voterKey.startsWith("user:")) continue;
          verifiedTotal += 1;
          if (r.spotSuggestion) {
            if (!nominations[slug]) nominations[slug] = [];
            if (nominations[slug].length < 8) {
              nominations[slug].push({
                spot: r.spotSuggestion,
                socialUrl: sanitizeVoteSocialUrl(r.socialUrl),
                createdAt: r.createdAt
              });
            }
          }
        }
        counts[slug] = verifiedTotal;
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
    if (!ALLOWED_CITY_SET.has(slug)) {
      throw new Error("Unsupported expansion city.");
    }
    const authUserId = await getActiveAuthUserId(ctx);
    if (!authUserId) {
      throw new Error("Sign in to cast a verified city vote.");
    }
    const voterKey = `user:${authUserId}`;

    const cleanSpot = args.spotSuggestion
      ? cleanBoundedText(args.spotSuggestion, 120, "Spot suggestion", 1)
      : undefined;
    const cleanUrl = sanitizeVoteSocialUrl(args.socialUrl);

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

    const counter = await getOrInitCityVoteCount(ctx, slug);
    const now = Date.now();
    await ctx.db.insert("cityVotes", {
      citySlug: slug,
      voterKey,
      spotSuggestion: cleanSpot,
      socialUrl: cleanUrl,
      createdAt: now
    });
    await ctx.db.patch(counter._id, {
      verifiedCount: counter.verifiedCount + 1,
      updatedAt: now
    });
    return { voted: true, updated: false };
  }
});
