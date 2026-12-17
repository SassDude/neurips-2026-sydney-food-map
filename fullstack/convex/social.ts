import { getAuthSessionId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getActiveAuthUserId, getServerAuthorIdentity } from "./authHelpers";
import { enqueueGroupTweetForUser } from "./groupTweets";
import {
  normalizeGroupXHandle,
  validateConferenceId
} from "./groupTweetFormat";
import {
  buildCanonicalVenueMedia,
  CLAIMABLE_VENUE_IDS,
  cleanBoundedText,
  cleanInstagramHandle,
  computeNextTableMatchState,
  computeSpotConsensusScore,
  constantTimeStringEqual,
  generateInviteCodeHex,
  isValidSnapshotImageUrl,
  KNOWN_SEED_LISTS,
  KNOWN_SEED_LIST_KEYS,
  MAX_COLLABORATORS_PER_LIST,
  OFFER_RADIUS_DEFAULT_KM,
  projectTableMatchForViewer,
  sanitizeClientExportKey,
  sanitizeListInviteCode,
  sanitizeListPlaceSourceUrl,
  sanitizeOwnerBookingUrl,
  sanitizeProfileSocials,
  sanitizeSpotVoteNote,
  validateCustomPlaces,
  validateCompanions,
  validateDishes,
  validateDistanceMeters,
  validateEmail,
  validateListAttachedVideos,
  validateListCity,
  validateListExportFormat,
  validateOfferCouponCode,
  validateOfferCouponConfig,
  validateOfferRadiusKm,
  validateResearchTrack,
  validateReviewPhotoMetadata,
  validateReviewRating,
  validateReviewVenueId,
  validateSnapshotImageUrl,
  validateSpotKey,
  validateSpotVote,
  validateVenueIds,
  validateWaitTier
} from "./validation";
import { getCanonicalVenueGeo } from "./venueGeoIndex";

const wouldReturnValidator = v.union(
  v.literal("yes"),
  v.literal("maybe"),
  v.literal("no")
);

const waitTierValidator = v.union(
  v.literal("no_wait"),
  v.literal("wait_15"),
  v.literal("wait_30_plus")
);

const visitSourceValidator = v.union(
  v.literal("manual"),
  v.literal("gps_checkin"),
  v.literal("gps_radar"),
  v.literal("converted_intent"),
  v.literal("google_import")
);

const venueIntentTypeValidator = v.union(
  v.literal("saved"),
  v.literal("directions"),
  v.literal("booking"),
  v.literal("deal"),
  v.literal("roulette")
);

export const authProviders = query({
  args: {},
  handler: async () => {
    return {
      password: true,
      google: Boolean(
        process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
      )
    };
  }
});

export const revokeCurrentSession = mutation({
  args: {},
  returns: v.object({ revoked: v.boolean() }),
  handler: async (ctx) => {
    const rawSessionId = await getAuthSessionId(ctx);
    if (!rawSessionId) return { revoked: false };

    const sessionId = ctx.db.normalizeId("authSessions", rawSessionId);
    if (!sessionId) return { revoked: false };

    const refreshTokens = await ctx.db
      .query("authRefreshTokens")
      .withIndex("sessionIdAndParentRefreshTokenId", (q) =>
        q.eq("sessionId", sessionId)
      )
      .collect();
    for (const rt of refreshTokens) {
      await ctx.db.delete(rt._id);
    }

    const session = await ctx.db.get(sessionId);
    if (session) {
      await ctx.db.delete(session._id);
    }
    return { revoked: true };
  }
});

const socialsValidator = v.object({
  affiliation: v.optional(v.string()),
  researchTrack: v.optional(v.string()),
  xHandle: v.optional(v.string()),
  scholarUrl: v.optional(v.string()),
  githubUrl: v.optional(v.string()),
  linkedinUrl: v.optional(v.string()),
  websiteUrl: v.optional(v.string())
});

export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user) return null;
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    const email = typeof user.email === "string" ? user.email : "";
    const identity = await getServerAuthorIdentity(ctx, userId);
    const name = profile?.displayName?.trim() || identity.displayName;
    const socials = profile
      ? sanitizeProfileSocials({
          affiliation: profile.affiliation,
          researchTrack: profile.researchTrack,
          xHandle: profile.xHandle,
          scholarUrl: profile.scholarUrl,
          githubUrl: profile.githubUrl,
          linkedinUrl: profile.linkedinUrl,
          websiteUrl: profile.websiteUrl
        })
      : undefined;
    return {
      id: userId,
      email,
      displayName: name,
      handle: profile?.displayName?.trim()
        ? `@${name.toLowerCase().replace(/[^a-z0-9]/g, "") || "member"}`
        : identity.handle,
      socials
    };
  }
});

export const updateMyProfile = mutation({
  args: {
    displayName: v.optional(v.string()),
    socials: socialsValidator
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to save your profile links across devices.");
    }
    const existing = await ctx.db
      .query("userProfiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();

    const cleanName =
      args.displayName !== undefined && args.displayName.trim()
        ? cleanBoundedText(args.displayName, 60, "displayName", 1)
        : existing?.displayName;
    const cleanSocials = sanitizeProfileSocials(args.socials);

    const payload = {
      displayName: cleanName,
      affiliation: cleanSocials?.affiliation,
      researchTrack: cleanSocials?.researchTrack,
      xHandle: cleanSocials?.xHandle,
      scholarUrl: cleanSocials?.scholarUrl,
      githubUrl: cleanSocials?.githubUrl,
      linkedinUrl: cleanSocials?.linkedinUrl,
      websiteUrl: cleanSocials?.websiteUrl,
      updatedAt: Date.now()
    };

    if (existing) {
      await ctx.db.patch(existing._id, payload);
      return existing._id;
    }

    return await ctx.db.insert("userProfiles", {
      userId,
      ...payload
    });
  }
});

export const listSnapshots = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("snapshots")
      .withIndex("by_createdAt")
      .order("desc")
      .take(40);
    return rows.map((s) => ({
      id: s._id,
      authorName: s.authorName,
      authorHandle: s.authorHandle,
      venueId: s.venueId,
      venueName: s.venueName,
      neighborhood: s.neighborhood,
      imageUrl: isValidSnapshotImageUrl(s.imageUrl) ? s.imageUrl : "",
      caption: s.caption,
      vibeTag: s.vibeTag,
      createdAtLabel: new Date(s.createdAt).toLocaleDateString("en-AU", {
        month: "short",
        day: "numeric"
      })
    }));
  }
});

export const addSnapshot = mutation({
  args: {
    venueId: v.string(),
    venueName: v.string(),
    neighborhood: v.string(),
    imageUrl: v.string(),
    caption: v.string(),
    vibeTag: v.string(),
    authorName: v.optional(v.string()),
    authorHandle: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to drop a live IRL Snapshot.");
    const user = await ctx.db.get(userId);
    if (!user) throw new Error("Account not found. Please sign in again.");
    const identity = await getServerAuthorIdentity(ctx, userId);

    const now = Date.now();
    const recentMine = await ctx.db
      .query("snapshots")
      .withIndex("by_user_created", (q) =>
        q.eq("userId", userId).gt("createdAt", now - 3600_000)
      )
      .take(5);
    if (recentMine.length >= 4) {
      throw new Error("Rate limit reached. You can share up to 4 snapshots per hour.");
    }

    const totalMine = await ctx.db
      .query("snapshots")
      .withIndex("by_user_created", (q) => q.eq("userId", userId))
      .take(16);
    if (totalMine.length >= 15) {
      throw new Error("Snapshot limit reached for this account.");
    }

    const venueId = cleanBoundedText(args.venueId, 80, "venueId");
    const venueName = cleanBoundedText(args.venueName, 120, "venueName");
    const neighborhood = cleanBoundedText(args.neighborhood, 80, "neighborhood");
    const caption = cleanBoundedText(args.caption, 280, "caption");
    const vibeTag = cleanBoundedText(args.vibeTag, 40, "vibeTag");
    const imageUrl = validateSnapshotImageUrl(args.imageUrl);

    return await ctx.db.insert("snapshots", {
      userId,
      authorName: identity.displayName,
      authorHandle: identity.handle,
      venueId,
      venueName,
      neighborhood,
      imageUrl,
      caption,
      vibeTag,
      createdAt: now
    });
  }
});

export const listTableDrops = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    const rows = await ctx.db
      .query("tableDrops")
      .withIndex("by_createdAt")
      .order("desc")
      .take(60);
    // Silently order by private internal reliability score (never exposed to clients)
    const scored = await Promise.all(
      rows.map(async (d) => {
        let internalScore = 75;
        if (d.userId) {
          const rel = await ctx.db
            .query("userReliability")
            .withIndex("by_userId", (q) => q.eq("userId", d.userId!))
            .unique();
          if (rel) internalScore = rel.score;
        }
        return { d, internalScore };
      })
    );

    scored.sort(
      (a, b) =>
        b.internalScore - a.internalScore || b.d.createdAt - a.d.createdAt
    );

    return scored.map(({ d }) => {
      const socials = sanitizeProfileSocials(d.socials);
      const researchTrack =
        validateResearchTrack(d.researchTrack) || socials?.researchTrack;
      return {
        id: d._id,
        city: d.city,
        conference: d.conference,
        displayName: d.displayName,
        handle: d.handle,
        area: d.area,
        lookingFor: d.lookingFor,
        preferredCuisines: d.preferredCuisines,
        timeWindow: d.timeWindow,
        groupSize: d.groupSize,
        budgetTier: d.budgetTier,
        dietary: d.dietary,
        firstTableOptIn: d.firstTableOptIn,
        vibeNote: d.vibeNote,
        isMine: Boolean(userId && d.userId === userId),
        researchTrack,
        savedVenueIds: Array.isArray(d.savedVenueIds) ? d.savedVenueIds : undefined,
        triedVenueIds: Array.isArray(d.triedVenueIds) ? d.triedVenueIds : undefined,
        socials,
        neuripsTrack: "Live Drop",
        createdAt: d.createdAt
      };
    });
  }
});

export const cancelTableDrop = mutation({
  args: { dropId: v.id("tableDrops") },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to withdraw your Table Drop.");
    }
    const existing = await ctx.db.get(args.dropId);
    if (!existing) {
      return { removed: false };
    }
    if (existing.userId !== userId) {
      throw new Error("Only the creator can withdraw this Table Drop.");
    }
    await ctx.db.delete(args.dropId);
    return { removed: true };
  }
});

