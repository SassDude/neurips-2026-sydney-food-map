import { getAuthSessionId } from "@convex-dev/auth/server";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getActiveAuthUserId, getServerAuthorIdentity } from "./authHelpers";
import {
  buildCanonicalVenueMedia,
  CLAIMABLE_VENUE_IDS,
  cleanBoundedText,
  computeNextTableMatchState,
  isValidSnapshotImageUrl,
  sanitizeProfileSocials,
  validateEmail,
  validateResearchTrack,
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

    const cleanTrack = validateResearchTrack(
      args.researchTrack || args.socials?.researchTrack || profile?.researchTrack
    );
    const cleanSocials = sanitizeProfileSocials({
      ...args.socials,
      researchTrack: cleanTrack
    });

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

    if (existing) {
      await ctx.db.patch(existing._id, payload);
      return existing._id;
    }

    return await ctx.db.insert("tableDrops", payload);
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
    const rows = await ctx.db.query("tableMatches").take(80);
    return rows.map((row) => ({
      matchKey: row.matchKey,
      timeWindow: row.timeWindow,
      venueId: row.venueId,
      captainHandle: row.captainHandle,
      bookingStatus: row.bookingStatus,
      bookingNote: row.bookingNote,
      revealedEarly: row.revealedEarly,
      confirmations: row.confirmations,
      messages: row.messages,
      updatedAt: row.updatedAt
    }));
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
      .take(500);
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
      rating,
      note,
      triedAt: Date.now()
    });
    return { created: true };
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
        createdAtLabel: new Date(l.createdAt).toLocaleDateString("en-AU", {
          month: "short",
          day: "numeric"
        })
      }))
      .sort((a, b) => b.upvotes - a.upvotes);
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
