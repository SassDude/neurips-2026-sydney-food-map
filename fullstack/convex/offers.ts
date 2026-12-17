import { contactTopic, containsContact, correctionSource, correctionTopics } from "../src/lib/claim-correction";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx
} from "./_generated/server";
import { getActiveAuthUserId } from "./authHelpers";
import {
  applyOfferProgressUpdate,
  cleanBoundedText,
  cleanInstagramHandle,
  constantTimeStringEqual,
  doesSubscriberMatchOffer,
  formatOfferReachBucket,
  generateUnsubscribeTokenHex,
  isValidCommunityCoords,
  OFFER_RADIUS_DEFAULT_KM,
  OFFER_SELF_LOG_COOLDOWN_MS,
  quantizeCoarseCoord,
  sanitizeOwnerBookingUrl,
  sanitizeUnsubscribeToken,
  validateEmail,
  validateOfferCouponCode,
  validateOfferCouponConfig,
  validateOfferNotifyMode,
  validateOfferRadiusKm,
  validateOfferStaffPin,
  validateOfferTargetMode
} from "./validation";
import type { Doc } from "./_generated/dataModel";
import { getCanonicalVenueGeo } from "./venueGeoIndex";

const BROADCAST_OFFER_COOLDOWN_MS = 12 * 3600_000;
const BROADCAST_VENUE_DAILY_WINDOW_MS = 24 * 3600_000;
const MAX_ACTIVE_OFFERS_PER_CLAIM = 5;
const MAX_TOTAL_OFFERS_PER_OWNER = 10;

async function ownerAtOfferLimit(ctx: MutationCtx, userId: Id<"users">) {
  const offers = await ctx.db.query("venueOffers")
    .withIndex("by_ownerUserId", q => q.eq("ownerUserId", userId))
    .take(MAX_TOTAL_OFFERS_PER_OWNER);
  return offers.length >= MAX_TOTAL_OFFERS_PER_OWNER;
}

async function resolveVenueAuthority(
  ctx: Pick<QueryCtx | MutationCtx, "db">,
  venueId: string
): Promise<{
  venueId: string;
  city: "sydney" | "melbourne";
  name: string;
  neighborhood: string;
  lat: number;
  lng: number;
}> {
  const canonical = getCanonicalVenueGeo(venueId);
  if (canonical) {
    return {
      venueId,
      city: canonical.city,
      name: canonical.name,
      neighborhood: canonical.neighborhood,
      lat: canonical.lat,
      lng: canonical.lng
    };
  }
  if (venueId.startsWith("community-")) {
    const normalizedId = ctx.db.normalizeId(
      "communityVenues",
      venueId.slice("community-".length)
    );
    const doc = normalizedId ? await ctx.db.get(normalizedId) : null;
    if (
      doc &&
      doc.status === "approved" &&
      (doc.city === "sydney" || doc.city === "melbourne")
    ) {
      return {
        venueId,
        city: doc.city,
        name: doc.name,
        neighborhood: doc.neighborhood,
        lat: doc.lat,
        lng: doc.lng
      };
    }
  }
  throw new ConvexError("Venue not found or not eligible for offers.");
}

function asConvexError<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ConvexError) throw err;
    throw new ConvexError(
      err instanceof Error && err.message.trim()
        ? err.message
        : "Invalid offer details."
    );
  }
}

function projectPublicOfferFields(offer: Doc<"venueOffers">) {
  return {
    id: String(offer._id),
    venueId: offer.venueId,
    city: offer.city,
    venueName: offer.venueName,
    neighborhood: offer.neighborhood,
    lat: offer.lat,
    lng: offer.lng,
    title: offer.title,
    description: offer.description,
    couponCode: offer.couponCode,
    badgeLabel: offer.badgeLabel,
    rewardType: offer.rewardType ?? ("custom" as const),
    discountPercent: offer.discountPercent,
    discountAmountAud: offer.discountAmountAud,
    freeItemName: offer.freeItemName,
    qualifierType: offer.qualifierType ?? ("instant" as const),
    requiredMeals: offer.requiredMeals,
    requiredSpendAud: offer.requiredSpendAud,
    spendMode: offer.spendMode,
    requiresStaffPin: Boolean(offer.staffPinCode),
    redemptionCount: offer.redemptionCount ?? 0,
    radiusKm: offer.radiusKm,
    targetMode: offer.targetMode,
    active: offer.active,
    expiresAt: offer.expiresAt,
    broadcastCount: offer.broadcastCount,
    lastBroadcastAt: offer.lastBroadcastAt,
    redemptionClicks: offer.redemptionClicks,
    createdAt: offer.createdAt
  };
}

function projectOwnerOfferFields(offer: Doc<"venueOffers">) {
  return {
    ...projectPublicOfferFields(offer),
    claimId: String(offer.claimId),
    lastBroadcastReach: offer.lastBroadcastReach,
    staffPinCode: offer.staffPinCode
  };
}

export const listActiveOffersAndUpdates = query({
  args: {
    city: v.optional(v.union(v.literal("sydney"), v.literal("melbourne")))
  },
  handler: async (ctx, args) => {
    const city: "sydney" | "melbourne" = args.city ?? "sydney";
    const now = Date.now();

    const [rawOffers, verifiedClaims, legacyClaims] = await Promise.all([
      ctx.db
        .query("venueOffers")
        .withIndex("by_city_active", (q) =>
          q.eq("city", city).eq("active", true)
        )
        .order("desc")
        .take(200),
      ctx.db
        .query("restaurantClaims")
        .withIndex("by_status_city", (q) => q.eq("status", "verified").eq("city", city))
        .collect(),
      // Older claims infer the city from the branch record.
      ctx.db.query("restaurantClaims")
        .withIndex("by_status_city", (q) => q.eq("status", "verified").eq("city", undefined))
        .collect()
    ]);

    const verifiedClaimIds = new Set<string>();
    const ownerVenueUpdates: Record<
      string,
      {
        venueId: string;
        contactName: string;
        venueNotes?: string;
        hoursOverride?: string;
        bookingUrlOverride?: string;
        instagramOverride?: string;
        verifiedAt?: number;
      }
    > = {};

    for (const claim of [...legacyClaims, ...verifiedClaims]) {
      verifiedClaimIds.add(String(claim._id));
      const claimCity =
        claim.city ?? getCanonicalVenueGeo(claim.venueId)?.city ?? "sydney";
      if (claimCity !== city) continue;
      if (
        claim.venueNotes ||
        claim.hoursOverride ||
        claim.bookingUrlOverride ||
        claim.instagramOverride
      ) {
        ownerVenueUpdates[claim.venueId] = {
          venueId: claim.venueId,
          contactName: claim.contactName,
          venueNotes: claim.venueNotes,
          hoursOverride: claim.hoursOverride,
          bookingUrlOverride: claim.bookingUrlOverride,
          instagramOverride: claim.instagramOverride,
          verifiedAt: claim.verifiedAt
        };
      }
    }

    const claimVerificationCache = new Map<string, boolean>();
    const offers = [];
    for (const offer of rawOffers) {
      if (offer.expiresAt !== undefined && offer.expiresAt <= now) {
        continue;
      }
      const claimKey = String(offer.claimId);
      let isClaimVerified = verifiedClaimIds.has(claimKey);
      if (!isClaimVerified) {
        if (claimVerificationCache.has(claimKey)) {
          isClaimVerified = claimVerificationCache.get(claimKey)!;
        } else {
          const parent = await ctx.db.get(offer.claimId);
          isClaimVerified = Boolean(parent && parent.status === "verified");
          claimVerificationCache.set(claimKey, isClaimVerified);
        }
      }
      if (!isClaimVerified) continue;

      offers.push(projectPublicOfferFields(offer));
    }

    return {
      offers,
      ownerVenueUpdates
    };
  }
});

