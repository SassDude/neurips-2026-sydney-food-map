import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx
} from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { getActiveAuthUserId } from "./authHelpers";
import {
  ALLOWED_EXPANSION_CITIES,
  cleanBoundedText,
  cleanInstagramHandle,
  isValidCommunityCoords,
  sanitizeCommunitySourceUrl,
  shouldIncrementCityVoteLiveDelta
} from "./validation";

export const listLiveStatuses = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("venues").take(500);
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
        const existingReviews = await ctx.db
          .query("venueReviews")
          .withIndex("by_venueId", (q) => q.eq("venueId", item.venueId))
          .take(50);
        const seenKeys = new Set(
          existingReviews.map(
            (r) => `${r.source}|${r.author.toLowerCase()}|${r.snippet.slice(0, 60).toLowerCase()}`
          )
        );
        for (const rev of item.reviews) {
          const dedupKey = `google|${rev.author.toLowerCase()}|${rev.snippet.slice(0, 60).toLowerCase()}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);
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

export const listVenueIntegrations = query({
  args: {},
  handler: async (ctx) => {
    const [integrationRows, reviewRows] = await Promise.all([
      ctx.db.query("venueIntegrations").take(400),
      ctx.db.query("venueReviews").take(400)
    ]);
    return {
      integrations: integrationRows.map((row) => ({
        venueId: row.venueId,
        provider: row.provider,
        externalId: row.externalId,
        rating: row.rating,
        maxRating: row.maxRating,
        reviewCount: row.reviewCount,
        price: row.price,
        url: row.url,
        isClosed: row.isClosed,
        statusNote: row.statusNote,
        metadataJson: row.metadataJson,
        syncedAt: row.syncedAt
      })),
      reviews: reviewRows.map((r) => ({
        venueId: r.venueId,
        source: r.source,
        author: r.author,
        rating: r.rating,
        snippet: r.snippet,
        sourceUrl: r.sourceUrl,
        publishedAt: r.publishedAt
      }))
    };
  }
});

export const upsertVenueIntegrationsBatch = internalMutation({
  args: {
    items: v.array(
      v.object({
        venueId: v.string(),
        provider: v.union(
          v.literal("yelp"),
          v.literal("zomato"),
          v.literal("opentable"),
          v.literal("foursquare"),
          v.literal("tripadvisor"),
          v.literal("osm")
        ),
        externalId: v.optional(v.string()),
        rating: v.optional(v.number()),
        maxRating: v.optional(v.number()),
        reviewCount: v.optional(v.number()),
        price: v.optional(v.string()),
        url: v.string(),
        isClosed: v.optional(v.boolean()),
        statusNote: v.optional(v.string()),
        metadataJson: v.optional(v.string())
      })
    ),
    reviews: v.array(
      v.object({
        venueId: v.string(),
        source: v.union(
          v.literal("yelp"),
          v.literal("zomato"),
          v.literal("foursquare"),
          v.literal("tripadvisor"),
          v.literal("opentable")
        ),
        author: v.string(),
        rating: v.optional(v.number()),
        snippet: v.string(),
        sourceUrl: v.optional(v.string()),
        publishedAt: v.string()
      })
    )
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    let upserted = 0;

    for (const item of args.items) {
      const existing = await ctx.db
        .query("venueIntegrations")
        .withIndex("by_venue_provider", (q) =>
          q.eq("venueId", item.venueId).eq("provider", item.provider)
        )
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          externalId: item.externalId,
          rating: item.rating,
          maxRating: item.maxRating,
          reviewCount: item.reviewCount,
          price: item.price,
          url: item.url,
          isClosed: item.isClosed,
          statusNote: item.statusNote,
          metadataJson: item.metadataJson,
          syncedAt: now
        });
      } else {
        await ctx.db.insert("venueIntegrations", {
          ...item,
          syncedAt: now
        });
      }
      upserted += 1;
    }

    const seenByVenue = new Map<string, Set<string>>();
    for (const rev of args.reviews) {
      let seen = seenByVenue.get(rev.venueId);
      if (!seen) {
        const existingRevs = await ctx.db
          .query("venueReviews")
          .withIndex("by_venueId", (q) => q.eq("venueId", rev.venueId))
          .take(60);
        seen = new Set(
          existingRevs.map(
            (r) =>
              `${r.source}|${r.author.toLowerCase()}|${r.snippet.slice(0, 60).toLowerCase()}`
          )
        );
        seenByVenue.set(rev.venueId, seen);
      }
      const key = `${rev.source}|${rev.author.toLowerCase()}|${rev.snippet.slice(0, 60).toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);

      await ctx.db.insert("venueReviews", {
        venueId: rev.venueId,
        source: rev.source,
        author: rev.author,
        rating: rev.rating,
        snippet: rev.snippet,
        sourceUrl: rev.sourceUrl,
        publishedAt: rev.publishedAt,
        indexedAt: now
      });
    }

    return upserted;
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
          v.literal("x"),
          v.literal("editorial")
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

