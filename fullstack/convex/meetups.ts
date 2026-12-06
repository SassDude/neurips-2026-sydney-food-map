import {
  internalMutation,
  mutation,
  query,
  type MutationCtx
} from "./_generated/server";
import { v } from "convex/values";
import { getActiveAuthUserId, getServerAuthorIdentity } from "./authHelpers";
import {
  KNOWN_STATIC_MEETUP_KEYS,
  STATIC_MEETUP_CAPACITIES,
  cleanBoundedText,
  validateSeatsTotal,
  validateStartsAtIso
} from "./validation";

async function computeExactMeetupCounts(ctx: MutationCtx, meetupKey: string) {
  const [goingRows, interestedRows] = await Promise.all([
    ctx.db
      .query("meetupRsvps")
      .withIndex("by_meetup_status", (q) =>
        q.eq("meetupKey", meetupKey).eq("status", "going")
      )
      .collect(),
    ctx.db
      .query("meetupRsvps")
      .withIndex("by_meetup_status", (q) =>
        q.eq("meetupKey", meetupKey).eq("status", "interested")
      )
      .collect()
  ]);
  return {
    goingCount: goingRows.length,
    interestedCount: interestedRows.length
  };
}

async function getOrInitMeetupCounts(ctx: MutationCtx, meetupKey: string) {
  const existing = await ctx.db
    .query("meetupCounts")
    .withIndex("by_meetupKey", (q) => q.eq("meetupKey", meetupKey))
    .first();
  if (existing) return existing;

  const exact = await computeExactMeetupCounts(ctx, meetupKey);
  const now = Date.now();
  const id = await ctx.db.insert("meetupCounts", {
    meetupKey,
    goingCount: exact.goingCount,
    interestedCount: exact.interestedCount,
    updatedAt: now
  });
  return {
    _id: id,
    meetupKey,
    goingCount: exact.goingCount,
    interestedCount: exact.interestedCount,
    updatedAt: now
  };
}

export const backfillMeetupCounts = internalMutation({
  args: {},
  handler: async (ctx) => {
    const liveMeetups = await ctx.db.query("meetups").collect();
    const keys = new Set<string>([
      ...KNOWN_STATIC_MEETUP_KEYS,
      ...liveMeetups.map((m) => String(m._id))
    ]);
    let updated = 0;
    const now = Date.now();
    for (const key of keys) {
      const exact = await computeExactMeetupCounts(ctx, key);
      const existing = await ctx.db
        .query("meetupCounts")
        .withIndex("by_meetupKey", (q) => q.eq("meetupKey", key))
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, {
          goingCount: exact.goingCount,
          interestedCount: exact.interestedCount,
          updatedAt: now
        });
      } else {
        await ctx.db.insert("meetupCounts", {
          meetupKey: key,
          goingCount: exact.goingCount,
          interestedCount: exact.interestedCount,
          updatedAt: now
        });
      }
      updated += 1;
    }
    return updated;
  }
});

