import {
  internalMutation,
  mutation,
  query,
  type MutationCtx
} from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { getActiveAuthUserId, getServerAuthorIdentity } from "./authHelpers";
import {
  KNOWN_STATIC_MEETUP_KEYS,
  STATIC_MEETUP_CAPACITIES,
  cleanBoundedText,
  computeMeetupDeltaForTransition,
  isBackfillRowAccountedFor,
  validateSeatsTotal,
  validateStartsAtIso
} from "./validation";

const MEETUP_BACKFILL_PAGE_SIZE = 200;
const MEETUP_BATCH_SIZE = 50;
const LIST_LIVE_FALLBACK_READ_BUDGET = 10_000;

async function scanMeetupRsvpsPage(
  ctx: MutationCtx,
  meetupKey: string,
  cutoff: number,
  cursor: string | null
) {
  const page = await ctx.db
    .query("meetupRsvps")
    .withIndex("by_meetupKey", (q) => q.eq("meetupKey", meetupKey))
    .order("asc")
    .paginate({ numItems: MEETUP_BACKFILL_PAGE_SIZE, cursor });

  let pageGoing = 0;
  let pageInterested = 0;
  let reachedCutoff = false;
  let lastRow: Doc<"meetupRsvps"> | undefined;

  for (const row of page.page) {
    if (row._creationTime > cutoff) {
      reachedCutoff = true;
      break;
    }
    if (row.status === "going") pageGoing += 1;
    else if (row.status === "interested") pageInterested += 1;
    lastRow = row;
  }

  return {
    done: page.isDone || reachedCutoff,
    continueCursor: page.continueCursor,
    pageGoing,
    pageInterested,
    lastRow,
    scanned: page.page.length
  };
}

async function upsertMeetupCounterDoc(
  ctx: MutationCtx,
  meetupKey: string,
  fields: {
    goingCount: number;
    interestedCount: number;
    backfillState: "backfilling" | "ready";
    backfillCursor: string | null;
    backfillCutoffCreationTime?: number;
    backfillScannedUpTo?: number;
    backfillScannedLastId?: string;
    backfillRunId?: number;
    goingDelta: number;
    interestedDelta: number;
    updatedAt: number;
  }
): Promise<Doc<"meetupCounts">> {
  const existing = await ctx.db
    .query("meetupCounts")
    .withIndex("by_meetupKey", (q) => q.eq("meetupKey", meetupKey))
    .first();
  if (existing) {
    await ctx.db.patch(existing._id, fields);
    return { ...existing, ...fields };
  }
  const _id = await ctx.db.insert("meetupCounts", {
    meetupKey,
    ...fields
  });
  return {
    _id,
    _creationTime: fields.updatedAt,
    meetupKey,
    ...fields
  };
}

