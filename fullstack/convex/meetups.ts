import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx
} from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { getActiveAuthUserId, getServerAuthorIdentity } from "./authHelpers";
import { enqueueGroupTweetForUser } from "./groupTweets";
import {
  normalizeGroupXHandle,
  validateConferenceId
} from "./groupTweetFormat";
import {
  KNOWN_STATIC_MEETUP_KEYS,
  STATIC_MEETUP_CAPACITIES,
  cleanBoundedText,
  computeMeetupDeltaForTransition,
  isBackfillRowAccountedFor,
  sanitizeProfileSocials,
  validateSeatsTotal,
  validateStartsAtIso
} from "./validation";

const MEETUP_BACKFILL_PAGE_SIZE = 200;
const MEETUP_BATCH_SIZE = 50;
const LIST_LIVE_FALLBACK_READ_BUDGET = 10_000;
const BASE_RELIABILITY_SCORE = 75;
const WAITLIST_ALERT_COOLDOWN_MS = 15 * 60_000;
const WAITLIST_ALERT_WINDOW_MS = 60 * 60_000;
const WAITLIST_ALERT_MAX_PER_HOUR = 3;

function validateOptionalLumaUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 240) {
    throw new Error("Luma URL is too long.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Enter a valid https://lu.ma/ or https://luma.com/ URL.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    (host !== "lu.ma" &&
      host !== "www.lu.ma" &&
      host !== "luma.com" &&
      host !== "www.luma.com")
  ) {
    throw new Error("Luma link must start with https://lu.ma/ or https://luma.com/.");
  }
  return parsed.toString();
}

type ReliabilityField =
  | "attendedCount"
  | "noShowCount"
  | "lateCancelCount"
  | "earlyCancelCount"
  | "hostCancelCount"
  | "hostedCompletedCount";

/**
 * Updates the strictly private internal reliability ranking for a user.
 * NEVER exposed to the user or any public query.
 */
async function adjustPrivateReliability(
  ctx: MutationCtx,
  userId: Id<"users">,
  scoreDelta: number,
  increments: Partial<Record<ReliabilityField, number>>
) {
  const now = Date.now();
  const existing = await ctx.db
    .query("userReliability")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();

  if (!existing) {
    const nextScore = Math.max(
      0,
      Math.min(100, BASE_RELIABILITY_SCORE + scoreDelta)
    );
    await ctx.db.insert("userReliability", {
      userId,
      score: nextScore,
      attendedCount: Math.max(0, increments.attendedCount ?? 0),
      noShowCount: Math.max(0, increments.noShowCount ?? 0),
      lateCancelCount: Math.max(0, increments.lateCancelCount ?? 0),
      earlyCancelCount: Math.max(0, increments.earlyCancelCount ?? 0),
      hostCancelCount: Math.max(0, increments.hostCancelCount ?? 0),
      hostedCompletedCount: Math.max(0, increments.hostedCompletedCount ?? 0),
      updatedAt: now
    });
    return;
  }

  const nextScore = Math.max(0, Math.min(100, existing.score + scoreDelta));
  await ctx.db.patch(existing._id, {
    score: nextScore,
    attendedCount: Math.max(
      0,
      existing.attendedCount + (increments.attendedCount ?? 0)
    ),
    noShowCount: Math.max(
      0,
      existing.noShowCount + (increments.noShowCount ?? 0)
    ),
    lateCancelCount: Math.max(
      0,
      existing.lateCancelCount + (increments.lateCancelCount ?? 0)
    ),
    earlyCancelCount: Math.max(
      0,
      existing.earlyCancelCount + (increments.earlyCancelCount ?? 0)
    ),
    hostCancelCount: Math.max(
      0,
      existing.hostCancelCount + (increments.hostCancelCount ?? 0)
    ),
    hostedCompletedCount: Math.max(
      0,
      existing.hostedCompletedCount + (increments.hostedCompletedCount ?? 0)
    ),
    updatedAt: now
  });
}

async function recordGuestDropPenalty(
  ctx: MutationCtx,
  userId: Id<"users">,
  meetupDoc: { hostUserId?: Id<"users">; startsAtIso: string } | null,
  now: number
) {
  if (!meetupDoc || meetupDoc.hostUserId === userId) return;
  const startMs = Date.parse(meetupDoc.startsAtIso);
  const hoursUntilStart = Number.isFinite(startMs)
    ? (startMs - now) / 3600_000
    : 24;
  if (hoursUntilStart <= 4 && hoursUntilStart > -2) {
    await adjustPrivateReliability(ctx, userId, -8, {
      lateCancelCount: 1
    });
  } else if (hoursUntilStart > 4) {
    await adjustPrivateReliability(ctx, userId, -2, {
      earlyCancelCount: 1
    });
  }
}