const CITY_VOTE_BACKFILL_PAGE_SIZE = 200;

function queryVerifiedCityVotesPage(
  ctx: MutationCtx,
  slug: string,
  cursor: string | null
) {
  return ctx.db
    .query("cityVotes")
    .withIndex("by_city_voter", (q) =>
      q.eq("citySlug", slug).gte("voterKey", "user:").lt("voterKey", "user;")
    )
    .paginate({ numItems: CITY_VOTE_BACKFILL_PAGE_SIZE, cursor });
}

export const continueCityVoteBackfill = internalMutation({
  args: {
    citySlug: v.string(),
    runId: v.number()
  },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; scanned: number }> => {
    const slug = args.citySlug.trim().toLowerCase();
    const counter = await ctx.db
      .query("cityVoteCounts")
      .withIndex("by_city", (q) => q.eq("citySlug", slug))
      .first();
    if (
      !counter ||
      counter.backfillState !== "backfilling" ||
      counter.backfillRunId !== args.runId
    ) {
      return { done: true, scanned: 0 };
    }

    const cutoff = counter.backfillCutoffCreationTime ?? counter.updatedAt;
    const page = await queryVerifiedCityVotesPage(
      ctx,
      slug,
      counter.backfillCursor ?? null
    );
    let pageVerified = 0;
    for (const row of page.page) {
      if (row._creationTime <= cutoff) {
        pageVerified += 1;
      }
    }
    const nextLastVoterKey =
      page.page.length > 0
        ? page.page[page.page.length - 1].voterKey
        : counter.backfillScannedLastVoterKey;
    const now = Date.now();

    if (!page.isDone) {
      await ctx.db.patch(counter._id, {
        verifiedCount: counter.verifiedCount + pageVerified,
        backfillCursor: page.continueCursor,
        backfillScannedLastVoterKey: nextLastVoterKey,
        updatedAt: now
      });
      await ctx.scheduler.runAfter(0, internal.venues.continueCityVoteBackfill, {
        citySlug: slug,
        runId: args.runId
      });
      return { done: false, scanned: page.page.length };
    }

    await ctx.db.patch(counter._id, {
      verifiedCount:
        counter.verifiedCount + pageVerified + (counter.liveDelta ?? 0),
      backfillState: "ready",
      backfillCursor: null,
      backfillScannedLastVoterKey: undefined,
      liveDelta: 0,
      updatedAt: now
    });
    return { done: true, scanned: page.page.length };
  }
});

