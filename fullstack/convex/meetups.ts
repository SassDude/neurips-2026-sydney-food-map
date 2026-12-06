import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const listLive = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    const meetups = await ctx.db
      .query("meetups")
      .withIndex("by_startsAt")
      .order("asc")
      .take(100);

    const allRsvps = await ctx.db.query("meetupRsvps").collect();
    const countsByKey: Record<string, { going: number; interested: number }> = {};
    const myRsvps: Record<string, "going" | "interested"> = {};

    for (const r of allRsvps) {
      if (!countsByKey[r.meetupKey]) {
        countsByKey[r.meetupKey] = { going: 0, interested: 0 };
      }
      if (r.status === "going") countsByKey[r.meetupKey].going += 1;
      if (r.status === "interested") countsByKey[r.meetupKey].interested += 1;
      if (userId && r.userId === userId) {
        myRsvps[r.meetupKey] = r.status;
      }
    }

    return {
      meetups: meetups.map((m) => ({
        id: m._id,
        title: m.title,
        venueId: m.venueId,
        venueName: m.venueName,
        neighborhood: m.neighborhood,
        startsAtIso: m.startsAtIso,
        dateGroup: m.dateGroup,
        timeLabel: m.timeLabel,
        hostName: m.hostName,
        seatsTotal: m.seatsTotal,
        rsvpCount: countsByKey[m._id]?.going ?? 1,
        interestedCount: countsByKey[m._id]?.interested ?? 0,
        bookingMode: m.bookingMode,
        dealNote: m.dealNote,
        externalUrl: m.externalUrl,
        sourceLabel: m.sourceLabel,
        description: m.description,
        isOfficialSideEvent: m.isOfficialSideEvent,
        attendeeHandles: [] as string[]
      })),
      countsByKey,
      myRsvps
    };
  }
});

export const create = mutation({
  args: {
    title: v.string(),
    venueId: v.optional(v.string()),
    venueName: v.string(),
    neighborhood: v.string(),
    startsAtIso: v.string(),
    dateGroup: v.string(),
    timeLabel: v.string(),
    seatsTotal: v.number(),
    bookingMode: v.union(
      v.literal("standard"),
      v.literal("host_first_table"),
      v.literal("host_eatclub")
    ),
    dealNote: v.optional(v.string()),
    description: v.string(),
    hostName: v.string()
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to publish a live multi-user table.");
    }

    const sourceLabel =
      args.bookingMode === "host_first_table"
        ? "Host First Table · 50% Off"
        : args.bookingMode === "host_eatclub"
          ? "Host EatClub Table"
          : "Community Table";

    const meetupId = await ctx.db.insert("meetups", {
      hostUserId: userId,
      hostName: args.hostName,
      venueId: args.venueId,
      venueName: args.venueName,
      neighborhood: args.neighborhood,
      title: args.title,
      description: args.description,
      startsAtIso: args.startsAtIso,
      dateGroup: args.dateGroup,
      timeLabel: args.timeLabel,
      seatsTotal: args.seatsTotal,
      bookingMode: args.bookingMode,
      dealNote: args.dealNote,
      sourceLabel,
      isOfficialSideEvent: false,
      createdAt: Date.now()
    });

    await ctx.db.insert("meetupRsvps", {
      meetupKey: meetupId,
      userId,
      status: "going",
      updatedAt: Date.now()
    });

    return meetupId;
  }
});

export const toggleRsvp = mutation({
  args: {
    meetupKey: v.string(),
    status: v.union(v.literal("going"), v.literal("interested"))
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to RSVP live across devices.");
    }

    const existing = await ctx.db
      .query("meetupRsvps")
      .withIndex("by_meetup_user", (q) =>
        q.eq("meetupKey", args.meetupKey).eq("userId", userId)
      )
      .unique();

    if (existing) {
      if (existing.status === args.status) {
        await ctx.db.delete(existing._id);
        return { status: null };
      }
      await ctx.db.patch(existing._id, {
        status: args.status,
        updatedAt: Date.now()
      });
      return { status: args.status };
    }

    await ctx.db.insert("meetupRsvps", {
      meetupKey: args.meetupKey,
      userId,
      status: args.status,
      updatedAt: Date.now()
    });
    return { status: args.status };
  }
});
