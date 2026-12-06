import { getAuthSessionId } from "@convex-dev/auth/server";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getActiveAuthUserId, getServerAuthorIdentity } from "./authHelpers";
import {
  buildCanonicalVenueMedia,
  CLAIMABLE_VENUE_IDS,
  cleanBoundedText,
  isValidSnapshotImageUrl,
  validateCompanions,
  validateDishes,
  validateDistanceMeters,
  validateEmail,
  validatePushSubscription,
  validateReviewPhotoMetadata,
  validateReviewRating,
  validateReviewVenueId,
  validateSnapshotImageUrl,
  validateVenueIds,
  validateWaitTier
} from "./validation";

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
  v.literal("converted_intent")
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
    const sessionId = await getAuthSessionId(ctx);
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
    return { revoked: Boolean(session) };
  }
});

export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user) return null;
    const email = typeof user.email === "string" ? user.email : "";
    const identity = await getServerAuthorIdentity(ctx, userId);
    return {
      id: userId,
      email,
      displayName: identity.displayName,
      handle: identity.handle
    };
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
    const rows = await ctx.db
      .query("tableDrops")
      .withIndex("by_createdAt")
      .order("desc")
      .take(60);
    return rows.map((d) => ({
      id: d._id,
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
      neuripsTrack: "Live Drop"
    }));
  }
});

