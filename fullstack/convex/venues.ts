import { rising } from "./reviewSignals";
import { VENUE_GEO_INDEX } from "./venueGeoIndex";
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
  cleanFeedbackDetails,
  cleanInstagramHandle,
  constantTimeStringEqual,
  isValidCommunityCoords,
  sanitizeCommunitySourceUrl,
  sha256Hex,
  shouldIncrementCityVoteLiveDelta,
  validateFeedbackBranchName,
  validateFeedbackCategory,
  validateFeedbackKey,
  validateFeedbackPrUrl,
  validateFeedbackRating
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
    const now = Date.now();
    const recent = await ctx.db.query("approvedMentions")
      .withIndex("by_city_date", q => q.eq("city", city).gt("publishedMs", now - 14 * 86400000).lte("publishedMs", now))
      .order("desc").take(500);
    const highlights = rising(recent, now).map(({latest, score, count}) => ({
      id: "rising:" + latest.venueId, city, source: "editorial" as const,
      title: VENUE_GEO_INDEX[latest.venueId]?.name ?? latest.venueName ?? latest.venueId,
      author: latest.author, url: latest.url, matchedVenueId: latest.venueId, score,
      snippet: `${count} authors this week, up ${score} from the previous week.`,
      publishedAt: new Date(latest.publishedMs).toISOString(), discoveredAt: latest.publishedMs
    }));
    return [...highlights, ...rows.map((r) => ({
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
    }))].slice(0, 12);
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
      const maxNominations = slug === "suburb-request" ? 16 : 8;
      for (const r of recentRows) {
        if (!r.voterKey.startsWith("user:") || !r.spotSuggestion) continue;
        if (!nominations[slug]) nominations[slug] = [];
        if (nominations[slug].length < maxNominations) {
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

const CLICK_EVENT_TYPES = [
  "referral_first_table",
  "referral_eatclub",
  "booking_click",
  "share_near_me",
  "venue_open",
  "integration_click",
  "session_start",
  "tab_switch",
  "filter_use",
  "directions_click",
  "save_toggle",
  "roulette_spin",
  "auth_open",
  "list_export",
  "watch_play",
  "feedback_open",
  "feedback_submit",
  "city_switch",
  "inapp_open_external"
] as const;

type ClickEventType = (typeof CLICK_EVENT_TYPES)[number];

const clickEventTypeValidator = v.union(
  v.literal("referral_first_table"),
  v.literal("referral_eatclub"),
  v.literal("booking_click"),
  v.literal("share_near_me"),
  v.literal("venue_open"),
  v.literal("integration_click"),
  v.literal("session_start"),
  v.literal("tab_switch"),
  v.literal("filter_use"),
  v.literal("directions_click"),
  v.literal("save_toggle"),
  v.literal("roulette_spin"),
  v.literal("auth_open"),
  v.literal("list_export"),
  v.literal("watch_play"),
  v.literal("feedback_open"),
  v.literal("feedback_submit"),
  v.literal("city_switch"),
  v.literal("inapp_open_external")
);

async function insertBoundedClickEvent(
  ctx: MutationCtx,
  args: {
    eventType: ClickEventType;
    targetId: string;
    label: string;
    city?: "sydney" | "melbourne";
  }
) {
  const now = Date.now();
  const minuteAgo = now - 60_000;
  const recentGlobal = await ctx.db
    .query("clickEvents")
    .withIndex("by_createdAt", (q) => q.gt("createdAt", minuteAgo))
    .take(181);
  if (recentGlobal.length >= 180) {
    return { throttled: true };
  }
  const targetId = cleanBoundedText(args.targetId, 80, "Target", 1);
  const label = cleanBoundedText(args.label, 120, "Label", 1);
  await ctx.db.insert("clickEvents", {
    eventType: args.eventType,
    targetId,
    label,
    ...(args.city ? { city: args.city } : {}),
    createdAt: now
  });
  return { throttled: false };
}

export const recordClickEvent = internalMutation({
  args: {
    eventType: clickEventTypeValidator,
    targetId: v.string(),
    label: v.string(),
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne")))
  },
  handler: async (ctx, args) => insertBoundedClickEvent(ctx, args)
});

export const logInteractionEvent = mutation({
  args: {
    eventType: clickEventTypeValidator,
    targetId: v.string(),
    label: v.string(),
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne")))
  },
  handler: async (ctx, args) => insertBoundedClickEvent(ctx, args)
});

export const getAnalyticsSummary = internalQuery({
  args: {},
  handler: async (ctx) => {
    const totals: Record<string, number> = {};
    for (const t of CLICK_EVENT_TYPES) {
      const rows = await ctx.db
        .query("clickEvents")
        .withIndex("by_type_created", (q) => q.eq("eventType", t))
        .order("desc")
        .take(500);
      totals[t] = rows.length;
    }
    const feedbackStatuses = [
      "queued",
      "pr_opened",
      "triaged",
      "resolved"
    ] as const;
    const feedbackCounts: Record<string, number> = {};
    for (const status of feedbackStatuses) {
      const rows = await ctx.db
        .query("userFeedback")
        .withIndex("by_status_createdAt", (q) => q.eq("status", status))
        .order("desc")
        .take(500);
      feedbackCounts[status] = rows.length;
    }
    return {
      ...totals,
      feedbackCounts
    };
  }
});

const feedbackCategoryValidator = v.union(
  v.literal("bug"),
  v.literal("feature"),
  v.literal("wrong_info"),
  v.literal("missing_spot"),
  v.literal("ux")
);

const feedbackStatusValidator = v.union(
  v.literal("queued"),
  v.literal("pr_opened"),
  v.literal("triaged"),
  v.literal("resolved")
);

function sanitizeAuthorHandle(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^@+/, "").replace(/[^A-Za-z0-9_.-]/g, "");
  if (!cleaned) return undefined;
  return `@${cleaned.slice(0, 32)}`;
}

export const submitUserFeedback = mutation({
  args: {
    feedbackKey: v.string(),
    category: feedbackCategoryValidator,
    rating: v.optional(v.number()),
    title: v.string(),
    details: v.string(),
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    activeTab: v.optional(v.string()),
    pagePath: v.optional(v.string()),
    venueId: v.optional(v.string()),
    venueName: v.optional(v.string()),
    viewport: v.optional(v.union(v.literal("mobile"), v.literal("desktop"))),
    inAppBrowser: v.optional(v.string()),
    authorHandle: v.optional(v.string()),
    privateContact: v.optional(v.string()),
    attachTokenHash: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const hourAgo = now - 3_600_000;
    const recent = await ctx.db
      .query("userFeedback")
      .withIndex("by_createdAt", (q) => q.gt("createdAt", hourAgo))
      .take(26);
    if (recent.length >= 25) {
      throw new ConvexError(
        "Feedback queue is busy right now. Please try again shortly."
      );
    }

    const feedbackKey = validateFeedbackKey(args.feedbackKey);
    const existing = await ctx.db
      .query("userFeedback")
      .withIndex("by_feedbackKey", (q) => q.eq("feedbackKey", feedbackKey))
      .unique();
    if (existing) {
      throw new ConvexError("Feedback submission already recorded.");
    }

    const category = validateFeedbackCategory(args.category);
    const rating = validateFeedbackRating(args.rating);
    const title = asConvexValidationError(() =>
      cleanBoundedText(args.title, 120, "Feedback title", 4)
    );
    const details = cleanFeedbackDetails(args.details, 2000, 10);
    const activeTab = args.activeTab?.trim()
      ? asConvexValidationError(() =>
          cleanBoundedText(args.activeTab, 40, "Active tab", 1)
        )
      : undefined;
    const pagePath = args.pagePath?.trim()
      ? asConvexValidationError(() =>
          cleanBoundedText(args.pagePath, 160, "Page path", 1)
        )
      : undefined;
    const venueId = args.venueId?.trim()
      ? asConvexValidationError(() =>
          cleanBoundedText(args.venueId, 80, "Venue ID", 1)
        )
      : undefined;
    const venueName = args.venueName?.trim()
      ? asConvexValidationError(() =>
          cleanBoundedText(args.venueName, 120, "Venue name", 1)
        )
      : undefined;
    const inAppBrowser = args.inAppBrowser?.trim()
      ? asConvexValidationError(() =>
          cleanBoundedText(args.inAppBrowser, 40, "Browser hint", 1)
        )
      : undefined;
    const authorHandle = sanitizeAuthorHandle(args.authorHandle);
    const privateContact = args.privateContact?.trim()
      ? asConvexValidationError(() =>
          cleanBoundedText(args.privateContact, 160, "Private contact", 3)
        )
      : undefined;

    let attachTokenHash: string | undefined;
    if (args.attachTokenHash !== undefined) {
      const normalizedHash = args.attachTokenHash.trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(normalizedHash)) {
        throw new ConvexError("Invalid feedback attach token digest.");
      }
      attachTokenHash = normalizedHash;
    }

    const userId = await getActiveAuthUserId(ctx);

    await ctx.db.insert("userFeedback", {
      feedbackKey,
      category,
      ...(rating !== undefined ? { rating } : {}),
      title,
      details,
      city: args.city,
      ...(activeTab ? { activeTab } : {}),
      ...(pagePath ? { pagePath } : {}),
      ...(venueId ? { venueId } : {}),
      ...(venueName ? { venueName } : {}),
      ...(args.viewport ? { viewport: args.viewport } : {}),
      ...(inAppBrowser ? { inAppBrowser } : {}),
      ...(userId ? { userId } : {}),
      ...(authorHandle ? { authorHandle } : {}),
      ...(privateContact ? { privateContact } : {}),
      ...(attachTokenHash ? { attachTokenHash } : {}),
      status: "queued",
      createdAt: now
    });

    return {
      feedbackKey,
      status: "queued" as const
    };
  }
});

