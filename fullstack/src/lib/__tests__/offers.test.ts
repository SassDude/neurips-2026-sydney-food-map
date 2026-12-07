import { describe, expect, it } from "vitest";
import {
  DEFAULT_OFFER_NOTIFIED_COOLDOWN_MS,
  applyOfferProgressLocal,
  computeOfferProgressPercent,
  findNearbyOffers,
  formatOfferCardPill,
  formatOfferDistance,
  formatOfferRewardBadge,
  formatOfferRuleSummary,
  matchOfferSubscriberLocal,
  pickUnnotifiedNearbyOffer,
  quantizeCoarseClientCoord
} from "../offers";
import type { VenueOwnerOffer } from "../types";

const ICC_ORIGIN = { lat: -33.8752, lng: 151.1997 };

function makeOffer(overrides: Partial<VenueOwnerOffer> = {}): VenueOwnerOffer {
  return {
    id: "offer-1",
    venueId: "single-o",
    city: "sydney",
    venueName: "Single O",
    neighborhood: "Surry Hills",
    lat: -33.8812,
    lng: 151.2094,
    title: "20% Off Filter Coffee",
    couponCode: "NEURIPS26",
    radiusKm: 2,
    targetMode: "nearby",
    active: true,
    createdAt: 1_700_000_000_000,
    ...overrides
  };
}