export const startCityVoteBackfill = internalMutation({
  args: { citySlug: v.string() },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; scanned: number }> => {
    const slug = args.citySlug.trim().toLowerCase();
    if (!ALLOWED_CITY_SET.has(slug)) {
      throw new Error("Unsupported expansion city.");
    }

    const now = Date.now();
    const [latest, existing] = await Promise.all([
      ctx.db
        .query("cityVotes")
        .withIndex("by_city", (q) => q.eq("citySlug", slug))
        .order("desc")
        .first(),
      ctx.db
        .query("cityVoteCounts")
        .withIndex("by_city", (q) => q.eq("citySlug", slug))
        .first()
    ]);

    if (!latest) {
      const emptyPatch = {
        verifiedCount: 0,
        backfillState: "ready" as const,
        backfillCursor: null,
        backfillCutoffCreationTime: undefined,
        backfillScannedLastVoterKey: undefined,
        backfillRunId: undefined,
        liveDelta: 0,
        updatedAt: now
      };
      if (existing) {
        await ctx.db.patch(existing._id, emptyPatch);
      } else {
        await ctx.db.insert("cityVoteCounts", {
          citySlug: slug,
          ...emptyPatch
        });
      }
      return { done: true, scanned: 0 };
    }

    const runId = Math.max(now, (existing?.backfillRunId ?? 0) + 1);
    const cutoff = latest._creationTime;
    const page = await queryVerifiedCityVotesPage(ctx, slug, null);
    let pageVerified = 0;
    for (const row of page.page) {
      if (row._creationTime <= cutoff) {
        pageVerified += 1;
      }
    }
    const lastVoterKey =
      page.page.length > 0 ? page.page[page.page.length - 1].voterKey : undefined;

    const patch = {
      verifiedCount: pageVerified,
      backfillState: page.isDone ? ("ready" as const) : ("backfilling" as const),
      backfillCursor: page.isDone ? null : page.continueCursor,
      backfillCutoffCreationTime: cutoff,
      backfillScannedLastVoterKey: page.isDone ? undefined : lastVoterKey,
      backfillRunId: runId,
      liveDelta: 0,
      updatedAt: now
    };
    if (existing) {
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert("cityVoteCounts", {
        citySlug: slug,
        ...patch
      });
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.venues.continueCityVoteBackfill, {
        citySlug: slug,
        runId
      });
    }
    return { done: page.isDone, scanned: page.page.length };
  }
});

export const backfillCityVoteCounts = internalMutation({
  args: { citySlug: v.optional(v.string()) },
  handler: async (ctx, args): Promise<number> => {
    const targets = args.citySlug
      ? [args.citySlug.trim().toLowerCase()]
      : [...ALLOWED_EXPANSION_CITIES];
    for (const slug of targets) {
      if (!ALLOWED_CITY_SET.has(slug)) {
        throw new Error("Unsupported expansion city.");
      }
    }

    for (const slug of targets) {
      await ctx.scheduler.runAfter(0, internal.venues.startCityVoteBackfill, {
        citySlug: slug
      });
    }
    return targets.length;
  }
});

export const listCityVotes = query({
  args: {},
  handler: async (ctx) => {
    const counts: Record<string, number> = {};
    const pendingCities: string[] = [];
    const nominations: Record<
      string,
      Array<{ spot: string; socialUrl?: string; createdAt: number }>
    > = {};

    for (const slug of ALLOWED_EXPANSION_CITIES) {
      const counter = await ctx.db
        .query("cityVoteCounts")
        .withIndex("by_city", (q) => q.eq("citySlug", slug))
        .first();

      if (counter && counter.backfillState !== "backfilling") {
        counts[slug] = counter.verifiedCount;
      } else if (counter && counter.backfillState === "backfilling") {
        pendingCities.push(slug);
      } else {
        const verifiedRows = await ctx.db
          .query("cityVotes")
          .withIndex("by_city_voter", (q) =>
            q.eq("citySlug", slug).gte("voterKey", "user:").lt("voterKey", "user;")
          )
          .take(CITY_VOTE_BACKFILL_PAGE_SIZE + 1);
        if (verifiedRows.length <= CITY_VOTE_BACKFILL_PAGE_SIZE) {
          counts[slug] = verifiedRows.length;
        } else {
          pendingCities.push(slug);
        }
      }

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
    }

    return { counts, nominations, pendingCities };
  }
});