export const attachFeedbackPr = mutation({
  args: {
    feedbackKey: v.string(),
    attachToken: v.string(),
    prNumber: v.number(),
    prUrl: v.string(),
    branchName: v.string()
  },
  handler: async (ctx, args) => {
    const feedbackKey = validateFeedbackKey(args.feedbackKey);
    const row = await ctx.db
      .query("userFeedback")
      .withIndex("by_feedbackKey", (q) => q.eq("feedbackKey", feedbackKey))
      .unique();
    if (!row || !row.attachTokenHash) {
      throw new ConvexError("Feedback item cannot accept a PR attachment.");
    }
    const candidateHash = await sha256Hex(args.attachToken);
    if (!constantTimeStringEqual(candidateHash, row.attachTokenHash)) {
      throw new ConvexError("Invalid feedback PR attach token.");
    }
    if (!Number.isSafeInteger(args.prNumber) || args.prNumber <= 0) {
      throw new ConvexError("Invalid pull request number.");
    }
    const prUrl = validateFeedbackPrUrl(args.prUrl);
    const branchName = validateFeedbackBranchName(args.branchName);

    await ctx.db.patch(row._id, {
      status: "pr_opened",
      prNumber: args.prNumber,
      prUrl,
      branchName,
      attachTokenHash: undefined
    });
    return {
      feedbackKey,
      status: "pr_opened" as const,
      prNumber: args.prNumber,
      prUrl
    };
  }
});

