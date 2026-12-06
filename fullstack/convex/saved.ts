import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const listMine = query({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("savedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
    return rows.map((r) => r.venueId);
  }
});

export const toggle = mutation({
  args: {
    venueId: v.string(),
    folder: v.optional(v.string()),
    note: v.optional(v.string()),
    sourceLink: v.optional(v.string())
  },
  returns: v.object({ saved: v.boolean(), venueId: v.string() }),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }

    const existing = await ctx.db
      .query("savedPlaces")
      .withIndex("by_user_venue", (q) =>
        q.eq("userId", userId).eq("venueId", args.venueId)
      )
      .unique();

    if (existing) {
      await ctx.db.delete(existing._id);
      return { saved: false, venueId: args.venueId };
    }

    await ctx.db.insert("savedPlaces", {
      userId,
      venueId: args.venueId,
      folder: args.folder || "Want to Try",
      note: args.note,
      sourceLink: args.sourceLink,
      createdAt: Date.now()
    });
    return { saved: true, venueId: args.venueId };
  }
});