export const myClaimsAndOffers = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      return { claims: [], offers: [] };
    }
    const [claimRows, offerRows] = await Promise.all([
      ctx.db
        .query("restaurantClaims")
        .withIndex("by_userId", (q) => q.eq("submittedByUserId", userId))
        .take(20),
      ctx.db
        .query("venueOffers")
        .withIndex("by_ownerUserId", (q) => q.eq("ownerUserId", userId))
        .take(50)
    ]);

    const claims = await Promise.all(
      claimRows.map(async (c) => {
        let city: "sydney" | "melbourne" =
          c.city ?? getCanonicalVenueGeo(c.venueId)?.city ?? "sydney";
        let venueName = c.venueId;
        let neighborhood = "";
        try {
          const geo = await resolveVenueAuthority(ctx, c.venueId);
          city = geo.city;
          venueName = geo.name;
          neighborhood = geo.neighborhood;
        } catch {
          // Fallback to claim metadata if venue is no longer in index
        }
        return {
          id: String(c._id),
          venueId: c.venueId,
          city,
          venueName,
          neighborhood,
          contactName: c.contactName,
          ownerEmail: c.ownerEmail,
          couponTitle: c.couponTitle,
          couponCode: c.couponCode,
          rewardType: c.rewardType ?? ("custom" as const),
          discountPercent: c.discountPercent,
          discountAmountAud: c.discountAmountAud,
          freeItemName: c.freeItemName,
          qualifierType: c.qualifierType ?? ("instant" as const),
          requiredMeals: c.requiredMeals,
          requiredSpendAud: c.requiredSpendAud,
          spendMode: c.spendMode,
          venueNotes: c.venueNotes,
          hoursOverride: c.hoursOverride,
          bookingUrlOverride: c.bookingUrlOverride,
          instagramOverride: c.instagramOverride,
          offerRadiusKm: c.offerRadiusKm ?? OFFER_RADIUS_DEFAULT_KM,
          status: c.status,
          correctionRevision: c.correctionRevision,
          reviewReason: c.reviewReason,
          verifiedAt: c.verifiedAt,
          createdAt: c.createdAt
        };
      })
    );

    const offers = offerRows
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((o) => projectOwnerOfferFields(o));

    return { claims, offers };
  }
});

export const updateOwnerVenueDetails = mutation({
  args: {
    claimId: v.id("restaurantClaims"),
    venueNotes: v.optional(v.string()),
    hoursOverride: v.optional(v.string()),
    bookingUrlOverride: v.optional(v.string()),
    instagramOverride: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to update your venue details.");
    }
    const claim = await ctx.db.get(args.claimId);
    if (!claim || claim.submittedByUserId !== userId) {
      throw new ConvexError("Only the claiming owner can edit these details.");
    }
    if (claim.status === "pending" && claim.correction) {
      throw new ConvexError("A correction is awaiting review.");
    }
    if (claim.status === "rejected") {
      throw new ConvexError("This claim was rejected and cannot be updated.");
    }
    await checkBranch(ctx, claim);

    const venueNotes =
      args.venueNotes && args.venueNotes.trim()
        ? asConvexError(() =>
            cleanBoundedText(args.venueNotes, 280, "Venue notes", 1)
          )
        : undefined;
    const hoursOverride =
      args.hoursOverride && args.hoursOverride.trim()
        ? asConvexError(() =>
            cleanBoundedText(args.hoursOverride, 120, "Opening hours", 1)
          )
        : undefined;
    const rawBooking = args.bookingUrlOverride?.trim();
    const bookingUrlOverride = rawBooking
      ? sanitizeOwnerBookingUrl(rawBooking)
      : undefined;
    if (rawBooking && !bookingUrlOverride) {
      throw new ConvexError("Booking URL must be a valid public https:// link.");
    }
    const instagramOverride = asConvexError(() =>
      cleanInstagramHandle(args.instagramOverride)
    );

    await ctx.db.patch(claim._id, {
      venueNotes,
      hoursOverride,
      bookingUrlOverride,
      instagramOverride,
      updatedAt: Math.max(Date.now(), (claim.updatedAt ?? claim.createdAt) + 1)
    });
    return { updated: true };
  }
});