async function maybeNotifyWaitlistOnSeatOpen(
  ctx: MutationCtx,
  args: {
    meetupDoc: {
      _id: Id<"meetups">;
      startsAtIso: string;
      isOfficialSideEvent?: boolean;
    } | null;
    prevGoingCount: number;
    nextGoingCount: number;
    capacityLimit: number;
    interestedCount: number;
    droppedByUserId: Id<"users">;
    now: number;
  }
) {
  const {
    meetupDoc,
    prevGoingCount,
    nextGoingCount,
    capacityLimit,
    interestedCount,
    droppedByUserId,
    now
  } = args;
  if (
    !meetupDoc ||
    meetupDoc.isOfficialSideEvent ||
    prevGoingCount < capacityLimit ||
    nextGoingCount >= capacityLimit ||
    interestedCount <= 0
  ) {
    return;
  }

  const startMs = Date.parse(meetupDoc.startsAtIso);
  if (!Number.isFinite(startMs) || startMs <= now - 30 * 60_000) {
    return;
  }

  const bucketKey = `waitlist:${String(meetupDoc._id)}`;
  const rateDoc = await ctx.db
    .query("authEmailRateLimits")
    .withIndex("by_bucketKey", (q) => q.eq("bucketKey", bucketKey))
    .first();

  const cutoff = now - WAITLIST_ALERT_WINDOW_MS;
  const recent = (rateDoc?.timestamps ?? [])
    .filter((ts) => ts > cutoff)
    .sort((a, b) => a - b);
  const latest = recent[recent.length - 1];
  if (
    recent.length >= WAITLIST_ALERT_MAX_PER_HOUR ||
    (latest !== undefined && now - latest < WAITLIST_ALERT_COOLDOWN_MS)
  ) {
    return;
  }

  if (rateDoc) {
    await ctx.db.patch(rateDoc._id, {
      timestamps: [...recent, now],
      updatedAt: now
    });
  } else {
    await ctx.db.insert("authEmailRateLimits", {
      bucketKey,
      timestamps: [now],
      updatedAt: now
    });
  }

  await ctx.scheduler.runAfter(
    0,
    internal.meetupEmails.sendWaitlistSeatOpenedEmails,
    {
      meetupId: meetupDoc._id,
      excludeUserId: droppedByUserId
    }
  );
}

export const getInternalReliability = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("userReliability")
      .withIndex("by_userId", (q) => q.eq("userId", args.userId))
      .unique();
  }
});

export const cleanupTestRecords = internalMutation({
  args: {
    meetupIds: v.array(v.string()),
    tableDropIds: v.array(v.string())
  },
  handler: async (ctx, args) => {
    let removedMeetups = 0;
    let removedRsvps = 0;
    let removedDrops = 0;

    for (const rawId of args.meetupIds) {
      const mId = ctx.db.normalizeId("meetups", rawId);
      if (mId) {
        const doc = await ctx.db.get(mId);
        if (doc) {
          await ctx.db.delete(mId);
          removedMeetups += 1;
        }
      }
      const rsvps = await ctx.db
        .query("meetupRsvps")
        .withIndex("by_meetupKey", (q) => q.eq("meetupKey", rawId))
        .take(200);
      for (const r of rsvps) {
        await ctx.db.delete(r._id);
        removedRsvps += 1;
      }
      const counters = await ctx.db
        .query("meetupCounts")
        .withIndex("by_meetupKey", (q) => q.eq("meetupKey", rawId))
        .take(50);
      for (const c of counters) {
        await ctx.db.delete(c._id);
      }
    }

    for (const rawDropId of args.tableDropIds) {
      const dId = ctx.db.normalizeId("tableDrops", rawDropId);
      if (dId) {
        const doc = await ctx.db.get(dId);
        if (doc) {
          await ctx.db.delete(dId);
          removedDrops += 1;
        }
      }
    }

    return { removedMeetups, removedRsvps, removedDrops };
  }
});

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
    const rawMeetups = await ctx.db
      .query("meetups")
      .withIndex("by_startsAt", (q) => q.gte("startsAtIso", minIso))
      .order("asc")
      .take(100);
    const meetups = rawMeetups.filter((m) => m.status !== "cancelled");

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

    const hostIds = Array.from(
      new Set(
        meetups
          .map((m) => m.hostUserId)
          .filter((id): id is Id<"users"> => Boolean(id))
      )
    );
    const hostProfileRows = await Promise.all(
      hostIds.map((hid) =>
        ctx.db
          .query("userProfiles")
          .withIndex("by_userId", (q) => q.eq("userId", hid))
          .unique()
      )
    );
    const hostSocialsByUserId = new Map<
      Id<"users">,
      ReturnType<typeof sanitizeProfileSocials>
    >();
    for (let i = 0; i < hostIds.length; i += 1) {
      const prof = hostProfileRows[i];
      if (!prof) continue;
      const cleanSocials = sanitizeProfileSocials({
        affiliation: prof.affiliation,
        researchTrack: prof.researchTrack,
        xHandle: prof.xHandle,
        scholarUrl: prof.scholarUrl,
        githubUrl: prof.githubUrl,
        linkedinUrl: prof.linkedinUrl,
        websiteUrl: prof.websiteUrl
      });
      if (cleanSocials) {
        hostSocialsByUserId.set(hostIds[i], cleanSocials);
      }
    }

    return {
      meetups: meetups.map((m) => {
        const isHost = Boolean(userId && m.hostUserId === userId);
        const isConfirmedGuest = myRsvps[String(m._id)] === "going";
        const hostSocials = m.hostUserId
          ? hostSocialsByUserId.get(m.hostUserId)
          : undefined;
        return {
          id: m._id,
          city: m.city,
          conference: m.conference,
          hostXHandle: m.hostXHandle,
          title: m.title,
          venueId: m.venueId,
          venueName: m.venueName,
          neighborhood: m.neighborhood,
          startsAtIso: m.startsAtIso,
          dateGroup: m.dateGroup,
          timeLabel: m.timeLabel,
          hostName: m.hostName,
          hostHandle: hostSocials?.xHandle,
          hostSocials,
          seatsTotal: m.seatsTotal,
          rsvpCount: countsByKey[m._id]?.going ?? 0,
          interestedCount: countsByKey[m._id]?.interested ?? 0,
          countsPending: pendingSet.has(String(m._id)),
          bookingMode: m.bookingMode,
          dealNote: m.dealNote,
          externalUrl: m.externalUrl,
          lumaUrl: m.lumaUrl,
          guestNote: isHost || isConfirmedGuest ? m.guestNote : undefined,
          sourceLabel: m.sourceLabel,
          description: m.description,
          isOfficialSideEvent: m.isOfficialSideEvent,
          isHost,
          attendeeHandles: [] as string[]
        };
      }),
      countsByKey,
      myRsvps,
      pendingKeys
    };
  }
});