export const startMeetupCountBackfill = internalMutation({
  args: { meetupKey: v.string() },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; scanned: number }> => {
    const [latest, existing] = await Promise.all([
      ctx.db
        .query("meetupRsvps")
        .withIndex("by_meetupKey", (q) => q.eq("meetupKey", args.meetupKey))
        .order("desc")
        .first(),
      ctx.db
        .query("meetupCounts")
        .withIndex("by_meetupKey", (q) => q.eq("meetupKey", args.meetupKey))
        .first()
    ]);
    const now = Date.now();

    if (!latest) {
      await upsertMeetupCounterDoc(ctx, args.meetupKey, {
        goingCount: 0,
        interestedCount: 0,
        backfillState: "ready",
        backfillCursor: null,
        backfillCutoffCreationTime: undefined,
        backfillScannedUpTo: undefined,
        backfillScannedLastId: undefined,
        backfillRunId: undefined,
        goingDelta: 0,
        interestedDelta: 0,
        updatedAt: now
      });
      return { done: true, scanned: 0 };
    }

    const cutoff = latest._creationTime;
    const runId = Math.max(now, (existing?.backfillRunId ?? 0) + 1);
    const scan = await scanMeetupRsvpsPage(ctx, args.meetupKey, cutoff, null);

    if (scan.done) {
      await upsertMeetupCounterDoc(ctx, args.meetupKey, {
        goingCount: scan.pageGoing,
        interestedCount: scan.pageInterested,
        backfillState: "ready",
        backfillCursor: null,
        backfillCutoffCreationTime: undefined,
        backfillScannedUpTo: undefined,
        backfillScannedLastId: undefined,
        backfillRunId: undefined,
        goingDelta: 0,
        interestedDelta: 0,
        updatedAt: now
      });
      return { done: true, scanned: scan.scanned };
    }

    await upsertMeetupCounterDoc(ctx, args.meetupKey, {
      goingCount: scan.pageGoing,
      interestedCount: scan.pageInterested,
      backfillState: "backfilling",
      backfillCursor: scan.continueCursor,
      backfillCutoffCreationTime: cutoff,
      backfillScannedUpTo: scan.lastRow ? scan.lastRow._creationTime : -1,
      backfillScannedLastId: scan.lastRow ? String(scan.lastRow._id) : undefined,
      backfillRunId: runId,
      goingDelta: 0,
      interestedDelta: 0,
      updatedAt: now
    });
    await ctx.scheduler.runAfter(0, internal.meetups.continueMeetupCountBackfill, {
      meetupKey: args.meetupKey,
      runId
    });
    return { done: false, scanned: scan.scanned };
  }
});

export const continueMeetupCountBackfill = internalMutation({
  args: {
    meetupKey: v.string(),
    runId: v.number()
  },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; scanned: number }> => {
    const counter = await ctx.db
      .query("meetupCounts")
      .withIndex("by_meetupKey", (q) => q.eq("meetupKey", args.meetupKey))
      .first();
    if (
      !counter ||
      counter.backfillState !== "backfilling" ||
      counter.backfillRunId !== args.runId
    ) {
      return { done: true, scanned: 0 };
    }

    const cutoff = counter.backfillCutoffCreationTime ?? counter.updatedAt;
    const scan = await scanMeetupRsvpsPage(
      ctx,
      args.meetupKey,
      cutoff,
      counter.backfillCursor ?? null
    );
    const now = Date.now();

    if (!scan.done) {
      await ctx.db.patch(counter._id, {
        goingCount: counter.goingCount + scan.pageGoing,
        interestedCount: counter.interestedCount + scan.pageInterested,
        backfillCursor: scan.continueCursor,
        backfillScannedUpTo: scan.lastRow
          ? scan.lastRow._creationTime
          : counter.backfillScannedUpTo,
        backfillScannedLastId: scan.lastRow
          ? String(scan.lastRow._id)
          : counter.backfillScannedLastId,
        updatedAt: now
      });
      await ctx.scheduler.runAfter(
        0,
        internal.meetups.continueMeetupCountBackfill,
        {
          meetupKey: args.meetupKey,
          runId: args.runId
        }
      );
      return { done: false, scanned: scan.scanned };
    }

    await ctx.db.patch(counter._id, {
      goingCount: Math.max(
        0,
        counter.goingCount + scan.pageGoing + (counter.goingDelta ?? 0)
      ),
      interestedCount: Math.max(
        0,
        counter.interestedCount +
          scan.pageInterested +
          (counter.interestedDelta ?? 0)
      ),
      backfillState: "ready",
      backfillCursor: null,
      goingDelta: 0,
      interestedDelta: 0,
      updatedAt: now
    });
    return { done: true, scanned: scan.scanned };
  }
});