describe("offers proximity & matching helpers", () => {
  it("quantizes coordinates to ~220m 0.002-degree grid", () => {
    expect(quantizeCoarseClientCoord(-33.875189)).toBe(-33.876);
    expect(quantizeCoarseClientCoord(151.199712)).toBe(151.2);
    expect(Math.abs(quantizeCoarseClientCoord(-33.8752) - -33.8752)).toBeLessThanOrEqual(
      0.001
    );
  });

  it("formats offer distances in metres (< 1km) and kilometres (>= 1km)", () => {
    expect(formatOfferDistance(0)).toBe("10m");
    expect(formatOfferDistance(0.004)).toBe("10m");
    expect(formatOfferDistance(0.342)).toBe("342m");
    expect(formatOfferDistance(1)).toBe("1.0 km");
    expect(formatOfferDistance(1.54)).toBe("1.5 km");
    expect(formatOfferDistance(-0.2)).toBe("");
    expect(formatOfferDistance(Number.NaN)).toBe("");
  });

  it("findNearbyOffers sorts by distance, ties broken by newest createdAt, and excludes inactive/expired", () => {
    const now = 1_700_000_100_000;
    const veryClose = makeOffer({
      id: "close",
      lat: -33.8758,
      lng: 151.2002,
      radiusKm: 1,
      createdAt: 100
    });
    const sameSpotOlder = makeOffer({
      id: "tie-older",
      lat: -33.8812,
      lng: 151.2094,
      radiusKm: 2,
      createdAt: 100
    });
    const sameSpotNewer = makeOffer({
      id: "tie-newer",
      lat: -33.8812,
      lng: 151.2094,
      radiusKm: 2,
      createdAt: 200
    });
    const farOutsideRadius = makeOffer({
      id: "far",
      lat: -33.8915,
      lng: 151.2743, // Bondi ~7km away
      radiusKm: 2,
      createdAt: 300
    });
    const inactive = makeOffer({
      id: "inactive",
      lat: -33.8753,
      lng: 151.1998,
      active: false
    });
    const expired = makeOffer({
      id: "expired",
      lat: -33.8753,
      lng: 151.1998,
      expiresAt: now
    });
    const validFuture = makeOffer({
      id: "future",
      lat: -33.8765,
      lng: 151.2015,
      expiresAt: now + 60_000,
      radiusKm: 1
    });

    const allMatches = findNearbyOffers(
      ICC_ORIGIN,
      [sameSpotOlder, farOutsideRadius, inactive, expired, veryClose, sameSpotNewer, validFuture],
      { nowMs: now }
    );
    expect(allMatches.map((m) => m.offer.id)).toEqual([
      "close",
      "future",
      "tie-newer",
      "tie-older",
      "far"
    ]);
    expect(allMatches.find((m) => m.offer.id === "far")?.withinOfferRadius).toBe(false);
    expect(allMatches.find((m) => m.offer.id === "close")?.withinOfferRadius).toBe(true);

    const withinOnly = findNearbyOffers(
      ICC_ORIGIN,
      [veryClose, farOutsideRadius],
      { onlyWithinOfferRadius: true, nowMs: now }
    );
    expect(withinOnly.map((m) => m.offer.id)).toEqual(["close"]);

    const cappedMaxKm = findNearbyOffers(
      ICC_ORIGIN,
      [veryClose, farOutsideRadius],
      { maxKm: 1.5, nowMs: now }
    );
    expect(cappedMaxKm.map((m) => m.offer.id)).toEqual(["close"]);

    expect(
      findNearbyOffers({ lat: Number.NaN, lng: 151.2 }, [veryClose], { nowMs: now })
    ).toEqual([]);
  });

  it("includes exact boundary distance === offer.radiusKm when onlyWithinOfferRadius is true", () => {
    const closeOffer = makeOffer({ id: "boundary", lat: -33.876, lng: 151.2005 });
    const base = findNearbyOffers(ICC_ORIGIN, [closeOffer])[0];
    const exactOffer = makeOffer({
      id: "boundary-exact",
      lat: closeOffer.lat,
      lng: closeOffer.lng,
      radiusKm: base.distanceKm
    });
    const matches = findNearbyOffers(ICC_ORIGIN, [exactOffer], {
      onlyWithinOfferRadius: true
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].withinOfferRadius).toBe(true);
  });

  it("pickUnnotifiedNearbyOffer enforces 24h cooldown and withinOfferRadius", () => {
    const now = 1_700_100_000_000;
    const nearby = [
      {
        offer: makeOffer({ id: "outside" }),
        distanceKm: 4.5,
        withinOfferRadius: false
      },
      {
        offer: makeOffer({ id: "recently-sent" }),
        distanceKm: 0.3,
        withinOfferRadius: true
      },
      {
        offer: makeOffer({ id: "expired-cooldown" }),
        distanceKm: 0.7,
        withinOfferRadius: true
      }
    ];

    const picked = pickUnnotifiedNearbyOffer(
      nearby,
      {
        "recently-sent": now - 3600_000,
        "expired-cooldown": now - DEFAULT_OFFER_NOTIFIED_COOLDOWN_MS
      },
      now
    );
    expect(picked?.offer.id).toBe("expired-cooldown");

    const allSuppressed = pickUnnotifiedNearbyOffer(
      nearby,
      {
        "recently-sent": now - 1000,
        "expired-cooldown": now - (DEFAULT_OFFER_NOTIFIED_COOLDOWN_MS - 1)
      },
      now
    );
    expect(allSuppressed).toBeNull();
  });

  it("matchOfferSubscriberLocal enforces city isolation, channels, and nearby vs all_city radius rules", () => {
    const offerNearby = {
      city: "sydney" as const,
      targetMode: "nearby" as const,
      radiusKm: 2,
      lat: -33.8752,
      lng: 151.1997
    };
    const offerAll = {
      ...offerNearby,
      targetMode: "all" as const
    };
    const baseSub = {
      city: "sydney" as const,
      enabled: true,
      notifyMode: "nearby_only" as const,
      radiusKm: 5,
      channelPush: true,
      channelEmail: false,
      coarseLat: -33.876,
      coarseLng: 151.201 // ~0.15 km from ICC
    };

    expect(
      matchOfferSubscriberLocal({ ...baseSub, enabled: false }, offerNearby).matched
    ).toBe(false);
    expect(
      matchOfferSubscriberLocal({ ...baseSub, city: "melbourne" }, offerNearby).matched
    ).toBe(false);
    expect(
      matchOfferSubscriberLocal(
        { ...baseSub, channelPush: false, channelEmail: false },
        offerNearby
      ).matched
    ).toBe(false);

    // nearby_only + nearby uses Math.min(offer.radiusKm, subscriber.radiusKm)
    const farSub = { ...baseSub, coarseLat: -33.8812, coarseLng: 151.235 }; // ~3.3 km
    expect(matchOfferSubscriberLocal(farSub, offerNearby).matched).toBe(false);
    expect(matchOfferSubscriberLocal(farSub, offerAll).matched).toBe(true);
    expect(matchOfferSubscriberLocal(baseSub, offerNearby).matched).toBe(true);

    // all_city + all matches even without coords
    expect(
      matchOfferSubscriberLocal(
        {
          city: "sydney",
          enabled: true,
          notifyMode: "all_city",
          radiusKm: 2,
          channelPush: false,
          channelEmail: true
        },
        offerAll
      )
    ).toEqual({ matched: true, distanceKm: null });

    // all_city + nearby still requires distance <= offer.radiusKm
    expect(
      matchOfferSubscriberLocal(
        {
          city: "sydney",
          enabled: true,
          notifyMode: "all_city",
          radiusKm: 10,
          channelPush: true,
          channelEmail: true,
          coarseLat: farSub.coarseLat,
          coarseLng: farSub.coarseLng
        },
        offerNearby
      ).matched
    ).toBe(false);
    expect(
      matchOfferSubscriberLocal(
        {
          city: "sydney",
          enabled: true,
          notifyMode: "all_city",
          radiusKm: 10,
          channelPush: true,
          channelEmail: true
        },
        offerNearby
      ).matched
    ).toBe(false);
  });

  it("formats reward badges, meal/spend rules, card pills & computes progress percentages", () => {
    const mealOffer = makeOffer({
      id: "meal-offer",
      rewardType: "free_item",
      freeItemName: "Tonkotsu Ramen",
      qualifierType: "meal_count",
      requiredMeals: 5
    });
    expect(formatOfferRewardBadge(mealOffer)).toBe("Free Tonkotsu Ramen");
    expect(formatOfferRuleSummary(mealOffer)).toBe(
      "Buy 5 meals → Free Tonkotsu Ramen"
    );
    expect(formatOfferCardPill(mealOffer)).toBe("5 Meals → Free Tonkotsu R…");

    const spendCumulative = makeOffer({
      id: "spend-cum",
      rewardType: "amount_off",
      discountAmountAud: 20,
      qualifierType: "spend_threshold",
      requiredSpendAud: 100,
      spendMode: "cumulative"
    });
    expect(formatOfferRewardBadge(spendCumulative)).toBe("$20 Off");
    expect(formatOfferRuleSummary(spendCumulative)).toBe(
      "Spend $100 total → $20 Off"
    );
    expect(formatOfferCardPill(spendCumulative)).toBe("Spend $100 → $20 Off");

    const spendSingle = makeOffer({
      id: "spend-single",
      rewardType: "percent_off",
      discountPercent: 15,
      qualifierType: "spend_threshold",
      requiredSpendAud: 60,
      spendMode: "single_visit"
    });
    expect(formatOfferRuleSummary(spendSingle)).toBe(
      "Spend $60+ in 1 visit → 15% Off"
    );
    expect(formatOfferCardPill(spendSingle)).toBe("$60+ → 15% Off");

    expect(
      computeOfferProgressPercent(mealOffer, {
        mealsLogged: 3,
        spendLoggedAud: 0,
        unlockedRewards: 0
      })
    ).toBe(60);
    expect(
      computeOfferProgressPercent(spendCumulative, {
        mealsLogged: 0,
        spendLoggedAud: 45,
        unlockedRewards: 0
      })
    ).toBe(45);
    expect(
      computeOfferProgressPercent(spendSingle, {
        mealsLogged: 0,
        spendLoggedAud: 0,
        unlockedRewards: 1
      })
    ).toBe(100);
  });

  it("applyOfferProgressLocal rolls over X-meal punch-cards and $X cumulative & single-visit thresholds", () => {
    const mealOffer = makeOffer({
      id: "meal-card",
      qualifierType: "meal_count",
      requiredMeals: 5
    });
    const r1 = applyOfferProgressLocal(null, mealOffer, {
      mealsDelta: 3,
      nowMs: 1_000
    });
    expect(r1.newlyUnlockedCount).toBe(0);
    expect(r1.next.mealsLogged).toBe(3);
    expect(r1.next.totalMealsAllTime).toBe(3);

    const r2 = applyOfferProgressLocal(r1.next, mealOffer, {
      mealsDelta: 4,
      note: "Dinner with labmates",
      nowMs: 2_000
    });
    expect(r2.newlyUnlockedCount).toBe(1);
    expect(r2.next.unlockedRewards).toBe(1);
    expect(r2.next.mealsLogged).toBe(2); // 7 mod 5 = 2 carried forward
    expect(r2.next.totalMealsAllTime).toBe(7);

    const spendCum = makeOffer({
      id: "spend-cum",
      qualifierType: "spend_threshold",
      requiredSpendAud: 100,
      spendMode: "cumulative"
    });
    const s1 = applyOfferProgressLocal(null, spendCum, {
      spendAmountAud: 65,
      nowMs: 3_000
    });
    expect(s1.newlyUnlockedCount).toBe(0);
    expect(s1.next.spendLoggedAud).toBe(65);

    const s2 = applyOfferProgressLocal(s1.next, spendCum, {
      spendAmountAud: 150,
      nowMs: 4_000
    });
    expect(s2.newlyUnlockedCount).toBe(2); // 215 total cumulative -> 2 unlocks, $15 remainder
    expect(s2.next.unlockedRewards).toBe(2);
    expect(s2.next.spendLoggedAud).toBe(15);
    expect(s2.next.totalSpendAllTimeAud).toBe(215);

    const spendSingle = makeOffer({
      id: "spend-single",
      qualifierType: "spend_threshold",
      requiredSpendAud: 60,
      spendMode: "single_visit"
    });
    const svLow = applyOfferProgressLocal(null, spendSingle, {
      spendAmountAud: 55,
      nowMs: 5_000
    });
    expect(svLow.newlyUnlockedCount).toBe(0);
    expect(svLow.next.spendLoggedAud).toBe(0);

    const svOk = applyOfferProgressLocal(svLow.next, spendSingle, {
      spendAmountAud: 60,
      nowMs: 6_000
    });
    expect(svOk.newlyUnlockedCount).toBe(1);
    expect(svOk.next.unlockedRewards).toBe(1);
    expect(svOk.next.totalSpendAllTimeAud).toBe(115);
  });
});