export const create = mutation({
  args: {
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne"))),
    conference: v.optional(v.string()),
    hostXHandle: v.optional(v.string()),
    tweetOptIn: v.optional(v.boolean()),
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
    lumaUrl: v.optional(v.string()),
    guestNote: v.optional(v.string()),
    description: v.string(),
    hostName: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to publish a live multi-user table.");
    }
    const [identity, profile] = await Promise.all([
      getServerAuthorIdentity(ctx, userId),
      ctx.db
        .query("userProfiles")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .unique()
    ]);

    const [activeTagged, legacyUntagged] = await Promise.all([
      ctx.db
        .query("meetups")
        .withIndex("by_host_status", (q) =>
          q.eq("hostUserId", userId).eq("status", "active")
        )
        .take(15),
      ctx.db
        .query("meetups")
        .withIndex("by_host_status", (q) =>
          q.eq("hostUserId", userId).eq("status", undefined)
        )
        .take(15)
    ]);
    if (activeTagged.length + legacyUntagged.length >= 15) {
      throw new Error("You have reached the limit of 15 active hosted meetups.");
    }

    const now = Date.now();
    const createdLast24h = await ctx.db
      .query("meetups")
      .withIndex("by_host_createdAt", (q) =>
        q.eq("hostUserId", userId).gt("createdAt", now - 24 * 3_600_000)
      )
      .take(25);
    if (createdLast24h.length >= 25) {
      throw new Error(
        "Daily hosted meetup creation limit reached (25 tables per 24 hours)."
      );
    }

    const city = args.city === "melbourne" ? ("melbourne" as const) : ("sydney" as const);
    const conference = validateConferenceId(args.conference, city);
    const hostXHandle = normalizeGroupXHandle(
      args.hostXHandle || profile?.xHandle
    );
    const tweetOptIn = Boolean(args.tweetOptIn && hostXHandle);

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
    const lumaUrl = validateOptionalLumaUrl(args.lumaUrl);
    const guestNote = args.guestNote
      ? cleanBoundedText(args.guestNote, 240, "Guest arrival note", 0)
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

    const meetupId = await ctx.db.insert("meetups", {
      hostUserId: userId,
      hostName: identity.displayName,
      city,
      conference,
      hostXHandle,
      tweetOptIn,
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
      lumaUrl,
      guestNote,
      sourceLabel,
      isOfficialSideEvent: false,
      status: "active",
      createdAt: now
    });

    await ctx.db.insert("meetupRsvps", {
      meetupKey: meetupId,
      userId,
      status: "going",
      attendance: "pending",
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

    if (tweetOptIn && hostXHandle) {
      await enqueueGroupTweetForUser(ctx, {
        userId,
        sourceId: String(meetupId),
        tweetOptIn: true,
        input: {
          sourceType: "meetup",
          sourceId: String(meetupId),
          city,
          conference,
          requesterXHandle: hostXHandle,
          title,
          venueName,
          neighborhood,
          dateGroup,
          timeLabel,
          seatsTotal,
          bookingMode: args.bookingMode,
          description
        }
      });
    }

    return meetupId;
  }
});

export const updateMeetup = mutation({
  args: {
    meetupId: v.id("meetups"),
    title: v.string(),
    startsAtIso: v.string(),
    dateGroup: v.string(),
    timeLabel: v.string(),
    seatsTotal: v.number(),
    bookingMode: v.union(
      v.literal("standard"),
      v.literal("host_first_table"),
      v.literal("host_eatclub")
    ),
    description: v.string(),
    lumaUrl: v.optional(v.string()),
    guestNote: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to edit your table.");
    }
    const meetup = await ctx.db.get(args.meetupId);
    if (!meetup || meetup.status === "cancelled") {
      throw new Error("Table not found.");
    }
    if (meetup.hostUserId !== userId) {
      throw new Error("Only the host can edit this table.");
    }

    const startsAtIso = validateStartsAtIso(args.startsAtIso);
    const seatsTotal = validateSeatsTotal(args.seatsTotal);
    const counter = await ctx.db
      .query("meetupCounts")
      .withIndex("by_meetupKey", (q) => q.eq("meetupKey", String(args.meetupId)))
      .first();
    const currentGoing = counter?.goingCount ?? 1;
    if (seatsTotal < currentGoing) {
      throw new Error(
        `Seats cannot be lower than current confirmed guests (${currentGoing}).`
      );
    }

    const title = cleanBoundedText(args.title, 100, "Title");
    const dateGroup = cleanBoundedText(args.dateGroup, 40, "Date group");
    const timeLabel = cleanBoundedText(args.timeLabel, 40, "Time label");
    const description = args.description
      ? cleanBoundedText(args.description, 400, "Description", 0)
      : "";
    const lumaUrl = validateOptionalLumaUrl(args.lumaUrl);
    const guestNote = args.guestNote
      ? cleanBoundedText(args.guestNote, 240, "Guest arrival note", 0)
      : undefined;
    const sourceLabel =
      args.bookingMode === "host_first_table"
        ? "Host First Table · 50% Off"
        : args.bookingMode === "host_eatclub"
          ? "Host EatClub Table"
          : "Community Table";
    const dealNote =
      args.bookingMode === "host_first_table"
        ? "Host booked a First Table (50% off food for up to 4 guests; host attends the table)."
        : args.bookingMode === "host_eatclub"
          ? "Host unlocked an EatClub off-peak discount table; join via host booking."
          : undefined;

    await ctx.db.patch(args.meetupId, {
      title,
      startsAtIso,
      dateGroup,
      timeLabel,
      seatsTotal,
      bookingMode: args.bookingMode,
      sourceLabel,
      dealNote,
      description,
      lumaUrl,
      guestNote
    });

    return { updated: true };
  }
});