export const upsertVenueOffer = mutation({
  args: {
    claimId: v.id("restaurantClaims"),
    offerId: v.optional(v.id("venueOffers")),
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
    clearStaffPin: v.optional(v.boolean()),
    radiusKm: v.number(),
    targetMode: v.union(v.literal("nearby"), v.literal("all")),
    active: v.optional(v.boolean()),
    expiresInDays: v.optional(v.number())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to publish shop offers.");
    }
    const claim = await ctx.db.get(args.claimId);
    if (!claim || claim.submittedByUserId !== userId) {
      throw new ConvexError("Only the venue owner can manage offers.");
    }
    if (claim.status !== "verified") {
      throw new ConvexError(
        "Your venue claim is pending verification. Once verified, you can publish and broadcast offers."
      );
    }

    const geo = await resolveVenueAuthority(ctx, claim.venueId);
    const title = asConvexError(() =>
      cleanBoundedText(args.title, 120, "Offer title", 3)
    );
    const description =
      args.description && args.description.trim()
        ? asConvexError(() =>
            cleanBoundedText(args.description, 280, "Offer details", 1)
          )
        : undefined;
    const couponCode = asConvexError(() =>
      validateOfferCouponCode(args.couponCode)
    );
    const badgeLabel =
      args.badgeLabel && args.badgeLabel.trim()
        ? asConvexError(() =>
            cleanBoundedText(args.badgeLabel, 36, "Offer badge", 1)
          )
        : undefined;
    const couponConfig = asConvexError(() =>
      validateOfferCouponConfig({
        rewardType: args.rewardType,
        discountPercent: args.discountPercent,
        discountAmountAud: args.discountAmountAud,
        freeItemName: args.freeItemName,
        qualifierType: args.qualifierType,
        requiredMeals: args.requiredMeals,
        requiredSpendAud: args.requiredSpendAud,
        spendMode: args.spendMode
      })
    );
    const validatedPin =
      args.staffPinCode !== undefined
        ? asConvexError(() => validateOfferStaffPin(args.staffPinCode))
        : undefined;
    const radiusKm = asConvexError(() => validateOfferRadiusKm(args.radiusKm));
    const targetMode = asConvexError(() =>
      validateOfferTargetMode(args.targetMode)
    );
    const now = Date.now();
    let expiresAt: number | undefined;
    if (args.expiresInDays !== undefined) {
      if (
        !Number.isInteger(args.expiresInDays) ||
        args.expiresInDays < 1 ||
        args.expiresInDays > 60
      ) {
        throw new ConvexError("Offer duration must be between 1 and 60 days.");
      }
      expiresAt = now + args.expiresInDays * 86_400_000;
    }

    const active = args.active ?? true;

    if (args.offerId) {
      const existing = await ctx.db.get(args.offerId);
      if (
        !existing ||
        existing.ownerUserId !== userId ||
        existing.claimId !== claim._id
      ) {
        throw new ConvexError("Offer not found for this claim.");
      }
      if (active && !existing.active) {
        const claimOffers = await ctx.db
          .query("venueOffers")
          .withIndex("by_claimId", (q) => q.eq("claimId", claim._id))
          .take(20);
        const activeCount = claimOffers.filter((o) => o.active).length;
        if (activeCount >= MAX_ACTIVE_OFFERS_PER_CLAIM) {
          throw new ConvexError(
            `You can have up to ${MAX_ACTIVE_OFFERS_PER_CLAIM} active offers per venue.`
          );
        }
      }
      await ctx.db.patch(existing._id, {
        venueName: geo.name,
        neighborhood: geo.neighborhood,
        city: geo.city,
        lat: geo.lat,
        lng: geo.lng,
        title,
        description,
        couponCode,
        badgeLabel,
        rewardType: couponConfig.rewardType,
        discountPercent: couponConfig.discountPercent,
        discountAmountAud: couponConfig.discountAmountAud,
        freeItemName: couponConfig.freeItemName,
        qualifierType: couponConfig.qualifierType,
        requiredMeals: couponConfig.requiredMeals,
        requiredSpendAud: couponConfig.requiredSpendAud,
        spendMode: couponConfig.spendMode,
        ...(args.clearStaffPin
          ? { staffPinCode: undefined }
          : args.staffPinCode !== undefined
            ? { staffPinCode: validatedPin }
            : {}),
        radiusKm,
        targetMode,
        active,
        ...(args.expiresInDays !== undefined ? { expiresAt } : {}),
        updatedAt: now
      });
      return { offerId: String(existing._id) };
    }

    const [atLimit, claimOffers] = await Promise.all([
      ownerAtOfferLimit(ctx, userId),
      ctx.db
        .query("venueOffers")
        .withIndex("by_claimId", (q) => q.eq("claimId", claim._id))
        .take(20)
    ]);

    if (atLimit) {
      throw new ConvexError(
        `Offer limit reached (${MAX_TOTAL_OFFERS_PER_OWNER} offers per owner account).`
      );
    }
    const activeCount = claimOffers.filter((o) => o.active).length;
    if (active && activeCount >= MAX_ACTIVE_OFFERS_PER_CLAIM) {
      throw new ConvexError(
        `You can have up to ${MAX_ACTIVE_OFFERS_PER_CLAIM} active offers per venue.`
      );
    }

    const offerId = await ctx.db.insert("venueOffers", {
      claimId: claim._id,
      ownerUserId: userId,
      venueId: geo.venueId,
      city: geo.city,
      venueName: geo.name,
      neighborhood: geo.neighborhood,
      lat: geo.lat,
      lng: geo.lng,
      title,
      description,
      couponCode,
      badgeLabel,
      rewardType: couponConfig.rewardType,
      discountPercent: couponConfig.discountPercent,
      discountAmountAud: couponConfig.discountAmountAud,
      freeItemName: couponConfig.freeItemName,
      qualifierType: couponConfig.qualifierType,
      requiredMeals: couponConfig.requiredMeals,
      requiredSpendAud: couponConfig.requiredSpendAud,
      spendMode: couponConfig.spendMode,
      ...(validatedPin ? { staffPinCode: validatedPin } : {}),
      redemptionCount: 0,
      radiusKm,
      targetMode,
      active,
      expiresAt,
      broadcastCount: 0,
      redemptionClicks: 0,
      createdAt: now,
      updatedAt: now
    });
    return { offerId: String(offerId) };
  }
});

export const toggleVenueOfferActive = mutation({
  args: {
    offerId: v.id("venueOffers"),
    active: v.boolean()
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to manage your offers.");
    }
    const offer = await ctx.db.get(args.offerId);
    if (!offer || offer.ownerUserId !== userId) {
      throw new ConvexError("Only the offer owner can update it.");
    }
    if (args.active && !offer.active) {
      const claim = await ctx.db.get(offer.claimId);
      if (!claim || claim.submittedByUserId !== userId || claim.status !== "verified") {
        throw new ConvexError("A verified venue claim is required to activate an offer.");
      }
      const claimOffers = await ctx.db
        .query("venueOffers")
        .withIndex("by_claimId", (q) => q.eq("claimId", offer.claimId))
        .take(20);
      const activeCount = claimOffers.filter((o) => o.active).length;
      if (activeCount >= MAX_ACTIVE_OFFERS_PER_CLAIM) {
        throw new ConvexError(
          `You can have up to ${MAX_ACTIVE_OFFERS_PER_CLAIM} active offers per venue.`
        );
      }
    }
    await ctx.db.patch(offer._id, {
      active: args.active,
      updatedAt: Date.now()
    });
    return { updated: true, active: args.active };
  }
});

export const deleteVenueOffer = mutation({
  args: { offerId: v.id("venueOffers") },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to delete your offer.");
    }
    const offer = await ctx.db.get(args.offerId);
    if (!offer) return { deleted: false };
    if (offer.ownerUserId !== userId) {
      throw new ConvexError("Only the offer owner can delete it.");
    }
    const progressRows = await ctx.db
      .query("offerLoyaltyProgress")
      .withIndex("by_offerId", (q) => q.eq("offerId", offer._id))
      .take(500);
    for (const row of progressRows) {
      await ctx.db.delete(row._id);
    }
    await ctx.db.delete(offer._id);
    return { deleted: true };
  }
});

export const estimateOfferReach = query({
  args: {
    claimId: v.id("restaurantClaims"),
    radiusKm: v.number(),
    targetMode: v.union(v.literal("nearby"), v.literal("all"))
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    label: string;
    exactCount: number | null;
    hasPush: boolean;
    hasEmail: boolean;
  }> => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to preview subscriber reach.");
    }
    const claim = await ctx.db.get(args.claimId);
    if (!claim || claim.submittedByUserId !== userId) {
      throw new ConvexError("Only the claiming owner can estimate reach.");
    }
    if (claim.status !== "verified") {
      return {
        label: "Verify venue ownership to estimate subscriber reach",
        exactCount: 0,
        hasPush: false,
        hasEmail: false
      };
    }

    const geo = await resolveVenueAuthority(ctx, claim.venueId);
    const radiusKm = asConvexError(() => validateOfferRadiusKm(args.radiusKm));
    const targetMode = asConvexError(() =>
      validateOfferTargetMode(args.targetMode)
    );

    const subs = await ctx.db
      .query("offerSubscriptions")
      .withIndex("by_city_enabled", (q) =>
        q.eq("city", geo.city).eq("enabled", true)
      )
      .take(500);

    let total = 0;
    let hasPush = false;
    let hasEmail = false;
    for (const sub of subs) {
      if (sub.userId === userId) continue;
      const match = doesSubscriberMatchOffer(
        {
          city: sub.city,
          enabled: sub.enabled,
          notifyMode: sub.notifyMode,
          radiusKm: sub.radiusKm,
          channelPush: sub.channelPush,
          channelEmail: sub.channelEmail,
          coarseLat: sub.coarseLat,
          coarseLng: sub.coarseLng
        },
        {
          city: geo.city,
          targetMode,
          radiusKm,
          lat: geo.lat,
          lng: geo.lng
        }
      );
      if (match.matched) {
        total += 1;
        if (sub.channelPush) hasPush = true;
        if (sub.channelEmail && sub.email) hasEmail = true;
      }
    }

    return {
      ...formatOfferReachBucket(total),
      hasPush,
      hasEmail
    };
  }
});