export const listPendingFeedback = internalQuery({
  args: {},
  handler: async (ctx) => {
    const queuedRows = await ctx.db
      .query("userFeedback")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "queued"))
      .order("desc")
      .take(50);
    const prOpenedRows = await ctx.db
      .query("userFeedback")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "pr_opened"))
      .order("desc")
      .take(50);

    const combined = [
      ...queuedRows,
      ...prOpenedRows.filter((r) => !r.notifiedAt)
    ]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 50);

    return combined.map((row) => ({
      feedbackKey: row.feedbackKey,
      category: row.category,
      rating: row.rating,
      title: row.title,
      details: row.details,
      city: row.city,
      activeTab: row.activeTab,
      pagePath: row.pagePath,
      venueId: row.venueId,
      venueName: row.venueName,
      viewport: row.viewport,
      inAppBrowser: row.inAppBrowser,
      authorHandle: row.authorHandle,
      status: row.status,
      prNumber: row.prNumber,
      prUrl: row.prUrl,
      branchName: row.branchName,
      notifiedAt: row.notifiedAt,
      createdAt: row.createdAt
    }));
  }
});

export const updateFeedbackPipelineState = internalMutation({
  args: {
    feedbackKey: v.string(),
    status: v.optional(feedbackStatusValidator),
    prNumber: v.optional(v.number()),
    prUrl: v.optional(v.string()),
    branchName: v.optional(v.string()),
    notifiedAt: v.optional(v.number())
  },
  handler: async (ctx, args) => {
    const feedbackKey = validateFeedbackKey(args.feedbackKey);
    const row = await ctx.db
      .query("userFeedback")
      .withIndex("by_feedbackKey", (q) => q.eq("feedbackKey", feedbackKey))
      .unique();
    if (!row) {
      throw new ConvexError("Feedback entry not found.");
    }
    const patch: {
      status?: "queued" | "pr_opened" | "triaged" | "resolved";
      prNumber?: number;
      prUrl?: string;
      branchName?: string;
      notifiedAt?: number;
      attachTokenHash?: undefined;
    } = {};
    if (args.status !== undefined) patch.status = args.status;
    if (args.prNumber !== undefined) {
      if (!Number.isSafeInteger(args.prNumber) || args.prNumber <= 0) {
        throw new ConvexError("Invalid pull request number.");
      }
      patch.prNumber = args.prNumber;
    }
    if (args.prUrl !== undefined) patch.prUrl = validateFeedbackPrUrl(args.prUrl);
    if (args.branchName !== undefined) {
      patch.branchName = validateFeedbackBranchName(args.branchName);
    }
    if (args.notifiedAt !== undefined) {
      if (!Number.isFinite(args.notifiedAt) || args.notifiedAt <= 0) {
        throw new ConvexError("Invalid notification timestamp.");
      }
      patch.notifiedAt = args.notifiedAt;
    }
    if (args.prUrl !== undefined || args.status === "pr_opened") {
      patch.attachTokenHash = undefined;
    }
    await ctx.db.patch(row._id, patch);
    return { updated: true, feedbackKey };
  }
});