export const cancelMeetup = mutation({
  args: { meetupId: v.id("meetups") },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to cancel your table.");
    }
    const meetup = await ctx.db.get(args.meetupId);
    if (!meetup) {
      throw new Error("Table not found.");
    }
    if (meetup.hostUserId !== userId) {
      throw new Error("Only the host can cancel this table.");
    }
    if (meetup.status === "cancelled") {
      return { cancelled: true };
    }

    const now = Date.now();
    await ctx.db.patch(args.meetupId, {
      status: "cancelled",
      cancelledAt: now
    });

    const goingRows = await ctx.db
      .query("meetupRsvps")
      .withIndex("by_meetup_status", (q) =>
        q.eq("meetupKey", String(args.meetupId)).eq("status", "going")
      )
      .take(30);
    const otherGuests = goingRows.filter((r) => r.userId !== userId);
    if (otherGuests.length > 0) {
      const startMs = Date.parse(meetup.startsAtIso);
      const hoursUntilStart = Number.isFinite(startMs)
        ? (startMs - now) / 3600_000
        : 24;
      const penalty = hoursUntilStart <= 6 ? -12 : -3;
      await adjustPrivateReliability(ctx, userId, penalty, {
        hostCancelCount: 1
      });

      const recipientEmails: string[] = [];
      const recipientUserIds: Id<"users">[] = [];
      for (const r of otherGuests) {
        recipientUserIds.push(r.userId);
        const u = await ctx.db.get(r.userId);
        if (u && typeof u.email === "string" && u.email.includes("@")) {
          recipientEmails.push(u.email.trim().toLowerCase());
        }
      }
      if (recipientEmails.length > 0 || recipientUserIds.length > 0) {
        await ctx.scheduler.runAfter(
          0,
          internal.meetupEmails.sendTableCancelledEmails,
          {
            meetupId: String(args.meetupId),
            title: meetup.title,
            venueName: meetup.venueName,
            neighborhood: meetup.neighborhood,
            dateGroup: meetup.dateGroup,
            timeLabel: meetup.timeLabel,
            hostName: meetup.hostName,
            recipientEmails,
            recipientUserIds
          }
        );
      }
    }

    return { cancelled: true };
  }
});

