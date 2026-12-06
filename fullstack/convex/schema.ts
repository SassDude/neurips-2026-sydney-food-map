import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

export default defineSchema({
  ...authTables,

  // Live venue status, Google ratings, and daily open-status overrides
  venues: defineTable({
    venueId: v.string(),
    name: v.string(),
    address: v.string(),
    cuisine: v.string(),
    neighborhood: v.string(),
    googlePlaceId: v.optional(v.string()),
    businessStatus: v.union(
      v.literal("OPERATIONAL"),
      v.literal("CLOSED_TEMPORARILY"),
      v.literal("CLOSED_PERMANENTLY"),
      v.literal("UNVERIFIED")
    ),
    googleRating: v.optional(v.number()),
    googleReviews: v.optional(v.number()),
    sentimentScore: v.optional(v.number()),
    hot30d: v.boolean(),
    hoursSummary: v.optional(v.string()),
    lastVerifiedAt: v.number()
  })
    .index("by_venueId", ["venueId"])
    .index("by_status", ["businessStatus"]),

  // Embedded TikToks, Instagram Reels, and YouTube food reviews attached to venues
  venueMedia: defineTable({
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
    thumbnailUrl: v.optional(v.string()),
    addedByUserId: v.optional(v.id("users")),
    createdAt: v.number()
  })
    .index("by_venueId", ["venueId"])
    .index("by_venue_external", ["venueId", "externalId"]),

  // Daily indexed best reviews for still-open venues
  venueReviews: defineTable({
    venueId: v.string(),
    source: v.union(
      v.literal("google"),
      v.literal("x"),
      v.literal("tiktok"),
      v.literal("instagram"),
      v.literal("user")
    ),
    author: v.string(),
    rating: v.optional(v.number()),
    snippet: v.string(),
    sourceUrl: v.optional(v.string()),
    publishedAt: v.string(),
    indexedAt: v.number()
  }).index("by_venueId", ["venueId"]),

  // Cross-device Saved Places per authenticated user
  savedPlaces: defineTable({
    userId: v.id("users"),
    venueId: v.string(),
    folder: v.string(),
    note: v.optional(v.string()),
    sourceLink: v.optional(v.string()),
    createdAt: v.number()
  })
    .index("by_userId", ["userId"])
    .index("by_user_venue", ["userId", "venueId"]),

  // Community-hosted Meetups & First Table / EatClub Group Tables
  meetups: defineTable({
    hostUserId: v.optional(v.id("users")),
    hostName: v.string(),
    venueId: v.optional(v.string()),
    venueName: v.string(),
    neighborhood: v.string(),
    title: v.string(),
    description: v.string(),
    startsAtIso: v.string(),
    dateGroup: v.string(),
    timeLabel: v.string(),
    seatsTotal: v.number(),
    bookingMode: v.union(
      v.literal("standard"),
      v.literal("host_first_table"),
      v.literal("host_eatclub"),
      v.literal("official_side_event")
    ),
    dealNote: v.optional(v.string()),
    externalUrl: v.optional(v.string()),
    sourceLabel: v.string(),
    isOfficialSideEvent: v.boolean(),
    createdAt: v.number()
  }).index("by_startsAt", ["startsAtIso"]),

  // Real-time multi-user RSVPs (supports both signed-in users and live meetup IDs)
  meetupRsvps: defineTable({
    meetupKey: v.string(),
    userId: v.id("users"),
    status: v.union(v.literal("going"), v.literal("interested")),
    updatedAt: v.number()
  })
    .index("by_meetupKey", ["meetupKey"])
    .index("by_userId", ["userId"])
    .index("by_meetup_user", ["meetupKey", "userId"]),

  // Maple-style candid IRL food & table Snapshots
  snapshots: defineTable({
    userId: v.optional(v.id("users")),
    authorName: v.string(),
    authorHandle: v.string(),
    venueId: v.string(),
    venueName: v.string(),
    neighborhood: v.string(),
    imageUrl: v.string(),
    caption: v.string(),
    vibeTag: v.string(),
    createdAt: v.number()
  }).index("by_createdAt", ["createdAt"]),

  // Timeleft-style NeurIPS Week Table Drops
  tableDrops: defineTable({
    userId: v.optional(v.id("users")),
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
    socials: v.optional(
      v.object({
        affiliation: v.optional(v.string()),
        xHandle: v.optional(v.string()),
        scholarUrl: v.optional(v.string()),
        githubUrl: v.optional(v.string()),
        linkedinUrl: v.optional(v.string()),
        websiteUrl: v.optional(v.string())
      })
    ),
    createdAt: v.number()
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_timeWindow", ["timeWindow"]),

  // Extended attendee profile: socials, research scholar link & affiliation
  userProfiles: defineTable({
    userId: v.id("users"),
    displayName: v.optional(v.string()),
    affiliation: v.optional(v.string()),
    xHandle: v.optional(v.string()),
    scholarUrl: v.optional(v.string()),
    githubUrl: v.optional(v.string()),
    linkedinUrl: v.optional(v.string()),
    websiteUrl: v.optional(v.string()),
    updatedAt: v.number()
  }).index("by_userId", ["userId"]),

  // Post-match dinner table lifecycle state (confirmations, reveal, captain, booking, chat)
  tableMatches: defineTable({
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
    ),
    updatedAt: v.number()
  }).index("by_matchKey", ["matchKey"]),

  // Restaurant owner claims & NeurIPS loyalty coupons
  restaurantClaims: defineTable({
    venueId: v.string(),
    ownerEmail: v.string(),
    contactName: v.string(),
    couponTitle: v.string(),
    couponCode: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("verified"),
      v.literal("rejected")
    ),
    createdAt: v.number()
  }).index("by_venueId", ["venueId"]),

  // Personal Tried Passport (track every spot you have tried with 1-5 rating & note)
  triedPlaces: defineTable({
    userId: v.id("users"),
    venueId: v.string(),
    rating: v.number(),
    note: v.string(),
    triedAt: v.number()
  })
    .index("by_userId", ["userId"])
    .index("by_user_venue", ["userId", "venueId"]),

  // User-created custom lists (Public or Private) + Upvoting
  userLists: defineTable({
    userId: v.optional(v.id("users")),
    authorName: v.string(),
    authorHandle: v.string(),
    title: v.string(),
    description: v.string(),
    venueIds: v.array(v.string()),
    isPublic: v.boolean(),
    upvoteCount: v.number(),
    createdAt: v.number()
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_public", ["isPublic", "upvoteCount"]),

  listUpvotes: defineTable({
    listId: v.id("userLists"),
    userId: v.id("users"),
    createdAt: v.number()
  })
    .index("by_list_user", ["listId", "userId"])
    .index("by_userId", ["userId"]),

  // Synced .ics calendar busy blocks per user
  calendarEvents: defineTable({
    userId: v.id("users"),
    title: v.string(),
    startMs: v.number(),
    endMs: v.number()
  }).index("by_userId", ["userId"]),

  // Daily Google Places open-status & review refresh audit log
  cronLogs: defineTable({
    jobName: v.string(),
    status: v.union(v.literal("ok"), v.literal("skipped"), v.literal("error")),
    refreshedCount: v.number(),
    closedDetected: v.array(v.string()),
    message: v.string(),
    ranAt: v.number()
  }).index("by_ranAt", ["ranAt"])
});