export const broadcastVenueOffer = mutation({
  args: { offerId: v.id("venueOffers") },
  handler: async (
    ctx,
    args
  ): Promise<{ scheduled: boolean; logId: Id<"offerBroadcastLogs"> }> => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to send subscriber alerts.");
    }
    const offer = await ctx.db.get(args.offerId);
    if (!offer || offer.ownerUserId !== userId) {
      throw new ConvexError("Only the offer owner can broadcast this offer.");
    }
    const claim = await ctx.db.get(offer.claimId);
    if (!claim || claim.status !== "verified") {
      throw new ConvexError("Venue claim must be verified before broadcasting.");
    }
    const now = Date.now();
    if (!offer.active || (offer.expiresAt !== undefined && offer.expiresAt <= now)) {
      throw new ConvexError("Activate this offer before sending it to subscribers.");
    }

    const offerCutoff = now - BROADCAST_OFFER_COOLDOWN_MS;
    const recentForOffer = await ctx.db
      .query("offerBroadcastLogs")
      .withIndex("by_offer_created", (q) =>
        q.eq("offerId", offer._id).gt("createdAt", offerCutoff)
      )
      .take(1);
    if (recentForOffer.length > 0) {
      throw new ConvexError(
        "Cooldown active: you can broadcast the same offer once every 12 hours."
      );
    }

    const venueCutoff = now - BROADCAST_VENUE_DAILY_WINDOW_MS;
    const recentForVenue = await ctx.db
      .query("offerBroadcastLogs")
      .withIndex("by_venue_created", (q) =>
        q.eq("venueId", offer.venueId).gt("createdAt", venueCutoff)
      )
      .take(3);
    if (recentForVenue.length >= 2) {
      throw new ConvexError(
        "Daily limit reached: maximum 2 subscriber alerts per venue every 24 hours."
      );
    }

    const logId = await ctx.db.insert("offerBroadcastLogs", {
      offerId: offer._id,
      venueId: offer.venueId,
      ownerUserId: userId,
      city: offer.city,
      targetMode: offer.targetMode,
      radiusKm: offer.radiusKm,
      matchedSubscribers: 0,
      pushSent: 0,
      emailsSent: 0,
      createdAt: now
    });

    await ctx.db.patch(offer._id, {
      broadcastCount: offer.broadcastCount + 1,
      lastBroadcastAt: now,
      updatedAt: now
    });

    await ctx.scheduler.runAfter(
      0,
      internal.offerActions.dispatchOfferBroadcast,
      {
        offerId: offer._id,
        logId
      }
    );

    return { scheduled: true, logId };
  }
});

export const recordOfferClick = mutation({
  args: { offerId: v.id("venueOffers") },
  handler: async (ctx, args) => {
    const offer = await ctx.db.get(args.offerId);
    const now = Date.now();
    if (
      !offer ||
      !offer.active ||
      (offer.expiresAt !== undefined && offer.expiresAt <= now)
    ) {
      return { recorded: false };
    }
    const claim = await ctx.db.get(offer.claimId);
    if (!claim || claim.status !== "verified") {
      return { recorded: false };
    }
    await ctx.db.patch(offer._id, {
      redemptionClicks: offer.redemptionClicks + 1
    });
    return { recorded: true };
  }
});

export const myOfferLoyaltyProgress = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return {};
    const rows = await ctx.db
      .query("offerLoyaltyProgress")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(200);
    const byOffer: Record<
      string,
      {
        offerId: string;
        venueId: string;
        mealsLogged: number;
        spendLoggedAud: number;
        totalMealsAllTime: number;
        totalSpendAllTimeAud: number;
        unlockedRewards: number;
        redeemedCount: number;
        lastStampAt?: number;
        lastRedeemedAt?: number;
        recentEntries: Array<{
          loggedAt: number;
          mealsDelta: number;
          spendDeltaAud: number;
          note?: string;
          verifiedByStaff?: boolean;
        }>;
        updatedAt: number;
      }
    > = {};
    for (const row of rows) {
      const key = String(row.offerId);
      byOffer[key] = {
        offerId: key,
        venueId: row.venueId,
        mealsLogged: row.mealsLogged,
        spendLoggedAud: row.spendLoggedAud,
        totalMealsAllTime: row.totalMealsAllTime,
        totalSpendAllTimeAud: row.totalSpendAllTimeAud,
        unlockedRewards: row.unlockedRewards,
        redeemedCount: row.redeemedCount,
        lastStampAt: row.lastStampAt,
        lastRedeemedAt: row.lastRedeemedAt,
        recentEntries: row.recentEntries ?? [],
        updatedAt: row.updatedAt
      };
    }
    return byOffer;
  }
});