// Confirmed-guests-only lightweight coordination chat for a live table
export const listTableMessages = query({
  args: { meetupId: v.id("meetups") },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      return { authorized: false, messages: [] as Array<{
        id: string;
        authorName: string;
        authorHandle: string;
        isHost: boolean;
        body: string;
        createdAt: number;
      }> };
    }
    const meetup = await ctx.db.get(args.meetupId);
    if (!meetup || meetup.status === "cancelled") {
      return { authorized: false, messages: [] };
    }
    const isHost = meetup.hostUserId === userId;
    if (!isHost) {
      const rsvp = await ctx.db
        .query("meetupRsvps")
        .withIndex("by_meetup_user", (q) =>
          q.eq("meetupKey", String(args.meetupId)).eq("userId", userId)
        )
        .unique();
      if (!rsvp || rsvp.status !== "going") {
        return { authorized: false, messages: [] };
      }
    }

    const rows = await ctx.db
      .query("meetupMessages")
      .withIndex("by_meetup_created", (q) => q.eq("meetupId", args.meetupId))
      .order("desc")
      .take(50);

    return {
      authorized: true,
      messages: rows.reverse().map((msg) => ({
        id: String(msg._id),
        authorName: msg.authorName,
        authorHandle: msg.authorHandle,
        isHost: msg.isHost,
        body: msg.body,
        createdAt: msg.createdAt
      }))
    };
  }
});

export const postTableMessage = mutation({
  args: {
    meetupId: v.id("meetups"),
    body: v.string()
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to message this table.");
    }
    const meetup = await ctx.db.get(args.meetupId);
    if (!meetup || meetup.status === "cancelled") {
      throw new Error("Table not found or was cancelled.");
    }
    const isHost = meetup.hostUserId === userId;
    if (!isHost) {
      const rsvp = await ctx.db
        .query("meetupRsvps")
        .withIndex("by_meetup_user", (q) =>
          q.eq("meetupKey", String(args.meetupId)).eq("userId", userId)
        )
        .unique();
      if (!rsvp || rsvp.status !== "going") {
        throw new Error("RSVP Going to join this table's coordination chat.");
      }
    }

    const body = cleanBoundedText(args.body, 280, "Message", 1);
    const now = Date.now();
    const recentMine = await ctx.db
      .query("meetupMessages")
      .withIndex("by_user_created", (q) =>
        q.eq("userId", userId).gt("createdAt", now - 5 * 60_000)
      )
      .take(11);
    if (recentMine.length >= 10) {
      throw new Error("Please wait a moment before sending more messages.");
    }

    const existingCount = await ctx.db
      .query("meetupMessages")
      .withIndex("by_meetup_created", (q) => q.eq("meetupId", args.meetupId))
      .take(101);
    if (existingCount.length >= 100) {
      throw new Error("This table chat has reached its 100-message limit.");
    }

    const identity = await getServerAuthorIdentity(ctx, userId);
    await ctx.db.insert("meetupMessages", {
      meetupId: args.meetupId,
      userId,
      authorName: identity.displayName,
      authorHandle: identity.handle,
      isHost,
      body,
      createdAt: now
    });

    // Notify other confirmed guests + host via Web Push lock-screen alerts
    const goingRows = await ctx.db
      .query("meetupRsvps")
      .withIndex("by_meetup_status", (q) =>
        q.eq("meetupKey", String(args.meetupId)).eq("status", "going")
      )
      .take(30);
    const recipientIds: Id<"users">[] = [];
    const seen = new Set<string>([String(userId)]);
    if (meetup.hostUserId && !seen.has(String(meetup.hostUserId))) {
      seen.add(String(meetup.hostUserId));
      recipientIds.push(meetup.hostUserId);
    }
    for (const r of goingRows) {
      const k = String(r.userId);
      if (!seen.has(k)) {
        seen.add(k);
        recipientIds.push(r.userId);
      }
    }
    if (recipientIds.length > 0) {
      const qs = new URLSearchParams({
        tab: "meetups",
        table: String(args.meetupId)
      });
      if (meetup.venueId) qs.set("venue", meetup.venueId);
      await ctx.scheduler.runAfter(0, internal.pushActions.sendPushToUsers, {
        userIds: recipientIds,
        title: `${meetup.venueName} Table Chat`,
        body: `${identity.displayName}: ${body}`,
        url: `/?${qs.toString()}`,
        tag: `chat-${String(args.meetupId)}`
      });
    }

    return { sent: true };
  }
});