export const joinTableDrop = mutation({
  args: {
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne"))),
    conference: v.optional(v.string()),
    tweetOptIn: v.optional(v.boolean()),
    displayName: v.optional(v.string()),
    handle: v.optional(v.string()),
    area: v.string(),
    lookingFor: v.string(),
    preferredCuisines: v.array(v.string()),
    timeWindow: v.string(),
    groupSize: v.number(),
    budgetTier: v.union(v.literal("$"), v.literal("$$"), v.literal("$$$")),
    dietary: v.string(),
    firstTableOptIn: v.boolean(),
    vibeNote: v.string(),
    researchTrack: v.optional(v.string()),
    socials: v.optional(socialsValidator)
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to publish a live NeurIPS Table Drop.");
    }
    const identity = await getServerAuthorIdentity(ctx, userId);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();

    if (!Number.isInteger(args.groupSize) || args.groupSize < 2 || args.groupSize > 12) {
      throw new Error("Group size must be an integer between 2 and 12.");
    }

    const preferredCuisines = args.preferredCuisines
      .slice(0, 8)
      .map((c) => cleanBoundedText(c, 40, "cuisine", 1));
    if (preferredCuisines.length === 0) {
      throw new Error("Select at least one cuisine preference.");
    }

    const city = args.city === "melbourne" ? ("melbourne" as const) : ("sydney" as const);
    const conference = validateConferenceId(args.conference, city);

    const cleanTrack = validateResearchTrack(
      args.researchTrack || args.socials?.researchTrack || profile?.researchTrack
    );
    const cleanSocials = sanitizeProfileSocials({
      ...args.socials,
      researchTrack: cleanTrack
    });
    const effectiveXHandle = normalizeGroupXHandle(
      cleanSocials?.xHandle || profile?.xHandle
    );
    const tweetOptIn = Boolean(args.tweetOptIn && effectiveXHandle);

    const savedRows = await ctx.db
      .query("savedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(50);
    const triedRows = await ctx.db
      .query("triedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(50);
    const savedVenueIds = Array.from(
      new Set(
        savedRows
          .map((r) => r.venueId)
          .filter((id) => CLAIMABLE_VENUE_IDS.has(id))
      )
    );
    const triedVenueIds = Array.from(
      new Set(
        triedRows
          .map((r) => r.venueId)
          .filter((id) => CLAIMABLE_VENUE_IDS.has(id))
      )
    );

    const displayName = profile?.displayName?.trim() || identity.displayName;
    const handle = profile?.displayName?.trim()
      ? `@${displayName.toLowerCase().replace(/[^a-z0-9]/g, "") || "member"}`
      : identity.handle;

    const payload = {
      userId,
      city,
      conference,
      tweetOptIn,
      displayName,
      handle,
      area: cleanBoundedText(args.area, 80, "area"),
      lookingFor: cleanBoundedText(args.lookingFor, 100, "lookingFor"),
      preferredCuisines,
      timeWindow: cleanBoundedText(args.timeWindow, 80, "timeWindow"),
      groupSize: args.groupSize,
      budgetTier: args.budgetTier,
      dietary: cleanBoundedText(args.dietary, 80, "dietary"),
      firstTableOptIn: Boolean(args.firstTableOptIn),
      vibeNote: args.vibeNote
        ? cleanBoundedText(args.vibeNote, 240, "vibeNote", 0)
        : "",
      researchTrack: cleanTrack,
      savedVenueIds,
      triedVenueIds,
      socials: cleanSocials,
      createdAt: Date.now()
    };

    const existing = await ctx.db
      .query("tableDrops")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();

    let dropId: Id<"tableDrops">;
    if (existing) {
      await ctx.db.patch(existing._id, payload);
      dropId = existing._id;
    } else {
      dropId = await ctx.db.insert("tableDrops", payload);
    }

    if (tweetOptIn && effectiveXHandle) {
      await enqueueGroupTweetForUser(ctx, {
        userId,
        sourceId: String(dropId),
        tweetOptIn: true,
        input: {
          sourceType: "table_drop",
          city,
          conference,
          requesterXHandle: effectiveXHandle,
          area: payload.area,
          lookingFor: payload.lookingFor,
          preferredCuisines: payload.preferredCuisines,
          timeWindow: payload.timeWindow,
          groupSize: payload.groupSize,
          budgetTier: payload.budgetTier,
          dietary: payload.dietary,
          firstTableOptIn: payload.firstTableOptIn,
          vibeNote: payload.vibeNote,
          researchTrack: payload.researchTrack
        }
      });
    }

    return dropId;
  }
});

export const leaveTableDrop = mutation({
  args: { dropId: v.id("tableDrops") },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to remove your Table Drop.");
    }
    const existing = await ctx.db.get(args.dropId);
    if (!existing) return { deleted: false };
    if (!existing.userId || existing.userId !== userId) {
      throw new Error("Only the attendee who created this drop can remove it.");
    }
    await ctx.db.delete(args.dropId);
    return { deleted: true };
  }
});

export const listTableMatchStates = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    const myDropIdsByWindow = new Map<string, Set<string>>();
    if (userId) {
      const myDrops = await ctx.db
        .query("tableDrops")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .take(20);
      for (const drop of myDrops) {
        let bucket = myDropIdsByWindow.get(drop.timeWindow);
        if (!bucket) {
          bucket = new Set<string>();
          myDropIdsByWindow.set(drop.timeWindow, bucket);
        }
        bucket.add(String(drop._id));
      }
    }

    const rows = await ctx.db.query("tableMatches").take(80);
    return rows.map((row) =>
      projectTableMatchForViewer(row, userId, myDropIdsByWindow)
    );
  }
});

export const upsertTableMatchState = mutation({
  args: {
    matchKey: v.string(),
    timeWindow: v.string(),
    venueId: v.optional(v.string()),
    captainHandle: v.optional(v.string()),
    bookingStatus: v.union(v.literal("unbooked"), v.literal("booked")),
    bookingNote: v.optional(v.string()),
    revealedEarly: v.boolean(),
    confirmations: v.array(
      v.object({
        profileId: v.string(),
        status: v.union(
          v.literal("pending"),
          v.literal("confirmed"),
          v.literal("declined")
        ),
        updatedAt: v.number()
      })
    ),
    messages: v.array(
      v.object({
        id: v.string(),
        authorName: v.string(),
        authorHandle: v.string(),
        text: v.string(),
        createdAt: v.number()
      })
    )
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to update live table state.");
    }

    const identity = await getServerAuthorIdentity(ctx, userId);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    const callerName = profile?.displayName?.trim() || identity.displayName;
    const callerHandle = profile?.displayName?.trim()
      ? `@${callerName.toLowerCase().replace(/[^a-z0-9]/g, "") || "member"}`
      : identity.handle;

    const cleanTimeWindow = cleanBoundedText(args.timeWindow, 80, "timeWindow");
    const myDrops = await ctx.db
      .query("tableDrops")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
    const myDrop = myDrops.find((d) => d.timeWindow === cleanTimeWindow);
    if (!myDrop) {
      throw new Error("Join this drop slot before updating table state.");
    }

    const cleanMatchKey = cleanBoundedText(args.matchKey, 140, "matchKey");
    if (!cleanMatchKey.startsWith(`${cleanTimeWindow}::`)) {
      throw new Error("Invalid table match key for this drop slot.");
    }
    const seedIdStr = cleanMatchKey.slice(cleanTimeWindow.length + 2);
    const seedNormalizedId = ctx.db.normalizeId("tableDrops", seedIdStr);
    const seedRow = seedNormalizedId ? await ctx.db.get(seedNormalizedId) : null;
    if (!seedRow || seedRow.timeWindow !== cleanTimeWindow) {
      throw new Error("Matched table seed not found for this drop slot.");
    }

    const sameWindowMatches = await ctx.db
      .query("tableMatches")
      .withIndex("by_timeWindow", (q) => q.eq("timeWindow", cleanTimeWindow))
      .collect();
    const existing =
      sameWindowMatches.find((row) => row.matchKey === cleanMatchKey) ?? null;

    const payload = computeNextTableMatchState({
      userId,
      callerName,
      callerHandle,
      myDrop: {
        _id: String(myDrop._id),
        timeWindow: myDrop.timeWindow,
        area: myDrop.area,
        lookingFor: myDrop.lookingFor,
        preferredCuisines: myDrop.preferredCuisines,
        groupSize: myDrop.groupSize,
        budgetTier: myDrop.budgetTier,
        dietary: myDrop.dietary,
        firstTableOptIn: myDrop.firstTableOptIn,
        researchTrack: myDrop.researchTrack
      },
      seedRow: {
        _id: String(seedRow._id),
        timeWindow: seedRow.timeWindow,
        area: seedRow.area,
        lookingFor: seedRow.lookingFor,
        preferredCuisines: seedRow.preferredCuisines,
        groupSize: seedRow.groupSize,
        budgetTier: seedRow.budgetTier,
        dietary: seedRow.dietary,
        firstTableOptIn: seedRow.firstTableOptIn,
        researchTrack: seedRow.researchTrack
      },
      matchKey: cleanMatchKey,
      timeWindow: cleanTimeWindow,
      sameWindowMatches,
      existing,
      args,
      now: Date.now()
    });

    if (existing) {
      await ctx.db.patch(existing._id, payload);
      return existing._id;
    }

    return await ctx.db.insert("tableMatches", payload);
  }
});

export const listAllVenueMedia = query({
  args: {},
  returns: v.array(
    v.object({
      venueId: v.string(),
      mediaType: v.union(
        v.literal("tiktok_video"),
        v.literal("instagram_reel"),
        v.literal("instagram_post"),
        v.literal("youtube_video")
      ),
      externalId: v.string(),
      url: v.string(),
      embedUrl: v.string(),
      author: v.string(),
      caption: v.string(),
      thumbnailUrl: v.optional(v.string()),
      createdAt: v.number()
    })
  ),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("venueMedia")
      .withIndex("by_createdAt")
      .order("desc")
      .take(300);
    const sanitized = [];
    for (const row of rows) {
      try {
        const canonical = buildCanonicalVenueMedia(
          row.mediaType,
          row.externalId,
          row.thumbnailUrl
        );
        sanitized.push({
          venueId: row.venueId,
          mediaType: row.mediaType,
          externalId: canonical.externalId,
          url: canonical.url,
          embedUrl: canonical.embedUrl,
          author: row.author,
          caption: row.caption,
          thumbnailUrl: canonical.thumbnailUrl,
          createdAt: row.createdAt
        });
      } catch {
        // Omit invalid legacy rows whose IDs fail canonical validation
      }
    }
    return sanitized;
  }
});

export const listVenueMedia = query({
  args: { venueId: v.string() },
  returns: v.array(
    v.object({
      _id: v.id("venueMedia"),
      _creationTime: v.number(),
      venueId: v.string(),
      mediaType: v.union(
        v.literal("tiktok_video"),
        v.literal("instagram_reel"),
        v.literal("instagram_post"),
        v.literal("youtube_video")
      ),
      externalId: v.string(),
      url: v.string(),
      embedUrl: v.string(),
      author: v.string(),
      caption: v.string(),
      thumbnailUrl: v.optional(v.string()),
      createdAt: v.number()
    })
  ),
  handler: async (ctx, args) => {
    const venueId = cleanBoundedText(args.venueId, 80, "venueId");
    const rows = await ctx.db
      .query("venueMedia")
      .withIndex("by_venueId", (q) => q.eq("venueId", venueId))
      .take(30);
    const sanitized = [];
    for (const row of rows) {
      try {
        const canonical = buildCanonicalVenueMedia(
          row.mediaType,
          row.externalId,
          row.thumbnailUrl
        );
        sanitized.push({
          _id: row._id,
          _creationTime: row._creationTime,
          venueId: row.venueId,
          mediaType: row.mediaType,
          externalId: canonical.externalId,
          url: canonical.url,
          embedUrl: canonical.embedUrl,
          author: row.author,
          caption: row.caption,
          thumbnailUrl: canonical.thumbnailUrl,
          createdAt: row.createdAt
        });
      } catch {
        // Omit invalid legacy rows whose IDs fail canonical validation
      }
    }
    return sanitized;
  }
});

export const attachVenueMedia = mutation({
  args: {
    venueId: v.string(),
    mediaType: v.union(
      v.literal("tiktok_video"),
      v.literal("instagram_reel"),
      v.literal("instagram_post"),
      v.literal("youtube_video")
    ),
    externalId: v.string(),
    url: v.optional(v.string()),
    embedUrl: v.optional(v.string()),
    author: v.string(),
    caption: v.string(),
    thumbnailUrl: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to attach live social videos to venues.");
    }
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("Account not found. Please sign in again.");
    }

    const venueId = cleanBoundedText(args.venueId, 80, "venueId");
    if (!CLAIMABLE_VENUE_IDS.has(venueId)) {
      const normalizedCommunityId = venueId.startsWith("community-")
        ? ctx.db.normalizeId(
            "communityVenues",
            venueId.slice("community-".length)
          )
        : null;
      const communityDoc = normalizedCommunityId
        ? await ctx.db.get(normalizedCommunityId)
        : null;
      if (!communityDoc || communityDoc.status === "rejected") {
        throw new Error("Please select a valid atlas venue.");
      }
    }

    const canonical = buildCanonicalVenueMedia(
      args.mediaType,
      args.externalId,
      args.thumbnailUrl
    );
    const author = cleanBoundedText(args.author, 80, "author");
    const caption = cleanBoundedText(args.caption, 280, "caption");

    const existing = await ctx.db
      .query("venueMedia")
      .withIndex("by_venue_external", (q) =>
        q.eq("venueId", venueId).eq("externalId", canonical.externalId)
      )
      .unique();
    if (existing) return existing._id;

    const now = Date.now();
    const myVenueMedia = await ctx.db
      .query("venueMedia")
      .withIndex("by_venue_user", (q) =>
        q.eq("venueId", venueId).eq("addedByUserId", userId)
      )
      .take(6);
    if (myVenueMedia.length >= 5) {
      throw new Error("You can attach up to 5 videos per venue.");
    }

    const recentMine = await ctx.db
      .query("venueMedia")
      .withIndex("by_user_created", (q) =>
        q.eq("addedByUserId", userId).gt("createdAt", now - 3600_000)
      )
      .take(11);
    if (recentMine.length >= 10) {
      throw new Error("Rate limit reached. You can attach up to 10 videos per hour.");
    }

    const existingForVenue = await ctx.db
      .query("venueMedia")
      .withIndex("by_venueId", (q) => q.eq("venueId", venueId))
      .take(31);
    if (existingForVenue.length >= 30) {
      throw new Error("Media attachment limit reached for this venue.");
    }

    return await ctx.db.insert("venueMedia", {
      venueId,
      mediaType: args.mediaType,
      externalId: canonical.externalId,
      url: canonical.url,
      embedUrl: canonical.embedUrl,
      author,
      caption,
      thumbnailUrl: canonical.thumbnailUrl,
      addedByUserId: userId,
      createdAt: now
    });
  }
});