export const voteNextCity = mutation({
  args: {
    citySlug: v.string(),
    clientVoterId: v.optional(v.string()),
    spotSuggestion: v.optional(v.string()),
    socialUrl: v.optional(v.string())
  },
  handler: async (
    ctx,
    args
  ): Promise<{ voted: boolean; updated: boolean }> => {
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

    const now = Date.now();
    const counter = await ctx.db
      .query("cityVoteCounts")
      .withIndex("by_city", (q) => q.eq("citySlug", slug))
      .first();

    if (counter) {
      const newVoteId = await ctx.db.insert("cityVotes", {
        citySlug: slug,
        voterKey,
        spotSuggestion: cleanSpot,
        socialUrl: cleanUrl,
        createdAt: now
      });
      if (counter.backfillState === "backfilling") {
        const inserted = await ctx.db.get(newVoteId);
        const shouldDelta =
          !inserted ||
          shouldIncrementCityVoteLiveDelta(
            { voterKey, _creationTime: inserted._creationTime },
            {
              cutoffCreationTime:
                counter.backfillCutoffCreationTime ?? counter.updatedAt,
              scannedLastVoterKey: counter.backfillScannedLastVoterKey
            }
          );
        if (shouldDelta) {
          await ctx.db.patch(counter._id, {
            liveDelta: (counter.liveDelta ?? 0) + 1,
            updatedAt: now
          });
        }
      } else {
        await ctx.db.patch(counter._id, {
          verifiedCount: counter.verifiedCount + 1,
          updatedAt: now
        });
      }
      return { voted: true, updated: false };
    }

    const latestBeforeInsert = await ctx.db
      .query("cityVotes")
      .withIndex("by_city", (q) => q.eq("citySlug", slug))
      .order("desc")
      .first();

    const newVoteId = await ctx.db.insert("cityVotes", {
      citySlug: slug,
      voterKey,
      spotSuggestion: cleanSpot,
      socialUrl: cleanUrl,
      createdAt: now
    });

    if (!latestBeforeInsert) {
      await ctx.db.insert("cityVoteCounts", {
        citySlug: slug,
        verifiedCount: 1,
        backfillState: "ready",
        backfillCursor: null,
        liveDelta: 0,
        updatedAt: now
      });
      return { voted: true, updated: false };
    }

    const cutoff = latestBeforeInsert._creationTime;
    const page = await queryVerifiedCityVotesPage(ctx, slug, null);
    let pageVerified = 0;
    for (const row of page.page) {
      if (row._id !== newVoteId && row._creationTime <= cutoff) {
        pageVerified += 1;
      }
    }

    if (page.isDone) {
      await ctx.db.insert("cityVoteCounts", {
        citySlug: slug,
        verifiedCount: pageVerified + 1,
        backfillState: "ready",
        backfillCursor: null,
        liveDelta: 0,
        updatedAt: now
      });
    } else {
      const lastVoterKey =
        page.page.length > 0
          ? page.page[page.page.length - 1].voterKey
          : undefined;
      const inserted = await ctx.db.get(newVoteId);
      const initialDelta =
        !inserted ||
        shouldIncrementCityVoteLiveDelta(
          { voterKey, _creationTime: inserted._creationTime },
          { cutoffCreationTime: cutoff, scannedLastVoterKey: lastVoterKey }
        )
          ? 1
          : 0;
      const runId = now;
      await ctx.db.insert("cityVoteCounts", {
        citySlug: slug,
        verifiedCount: pageVerified,
        backfillState: "backfilling",
        backfillCursor: page.continueCursor,
        backfillCutoffCreationTime: cutoff,
        backfillScannedLastVoterKey: lastVoterKey,
        backfillRunId: runId,
        liveDelta: initialDelta,
        updatedAt: now
      });
      await ctx.scheduler.runAfter(0, internal.venues.continueCityVoteBackfill, {
        citySlug: slug,
        runId
      });
    }
    return { voted: true, updated: false };
  }
});

