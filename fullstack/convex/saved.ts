import {
  internalMutation,
  internalQuery,
  mutation,
  query
} from "./_generated/server";
import { v } from "convex/values";
import { getActiveAuthUserId } from "./authHelpers";
import {
  cleanBoundedText,
  MAX_USER_BOOKINGS,
  parseCityLocalDateTimeMs,
  selectDueBookingReminderWindow,
  validateBookingGuests,
  validateOptionalHttpsBookingUrl
} from "./validation";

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

export const listMyBookings = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return [];

    const rows = await ctx.db
      .query("userBookings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(MAX_USER_BOOKINGS);

    return rows
      .sort((a, b) => a.startsAtMs - b.startsAtMs)
      .map((row) => ({
        id: row.bookingKey,
        venueId: row.venueId,
        venueName: row.venueName,
        city: row.city,
        neighborhood: row.neighborhood,
        dateTimeLocal: row.dateTimeLocal,
        startsAtMs: row.startsAtMs,
        guests: row.guests,
        ...(row.provider ? { provider: row.provider } : {}),
        ...(row.bookingUrl ? { bookingUrl: row.bookingUrl } : {}),
        ...(row.notes ? { notes: row.notes } : {}),
        createdAt: row.createdAt
      }));
  }
});

export const upsertMyBooking = mutation({
  args: {
    bookingKey: v.string(),
    venueId: v.string(),
    venueName: v.string(),
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    neighborhood: v.string(),
    dateTimeLocal: v.string(),
    guests: v.number(),
    provider: v.optional(v.string()),
    bookingUrl: v.optional(v.string()),
    notes: v.optional(v.string())
  },
  returns: v.object({ saved: v.boolean(), bookingKey: v.string() }),
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }

    const bookingKey = cleanBoundedText(args.bookingKey, 120, "bookingKey", 1);
    const venueId = cleanBoundedText(args.venueId, 80, "venueId", 1);
    const venueName = cleanBoundedText(args.venueName, 120, "venueName", 1);
    const neighborhood = cleanBoundedText(
      args.neighborhood || "Sydney",
      80,
      "neighborhood",
      1
    );
    const dateTimeLocal = cleanBoundedText(
      args.dateTimeLocal,
      32,
      "dateTimeLocal",
      10
    );
    const startsAtMs = parseCityLocalDateTimeMs(dateTimeLocal, args.city);
    const guests = validateBookingGuests(args.guests);
    const provider = args.provider
      ? cleanBoundedText(args.provider, 60, "provider", 1)
      : undefined;
    const bookingUrl = validateOptionalHttpsBookingUrl(args.bookingUrl);
    const notes = args.notes
      ? cleanBoundedText(args.notes, 280, "notes", 1)
      : undefined;

    const existing = await ctx.db
      .query("userBookings")
      .withIndex("by_user_key", (q) =>
        q.eq("userId", userId).eq("bookingKey", bookingKey)
      )
      .unique();

    const now = Date.now();
    if (existing) {
      const timeChanged = existing.dateTimeLocal !== dateTimeLocal;
      await ctx.db.patch(existing._id, {
        venueId,
        venueName,
        city: args.city,
        neighborhood,
        dateTimeLocal,
        startsAtMs,
        guests,
        provider,
        bookingUrl,
        notes,
        ...(timeChanged
          ? { reminder2hSentAt: undefined, reminder30mSentAt: undefined }
          : {}),
        updatedAt: now
      });
      return { saved: true, bookingKey };
    }

    const myExisting = await ctx.db
      .query("userBookings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(MAX_USER_BOOKINGS + 1);
    if (myExisting.length >= MAX_USER_BOOKINGS) {
      const sortedOldest = [...myExisting].sort(
        (a, b) => a.startsAtMs - b.startsAtMs
      );
      if (sortedOldest[0] && sortedOldest[0].startsAtMs < now - 24 * 3_600_000) {
        await ctx.db.delete(sortedOldest[0]._id);
      } else {
        throw new Error(
          `Saved bookings limit reached (${MAX_USER_BOOKINGS} bookings).`
        );
      }
    }

    await ctx.db.insert("userBookings", {
      userId,
      bookingKey,
      venueId,
      venueName,
      city: args.city,
      neighborhood,
      dateTimeLocal,
      startsAtMs,
      guests,
      provider,
      bookingUrl,
      notes,
      createdAt: now,
      updatedAt: now
    });
    return { saved: true, bookingKey };
  }
});

export const removeMyBooking = mutation({
  args: { bookingKey: v.string() },
  returns: v.object({ removed: v.boolean() }),
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }

    const bookingKey = cleanBoundedText(args.bookingKey, 120, "bookingKey", 1);
    const existing = await ctx.db
      .query("userBookings")
      .withIndex("by_user_key", (q) =>
        q.eq("userId", userId).eq("bookingKey", bookingKey)
      )
      .unique();

    if (!existing) {
      return { removed: false };
    }
    await ctx.db.delete(existing._id);
    return { removed: true };
  }
});

export const listDueBookingReminders = internalQuery({
  args: {},
  handler: async (ctx) => {
    const nowMs = Date.now();
    const minMs = nowMs - 5 * 60_000;
    const maxMs = nowMs + 135 * 60_000;

    const candidates = await ctx.db
      .query("userBookings")
      .withIndex("by_startsAtMs", (q) =>
        q.gte("startsAtMs", minMs).lte("startsAtMs", maxMs)
      )
      .take(100);

    const due = [];
    for (const row of candidates) {
      const window = selectDueBookingReminderWindow(
        row.startsAtMs,
        nowMs,
        row.reminder2hSentAt,
        row.reminder30mSentAt
      );
      if (!window) continue;
      due.push({
        bookingDocId: row._id,
        userId: row.userId,
        bookingKey: row.bookingKey,
        venueId: row.venueId,
        venueName: row.venueName,
        city: row.city,
        neighborhood: row.neighborhood,
        dateTimeLocal: row.dateTimeLocal,
        startsAtMs: row.startsAtMs,
        guests: row.guests,
        window
      });
    }
    return due;
  }
});

export const markBookingReminderSent = internalMutation({
  args: {
    bookingDocId: v.id("userBookings"),
    window: v.union(v.literal("2h"), v.literal("30m"))
  },
  returns: v.object({ marked: v.boolean() }),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.bookingDocId);
    if (!row) return { marked: false };
    if (args.window === "2h") {
      if (row.reminder2hSentAt) return { marked: false };
      await ctx.db.patch(row._id, { reminder2hSentAt: Date.now() });
      return { marked: true };
    }
    if (row.reminder30mSentAt) return { marked: false };
    await ctx.db.patch(row._id, { reminder30mSentAt: Date.now() });
    return { marked: true };
  }
});
