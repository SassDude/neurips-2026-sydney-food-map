import { reviewFields, proof, reviewState } from "./reviewSignals";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

export default defineSchema({
  ...authTables,

  reviewQueue: defineTable({
    ...reviewFields,
    city: v.optional(v.string()),
    venueDraft: v.optional(v.object({ name: v.string(), city: v.string() })),
    key: v.string(),
    state: reviewState,
    parentUrl: v.optional(v.string()), section: v.optional(v.string()),
    score: v.optional(v.number()), reasons: v.optional(v.array(v.string())),
    evidence: v.optional(v.array(proof)), category: v.optional(v.string()),
    reviewedAt: v.optional(v.number()), aiLabel: v.optional(v.string()),
    mentionId: v.optional(v.id("approvedMentions")),
    createdVenue: v.optional(v.id("communityVenues")),
    automatic: v.optional(v.string()),
    priority: v.optional(v.number()),
    moderator: v.optional(v.id("users"))
  }).index("by_key", ["key"]).index("by_state", ["state"])
    .index("by_state_priority", ["state", "priority"]),

  approvedMentions: defineTable({
    venueName: v.optional(v.string()),
    venueId: v.string(), city: v.string(), author: v.string(), url: v.string(),
    dishes: v.array(v.string()), sponsored: v.boolean(), publishedMs: v.number()
  }).index("by_url", ["url"]).index("by_venue", ["venueId"]).index("by_city_date", ["city", "publishedMs"]),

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

  // Embedded TikToks, Instagram Reels/Posts, and YouTube food reviews attached to venues
  venueMedia: defineTable({
    venueId: v.string(),
    mediaType: v.union(
      v.literal("tiktok_video"),
      v.literal("instagram_reel"),
      v.literal("instagram_post"),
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
    .index("by_user_created", ["addedByUserId", "createdAt"])
    .index("by_createdAt", ["createdAt"]),

  // Daily indexed best reviews for still-open venues
  venueReviews: defineTable({
    venueId: v.string(),
    source: v.union(
      v.literal("google"),
      v.literal("x"),
      v.literal("tiktok"),
      v.literal("instagram"),
      v.literal("user"),
      v.literal("yelp"),
      v.literal("zomato"),
      v.literal("foursquare"),
      v.literal("tripadvisor"),
      v.literal("opentable")
    ),
    author: v.string(),
    rating: v.optional(v.number()),
    snippet: v.string(),
    sourceUrl: v.optional(v.string()),
    publishedAt: v.string(),
    indexedAt: v.number()
  }).index("by_venueId", ["venueId"]),

  // Multi-platform dining metadata synced daily (Yelp, Zomato, OpenTable, Foursquare, TripAdvisor, OSM)
  venueIntegrations: defineTable({
    venueId: v.string(),
    provider: v.union(
      v.literal("yelp"),
      v.literal("zomato"),
      v.literal("opentable"),
      v.literal("foursquare"),
      v.literal("tripadvisor"),
      v.literal("osm")
    ),
    externalId: v.optional(v.string()),
    rating: v.optional(v.number()),
    maxRating: v.optional(v.number()),
    reviewCount: v.optional(v.number()),
    price: v.optional(v.string()),
    url: v.string(),
    isClosed: v.optional(v.boolean()),
    statusNote: v.optional(v.string()),
    metadataJson: v.optional(v.string()),
    syncedAt: v.number()
  })
    .index("by_venueId", ["venueId"])
    .index("by_venue_provider", ["venueId", "provider"]),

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
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne"))),
    conference: v.optional(v.string()),
    hostXHandle: v.optional(v.string()),
    tweetOptIn: v.optional(v.boolean()),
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
    lumaUrl: v.optional(v.string()),
    guestNote: v.optional(v.string()),
    sourceLabel: v.string(),
    isOfficialSideEvent: v.boolean(),
    xAuthorId: v.optional(v.string()),
    sourceTweetId: v.optional(v.string()),
    status: v.optional(v.union(v.literal("active"), v.literal("cancelled"))),
    cancelledAt: v.optional(v.number()),
    reminderSentAt: v.optional(v.number()),
    createdAt: v.number()
  })
    .index("by_startsAt", ["startsAtIso"])
    .index("by_hostUserId", ["hostUserId"])
    .index("by_xAuthorId", ["xAuthorId"])
    .index("by_sourceTweetId", ["sourceTweetId"])
    .index("by_host_status", ["hostUserId", "status"])
    .index("by_host_createdAt", ["hostUserId", "createdAt"]),

  // Lightweight confirmed-guests-only coordination messages for a live table
  meetupMessages: defineTable({
    meetupId: v.id("meetups"),
    userId: v.id("users"),
    authorName: v.string(),
    authorHandle: v.string(),
    isHost: v.boolean(),
    body: v.string(),
    createdAt: v.number()
  })
    .index("by_meetup_created", ["meetupId", "createdAt"])
    .index("by_user_created", ["userId", "createdAt"]),

  // Real-time multi-user RSVPs (supports both signed-in users and live meetup IDs)
  meetupRsvps: defineTable({
    meetupKey: v.string(),
    userId: v.id("users"),
    status: v.union(v.literal("going"), v.literal("interested")),
    attendance: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("attended"),
        v.literal("no_show"),
        v.literal("excused")
      )
    ),
    attendanceMarkedAt: v.optional(v.number()),
    updatedAt: v.number()
  })
    .index("by_meetupKey", ["meetupKey"])
    .index("by_meetup_status", ["meetupKey", "status"])
    .index("by_userId", ["userId"])
    .index("by_meetup_user", ["meetupKey", "userId"]),

  // STRICTLY PRIVATE internal reliability ranking (never returned by public queries or shown to users)
  userReliability: defineTable({
    userId: v.id("users"),
    score: v.number(),
    attendedCount: v.number(),
    noShowCount: v.number(),
    lateCancelCount: v.number(),
    earlyCancelCount: v.number(),
    hostCancelCount: v.number(),
    hostedCompletedCount: v.number(),
    updatedAt: v.number()
  }).index("by_userId", ["userId"]),

  meetupCounts: defineTable({
    meetupKey: v.string(),
    goingCount: v.number(),
    interestedCount: v.number(),
    backfillState: v.optional(
      v.union(v.literal("backfilling"), v.literal("ready"))
    ),
    backfillCursor: v.optional(v.union(v.string(), v.null())),
    backfillCutoffCreationTime: v.optional(v.number()),
    backfillScannedUpTo: v.optional(v.number()),
    backfillScannedLastId: v.optional(v.string()),
    backfillRunId: v.optional(v.number()),
    goingDelta: v.optional(v.number()),
    interestedDelta: v.optional(v.number()),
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
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne"))),
    conference: v.optional(v.string()),
    tweetOptIn: v.optional(v.boolean()),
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
    researchTrack: v.optional(v.string()),
    savedVenueIds: v.optional(v.array(v.string())),
    triedVenueIds: v.optional(v.array(v.string())),
    socials: v.optional(
      v.object({
        affiliation: v.optional(v.string()),
        researchTrack: v.optional(v.string()),
        xHandle: v.optional(v.string()),
        scholarUrl: v.optional(v.string()),
        githubUrl: v.optional(v.string()),
        linkedinUrl: v.optional(v.string()),
        websiteUrl: v.optional(v.string())
      })
    ),
    xAuthorId: v.optional(v.string()),
    sourceTweetId: v.optional(v.string()),
    createdAt: v.number()
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_timeWindow", ["timeWindow"])
    .index("by_userId", ["userId"])
    .index("by_xAuthorId", ["xAuthorId"])
    .index("by_xAuthor_window", ["xAuthorId", "timeWindow"]),

  // Extended attendee profile: socials, research scholar link & affiliation
  userProfiles: defineTable({
    userId: v.id("users"),
    displayName: v.optional(v.string()),
    affiliation: v.optional(v.string()),
    researchTrack: v.optional(v.string()),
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
    captainUserId: v.optional(v.id("users")),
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
  })
    .index("by_matchKey", ["matchKey"])
    .index("by_timeWindow", ["timeWindow"]),

  // Restaurant owner claims & NeurIPS loyalty coupons
  restaurantClaims: defineTable({
    correction: v.optional(v.object({
      topic: v.string(), address: v.string(), role: v.string(), source: v.string(),
      date: v.string(), submittedAt: v.number()
    })),
    correctionRevision: v.optional(v.number()),
    reviewReason: v.optional(v.string()),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    authorityConfirmed: v.optional(v.boolean()),
    venueId: v.string(),
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne"))),
    ownerEmail: v.string(),
    contactName: v.string(),
    couponTitle: v.string(),
    couponCode: v.string(),
    rewardType: v.optional(
      v.union(
        v.literal("percent_off"),
        v.literal("amount_off"),
        v.literal("free_item"),
        v.literal("custom")
      )
    ),
    discountPercent: v.optional(v.number()),
    discountAmountAud: v.optional(v.number()),
    freeItemName: v.optional(v.string()),
    qualifierType: v.optional(
      v.union(
        v.literal("instant"),
        v.literal("meal_count"),
        v.literal("spend_threshold")
      )
    ),
    requiredMeals: v.optional(v.number()),
    requiredSpendAud: v.optional(v.number()),
    spendMode: v.optional(
      v.union(v.literal("cumulative"), v.literal("single_visit"))
    ),
    venueNotes: v.optional(v.string()),
    hoursOverride: v.optional(v.string()),
    bookingUrlOverride: v.optional(v.string()),
    instagramOverride: v.optional(v.string()),
    offerRadiusKm: v.optional(v.number()),
    submittedByUserId: v.optional(v.id("users")),
    status: v.union(
      v.literal("pending"),
      v.literal("verified"),
      v.literal("rejected")
    ),
    verifiedAt: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
    createdAt: v.number()
  })
    .index("by_venueId", ["venueId"])
    .index("by_venue_status", ["venueId", "status"])
    .index("by_status_correction", ["status", "correctionRevision"])
    .index("by_status_city", ["status", "city"])
    .index("by_venue_email", ["venueId", "ownerEmail"])
    .index("by_venue_user", ["venueId", "submittedByUserId"])
    .index("by_userId", ["submittedByUserId"])
    .index("by_status", ["status"]),

  // Verified shop-owner offers & coupons with proximity targeting
  venueOffers: defineTable({
    claimId: v.id("restaurantClaims"),
    ownerUserId: v.id("users"),
    venueId: v.string(),
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    venueName: v.string(),
    neighborhood: v.string(),
    lat: v.number(),
    lng: v.number(),
    title: v.string(),
    description: v.optional(v.string()),
    couponCode: v.string(),
    badgeLabel: v.optional(v.string()),
    rewardType: v.optional(
      v.union(
        v.literal("percent_off"),
        v.literal("amount_off"),
        v.literal("free_item"),
        v.literal("custom")
      )
    ),
    discountPercent: v.optional(v.number()),
    discountAmountAud: v.optional(v.number()),
    freeItemName: v.optional(v.string()),
    qualifierType: v.optional(
      v.union(
        v.literal("instant"),
        v.literal("meal_count"),
        v.literal("spend_threshold")
      )
    ),
    requiredMeals: v.optional(v.number()),
    requiredSpendAud: v.optional(v.number()),
    spendMode: v.optional(
      v.union(v.literal("cumulative"), v.literal("single_visit"))
    ),
    staffPinCode: v.optional(v.string()),
    redemptionCount: v.optional(v.number()),
    radiusKm: v.number(),
    targetMode: v.union(v.literal("nearby"), v.literal("all")),
    active: v.boolean(),
    expiresAt: v.optional(v.number()),
    broadcastCount: v.number(),
    lastBroadcastAt: v.optional(v.number()),
    lastBroadcastReach: v.optional(v.number()),
    redemptionClicks: v.number(),
    createdAt: v.number(),
    updatedAt: v.number()
  })
    .index("by_venueId", ["venueId"])
    .index("by_city_active", ["city", "active", "createdAt"])
    .index("by_ownerUserId", ["ownerUserId"])
    .index("by_claimId", ["claimId"]),

  // Diner opt-in subscriptions for nearby (within X km) or city-wide shop offers
  offerSubscriptions: defineTable({
    userId: v.id("users"),
    email: v.optional(v.string()),
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    enabled: v.boolean(),
    notifyMode: v.union(v.literal("nearby_only"), v.literal("all_city")),
    radiusKm: v.number(),
    channelPush: v.boolean(),
    channelEmail: v.boolean(),
    coarseLat: v.optional(v.number()),
    coarseLng: v.optional(v.number()),
    areaLabel: v.optional(v.string()),
    lastNotifiedAt: v.optional(v.number()),
    unsubscribeToken: v.string(),
    updatedAt: v.number(),
    createdAt: v.number()
  })
    .index("by_userId", ["userId"])
    .index("by_city_enabled", ["city", "enabled"])
    .index("by_unsubscribeToken", ["unsubscribeToken"]),

  // Audit & rate-limit log for shop-owner offer broadcasts
  offerBroadcastLogs: defineTable({
    offerId: v.id("venueOffers"),
    venueId: v.string(),
    ownerUserId: v.id("users"),
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    targetMode: v.union(v.literal("nearby"), v.literal("all")),
    radiusKm: v.number(),
    matchedSubscribers: v.number(),
    pushSent: v.number(),
    emailsSent: v.number(),
    createdAt: v.number()
  })
    .index("by_offer_created", ["offerId", "createdAt"])
    .index("by_venue_created", ["venueId", "createdAt"])
    .index("by_owner_created", ["ownerUserId", "createdAt"]),

  // Diner punch-card & spend-milestone loyalty progress per offer
  offerLoyaltyProgress: defineTable({
    userId: v.id("users"),
    offerId: v.id("venueOffers"),
    venueId: v.string(),
    mealsLogged: v.number(),
    spendLoggedAud: v.number(),
    totalMealsAllTime: v.number(),
    totalSpendAllTimeAud: v.number(),
    unlockedRewards: v.number(),
    redeemedCount: v.number(),
    lastStampAt: v.optional(v.number()),
    lastRedeemedAt: v.optional(v.number()),
    recentEntries: v.optional(
      v.array(
        v.object({
          loggedAt: v.number(),
          mealsDelta: v.number(),
          spendDeltaAud: v.number(),
          note: v.optional(v.string()),
          verifiedByStaff: v.optional(v.boolean())
        })
      )
    ),
    updatedAt: v.number(),
    createdAt: v.number()
  })
    .index("by_userId", ["userId"])
    .index("by_user_offer", ["userId", "offerId"])
    .index("by_offerId", ["offerId"]),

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
        v.literal("converted_intent"),
        v.literal("google_import")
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
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne"))),
    authorName: v.string(),
    authorHandle: v.string(),
    title: v.string(),
    description: v.string(),
    venueIds: v.array(v.string()),
    customPlaces: v.optional(
      v.array(
        v.object({
          id: v.string(),
          name: v.string(),
          neighborhood: v.optional(v.string()),
          cuisine: v.optional(v.string()),
          address: v.optional(v.string()),
          lat: v.optional(v.number()),
          lng: v.optional(v.number()),
          note: v.optional(v.string()),
          sourceUrl: v.optional(v.string()),
          sourcePlatform: v.optional(
            v.union(
              v.literal("manual"),
              v.literal("csv"),
              v.literal("google_maps"),
              v.literal("tiktok"),
              v.literal("instagram"),
              v.literal("youtube")
            )
          )
        })
      )
    ),
    attachedVideos: v.optional(
      v.array(
        v.object({
          venueId: v.optional(v.string()),
          placeName: v.string(),
          platform: v.union(
            v.literal("tiktok"),
            v.literal("instagram"),
            v.literal("youtube")
          ),
          externalId: v.string(),
          url: v.string(),
          embedUrl: v.string(),
          author: v.optional(v.string()),
          caption: v.optional(v.string()),
          thumbnailUrl: v.optional(v.string())
        })
      )
    ),
    isPublic: v.boolean(),
    collaborative: v.optional(v.boolean()),
    inviteCode: v.optional(v.string()),
    lastEditedByName: v.optional(v.string()),
    lastEditedByHandle: v.optional(v.string()),
    lastEditedAt: v.optional(v.number()),
    lastPushNotifiedAt: v.optional(v.number()),
    upvoteCount: v.number(),
    exportCount: v.optional(v.number()),
    lastExportedAt: v.optional(v.number()),
    createdAt: v.number()
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_public", ["isPublic", "upvoteCount"])
    .index("by_userId", ["userId"]),

  listCollaborators: defineTable({
    listId: v.id("userLists"),
    userId: v.id("users"),
    displayName: v.string(),
    handle: v.string(),
    role: v.literal("editor"),
    joinedAt: v.number()
  })
    .index("by_listId", ["listId"])
    .index("by_userId", ["userId"])
    .index("by_list_user", ["listId", "userId"]),

  listSpotVotes: defineTable({
    listId: v.id("userLists"),
    spotKey: v.string(),
    userId: v.id("users"),
    displayName: v.string(),
    handle: v.string(),
    vote: v.union(
      v.literal("must_go"),
      v.literal("maybe"),
      v.literal("pass")
    ),
    note: v.optional(v.string()),
    updatedAt: v.number()
  })
    .index("by_list", ["listId"])
    .index("by_list_spot_user", ["listId", "spotKey", "userId"])
    .index("by_user", ["userId"]),

  listUpvotes: defineTable({
    listId: v.id("userLists"),
    userId: v.id("users"),
    createdAt: v.number()
  })
    .index("by_list_user", ["listId", "userId"])
    .index("by_userId", ["userId"]),

  // Google Maps list export tracking (rate-limited audit log + per-list counters)
  listExports: defineTable({
    listKey: v.string(),
    listTitle: v.string(),
    format: v.union(
      v.literal("kml"),
      v.literal("csv"),
      v.literal("google_maps_route"),
      v.literal("google_maps_links")
    ),
    spotCount: v.number(),
    exportedByUserId: v.optional(v.id("users")),
    exporterKey: v.string(),
    exportedAt: v.number()
  })
    .index("by_listKey_exportedAt", ["listKey", "exportedAt"])
    .index("by_exporter_exportedAt", ["exporterKey", "exportedAt"])
    .index("by_exportedAt", ["exportedAt"]),

  listExportCounts: defineTable({
    listKey: v.string(),
    exportCount: v.number(),
    lastExportedAt: v.number()
  }).index("by_listKey", ["listKey"]),

  // Synced .ics calendar busy blocks per user
  calendarEvents: defineTable({
    userId: v.id("users"),
    title: v.string(),
    startMs: v.number(),
    endMs: v.number()
  }).index("by_userId", ["userId"]),

  // Daily auto-discovered trending food posts (Reddit r/FoodSydney, YouTube, editorial press, social)
  trendingDiscoveries: defineTable({
    externalId: v.string(),
    city: v.string(),
    source: v.union(
      v.literal("reddit"),
      v.literal("youtube"),
      v.literal("tiktok"),
      v.literal("x"),
      v.literal("editorial")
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
    backfillState: v.optional(
      v.union(v.literal("backfilling"), v.literal("ready"))
    ),
    backfillCursor: v.optional(v.union(v.string(), v.null())),
    backfillCutoffCreationTime: v.optional(v.number()),
    backfillScannedLastVoterKey: v.optional(v.string()),
    backfillRunId: v.optional(v.number()),
    liveDelta: v.optional(v.number()),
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
    submittedByUserId: v.optional(v.id("users")),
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
      v.literal("venue_open"),
      v.literal("integration_click"),
      v.literal("session_start"),
      v.literal("tab_switch"),
      v.literal("filter_use"),
      v.literal("directions_click"),
      v.literal("save_toggle"),
      v.literal("roulette_spin"),
      v.literal("auth_open"),
      v.literal("list_export"),
      v.literal("watch_play"),
      v.literal("feedback_open"),
      v.literal("feedback_submit"),
      v.literal("city_switch"),
      v.literal("inapp_open_external")
    ),
    targetId: v.string(),
    label: v.string(),
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne"))),
    createdAt: v.number()
  })
    .index("by_type_created", ["eventType", "createdAt"])
    .index("by_createdAt", ["createdAt"]),

  // User feedback & bug reports queued or auto-filed as GitHub PRs
  userFeedback: defineTable({
    feedbackKey: v.string(),
    category: v.union(
      v.literal("bug"),
      v.literal("feature"),
      v.literal("wrong_info"),
      v.literal("missing_spot"),
      v.literal("ux")
    ),
    rating: v.optional(v.number()),
    title: v.string(),
    details: v.string(),
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    activeTab: v.optional(v.string()),
    pagePath: v.optional(v.string()),
    venueId: v.optional(v.string()),
    venueName: v.optional(v.string()),
    viewport: v.optional(v.union(v.literal("mobile"), v.literal("desktop"))),
    inAppBrowser: v.optional(v.string()),
    userId: v.optional(v.id("users")),
    authorHandle: v.optional(v.string()),
    privateContact: v.optional(v.string()),
    attachTokenHash: v.optional(v.string()),
    sourceTweetId: v.optional(v.string()),
    sourceTweetUrl: v.optional(v.string()),
    status: v.union(
      v.literal("queued"),
      v.literal("pr_opened"),
      v.literal("triaged"),
      v.literal("resolved")
    ),
    prNumber: v.optional(v.number()),
    prUrl: v.optional(v.string()),
    branchName: v.optional(v.string()),
    notifiedAt: v.optional(v.number()),
    createdAt: v.number()
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_status_createdAt", ["status", "createdAt"])
    .index("by_feedbackKey", ["feedbackKey"])
    .index("by_sourceTweetId", ["sourceTweetId"]),

  // Zero-PII session drop-off & D0/D1/D7 retention summary (sent via /api/telemetry sendBeacon)
  sessionSummaries: defineTable({
    visitId: v.string(),
    cohortDay: v.string(),
    visitDay: v.string(),
    daysSinceFirst: v.number(),
    visitNumber: v.number(),
    returnGapBucket: v.union(
      v.literal("first"),
      v.literal("<1h"),
      v.literal("1-6h"),
      v.literal("6-24h"),
      v.literal("1-3d"),
      v.literal("3d+")
    ),
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    entryReferrer: v.string(),
    inAppBrowser: v.string(),
    viewport: v.union(v.literal("mobile"), v.literal("desktop")),
    dwellSec: v.number(),
    maxScrollPct: v.number(),
    firstActionSec: v.optional(v.number()),
    actionsCount: v.number(),
    tabsVisited: v.array(v.string()),
    venuesOpenedCount: v.number(),
    zeroResultHits: v.number(),
    authOpened: v.boolean(),
    authCompleted: v.boolean(),
    exitOutcome: v.union(
      v.literal("happy_outbound"),
      v.literal("engaged_saved"),
      v.literal("auth_abandoned"),
      v.literal("zero_results_exit"),
      v.literal("browsed_no_action"),
      v.literal("quick_exit"),
      v.literal("instant_bounce")
    ),
    lastAction: v.string(),
    updatedAt: v.number(),
    createdAt: v.number()
  })
    .index("by_visitId", ["visitId"])
    .index("by_createdAt", ["createdAt"])
    .index("by_cohortDay", ["cohortDay", "daysSinceFirst"]),

  // Daily Google Places open-status & review refresh audit log
  cronLogs: defineTable({
    jobName: v.string(),
    status: v.union(v.literal("ok"), v.literal("skipped"), v.literal("error")),
    refreshedCount: v.number(),
    closedDetected: v.array(v.string()),
    message: v.string(),
    ranAt: v.number()
  }).index("by_ranAt", ["ranAt"]),

  // Sliding-window rate limiter for transactional auth emails (verify + reset)
  authEmailRateLimits: defineTable({
    bucketKey: v.string(),
    timestamps: v.array(v.number()),
    updatedAt: v.number()
  })
    .index("by_bucketKey", ["bucketKey"])
    .index("by_updatedAt", ["updatedAt"]),

  // Saved reservations synced per signed-in user for cross-device access & push reminders
  userBookings: defineTable({
    userId: v.id("users"),
    bookingKey: v.string(),
    venueId: v.string(),
    venueName: v.string(),
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    neighborhood: v.string(),
    dateTimeLocal: v.string(),
    startsAtMs: v.number(),
    guests: v.number(),
    provider: v.optional(v.string()),
    bookingUrl: v.optional(v.string()),
    notes: v.optional(v.string()),
    reminder2hSentAt: v.optional(v.number()),
    reminder30mSentAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number()
  })
    .index("by_userId", ["userId"])
    .index("by_user_key", ["userId", "bookingKey"])
    .index("by_startsAtMs", ["startsAtMs"]),

  // Opt-in PWA Web Push subscriptions for lock-screen table reminders & chat alerts
  pushSubscriptions: defineTable({
    userId: v.id("users"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    userAgent: v.optional(v.string()),
    createdAt: v.number()
  })
    .index("by_userId", ["userId"])
    .index("by_endpoint", ["endpoint"]),

  // Community place addition requests submitted by tagging @wheresgoodfood on X, CLI, or web
  placeRequests: defineTable({
    city: v.string(),
    name: v.string(),
    normalizedName: v.string(),
    neighborhood: v.optional(v.string()),
    cuisine: v.optional(v.string()),
    address: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    price: v.optional(v.string()),
    note: v.optional(v.string()),
    referenceUrls: v.array(v.string()),
    sourceChannel: v.union(v.literal("x"), v.literal("cli"), v.literal("web")),
    sourceTweetId: v.optional(v.string()),
    sourceTweetUrl: v.optional(v.string()),
    xAuthorId: v.optional(v.string()),
    xHandle: v.optional(v.string()),
    requesterHandles: v.array(v.string()),
    requestCount: v.number(),
    matchedExistingVenueId: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("duplicate")
    ),
    createdAt: v.number(),
    updatedAt: v.number()
  })
    .index("by_city_status_created", ["city", "status", "createdAt"])
    .index("by_city_normalizedName", ["city", "normalizedName"])
    .index("by_sourceTweetId", ["sourceTweetId"])
    .index("by_createdAt", ["createdAt"]),

  // Audit log & deduplication ledger for @wheresgoodfood X mention bot
  xBotMentions: defineTable({
    tweetId: v.string(),
    authorId: v.string(),
    authorHandle: v.string(),
    conversationId: v.optional(v.string()),
    text: v.string(),
    intent: v.string(),
    isWriteAction: v.boolean(),
    status: v.union(
      v.literal("processing"),
      v.literal("replied"),
      v.literal("ignored"),
      v.literal("rate_limited"),
      v.literal("error"),
      v.literal("dry_run")
    ),
    replyTweetId: v.optional(v.string()),
    replyText: v.optional(v.string()),
    createdEntityType: v.optional(
      v.union(
        v.literal("meetup"),
        v.literal("table_drop"),
        v.literal("place_request"),
        v.literal("app_feedback")
      )
    ),
    createdEntityId: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number()
  })
    .index("by_tweetId", ["tweetId"])
    .index("by_author_created", ["authorId", "createdAt"])
    .index("by_write_created", ["isWriteAction", "createdAt"])
    .index("by_createdAt", ["createdAt"]),

  // Key-value cursor/identity store for X mention polling
  xBotState: defineTable({
    key: v.string(),
    value: v.string(),
    updatedAt: v.number()
  }).index("by_key", ["key"]),

  // Deduplication and per-user rate-limit log for transactional meetup RSVP emails
  meetupEmailLogs: defineTable({
    userId: v.id("users"),
    meetupId: v.id("meetups"),
    kind: v.literal("rsvp_confirmation"),
    sentAt: v.number()
  })
    .index("by_user_meetup_kind", ["userId", "meetupId", "kind"])
    .index("by_user_sentAt", ["userId", "sentAt"]),

  // Outbox & audit log for @wheresgoodfood automated group-search tweets (+ Resend 1-click fallback)
  groupTweetOutbox: defineTable({
    sourceType: v.union(v.literal("table_drop"), v.literal("meetup")),
    sourceId: v.string(),
    userId: v.id("users"),
    requesterXHandle: v.string(),
    conference: v.string(),
    tweetText: v.string(),
    intentUrl: v.string(),
    dedupeKey: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("posted"),
      v.literal("emailed_fallback"),
      v.literal("rate_limited"),
      v.literal("failed")
    ),
    tweetId: v.optional(v.string()),
    tweetUrl: v.optional(v.string()),
    fallbackEmailSent: v.optional(v.boolean()),
    errorMessage: v.optional(v.string()),
    createdAt: v.number(),
    processedAt: v.optional(v.number())
  })
    .index("by_source", ["sourceType", "sourceId"])
    .index("by_dedupeKey", ["dedupeKey"])
    .index("by_user_created", ["userId", "createdAt"])
    .index("by_status_created", ["status", "createdAt"])
    .index("by_createdAt", ["createdAt"])
});