export const logOfferProgress = mutation({
  args: {
    offerId: v.id("venueOffers"),
    mealsDelta: v.optional(v.number()),
    spendAmountAud: v.optional(v.number()),
    note: v.optional(v.string()),
    staffPin: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to log meals or spend toward loyalty coupons.");
    }
    const offer = await ctx.db.get(args.offerId);
    const now = Date.now();
    if (
      !offer ||
      !offer.active ||
      (offer.expiresAt !== undefined && offer.expiresAt <= now)
    ) {
      throw new ConvexError("This offer is no longer active.");
    }
    const claim = await ctx.db.get(offer.claimId);
    if (!claim || claim.status !== "verified") {
      throw new ConvexError("This shop claim is no longer verified.");
    }
    if (
      offer.qualifierType !== "meal_count" &&
      offer.qualifierType !== "spend_threshold"
    ) {
      throw new ConvexError(
        "This coupon can be used immediately — no punch card or spend tracking required."
      );
    }

    let verifiedByStaff = false;
    if (offer.staffPinCode) {
      const inputPin = asConvexError(() => validateOfferStaffPin(args.staffPin));
      if (!inputPin || !constantTimeStringEqual(inputPin, offer.staffPinCode)) {
        throw new ConvexError(
          "Incorrect staff counter PIN — ask your server to verify this visit."
        );
      }
      verifiedByStaff = true;
    }

    const existing = await ctx.db
      .query("offerLoyaltyProgress")
      .withIndex("by_user_offer", (q) =>
        q.eq("userId", userId).eq("offerId", offer._id)
      )
      .unique();

    if (
      !verifiedByStaff &&
      existing?.lastStampAt &&
      now - existing.lastStampAt < OFFER_SELF_LOG_COOLDOWN_MS
    ) {
      const remainingMins = Math.max(
        1,
        Math.ceil((OFFER_SELF_LOG_COOLDOWN_MS - (now - existing.lastStampAt)) / 60_000)
      );
      throw new ConvexError(
        `Cooldown active: wait ${remainingMins} min before logging another self-reported visit on this offer.`
      );
    }

    const cleanNote =
      args.note && args.note.trim()
        ? asConvexError(() => cleanBoundedText(args.note, 80, "Visit note", 1))
        : undefined;

    const baseState = {
      mealsLogged: existing?.mealsLogged ?? 0,
      spendLoggedAud: existing?.spendLoggedAud ?? 0,
      totalMealsAllTime: existing?.totalMealsAllTime ?? 0,
      totalSpendAllTimeAud: existing?.totalSpendAllTimeAud ?? 0,
      unlockedRewards: existing?.unlockedRewards ?? 0
    };

    const next = asConvexError(() =>
      applyOfferProgressUpdate(
        baseState,
        {
          qualifierType: offer.qualifierType as "meal_count" | "spend_threshold",
          requiredMeals: offer.requiredMeals,
          requiredSpendAud: offer.requiredSpendAud,
          spendMode: offer.spendMode
        },
        {
          mealsDelta: args.mealsDelta,
          spendAmountAud: args.spendAmountAud
        }
      )
    );

    const mealsDelta =
      offer.qualifierType === "meal_count" ? (args.mealsDelta ?? 1) : 0;
    const spendDeltaAud =
      offer.qualifierType === "spend_threshold"
        ? Math.round((args.spendAmountAud ?? 0) * 100) / 100
        : 0;

    const entry = {
      loggedAt: now,
      mealsDelta,
      spendDeltaAud,
      ...(cleanNote ? { note: cleanNote } : {}),
      ...(verifiedByStaff ? { verifiedByStaff: true } : {})
    };
    const nextEntries = [entry, ...(existing?.recentEntries ?? [])].slice(0, 15);
    const redeemedCount = existing?.redeemedCount ?? 0;

    if (existing) {
      await ctx.db.patch(existing._id, {
        mealsLogged: next.mealsLogged,
        spendLoggedAud: next.spendLoggedAud,
        totalMealsAllTime: next.totalMealsAllTime,
        totalSpendAllTimeAud: next.totalSpendAllTimeAud,
        unlockedRewards: next.unlockedRewards,
        lastStampAt: now,
        recentEntries: nextEntries,
        updatedAt: now
      });
    } else {
      await ctx.db.insert("offerLoyaltyProgress", {
        userId,
        offerId: offer._id,
        venueId: offer.venueId,
        mealsLogged: next.mealsLogged,
        spendLoggedAud: next.spendLoggedAud,
        totalMealsAllTime: next.totalMealsAllTime,
        totalSpendAllTimeAud: next.totalSpendAllTimeAud,
        unlockedRewards: next.unlockedRewards,
        redeemedCount,
        lastStampAt: now,
        recentEntries: nextEntries,
        updatedAt: now,
        createdAt: now
      });
    }

    return {
      offerId: String(offer._id),
      venueId: offer.venueId,
      mealsLogged: next.mealsLogged,
      spendLoggedAud: next.spendLoggedAud,
      totalMealsAllTime: next.totalMealsAllTime,
      totalSpendAllTimeAud: next.totalSpendAllTimeAud,
      unlockedRewards: next.unlockedRewards,
      redeemedCount,
      lastStampAt: now,
      lastRedeemedAt: existing?.lastRedeemedAt,
      recentEntries: nextEntries,
      updatedAt: now,
      newlyUnlockedCount: next.newlyUnlockedCount
    };
  }
});

export const redeemVenueOfferReward = mutation({
  args: {
    offerId: v.id("venueOffers"),
    staffPin: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to redeem your unlocked reward.");
    }
    const offer = await ctx.db.get(args.offerId);
    const now = Date.now();
    if (
      !offer ||
      !offer.active ||
      (offer.expiresAt !== undefined && offer.expiresAt <= now)
    ) {
      throw new ConvexError("This offer is no longer active.");
    }
    const claim = await ctx.db.get(offer.claimId);
    if (!claim || claim.status !== "verified") {
      throw new ConvexError("This shop claim is no longer verified.");
    }

    const progress = await ctx.db
      .query("offerLoyaltyProgress")
      .withIndex("by_user_offer", (q) =>
        q.eq("userId", userId).eq("offerId", offer._id)
      )
      .unique();
    if (!progress || progress.unlockedRewards < 1) {
      throw new ConvexError(
        "Complete the meal or spend goal first to unlock this reward."
      );
    }

    if (offer.staffPinCode) {
      const inputPin = asConvexError(() => validateOfferStaffPin(args.staffPin));
      if (!inputPin || !constantTimeStringEqual(inputPin, offer.staffPinCode)) {
        throw new ConvexError(
          "Incorrect staff counter PIN — ask your server to verify redemption."
        );
      }
    }

    const nextUnlocked = progress.unlockedRewards - 1;
    const nextRedeemed = progress.redeemedCount + 1;
    await ctx.db.patch(progress._id, {
      unlockedRewards: nextUnlocked,
      redeemedCount: nextRedeemed,
      lastRedeemedAt: now,
      updatedAt: now
    });
    await ctx.db.patch(offer._id, {
      redemptionCount: (offer.redemptionCount ?? 0) + 1,
      updatedAt: now
    });

    const redemptionPassCode = `WG-${offer.couponCode.slice(0, 8)}-${generateUnsubscribeTokenHex().slice(0, 4).toUpperCase()}`;
    return {
      redeemed: true,
      redemptionPassCode,
      unlockedRewards: nextUnlocked,
      redeemedCount: nextRedeemed,
      redeemedAt: now
    };
  }
});

export const myOfferSubscription = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return null;
    const row = await ctx.db
      .query("offerSubscriptions")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    if (!row) return null;
    return {
      city: row.city,
      enabled: row.enabled,
      notifyMode: row.notifyMode,
      radiusKm: row.radiusKm,
      channelPush: row.channelPush,
      channelEmail: row.channelEmail,
      areaLabel: row.areaLabel,
      coarseLat: row.coarseLat,
      coarseLng: row.coarseLng,
      hasLocation:
        typeof row.coarseLat === "number" && typeof row.coarseLng === "number",
      updatedAt: row.updatedAt
    };
  }
});

