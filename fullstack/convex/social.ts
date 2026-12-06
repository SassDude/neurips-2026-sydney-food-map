import { getAuthSessionId } from "@convex-dev/auth/server";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getActiveAuthUserId, getServerAuthorIdentity } from "./authHelpers";
import {
  buildCanonicalVenueMedia,
  CLAIMABLE_VENUE_IDS,
  cleanBoundedText,
  isValidSnapshotImageUrl,
  KNOWN_SEED_LISTS,
  KNOWN_SEED_LIST_KEYS,
  sanitizeClientExportKey,
  sanitizeListPlaceSourceUrl,
  validateCustomPlaces,
  validateEmail,
  validateListAttachedVideos,
  validateListExportFormat,
  validateSnapshotImageUrl,
  validateVenueIds
} from "./validation";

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

// Tried Places Passport
export const listMyTried = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("triedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(200);
    return rows.map((r) => ({
      venueId: r.venueId,
      rating: r.rating,
      note: r.note,
      triedAtLabel: new Date(r.triedAt).toLocaleDateString("en-AU", {
        month: "short",
        day: "numeric"
      })
    }));
  }
});

export const upsertTried = mutation({
  args: {
    venueId: v.string(),
    rating: v.number(),
    note: v.string(),
    remove: v.optional(v.boolean())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to sync Tried places across devices.");

    const venueId = cleanBoundedText(args.venueId, 80, "venueId");
    const existing = await ctx.db
      .query("triedPlaces")
      .withIndex("by_user_venue", (q) =>
        q.eq("userId", userId).eq("venueId", venueId)
      )
      .unique();
    if (args.remove) {
      if (existing) await ctx.db.delete(existing._id);
      return { removed: true };
    }

    const rating = Number.isInteger(args.rating)
      ? Math.max(1, Math.min(5, args.rating))
      : 5;
    const note = args.note ? cleanBoundedText(args.note, 280, "note", 0) : "";

    if (existing) {
      await ctx.db.patch(existing._id, {
        rating,
        note,
        triedAt: Date.now()
      });
      return { updated: true };
    }
    await ctx.db.insert("triedPlaces", {
      userId,
      venueId,
      rating,
      note,
      triedAt: Date.now()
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
      .map((l) => {
        const cleanedCustomPlaces = sanitizeStoredCustomPlaces(l.customPlaces);
        const cleanedAttachedVideos = sanitizeStoredAttachedVideos(
          l.attachedVideos
        );
        return {
          id: l._id,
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
          isOwner: Boolean(userId && l.userId === userId),
          upvotes: l.upvoteCount,
          upvotedByMe: votedSet.has(l._id),
          exportCount: l.exportCount ?? 0,
          ...(typeof l.lastExportedAt === "number"
            ? {
                lastExportedAt: l.lastExportedAt,
                lastExportedLabel: new Date(
                  l.lastExportedAt
                ).toLocaleDateString("en-AU", {
                  month: "short",
                  day: "numeric"
                })
              }
            : {}),
          createdAt: l.createdAt,
          createdAtLabel: new Date(l.createdAt).toLocaleDateString("en-AU", {
            month: "short",
            day: "numeric"
          })
        };
      })
      .sort((a, b) => b.upvotes - a.upvotes);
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

    return {
      id: doc._id,
      title: doc.title,
      description: doc.description,
      authorName: doc.authorName,
      authorHandle: doc.authorHandle,
      venueIds: doc.venueIds,
      customPlaces: cleanedCustomPlaces,
      attachedVideos: cleanedAttachedVideos,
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

export const createUserList = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    authorName: v.optional(v.string()),
    authorHandle: v.optional(v.string()),
    venueIds: v.array(v.string()),
    customPlaces: v.optional(
      v.array(
        v.object({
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
        })
      )
    ),
    attachedVideos: v.optional(
      v.array(
        v.object({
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
        })
      )
    ),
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

    return await ctx.db.insert("userLists", {
      userId,
      authorName: identity.displayName,
      authorHandle: identity.handle,
      title,
      description,
      venueIds,
      ...(customPlaces.length > 0 ? { customPlaces } : {}),
      ...(attachedVideos.length > 0 ? { attachedVideos } : {}),
      isPublic: Boolean(args.isPublic),
      upvoteCount: 1,
      createdAt: Date.now()
    });
  }
});

export const updateUserList = mutation({
  args: {
    listId: v.id("userLists"),
    title: v.string(),
    description: v.string(),
    venueIds: v.array(v.string()),
    customPlaces: v.optional(
      v.array(
        v.object({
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
        })
      )
    ),
    attachedVideos: v.optional(
      v.array(
        v.object({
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
        })
      )
    ),
    isPublic: v.boolean()
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to edit your custom lists.");
    }
    const doc = await ctx.db.get(args.listId);
    if (!doc || doc.userId !== userId) {
      throw new Error("You can only edit your own lists.");
    }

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

    await ctx.db.patch(args.listId, {
      title,
      description,
      venueIds,
      customPlaces: customPlaces.length > 0 ? customPlaces : undefined,
      attachedVideos: attachedVideos.length > 0 ? attachedVideos : undefined,
      isPublic: Boolean(args.isPublic)
    });
    return args.listId;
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
      if (!doc || (!doc.isPublic && doc.userId !== authUserId)) {
        throw new Error("List not found");
      }
      userListDoc = doc;
      serverTitle = doc.title;
      serverSpotCount = doc.venueIds.length + (doc.customPlaces?.length ?? 0);
    }

    const existingCountRow = await ctx.db
      .query("listExportCounts")
      .withIndex("by_listKey", (q) => q.eq("listKey", listKey))
      .unique();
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