const VISIT_ID_RE = /^[A-Za-z0-9_-]{8,48}$/;
const YMD_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const returnGapBucketValidator = v.union(
  v.literal("first"),
  v.literal("<1h"),
  v.literal("1-6h"),
  v.literal("6-24h"),
  v.literal("1-3d"),
  v.literal("3d+")
);

const exitOutcomeValidator = v.union(
  v.literal("happy_outbound"),
  v.literal("engaged_saved"),
  v.literal("auth_abandoned"),
  v.literal("zero_results_exit"),
  v.literal("browsed_no_action"),
  v.literal("quick_exit"),
  v.literal("instant_bounce")
);

function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeSessionTabs(raw: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const cleaned = String(item ?? "")
      .replace(/[^A-Za-z0-9_:-]/g, "")
      .slice(0, 24);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 8) break;
  }
  return out;
}

export const upsertSessionSummary = mutation({
  args: {
    visitId: v.string(),
    cohortDay: v.string(),
    visitDay: v.string(),
    daysSinceFirst: v.number(),
    visitNumber: v.number(),
    returnGapBucket: returnGapBucketValidator,
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    entryReferrer: v.string(),
    inAppBrowser: v.string(),
    viewport: v.union(v.literal("mobile"), v.literal("desktop")),
    dwellSec: v.number(),
    maxScrollPct: v.number(),
    firstActionSec: v.optional(v.number()),
    actionsCount: v.number(),
    tabsVisited: v.array(v.string()),
    venuesOpenedCount: v.number(),
    zeroResultHits: v.number(),
    authOpened: v.boolean(),
    authCompleted: v.boolean(),
    exitOutcome: exitOutcomeValidator,
    lastAction: v.string()
  },
  handler: async (ctx, args) => {
    const visitId = args.visitId.trim();
    if (!VISIT_ID_RE.test(visitId)) {
      throw new ConvexError("Invalid session visit ID.");
    }
    const cohortDay = args.cohortDay.trim();
    const visitDay = args.visitDay.trim();
    if (!YMD_DATE_RE.test(cohortDay) || !YMD_DATE_RE.test(visitDay)) {
      throw new ConvexError("Invalid cohort or visit date.");
    }

    const now = Date.now();
    const daysSinceFirst = clampInt(args.daysSinceFirst, 0, 365);
    const visitNumber = clampInt(args.visitNumber, 1, 999);
    const dwellSec = clampInt(args.dwellSec, 0, 7200);
    const maxScrollPct = clampInt(args.maxScrollPct, 0, 100);
    const firstActionSec =
      args.firstActionSec !== undefined
        ? clampInt(args.firstActionSec, 0, 7200)
        : undefined;
    const actionsCount = clampInt(args.actionsCount, 0, 500);
    const venuesOpenedCount = clampInt(args.venuesOpenedCount, 0, 200);
    const zeroResultHits = clampInt(args.zeroResultHits, 0, 100);
    const tabsVisited = sanitizeSessionTabs(args.tabsVisited);
    const entryReferrer =
      cleanBoundedText(args.entryReferrer || "direct", 64, "Referrer", 1);
    const inAppBrowser =
      cleanBoundedText(args.inAppBrowser || "none", 32, "Browser", 1);
    const lastAction =
      cleanBoundedText(args.lastAction || "none", 80, "Last action", 1);

    const existing = await ctx.db
      .query("sessionSummaries")
      .withIndex("by_visitId", (q) => q.eq("visitId", visitId))
      .unique();

    if (existing) {
      const mergedTabs = sanitizeSessionTabs([
        ...existing.tabsVisited,
        ...tabsVisited
      ]);
      const mergedFirstAction =
        existing.firstActionSec !== undefined && firstActionSec !== undefined
          ? Math.min(existing.firstActionSec, firstActionSec)
          : (existing.firstActionSec ?? firstActionSec);
      await ctx.db.patch(existing._id, {
        city: args.city,
        dwellSec: Math.max(existing.dwellSec, dwellSec),
        maxScrollPct: Math.max(existing.maxScrollPct, maxScrollPct),
        ...(mergedFirstAction !== undefined
          ? { firstActionSec: mergedFirstAction }
          : {}),
        actionsCount: Math.max(existing.actionsCount, actionsCount),
        tabsVisited: mergedTabs,
        venuesOpenedCount: Math.max(
          existing.venuesOpenedCount,
          venuesOpenedCount
        ),
        zeroResultHits: Math.max(existing.zeroResultHits, zeroResultHits),
        authOpened: existing.authOpened || args.authOpened,
        authCompleted: existing.authCompleted || args.authCompleted,
        exitOutcome: args.exitOutcome,
        lastAction,
        updatedAt: now
      });
      return { ok: true, throttled: false, updated: true };
    }

    const minuteAgo = now - 60_000;
    const recentNew = await ctx.db
      .query("sessionSummaries")
      .withIndex("by_createdAt", (q) => q.gt("createdAt", minuteAgo))
      .take(121);
    if (recentNew.length >= 120) {
      return { ok: false, throttled: true, updated: false };
    }

    await ctx.db.insert("sessionSummaries", {
      visitId,
      cohortDay,
      visitDay,
      daysSinceFirst,
      visitNumber,
      returnGapBucket: args.returnGapBucket,
      city: args.city,
      entryReferrer,
      inAppBrowser,
      viewport: args.viewport,
      dwellSec,
      maxScrollPct,
      ...(firstActionSec !== undefined ? { firstActionSec } : {}),
      actionsCount,
      tabsVisited,
      venuesOpenedCount,
      zeroResultHits,
      authOpened: args.authOpened,
      authCompleted: args.authCompleted,
      exitOutcome: args.exitOutcome,
      lastAction,
      updatedAt: now,
      createdAt: now
    });
    return { ok: true, throttled: false, updated: false };
  }
});

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