export const upsertOfferSubscription = mutation({
  args: {
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    enabled: v.boolean(),
    notifyMode: v.union(v.literal("nearby_only"), v.literal("all_city")),
    radiusKm: v.number(),
    channelPush: v.boolean(),
    channelEmail: v.boolean(),
    areaLabel: v.optional(v.string()),
    coarseLat: v.optional(v.number()),
    coarseLng: v.optional(v.number()),
    clearLocation: v.optional(v.boolean())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("Sign in to manage nearby shop offer alerts.");
    }
    const user = await ctx.db.get(userId);
    let derivedEmail: string | undefined;
    if (typeof user?.email === "string" && user.email.trim()) {
      try {
        derivedEmail = validateEmail(user.email);
      } catch {
        derivedEmail = undefined;
      }
    }

    const radiusKm = asConvexError(() => validateOfferRadiusKm(args.radiusKm));
    const notifyMode = asConvexError(() =>
      validateOfferNotifyMode(args.notifyMode)
    );

    const existing = await ctx.db
      .query("offerSubscriptions")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();

    let nextLat: number | undefined =
      existing && existing.city === args.city ? existing.coarseLat : undefined;
    let nextLng: number | undefined =
      existing && existing.city === args.city ? existing.coarseLng : undefined;
    let nextAreaLabel: string | undefined =
      existing && existing.city === args.city ? existing.areaLabel : undefined;

    if (args.clearLocation) {
      nextLat = undefined;
      nextLng = undefined;
      nextAreaLabel = undefined;
    } else if (
      args.coarseLat !== undefined &&
      args.coarseLng !== undefined
    ) {
      if (!isValidCommunityCoords(args.city, args.coarseLat, args.coarseLng)) {
        throw new ConvexError(
          `Selected coordinates must be within Greater ${
            args.city === "melbourne" ? "Melbourne" : "Sydney"
          }.`
        );
      }
      nextLat = quantizeCoarseCoord(args.coarseLat);
      nextLng = quantizeCoarseCoord(args.coarseLng);
      nextAreaLabel =
        args.areaLabel && args.areaLabel.trim()
          ? asConvexError(() =>
              cleanBoundedText(args.areaLabel, 80, "Area label", 1)
            )
          : undefined;
    } else if (args.areaLabel && args.areaLabel.trim()) {
      nextAreaLabel = asConvexError(() =>
        cleanBoundedText(args.areaLabel, 80, "Area label", 1)
      );
    }

    if (
      args.enabled &&
      notifyMode === "nearby_only" &&
      (nextLat === undefined || nextLng === undefined)
    ) {
      throw new ConvexError(
        "Choose a neighbourhood or tap Use My Area so we can match nearby offers."
      );
    }
    if (args.enabled && !args.channelPush && !args.channelEmail) {
      throw new ConvexError(
        "Enable at least one alert channel (Push or Email)."
      );
    }

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        email: derivedEmail,
        city: args.city,
        enabled: args.enabled,
        notifyMode,
        radiusKm,
        channelPush: args.channelPush,
        channelEmail: args.channelEmail,
        coarseLat: nextLat,
        coarseLng: nextLng,
        areaLabel: nextAreaLabel,
        updatedAt: now
      });
      return { saved: true, enabled: args.enabled };
    }

    await ctx.db.insert("offerSubscriptions", {
      userId,
      email: derivedEmail,
      city: args.city,
      enabled: args.enabled,
      notifyMode,
      radiusKm,
      channelPush: args.channelPush,
      channelEmail: args.channelEmail,
      coarseLat: nextLat,
      coarseLng: nextLng,
      areaLabel: nextAreaLabel,
      unsubscribeToken: generateUnsubscribeTokenHex(),
      updatedAt: now,
      createdAt: now
    });
    return { saved: true, enabled: args.enabled };
  }
});

function isClaimReviewer(userId: string | null) {
  return !!userId && (process.env.CLAIM_REVIEWER_USER_IDS ?? "")
    .split(",").some(id => id.trim() === userId);
}

async function checkBranch(ctx: Pick<QueryCtx, "db">, claim: Doc<"restaurantClaims">) {
  const geo = await resolveVenueAuthority(ctx, claim.venueId);
  await checkClaimEligibility(ctx, claim, geo.city);
}

async function checkClaimEligibility(ctx: Pick<QueryCtx, "db">, claim: Doc<"restaurantClaims">, city: string) {
  if (!claim.submittedByUserId || !(await ctx.db.get(claim.submittedByUserId))) {
    throw new ConvexError("Claimant account unavailable.");
  }
  const verified = await ctx.db.query("restaurantClaims")
    .withIndex("by_venue_status", q => q.eq("venueId", claim.venueId).eq("status", "verified"))
    .first();
  if ((claim.city && city !== claim.city) || (verified && verified._id !== claim._id)) {
    throw new ConvexError("This branch is unavailable for verification.");
  }
}

export const resubmitClaimCorrection = mutation({
  args: {
    claimId: v.id("restaurantClaims"), revision: v.number(),
    contactName: v.optional(v.string()), ownerEmail: v.optional(v.string()),
    topic: v.string(), address: v.string(), role: v.string(), source: v.string(), date: v.string()
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    const claim = userId && await ctx.db.get(args.claimId);
    if (!userId || !claim || claim.submittedByUserId !== userId ||
        claim.status !== "rejected" || (claim.correctionRevision ?? 0) !== args.revision) {
      throw new ConvexError("No matching rejected claim available.");
    }
    const { topic, role, date } = args;
    const address = cleanBoundedText(args.address, 200, "address");
    const source = args.source.trim();
    const now = Date.now();
    const parsed = Date.parse(date);
    if (!correctionTopics.includes(topic) || !["Owner", "Manager", "Authorised representative"].includes(role)
        || source.length > 500 || !correctionSource(source) || containsContact(source) || containsContact(address)
        || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed)
        || new Date(parsed).toISOString().slice(0, 10) !== date
        || date > new Intl.DateTimeFormat("sv-SE", { timeZone: "Australia/Sydney" }).format(now)) {
      throw new ConvexError("Check the branch evidence, role and publication date.");
    }
    const replacing = topic === contactTopic;
    if (replacing !== (args.contactName !== undefined) || replacing !== (args.ownerEmail !== undefined)
        || (args.contactName?.length ?? 0) > 80 || args.address.length > 200) {
      throw new ConvexError("Check the replacement contact and branch address.");
    }
    const contactName = replacing ? cleanBoundedText(args.contactName, 80, "contactName") : claim.contactName;
    const ownerEmail = replacing ? validateEmail(args.ownerEmail) : claim.ownerEmail;
    if (replacing && (containsContact(contactName) ||
        (contactName === claim.contactName && ownerEmail === claim.ownerEmail))) {
      throw new ConvexError("Provide a corrected manager name or work email.");
    }
    const old = claim.correction;
    if (!replacing && old && old.address === address && old.source === source && old.date === date && old.role === role) {
      throw new ConvexError("Provide updated evidence before resubmitting.");
    }
    await checkBranch(ctx, claim);
    const pending = await ctx.db.query("restaurantClaims")
      .withIndex("by_venue_status", q => q.eq("venueId", claim.venueId).eq("status", "pending"))
      .take(5);
    if (pending.length >= 5 || pending.some(row => row.submittedByUserId === userId)) {
      throw new ConvexError("Branch review queue full or claim already pending.");
    }
    await ctx.db.patch(claim._id, {
      status: "pending", contactName, ownerEmail, verifiedAt: undefined, updatedAt: now,
      correctionRevision: args.revision + 1,
      correction: { topic, address, role, source, date, submittedAt: now }
    });
  }
});

async function reviewBranch(ctx: Pick<QueryCtx, "db">, claim: Doc<"restaurantClaims">) {
  // Missing branches remain reviewable for rejection.
  let branch;
  let error: Error | undefined;
  try {
    branch = await resolveVenueAuthority(ctx, claim.venueId);
    await checkClaimEligibility(ctx, claim, branch.city);
  } catch (cause) {
    if (!(cause instanceof ConvexError)) throw cause;
    error = cause;
  }
  const branchSnapshot = JSON.stringify([
    claim.venueId, branch?.name, branch?.neighborhood, branch?.city,
    branch?.lat, branch?.lng, !!error
  ]);
  return { branch, branchSnapshot, error };
}