const ALLOWED_COMMUNITY_CITIES = new Set([
  "sydney",
  "melbourne",
  "tokyo",
  "sf",
  "london",
  "nyc"
]);

export const listCommunityVenues = query({
  args: { city: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const city = (args.city || "sydney").toLowerCase();
    if (!ALLOWED_COMMUNITY_CITIES.has(city)) return [];
    const rows = await ctx.db
      .query("communityVenues")
      .withIndex("by_city_status_created", (q) =>
        q.eq("city", city).eq("status", "approved")
      )
      .order("desc")
      .take(100);
    return rows.map((r) => ({
      id: `community-${r._id}`,
      name: r.name,
      neighborhood: r.neighborhood,
      cuisine: r.cuisine,
      address: r.address,
      lat: r.lat,
      lng: r.lng,
      price: r.price,
      tips: r.tips,
      instagramHandle: r.instagramHandle,
      sourceUrl: sanitizeCommunitySourceUrl(r.sourceUrl),
      submittedByName: r.submittedByName,
      createdAt: r.createdAt
    }));
  }
});

function asConvexValidationError<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ConvexError) throw err;
    throw new ConvexError(
      err instanceof Error && err.message.trim()
        ? err.message
        : "Invalid spot details."
    );
  }
}

export const submitCommunityVenue = mutation({
  args: {
    city: v.optional(v.string()),
    name: v.string(),
    neighborhood: v.string(),
    cuisine: v.string(),
    address: v.string(),
    lat: v.number(),
    lng: v.number(),
    price: v.string(),
    tips: v.string(),
    instagramHandle: v.optional(v.string()),
    sourceUrl: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to add a new spot to wheresgood.food.");
    }
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new ConvexError("Account not found. Please sign in again.");
    }
    const rawSubmittedBy =
      (typeof user.name === "string" && user.name.trim()) || "Community";
    const submittedByName = asConvexValidationError(() =>
      cleanBoundedText(rawSubmittedBy, 60, "Submitter", 1)
    );

    const name = asConvexValidationError(() =>
      cleanBoundedText(args.name, 90, "Spot name", 2)
    );
    const city = asConvexValidationError(() =>
      cleanBoundedText(args.city || "sydney", 32, "City", 2)
    ).toLowerCase();
    if (!ALLOWED_COMMUNITY_CITIES.has(city)) {
      throw new ConvexError("Unsupported city.");
    }

    if (!isValidCommunityCoords(city, args.lat, args.lng)) {
      throw new ConvexError(`Coordinates must be valid and within ${city}.`);
    }
    if (
      city === "melbourne" &&
      (args.lat < -38.15 || args.lat > -37.55 || args.lng < 144.65 || args.lng > 145.35)
    ) {
      throw new ConvexError("Coordinates must be within Greater Melbourne.");
    }

    const now = Date.now();
    const hourAgo = now - 3600_000;
    const recentMine = await ctx.db
      .query("communityVenues")
      .withIndex("by_user", (q) =>
        q.eq("submittedByUserId", userId).gt("createdAt", hourAgo)
      )
      .take(4);
    if (recentMine.length >= 3) {
      throw new ConvexError(
        "Rate limit reached. You can submit up to 3 spots per hour."
      );
    }

    const dayAgo = now - 86_400_000;
    const recentCity = await ctx.db
      .query("communityVenues")
      .withIndex("by_city_created", (q) =>
        q.eq("city", city).gt("createdAt", dayAgo)
      )
      .take(31);
    if (recentCity.length >= 30) {
      throw new ConvexError(
        "Daily community submission capacity for this city reached. Please try again tomorrow."
      );
    }

    const totalMine = await ctx.db
      .query("communityVenues")
      .withIndex("by_user", (q) => q.eq("submittedByUserId", userId))
      .take(11);
    if (totalMine.length >= 10) {
      throw new ConvexError(
        "Community spot submission limit reached for this account."
      );
    }

    const defaultNeighborhood =
      city === "melbourne" ? "Melbourne CBD" : "Sydney CBD";
    const defaultAddress =
      city === "melbourne" ? "Melbourne VIC" : "Sydney NSW";
    const sourceUrl = sanitizeCommunitySourceUrl(args.sourceUrl);
    const ig = asConvexValidationError(() =>
      cleanInstagramHandle(args.instagramHandle)
    );
    const neighborhood = asConvexValidationError(() =>
      cleanBoundedText(
        args.neighborhood || defaultNeighborhood,
        60,
        "Neighborhood",
        1
      )
    );
    const cuisine = asConvexValidationError(() =>
      cleanBoundedText(args.cuisine || "Modern Australian", 50, "Cuisine", 1)
    );
    const address = asConvexValidationError(() =>
      cleanBoundedText(args.address || defaultAddress, 140, "Address", 1)
    );
    const tips = asConvexValidationError(() =>
      cleanBoundedText(
        args.tips || "Community-submitted spot on wheresgood.food.",
        260,
        "Tips",
        1
      )
    );
    const price = ["$", "$$", "$$$", "$$$$"].includes(args.price)
      ? args.price
      : "$$";

    return await ctx.db.insert("communityVenues", {
      city,
      name,
      neighborhood,
      cuisine,
      address,
      lat: args.lat,
      lng: args.lng,
      price,
      tips,
      instagramHandle: ig,
      sourceUrl,
      status: "pending",
      submittedByUserId: userId,
      submittedByName,
      createdAt: now
    });
  }
});