const EXIT_OUTCOME_LIST = [
  "happy_outbound",
  "engaged_saved",
  "auth_abandoned",
  "zero_results_exit",
  "browsed_no_action",
  "quick_exit",
  "instant_bounce"
] as const;

const NON_HAPPY_EXIT_SET = new Set<string>([
  "auth_abandoned",
  "zero_results_exit",
  "browsed_no_action",
  "quick_exit",
  "instant_bounce"
]);

function summarizeExitSlice(
  rows: Array<{ exitOutcome: string }>
): Record<string, { count: number; pct: number }> {
  const total = rows.length || 1;
  const counts: Record<string, number> = {};
  for (const key of EXIT_OUTCOME_LIST) counts[key] = 0;
  for (const r of rows) {
    counts[r.exitOutcome] = (counts[r.exitOutcome] ?? 0) + 1;
  }
  const out: Record<string, { count: number; pct: number }> = {};
  for (const key of EXIT_OUTCOME_LIST) {
    out[key] = {
      count: counts[key],
      pct: rows.length
        ? Math.round((counts[key] / total) * 1000) / 10
        : 0
    };
  }
  return out;
}

export const getRetentionReport = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("sessionSummaries")
      .withIndex("by_createdAt")
      .order("desc")
      .take(1000);

    const queuedFeedback = await ctx.db
      .query("userFeedback")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "queued"))
      .take(50);
    const prOpenedFeedback = await ctx.db
      .query("userFeedback")
      .withIndex("by_status_createdAt", (q) => q.eq("status", "pr_opened"))
      .take(50);
    const pendingFeedbackCount =
      queuedFeedback.length +
      prOpenedFeedback.filter((r) => !r.notifiedAt).length;

    const totalSessions = rows.length;
    const returningSessions = rows.filter((r) => r.visitNumber >= 2).length;
    const sameDayReturnSessions = rows.filter((r) =>
      ["<1h", "1-6h", "6-24h"].includes(r.returnGapBucket)
    ).length;
    const multiDayReturnSessions = rows.filter(
      (r) => r.daysSinceFirst >= 1
    ).length;

    const cohortMap = new Map<
      string,
      { d0: number; d1: number; d2: number; d3: number; d7: number; totalVisits: number }
    >();
    for (const r of rows) {
      let bucket = cohortMap.get(r.cohortDay);
      if (!bucket) {
        bucket = { d0: 0, d1: 0, d2: 0, d3: 0, d7: 0, totalVisits: 0 };
        cohortMap.set(r.cohortDay, bucket);
      }
      bucket.totalVisits += 1;
      if (r.daysSinceFirst === 0 && r.visitNumber === 1) bucket.d0 += 1;
      else if (r.daysSinceFirst === 1) bucket.d1 += 1;
      else if (r.daysSinceFirst === 2) bucket.d2 += 1;
      else if (r.daysSinceFirst === 3) bucket.d3 += 1;
      else if (r.daysSinceFirst >= 7) bucket.d7 += 1;
    }
    const cohorts = Object.fromEntries(
      Array.from(cohortMap.entries()).sort((a, b) => b[0].localeCompare(a[0]))
    );

    const twitterRows = rows.filter((r) => r.inAppBrowser === "twitter");
    const standardRows = rows.filter((r) => r.inAppBrowser === "none");
    const mobileRows = rows.filter((r) => r.viewport === "mobile");
    const desktopRows = rows.filter((r) => r.viewport === "desktop");

    const dwellMedianSec = computeMedian(rows.map((r) => r.dwellSec));
    const firstActionMedianSec = computeMedian(
      rows
        .map((r) => r.firstActionSec)
        .filter((v): v is number => typeof v === "number")
    );
    const zeroResultSessionCount = rows.filter(
      (r) => r.zeroResultHits > 0
    ).length;
    const authOpenedCount = rows.filter((r) => r.authOpened).length;
    const authCompletedCount = rows.filter((r) => r.authCompleted).length;

    const lastActionCounts = new Map<string, number>();
    for (const r of rows) {
      if (!NON_HAPPY_EXIT_SET.has(r.exitOutcome)) continue;
      const key = `${r.exitOutcome}|${r.lastAction}`;
      lastActionCounts.set(key, (lastActionCounts.get(key) ?? 0) + 1);
    }
    const topLastActions = Array.from(lastActionCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([key, count]) => {
        const [exitOutcome, lastAction] = key.split("|");
        return { exitOutcome, lastAction, count };
      });

    return {
      totalSessions,
      returningSessions,
      returningPct: totalSessions
        ? Math.round((returningSessions / totalSessions) * 1000) / 10
        : 0,
      sameDayReturnSessions,
      multiDayReturnSessions,
      cohorts,
      exitOutcomes: {
        overall: summarizeExitSlice(rows),
        twitterInApp: summarizeExitSlice(twitterRows),
        standardBrowser: summarizeExitSlice(standardRows),
        mobile: summarizeExitSlice(mobileRows),
        desktop: summarizeExitSlice(desktopRows)
      },
      dwellMedianSec,
      firstActionMedianSec,
      zeroResultSessionCount,
      authFunnel: {
        opened: authOpenedCount,
        completed: authCompletedCount,
        abandoned: rows.filter((r) => r.authOpened && !r.authCompleted).length
      },
      topLastActions,
      pendingFeedbackCount
    };
  }
});