export const pendingClaimsForReview = query({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!isClaimReviewer(userId)) return null;
    const result = await ctx.db.query("restaurantClaims")
      .withIndex("by_status", q => q.eq("status", "pending"))
      .filter(q => q.and(
        q.neq(q.field("submittedByUserId"), undefined),
        q.neq(q.field("submittedByUserId"), userId)
      ))
      .paginate({ cursor, numItems: 30 });
    const page = await Promise.all(result.page.map(async row => {
      const { branch, branchSnapshot, error } = await reviewBranch(ctx, row);
      return {
          venueName: branch?.name, neighborhood: branch?.neighborhood,
          lat: branch?.lat, lng: branch?.lng, branchSnapshot,
          branchUnavailable: !!error,
          claimId: row._id, revision: row.correctionRevision ?? 0, evidence: row.correction,
          updatedAt: row.updatedAt ?? row.createdAt,
          venueId: row.venueId, city: row.city ?? branch?.city, contactName: row.contactName, ownerEmail: row.ownerEmail,
          couponTitle: row.couponTitle, couponCode: row.couponCode, previousReason: row.reviewReason,
          rewardType: row.rewardType, discountPercent: row.discountPercent,
          discountAmountAud: row.discountAmountAud, freeItemName: row.freeItemName,
          qualifierType: row.qualifierType, requiredMeals: row.requiredMeals,
          requiredSpendAud: row.requiredSpendAud, spendMode: row.spendMode,
          radiusKm: row.offerRadiusKm ?? OFFER_RADIUS_DEFAULT_KM,
          venueNotes: row.venueNotes, hours: row.hoursOverride, booking: row.bookingUrlOverride,
          instagram: row.instagramOverride
      };
    }));
    return { page, nextCursor: result.isDone ? null : result.continueCursor };
  }
});

export const reviewPendingClaim = mutation({
  args: {
    updatedAt: v.number(), branchSnapshot: v.string(),
    authorityConfirmed: v.optional(v.boolean()),
    claimId: v.id("restaurantClaims"), revision: v.number(),
    status: v.union(v.literal("verified"), v.literal("rejected")),
    reason: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const reviewer = await getActiveAuthUserId(ctx);
    if (!reviewer || !isClaimReviewer(reviewer)) throw new ConvexError("Reviewer access required.");
    const claim = await ctx.db.get(args.claimId);
    if (!claim?.submittedByUserId || claim.submittedByUserId === reviewer ||
        claim.status !== "pending" || (claim.correctionRevision ?? 0) !== args.revision ||
        (claim.updatedAt ?? claim.createdAt) !== args.updatedAt ||
        (claim.correction ? args.revision <= 0 : args.revision !== 0)) {
      throw new ConvexError("Claim changed, unavailable or already reviewed.");
    }
    if (args.status === "rejected" && !correctionTopics.includes(args.reason ?? "")) {
      throw new ConvexError("Choose a reason for rejection.");
    }
    const { branchSnapshot, error } = await reviewBranch(ctx, claim);
    if (args.status === "verified" && error) throw error;
    if (args.branchSnapshot !== branchSnapshot) {
      throw new ConvexError("Branch changed. Review the current evidence.");
    }
    if (args.status === "verified" && args.authorityConfirmed !== true) {
      throw new ConvexError("Confirm the branch and the claimant's authority before approval.");
    }
    await ctx.db.patch(claim._id, {
      reviewedBy: reviewer, reviewedAt: Date.now(),
      authorityConfirmed: args.status === "verified" ? true : undefined,
      reviewReason: args.status === "rejected" ? args.reason : undefined
    });
    return moderateClaim(ctx, args);
  }
});

export const moderateRestaurantClaim = internalMutation({
  args: {
    claimId: v.id("restaurantClaims"),
    status: v.union(v.literal("verified"), v.literal("rejected")),
    expectedUpdatedAt: v.optional(v.number()),
    broadcastOnVerify: v.optional(v.boolean())
  },
  handler: async (ctx, args) => {
    const claim = await ctx.db.get(args.claimId);
    if (args.status === "verified" && claim?.status === "rejected") {
      throw new Error("Rejected claims require a correction before verification.");
    }
    if (claim?.correction && claim.status !== "verified") {
      throw new Error("Use the correction review workflow.");
    }
    if (args.status === "verified" && claim?.status === "pending" &&
        args.expectedUpdatedAt !== (claim.updatedAt ?? claim.createdAt)) {
      throw new Error("Claim changed or expectedUpdatedAt missing. Review again.");
    }
    return moderateClaim(ctx, args);
  }
});

async function moderateClaim(
    ctx: MutationCtx,
    args: { claimId: Id<"restaurantClaims">; status: "verified" | "rejected"; broadcastOnVerify?: boolean }
  ): Promise<{
    updated: boolean;
    status: "verified" | "rejected";
    offerId?: Id<"venueOffers">;
  }> {
    const claim = await ctx.db.get(args.claimId);
    if (!claim) {
      throw new Error("Restaurant claim not found.");
    }
    if (args.status === "verified") await checkBranch(ctx, claim);
    const now = Date.now();
    await ctx.db.patch(claim._id, {
      status: args.status,
      verifiedAt: args.status === "verified" ? now : undefined,
      updatedAt: now
    });

    if (args.status !== "verified") {
      const linkedOffers = await ctx.db
        .query("venueOffers")
        .withIndex("by_claimId", (q) => q.eq("claimId", claim._id))
        .take(20);
      for (const offer of linkedOffers) {
        if (offer.active) {
          await ctx.db.patch(offer._id, { active: false, updatedAt: now });
        }
      }
      return { updated: true, status: args.status };
    }

    const existingOffers = await ctx.db
      .query("venueOffers")
      .withIndex("by_claimId", (q) => q.eq("claimId", claim._id))
      .take(10);

    let offerId = existingOffers[0]?._id;
    if (!offerId && claim.submittedByUserId && claim.couponTitle && claim.couponCode) {
      if (await ownerAtOfferLimit(ctx, claim.submittedByUserId)) {
        return { updated: true, status: args.status };
      }
      const geo = await resolveVenueAuthority(ctx, claim.venueId);
      const radiusKm =
        claim.offerRadiusKm !== undefined
          ? validateOfferRadiusKm(claim.offerRadiusKm)
          : OFFER_RADIUS_DEFAULT_KM;
      const couponCode = validateOfferCouponCode(claim.couponCode);
      const couponConfig = validateOfferCouponConfig({
        rewardType: claim.rewardType,
        discountPercent: claim.discountPercent,
        discountAmountAud: claim.discountAmountAud,
        freeItemName: claim.freeItemName,
        qualifierType: claim.qualifierType,
        requiredMeals: claim.requiredMeals,
        requiredSpendAud: claim.requiredSpendAud,
        spendMode: claim.spendMode
      });
      offerId = await ctx.db.insert("venueOffers", {
        claimId: claim._id,
        ownerUserId: claim.submittedByUserId,
        venueId: geo.venueId,
        city: geo.city,
        venueName: geo.name,
        neighborhood: geo.neighborhood,
        lat: geo.lat,
        lng: geo.lng,
        title: claim.couponTitle,
        couponCode,
        rewardType: couponConfig.rewardType,
        discountPercent: couponConfig.discountPercent,
        discountAmountAud: couponConfig.discountAmountAud,
        freeItemName: couponConfig.freeItemName,
        qualifierType: couponConfig.qualifierType,
        requiredMeals: couponConfig.requiredMeals,
        requiredSpendAud: couponConfig.requiredSpendAud,
        spendMode: couponConfig.spendMode,
        redemptionCount: 0,
        radiusKm,
        targetMode: "nearby",
        active: true,
        broadcastCount: 0,
        redemptionClicks: 0,
        createdAt: now,
        updatedAt: now
      });
    }

    if (args.broadcastOnVerify && offerId && claim.submittedByUserId && claim.couponTitle && claim.couponCode) {
      const offerDoc = await ctx.db.get(offerId);
      if (offerDoc && offerDoc.active) {
        const logId = await ctx.db.insert("offerBroadcastLogs", {
          offerId: offerDoc._id,
          venueId: offerDoc.venueId,
          ownerUserId: claim.submittedByUserId,
          city: offerDoc.city,
          targetMode: offerDoc.targetMode,
          radiusKm: offerDoc.radiusKm,
          matchedSubscribers: 0,
          pushSent: 0,
          emailsSent: 0,
          createdAt: now
        });
        await ctx.db.patch(offerDoc._id, {
          broadcastCount: offerDoc.broadcastCount + 1,
          lastBroadcastAt: now,
          updatedAt: now
        });
        await ctx.scheduler.runAfter(
          0,
          internal.offerActions.dispatchOfferBroadcast,
          {
            offerId: offerDoc._id,
            logId
          }
        );
      }
    }

    return { updated: true, status: args.status, offerId };
}

