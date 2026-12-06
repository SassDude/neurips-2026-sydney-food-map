import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

const socialsValidator = v.object({
  affiliation: v.optional(v.string()),
  xHandle: v.optional(v.string()),
  scholarUrl: v.optional(v.string()),
  githubUrl: v.optional(v.string()),
  linkedinUrl: v.optional(v.string()),
  websiteUrl: v.optional(v.string())
});

export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user) return null;
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    const email = typeof user.email === "string" ? user.email : "";
    const name =
      profile?.displayName?.trim() ||
      (typeof user.name === "string" && user.name.trim()
        ? user.name.trim()
        : email.split("@")[0] || "Member");
    const socials = profile
      ? {
          affiliation: profile.affiliation,
          xHandle: profile.xHandle,
          scholarUrl: profile.scholarUrl,
          githubUrl: profile.githubUrl,
          linkedinUrl: profile.linkedinUrl,
          websiteUrl: profile.websiteUrl
        }
      : undefined;
    return {
      id: userId,
      email,
      displayName: name,
      handle: `@${name.toLowerCase().replace(/[^a-z0-9]/g, "") || "member"}`,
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
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to save your profile links across devices.");
    }
    const existing = await ctx.db
      .query("userProfiles")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();

    const payload = {
      displayName: args.displayName?.trim() || existing?.displayName,
      affiliation: args.socials.affiliation,
      xHandle: args.socials.xHandle,
      scholarUrl: args.socials.scholarUrl,
      githubUrl: args.socials.githubUrl,
      linkedinUrl: args.socials.linkedinUrl,
      websiteUrl: args.socials.websiteUrl,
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
      imageUrl: s.imageUrl,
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
    authorName: v.string(),
    authorHandle: v.string()
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to drop a live IRL Snapshot.");
    return await ctx.db.insert("snapshots", {
      userId,
      ...args,
      createdAt: Date.now()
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
      socials: d.socials,
      neuripsTrack: "Live Drop",
      createdAt: d.createdAt
    }));
  }
});

export const joinTableDrop = mutation({
  args: {
    displayName: v.string(),
    handle: v.string(),
    area: v.string(),
    lookingFor: v.string(),
    preferredCuisines: v.array(v.string()),
    timeWindow: v.string(),
    groupSize: v.number(),
    budgetTier: v.union(v.literal("$"), v.literal("$$"), v.literal("$$$")),
    dietary: v.string(),
    firstTableOptIn: v.boolean(),
    vibeNote: v.string(),
    socials: v.optional(socialsValidator)
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    return await ctx.db.insert("tableDrops", {
      userId: userId ?? undefined,
      ...args,
      createdAt: Date.now()
    });
  }
});

export const leaveTableDrop = mutation({
  args: { dropId: v.id("tableDrops") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const existing = await ctx.db.get(args.dropId);
    if (!existing) return { deleted: false };
    if (existing.userId && existing.userId !== userId) {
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
    const now = Date.now();
    const existing = await ctx.db
      .query("tableMatches")
      .withIndex("by_matchKey", (q) => q.eq("matchKey", args.matchKey))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        timeWindow: args.timeWindow,
        venueId: args.venueId,
        captainHandle: args.captainHandle,
        bookingStatus: args.bookingStatus,
        bookingNote: args.bookingNote,
        revealedEarly: args.revealedEarly,
        confirmations: args.confirmations,
        messages: args.messages.slice(-50),
        updatedAt: now
      });
      return existing._id;
    }

    return await ctx.db.insert("tableMatches", {
      matchKey: args.matchKey,
      timeWindow: args.timeWindow,
      venueId: args.venueId,
      captainHandle: args.captainHandle,
      bookingStatus: args.bookingStatus,
      bookingNote: args.bookingNote,
      revealedEarly: args.revealedEarly,
      confirmations: args.confirmations,
      messages: args.messages.slice(-50),
      updatedAt: now
    });
  }
});

export const listVenueMedia = query({
  args: { venueId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("venueMedia")
      .withIndex("by_venueId", (q) => q.eq("venueId", args.venueId))
      .collect();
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
    url: v.string(),
    embedUrl: v.string(),
    author: v.string(),
    caption: v.string(),
    thumbnailUrl: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const existing = await ctx.db
      .query("venueMedia")
      .withIndex("by_venue_external", (q) =>
        q.eq("venueId", args.venueId).eq("externalId", args.externalId)
      )
      .unique();
    if (existing) return existing._id;
    return await ctx.db.insert("venueMedia", {
      ...args,
      addedByUserId: userId ?? undefined,
      createdAt: Date.now()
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
    return await ctx.db.insert("restaurantClaims", {
      ...args,
      couponCode: args.couponCode.toUpperCase(),
      status: "pending",
      createdAt: Date.now()
    });
  }
});

// Tried Places Passport
export const listMyTried = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("triedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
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
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to sync Tried places across devices.");
    const existing = await ctx.db
      .query("triedPlaces")
      .withIndex("by_user_venue", (q) =>
        q.eq("userId", userId).eq("venueId", args.venueId)
      )
      .unique();
    if (args.remove) {
      if (existing) await ctx.db.delete(existing._id);
      return { removed: true };
    }
    if (existing) {
      await ctx.db.patch(existing._id, {
        rating: args.rating,
        note: args.note,
        triedAt: Date.now()
      });
      return { updated: true };
    }
    await ctx.db.insert("triedPlaces", {
      userId,
      venueId: args.venueId,
      rating: args.rating,
      note: args.note,
      triedAt: Date.now()
    });
    return { created: true };
  }
});

// Custom Public / Private Lists + Community Upvoting
export const listCustomLists = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    const all = await ctx.db
      .query("userLists")
      .withIndex("by_createdAt")
      .order("desc")
      .take(80);
    const visible = all.filter(
      (l) => l.isPublic || (userId && l.userId === userId)
    );
    const myVotes = userId
      ? await ctx.db
          .query("listUpvotes")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .collect()
      : [];
    const votedSet = new Set(myVotes.map((v) => v.listId));

    return visible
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
    authorName: v.string(),
    authorHandle: v.string(),
    venueIds: v.array(v.string()),
    isPublic: v.boolean()
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    return await ctx.db.insert("userLists", {
      userId: userId ?? undefined,
      ...args,
      upvoteCount: 1,
      createdAt: Date.now()
    });
  }
});

export const toggleListUpvote = mutation({
  args: { listId: v.id("userLists") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Sign in to upvote community lists.");
    const list = await ctx.db.get(args.listId);
    if (!list) throw new Error("List not found");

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