export const backfillMeetupCounts = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    includeStatic: v.optional(v.boolean())
  },
  handler: async (
    ctx,
    args
  ): Promise<{ scheduled: number; done: boolean }> => {
    let scheduled = 0;
    if (!args.cursor && args.includeStatic !== false) {
      for (const staticKey of KNOWN_STATIC_MEETUP_KEYS) {
        await ctx.scheduler.runAfter(
          0,
          internal.meetups.startMeetupCountBackfill,
          { meetupKey: staticKey }
        );
        scheduled += 1;
      }
    }

    const page = await ctx.db
      .query("meetups")
      .order("asc")
      .paginate({ numItems: MEETUP_BATCH_SIZE, cursor: args.cursor ?? null });
    for (const meetup of page.page) {
      await ctx.scheduler.runAfter(
        0,
        internal.meetups.startMeetupCountBackfill,
        { meetupKey: String(meetup._id) }
      );
      scheduled += 1;
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.meetups.backfillMeetupCounts, {
        cursor: page.continueCursor,
        includeStatic: false
      });
    }

    return { scheduled, done: page.isDone };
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

    const countsByKey: Record<
      string,
      { going: number; interested: number; exact?: boolean }
    > = {};
    const pendingKeys: string[] = [];
    let fallbackDocsRead = 0;

    for (const key of activeKeys) {
      const counter = await ctx.db
        .query("meetupCounts")
        .withIndex("by_meetupKey", (q) => q.eq("meetupKey", key))
        .first();
      if (counter && counter.backfillState !== "backfilling") {
        if (counter.goingCount > 0 || counter.interestedCount > 0) {
          countsByKey[key] = {
            going: counter.goingCount,
            interested: counter.interestedCount,
            exact: true
          };
        }
      } else if (counter && counter.backfillState === "backfilling") {
        pendingKeys.push(key);
      } else {
        if (
          fallbackDocsRead + 2 * (MEETUP_BACKFILL_PAGE_SIZE + 1) >
          LIST_LIVE_FALLBACK_READ_BUDGET
        ) {
          pendingKeys.push(key);
          continue;
        }
        const [goingRows, interestedRows] = await Promise.all([
          ctx.db
            .query("meetupRsvps")
            .withIndex("by_meetup_status", (q) =>
              q.eq("meetupKey", key).eq("status", "going")
            )
            .take(MEETUP_BACKFILL_PAGE_SIZE + 1),
          ctx.db
            .query("meetupRsvps")
            .withIndex("by_meetup_status", (q) =>
              q.eq("meetupKey", key).eq("status", "interested")
            )
            .take(MEETUP_BACKFILL_PAGE_SIZE + 1)
        ]);
        fallbackDocsRead += goingRows.length + interestedRows.length;
        if (
          goingRows.length <= MEETUP_BACKFILL_PAGE_SIZE &&
          interestedRows.length <= MEETUP_BACKFILL_PAGE_SIZE
        ) {
          if (goingRows.length > 0 || interestedRows.length > 0) {
            countsByKey[key] = {
              going: goingRows.length,
              interested: interestedRows.length,
              exact: true
            };
          }
        } else {
          pendingKeys.push(key);
        }
      }
    }

    const pendingSet = new Set(pendingKeys);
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
        countsPending: pendingSet.has(String(m._id)),
        bookingMode: m.bookingMode,
        dealNote: m.dealNote,
        externalUrl: m.externalUrl,
        sourceLabel: m.sourceLabel,
        description: m.description,
        isOfficialSideEvent: m.isOfficialSideEvent,
        attendeeHandles: [] as string[]
      })),
      countsByKey,
      myRsvps,
      pendingKeys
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
      backfillState: "ready",
      backfillCursor: null,
      goingDelta: 0,
      interestedDelta: 0,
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
  handler: async (
    ctx,
    args
  ): Promise<{ status: "going" | "interested" | null; syncing?: boolean }> => {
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

    const now = Date.now();
    let counter = await ctx.db
      .query("meetupCounts")
      .withIndex("by_meetupKey", (q) => q.eq("meetupKey", meetupKey))
      .first();

    if (!counter) {
      const latest = await ctx.db
        .query("meetupRsvps")
        .withIndex("by_meetupKey", (q) => q.eq("meetupKey", meetupKey))
        .order("desc")
        .first();
      if (!latest) {
        counter = await upsertMeetupCounterDoc(ctx, meetupKey, {
          goingCount: 0,
          interestedCount: 0,
          backfillState: "ready",
          backfillCursor: null,
          goingDelta: 0,
          interestedDelta: 0,
          updatedAt: now
        });
      } else {
        const cutoff = latest._creationTime;
        const scan = await scanMeetupRsvpsPage(ctx, meetupKey, cutoff, null);
        if (scan.done) {
          counter = await upsertMeetupCounterDoc(ctx, meetupKey, {
            goingCount: scan.pageGoing,
            interestedCount: scan.pageInterested,
            backfillState: "ready",
            backfillCursor: null,
            goingDelta: 0,
            interestedDelta: 0,
            updatedAt: now
          });
        } else {
          const runId = now;
          counter = await upsertMeetupCounterDoc(ctx, meetupKey, {
            goingCount: scan.pageGoing,
            interestedCount: scan.pageInterested,
            backfillState: "backfilling",
            backfillCursor: scan.continueCursor,
            backfillCutoffCreationTime: cutoff,
            backfillScannedUpTo: scan.lastRow
              ? scan.lastRow._creationTime
              : -1,
            backfillScannedLastId: scan.lastRow
              ? String(scan.lastRow._id)
              : undefined,
            backfillRunId: runId,
            goingDelta: 0,
            interestedDelta: 0,
            updatedAt: now
          });
          await ctx.scheduler.runAfter(
            0,
            internal.meetups.continueMeetupCountBackfill,
            { meetupKey, runId }
          );
        }
      }
    }

    if (counter.backfillState === "backfilling") {
      const removingSame = Boolean(existing && existing.status === args.status);
      if (args.status === "going" && !removingSame) {
        // Do not throw so scheduled backfill state commits cleanly on large legacy meetups
        return { status: existing?.status ?? null, syncing: true };
      }

      if (!removingSame && !existing) {
        const myRows = await ctx.db
          .query("meetupRsvps")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .take(101);
        if (myRows.length >= 100) {
          throw new Error("RSVP limit reached (100 active RSVPs per account).");
        }
      }

      const prevStatus = existing ? existing.status : null;
      const nextStatus = removingSame ? null : args.status;
      let targetRow: { _creationTime: number; _id: string } | null = existing
        ? { _creationTime: existing._creationTime, _id: String(existing._id) }
        : null;

      if (removingSame && existing) {
        await ctx.db.delete(existing._id);
      } else if (existing) {
        await ctx.db.patch(existing._id, {
          status: args.status,
          updatedAt: now
        });
      } else {
        const insertedId = await ctx.db.insert("meetupRsvps", {
          meetupKey,
          userId,
          status: args.status,
          updatedAt: now
        });
        const inserted = await ctx.db.get(insertedId);
        targetRow = inserted
          ? { _creationTime: inserted._creationTime, _id: String(inserted._id) }
          : null;
      }

      const watermark = {
        cutoffCreationTime:
          counter.backfillCutoffCreationTime ?? counter.updatedAt,
        scannedUpTo: counter.backfillScannedUpTo ?? -1,
        scannedLastId: counter.backfillScannedLastId
      };
      const needsDelta = targetRow
        ? isBackfillRowAccountedFor(targetRow, watermark)
        : true;

      if (needsDelta) {
        const delta = computeMeetupDeltaForTransition(prevStatus, nextStatus);
        await ctx.db.patch(counter._id, {
          goingDelta: (counter.goingDelta ?? 0) + delta.going,
          interestedDelta: (counter.interestedDelta ?? 0) + delta.interested,
          updatedAt: now
        });
      }

      return { status: nextStatus };
    }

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
      const delta = computeMeetupDeltaForTransition(existing.status, args.status);
      await ctx.db.patch(existing._id, {
        status: args.status,
        updatedAt: now
      });
      await ctx.db.patch(counter._id, {
        goingCount: Math.max(0, counter.goingCount + delta.going),
        interestedCount: Math.max(
          0,
          counter.interestedCount + delta.interested
        ),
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
