import type { CitySlug } from "./cities";
import type {
  OfferLoyaltyProgress,
  OfferQualifierType,
  OfferRewardType,
  OfferSpendMode,
  VenueOwnerOffer
} from "./types";
import { haversineMeters } from "./visits.ts";

export const OFFER_RADIUS_OPTIONS_KM = [0.5, 1, 2, 3, 5, 10] as const;

export const DEFAULT_OFFER_NOTIFIED_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const OFFER_SELF_LOG_COOLDOWN_MS = 2 * 60 * 60 * 1000;

export const CITY_AREA_ANCHORS: Record<
  CitySlug,
  Array<{ label: string; lat: number; lng: number }>
> = {
  sydney: [
    { label: "Darling Harbour / ICC Sydney", lat: -33.8752, lng: 151.1997 },
    { label: "CBD / Barangaroo / Circular Quay", lat: -33.8647, lng: 151.2065 },
    { label: "Haymarket / Chinatown / Ultimo", lat: -33.8794, lng: 151.2043 },
    { label: "Surry Hills / Darlinghurst", lat: -33.8832, lng: 151.2116 },
    { label: "Pyrmont / Glebe", lat: -33.8712, lng: 151.1904 },
    { label: "Newtown / Marrickville / Inner West", lat: -33.8975, lng: 151.1788 },
    { label: "Bondi / Coogee / Eastern Suburbs", lat: -33.8915, lng: 151.2743 }
  ],
  melbourne: [
    { label: "Melbourne CBD / Flinders Lane / Chinatown", lat: -37.8148, lng: 144.9675 },
    { label: "Fitzroy / Gertrude & Brunswick St", lat: -37.8012, lng: 144.9786 },
    { label: "Collingwood / Smith St", lat: -37.8022, lng: 144.9852 },
    { label: "Carlton / Lygon St", lat: -37.7985, lng: 144.9672 },
    { label: "South Yarra / Prahran / South Melbourne", lat: -37.8384, lng: 144.9823 },
    { label: "Richmond / Victoria St (Little Saigon)", lat: -37.8109, lng: 145.0012 },
    { label: "Footscray / Inner West", lat: -37.8005, lng: 144.9001 }
  ]
};

export function quantizeCoarseClientCoord(val: number): number {
  return Math.round(val * 500) / 500;
}

export function formatOfferDistance(km: number): string {
  if (!Number.isFinite(km) || km < 0) return "";
  if (km < 1) {
    return `${Math.max(10, Math.round(km * 1000))}m`;
  }
  return `${km.toFixed(1)} km`;
}

export interface NearbyOfferMatch {
  offer: VenueOwnerOffer;
  distanceKm: number;
  withinOfferRadius: boolean;
}

export function findNearbyOffers(
  origin: { lat: number; lng: number },
  offers: VenueOwnerOffer[],
  options?: {
    maxKm?: number | null;
    onlyWithinOfferRadius?: boolean;
    nowMs?: number;
  }
): NearbyOfferMatch[] {
  if (!Number.isFinite(origin.lat) || !Number.isFinite(origin.lng)) {
    return [];
  }
  const nowMs = options?.nowMs ?? Date.now();
  const maxKm = options?.maxKm ?? null;
  const onlyWithinOfferRadius = Boolean(options?.onlyWithinOfferRadius);
  const matches: NearbyOfferMatch[] = [];

  for (const offer of offers) {
    if (!offer.active) continue;
    if (offer.expiresAt !== undefined && offer.expiresAt <= nowMs) continue;
    if (!Number.isFinite(offer.lat) || !Number.isFinite(offer.lng)) continue;

    const distanceKm =
      Math.round(
        (haversineMeters(origin.lat, origin.lng, offer.lat, offer.lng) / 1000) *
          100
      ) / 100;
    const withinOfferRadius = distanceKm <= offer.radiusKm;

    if (onlyWithinOfferRadius && !withinOfferRadius) continue;
    if (maxKm !== null && Number.isFinite(maxKm) && distanceKm > maxKm) {
      continue;
    }

    matches.push({
      offer,
      distanceKm,
      withinOfferRadius
    });
  }

  return matches.sort(
    (a, b) => a.distanceKm - b.distanceKm || b.offer.createdAt - a.offer.createdAt
  );
}

export function pickUnnotifiedNearbyOffer(
  nearby: NearbyOfferMatch[],
  notifiedMap: Record<string, number>,
  nowMs = Date.now(),
  cooldownMs = DEFAULT_OFFER_NOTIFIED_COOLDOWN_MS
): NearbyOfferMatch | null {
  for (const item of nearby) {
    if (!item.withinOfferRadius) continue;
    const lastSentAt = notifiedMap[item.offer.id];
    if (
      typeof lastSentAt === "number" &&
      Number.isFinite(lastSentAt) &&
      nowMs - lastSentAt < cooldownMs
    ) {
      continue;
    }
    return item;
  }
  return null;
}