export const submitClaim = mutation({
  args: {
    venueId: v.string(),
    ownerEmail: v.string(),
    contactName: v.string(),
    couponTitle: v.string(),
    couponCode: v.string(),
    rewardType: v.optional(
      v.union(
        v.literal("percent_off"),
        v.literal("amount_off"),
        v.literal("free_item"),
        v.literal("custom")
      )
    ),
    discountPercent: v.optional(v.number()),
    discountAmountAud: v.optional(v.number()),
    freeItemName: v.optional(v.string()),
    qualifierType: v.optional(
      v.union(
        v.literal("instant"),
        v.literal("meal_count"),
        v.literal("spend_threshold")
      )
    ),
    requiredMeals: v.optional(v.number()),
    requiredSpendAud: v.optional(v.number()),
    spendMode: v.optional(
      v.union(v.literal("cumulative"), v.literal("single_visit"))
    ),
    venueNotes: v.optional(v.string()),
    hoursOverride: v.optional(v.string()),
    bookingUrlOverride: v.optional(v.string()),
    instagramOverride: v.optional(v.string()),
    offerRadiusKm: v.optional(v.number())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to submit a restaurant claim.");
    }
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("Account not found. Please sign in again.");
    }

    const venueId = cleanBoundedText(args.venueId, 80, "venueId");
    let resolvedCity: "sydney" | "melbourne" | null = null;
    const canonicalGeo = getCanonicalVenueGeo(venueId);
    if (canonicalGeo) {
      resolvedCity = canonicalGeo.city;
    } else if (venueId.startsWith("community-")) {
      const normalizedCommunityId = ctx.db.normalizeId(
        "communityVenues",
        venueId.slice("community-".length)
      );
      const communityDoc = normalizedCommunityId
        ? await ctx.db.get(normalizedCommunityId)
        : null;
      if (
        communityDoc &&
        communityDoc.status === "approved" &&
        (communityDoc.city === "sydney" || communityDoc.city === "melbourne")
      ) {
        resolvedCity = communityDoc.city;
      }
    }
    if (!resolvedCity) {
      throw new Error("Please select a valid Sydney or Melbourne atlas venue.");
    }

    const ownerEmail = validateEmail(args.ownerEmail);
    const contactName = cleanBoundedText(args.contactName, 80, "contactName");
    // An empty pair represents a listing-only request in the existing schema.
    const listingOnly = args.couponTitle === "" && args.couponCode === "";
    const couponTitle = listingOnly ? "" : cleanBoundedText(args.couponTitle, 120, "couponTitle");
    const couponCode = listingOnly ? "" : validateOfferCouponCode(args.couponCode);
    const couponConfig = validateOfferCouponConfig({
      rewardType: args.rewardType,
      discountPercent: args.discountPercent,
      discountAmountAud: args.discountAmountAud,
      freeItemName: args.freeItemName,
      qualifierType: args.qualifierType,
      requiredMeals: args.requiredMeals,
      requiredSpendAud: args.requiredSpendAud,
      spendMode: args.spendMode
    });
    const venueNotes =
      args.venueNotes && args.venueNotes.trim()
        ? cleanBoundedText(args.venueNotes, 280, "venueNotes", 1)
        : undefined;
    const hoursOverride =
      args.hoursOverride && args.hoursOverride.trim()
        ? cleanBoundedText(args.hoursOverride, 120, "hoursOverride", 1)
        : undefined;
    const bookingUrlOverride =
      args.bookingUrlOverride && args.bookingUrlOverride.trim()
        ? sanitizeOwnerBookingUrl(args.bookingUrlOverride)
        : undefined;
    if (args.bookingUrlOverride && args.bookingUrlOverride.trim() && !bookingUrlOverride) {
      throw new Error("Booking URL must be a valid public https:// link.");
    }
    const instagramOverride = cleanInstagramHandle(args.instagramOverride);
    const offerRadiusKm =
      args.offerRadiusKm !== undefined
        ? validateOfferRadiusKm(args.offerRadiusKm)
        : OFFER_RADIUS_DEFAULT_KM;
    const now = Date.now();

    const existingEmailClaim = await ctx.db
      .query("restaurantClaims")
      .withIndex("by_venue_email", (q) =>
        q.eq("venueId", venueId).eq("ownerEmail", ownerEmail)
      )
      .collect();
    for (const row of existingEmailClaim) {
      if (row.submittedByUserId === userId) {
        if (row.status === "pending") {
          if (row.correction) throw new Error("A correction is awaiting review.");
          await ctx.db.patch(row._id, {
            city: resolvedCity,
            contactName,
            couponTitle,
            couponCode,
            rewardType: couponConfig.rewardType,
            discountPercent: couponConfig.discountPercent,
            discountAmountAud: couponConfig.discountAmountAud,
            freeItemName: couponConfig.freeItemName,
            qualifierType: couponConfig.qualifierType,
            requiredMeals: couponConfig.requiredMeals,
            requiredSpendAud: couponConfig.requiredSpendAud,
            spendMode: couponConfig.spendMode,
            venueNotes,
            hoursOverride,
            bookingUrlOverride,
            instagramOverride,
            offerRadiusKm,
            // Review decisions use this timestamp as the pending claim version.
            updatedAt: Math.max(now, (row.updatedAt ?? row.createdAt) + 1)
          });
          return row._id;
        }
        throw new Error("This claim has already been reviewed.");
      }
      if (row.status === "verified") {
        throw new Error("A verified claim for this venue is already on file.");
      }
    }

    const myVenueClaim = await ctx.db
      .query("restaurantClaims")
      .withIndex("by_venue_user", (q) =>
        q.eq("venueId", venueId).eq("submittedByUserId", userId)
      )
      .first();
    if (myVenueClaim) {
      if (myVenueClaim.status === "pending") {
        if (myVenueClaim.correction) throw new Error("A correction is awaiting review.");
        await ctx.db.patch(myVenueClaim._id, {
          city: resolvedCity,
          ownerEmail,
          contactName,
          couponTitle,
          couponCode,
          rewardType: couponConfig.rewardType,
          discountPercent: couponConfig.discountPercent,
          discountAmountAud: couponConfig.discountAmountAud,
          freeItemName: couponConfig.freeItemName,
          qualifierType: couponConfig.qualifierType,
          requiredMeals: couponConfig.requiredMeals,
          requiredSpendAud: couponConfig.requiredSpendAud,
          spendMode: couponConfig.spendMode,
          venueNotes,
          hoursOverride,
          bookingUrlOverride,
          instagramOverride,
          offerRadiusKm,
          updatedAt: Math.max(now, (myVenueClaim.updatedAt ?? myVenueClaim.createdAt) + 1)
        });
        return myVenueClaim._id;
      }
      throw new Error("You already have a reviewed claim on file for this venue.");
    }

    const myClaims = await ctx.db
      .query("restaurantClaims")
      .withIndex("by_userId", (q) => q.eq("submittedByUserId", userId))
      .take(6);
    if (myClaims.length >= 5) {
      throw new Error("Claim submission limit reached for this account.");
    }

    const pendingForVenue = await ctx.db
      .query("restaurantClaims")
      .withIndex("by_venue_status", (q) =>
        q.eq("venueId", venueId).eq("status", "pending")
      )
      .take(5);
    if (pendingForVenue.length >= 5) {
      throw new Error(
        "The pending claim queue for this venue is full. Contact the atlas maintainers directly to verify ownership."
      );
    }

    return await ctx.db.insert("restaurantClaims", {
      venueId,
      city: resolvedCity,
      ownerEmail,
      contactName,
      couponTitle,
      couponCode,
      rewardType: couponConfig.rewardType,
      discountPercent: couponConfig.discountPercent,
      discountAmountAud: couponConfig.discountAmountAud,
      freeItemName: couponConfig.freeItemName,
      qualifierType: couponConfig.qualifierType,
      requiredMeals: couponConfig.requiredMeals,
      requiredSpendAud: couponConfig.requiredSpendAud,
      spendMode: couponConfig.spendMode,
      venueNotes,
      hoursOverride,
      bookingUrlOverride,
      instagramOverride,
      offerRadiusKm,
      submittedByUserId: userId,
      status: "pending",
      updatedAt: now,
      createdAt: now
    });
  }
});

// Tried Places Passport & Diner Reviews (rating, comment, optional photo)
type ReviewStatsSnapshot = {
  rating: number;
  note: string;
  photoStorageId?: Id<"_storage">;
};

async function syncVenueReviewStatsForVenue(
  ctx: MutationCtx,
  venueId: string
): Promise<void> {
  const rows = await ctx.db
    .query("triedPlaces")
    .withIndex("by_venue_triedAt", (q) => q.eq("venueId", venueId))
    .take(1000);
  const existing = await ctx.db
    .query("venueReviewStats")
    .withIndex("by_venueId", (q) => q.eq("venueId", venueId))
    .unique();

  if (rows.length === 0) {
    if (existing) {
      await ctx.db.delete(existing._id);
    }
    return;
  }

  let ratingSum = 0;
  let positiveCount = 0;
  let negativeCount = 0;
  let photoCount = 0;
  let commentCount = 0;
  for (const r of rows) {
    const rating = Math.max(1, Math.min(5, Math.round(r.rating)));
    ratingSum += rating;
    if (rating >= 4) positiveCount += 1;
    if (rating <= 2) negativeCount += 1;
    if (r.photoStorageId) photoCount += 1;
    if (r.note.trim()) commentCount += 1;
  }

  const payload = {
    venueId,
    count: rows.length,
    ratingSum,
    positiveCount,
    negativeCount,
    photoCount,
    commentCount,
    updatedAt: Date.now()
  };

  if (existing) {
    await ctx.db.patch(existing._id, payload);
  } else {
    await ctx.db.insert("venueReviewStats", payload);
  }
}

async function applyVenueReviewStatsDelta(
  ctx: MutationCtx,
  venueId: string,
  prev: ReviewStatsSnapshot | null,
  next: ReviewStatsSnapshot | null
): Promise<void> {
  const existing = await ctx.db
    .query("venueReviewStats")
    .withIndex("by_venueId", (q) => q.eq("venueId", venueId))
    .unique();

  if (!existing) {
    const anyStats = await ctx.db.query("venueReviewStats").first();
    if (!anyStats) {
      const legacyTried = await ctx.db.query("triedPlaces").take(1000);
      const legacyVenueIds = new Set(legacyTried.map((r) => r.venueId));
      legacyVenueIds.add(venueId);
      for (const vid of legacyVenueIds) {
        await syncVenueReviewStatsForVenue(ctx, vid);
      }
    } else {
      await syncVenueReviewStatsForVenue(ctx, venueId);
    }
    return;
  }

  const prevRating = prev ? Math.max(1, Math.min(5, Math.round(prev.rating))) : 0;
  const nextRating = next ? Math.max(1, Math.min(5, Math.round(next.rating))) : 0;

  const nextCount = Math.max(
    0,
    existing.count + (next ? 1 : 0) - (prev ? 1 : 0)
  );
  if (nextCount === 0) {
    await ctx.db.delete(existing._id);
    return;
  }

  const ratingSum = Math.max(0, existing.ratingSum + nextRating - prevRating);
  const positiveCount = Math.max(
    0,
    existing.positiveCount +
      (next && nextRating >= 4 ? 1 : 0) -
      (prev && prevRating >= 4 ? 1 : 0)
  );
  const negativeCount = Math.max(
    0,
    existing.negativeCount +
      (next && nextRating <= 2 ? 1 : 0) -
      (prev && prevRating <= 2 ? 1 : 0)
  );
  const photoCount = Math.max(
    0,
    existing.photoCount +
      (next?.photoStorageId ? 1 : 0) -
      (prev?.photoStorageId ? 1 : 0)
  );
  const commentCount = Math.max(
    0,
    existing.commentCount +
      (next?.note.trim() ? 1 : 0) -
      (prev?.note.trim() ? 1 : 0)
  );

  await ctx.db.patch(existing._id, {
    count: nextCount,
    ratingSum,
    positiveCount,
    negativeCount,
    photoCount,
    commentCount,
    updatedAt: Date.now()
  });
}

export const generateReviewPhotoUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to upload a photo with your review.");
    }
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("Account not found. Please sign in again.");
    }

    const now = Date.now();
    const recentUploads = await ctx.db
      .query("photoUploadLogs")
      .withIndex("by_user_created", (q) =>
        q.eq("userId", userId).gt("createdAt", now - 3600_000)
      )
      .take(16);
    if (recentUploads.length >= 15) {
      throw new Error(
        "Photo upload rate limit reached. You can upload up to 15 photos per hour."
      );
    }

    await ctx.db.insert("photoUploadLogs", {
      userId,
      createdAt: now
    });

    return await ctx.storage.generateUploadUrl();
  }
});