export const getRsvpEmailContext = internalQuery({
  args: {
    meetupId: v.id("meetups"),
    userId: v.id("users")
  },
  handler: async (ctx, args) => {
    const [meetup, user] = await Promise.all([
      ctx.db.get(args.meetupId),
      ctx.db.get(args.userId)
    ]);
    if (!meetup || meetup.status === "cancelled" || !user) return null;
    const recipientEmail =
      typeof user.email === "string" && user.email.includes("@")
        ? user.email.trim().toLowerCase()
        : null;
    if (!recipientEmail) return null;
    return {
      recipientEmail,
      title: meetup.title,
      venueId: meetup.venueId,
      venueName: meetup.venueName,
      neighborhood: meetup.neighborhood,
      startsAtIso: meetup.startsAtIso,
      dateGroup: meetup.dateGroup,
      timeLabel: meetup.timeLabel,
      hostName: meetup.hostName,
      sourceLabel: meetup.sourceLabel,
      guestNote: meetup.guestNote
    };
  }
});

export const getWaitlistEmailContext = internalQuery({
  args: {
    meetupId: v.id("meetups"),
    excludeUserId: v.optional(v.id("users"))
  },
  handler: async (ctx, args) => {
    const meetup = await ctx.db.get(args.meetupId);
    if (!meetup || meetup.status === "cancelled" || meetup.isOfficialSideEvent) {
      return null;
    }

    const counter = await ctx.db
      .query("meetupCounts")
      .withIndex("by_meetupKey", (q) => q.eq("meetupKey", String(args.meetupId)))
      .first();
    const seatsRemaining = Math.max(
      0,
      meetup.seatsTotal - (counter?.goingCount ?? 0)
    );
    if (seatsRemaining <= 0) {
      return null;
    }

    const waitlistRows = await ctx.db
      .query("meetupRsvps")
      .withIndex("by_meetup_status", (q) =>
        q.eq("meetupKey", String(args.meetupId)).eq("status", "interested")
      )
      .take(25);

    const emails = new Set<string>();
    const recipientUserIds: Id<"users">[] = [];
    const seenUsers = new Set<string>();
    for (const row of waitlistRows) {
      if (
        row.userId === meetup.hostUserId ||
        (args.excludeUserId && row.userId === args.excludeUserId)
      ) {
        continue;
      }
      const uidKey = String(row.userId);
      if (!seenUsers.has(uidKey)) {
        seenUsers.add(uidKey);
        if (recipientUserIds.length < 20) {
          recipientUserIds.push(row.userId);
        }
      }
      const u = await ctx.db.get(row.userId);
      if (
        u &&
        typeof u.email === "string" &&
        u.email.includes("@") &&
        emails.size < 20
      ) {
        emails.add(u.email.trim().toLowerCase());
      }
      if (emails.size >= 20 && recipientUserIds.length >= 20) break;
    }

    if (emails.size === 0 && recipientUserIds.length === 0) {
      return null;
    }

    return {
      title: meetup.title,
      venueId: meetup.venueId,
      venueName: meetup.venueName,
      neighborhood: meetup.neighborhood,
      dateGroup: meetup.dateGroup,
      timeLabel: meetup.timeLabel,
      hostName: meetup.hostName,
      sourceLabel: meetup.sourceLabel,
      seatsRemaining,
      recipientEmails: Array.from(emails),
      recipientUserIds
    };
  }
});