export const joinTableDrop = mutation({
  args: {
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
    vibeNote: v.string()
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to publish a live NeurIPS Table Drop.");
    }
    const identity = await getServerAuthorIdentity(ctx, userId);

    if (!Number.isInteger(args.groupSize) || args.groupSize < 2 || args.groupSize > 12) {
      throw new Error("Group size must be an integer between 2 and 12.");
    }

    const preferredCuisines = args.preferredCuisines
      .slice(0, 8)
      .map((c) => cleanBoundedText(c, 40, "cuisine", 1));

    const payload = {
      userId,
      displayName: identity.displayName,
      handle: identity.handle,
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
      createdAt: Date.now()
    };

    const existing = await ctx.db
      .query("tableDrops")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, payload);
      return existing._id;
    }

    return await ctx.db.insert("tableDrops", payload);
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
    couponCode: v.string()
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
    if (!CLAIMABLE_VENUE_IDS.has(venueId)) {
      throw new Error("Please select a valid Sydney atlas venue.");
    }

    const ownerEmail = validateEmail(args.ownerEmail);
    const contactName = cleanBoundedText(args.contactName, 80, "contactName");
    const couponTitle = cleanBoundedText(args.couponTitle, 120, "couponTitle");
    const couponCode = cleanBoundedText(args.couponCode, 32, "couponCode").toUpperCase();

    const existingEmailClaim = await ctx.db
      .query("restaurantClaims")
      .withIndex("by_venue_email", (q) =>
        q.eq("venueId", venueId).eq("ownerEmail", ownerEmail)
      )
      .collect();
    for (const row of existingEmailClaim) {
      if (row.submittedByUserId === userId) {
        if (row.status === "pending") {
          await ctx.db.patch(row._id, {
            contactName,
            couponTitle,
            couponCode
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
        await ctx.db.patch(myVenueClaim._id, {
          ownerEmail,
          contactName,
          couponTitle,
          couponCode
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
      ownerEmail,
      contactName,
      couponTitle,
      couponCode,
      submittedByUserId: userId,
      status: "pending",
      createdAt: Date.now()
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
      .take(250);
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

    const myReviews = await ctx.db
      .query("triedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(251);
    if (myReviews.length >= 250) {
      throw new Error("Review limit reached (250 places per account).");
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

// Custom Public / Private Lists + Community Upvoting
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

    const mergedById = new Map<string, (typeof publicRows)[number]>();
    for (const row of publicRows) mergedById.set(row._id, row);
    for (const row of myRows) mergedById.set(row._id, row);

    const myVotes = userId
      ? await ctx.db
          .query("listUpvotes")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .take(200)
      : [];
    const votedSet = new Set(myVotes.map((v) => v.listId));

    return Array.from(mergedById.values())
      .map((l) => ({
        id: l._id,
        title: l.title,
        description: l.description,
        authorName: l.authorName,
        authorHandle: l.authorHandle,
        venueIds: l.venueIds,
        isPublic: l.isPublic,
        upvotes: l.upvoteCount,
        upvotedByMe: votedSet.has(l._id),
        isOwner: Boolean(userId && l.userId === userId),
        createdAtLabel: new Date(l.createdAt).toLocaleDateString("en-AU", {
          month: "short",
          day: "numeric"
        })
      }))
      .sort((a, b) => b.upvotes - a.upvotes);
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
    title: v.string(),
    description: v.string(),
    authorName: v.optional(v.string()),
    authorHandle: v.optional(v.string()),
    venueIds: v.array(v.string()),
    isPublic: v.boolean()
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to publish or save custom live lists.");
    }
    const identity = await getServerAuthorIdentity(ctx, userId);

    const title = cleanBoundedText(args.title, 80, "List title");
    const description = args.description
      ? cleanBoundedText(args.description, 280, "List description", 0)
      : "";
    const venueIds = validateVenueIds(args.venueIds, 100);

    const existingMine = await ctx.db
      .query("userLists")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(26);
    if (existingMine.length >= 25) {
      throw new Error("Custom list limit reached (25 lists per account).");
    }

    return await ctx.db.insert("userLists", {
      userId,
      authorName: identity.displayName,
      authorHandle: identity.handle,
      title,
      description,
      venueIds,
      isPublic: Boolean(args.isPublic),
      upvoteCount: 1,
      createdAt: Date.now()
    });
  }
});

export const toggleListUpvote = mutation({
  args: { listId: v.id("userLists") },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to upvote community lists.");
    const list = await ctx.db.get(args.listId);
    if (!list || (!list.isPublic && list.userId !== userId)) {
      throw new Error("List not found");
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

// Opt-in Web Push notification subscription registration
export const savePushSubscription = mutation({
  args: {
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    userAgentLabel: v.optional(v.string())
  },
  returns: v.id("pushSubscriptions"),
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to register a push notification device.");
    }
    const clean = validatePushSubscription({
      endpoint: args.endpoint,
      p256dh: args.p256dh,
      auth: args.auth
    });
    const ua = args.userAgentLabel
      ? cleanBoundedText(args.userAgentLabel, 80, "Device label", 0)
      : undefined;
    const now = Date.now();

    const byEndpoint = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", clean.endpoint))
      .unique();
    if (byEndpoint) {
      if (byEndpoint.userId !== userId) {
        throw new Error("Push endpoint is registered to another account.");
      }
      await ctx.db.patch(byEndpoint._id, {
        p256dh: clean.p256dh,
        auth: clean.auth,
        ...(ua ? { userAgentLabel: ua } : {}),
        updatedAt: now
      });
      return byEndpoint._id;
    }

    const mine = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(6);
    if (mine.length >= 5) {
      throw new Error("Device limit reached (up to 5 push devices per account).");
    }

    return await ctx.db.insert("pushSubscriptions", {
      userId,
      endpoint: clean.endpoint,
      p256dh: clean.p256dh,
      auth: clean.auth,
      ...(ua ? { userAgentLabel: ua } : {}),
      createdAt: now,
      updatedAt: now
    });
  }
});

export const removePushSubscription = mutation({
  args: {
    endpoint: v.optional(v.string())
  },
  returns: v.object({ removed: v.number() }),
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      return { removed: 0 };
    }
    const mine = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(10);
    let removed = 0;
    for (const sub of mine) {
      if (!args.endpoint || sub.endpoint === args.endpoint.trim()) {
        await ctx.db.delete(sub._id);
        removed += 1;
      }
    }
    return { removed };
  }
});