export const listMyTried = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("triedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(500);
    return await Promise.all(
      rows.map(async (r) => {
        const photoUrl = r.photoStorageId
          ? ((await ctx.storage.getUrl(r.photoStorageId)) ?? undefined)
          : undefined;
        return {
          venueId: r.venueId,
          rating: r.rating,
          note: r.note,
          ...(photoUrl ? { photoUrl } : {}),
          ...(r.wouldReturn ? { wouldReturn: r.wouldReturn } : {}),
          ...(r.companions ? { companions: r.companions } : {}),
          ...(r.dishes ? { dishes: r.dishes } : {}),
          ...(typeof r.visitCount === "number"
            ? { visitCount: r.visitCount }
            : {}),
          ...(r.lastWaitTier ? { lastWaitTier: r.lastWaitTier } : {}),
          ...(r.visitHistory
            ? {
                visitHistory: r.visitHistory.map((h) => ({
                  visitedAt: h.visitedAt,
                  visitedAtLabel: new Date(h.visitedAt).toLocaleDateString(
                    "en-AU",
                    {
                      month: "short",
                      day: "numeric"
                    }
                  ),
                  rating: h.rating,
                  ...(h.note ? { note: h.note } : {}),
                  ...(h.companions ? { companions: h.companions } : {}),
                  ...(h.dishes ? { dishes: h.dishes } : {}),
                  ...(h.waitTier ? { waitTier: h.waitTier } : {}),
                  ...(typeof h.gpsVerified === "boolean"
                    ? { gpsVerified: h.gpsVerified }
                    : {})
                }))
              }
            : {}),
          ...(r.visitSource ? { visitSource: r.visitSource } : {}),
          ...(typeof r.gpsVerified === "boolean"
            ? { gpsVerified: r.gpsVerified }
            : {}),
          ...(typeof r.distanceMeters === "number"
            ? { distanceMeters: r.distanceMeters }
            : {}),
          ...(r.convertedFromIntent
            ? { convertedFromIntent: r.convertedFromIntent }
            : {}),
          ...(r.switchedFromVenueId
            ? { switchedFromVenueId: r.switchedFromVenueId }
            : {}),
          triedAt: r.triedAt,
          triedAtLabel: new Date(r.triedAt).toLocaleDateString("en-AU", {
            month: "short",
            day: "numeric"
          })
        };
      })
    );
  }
});

export const listVenueReviews = query({
  args: { venueId: v.string() },
  returns: v.array(
    v.object({
      id: v.id("triedPlaces"),
      venueId: v.string(),
      authorName: v.string(),
      authorHandle: v.string(),
      rating: v.number(),
      comment: v.string(),
      photoUrl: v.optional(v.string()),
      wouldReturn: v.optional(wouldReturnValidator),
      dishes: v.optional(v.array(v.string())),
      triedAt: v.number(),
      triedAtLabel: v.string(),
      isMine: v.boolean()
    })
  ),
  handler: async (ctx, args) => {
    const venueId = validateReviewVenueId(args.venueId);
    const currentUserId = await getActiveAuthUserId(ctx);
    const rows = await ctx.db
      .query("triedPlaces")
      .withIndex("by_venue_triedAt", (q) => q.eq("venueId", venueId))
      .order("desc")
      .take(50);

    return await Promise.all(
      rows.map(async (row) => {
        let authorName = row.authorName || "";
        let authorHandle = row.authorHandle || "";
        if (!authorName || !authorHandle) {
          const fallbackIdentity = await getServerAuthorIdentity(ctx, row.userId);
          authorName = authorName || fallbackIdentity.displayName;
          authorHandle = authorHandle || fallbackIdentity.handle;
        }
        const photoUrl = row.photoStorageId
          ? ((await ctx.storage.getUrl(row.photoStorageId)) ?? undefined)
          : undefined;
        return {
          id: row._id,
          venueId: row.venueId,
          authorName,
          authorHandle,
          rating: Math.max(1, Math.min(5, Math.round(row.rating))),
          comment: row.note,
          ...(photoUrl ? { photoUrl } : {}),
          ...(row.wouldReturn ? { wouldReturn: row.wouldReturn } : {}),
          ...(row.dishes && row.dishes.length > 0 ? { dishes: row.dishes } : {}),
          triedAt: row.triedAt,
          triedAtLabel: new Date(row.triedAt).toLocaleDateString("en-AU", {
            month: "short",
            day: "numeric"
          }),
          isMine: Boolean(currentUserId && row.userId === currentUserId)
        };
      })
    );
  }
});

export const listVenueReviewStats = query({
  args: {},
  returns: v.array(
    v.object({
      venueId: v.string(),
      count: v.number(),
      avgRating: v.number(),
      positiveCount: v.number(),
      negativeCount: v.number(),
      photoCount: v.number(),
      commentCount: v.number()
    })
  ),
  handler: async (ctx) => {
    const statRows = await ctx.db.query("venueReviewStats").take(300);
    if (statRows.length > 0) {
      return statRows
        .filter((s) => s.count > 0)
        .map((s) => ({
          venueId: s.venueId,
          count: s.count,
          avgRating: Number((s.ratingSum / s.count).toFixed(2)),
          positiveCount: s.positiveCount,
          negativeCount: s.negativeCount,
          photoCount: s.photoCount,
          commentCount: s.commentCount
        }));
    }

    const triedRows = await ctx.db.query("triedPlaces").take(500);
    const byVenue = new Map<
      string,
      {
        count: number;
        ratingSum: number;
        positiveCount: number;
        negativeCount: number;
        photoCount: number;
        commentCount: number;
      }
    >();
    for (const r of triedRows) {
      const rating = Math.max(1, Math.min(5, Math.round(r.rating)));
      const cur = byVenue.get(r.venueId) ?? {
        count: 0,
        ratingSum: 0,
        positiveCount: 0,
        negativeCount: 0,
        photoCount: 0,
        commentCount: 0
      };
      cur.count += 1;
      cur.ratingSum += rating;
      if (rating >= 4) cur.positiveCount += 1;
      if (rating <= 2) cur.negativeCount += 1;
      if (r.photoStorageId) cur.photoCount += 1;
      if (r.note.trim()) cur.commentCount += 1;
      byVenue.set(r.venueId, cur);
    }

    return Array.from(byVenue.entries()).map(([venueId, agg]) => ({
      venueId,
      count: agg.count,
      avgRating: Number((agg.ratingSum / agg.count).toFixed(2)),
      positiveCount: agg.positiveCount,
      negativeCount: agg.negativeCount,
      photoCount: agg.photoCount,
      commentCount: agg.commentCount
    }));
  }
});

export const listCommunityGraphVisits = query({
  args: {},
  returns: v.array(
    v.object({
      venueId: v.string(),
      authorName: v.string(),
      authorHandle: v.string(),
      rating: v.number(),
      wouldReturn: v.optional(wouldReturnValidator),
      dishes: v.optional(v.array(v.string())),
      triedAt: v.number(),
      isMine: v.boolean()
    })
  ),
  handler: async (ctx) => {
    const currentUserId = await getActiveAuthUserId(ctx);
    const rows = await ctx.db.query("triedPlaces").order("desc").take(250);
    return await Promise.all(
      rows.map(async (row) => {
        let authorName = row.authorName || "";
        let authorHandle = row.authorHandle || "";
        if (!authorName || !authorHandle) {
          const fallbackIdentity = await getServerAuthorIdentity(ctx, row.userId);
          authorName = authorName || fallbackIdentity.displayName;
          authorHandle = authorHandle || fallbackIdentity.handle;
        }
        return {
          venueId: row.venueId,
          authorName,
          authorHandle,
          rating: Math.max(1, Math.min(5, Math.round(row.rating))),
          ...(row.wouldReturn ? { wouldReturn: row.wouldReturn } : {}),
          ...(row.dishes && row.dishes.length > 0 ? { dishes: row.dishes } : {}),
          triedAt: row.triedAt,
          isMine: Boolean(currentUserId && row.userId === currentUserId)
        };
      })
    );
  }
});

export const backfillVenueReviewStats = internalMutation({
  args: {},
  handler: async (ctx) => {
    const triedRows = await ctx.db.query("triedPlaces").take(2000);
    const venueIds = new Set(triedRows.map((r) => r.venueId));
    const existingStats = await ctx.db.query("venueReviewStats").take(500);
    for (const s of existingStats) {
      venueIds.add(s.venueId);
    }
    for (const venueId of venueIds) {
      await syncVenueReviewStatsForVenue(ctx, venueId);
    }
    return venueIds.size;
  }
});

export const upsertTried = mutation({
  args: {
    venueId: v.string(),
    rating: v.number(),
    note: v.string(),
    photoStorageId: v.optional(v.id("_storage")),
    clearPhoto: v.optional(v.boolean()),
    wouldReturn: v.optional(wouldReturnValidator),
    companions: v.optional(v.array(v.string())),
    dishes: v.optional(v.array(v.string())),
    waitTier: v.optional(waitTierValidator),
    logNewVisit: v.optional(v.boolean()),
    visitSource: v.optional(visitSourceValidator),
    gpsVerified: v.optional(v.boolean()),
    distanceMeters: v.optional(v.number()),
    convertedFromIntent: v.optional(venueIntentTypeValidator),
    switchedFromVenueId: v.optional(v.string()),
    remove: v.optional(v.boolean())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to publish your review and sync Tried places.");
    }
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("Account not found. Please sign in again.");
    }
    const identity = await getServerAuthorIdentity(ctx, userId);

    const venueId = validateReviewVenueId(args.venueId);
    const existing = await ctx.db
      .query("triedPlaces")
      .withIndex("by_user_venue", (q) =>
        q.eq("userId", userId).eq("venueId", venueId)
      )
      .unique();

    if (args.remove) {
      if (existing) {
        if (existing.photoStorageId) {
          await ctx.storage.delete(existing.photoStorageId).catch(() => {});
        }
        await ctx.db.delete(existing._id);
        await applyVenueReviewStatsDelta(ctx, venueId, existing, null);
      }
      return { removed: true };
    }

    const rating = validateReviewRating(args.rating);
    const note = args.note ? cleanBoundedText(args.note, 500, "Review comment", 0) : "";
    const companions =
      args.companions !== undefined
        ? validateCompanions(args.companions)
        : existing?.companions;
    const dishes =
      args.dishes !== undefined
        ? validateDishes(args.dishes)
        : existing?.dishes;
    const waitTier = validateWaitTier(args.waitTier);
    const lastWaitTier = waitTier ?? existing?.lastWaitTier;
    const distanceMeters =
      args.distanceMeters !== undefined
        ? validateDistanceMeters(args.distanceMeters)
        : existing?.distanceMeters;
    const switchedFromVenueId =
      args.switchedFromVenueId !== undefined
        ? args.switchedFromVenueId
          ? validateReviewVenueId(args.switchedFromVenueId)
          : undefined
        : existing?.switchedFromVenueId;
    const wouldReturn = args.wouldReturn ?? existing?.wouldReturn;
    const visitSource = args.visitSource ?? existing?.visitSource;
    const gpsVerified = existing?.gpsVerified ? true : args.gpsVerified;
    const convertedFromIntent =
      args.convertedFromIntent ?? existing?.convertedFromIntent;

    let nextPhotoStorageId = existing?.photoStorageId;
    if (args.photoStorageId) {
      if (args.photoStorageId !== existing?.photoStorageId) {
        const conflict = await ctx.db
          .query("triedPlaces")
          .withIndex("by_photoStorageId", (q) =>
            q.eq("photoStorageId", args.photoStorageId)
          )
          .first();
        if (conflict && conflict._id !== existing?._id) {
          throw new Error("Photo is already attached to another review.");
        }
        const meta = await ctx.db.system.get("_storage", args.photoStorageId);
        try {
          validateReviewPhotoMetadata(meta);
        } catch (err) {
          await ctx.storage.delete(args.photoStorageId).catch(() => {});
          throw err;
        }
        if (existing?.photoStorageId) {
          await ctx.storage.delete(existing.photoStorageId).catch(() => {});
        }
      }
      nextPhotoStorageId = args.photoStorageId;
    } else if (args.clearPhoto) {
      if (existing?.photoStorageId) {
        await ctx.storage.delete(existing.photoStorageId).catch(() => {});
      }
      nextPhotoStorageId = undefined;
    }

    const now = Date.now();
    const visitEntry = {
      visitedAt: now,
      rating,
      ...(note ? { note } : {}),
      ...(companions && companions.length > 0 ? { companions } : {}),
      ...(dishes && dishes.length > 0 ? { dishes } : {}),
      ...(waitTier ? { waitTier } : {}),
      ...(gpsVerified ? { gpsVerified: true } : {})
    };

    let visitCount = existing?.visitCount ?? 1;
    let nextVisitHistory = existing?.visitHistory;
    if (!existing) {
      visitCount = 1;
      nextVisitHistory = [visitEntry];
    } else if (args.logNewVisit) {
      visitCount = (existing.visitCount ?? 1) + 1;
      const priorHistory =
        existing.visitHistory && existing.visitHistory.length > 0
          ? existing.visitHistory
          : [
              {
                visitedAt: existing.triedAt,
                rating: existing.rating,
                ...(existing.note ? { note: existing.note } : {}),
                ...(existing.companions?.length
                  ? { companions: existing.companions }
                  : {}),
                ...(existing.dishes?.length ? { dishes: existing.dishes } : {}),
                ...(existing.lastWaitTier
                  ? { waitTier: existing.lastWaitTier }
                  : {}),
                ...(existing.gpsVerified ? { gpsVerified: true } : {})
              }
            ];
      nextVisitHistory = [visitEntry, ...priorHistory].slice(0, 20);
    } else if (existing.visitHistory && existing.visitHistory.length > 0) {
      nextVisitHistory = [visitEntry, ...existing.visitHistory.slice(1)].slice(
        0,
        20
      );
    } else {
      nextVisitHistory = [visitEntry];
    }

    const visitFields = {
      ...(wouldReturn !== undefined ? { wouldReturn } : {}),
      ...(companions !== undefined ? { companions } : {}),
      ...(dishes !== undefined ? { dishes } : {}),
      visitCount,
      ...(lastWaitTier !== undefined ? { lastWaitTier } : {}),
      visitHistory: nextVisitHistory,
      ...(visitSource !== undefined ? { visitSource } : {}),
      ...(gpsVerified !== undefined ? { gpsVerified } : {}),
      ...(distanceMeters !== undefined ? { distanceMeters } : {}),
      ...(convertedFromIntent !== undefined ? { convertedFromIntent } : {}),
      ...(switchedFromVenueId !== undefined ? { switchedFromVenueId } : {})
    };

    if (waitTier) {
      const recentWait = await ctx.db
        .query("venueWaitReports")
        .withIndex("by_venue_created", (q) =>
          q.eq("venueId", venueId).gt("createdAt", now - 15 * 60_000)
        )
        .take(25);
      const alreadyRecent = recentWait.some((w) => w.userId === userId);
      if (!alreadyRecent) {
        const myRecentWaits = await ctx.db
          .query("venueWaitReports")
          .withIndex("by_user_created", (q) =>
            q.eq("userId", userId).gt("createdAt", now - 3600_000)
          )
          .take(21);
        if (myRecentWaits.length < 20) {
          await ctx.db.insert("venueWaitReports", {
            userId,
            venueId,
            waitTier,
            createdAt: now
          });
        }
      }
    }

    if (existing) {
      await ctx.db.patch(existing._id, {
        authorName: identity.displayName,
        authorHandle: identity.handle,
        rating,
        note,
        photoStorageId: nextPhotoStorageId,
        ...visitFields,
        triedAt: now
      });
      await applyVenueReviewStatsDelta(ctx, venueId, existing, {
        rating,
        note,
        photoStorageId: nextPhotoStorageId
      });
      return { updated: true };
    }
    const myTried = await ctx.db
      .query("triedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(501);
    if (myTried.length >= 500) {
      throw new Error("Tried places limit reached (500 spots).");
    }
    await ctx.db.insert("triedPlaces", {
      userId,
      venueId,
      authorName: identity.displayName,
      authorHandle: identity.handle,
      rating,
      note,
      photoStorageId: nextPhotoStorageId,
      ...visitFields,
      triedAt: now
    });
    await applyVenueReviewStatsDelta(ctx, venueId, null, {
      rating,
      note,
      photoStorageId: nextPhotoStorageId
    });
    return { created: true };
  }
});