export const listMeetupsDueForReminder = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const windowStartIso = new Date(now + 15 * 60_000).toISOString();
    const windowEndIso = new Date(now + 150 * 60_000).toISOString();
    const candidates = await ctx.db
      .query("meetups")
      .withIndex("by_startsAt", (q) =>
        q.gte("startsAtIso", windowStartIso).lte("startsAtIso", windowEndIso)
      )
      .take(30);

    const results = [];
    for (const m of candidates) {
      if (m.status === "cancelled" || m.reminderSentAt) continue;
      const goingRows = await ctx.db
        .query("meetupRsvps")
        .withIndex("by_meetup_status", (q) =>
          q.eq("meetupKey", String(m._id)).eq("status", "going")
        )
        .take(30);
      const emails = new Set<string>();
      const recipientUserIds: Id<"users">[] = [];
      const seenUsers = new Set<string>();
      for (const r of goingRows) {
        const uk = String(r.userId);
        if (!seenUsers.has(uk)) {
          seenUsers.add(uk);
          recipientUserIds.push(r.userId);
        }
        const u = await ctx.db.get(r.userId);
        if (u && typeof u.email === "string" && u.email.includes("@")) {
          emails.add(u.email.trim().toLowerCase());
        }
      }
      if (emails.size === 0 && recipientUserIds.length === 0) continue;
      results.push({
        meetupId: m._id,
        title: m.title,
        venueId: m.venueId,
        venueName: m.venueName,
        neighborhood: m.neighborhood,
        dateGroup: m.dateGroup,
        timeLabel: m.timeLabel,
        hostName: m.hostName,
        sourceLabel: m.sourceLabel,
        guestNote: m.guestNote,
        recipientEmails: Array.from(emails),
        recipientUserIds
      });
    }
    return results;
  }
});

export const markMeetupReminderSent = internalMutation({
  args: { meetupId: v.id("meetups") },
  handler: async (ctx, args) => {
    const meetup = await ctx.db.get(args.meetupId);
    if (!meetup || meetup.status === "cancelled" || meetup.reminderSentAt) {
      return { marked: false };
    }
    await ctx.db.patch(args.meetupId, { reminderSentAt: Date.now() });
    return { marked: true };
  }
});

// Host-only attendee roster for marking attendance (never exposes internal reliability scores)
export const listHostAttendees = query({
  args: { meetupId: v.id("meetups") },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return [];
    const meetup = await ctx.db.get(args.meetupId);
    if (!meetup || meetup.hostUserId !== userId) return [];

    const rows = await ctx.db
      .query("meetupRsvps")
      .withIndex("by_meetup_status", (q) =>
        q.eq("meetupKey", String(args.meetupId)).eq("status", "going")
      )
      .take(40);

    const attendees = [];
    for (const r of rows) {
      const identity = await getServerAuthorIdentity(ctx, r.userId);
      attendees.push({
        userId: String(r.userId),
        displayName: identity.displayName,
        handle: identity.handle,
        isHost: r.userId === userId,
        attendance: r.attendance ?? "pending"
      });
    }
    return attendees;
  }
});

function deltaForAttendance(
  mark: "pending" | "attended" | "no_show" | "excused"
): { score: number; attended: number; noShow: number } {
  if (mark === "attended") return { score: 6, attended: 1, noShow: 0 };
  if (mark === "no_show") return { score: -18, attended: 0, noShow: 1 };
  return { score: 0, attended: 0, noShow: 0 };
}

export const markAttendance = mutation({
  args: {
    meetupId: v.id("meetups"),
    attendeeUserId: v.id("users"),
    attendance: v.union(
      v.literal("attended"),
      v.literal("no_show"),
      v.literal("excused")
    )
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to mark attendance.");
    }
    const meetup = await ctx.db.get(args.meetupId);
    if (!meetup || meetup.hostUserId !== userId) {
      throw new Error("Only the host can mark attendance for this table.");
    }
    if (args.attendeeUserId === userId) {
      throw new Error("Mark attendance for your guests.");
    }

    const rsvp = await ctx.db
      .query("meetupRsvps")
      .withIndex("by_meetup_user", (q) =>
        q
          .eq("meetupKey", String(args.meetupId))
          .eq("userId", args.attendeeUserId)
      )
      .unique();
    if (!rsvp || rsvp.status !== "going") {
      throw new Error("Attendee RSVP not found.");
    }

    const prevMark = rsvp.attendance ?? "pending";
    if (prevMark === args.attendance) {
      return { updated: true, attendance: args.attendance };
    }

    await ctx.db.patch(rsvp._id, {
      attendance: args.attendance,
      attendanceMarkedAt: Date.now()
    });

    const prevDelta = deltaForAttendance(prevMark);
    const nextDelta = deltaForAttendance(args.attendance);
    await adjustPrivateReliability(
      ctx,
      args.attendeeUserId,
      nextDelta.score - prevDelta.score,
      {
        attendedCount: nextDelta.attended - prevDelta.attended,
        noShowCount: nextDelta.noShow - prevDelta.noShow
      }
    );

    if (prevMark === "pending" && args.attendance === "attended") {
      await adjustPrivateReliability(ctx, userId, 2, {
        hostedCompletedCount: 1
      });
    }

    return { updated: true, attendance: args.attendance };
  }
});