export const getOfferBroadcastTargets = internalQuery({
  args: { offerId: v.id("venueOffers") },
  handler: async (ctx, args) => {
    const offer = await ctx.db.get(args.offerId);
    const now = Date.now();
    if (
      !offer ||
      !offer.active ||
      (offer.expiresAt !== undefined && offer.expiresAt <= now)
    ) {
      return null;
    }
    const claim = await ctx.db.get(offer.claimId);
    if (!claim || claim.status !== "verified") {
      return null;
    }

    const subs = await ctx.db
      .query("offerSubscriptions")
      .withIndex("by_city_enabled", (q) =>
        q.eq("city", offer.city).eq("enabled", true)
      )
      .take(500);

    const recipients: Array<{
      subscriptionId: Id<"offerSubscriptions">;
      userId: Id<"users">;
      email?: string;
      unsubscribeToken: string;
      distanceKm: number | null;
      channelPush: boolean;
      channelEmail: boolean;
      pushSubs: Array<{
        _id: Id<"pushSubscriptions">;
        endpoint: string;
        p256dh: string;
        auth: string;
      }>;
    }> = [];

    for (const sub of subs) {
      if (sub.userId === offer.ownerUserId) continue;
      const match = doesSubscriberMatchOffer(
        {
          city: sub.city,
          enabled: sub.enabled,
          notifyMode: sub.notifyMode,
          radiusKm: sub.radiusKm,
          channelPush: sub.channelPush,
          channelEmail: sub.channelEmail,
          coarseLat: sub.coarseLat,
          coarseLng: sub.coarseLng
        },
        {
          city: offer.city,
          targetMode: offer.targetMode,
          radiusKm: offer.radiusKm,
          lat: offer.lat,
          lng: offer.lng
        }
      );
      if (!match.matched) continue;

      let pushSubs: Array<{
        _id: Id<"pushSubscriptions">;
        endpoint: string;
        p256dh: string;
        auth: string;
      }> = [];
      if (sub.channelPush) {
        const rows = await ctx.db
          .query("pushSubscriptions")
          .withIndex("by_userId", (q) => q.eq("userId", sub.userId))
          .take(5);
        pushSubs = rows.map((r) => ({
          _id: r._id,
          endpoint: r.endpoint,
          p256dh: r.p256dh,
          auth: r.auth
        }));
      }

      recipients.push({
        subscriptionId: sub._id,
        userId: sub.userId,
        email: sub.channelEmail ? sub.email : undefined,
        unsubscribeToken: sub.unsubscribeToken,
        distanceKm: match.distanceKm,
        channelPush: sub.channelPush,
        channelEmail: sub.channelEmail,
        pushSubs
      });

      if (recipients.length >= 250) break;
    }

    return {
      offer: {
        _id: offer._id,
        venueId: offer.venueId,
        city: offer.city,
        venueName: offer.venueName,
        neighborhood: offer.neighborhood,
        title: offer.title,
        description: offer.description,
        couponCode: offer.couponCode,
        badgeLabel: offer.badgeLabel,
        rewardType: offer.rewardType,
        discountPercent: offer.discountPercent,
        discountAmountAud: offer.discountAmountAud,
        freeItemName: offer.freeItemName,
        qualifierType: offer.qualifierType,
        requiredMeals: offer.requiredMeals,
        requiredSpendAud: offer.requiredSpendAud,
        spendMode: offer.spendMode,
        radiusKm: offer.radiusKm,
        targetMode: offer.targetMode,
        expiresAt: offer.expiresAt
      },
      recipients
    };
  }
});

export const finalizeOfferBroadcast = internalMutation({
  args: {
    offerId: v.id("venueOffers"),
    logId: v.id("offerBroadcastLogs"),
    matchedSubscribers: v.number(),
    pushSent: v.number(),
    emailsSent: v.number(),
    notifiedSubscriptionIds: v.array(v.id("offerSubscriptions"))
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const log = await ctx.db.get(args.logId);
    if (log) {
      await ctx.db.patch(log._id, {
        matchedSubscribers: args.matchedSubscribers,
        pushSent: args.pushSent,
        emailsSent: args.emailsSent
      });
    }
    const offer = await ctx.db.get(args.offerId);
    if (offer) {
      await ctx.db.patch(offer._id, {
        lastBroadcastReach: args.matchedSubscribers,
        updatedAt: now
      });
    }
    for (const subId of args.notifiedSubscriptionIds.slice(0, 250)) {
      const sub = await ctx.db.get(subId);
      if (sub) {
        await ctx.db.patch(sub._id, { lastNotifiedAt: now });
      }
    }
  }
});

export const unsubscribeByToken = internalMutation({
  args: { token: v.string() },
  handler: async (ctx, args): Promise<{ unsubscribed: boolean }> => {
    const clean = sanitizeUnsubscribeToken(args.token);
    if (!clean) return { unsubscribed: false };
    const existing = await ctx.db
      .query("offerSubscriptions")
      .withIndex("by_unsubscribeToken", (q) => q.eq("unsubscribeToken", clean))
      .first();
    if (!existing) return { unsubscribed: false };
    await ctx.db.patch(existing._id, {
      enabled: false,
      updatedAt: Date.now()
    });
    return { unsubscribed: true };
  }
});