function sanitizeStoredCustomPlaces(
  rawPlaces:
    | Array<{
        id: string;
        name: string;
        neighborhood?: string;
        cuisine?: string;
        address?: string;
        lat?: number;
        lng?: number;
        note?: string;
        sourceUrl?: string;
        sourcePlatform?:
          | "manual"
          | "csv"
          | "google_maps"
          | "tiktok"
          | "instagram"
          | "youtube";
      }>
    | undefined
) {
  return (rawPlaces ?? []).map((p) => {
    const safeUrl = sanitizeListPlaceSourceUrl(p.sourceUrl);
    return {
      id: p.id,
      name: p.name,
      ...(p.neighborhood ? { neighborhood: p.neighborhood } : {}),
      ...(p.cuisine ? { cuisine: p.cuisine } : {}),
      ...(p.address ? { address: p.address } : {}),
      ...(typeof p.lat === "number" && typeof p.lng === "number"
        ? { lat: p.lat, lng: p.lng }
        : {}),
      ...(p.note ? { note: p.note } : {}),
      ...(safeUrl ? { sourceUrl: safeUrl } : {}),
      ...(p.sourcePlatform ? { sourcePlatform: p.sourcePlatform } : {})
    };
  });
}

function sanitizeStoredAttachedVideos(
  rawVideos:
    | Array<{
        venueId?: string;
        placeName: string;
        platform: "tiktok" | "instagram" | "youtube";
        externalId: string;
        url: string;
        embedUrl: string;
        author?: string;
        caption?: string;
        thumbnailUrl?: string;
      }>
    | undefined
) {
  const clean = [];
  for (const vid of rawVideos ?? []) {
    try {
      const mediaType =
        vid.platform === "tiktok"
          ? "tiktok_video"
          : vid.platform === "instagram"
            ? "instagram_reel"
            : "youtube_video";
      const canonical = buildCanonicalVenueMedia(
        mediaType,
        vid.externalId,
        vid.thumbnailUrl
      );
      const canonicalUrl =
        vid.platform === "youtube" &&
        typeof vid.url === "string" &&
        vid.url.includes("/shorts/")
          ? `https://www.youtube.com/shorts/${canonical.externalId}`
          : canonical.url;
      clean.push({
        ...(vid.venueId ? { venueId: vid.venueId } : {}),
        placeName: vid.placeName,
        platform: vid.platform,
        externalId: canonical.externalId,
        url: canonicalUrl,
        embedUrl: canonical.embedUrl,
        ...(vid.author ? { author: vid.author } : {}),
        ...(vid.caption ? { caption: vid.caption } : {}),
        ...(canonical.thumbnailUrl
          ? { thumbnailUrl: canonical.thumbnailUrl }
          : {})
      });
    } catch {
      // Omit invalid legacy attached video rows
    }
  }
  return clean;
}

function formatShortAuDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-AU", {
    month: "short",
    day: "numeric"
  });
}

function formatCollaborators(
  rows: Array<{
    _id: Id<"listCollaborators">;
    handle: string;
    displayName: string;
    role: "editor";
    joinedAt: number;
  }>
) {
  return rows.map((r) => ({
    id: String(r._id),
    handle: r.handle,
    displayName: r.displayName,
    role: r.role,
    joinedAtLabel: formatShortAuDate(r.joinedAt)
  }));
}

const customPlaceValidator = v.object({
  id: v.string(),
  name: v.string(),
  neighborhood: v.optional(v.string()),
  cuisine: v.optional(v.string()),
  address: v.optional(v.string()),
  lat: v.optional(v.number()),
  lng: v.optional(v.number()),
  note: v.optional(v.string()),
  sourceUrl: v.optional(v.string()),
  sourcePlatform: v.optional(
    v.union(
      v.literal("manual"),
      v.literal("csv"),
      v.literal("google_maps"),
      v.literal("tiktok"),
      v.literal("instagram"),
      v.literal("youtube")
    )
  )
});

const attachedVideoValidator = v.object({
  venueId: v.optional(v.string()),
  placeName: v.string(),
  platform: v.union(
    v.literal("tiktok"),
    v.literal("instagram"),
    v.literal("youtube")
  ),
  externalId: v.string(),
  url: v.string(),
  embedUrl: v.string(),
  author: v.optional(v.string()),
  caption: v.optional(v.string()),
  thumbnailUrl: v.optional(v.string())
});

// Private per-user Venue Intents (saved, directions, booking, deal, roulette)
export const listMyIntents = query({
  args: {},
  returns: v.array(
    v.object({
      id: v.id("venueIntents"),
      venueId: v.string(),
      intentType: venueIntentTypeValidator,
      createdAt: v.number(),
      createdAtLabel: v.string()
    })
  ),
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("venueIntents")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .take(250);
    return rows.map((r) => ({
      id: r._id,
      venueId: r.venueId,
      intentType: r.intentType,
      createdAt: r.createdAt,
      createdAtLabel: new Date(r.createdAt).toLocaleDateString("en-AU", {
        month: "short",
        day: "numeric"
      })
    }));
  }
});

export const recordVenueIntent = mutation({
  args: {
    venueId: v.string(),
    intentType: venueIntentTypeValidator
  },
  returns: v.id("venueIntents"),
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to track venue visit intent.");
    }
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("Account not found. Please sign in again.");
    }

    const venueId = validateReviewVenueId(args.venueId);
    const now = Date.now();
    const existing = await ctx.db
      .query("venueIntents")
      .withIndex("by_user_venue_type", (q) =>
        q
          .eq("userId", userId)
          .eq("venueId", venueId)
          .eq("intentType", args.intentType)
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, { createdAt: now });
      return existing._id;
    }

    const myIntents = await ctx.db
      .query("venueIntents")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(301);
    if (myIntents.length >= 300) {
      throw new Error("Intent tracking limit reached (300 entries per account).");
    }

    return await ctx.db.insert("venueIntents", {
      userId,
      venueId,
      intentType: args.intentType,
      createdAt: now
    });
  }
});

// Custom Public / Private & Collaborative Lists + Community Upvoting
interface SpotVoteSummaryProjection {
  mustGo: number;
  maybe: number;
  pass: number;
  score: number;
  myVote?: "must_go" | "maybe" | "pass";
  myNote?: string;
  notes?: Array<{
    handle: string;
    displayName: string;
    vote: "must_go" | "maybe" | "pass";
    note?: string;
  }>;
}

function summarizeListSpotVotes(
  rows: Array<{
    spotKey: string;
    userId: Id<"users">;
    displayName: string;
    handle: string;
    vote: "must_go" | "maybe" | "pass";
    note?: string;
  }>,
  viewerUserId?: Id<"users">
): Record<string, SpotVoteSummaryProjection> {
  const bySpot = new Map<
    string,
    {
      mustGo: number;
      maybe: number;
      pass: number;
      myVote?: "must_go" | "maybe" | "pass";
      myNote?: string;
      notes: Array<{
        handle: string;
        displayName: string;
        vote: "must_go" | "maybe" | "pass";
        note?: string;
      }>;
    }
  >();

  for (const r of rows) {
    const acc = bySpot.get(r.spotKey) ?? {
      mustGo: 0,
      maybe: 0,
      pass: 0,
      notes: []
    };
    if (r.vote === "must_go") acc.mustGo += 1;
    else if (r.vote === "maybe") acc.maybe += 1;
    else acc.pass += 1;

    if (viewerUserId && r.userId === viewerUserId) {
      acc.myVote = r.vote;
      if (r.note) acc.myNote = r.note;
    }
    if (acc.notes.length < 15) {
      acc.notes.push({
        handle: r.handle,
        displayName: r.displayName,
        vote: r.vote,
        ...(r.note ? { note: r.note } : {})
      });
    }
    bySpot.set(r.spotKey, acc);
  }

  const out: Record<string, SpotVoteSummaryProjection> = {};
  for (const [spotKey, acc] of bySpot.entries()) {
    out[spotKey] = {
      mustGo: acc.mustGo,
      maybe: acc.maybe,
      pass: acc.pass,
      score: computeSpotConsensusScore(acc),
      ...(acc.myVote ? { myVote: acc.myVote } : {}),
      ...(acc.myNote ? { myNote: acc.myNote } : {}),
      ...(acc.notes.length > 0 ? { notes: acc.notes } : {})
    };
  }
  return out;
}

async function notifyListCoEditors(
  ctx: MutationCtx,
  doc: {
    _id: Id<"userLists">;
    userId?: Id<"users">;
    collaborative?: boolean;
    lastPushNotifiedAt?: number;
  },
  actorUserId: Id<"users">,
  title: string,
  body: string,
  tag: string,
  cooldownMs = 15_000
): Promise<void> {
  try {
    if (doc.collaborative !== true) return;
    const now = Date.now();
    if (
      cooldownMs > 0 &&
      typeof doc.lastPushNotifiedAt === "number" &&
      now - doc.lastPushNotifiedAt < cooldownMs
    ) {
      return;
    }

    const collabRows = await ctx.db
      .query("listCollaborators")
      .withIndex("by_listId", (q) => q.eq("listId", doc._id))
      .take(MAX_COLLABORATORS_PER_LIST);

    const recipients: Id<"users">[] = [];
    const seen = new Set<string>();
    const addRecipient = (uid: Id<"users"> | undefined) => {
      if (!uid || uid === actorUserId) return;
      const key = String(uid);
      if (seen.has(key) || recipients.length >= 25) return;
      seen.add(key);
      recipients.push(uid);
    };

    addRecipient(doc.userId);
    for (const c of collabRows) {
      addRecipient(c.userId);
    }

    if (recipients.length === 0) return;

    await ctx.db.patch(doc._id, { lastPushNotifiedAt: now });
    await ctx.scheduler.runAfter(0, internal.pushActions.sendPushToUsers, {
      userIds: recipients,
      title: title.slice(0, 100),
      body: body.slice(0, 240),
      url: `/?tab=lists&list=${encodeURIComponent(doc._id)}`,
      tag: tag.slice(0, 64)
    });
  } catch {
    // Non-fatal: collaborative push notification failures must not break list edits
  }
}

