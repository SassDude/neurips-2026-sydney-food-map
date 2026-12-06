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
    .index("by_venue_external", ["venueId", "externalId"])
    .index("by_venue_user", ["venueId", "addedByUserId"])
    .index("by_user_created", ["addedByUserId", "createdAt"]),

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
  })
    .index("by_startsAt", ["startsAtIso"])
    .index("by_hostUserId", ["hostUserId"]),

  // Real-time multi-user RSVPs (supports both signed-in users and live meetup IDs)
  meetupRsvps: defineTable({
    meetupKey: v.string(),
    userId: v.id("users"),
    status: v.union(v.literal("going"), v.literal("interested")),
    updatedAt: v.number()
  })
    .index("by_meetupKey", ["meetupKey"])
    .index("by_meetup_status", ["meetupKey", "status"])
    .index("by_userId", ["userId"])
    .index("by_meetup_user", ["meetupKey", "userId"]),

  meetupCounts: defineTable({
    meetupKey: v.string(),
    goingCount: v.number(),
    interestedCount: v.number(),
    updatedAt: v.number()
  }).index("by_meetupKey", ["meetupKey"]),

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
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_user_created", ["userId", "createdAt"]),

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
    createdAt: v.number()
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_timeWindow", ["timeWindow"])
    .index("by_userId", ["userId"]),

  // Restaurant owner claims & NeurIPS loyalty coupons
  restaurantClaims: defineTable({
    venueId: v.string(),
    ownerEmail: v.string(),
    contactName: v.string(),
    couponTitle: v.string(),
    couponCode: v.string(),
    submittedByUserId: v.optional(v.id("users")),
    status: v.union(
      v.literal("pending"),
      v.literal("verified"),
      v.literal("rejected")
    ),
    createdAt: v.number()
  })
    .index("by_venueId", ["venueId"])
    .index("by_venue_status", ["venueId", "status"])
    .index("by_venue_email", ["venueId", "ownerEmail"])
    .index("by_venue_user", ["venueId", "submittedByUserId"])
    .index("by_userId", ["submittedByUserId"]),

  // Personal Tried Passport & Diner Reviews (rating, comment, optional photo, return intent & companions)
  triedPlaces: defineTable({
    userId: v.id("users"),
    venueId: v.string(),
    authorName: v.optional(v.string()),
    authorHandle: v.optional(v.string()),
    rating: v.number(),
    note: v.string(),
    photoStorageId: v.optional(v.id("_storage")),
    wouldReturn: v.optional(
      v.union(v.literal("yes"), v.literal("maybe"), v.literal("no"))
    ),
    companions: v.optional(v.array(v.string())),
    dishes: v.optional(v.array(v.string())),
    visitCount: v.optional(v.number()),
    lastWaitTier: v.optional(
      v.union(
        v.literal("no_wait"),
        v.literal("wait_15"),
        v.literal("wait_30_plus")
      )
    ),
    visitHistory: v.optional(
      v.array(
        v.object({
          visitedAt: v.number(),
          rating: v.number(),
          note: v.optional(v.string()),
          companions: v.optional(v.array(v.string())),
          dishes: v.optional(v.array(v.string())),
          waitTier: v.optional(
            v.union(
              v.literal("no_wait"),
              v.literal("wait_15"),
              v.literal("wait_30_plus")
            )
          ),
          gpsVerified: v.optional(v.boolean())
        })
      )
    ),
    visitSource: v.optional(
      v.union(
        v.literal("manual"),
        v.literal("gps_checkin"),
        v.literal("gps_radar"),
        v.literal("converted_intent")
      )
    ),
    gpsVerified: v.optional(v.boolean()),
    distanceMeters: v.optional(v.number()),
    convertedFromIntent: v.optional(
      v.union(
        v.literal("saved"),
        v.literal("directions"),
        v.literal("booking"),
        v.literal("deal"),
        v.literal("roulette")
      )
    ),
    switchedFromVenueId: v.optional(v.string()),
    triedAt: v.number()
  })
    .index("by_userId", ["userId"])
    .index("by_user_venue", ["userId", "venueId"])
    .index("by_venue_triedAt", ["venueId", "triedAt"])
    .index("by_photoStorageId", ["photoStorageId"]),

  // Live crowdsourced venue wait-time check-ins (anonymized at query time, zero GPS)
  venueWaitReports: defineTable({
    userId: v.id("users"),
    venueId: v.string(),
    waitTier: v.union(
      v.literal("no_wait"),
      v.literal("wait_15"),
      v.literal("wait_30_plus")
    ),
    createdAt: v.number()
  })
    .index("by_venue_created", ["venueId", "createdAt"])
    .index("by_user_created", ["userId", "createdAt"])
    .index("by_createdAt", ["createdAt"]),

  // Opt-in Web Push notification device subscriptions (zero GPS)
  pushSubscriptions: defineTable({
    userId: v.id("users"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    userAgentLabel: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number()
  })
    .index("by_userId", ["userId"])
    .index("by_endpoint", ["endpoint"]),

  // Private per-user venue intents for conversion & detour tracking (stores zero raw GPS coords)
  venueIntents: defineTable({
    userId: v.id("users"),
    venueId: v.string(),
    intentType: v.union(
      v.literal("saved"),
      v.literal("directions"),
      v.literal("booking"),
      v.literal("deal"),
      v.literal("roulette")
    ),
    createdAt: v.number()
  })
    .index("by_userId", ["userId", "createdAt"])
    .index("by_user_venue_type", ["userId", "venueId", "intentType"]),

  // Aggregated per-venue diner review telemetry for RestaurantBench scoring
  venueReviewStats: defineTable({
    venueId: v.string(),
    count: v.number(),
    ratingSum: v.number(),
    positiveCount: v.number(),
    negativeCount: v.number(),
    photoCount: v.number(),
    commentCount: v.number(),
    updatedAt: v.number()
  }).index("by_venueId", ["venueId"]),

  // Per-user photo upload rate-limiting log
  photoUploadLogs: defineTable({
    userId: v.id("users"),
    createdAt: v.number()
  }).index("by_user_created", ["userId", "createdAt"]),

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
    .index("by_public", ["isPublic", "upvoteCount"])
    .index("by_userId", ["userId"]),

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

  // Daily auto-discovered trending food posts (Reddit r/FoodSydney, YouTube, social)
  trendingDiscoveries: defineTable({
    externalId: v.string(),
    city: v.string(),
    source: v.union(
      v.literal("reddit"),
      v.literal("youtube"),
      v.literal("tiktok"),
      v.literal("x")
    ),
    title: v.string(),
    url: v.string(),
    author: v.string(),
    score: v.number(),
    snippet: v.string(),
    matchedVenueId: v.optional(v.string()),
    publishedAt: v.string(),
    discoveredAt: v.number()
  })
    .index("by_city_discovered", ["city", "discoveredAt"])
    .index("by_externalId", ["externalId"]),

  // Multi-city expansion demand votes & crowd-submitted spot leads
  cityVotes: defineTable({
    citySlug: v.string(),
    voterKey: v.string(),
    spotSuggestion: v.optional(v.string()),
    socialUrl: v.optional(v.string()),
    createdAt: v.number()
  })
    .index("by_city", ["citySlug"])
    .index("by_city_voter", ["citySlug", "voterKey"]),

  cityVoteCounts: defineTable({
    citySlug: v.string(),
    verifiedCount: v.number(),
    updatedAt: v.number()
  }).index("by_city", ["citySlug"]),

  // Community-submitted venues (live user expansion across Sydney & upcoming cities)
  communityVenues: defineTable({
    city: v.string(),
    name: v.string(),
    neighborhood: v.string(),
    cuisine: v.string(),
    address: v.string(),
    lat: v.number(),
    lng: v.number(),
    price: v.string(),
    tips: v.string(),
    instagramHandle: v.optional(v.string()),
    sourceUrl: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("approved"),
        v.literal("rejected")
      )
    ),
    submittedByUserId: v.id("users"),
    submittedByName: v.string(),
    createdAt: v.number()
  })
    .index("by_city_created", ["city", "createdAt"])
    .index("by_city_status_created", ["city", "status", "createdAt"])
    .index("by_user", ["submittedByUserId", "createdAt"]),

  // Privacy-safe outbound referral & spot click telemetry (zero PII)
  clickEvents: defineTable({
    eventType: v.union(
      v.literal("referral_first_table"),
      v.literal("referral_eatclub"),
      v.literal("booking_click"),
      v.literal("share_near_me"),
      v.literal("venue_open")
    ),
    targetId: v.string(),
    label: v.string(),
    createdAt: v.number()
  }).index("by_type_created", ["eventType", "createdAt"]),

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