async function scheduleRsvpConfirmationIfAllowed(
  ctx: MutationCtx,
  meetupId: Id<"meetups">,
  userId: Id<"users">,
  now: number
): Promise<boolean> {
  const alreadySentForMeetup = await ctx.db
    .query("meetupEmailLogs")
    .withIndex("by_user_meetup_kind", (q) =>
      q
        .eq("userId", userId)
        .eq("meetupId", meetupId)
        .eq("kind", "rsvp_confirmation")
    )
    .first();
  if (alreadySentForMeetup) {
    return false;
  }

  const recentEmails = await ctx.db
    .query("meetupEmailLogs")
    .withIndex("by_user_sentAt", (q) =>
      q.eq("userId", userId).gt("sentAt", now - 3_600_000)
    )
    .take(10);
  if (recentEmails.length >= 10) {
    return false;
  }

  await ctx.db.insert("meetupEmailLogs", {
    userId,
    meetupId,
    kind: "rsvp_confirmation",
    sentAt: now
  });
  await ctx.scheduler.runAfter(
    0,
    internal.meetupEmails.sendRsvpConfirmationEmail,
    { meetupId, userId }
  );
  return true;
}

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
    let meetupDoc: {
      _id: Id<"meetups">;
      hostUserId?: Id<"users">;
      startsAtIso: string;
      seatsTotal: number;
      status?: "active" | "cancelled";
      isOfficialSideEvent?: boolean;
    } | null = null;

    if (Object.prototype.hasOwnProperty.call(STATIC_MEETUP_CAPACITIES, meetupKey)) {
      capacityLimit = STATIC_MEETUP_CAPACITIES[meetupKey];
    } else {
      const normalizedId = ctx.db.normalizeId("meetups", meetupKey);
      const found = normalizedId ? await ctx.db.get(normalizedId) : null;
      if (!found || found.status === "cancelled") {
        throw new Error("Meetup not found or was cancelled.");
      }
      meetupDoc = found;
      capacityLimit = found.seatsTotal;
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

      if (prevStatus === "going" && nextStatus !== "going") {
        await recordGuestDropPenalty(ctx, userId, meetupDoc, now);
      }

      return { status: nextStatus };
    }

    if (existing && existing.status === args.status) {
      const nextGoingCount =
        args.status === "going"
          ? Math.max(0, counter.goingCount - 1)
          : counter.goingCount;
      await ctx.db.delete(existing._id);
      await ctx.db.patch(counter._id, {
        goingCount: nextGoingCount,
        interestedCount:
          args.status === "interested"
            ? Math.max(0, counter.interestedCount - 1)
            : counter.interestedCount,
        updatedAt: now
      });
      if (args.status === "going") {
        await recordGuestDropPenalty(ctx, userId, meetupDoc, now);
        await maybeNotifyWaitlistOnSeatOpen(ctx, {
          meetupDoc,
          prevGoingCount: counter.goingCount,
          nextGoingCount,
          capacityLimit,
          interestedCount: counter.interestedCount,
          droppedByUserId: userId,
          now
        });
      }
      return { status: null };
    }

    if (args.status === "going" && counter.goingCount >= capacityLimit) {
      throw new Error("This table is already full.");
    }

    if (existing) {
      const delta = computeMeetupDeltaForTransition(existing.status, args.status);
      const nextGoingCount = Math.max(0, counter.goingCount + delta.going);
      await ctx.db.patch(existing._id, {
        status: args.status,
        updatedAt: now
      });
      await ctx.db.patch(counter._id, {
        goingCount: nextGoingCount,
        interestedCount: Math.max(
          0,
          counter.interestedCount + delta.interested
        ),
        updatedAt: now
      });
      if (existing.status === "going" && args.status !== "going") {
        await recordGuestDropPenalty(ctx, userId, meetupDoc, now);
        await maybeNotifyWaitlistOnSeatOpen(ctx, {
          meetupDoc,
          prevGoingCount: counter.goingCount,
          nextGoingCount,
          capacityLimit,
          interestedCount: counter.interestedCount,
          droppedByUserId: userId,
          now
        });
      } else if (
        existing.status !== "going" &&
        args.status === "going" &&
        meetupDoc &&
        meetupDoc.hostUserId !== userId
      ) {
        await scheduleRsvpConfirmationIfAllowed(
          ctx,
          meetupDoc._id,
          userId,
          now
        );
      }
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
      attendance: "pending",
      updatedAt: now
    });
    await ctx.db.patch(counter._id, {
      goingCount: counter.goingCount + (args.status === "going" ? 1 : 0),
      interestedCount:
        counter.interestedCount + (args.status === "interested" ? 1 : 0),
      updatedAt: now
    });
    if (
      args.status === "going" &&
      meetupDoc &&
      meetupDoc.hostUserId !== userId
    ) {
      await scheduleRsvpConfirmationIfAllowed(
        ctx,
        meetupDoc._id,
        userId,
        now
      );
    }
    return { status: args.status };
  }
});