export const listCustomLists = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);

    const publicRows = await ctx.db
      .query("userLists")
      .withIndex("by_public", (q) => q.eq("isPublic", true))
      .order("desc")
      .take(60);

    const myRows = userId
      ? await ctx.db
          .query("userLists")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .take(40)
      : [];

    const myCollabMemberships = userId
      ? await ctx.db
          .query("listCollaborators")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .take(40)
      : [];

    const myCollabListIds = new Set(myCollabMemberships.map((m) => m.listId));

    const mergedById = new Map<string, (typeof publicRows)[number]>();
    for (const row of publicRows) mergedById.set(row._id, row);
    for (const row of myRows) mergedById.set(row._id, row);

    // Fetch collaborated lists (including private group lists or older lists outside top 60)
    for (const membership of myCollabMemberships) {
      if (!mergedById.has(membership.listId)) {
        const collabDoc = await ctx.db.get(membership.listId);
        if (collabDoc) {
          mergedById.set(collabDoc._id, collabDoc);
        }
      }
    }

    const myVotes = userId
      ? await ctx.db
          .query("listUpvotes")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .take(200)
      : [];
    const votedSet = new Set(myVotes.map((v) => v.listId));

    const visibleDocs = Array.from(mergedById.values()).filter(
      (l) =>
        l.isPublic ||
        Boolean(userId && l.userId === userId) ||
        myCollabListIds.has(l._id)
    );

    const items = await Promise.all(
      visibleDocs.map(async (l) => {
        const cleanedCustomPlaces = sanitizeStoredCustomPlaces(l.customPlaces);
        const cleanedAttachedVideos = sanitizeStoredAttachedVideos(
          l.attachedVideos
        );
        const isOwner = Boolean(userId && l.userId === userId);
        const isCollaborator = Boolean(
          userId && !isOwner && myCollabListIds.has(l._id)
        );
        const collaborative = Boolean(l.collaborative);
        const canEdit = isOwner || (isCollaborator && collaborative);

        const collabRows = await ctx.db
          .query("listCollaborators")
          .withIndex("by_listId", (q) => q.eq("listId", l._id))
          .take(MAX_COLLABORATORS_PER_LIST);
        const collaborators = formatCollaborators(collabRows);

        const voteRows = await ctx.db
          .query("listSpotVotes")
          .withIndex("by_list", (q) => q.eq("listId", l._id))
          .take(500);
        const spotVotes = summarizeListSpotVotes(voteRows, userId ?? undefined);

        return {
          id: l._id,
          city: validateListCity(l.city),
          title: l.title,
          description: l.description,
          authorName: l.authorName,
          authorHandle: l.authorHandle,
          venueIds: l.venueIds,
          ...(cleanedCustomPlaces.length > 0
            ? { customPlaces: cleanedCustomPlaces }
            : {}),
          ...(cleanedAttachedVideos.length > 0
            ? { attachedVideos: cleanedAttachedVideos }
            : {}),
          isPublic: l.isPublic,
          isOwner,
          isCollaborator,
          canEdit,
          collaborative,
          ...(isOwner && l.inviteCode ? { inviteCode: l.inviteCode } : {}),
          ...(collaborators.length > 0 ? { collaborators } : {}),
          ...(Object.keys(spotVotes).length > 0 ? { spotVotes } : {}),
          ...(l.lastEditedByHandle
            ? { lastEditedByHandle: l.lastEditedByHandle }
            : {}),
          ...(typeof l.lastEditedAt === "number"
            ? { lastEditedAtLabel: formatShortAuDate(l.lastEditedAt) }
            : {}),
          upvotes: l.upvoteCount,
          upvotedByMe: votedSet.has(l._id),
          exportCount: l.exportCount ?? 0,
          ...(typeof l.lastExportedAt === "number"
            ? {
                lastExportedAt: l.lastExportedAt,
                lastExportedLabel: formatShortAuDate(l.lastExportedAt)
              }
            : {}),
          createdAt: l.createdAt,
          createdAtLabel: formatShortAuDate(l.createdAt)
        };
      })
    );

    return items.sort((a, b) => b.upvotes - a.upvotes);
  }
});

export const getPublicListById = query({
  args: { listId: v.string() },
  handler: async (ctx, args) => {
    const cleanId = args.listId.trim();
    if (!cleanId) return null;
    const normalizedId = ctx.db.normalizeId("userLists", cleanId);
    const doc = normalizedId ? await ctx.db.get(normalizedId) : null;
    if (!doc || !doc.isPublic) return null;

    const cleanedCustomPlaces = sanitizeStoredCustomPlaces(doc.customPlaces);
    const cleanedAttachedVideos = sanitizeStoredAttachedVideos(
      doc.attachedVideos
    );
    const exportCountRow = await ctx.db
      .query("listExportCounts")
      .withIndex("by_listKey", (q) => q.eq("listKey", doc._id))
      .unique();
    const collabRows = await ctx.db
      .query("listCollaborators")
      .withIndex("by_listId", (q) => q.eq("listId", doc._id))
      .take(MAX_COLLABORATORS_PER_LIST);
    const collaborators = formatCollaborators(collabRows);

    const voteRows = await ctx.db
      .query("listSpotVotes")
      .withIndex("by_list", (q) => q.eq("listId", doc._id))
      .take(500);
    const spotVotes = summarizeListSpotVotes(voteRows, undefined);

    return {
      id: doc._id,
      city: validateListCity(doc.city),
      title: doc.title,
      description: doc.description,
      authorName: doc.authorName,
      authorHandle: doc.authorHandle,
      venueIds: doc.venueIds,
      customPlaces: cleanedCustomPlaces,
      attachedVideos: cleanedAttachedVideos,
      collaborative: Boolean(doc.collaborative),
      collaborators,
      ...(Object.keys(spotVotes).length > 0 ? { spotVotes } : {}),
      isPublic: true,
      ...(doc.lastEditedByHandle
        ? { lastEditedByHandle: doc.lastEditedByHandle }
        : {}),
      ...(typeof doc.lastEditedAt === "number"
        ? { lastEditedAtLabel: formatShortAuDate(doc.lastEditedAt) }
        : {}),
      isOwner: false,
      isCollaborator: false,
      canEdit: false,
      upvotes: doc.upvoteCount,
      createdAt: doc.createdAt,
      createdAtLabel: formatShortAuDate(doc.createdAt),
      exportCount: exportCountRow?.exportCount ?? doc.exportCount ?? 0,
      ...(typeof (exportCountRow?.lastExportedAt ?? doc.lastExportedAt) ===
      "number"
        ? {
            lastExportedAt:
              exportCountRow?.lastExportedAt ?? doc.lastExportedAt
          }
        : {})
    };
  }
});

/** Unauthenticated-safe public list directory projection for Agent API / MCP / CLI. */
export const listPublicLists = query({
  args: {
    city: v.optional(v.string()),
    limit: v.optional(v.number())
  },
  handler: async (ctx, args) => {
    const publicRows = await ctx.db
      .query("userLists")
      .withIndex("by_public", (q) => q.eq("isPublic", true))
      .order("desc")
      .take(100);

    const filterCity = args.city ? validateListCity(args.city) : undefined;
    const cap = Math.min(100, Math.max(1, Math.floor(args.limit ?? 50)));

    const filtered = publicRows
      .filter((doc) =>
        filterCity ? validateListCity(doc.city) === filterCity : true
      )
      .slice(0, cap);

    return await Promise.all(
      filtered.map(async (doc) => {
        const cleanedCustomPlaces = sanitizeStoredCustomPlaces(doc.customPlaces);
        const cleanedAttachedVideos = sanitizeStoredAttachedVideos(
          doc.attachedVideos
        );
        const exportCountRow = await ctx.db
          .query("listExportCounts")
          .withIndex("by_listKey", (q) => q.eq("listKey", doc._id))
          .unique();
        const collabRows = await ctx.db
          .query("listCollaborators")
          .withIndex("by_listId", (q) => q.eq("listId", doc._id))
          .take(MAX_COLLABORATORS_PER_LIST);

        return {
          id: doc._id,
          city: validateListCity(doc.city),
          title: doc.title,
          description: doc.description,
          authorName: doc.authorName,
          authorHandle: doc.authorHandle,
          venueIds: doc.venueIds,
          ...(cleanedCustomPlaces.length > 0
            ? { customPlaces: cleanedCustomPlaces }
            : {}),
          ...(cleanedAttachedVideos.length > 0
            ? { attachedVideos: cleanedAttachedVideos }
            : {}),
          isPublic: true,
          collaborative: Boolean(doc.collaborative),
          collaboratorCount: collabRows.length,
          upvotes: doc.upvoteCount,
          exportCount: exportCountRow?.exportCount ?? doc.exportCount ?? 0,
          createdAt: doc.createdAt,
          createdAtLabel: formatShortAuDate(doc.createdAt)
        };
      })
    );
  }
});

export const toggleVenueInList = mutation({
  args: {
    listId: v.id("userLists"),
    venueId: v.string()
  },
  returns: v.object({
    added: v.boolean(),
    venueIds: v.array(v.string())
  }),
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to update your lists.");
    }
    const list = await ctx.db.get(args.listId);
    if (!list || list.userId !== userId) {
      throw new Error("You can only edit your own lists.");
    }

    const venueId = validateReviewVenueId(args.venueId);
    const exists = list.venueIds.includes(venueId);
    let nextVenueIds: string[];
    if (exists) {
      nextVenueIds = list.venueIds.filter((id) => id !== venueId);
    } else {
      if (list.venueIds.length >= 100) {
        throw new Error("Each list can hold up to 100 restaurants.");
      }
      nextVenueIds = [...list.venueIds, venueId];
    }

    await ctx.db.patch(args.listId, { venueIds: nextVenueIds });
    return { added: !exists, venueIds: nextVenueIds };
  }
});

export const createUserList = mutation({
  args: {
    city: v.optional(v.string()),
    title: v.string(),
    description: v.string(),
    authorName: v.optional(v.string()),
    authorHandle: v.optional(v.string()),
    venueIds: v.array(v.string()),
    customPlaces: v.optional(v.array(customPlaceValidator)),
    attachedVideos: v.optional(v.array(attachedVideoValidator)),
    isPublic: v.boolean(),
    collaborative: v.optional(v.boolean())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to publish or save custom live lists.");
    }
    const identity = await getServerAuthorIdentity(ctx, userId);

    const city = validateListCity(args.city);
    const title = cleanBoundedText(args.title, 80, "List title");
    const description = args.description
      ? cleanBoundedText(args.description, 280, "List description", 0)
      : "";
    const venueIds = validateVenueIds(args.venueIds, 150, true);
    const customPlaces = validateCustomPlaces(args.customPlaces, 150);
    const attachedVideos = validateListAttachedVideos(args.attachedVideos, 60);
    if (venueIds.length + customPlaces.length === 0) {
      throw new Error("Please select or import at least one place.");
    }
    if (venueIds.length + customPlaces.length > 200) {
      throw new Error("A custom list can contain at most 200 places.");
    }

    const existingMine = await ctx.db
      .query("userLists")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(26);
    if (existingMine.length >= 25) {
      throw new Error("Custom list limit reached (25 lists per account).");
    }

    const isCollab = Boolean(args.collaborative);
    const now = Date.now();
    return await ctx.db.insert("userLists", {
      userId,
      city,
      authorName: identity.displayName,
      authorHandle: identity.handle,
      title,
      description,
      venueIds,
      ...(customPlaces.length > 0 ? { customPlaces } : {}),
      ...(attachedVideos.length > 0 ? { attachedVideos } : {}),
      isPublic: Boolean(args.isPublic),
      ...(isCollab
        ? { collaborative: true, inviteCode: generateInviteCodeHex() }
        : { collaborative: false }),
      lastEditedByName: identity.displayName,
      lastEditedByHandle: identity.handle,
      lastEditedAt: now,
      upvoteCount: 1,
      createdAt: now
    });
  }
});

