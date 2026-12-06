import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getActiveAuthUserId } from "./authHelpers";
import { cleanBoundedText } from "./validation";

export const listMine = query({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("savedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(500);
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
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }

    const venueId = cleanBoundedText(args.venueId, 80, "venueId", 1);

    const existing = await ctx.db
      .query("savedPlaces")
      .withIndex("by_user_venue", (q) =>
        q.eq("userId", userId).eq("venueId", venueId)
      )
      .unique();

    if (existing) {
      await ctx.db.delete(existing._id);
      return { saved: false, venueId };
    }

    const myExisting = await ctx.db
      .query("savedPlaces")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(501);
    if (myExisting.length >= 500) {
      throw new Error("Saved places limit reached (500 spots).");
    }

    let safeSourceLink: string | undefined = undefined;
    if (args.sourceLink) {
      try {
        const parsed = new URL(args.sourceLink.trim());
        if (parsed.protocol === "https:") {
          safeSourceLink = parsed.toString().slice(0, 300);
        }
      } catch {
        safeSourceLink = undefined;
      }
    }

    await ctx.db.insert("savedPlaces", {
      userId,
      venueId,
      folder: args.folder
        ? cleanBoundedText(args.folder, 60, "folder", 1)
        : "Want to Try",
      note: args.note ? cleanBoundedText(args.note, 280, "note", 1) : undefined,
      sourceLink: safeSourceLink,
      createdAt: Date.now()
    });
    return { saved: true, venueId };
  }
});