export const moderateCommunityVenue = internalMutation({
  args: {
    venueId: v.id("communityVenues"),
    status: v.union(v.literal("approved"), v.literal("rejected"))
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.venueId);
    if (!existing) {
      throw new Error("Community venue not found.");
    }
    await ctx.db.patch(args.venueId, { status: args.status });
    return { updated: true, status: args.status };
  }
});

export const recordClickEvent = internalMutation({
  args: {
    eventType: v.union(
      v.literal("referral_first_table"),
      v.literal("referral_eatclub"),
      v.literal("booking_click"),
      v.literal("share_near_me"),
      v.literal("venue_open"),
      v.literal("integration_click")
    ),
    targetId: v.string(),
    label: v.string()
  },
  handler: async (ctx, args) => {
    const minuteAgo = Date.now() - 60_000;
    const recent = await ctx.db
      .query("clickEvents")
      .withIndex("by_type_created", (q) =>
        q.eq("eventType", args.eventType).gt("createdAt", minuteAgo)
      )
      .take(61);
    if (recent.length >= 60) {
      return { throttled: true };
    }
    await ctx.db.insert("clickEvents", {
      eventType: args.eventType,
      targetId: cleanBoundedText(args.targetId, 80, "Target", 1),
      label: cleanBoundedText(args.label, 100, "Label", 1),
      createdAt: Date.now()
    });
    return { throttled: false };
  }
});

export const getAnalyticsSummary = internalQuery({
  args: {},
  handler: async (ctx) => {
    const types = [
      "referral_first_table",
      "referral_eatclub",
      "booking_click",
      "share_near_me",
      "venue_open",
      "integration_click"
    ] as const;
    const totals: Record<string, number> = {};
    for (const t of types) {
      const rows = await ctx.db
        .query("clickEvents")
        .withIndex("by_type_created", (q) => q.eq("eventType", t))
        .order("desc")
        .take(500);
      totals[t] = rows.length;
    }
    return totals;
  }
});