export const updateUserList = mutation({
  args: {
    listId: v.id("userLists"),
    city: v.optional(v.string()),
    title: v.string(),
    description: v.string(),
    venueIds: v.array(v.string()),
    customPlaces: v.optional(v.array(customPlaceValidator)),
    attachedVideos: v.optional(v.array(attachedVideoValidator)),
    isPublic: v.boolean(),
    collaborative: v.optional(v.boolean())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to edit lists.");
    }
    const doc = await ctx.db.get(args.listId);
    if (!doc) {
      throw new Error("List not found.");
    }
    const isOwner = doc.userId === userId;
    if (!isOwner) {
      if (!doc.collaborative) {
        throw new Error("You can only edit your own lists.");
      }
      const collabRow = await ctx.db
        .query("listCollaborators")
        .withIndex("by_list_user", (q) =>
          q.eq("listId", args.listId).eq("userId", userId)
        )
        .unique();
      if (!collabRow) {
        throw new Error("You do not have edit permission on this list.");
      }
    }

    const identity = await getServerAuthorIdentity(ctx, userId);
    const city =
      args.city !== undefined
        ? validateListCity(args.city)
        : validateListCity(doc.city);
    const title = cleanBoundedText(args.title, 80, "List title");
    const description = args.description
      ? cleanBoundedText(args.description, 280, "List description", 0)
      : "";
    const venueIds = validateVenueIds(args.venueIds, 150, true);
    const customPlaces = validateCustomPlaces(args.customPlaces, 150);
    const attachedVideos = validateListAttachedVideos(args.attachedVideos, 60);
    if (venueIds.length + customPlaces.length === 0) {
      throw new Error("Please select or import at least one place.");
    }
    if (venueIds.length + customPlaces.length > 200) {
      throw new Error("A custom list can contain at most 200 places.");
    }

    const nextCollaborative = isOwner
      ? typeof args.collaborative === "boolean"
        ? args.collaborative
        : Boolean(doc.collaborative)
      : Boolean(doc.collaborative);

    const nextPublic = isOwner ? Boolean(args.isPublic) : doc.isPublic;
    await ctx.db.patch(args.listId, {
      city,
      title,
      description,
      venueIds,
      customPlaces: customPlaces.length > 0 ? customPlaces : undefined,
      attachedVideos: attachedVideos.length > 0 ? attachedVideos : undefined,
      isPublic: nextPublic,
      collaborative: nextCollaborative,
      ...(isOwner && nextCollaborative && !doc.inviteCode
        ? { inviteCode: generateInviteCodeHex() }
        : {}),
      lastEditedByName: identity.displayName,
      lastEditedByHandle: identity.handle,
      lastEditedAt: Date.now()
    });
    if (isOwner && !nextPublic && doc.isPublic) {
      const exportCountRow = await ctx.db
        .query("listExportCounts")
        .withIndex("by_listKey", (q) => q.eq("listKey", String(args.listId)))
        .unique();
      if (exportCountRow) {
        await ctx.db.delete(exportCountRow._id);
      }
    }
    return args.listId;
  }
});

export const addSpotToCollaborativeList = mutation({
  args: {
    listId: v.id("userLists"),
    venueId: v.optional(v.string()),
    customPlace: v.optional(customPlaceValidator),
    attachedVideo: v.optional(attachedVideoValidator)
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to add spots to a collaborative list.");
    }
    const doc = await ctx.db.get(args.listId);
    if (!doc) {
      throw new Error("List not found.");
    }
    const isOwner = doc.userId === userId;
    if (!isOwner) {
      if (!doc.collaborative) {
        throw new Error("Co-editing is disabled for this list.");
      }
      const collabRow = await ctx.db
        .query("listCollaborators")
        .withIndex("by_list_user", (q) =>
          q.eq("listId", args.listId).eq("userId", userId)
        )
        .unique();
      if (!collabRow) {
        throw new Error("Only the owner or joined co-editors can add spots.");
      }
    }

    let nextVenueIds = [...doc.venueIds];
    let nextCustomPlaces = sanitizeStoredCustomPlaces(doc.customPlaces);
    let didChange = false;

    if (args.venueId && args.venueId.trim()) {
      const cleanedIds = validateVenueIds(
        [...nextVenueIds, args.venueId.trim()],
        150,
        false
      );
      didChange = cleanedIds.length > nextVenueIds.length;
      nextVenueIds = cleanedIds;
    } else if (args.customPlace) {
      const validatedIncoming = validateCustomPlaces([args.customPlace], 1);
      if (validatedIncoming.length === 0) {
        throw new Error("Invalid custom place details.");
      }
      const place = validatedIncoming[0];
      const dup = nextCustomPlaces.some(
        (p) =>
          p.id === place.id ||
          p.name.toLowerCase() === place.name.toLowerCase()
      );
      if (!dup) {
        nextCustomPlaces = validateCustomPlaces(
          [...nextCustomPlaces, place],
          150
        );
        didChange = true;
      }
    } else {
      throw new Error("Provide an Atlas venueId or customPlace to add.");
    }

    if (nextVenueIds.length + nextCustomPlaces.length > 200) {
      throw new Error("This list has reached the 200-place limit.");
    }

    let nextVideos = sanitizeStoredAttachedVideos(doc.attachedVideos);
    if (args.attachedVideo) {
      const prevVideoCount = nextVideos.length;
      nextVideos = validateListAttachedVideos(
        [...nextVideos, args.attachedVideo],
        60
      );
      if (nextVideos.length > prevVideoCount) {
        didChange = true;
      }
    }

    if (!didChange) {
      return {
        added: false,
        spotCount: nextVenueIds.length + nextCustomPlaces.length
      };
    }

    const identity = await getServerAuthorIdentity(ctx, userId);
    await ctx.db.patch(args.listId, {
      venueIds: nextVenueIds,
      customPlaces: nextCustomPlaces.length > 0 ? nextCustomPlaces : undefined,
      attachedVideos: nextVideos.length > 0 ? nextVideos : undefined,
      lastEditedByName: identity.displayName,
      lastEditedByHandle: identity.handle,
      lastEditedAt: Date.now()
    });

    const addedLabel =
      args.customPlace?.name || args.venueId?.trim() || "a new spot";
    await notifyListCoEditors(
      ctx,
      doc,
      userId,
      `${identity.displayName} added to "${doc.title}"`,
      `${addedLabel} is now on your collaborative list.`,
      `list-edit-${doc._id}`
    );

    return {
      added: true,
      spotCount: nextVenueIds.length + nextCustomPlaces.length
    };
  }
});

export const voteListSpot = mutation({
  args: {
    listId: v.id("userLists"),
    spotKey: v.string(),
    vote: v.union(
      v.literal("must_go"),
      v.literal("maybe"),
      v.literal("pass"),
      v.null()
    ),
    note: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to vote on collaborative list spots.");
    }
    const doc = await ctx.db.get(args.listId);
    if (!doc) {
      throw new Error("List not found.");
    }

    const isOwner = doc.userId === userId;
    if (!isOwner) {
      if (!doc.collaborative) {
        throw new Error("Co-editing is disabled for this list.");
      }
      const collabRow = await ctx.db
        .query("listCollaborators")
        .withIndex("by_list_user", (q) =>
          q.eq("listId", args.listId).eq("userId", userId)
        )
        .unique();
      if (!collabRow) {
        throw new Error("Only the owner or joined co-editors can vote on spots.");
      }
    }

    const spotKey = validateSpotKey(args.spotKey);
    const inList =
      doc.venueIds.includes(spotKey) ||
      (doc.customPlaces ?? []).some((p) => p.id === spotKey);
    if (!inList) {
      throw new Error("Spot is not present in this list.");
    }

    const existing = await ctx.db
      .query("listSpotVotes")
      .withIndex("by_list_spot_user", (q) =>
        q.eq("listId", args.listId).eq("spotKey", spotKey).eq("userId", userId)
      )
      .unique();

    if (args.vote === null) {
      if (existing) {
        await ctx.db.delete(existing._id);
      }
      return { removed: true };
    }

    const vote = validateSpotVote(args.vote);
    const note = sanitizeSpotVoteNote(args.note);
    const identity = await getServerAuthorIdentity(ctx, userId);
    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, {
        displayName: identity.displayName,
        handle: identity.handle,
        vote,
        note,
        updatedAt: now
      });
    } else {
      const existingRows = await ctx.db
        .query("listSpotVotes")
        .withIndex("by_list", (q) => q.eq("listId", args.listId))
        .take(501);
      if (existingRows.length >= 500) {
        throw new Error("Spot vote limit reached (500 votes per list).");
      }
      await ctx.db.insert("listSpotVotes", {
        listId: args.listId,
        spotKey,
        userId,
        displayName: identity.displayName,
        handle: identity.handle,
        vote,
        note,
        updatedAt: now
      });
    }

    if (vote === "must_go" && existing?.vote !== "must_go") {
      await notifyListCoEditors(
        ctx,
        doc,
        userId,
        `Must-Go vote in "${doc.title}"`,
        `${identity.displayName} voted Must-Go on ${spotKey}${note ? `: "${note}"` : ""}.`,
        `list-vote-${doc._id}`
      );
    }

    return { saved: true, vote };
  }
});

export const manageListCollaboration = mutation({
  args: {
    listId: v.id("userLists"),
    action: v.union(
      v.literal("enable"),
      v.literal("disable"),
      v.literal("rotate_invite")
    )
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to manage list collaboration.");
    }
    const doc = await ctx.db.get(args.listId);
    if (!doc || doc.userId !== userId) {
      throw new Error("Only the list owner can manage co-editor settings.");
    }

    if (args.action === "disable") {
      await ctx.db.patch(args.listId, { collaborative: false });
      return { collaborative: false, inviteCode: undefined };
    }

    const inviteCode =
      args.action === "rotate_invite" || !doc.inviteCode
        ? generateInviteCodeHex()
        : doc.inviteCode;

    await ctx.db.patch(args.listId, {
      collaborative: true,
      inviteCode
    });
    return { collaborative: true, inviteCode };
  }
});

export const joinCollaborativeList = mutation({
  args: {
    listId: v.id("userLists"),
    inviteCode: v.string()
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to join this collaborative list.");
    }
    const cleanCode = sanitizeListInviteCode(args.inviteCode);
    if (!cleanCode) {
      throw new Error("Invalid or expired invite link.");
    }

    const doc = await ctx.db.get(args.listId);
    if (
      !doc ||
      doc.collaborative !== true ||
      typeof doc.inviteCode !== "string" ||
      !constantTimeStringEqual(doc.inviteCode, cleanCode)
    ) {
      throw new Error("Invalid or expired invite link.");
    }

    if (doc.userId === userId) {
      return { joined: true, alreadyOwner: true, listTitle: doc.title };
    }

    const existing = await ctx.db
      .query("listCollaborators")
      .withIndex("by_list_user", (q) =>
        q.eq("listId", args.listId).eq("userId", userId)
      )
      .unique();
    if (existing) {
      return { joined: true, alreadyMember: true, listTitle: doc.title };
    }

    const currentCollabs = await ctx.db
      .query("listCollaborators")
      .withIndex("by_listId", (q) => q.eq("listId", args.listId))
      .take(MAX_COLLABORATORS_PER_LIST + 1);
    if (currentCollabs.length >= MAX_COLLABORATORS_PER_LIST) {
      throw new Error(
        `This collaborative list is full (max ${MAX_COLLABORATORS_PER_LIST} co-editors).`
      );
    }

    const identity = await getServerAuthorIdentity(ctx, userId);
    await ctx.db.insert("listCollaborators", {
      listId: args.listId,
      userId,
      displayName: identity.displayName,
      handle: identity.handle,
      role: "editor",
      joinedAt: Date.now()
    });

    await notifyListCoEditors(
      ctx,
      doc,
      userId,
      `New co-editor on "${doc.title}"`,
      `${identity.displayName} (${identity.handle}) joined your collaborative list.`,
      `list-join-${doc._id}`
    );

    return { joined: true, listTitle: doc.title };
  }
});

export const removeListCollaborator = mutation({
  args: {
    listId: v.id("userLists"),
    collaboratorId: v.optional(v.id("listCollaborators")),
    handle: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to update collaborators.");
    }
    const doc = await ctx.db.get(args.listId);
    if (!doc) {
      return { removed: false };
    }

    const targetHandle = args.handle?.trim();
    if (!args.collaboratorId && !targetHandle) {
      const selfRow = await ctx.db
        .query("listCollaborators")
        .withIndex("by_list_user", (q) =>
          q.eq("listId", args.listId).eq("userId", userId)
        )
        .unique();
      if (!selfRow) return { removed: false };
      await ctx.db.delete(selfRow._id);
      return { removed: true };
    }

    if (doc.userId !== userId) {
      throw new Error("Only the list owner can remove co-editors.");
    }

    if (args.collaboratorId) {
      const target = await ctx.db.get(args.collaboratorId);
      if (!target || target.listId !== args.listId) {
        return { removed: false };
      }
      await ctx.db.delete(target._id);
      return { removed: true };
    }

    const normalizedTarget = targetHandle!.toLowerCase();
    const rows = await ctx.db
      .query("listCollaborators")
      .withIndex("by_listId", (q) => q.eq("listId", args.listId))
      .take(MAX_COLLABORATORS_PER_LIST);
    const matches = rows.filter(
      (r) => r.handle.toLowerCase() === normalizedTarget
    );
    if (matches.length === 0) return { removed: false };
    if (matches.length > 1) {
      throw new Error(
        "Multiple co-editors share this handle; specify collaboratorId to remove."
      );
    }
    await ctx.db.delete(matches[0]._id);
    return { removed: true };
  }
});