export function matchOfferSubscriberLocal(
  subscriber: {
    city: CitySlug;
    enabled: boolean;
    notifyMode: "nearby_only" | "all_city";
    radiusKm: number;
    channelPush: boolean;
    channelEmail: boolean;
    coarseLat?: number;
    coarseLng?: number;
  },
  offer: {
    city: CitySlug;
    targetMode: "nearby" | "all";
    radiusKm: number;
    lat: number;
    lng: number;
  }
): { matched: boolean; distanceKm: number | null } {
  if (
    !subscriber.enabled ||
    subscriber.city !== offer.city ||
    (!subscriber.channelPush && !subscriber.channelEmail)
  ) {
    return { matched: false, distanceKm: null };
  }
  const hasCoords =
    typeof subscriber.coarseLat === "number" &&
    Number.isFinite(subscriber.coarseLat) &&
    typeof subscriber.coarseLng === "number" &&
    Number.isFinite(subscriber.coarseLng);
  const distanceKm = hasCoords
    ? Math.round(
        (haversineMeters(
          subscriber.coarseLat!,
          subscriber.coarseLng!,
          offer.lat,
          offer.lng
        ) /
          1000) *
          100
      ) / 100
    : null;

  if (subscriber.notifyMode === "nearby_only") {
    if (distanceKm === null) return { matched: false, distanceKm: null };
    const limit =
      offer.targetMode === "nearby"
        ? Math.min(offer.radiusKm, subscriber.radiusKm)
        : subscriber.radiusKm;
    return { matched: distanceKm <= limit, distanceKm };
  }
  if (offer.targetMode === "all") {
    return { matched: true, distanceKm };
  }
  if (distanceKm === null) return { matched: false, distanceKm: null };
  return { matched: distanceKm <= offer.radiusKm, distanceKm };
}

function formatAudNumber(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(2);
}

export function formatOfferRewardBadge(offer: {
  title?: string;
  badgeLabel?: string;
  rewardType?: OfferRewardType;
  discountPercent?: number;
  discountAmountAud?: number;
  freeItemName?: string;
}): string {
  if (
    offer.rewardType === "percent_off" &&
    typeof offer.discountPercent === "number"
  ) {
    return `${offer.discountPercent}% Off`;
  }
  if (
    offer.rewardType === "amount_off" &&
    typeof offer.discountAmountAud === "number"
  ) {
    return `$${formatAudNumber(offer.discountAmountAud)} Off`;
  }
  if (offer.rewardType === "free_item" && offer.freeItemName) {
    return `Free ${offer.freeItemName}`;
  }
  return offer.badgeLabel || offer.title || "Shop Perk";
}

export function formatOfferRuleSummary(offer: {
  title?: string;
  badgeLabel?: string;
  rewardType?: OfferRewardType;
  discountPercent?: number;
  discountAmountAud?: number;
  freeItemName?: string;
  qualifierType?: OfferQualifierType;
  requiredMeals?: number;
  requiredSpendAud?: number;
  spendMode?: OfferSpendMode;
}): string {
  const reward = formatOfferRewardBadge(offer);
  if (
    offer.qualifierType === "meal_count" &&
    typeof offer.requiredMeals === "number"
  ) {
    return `Buy ${offer.requiredMeals} meals → ${reward}`;
  }
  if (
    offer.qualifierType === "spend_threshold" &&
    typeof offer.requiredSpendAud === "number"
  ) {
    const spend = formatAudNumber(offer.requiredSpendAud);
    return offer.spendMode === "single_visit"
      ? `Spend $${spend}+ in 1 visit → ${reward}`
      : `Spend $${spend} total → ${reward}`;
  }
  return reward;
}

export function formatOfferCardPill(offer: VenueOwnerOffer): string {
  const reward = formatOfferRewardBadge(offer);
  if (
    offer.qualifierType === "meal_count" &&
    typeof offer.requiredMeals === "number"
  ) {
    const shortReward = reward.length > 16 ? `${reward.slice(0, 15)}…` : reward;
    return `${offer.requiredMeals} Meals → ${shortReward}`;
  }
  if (
    offer.qualifierType === "spend_threshold" &&
    typeof offer.requiredSpendAud === "number"
  ) {
    const spend = formatAudNumber(offer.requiredSpendAud);
    const shortReward = reward.length > 16 ? `${reward.slice(0, 15)}…` : reward;
    return offer.spendMode === "single_visit"
      ? `$${spend}+ → ${shortReward}`
      : `Spend $${spend} → ${shortReward}`;
  }
  return offer.badgeLabel || reward || offer.couponCode;
}

