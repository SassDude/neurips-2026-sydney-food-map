import { internalMutation, query } from "./_generated/server";
import { v } from "convex/values";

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