export const deleteUserList = mutation({
  args: { listId: v.id("userLists") },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to delete your custom lists.");
    }
    const doc = await ctx.db.get(args.listId);
    if (!doc || doc.userId !== userId) {
      throw new Error("You can only delete your own lists.");
    }

    const upvotes = await ctx.db
      .query("listUpvotes")
      .withIndex("by_list_user", (q) => q.eq("listId", args.listId))
      .take(500);
    for (const row of upvotes) {
      await ctx.db.delete(row._id);
    }

    const collabs = await ctx.db
      .query("listCollaborators")
      .withIndex("by_listId", (q) => q.eq("listId", args.listId))
      .take(100);
    for (const row of collabs) {
      await ctx.db.delete(row._id);
    }

    const spotVotes = await ctx.db
      .query("listSpotVotes")
      .withIndex("by_list", (q) => q.eq("listId", args.listId))
      .take(500);
    for (const row of spotVotes) {
      await ctx.db.delete(row._id);
    }

    const exportCountRow = await ctx.db
      .query("listExportCounts")
      .withIndex("by_listKey", (q) => q.eq("listKey", String(args.listId)))
      .unique();
    if (exportCountRow) {
      await ctx.db.delete(exportCountRow._id);
    }

    await ctx.db.delete(args.listId);
    return { deleted: true };
  }
});

export const toggleListUpvote = mutation({
  args: { listId: v.id("userLists") },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to upvote community lists.");
    const list = await ctx.db.get(args.listId);
    if (!list) {
      throw new Error("List not found");
    }
    if (!list.isPublic && list.userId !== userId) {
      const collabRow = await ctx.db
        .query("listCollaborators")
        .withIndex("by_list_user", (q) =>
          q.eq("listId", args.listId).eq("userId", userId)
        )
        .unique();
      if (!collabRow) {
        throw new Error("List not found");
      }
    }

    const existing = await ctx.db
      .query("listUpvotes")
      .withIndex("by_list_user", (q) =>
        q.eq("listId", args.listId).eq("userId", userId)
      )
      .unique();

    if (existing) {
      await ctx.db.delete(existing._id);
      await ctx.db.patch(args.listId, {
        upvoteCount: Math.max(0, list.upvoteCount - 1)
      });
      return { upvoted: false };
    }

    await ctx.db.insert("listUpvotes", {
      listId: args.listId,
      userId,
      createdAt: Date.now()
    });
    await ctx.db.patch(args.listId, {
      upvoteCount: list.upvoteCount + 1
    });
    return { upvoted: true };
  }
});

export const listExportStats = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("listExportCounts").take(200);
    const stats: Record<
      string,
      {
        exportCount: number;
        lastExportedAt: number;
        lastExportedLabel: string;
      }
    > = {};
    for (const row of rows) {
      if (!KNOWN_SEED_LIST_KEYS.has(row.listKey)) {
        const normalizedId = ctx.db.normalizeId("userLists", row.listKey);
        const doc = normalizedId ? await ctx.db.get(normalizedId) : null;
        if (!doc || doc.isPublic !== true) {
          continue;
        }
      }
      stats[row.listKey] = {
        exportCount: row.exportCount,
        lastExportedAt: row.lastExportedAt,
        lastExportedLabel: new Date(row.lastExportedAt).toLocaleDateString(
          "en-AU",
          {
            month: "short",
            day: "numeric"
          }
        )
      };
    }
    return stats;
  }
});

export const recordListExport = mutation({
  args: {
    listKey: v.string(),
    format: v.union(
      v.literal("kml"),
      v.literal("csv"),
      v.literal("google_maps_route"),
      v.literal("google_maps_links")
    ),
    clientSessionKey: v.optional(v.string())
  },
  returns: v.object({
    tracked: v.boolean(),
    throttled: v.boolean(),
    exportCount: v.number(),
    lastExportedAt: v.optional(v.number())
  }),
  handler: async (ctx, args) => {
    const authUserId = await getActiveAuthUserId(ctx);
    const listKey = cleanBoundedText(args.listKey, 80, "listKey", 1);
    const format = validateListExportFormat(args.format);

    let serverTitle: string;
    let serverSpotCount: number;
    let userListDoc = null;

    if (KNOWN_SEED_LIST_KEYS.has(listKey)) {
      const seed = KNOWN_SEED_LISTS[listKey];
      serverTitle = seed.title;
      serverSpotCount = seed.spotCount;
    } else {
      const normalizedId = ctx.db.normalizeId("userLists", listKey);
      const doc = normalizedId ? await ctx.db.get(normalizedId) : null;
      if (!doc) {
        throw new Error("List not found");
      }
      if (!doc.isPublic && doc.userId !== authUserId) {
        const collabRow = authUserId
          ? await ctx.db
              .query("listCollaborators")
              .withIndex("by_list_user", (q) =>
                q.eq("listId", doc._id).eq("userId", authUserId)
              )
              .unique()
          : null;
        if (!collabRow) {
          throw new Error("List not found");
        }
      }
      userListDoc = doc;
      serverTitle = doc.title;
      serverSpotCount = doc.venueIds.length + (doc.customPlaces?.length ?? 0);
    }

    const shouldPublishCount =
      KNOWN_SEED_LIST_KEYS.has(listKey) || userListDoc?.isPublic === true;
    const existingCountRow = shouldPublishCount
      ? await ctx.db
          .query("listExportCounts")
          .withIndex("by_listKey", (q) => q.eq("listKey", listKey))
          .unique()
      : null;
    const currentCount =
      existingCountRow?.exportCount ?? userListDoc?.exportCount ?? 0;
    const currentLast =
      existingCountRow?.lastExportedAt ?? userListDoc?.lastExportedAt;

    const now = Date.now();
    const hourAgo = now - 3600_000;
    const exporterKey = authUserId
      ? `user:${authUserId}`
      : `anon:${sanitizeClientExportKey(args.clientSessionKey)}`;

    if (authUserId) {
      const myRecent = await ctx.db
        .query("listExports")
        .withIndex("by_exporter_exportedAt", (q) =>
          q.eq("exporterKey", exporterKey).gt("exportedAt", hourAgo)
        )
        .take(31);
      if (myRecent.length >= 30) {
        return {
          tracked: false,
          throttled: true,
          exportCount: currentCount,
          ...(typeof currentLast === "number"
            ? { lastExportedAt: currentLast }
            : {})
        };
      }
    } else {
      const sessionRecent = await ctx.db
        .query("listExports")
        .withIndex("by_exporter_exportedAt", (q) =>
          q.eq("exporterKey", exporterKey).gt("exportedAt", hourAgo)
        )
        .take(16);
      if (sessionRecent.length >= 15) {
        return {
          tracked: false,
          throttled: true,
          exportCount: currentCount,
          ...(typeof currentLast === "number"
            ? { lastExportedAt: currentLast }
            : {})
        };
      }

      const listRecent = await ctx.db
        .query("listExports")
        .withIndex("by_listKey_exportedAt", (q) =>
          q.eq("listKey", listKey).gt("exportedAt", hourAgo)
        )
        .take(31);
      if (listRecent.length >= 30) {
        return {
          tracked: false,
          throttled: true,
          exportCount: currentCount,
          ...(typeof currentLast === "number"
            ? { lastExportedAt: currentLast }
            : {})
        };
      }

      const globalRecent = await ctx.db
        .query("listExports")
        .withIndex("by_exportedAt", (q) => q.gt("exportedAt", hourAgo))
        .take(121);
      if (globalRecent.length >= 120) {
        return {
          tracked: false,
          throttled: true,
          exportCount: currentCount,
          ...(typeof currentLast === "number"
            ? { lastExportedAt: currentLast }
            : {})
        };
      }
    }

    const nextCount = currentCount + 1;

    await ctx.db.insert("listExports", {
      listKey,
      listTitle: serverTitle,
      format,
      spotCount: serverSpotCount,
      ...(authUserId ? { exportedByUserId: authUserId } : {}),
      exporterKey,
      exportedAt: now
    });

    if (shouldPublishCount) {
      if (existingCountRow) {
        await ctx.db.patch(existingCountRow._id, {
          exportCount: nextCount,
          lastExportedAt: now
        });
      } else {
        await ctx.db.insert("listExportCounts", {
          listKey,
          exportCount: nextCount,
          lastExportedAt: now
        });
      }
    }

    if (userListDoc) {
      await ctx.db.patch(userListDoc._id, {
        exportCount: nextCount,
        lastExportedAt: now
      });
    }

    return {
      tracked: true,
      throttled: false,
      exportCount: nextCount,
      lastExportedAt: now
    };
  }
});

// Live crowdsourced wait-time check-ins (anonymized aggregate, zero user PII)
export const reportVenueWait = mutation({
  args: {
    venueId: v.string(),
    waitTier: waitTierValidator
  },
  returns: v.id("venueWaitReports"),
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to share live venue wait times.");
    }
    const venueId = validateReviewVenueId(args.venueId);
    const waitTier = validateWaitTier(args.waitTier);
    if (!waitTier) {
      throw new Error("Wait tier is required.");
    }
    const now = Date.now();
    const myRecent = await ctx.db
      .query("venueWaitReports")
      .withIndex("by_user_created", (q) =>
        q.eq("userId", userId).gt("createdAt", now - 3600_000)
      )
      .take(21);
    if (myRecent.length >= 20) {
      throw new Error("Wait report rate limit reached (max 20 per hour).");
    }

    const recentSame = await ctx.db
      .query("venueWaitReports")
      .withIndex("by_venue_created", (q) =>
        q.eq("venueId", venueId).gt("createdAt", now - 15 * 60_000)
      )
      .take(25);
    const mine = recentSame.find((r) => r.userId === userId);
    if (mine) {
      await ctx.db.patch(mine._id, { waitTier, createdAt: now });
      return mine._id;
    }

    return await ctx.db.insert("venueWaitReports", {
      userId,
      venueId,
      waitTier,
      createdAt: now
    });
  }
});

export const listLiveVenueWaits = query({
  args: {},
  returns: v.array(
    v.object({
      venueId: v.string(),
      dominantTier: waitTierValidator,
      label: v.string(),
      reportCount: v.number(),
      latestAt: v.number()
    })
  ),
  handler: async (ctx) => {
    const now = Date.now();
    const cutoff = now - 3 * 3600_000;
    const rows = await ctx.db
      .query("venueWaitReports")
      .withIndex("by_createdAt", (q) => q.gt("createdAt", cutoff))
      .order("desc")
      .take(300);

    const buckets = new Map<
      string,
      {
        scores: { no_wait: number; wait_15: number; wait_30_plus: number };
        latestByTier: { no_wait: number; wait_15: number; wait_30_plus: number };
        reportCount: number;
        latestAt: number;
      }
    >();

    for (const r of rows) {
      const ageMs = Math.max(0, now - r.createdAt);
      const weight = Math.max(0.25, 1 - ageMs / (3 * 3600_000));
      const acc = buckets.get(r.venueId) ?? {
        scores: { no_wait: 0, wait_15: 0, wait_30_plus: 0 },
        latestByTier: { no_wait: 0, wait_15: 0, wait_30_plus: 0 },
        reportCount: 0,
        latestAt: 0
      };
      acc.scores[r.waitTier] += weight;
      if (r.createdAt > acc.latestByTier[r.waitTier]) {
        acc.latestByTier[r.waitTier] = r.createdAt;
      }
      acc.reportCount += 1;
      if (r.createdAt > acc.latestAt) acc.latestAt = r.createdAt;
      buckets.set(r.venueId, acc);
    }

    const tiers = ["no_wait", "wait_15", "wait_30_plus"] as const;
    const labels: Record<(typeof tiers)[number], string> = {
      no_wait: "Walk-in",
      wait_15: "~15m wait",
      wait_30_plus: "30m+ wait"
    };

    const out = [];
    for (const [venueId, acc] of buckets.entries()) {
      let dominantTier: (typeof tiers)[number] = "no_wait";
      let bestScore = -1;
      let bestLatest = -1;
      for (const t of tiers) {
        const s = acc.scores[t];
        const lat = acc.latestByTier[t];
        if (s > bestScore || (Math.abs(s - bestScore) < 1e-6 && lat > bestLatest)) {
          bestScore = s;
          bestLatest = lat;
          dominantTier = t;
        }
      }
      out.push({
        venueId,
        dominantTier,
        label: labels[dominantTier],
        reportCount: acc.reportCount,
        latestAt: acc.latestAt
      });
    }
    return out;
  }
});
