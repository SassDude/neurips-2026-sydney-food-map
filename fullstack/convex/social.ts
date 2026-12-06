import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user) return null;
    const email = typeof user.email === "string" ? user.email : "";
    const name =
      typeof user.name === "string" && user.name.trim()
        ? user.name.trim()
        : email.split("@")[0] || "Member";
    return {
      id: userId,
      email,
      displayName: name,
      handle: `@${name.toLowerCase().replace(/[^a-z0-9]/g, "") || "member"}`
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
      neuripsTrack: "Live Drop"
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
    vibeNote: v.string()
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