export const listLive = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    const minIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const meetups = await ctx.db
      .query("meetups")
      .withIndex("by_startsAt", (q) => q.gte("startsAtIso", minIso))
      .order("asc")
      .take(100);

    const activeKeys = new Set<string>([
      ...KNOWN_STATIC_MEETUP_KEYS,
      ...meetups.map((m) => String(m._id))
    ]);

    const countsByKey: Record<string, { going: number; interested: number }> = {};
    for (const key of activeKeys) {
      const counter = await ctx.db
        .query("meetupCounts")
        .withIndex("by_meetupKey", (q) => q.eq("meetupKey", key))
        .first();
      let going = counter ? counter.goingCount : 0;
      let interested = counter ? counter.interestedCount : 0;
      if (!counter) {
        const [goingRows, interestedRows] = await Promise.all([
          ctx.db
            .query("meetupRsvps")
            .withIndex("by_meetup_status", (q) =>
              q.eq("meetupKey", key).eq("status", "going")
            )
            .take(200),
          ctx.db
            .query("meetupRsvps")
            .withIndex("by_meetup_status", (q) =>
              q.eq("meetupKey", key).eq("status", "interested")
            )
            .take(500)
        ]);
        going = goingRows.length;
        interested = interestedRows.length;
      }
      if (going > 0 || interested > 0) {
        countsByKey[key] = { going, interested };
      }
    }

    const myRsvps: Record<string, "going" | "interested"> = {};
    if (userId) {
      const myRows = await ctx.db
        .query("meetupRsvps")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .take(200);
      for (const r of myRows) {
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
        rsvpCount: countsByKey[m._id]?.going ?? 0,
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
    hostName: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to publish a live multi-user table.");
    }
    const identity = await getServerAuthorIdentity(ctx, userId);

    const existingHosted = await ctx.db
      .query("meetups")
      .withIndex("by_hostUserId", (q) => q.eq("hostUserId", userId))
      .take(16);
    if (existingHosted.length >= 15) {
      throw new Error("You have reached the limit of 15 hosted meetups.");
    }

    const startsAtIso = validateStartsAtIso(args.startsAtIso);
    const seatsTotal = validateSeatsTotal(args.seatsTotal);
    const title = cleanBoundedText(args.title, 100, "Title");
    const venueName = cleanBoundedText(args.venueName, 120, "Venue name");
    const neighborhood = cleanBoundedText(args.neighborhood, 80, "Neighborhood");
    const dateGroup = cleanBoundedText(args.dateGroup, 40, "Date group");
    const timeLabel = cleanBoundedText(args.timeLabel, 40, "Time label");
    const description = args.description
      ? cleanBoundedText(args.description, 400, "Description", 0)
      : "";
    const dealNote = args.dealNote
      ? cleanBoundedText(args.dealNote, 120, "Deal note", 0)
      : undefined;
    const venueId = args.venueId
      ? cleanBoundedText(args.venueId, 80, "venueId", 1)
      : undefined;

    const sourceLabel =
      args.bookingMode === "host_first_table"
        ? "Host First Table · 50% Off"
        : args.bookingMode === "host_eatclub"
          ? "Host EatClub Table"
          : "Community Table";

    const now = Date.now();
    const meetupId = await ctx.db.insert("meetups", {
      hostUserId: userId,
      hostName: identity.displayName,
      venueId,
      venueName,
      neighborhood,
      title,
      description,
      startsAtIso,
      dateGroup,
      timeLabel,
      seatsTotal,
      bookingMode: args.bookingMode,
      dealNote,
      sourceLabel,
      isOfficialSideEvent: false,
      createdAt: now
    });

    await ctx.db.insert("meetupRsvps", {
      meetupKey: meetupId,
      userId,
      status: "going",
      updatedAt: now
    });
    await ctx.db.insert("meetupCounts", {
      meetupKey: meetupId,
      goingCount: 1,
      interestedCount: 0,
      updatedAt: now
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
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to RSVP live across devices.");
    }

    const meetupKey = cleanBoundedText(args.meetupKey, 100, "meetupKey");
    let capacityLimit: number;

    if (Object.prototype.hasOwnProperty.call(STATIC_MEETUP_CAPACITIES, meetupKey)) {
      capacityLimit = STATIC_MEETUP_CAPACITIES[meetupKey];
    } else {
      const normalizedId = ctx.db.normalizeId("meetups", meetupKey);
      const meetupDoc = normalizedId ? await ctx.db.get(normalizedId) : null;
      if (!meetupDoc) {
        throw new Error("Meetup not found.");
      }
      capacityLimit = meetupDoc.seatsTotal;
    }

    const existing = await ctx.db
      .query("meetupRsvps")
      .withIndex("by_meetup_user", (q) =>
        q.eq("meetupKey", meetupKey).eq("userId", userId)
      )
      .unique();

    const counter = await getOrInitMeetupCounts(ctx, meetupKey);
    const now = Date.now();

    if (existing && existing.status === args.status) {
      await ctx.db.delete(existing._id);
      await ctx.db.patch(counter._id, {
        goingCount:
          args.status === "going"
            ? Math.max(0, counter.goingCount - 1)
            : counter.goingCount,
        interestedCount:
          args.status === "interested"
            ? Math.max(0, counter.interestedCount - 1)
            : counter.interestedCount,
        updatedAt: now
      });
      return { status: null };
    }

    if (args.status === "going" && counter.goingCount >= capacityLimit) {
      throw new Error("This table is already full.");
    }

    if (existing) {
      const nextGoing =
        counter.goingCount +
        (args.status === "going" ? 1 : existing.status === "going" ? -1 : 0);
      const nextInterested =
        counter.interestedCount +
        (args.status === "interested" ? 1 : existing.status === "interested" ? -1 : 0);
      await ctx.db.patch(existing._id, {
        status: args.status,
        updatedAt: now
      });
      await ctx.db.patch(counter._id, {
        goingCount: Math.max(0, nextGoing),
        interestedCount: Math.max(0, nextInterested),
        updatedAt: now
      });
      return { status: args.status };
    }

    const myRows = await ctx.db
      .query("meetupRsvps")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(101);
    if (myRows.length >= 100) {
      throw new Error("RSVP limit reached (100 active RSVPs per account).");
    }

    await ctx.db.insert("meetupRsvps", {
      meetupKey,
      userId,
      status: args.status,
      updatedAt: now
    });
    await ctx.db.patch(counter._id, {
      goingCount: counter.goingCount + (args.status === "going" ? 1 : 0),
      interestedCount:
        counter.interestedCount + (args.status === "interested" ? 1 : 0),
      updatedAt: now
    });
    return { status: args.status };
  }
});