export function computeOfferProgressPercent(
  offer: {
    qualifierType?: OfferQualifierType;
    requiredMeals?: number;
    requiredSpendAud?: number;
    spendMode?: OfferSpendMode;
  },
  progress?: Pick<
    OfferLoyaltyProgress,
    "mealsLogged" | "spendLoggedAud" | "unlockedRewards"
  > | null
): number {
  if (!progress) return 0;
  if (progress.unlockedRewards >= 1) return 100;
  if (
    offer.qualifierType === "meal_count" &&
    typeof offer.requiredMeals === "number" &&
    offer.requiredMeals > 0
  ) {
    return Math.min(
      100,
      Math.round((progress.mealsLogged / offer.requiredMeals) * 100)
    );
  }
  if (
    offer.qualifierType === "spend_threshold" &&
    typeof offer.requiredSpendAud === "number" &&
    offer.requiredSpendAud > 0
  ) {
    if (offer.spendMode === "single_visit") return 0;
    return Math.min(
      100,
      Math.round((progress.spendLoggedAud / offer.requiredSpendAud) * 100)
    );
  }
  return 0;
}

export function applyOfferProgressLocal(
  current: OfferLoyaltyProgress | null | undefined,
  offer: Pick<
    VenueOwnerOffer,
    | "id"
    | "venueId"
    | "qualifierType"
    | "requiredMeals"
    | "requiredSpendAud"
    | "spendMode"
  >,
  input: {
    mealsDelta?: number;
    spendAmountAud?: number;
    note?: string;
    verifiedByStaff?: boolean;
    nowMs?: number;
  }
): {
  next: OfferLoyaltyProgress;
  newlyUnlockedCount: number;
} {
  const now = input.nowMs ?? Date.now();
  let mealsLogged = current?.mealsLogged ?? 0;
  let spendLoggedAud = current?.spendLoggedAud ?? 0;
  let totalMealsAllTime = current?.totalMealsAllTime ?? 0;
  let totalSpendAllTimeAud = current?.totalSpendAllTimeAud ?? 0;
  let newlyUnlockedCount = 0;
  let mealsDelta = 0;
  let spendDeltaAud = 0;

  if (offer.qualifierType === "meal_count") {
    const reqMeals = offer.requiredMeals ?? 0;
    if (!Number.isInteger(reqMeals) || reqMeals < 2) {
      throw new Error("Offer is missing a valid meal count goal.");
    }
    const delta = input.mealsDelta ?? 1;
    if (!Number.isInteger(delta) || delta < 1 || delta > 5) {
      throw new Error("Meals per log must be between 1 and 5.");
    }
    mealsDelta = delta;
    mealsLogged += delta;
    totalMealsAllTime += delta;
    while (mealsLogged >= reqMeals) {
      newlyUnlockedCount += 1;
      mealsLogged -= reqMeals;
    }
  } else if (offer.qualifierType === "spend_threshold") {
    const reqSpend = offer.requiredSpendAud ?? 0;
    if (!Number.isFinite(reqSpend) || reqSpend < 5) {
      throw new Error("Offer is missing a valid spend threshold.");
    }
    const rawSpend = input.spendAmountAud;
    if (
      typeof rawSpend !== "number" ||
      !Number.isFinite(rawSpend) ||
      rawSpend < 1 ||
      rawSpend > 2000
    ) {
      throw new Error("Spend amount must be between $1 and $2000.");
    }
    spendDeltaAud = Math.round(rawSpend * 100) / 100;
    totalSpendAllTimeAud =
      Math.round((totalSpendAllTimeAud + spendDeltaAud) * 100) / 100;
    if (offer.spendMode === "single_visit") {
      if (spendDeltaAud >= reqSpend - 1e-9) {
        newlyUnlockedCount = 1;
      }
      spendLoggedAud = 0;
    } else {
      spendLoggedAud = Math.round((spendLoggedAud + spendDeltaAud) * 100) / 100;
      while (spendLoggedAud >= reqSpend - 1e-9) {
        newlyUnlockedCount += 1;
        spendLoggedAud = Math.max(
          0,
          Math.round((spendLoggedAud - reqSpend) * 100) / 100
        );
      }
    }
  } else {
    throw new Error("Instant offers do not require meal or spend logging.");
  }

  const entry = {
    loggedAt: now,
    mealsDelta,
    spendDeltaAud,
    ...(input.note?.trim() ? { note: input.note.trim().slice(0, 80) } : {}),
    ...(input.verifiedByStaff ? { verifiedByStaff: true } : {})
  };
  const next: OfferLoyaltyProgress = {
    offerId: offer.id,
    venueId: offer.venueId,
    mealsLogged,
    spendLoggedAud,
    totalMealsAllTime,
    totalSpendAllTimeAud,
    unlockedRewards: (current?.unlockedRewards ?? 0) + newlyUnlockedCount,
    redeemedCount: current?.redeemedCount ?? 0,
    lastStampAt: now,
    lastRedeemedAt: current?.lastRedeemedAt,
    recentEntries: [entry, ...(current?.recentEntries ?? [])].slice(0, 15),
    updatedAt: now
  };
  return { next, newlyUnlockedCount };
}
