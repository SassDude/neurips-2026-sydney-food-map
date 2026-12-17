"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useConvex } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { ClaimCorrectionQueue } from "./ClaimCorrectionQueue";
import { pilotEnabled } from "@/lib/pilots";
import { VenueCorrection } from "./VenueCorrection";
import { contactTopic, containsContact, correctionSource, correctionText, correctionTopics } from "@/lib/claim-correction";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import {
  CITY_AREA_ANCHORS,
  OFFER_RADIUS_OPTIONS_KM,
  computeOfferProgressPercent,
  findNearbyOffers,
  formatOfferDistance,
  formatOfferRuleSummary,
  quantizeCoarseClientCoord
} from "@/lib/offers";
import type {
  OfferLoyaltyProgress,
  OfferQualifierType,
  OfferRewardType,
  OfferSpendMode,
  OfferSubscriptionPrefs,
  OwnerClaimSummary,
  Venue,
  VenueOwnerOffer
} from "@/lib/types";

const BADGE_PRESETS = [
  "Free Welcome Item",
  "15% Off Bill",
  "20% Off Off-Peak",
  "2-for-1 Special",
  "Conference Perk"
];

export function OfferLoyaltyTracker({
  offer,
  progress,
  isSignedIn = false,
  isConvexLive = false,
  onOpenAuth,
  onLogProgress,
  onRedeemReward
}: {
  offer: VenueOwnerOffer;
  progress?: OfferLoyaltyProgress | null;
  isSignedIn?: boolean;
  isConvexLive?: boolean;
  onOpenAuth?: () => void;
  onLogProgress?: (args: {
    offerId: string;
    mealsDelta?: number;
    spendAmountAud?: number;
    note?: string;
    staffPin?: string;
  }) => Promise<OfferLoyaltyProgress & { newlyUnlockedCount: number }>;
  onRedeemReward?: (args: {
    offerId: string;
    staffPin?: string;
  }) => Promise<{
    redeemed: boolean;
    redemptionPassCode: string;
    unlockedRewards: number;
    redeemedCount: number;
    redeemedAt: number;
  }>;
}) {
  const isMeal = offer.qualifierType === "meal_count";
  const isSpend = offer.qualifierType === "spend_threshold";
  const [mealsDelta, setMealsDelta] = useState<number>(1);
  const [spendInput, setSpendInput] = useState<string>("");
  const [staffPin, setStaffPin] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const [redeemPass, setRedeemPass] = useState<{
    code: string;
    at: number;
  } | null>(null);

  if (!isMeal && !isSpend) return null;

  const pct = computeOfferProgressPercent(offer, progress);
  const unlockedRewards = progress?.unlockedRewards ?? 0;
  const redeemedCount = progress?.redeemedCount ?? 0;
  const reqMeals = offer.requiredMeals ?? 0;
  const reqSpend = offer.requiredSpendAud ?? 0;
  const currentMeals = progress?.mealsLogged ?? 0;
  const currentSpend = progress?.spendLoggedAud ?? 0;
  const ruleText = formatOfferRuleSummary(offer);

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isConvexLive && !isSignedIn) {
      onOpenAuth?.();
      return;
    }
    if (!onLogProgress) return;
    setFeedback(null);
    const parsedSpend = isSpend ? Number(spendInput) : undefined;
    if (isSpend && (!Number.isFinite(parsedSpend) || (parsedSpend ?? 0) < 1)) {
      setFeedback({
        kind: "err",
        text: "Enter the bill amount in AUD ($1–$2,000)."
      });
      return;
    }
    setBusy(true);
    try {
      const res = await onLogProgress({
        offerId: offer.id,
        ...(isMeal ? { mealsDelta } : { spendAmountAud: parsedSpend }),
        ...(offer.requiresStaffPin && staffPin.trim()
          ? { staffPin: staffPin.trim().toUpperCase() }
          : {})
      });
      setSpendInput("");
      setStaffPin("");
      setFeedback({
        kind: "ok",
        text:
          res.newlyUnlockedCount > 0
            ? `Unlocked ${res.newlyUnlockedCount} reward${res.newlyUnlockedCount > 1 ? "s" : ""}! Tap Redeem below at the counter.`
            : isMeal
              ? `Visit logged (${res.mealsLogged}/${reqMeals} meals toward reward).`
              : offer.spendMode === "single_visit"
                ? `Logged $${parsedSpend?.toFixed(2)} (needs $${reqSpend}+ in a single bill to unlock).`
                : `Spend logged ($${res.spendLoggedAud.toFixed(0)}/$${reqSpend} toward reward).`
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not log visit."
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRedeem = async () => {
    if (isConvexLive && !isSignedIn) {
      onOpenAuth?.();
      return;
    }
    if (!onRedeemReward) return;
    setFeedback(null);
    setBusy(true);
    try {
      const res = await onRedeemReward({
        offerId: offer.id,
        ...(offer.requiresStaffPin && staffPin.trim()
          ? { staffPin: staffPin.trim().toUpperCase() }
          : {})
      });
      setStaffPin("");
      setRedeemPass({ code: res.redemptionPassCode, at: res.redeemedAt });
      setFeedback({
        kind: "ok",
        text: "Reward redeemed! Show the counter pass below to your server."
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not redeem reward."
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-line bg-subtle/80 p-3 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-bold text-ink">{ruleText}</span>
        <span className="font-mono text-[10.5px] font-bold text-honey-ink tabular">
          {isMeal
            ? `${currentMeals}/${reqMeals} meals`
            : offer.spendMode === "single_visit"
              ? `Min $${reqSpend} bill`
              : `$${Number.isInteger(currentSpend) ? currentSpend : currentSpend.toFixed(2)} / $${reqSpend}`}
        </span>
      </div>

      {isMeal && reqMeals > 0 && reqMeals <= 12 ? (
        <div className="flex flex-wrap items-center gap-1" aria-label="Meal stamp progress">
          {Array.from({ length: reqMeals }).map((_, idx) => {
            const stamped = unlockedRewards > 0 || idx < currentMeals;
            return (
              <span
                key={idx}
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                  stamped
                    ? "bg-matcha border-matcha text-white"
                    : "bg-surface border-line text-muted"
                }`}
              >
                {stamped ? "✓" : idx + 1}
              </span>
            );
          })}
        </div>
      ) : (
        <div className="h-2 w-full overflow-hidden rounded-full bg-surface border border-line">
          <div
            className="h-full rounded-full bg-matcha transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      {unlockedRewards > 0 && (
        <div className="rounded-lg border border-matcha-border bg-matcha-soft p-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-matcha-ink">
            🎉 {unlockedRewards} Reward{unlockedRewards > 1 ? "s" : ""} Ready
          </span>
          {onRedeemReward && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRedeem()}
              className="btn-press rounded-lg bg-matcha px-3 py-1 text-[11px] font-bold text-white hover:opacity-95 disabled:opacity-50"
            >
              {busy ? "Redeeming..." : "Redeem at Counter"}
            </button>
          )}
        </div>
      )}

      {redeemPass && (
        <div className="rounded-lg border border-matcha bg-surface px-2.5 py-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono font-bold uppercase text-matcha-ink">
              Counter Pass Confirmed
            </div>
            <div className="font-mono text-xs font-extrabold text-ink tracking-wider">
              {redeemPass.code}
            </div>
          </div>
          <span className="text-[10px] text-muted font-mono">
            {new Date(redeemPass.at).toLocaleTimeString("en-AU", {
              hour: "2-digit",
              minute: "2-digit",
              timeZone: CITY_CONFIGS[offer.city ?? "sydney"].timezone
            })}
          </span>
        </div>
      )}

      {onLogProgress && (
        <form onSubmit={handleLog} className="flex flex-wrap items-center gap-1.5">
          {isMeal ? (
            <select
              value={mealsDelta}
              onChange={(e) => setMealsDelta(Number(e.target.value))}
              aria-label="Meals to log"
              className="min-h-[44px] sm:min-h-[32px] rounded-lg border border-line-strong bg-surface px-2 py-1.5 text-base sm:text-[11px] text-ink"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} meal{n > 1 ? "s" : ""}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="number"
              min={1}
              max={2000}
              step="0.5"
              value={spendInput}
              onChange={(e) => setSpendInput(e.target.value)}
              placeholder="$ Spend (AUD)"
              aria-label="Spend amount in AUD"
              className="w-28 min-h-[44px] sm:min-h-[32px] rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-[11px] text-ink"
            />
          )}
          {offer.requiresStaffPin && (
            <input
              type="text"
              value={staffPin}
              onChange={(e) => setStaffPin(e.target.value.toUpperCase())}
              maxLength={8}
              placeholder="Staff PIN"
              aria-label="Staff verification PIN"
              className="w-24 min-h-[44px] sm:min-h-[32px] rounded-lg border border-line-strong bg-surface px-2 py-1.5 font-mono text-base sm:text-[11px] uppercase text-ink"
            />
          )}
          <button
            type="submit"
            disabled={busy}
            className="btn-press min-h-[44px] sm:min-h-[32px] rounded-lg bg-ink px-2.5 py-1.5 text-[11px] font-semibold text-ink-fg hover:bg-ink-2 disabled:opacity-50"
          >
            {busy
              ? "Saving..."
              : isConvexLive && !isSignedIn
                ? "Sign In & Track"
                : isMeal
                  ? `+ Log Meal${mealsDelta > 1 ? "s" : ""}`
                  : "+ Log Spend"}
          </button>
          {redeemedCount > 0 && (
            <span className="ml-auto text-[10px] font-mono text-muted">
              Redeemed {redeemedCount}×
            </span>
          )}
        </form>
      )}

      {feedback && (
        <p
          className={`text-[11px] font-semibold ${
            feedback.kind === "err" ? "text-closed-ink" : "text-matcha-ink"
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}

export function NearbyOffersBrowser({
  cityName,
  hubShort,
  origin,
  hasLiveGps,
  offers,
  loyaltyProgressByOffer = {},
  isSignedIn = false,
  isConvexLive = false,
  onOpenAuth,
  onRequestGps,
  onCopyOfferCode,
  onOpenVenueById,
  onHostAtVenueId,
  onLogOfferProgress,
  onRedeemOfferReward
}: {
  cityName: string;
  hubShort: string;
  origin: { lat: number; lng: number };
  hasLiveGps: boolean;
  offers: VenueOwnerOffer[];
  loyaltyProgressByOffer?: Record<string, OfferLoyaltyProgress>;
  isSignedIn?: boolean;
  isConvexLive?: boolean;
  onOpenAuth?: () => void;
  onRequestGps: () => void;
  onCopyOfferCode: (offer: VenueOwnerOffer) => void;
  onOpenVenueById: (venueId: string, offerId?: string) => void;
  onHostAtVenueId: (venueId: string) => void;
  onLogOfferProgress?: (args: {
    offerId: string;
    mealsDelta?: number;
    spendAmountAud?: number;
    note?: string;
    staffPin?: string;
  }) => Promise<OfferLoyaltyProgress & { newlyUnlockedCount: number }>;
  onRedeemOfferReward?: (args: {
    offerId: string;
    staffPin?: string;
  }) => Promise<{
    redeemed: boolean;
    redemptionPassCode: string;
    unlockedRewards: number;
    redeemedCount: number;
    redeemedAt: number;
  }>;
}) {
  const [maxKm, setMaxKm] = useState<number | null>(null);
  const [typeFilter, setTypeFilter] = useState<
    "all" | "instant" | "meal_count" | "spend_threshold"
  >("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copiedTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const matched = useMemo(() => {
    const base = findNearbyOffers(origin, offers, { maxKm });
    if (typeFilter === "all") return base;
    return base.filter(({ offer }) => {
      const q = offer.qualifierType ?? "instant";
      return q === typeFilter;
    });
  }, [origin, offers, maxKm, typeFilter]);

  const radiusChoices: Array<{ label: string; value: number | null }> = [
    { label: `All ${cityName}`, value: null },
    { label: "≤ 0.5 km", value: 0.5 },
    { label: "≤ 1 km", value: 1 },
    { label: "≤ 2 km", value: 2 },
    { label: "≤ 5 km", value: 5 }
  ];

  const handleCopy = (offer: VenueOwnerOffer) => {
    onCopyOfferCode(offer);
    setCopiedId(offer.id);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      setCopiedId((prev) => (prev === offer.id ? null : prev));
    }, 2200);
  };

  return (
    <section className="rounded-2xl border border-honey-border bg-surface p-5 shadow-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-honey-ink">
            Verified Shop Owner Coupons · Proximity Sorted
          </span>
          <h2 className="font-display mt-0.5 text-xl font-bold text-ink">
            Shop Offers Within X Kilometres ({matched.length})
          </h2>
          <p className="mt-1 text-xs text-muted max-w-2xl leading-relaxed">
            {hasLiveGps
              ? "Sorted live from your current GPS location. Tap any coupon code to copy & claim in-store."
              : `Sorted by distance from ${hubShort}. Enable GPS to see offers right around your street and unlock live proximity alerts.`}
          </p>
        </div>

        <button
          type="button"
          onClick={onRequestGps}
          className={`btn-press min-h-[44px] sm:min-h-[36px] shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold border ${
            hasLiveGps
              ? "bg-matcha-soft text-matcha-ink border-matcha-border"
              : "bg-ink text-ink-fg border-ink hover:bg-ink-2"
          }`}
        >
          {hasLiveGps ? "✓ GPS Distance Active" : "Use My GPS"}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {radiusChoices.map((choice) => {
            const active = maxKm === choice.value;
            return (
              <button
                key={choice.label}
                type="button"
                onClick={() => setMaxKm(choice.value)}
                className={`btn-press min-h-[44px] sm:min-h-[32px] rounded-full px-3 py-1.5 text-xs font-semibold border ${
                  active
                    ? "bg-honey text-white border-honey"
                    : "bg-subtle text-ink border-line hover:border-ink"
                }`}
              >
                {choice.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ["all", "All Types"],
              ["instant", "Instant"],
              ["meal_count", "Meal Cards"],
              ["spend_threshold", "Spend Rewards"]
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTypeFilter(key)}
              className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                typeFilter === key
                  ? "bg-ink text-ink-fg border-ink"
                  : "bg-subtle text-muted border-line hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {matched.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-subtle p-4 text-xs text-muted">
          {offers.length === 0
            ? `No active shop-owner coupons posted in ${cityName} yet. Subscribe below for instant alerts when nearby venues publish offers, or claim your shop below.`
            : `No active shop offers within ${maxKm} km of your current anchor. Try a wider radius or switch to All ${cityName}.`}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {matched.map(({ offer, distanceKm, withinOfferRadius }) => {
            const ruleSummary = formatOfferRuleSummary(offer);
            const isLoyalty =
              offer.qualifierType === "meal_count" ||
              offer.qualifierType === "spend_threshold";
            return (
            <article
              key={offer.id}
              className="hover-lift rounded-2xl border border-honey-border bg-surface p-4 shadow-card flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                  <span className="rounded-full bg-honey-soft border border-honey-border px-2.5 py-0.5 font-bold text-honey-ink">
                    {isLoyalty ? ruleSummary : offer.badgeLabel || ruleSummary}
                  </span>
                  <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-mono font-bold text-ink tabular">
                    {formatOfferDistance(distanceKm)} away
                  </span>
                  {withinOfferRadius && (
                    <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 font-bold text-matcha-ink">
                      Inside {offer.radiusKm} km zone
                    </span>
                  )}
                  {offer.isLocalPreview && (
                    <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 font-bold text-accent-ink">
                      Local Preview
                    </span>
                  )}
                </div>

                <div>
                  <h3
                    onClick={() => onOpenVenueById(offer.venueId, offer.id)}
                    className="font-display text-base font-bold text-ink hover:text-accent cursor-pointer"
                  >
                    {offer.venueName}
                  </h3>
                  <p className="text-[11px] text-muted">{offer.neighborhood}</p>
                </div>

                <p className="text-xs font-semibold text-ink leading-snug">
                  {offer.title}
                </p>
                {offer.description && (
                  <p className="text-xs text-muted leading-relaxed">
                    {offer.description}
                  </p>
                )}

                {isLoyalty && (
                  <OfferLoyaltyTracker
                    offer={offer}
                    progress={loyaltyProgressByOffer[offer.id] ?? null}
                    isSignedIn={isSignedIn}
                    isConvexLive={isConvexLive}
                    onOpenAuth={onOpenAuth}
                    onLogProgress={onLogOfferProgress}
                    onRedeemReward={onRedeemOfferReward}
                  />
                )}

                <button
                  type="button"
                  onClick={() => handleCopy(offer)}
                  className="btn-press w-full rounded-xl border border-honey-border bg-honey-soft px-3 py-2 flex items-center justify-between gap-2 text-left hover:border-honey"
                >
                  <div>
                    <span className="block font-mono text-[9.5px] font-bold uppercase tracking-wider text-honey-ink">
                      {isLoyalty ? "Reward Coupon Code" : "Coupon Code"}
                    </span>
                    <span className="font-mono text-sm font-extrabold tracking-wider text-ink">
                      {offer.couponCode}
                    </span>
                  </div>
                  <span className="rounded-lg bg-surface border border-honey-border px-2.5 py-1 text-[11px] font-bold text-honey-ink">
                    {copiedId === offer.id ? "Copied ✓" : "Copy"}
                  </span>
                </button>

                {offer.expiresAt && (
                  <p className="text-[10.5px] font-mono text-muted">
                    Valid until{" "}
                    {new Date(offer.expiresAt).toLocaleDateString("en-AU", {
                      month: "short",
                      day: "numeric",
                      timeZone: CITY_CONFIGS[offer.city ?? "sydney"].timezone
                    })}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => onOpenVenueById(offer.venueId, offer.id)}
                  className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-ink-fg hover:bg-ink-2"
                >
                  Open Spot
                </button>
                <button
                  type="button"
                  onClick={() => onHostAtVenueId(offer.venueId)}
                  className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                >
                  Host Group Table
                </button>
              </div>
            </article>
          );
          })}
        </div>
      )}
    </section>
  );
}

export function OfferAlertsSubscriberCard({
  city,
  cityName,
  subscription,
  userCoords,
  pushEnabled,
  isSignedIn,
  isConvexLive,
  onOpenAuth,
  onTogglePushAlerts,
  onSaveSubscription
}: {
  city: CitySlug;
  cityName: string;
  subscription: OfferSubscriptionPrefs | null;
  userCoords: { lat: number; lng: number } | null;
  pushEnabled: boolean;
  isSignedIn: boolean;
  isConvexLive: boolean;
  onOpenAuth?: () => void;
  onTogglePushAlerts?: () => Promise<void> | void;
  onSaveSubscription: (args: {
    city: CitySlug;
    enabled: boolean;
    notifyMode: "nearby_only" | "all_city";
    radiusKm: number;
    channelPush: boolean;
    channelEmail: boolean;
    areaLabel?: string;
    coarseLat?: number;
    coarseLng?: number;
    clearLocation?: boolean;
  }) => Promise<boolean | void>;
}) {
  const anchors = CITY_AREA_ANCHORS[city];
  const [enabled, setEnabled] = useState<boolean>(
    subscription?.enabled ?? true
  );
  const [notifyMode, setNotifyMode] = useState<"nearby_only" | "all_city">(
    subscription?.notifyMode ?? "nearby_only"
  );
  const [radiusKm, setRadiusKm] = useState<number>(
    subscription?.radiusKm ?? 2
  );
  const [channelPush, setChannelPush] = useState<boolean>(
    subscription?.channelPush ?? true
  );
  const [channelEmail, setChannelEmail] = useState<boolean>(
    subscription?.channelEmail ?? true
  );
  const [areaLabel, setAreaLabel] = useState<string>(
    subscription?.city === city && subscription.areaLabel
      ? subscription.areaLabel
      : anchors[0].label
  );
  const [coarseLat, setCoarseLat] = useState<number>(
    subscription?.city === city && typeof subscription.coarseLat === "number"
      ? subscription.coarseLat
      : anchors[0].lat
  );
  const [coarseLng, setCoarseLng] = useState<number>(
    subscription?.city === city && typeof subscription.coarseLng === "number"
      ? subscription.coarseLng
      : anchors[0].lng
  );
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (subscription) {
      setEnabled(subscription.enabled);
      setNotifyMode(subscription.notifyMode);
      setRadiusKm(subscription.radiusKm);
      setChannelPush(subscription.channelPush);
      setChannelEmail(subscription.channelEmail);
      if (
        subscription.city === city &&
        typeof subscription.coarseLat === "number" &&
        typeof subscription.coarseLng === "number"
      ) {
        setCoarseLat(subscription.coarseLat);
        setCoarseLng(subscription.coarseLng);
        setAreaLabel(subscription.areaLabel || anchors[0].label);
        return;
      }
    }
    setAreaLabel(anchors[0].label);
    setCoarseLat(anchors[0].lat);
    setCoarseLng(anchors[0].lng);
  }, [subscription, city, anchors]);

  const handleUseMyArea = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (userCoords) {
      setCoarseLat(quantizeCoarseClientCoord(userCoords.lat));
      setCoarseLng(quantizeCoarseClientCoord(userCoords.lng));
      setAreaLabel("My current area (~200m grid)");
      setStatusMsg("Area anchor updated from your GPS (~200m grid).");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setErrorMsg("Browser location is unavailable — pick a neighbourhood below.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setCoarseLat(quantizeCoarseClientCoord(pos.coords.latitude));
        setCoarseLng(quantizeCoarseClientCoord(pos.coords.longitude));
        setAreaLabel("My current area (~200m grid)");
        setStatusMsg("Area anchor updated from your GPS (~200m grid).");
      },
      () => {
        setLocating(false);
        setErrorMsg("Location denied — choose a neighbourhood anchor instead.");
      },
      { enableHighAccuracy: false, timeout: 9000, maximumAge: 60000 }
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (isConvexLive && !isSignedIn) {
      onOpenAuth?.();
      return;
    }
    if (enabled && !channelPush && !channelEmail) {
      setErrorMsg("Select at least one delivery channel (Push or Email).");
      return;
    }
    setSaving(true);
    try {
      if (enabled && channelPush && !pushEnabled && onTogglePushAlerts) {
        await onTogglePushAlerts();
      }
      const res = await onSaveSubscription({
        city,
        enabled,
        notifyMode,
        radiusKm,
        channelPush,
        channelEmail,
        areaLabel,
        coarseLat,
        coarseLng
      });
      if (res !== false) {
        setStatusMsg(
          enabled
            ? notifyMode === "nearby_only"
              ? `Alerts active within ${radiusKm} km of ${areaLabel}.`
              : `Subscribed to all ${cityName} shop offers.`
            : "Offer alerts paused."
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not save offer alert preferences."
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePauseToggle = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (isConvexLive && !isSignedIn) {
      onOpenAuth?.();
      return;
    }
    const nextEnabled = !enabled;
    setEnabled(nextEnabled);
    setSaving(true);
    try {
      await onSaveSubscription({
        city,
        enabled: nextEnabled,
        notifyMode,
        radiusKm,
        channelPush,
        channelEmail,
        areaLabel,
        coarseLat,
        coarseLng
      });
      setStatusMsg(
        nextEnabled ? "Offer alerts resumed!" : "Offer alerts paused."
      );
    } catch (err) {
      setEnabled(!nextEnabled);
      setErrorMsg(
        err instanceof Error ? err.message : "Could not update alert status."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl border border-line bg-surface p-5 shadow-card space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
            Subscriber Proximity Alerts
          </span>
          <h3 className="font-display mt-0.5 text-lg font-bold text-ink">
            Get Nearby &amp; New Shop Offer Alerts
          </h3>
          <p className="text-xs text-muted max-w-2xl">
            Get notified via lock-screen Web Push and/or email whenever a verified venue within X km posts a conference deal or coupon.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handlePauseToggle()}
          className={`btn-press shrink-0 rounded-full px-3 py-1.5 text-xs font-bold border ${
            subscription?.enabled ?? enabled
              ? "bg-matcha-soft text-matcha-ink border-matcha-border"
              : "bg-subtle text-muted border-line"
          }`}
        >
          {(subscription?.enabled ?? enabled) ? "Alerts Active" : "Alerts Paused"}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
        <div className="space-y-1">
          <span className="block font-semibold text-ink">Alert Scope</span>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-subtle p-1">
            <button
              type="button"
              onClick={() => setNotifyMode("nearby_only")}
              className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                notifyMode === "nearby_only"
                  ? "bg-ink text-ink-fg"
                  : "text-muted hover:text-ink"
              }`}
            >
              Nearby (≤ {radiusKm} km)
            </button>
            <button
              type="button"
              onClick={() => setNotifyMode("all_city")}
              className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                notifyMode === "all_city"
                  ? "bg-ink text-ink-fg"
                  : "text-muted hover:text-ink"
              }`}
            >
              All {cityName}
            </button>
          </div>
        </div>

        <label className="block space-y-1">
          <span className="font-semibold text-ink">Distance Radius</span>
          <select
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            className="w-full min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
          >
            {OFFER_RADIUS_OPTIONS_KM.map((km) => (
              <option key={km} value={km}>
                Within {km} km
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-1">
          <label
            htmlFor="offer-neighbourhood-anchor"
            className="block font-semibold text-ink"
          >
            Neighbourhood Anchor
          </label>
          <div className="flex gap-1.5">
            <select
              id="offer-neighbourhood-anchor"
              aria-label="Neighbourhood anchor"
              value={
                anchors.some((a) => a.label === areaLabel) ? areaLabel : "__gps"
              }
              onChange={(e) => {
                const match = anchors.find((a) => a.label === e.target.value);
                if (match) {
                  setAreaLabel(match.label);
                  setCoarseLat(quantizeCoarseClientCoord(match.lat));
                  setCoarseLng(quantizeCoarseClientCoord(match.lng));
                }
              }}
              className="flex-1 min-w-0 min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong bg-subtle px-2.5 py-2 text-base sm:text-xs text-ink"
            >
              {!anchors.some((a) => a.label === areaLabel) && (
                <option value="__gps">{areaLabel}</option>
              )}
              {anchors.map((a) => (
                <option key={a.label} value={a.label}>
                  {a.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={locating}
              onClick={handleUseMyArea}
              className="btn-press min-h-[44px] sm:min-h-[36px] shrink-0 rounded-xl border border-line bg-surface px-2.5 py-2 text-[11px] font-semibold text-ink hover:border-ink disabled:opacity-50"
            >
              {locating ? "..." : "Use My Area"}
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-ink">
            <input
              type="checkbox"
              checked={channelPush}
              onChange={(e) => setChannelPush(e.target.checked)}
              className="rounded border-line accent-accent"
            />
            <span>Lock-screen Push {pushEnabled ? "(Ready)" : ""}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-ink">
            <input
              type="checkbox"
              checked={channelEmail}
              onChange={(e) => setChannelEmail(e.target.checked)}
              className="rounded border-line accent-accent"
            />
            <span>Email Alerts</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-ink">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="rounded border-line accent-matcha"
            />
            <span>Subscribed</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {saving
            ? "Saving..."
            : isConvexLive && !isSignedIn
              ? "Sign In & Subscribe"
              : subscription
                ? "Update Alert Preferences"
                : "Subscribe to Offer Alerts"}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-muted">
          Privacy: only a coarse ~200m grid or neighbourhood centre is saved — never exact street GPS; pause anytime.
        </span>
        {errorMsg ? (
          <span className="font-semibold text-closed-ink">{errorMsg}</span>
        ) : statusMsg ? (
          <span className="font-semibold text-matcha-ink">{statusMsg}</span>
        ) : null}
      </div>
    </form>
  );
}

interface CouponDraftState {
  rewardType: OfferRewardType;
  discountPercent: string;
  discountAmountAud: string;
  freeItemName: string;
  qualifierType: OfferQualifierType;
  requiredMeals: string;
  requiredSpendAud: string;
  spendMode: OfferSpendMode;
  staffPinCode: string;
}

const DEFAULT_COUPON_DRAFT: CouponDraftState = {
  rewardType: "custom",
  discountPercent: "15",
  discountAmountAud: "20",
  freeItemName: "",
  qualifierType: "instant",
  requiredMeals: "5",
  requiredSpendAud: "100",
  spendMode: "cumulative",
  staffPinCode: ""
};

function draftToConfigPayload(draft: CouponDraftState, titleFallback?: string) {
  const discountPercent =
    draft.rewardType === "percent_off"
      ? Number(draft.discountPercent)
      : undefined;
  const discountAmountAud =
    draft.rewardType === "amount_off"
      ? Number(draft.discountAmountAud)
      : undefined;
  const freeItemName =
    draft.rewardType === "free_item"
      ? draft.freeItemName.trim()
      : undefined;
  const requiredMeals =
    draft.qualifierType === "meal_count"
      ? Number(draft.requiredMeals)
      : undefined;
  const requiredSpendAud =
    draft.qualifierType === "spend_threshold"
      ? Number(draft.requiredSpendAud)
      : undefined;
  const spendMode =
    draft.qualifierType === "spend_threshold" ? draft.spendMode : undefined;
  const staffPinCode = draft.staffPinCode.trim()
    ? draft.staffPinCode.trim().toUpperCase()
    : undefined;
  const preview = formatOfferRuleSummary({
    title: titleFallback,
    rewardType: draft.rewardType,
    discountPercent: Number.isFinite(discountPercent)
      ? discountPercent
      : undefined,
    discountAmountAud: Number.isFinite(discountAmountAud)
      ? discountAmountAud
      : undefined,
    freeItemName,
    qualifierType: draft.qualifierType,
    requiredMeals: Number.isInteger(requiredMeals) ? requiredMeals : undefined,
    requiredSpendAud: Number.isFinite(requiredSpendAud)
      ? requiredSpendAud
      : undefined,
    spendMode
  });
  return {
    config: {
      rewardType: draft.rewardType,
      ...(discountPercent !== undefined ? { discountPercent } : {}),
      ...(discountAmountAud !== undefined ? { discountAmountAud } : {}),
      ...(freeItemName !== undefined ? { freeItemName } : {}),
      qualifierType: draft.qualifierType,
      ...(requiredMeals !== undefined ? { requiredMeals } : {}),
      ...(requiredSpendAud !== undefined ? { requiredSpendAud } : {}),
      ...(spendMode !== undefined ? { spendMode } : {})
    },
    staffPinCode,
    preview
  };
}

function CouponRuleBuilderFields({
  draft,
  onChange,
  onApplyPreset,
  includeStaffPin = false,
  compact = false
}: {
  draft: CouponDraftState;
  onChange: (updater: (prev: CouponDraftState) => CouponDraftState) => void;
  onApplyPreset?: (preset: {
    title: string;
    code: string;
    patch: Partial<CouponDraftState>;
  }) => void;
  includeStaffPin?: boolean;
  compact?: boolean;
}) {
  const { preview } = draftToConfigPayload(draft);
  const inputSurface = compact ? "bg-surface" : "bg-subtle";

  return (
    <div className="space-y-2.5 text-xs">
      {onApplyPreset && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-muted mr-1">
            Quick templates:
          </span>
          {(
            [
              {
                label: "5 Meals → Free Main",
                title: "Buy 5 meals, get 1 main dish free",
                code: "MEALS5FREE",
                patch: {
                  qualifierType: "meal_count" as const,
                  requiredMeals: "5",
                  rewardType: "free_item" as const,
                  freeItemName: "Main Dish"
                }
              },
              {
                label: "Spend $100 → $20 Off",
                title: "Spend $100 total, get $20 off next bill",
                code: "SPEND100",
                patch: {
                  qualifierType: "spend_threshold" as const,
                  requiredSpendAud: "100",
                  spendMode: "cumulative" as const,
                  rewardType: "amount_off" as const,
                  discountAmountAud: "20"
                }
              },
              {
                label: "Spend $50 → Free Dessert",
                title: "Spend $50+ in 1 visit, get a free dessert",
                code: "SWEET50",
                patch: {
                  qualifierType: "spend_threshold" as const,
                  requiredSpendAud: "50",
                  spendMode: "single_visit" as const,
                  rewardType: "free_item" as const,
                  freeItemName: "Dessert"
                }
              },
              {
                label: "15% Off Instant",
                title: "15% off your order with code",
                code: "SAVE15NOW",
                patch: {
                  qualifierType: "instant" as const,
                  rewardType: "percent_off" as const,
                  discountPercent: "15"
                }
              }
            ] as const
          ).map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() =>
                onApplyPreset({
                  title: p.title,
                  code: p.code,
                  patch: p.patch
                })
              }
              className="btn-press rounded-full border border-honey-border bg-honey-soft px-2.5 py-1 text-[10.5px] font-bold text-honey-ink hover:border-honey"
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="block space-y-1">
          <span className="font-semibold text-ink">Qualification Rule</span>
          <select
            value={draft.qualifierType}
            onChange={(e) => {
              const nextQ = e.target.value as OfferQualifierType;
              onChange((prev) => ({ ...prev, qualifierType: nextQ }));
            }}
            className={`w-full min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong ${inputSurface} px-2.5 py-2 text-base sm:text-xs`}
          >
            <option value="instant">Instant Coupon (No Threshold)</option>
            <option value="meal_count">Meal Punch-Card (X Meals)</option>
            <option value="spend_threshold">Spend Milestone ($X AUD)</option>
          </select>
        </label>

        <label className="block space-y-1">
          <span className="font-semibold text-ink">Reward Type</span>
          <select
            value={draft.rewardType}
            onChange={(e) => {
              const nextR = e.target.value as OfferRewardType;
              onChange((prev) => ({ ...prev, rewardType: nextR }));
            }}
            className={`w-full min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong ${inputSurface} px-2.5 py-2 text-base sm:text-xs`}
          >
            <option value="custom">Custom / Preset Text</option>
            <option value="percent_off">% Discount Off Bill</option>
            <option value="amount_off">$ Dollar Discount Off Bill</option>
            <option value="free_item">Free Food / Drink Item</option>
          </select>
        </label>

        {draft.qualifierType === "meal_count" && (
          <label className="block space-y-1">
            <span className="font-semibold text-ink">
              Meals Needed (2–50)
            </span>
            <input
              type="number"
              min={2}
              max={50}
              step={1}
              required
              value={draft.requiredMeals}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, requiredMeals: e.target.value }))
              }
              className={`w-full rounded-xl border border-line ${inputSurface} px-3 py-2 text-xs`}
            />
          </label>
        )}

        {draft.qualifierType === "spend_threshold" && (
          <>
            <label className="block space-y-1">
              <span className="font-semibold text-ink">
                Spend Required ($5–$5,000 AUD)
              </span>
              <input
                type="number"
                min={5}
                max={5000}
                step="1"
                required
                value={draft.requiredSpendAud}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    requiredSpendAud: e.target.value
                  }))
                }
                className={`w-full rounded-xl border border-line ${inputSurface} px-3 py-2 text-xs`}
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-ink">Spend Tracking</span>
              <select
                value={draft.spendMode}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    spendMode:
                      e.target.value === "single_visit"
                        ? "single_visit"
                        : "cumulative"
                  }))
                }
                className={`w-full min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong ${inputSurface} px-2.5 py-2 text-base sm:text-xs`}
              >
                <option value="cumulative">Cumulative across visits</option>
                <option value="single_visit">Single visit minimum bill</option>
              </select>
            </label>
          </>
        )}

        {draft.rewardType === "percent_off" && (
          <label className="block space-y-1">
            <span className="font-semibold text-ink">Discount % (1–100)</span>
            <input
              type="number"
              min={1}
              max={100}
              step={1}
              required
              value={draft.discountPercent}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  discountPercent: e.target.value
                }))
              }
              className={`w-full rounded-xl border border-line ${inputSurface} px-3 py-2 text-xs`}
            />
          </label>
        )}

        {draft.rewardType === "amount_off" && (
          <label className="block space-y-1">
            <span className="font-semibold text-ink">
              Discount Amount ($1–$500 AUD)
            </span>
            <input
              type="number"
              min={1}
              max={500}
              step="1"
              required
              value={draft.discountAmountAud}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  discountAmountAud: e.target.value
                }))
              }
              className={`w-full rounded-xl border border-line ${inputSurface} px-3 py-2 text-xs`}
            />
          </label>
        )}

        {draft.rewardType === "free_item" && (
          <label className="block space-y-1">
            <span className="font-semibold text-ink">Free Food / Item</span>
            <input
              type="text"
              required
              maxLength={80}
              value={draft.freeItemName}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, freeItemName: e.target.value }))
              }
              placeholder="e.g. Tonkotsu Ramen, Pastry, Matcha Latte"
              className={`w-full rounded-xl border border-line ${inputSurface} px-3 py-2 text-xs`}
            />
          </label>
        )}

        {includeStaffPin && draft.qualifierType !== "instant" && (
          <label className="block space-y-1">
            <span className="font-semibold text-ink">
              Staff Counter PIN (optional, 4–8 chars)
            </span>
            <input
              type="text"
              maxLength={8}
              value={draft.staffPinCode}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  staffPinCode: e.target.value.toUpperCase()
                }))
              }
              placeholder="e.g. CAFE88 (blank = diner self-log)"
              className={`w-full rounded-xl border border-line ${inputSurface} px-3 py-2 font-mono uppercase text-xs`}
            />
          </label>
        )}
      </div>

      <div className="rounded-xl border border-honey-border bg-honey-soft/70 px-3 py-1.5 text-[11px] font-semibold text-honey-ink">
        Diner Rule Preview: <span className="text-ink">{preview}</span>
      </div>
    </div>
  );
}

const practiceSteps = [
  ["Draft", "Sam’s sample manager letter names the restaurant but leaves out the branch address.", "Simulate submission"],
  ["Pending", "The fictional claim is waiting for a reviewer.", "Start sample review"],
  ["Under review", "Compare the letter with the selected branch. Can you confirm which location Sam manages?", "Show review decision"],
  ["Rejected", "The letter is missing the branch address. Add it so the reviewer can match the location.", "Add branch address to letter"],
  ["Corrected draft", "Sam’s letter now includes the branch address shown above.", "Resubmit corrected sample"],
  ["Resubmitted · Pending", "The corrected letter is ready for another review.", "Review corrected sample"],
  ["Under review", "The address on Sam’s corrected letter matches the selected branch.", "Simulate approval"],
  ["Approved in practice", "No access was granted. Ownership and the listing are unchanged.", "Restart practice"],
] as const;

function ClaimPractice({ branch }: { branch: string }) {
  const [step, setStep] = useState(0);
  const [status, detail, action] = practiceSteps[step];
  return (
    <section aria-label="Fictional claim practice" className="space-y-2 border-b border-line pb-3">
      <h4 className="font-bold">Fictional claim practice</h4>
      <p>Sample branch · {branch}</p>
      <p className="text-muted">
        This exercise runs in memory and is disconnected from real claims. Nothing is sent.
        For real claims, sign in and open the rejected branch in My Venues to submit a correction for review.
      </p>
      <div role="status" aria-atomic="true">
        <strong>Practice · {status}</strong>
        <p>{detail}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setStep((step + 1) % practiceSteps.length)}
          className="btn-press min-h-11 rounded-xl border border-line-strong px-4 font-semibold">
          {action}
        </button>
        {step > 0 && step < practiceSteps.length - 1 && (
          <button type="button" onClick={() => setStep(0)} className="min-h-11 font-semibold underline">
            Reset practice
          </button>
        )}
      </div>
    </section>
  );
}

function OwnerToolsPreview({ venue }: { venue?: Venue }) {
  const [draft, setDraft] = useState<CouponDraftState>({
    ...DEFAULT_COUPON_DRAFT, rewardType: "percent_off"
  });
  return (
    <div className="space-y-3 rounded-xl border border-line bg-subtle p-3">
      {venue ? (
        <ClaimPractice key={`${venue.city}-${venue.id}`} branch={`${venue.name} · ${venue.address || venue.neighborhood}`} />
      ) : (
        <p>Choose a branch above to practise a fictional claim.</p>
      )}
      <p className="text-sm">
        Try a sample reward to see what diners would see. Nothing is saved, submitted or published.
      </p>
      <CouponRuleBuilderFields
        compact
        draft={draft}
        onChange={setDraft}
        onApplyPreset={({ patch }) => setDraft({ ...DEFAULT_COUPON_DRAFT, ...patch })}
      />
    </div>
  );
}

function RejectedClaimHelp({ claim, signedIn }: { claim: OwnerClaimSummary; signedIn: boolean }) {
  const client = useConvex();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [topic, setTopic] = useState("");
  const [manager, setManager] = useState(claim.contactName);
  const [email, setEmail] = useState(claim.ownerEmail);
  const replacing = topic === contactTopic;
  const contactReady = !replacing || (manager.trim() && !containsContact(manager)
    && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
    && (manager.trim() !== claim.contactName || email.trim().toLowerCase() !== claim.ownerEmail));
  const [address, setAddress] = useState("");
  const [role, setRole] = useState("");
  const [source, setSource] = useState("");
  const [date, setDate] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Australia/Sydney" }).format(new Date());
  const badDate = !!date && (date.length !== 10 || date > today);
  const badSource = !!source && !correctionSource(source);
  const contact = containsContact(address) || containsContact(source);
  if (claim.status === "pending") return <p role="status">Correction pending manual review. Check My Venues for the decision.</p>;
  const ready = topic && address.trim() && role && source && date && !badDate && !badSource && !contact;
  const field = "block w-full min-h-11 rounded-xl border border-line-strong bg-surface px-3 text-base";
  return (
    <div className="space-y-2 text-sm">
      <p role="status"><strong>Ownership claim rejected.</strong> You can’t edit or resubmit through the original form, even with a different email.</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Check the branch address against the restaurant’s official website. If you chose the wrong branch, use + Claim Another to select the correct one.</li>
        <li>Check the manager’s name and work email in My Venues. Use the manager or work email topic to replace them.</li>
      </ol>
      {claim.reviewReason && <p>Reviewer feedback · {claim.reviewReason}</p>}
      <p>Local drafts and fictional practice stay private. Use Submit correction below to send evidence for manual review.</p>
      <details className="rounded-xl border border-line p-3">
        <summary className="cursor-pointer py-2 font-bold">Prepare private correction notes</summary>
        <p>{claim.venueName} · {claim.neighborhood} · {claim.city}</p>
        <p>Only Submit correction sends these fields to reviewers. Listing and reward details stay on the claim. Leave contact details and private documents out of the evidence.</p>
        <fieldset className="mt-3 min-w-0 space-y-3" onChange={() => setConfirmed(false)}>
          <label className="block">What do you want to correct?
            <select className={field} value={topic} onChange={e => setTopic(e.target.value)}>
              <option value="">Choose a topic</option>
              {correctionTopics.map(t => <option key={t}>{t}</option>)}
            </select>
          </label>
          {replacing && <>
            <p>These fields replace the claim contact on submission. They are excluded from downloaded notes. The manager name may appear on approved listing updates.</p>
            <label className="block">Corrected manager name
              <input className={field} maxLength={80} value={manager} onChange={e => setManager(e.target.value)} />
            </label>
            <label className="block">Corrected work email
              <input type="email" className={field} maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
            </label>
            {!contactReady && <p>Enter a valid name and work email, changing at least one.</p>}
          </>}
          <label className="block">Correct branch address
            <input className={field} autoComplete="off" maxLength={200} value={address} onChange={e => setAddress(e.target.value)} />
          </label>
          <label className="block">Your role at this branch
            <select className={field} value={role} onChange={e => setRole(e.target.value)}>
              <option value="">Choose your role</option>
              <option>Owner</option><option>Manager</option><option>Authorised representative</option>
            </select>
          </label>
          <label className="block">Official branch page URL
            <input type="url" className={field} autoComplete="off" maxLength={500} value={source}
              aria-invalid={badSource} onChange={e => setSource(e.target.value)} />
          </label>
          {badSource && <p role="alert">Use a public http or https page without credentials, query parameters or fragments.</p>}
          {contact && <p role="alert">Remove contact details from the address and link.</p>}
          <label className="block">Page publication or update date
            <input type="date" className={field} max={today} value={date} aria-invalid={badDate} onChange={e => setDate(e.target.value)} />
          </label>
          {badDate && <p role="alert">Use a date on or before today.</p>}
        </fieldset>
        <label className="flex min-h-11 items-center gap-2 py-2">
          <input type="checkbox" disabled={!ready} checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          I checked that this venue published the page for this branch and my notes contain no private contact details.
        </label>
        {ready && confirmed && (
          <a className="inline-block py-3 font-bold underline" download="private-claim-notes.txt"
            href={`data:text/plain;charset=utf-8,${encodeURIComponent(correctionText(claim, { topic, address, role, source, date }))}`}>
            Download private notes
          </a>
        )}
        {signedIn && client && !sent && <button type="button" className="block min-h-11 font-bold underline disabled:opacity-50"
          disabled={sending || !ready || !confirmed || !contactReady} onClick={async () => {
            setSending(true);
            setError("");
            try {
              await client.mutation(api.offers.resubmitClaimCorrection, {
                claimId: claim.id as Id<"restaurantClaims">, revision: claim.correctionRevision ?? 0,
                topic, address, role, source, date,
                ...(replacing ? { contactName: manager, ownerEmail: email } : {})
              });
              setSent(true);
            } catch (err) {
              setError(err instanceof ConvexError && typeof err.data === "string" ? err.data : "Submission failed. Check My Venues before retrying.");
            } finally {
              setSending(false);
            }
          }}>{sending ? "Submitting…" : "Submit correction"}</button>}
        {error && <p role="alert">{error}</p>}
        {sent && <p role="status">Correction submitted for manual review.</p>}
      </details>
    </div>
  );
}

export function OwnerOffersStudio({
  city,
  cityName,
  venues,
  initialClaimVenueId,
  myClaims,
  myOffers,
  isSignedIn,
  isConvexLive,
  onOpenAuth,
  onSubmitClaim,
  onUpdateOwnerVenueDetails,
  onUpsertVenueOffer,
  onToggleVenueOfferActive,
  onDeleteVenueOffer,
  onEstimateOfferReach,
  onBroadcastVenueOffer
}: {
  city: CitySlug;
  cityName: string;
  venues: Venue[];
  initialClaimVenueId?: string | null;
  myClaims: OwnerClaimSummary[];
  myOffers: VenueOwnerOffer[];
  isSignedIn: boolean;
  isConvexLive: boolean;
  onOpenAuth?: () => void;
  onSubmitClaim: (claim: {
    venueId: string;
    ownerEmail: string;
    contactName: string;
    couponTitle: string;
    couponCode: string;
    rewardType?: OfferRewardType;
    discountPercent?: number;
    discountAmountAud?: number;
    freeItemName?: string;
    qualifierType?: OfferQualifierType;
    requiredMeals?: number;
    requiredSpendAud?: number;
    spendMode?: OfferSpendMode;
    venueNotes?: string;
    hoursOverride?: string;
    bookingUrlOverride?: string;
    instagramOverride?: string;
    offerRadiusKm?: number;
  }) => Promise<boolean>;
  onUpdateOwnerVenueDetails?: (args: {
    claimId: string;
    venueNotes?: string;
    hoursOverride?: string;
    bookingUrlOverride?: string;
    instagramOverride?: string;
  }) => Promise<void>;
  onUpsertVenueOffer?: (args: {
    claimId: string;
    offerId?: string;
    title: string;
    description?: string;
    couponCode: string;
    badgeLabel?: string;
    rewardType?: OfferRewardType;
    discountPercent?: number;
    discountAmountAud?: number;
    freeItemName?: string;
    qualifierType?: OfferQualifierType;
    requiredMeals?: number;
    requiredSpendAud?: number;
    spendMode?: OfferSpendMode;
    staffPinCode?: string;
    clearStaffPin?: boolean;
    radiusKm: number;
    targetMode: "nearby" | "all";
    active?: boolean;
    expiresInDays?: number;
  }) => Promise<{ offerId: string } | void>;
  onToggleVenueOfferActive?: (args: {
    offerId: string;
    active: boolean;
  }) => Promise<void>;
  onDeleteVenueOffer?: (offerId: string) => Promise<void>;
  onEstimateOfferReach?: (args: {
    claimId: string;
    radiusKm: number;
    targetMode: "nearby" | "all";
  }) => Promise<{
    label: string;
    exactCount: number | null;
    hasPush: boolean;
    hasEmail: boolean;
  }>;
  onBroadcastVenueOffer?: (offerId: string) => Promise<{
    scheduled: boolean;
    logId: string;
  } | void>;
}) {
  const client = useConvex();
  const claimableVenues = useMemo(
    () => venues.filter((v) => v.tier !== "hq" && v.tier !== "precinct"),
    [venues]
  );

  const pilot = pilotEnabled("venues");
  const [venueId, setVenueId] = useState(
    initialClaimVenueId || (pilot ? "" : claimableVenues[0]?.id || "")
  );
  const [branchQuery, setBranchQuery] = useState("");
  const [spotHelp, setSpotHelp] = useState(false);
  const matches = useMemo(() => {
    if (!pilot || !branchQuery.trim()) return claimableVenues;
    const terms = branchQuery.trim().toLowerCase().split(/\s+/);
    return claimableVenues.filter(v => {
      const location = [v.name, v.neighborhood, v.address].join(" ").toLowerCase();
      return terms.every(term => location.includes(term));
    });
  }, [branchQuery, claimableVenues, pilot]);
  const [ownerEmail, setOwnerEmail] = useState("");
  const [contactName, setContactName] = useState("");
  const [couponTitle, setCouponTitle] = useState("");
  const [includeOffer, setIncludeOffer] = useState(false);
  const [couponCode, setCouponCode] = useState("NEURIPS26");
  const [claimCouponDraft, setClaimCouponDraft] =
    useState<CouponDraftState>(DEFAULT_COUPON_DRAFT);
  const [showClaimRuleBuilder, setShowClaimRuleBuilder] = useState(false);
  const [offerRadiusKm, setOfferRadiusKm] = useState<number>(2);
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [hoursOverride, setHoursOverride] = useState("");
  const [venueNotes, setVenueNotes] = useState("");
  const [bookingUrlOverride, setBookingUrlOverride] = useState("");
  const [instagramOverride, setInstagramOverride] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  const [panelMode, setPanelMode] = useState<"claim" | "manage">(
    myClaims.length > 0 ? "manage" : "claim"
  );

  const appliedTarget = React.useRef<string | null>(null);
  const [ownerPath, setOwnerPath] = useState<"claim" | "preview" | null>(null);
  const selectedVenue = matches.find(v => v.id === venueId);
  const rejectedClaim = isConvexLive && myClaims.find(claim =>
    claim.city === city && claim.venueId === venueId && (claim.status === "rejected" ||
      (claim.status === "pending" && claim.correctionRevision))
  );
  const rejected = !!rejectedClaim;
  const showClaim = !rejected && (!pilot || (selectedVenue && ownerPath === "claim" && isConvexLive && isSignedIn));
  const studio = React.useRef<HTMLElement>(null);
  const chooseBranch = React.useCallback((id: string) => {
    setVenueId(id);
    setOwnerPath(null);
    setSubmitted(false);
    setClaimError(null);
    setHoursOverride("");
    setVenueNotes("");
    setBookingUrlOverride("");
    setInstagramOverride("");
  }, []);
  useEffect(() => {
    if (pilot && (initialClaimVenueId || window.location.hash === "#restaurant-owner")) {
      studio.current?.focus();
      studio.current?.scrollIntoView?.({ block: "start" });
    }
  }, [pilot, initialClaimVenueId]);
  useEffect(() => {
    const target = initialClaimVenueId ? city + ":" + initialClaimVenueId : null;
    if (!target) appliedTarget.current = null;
    if (
      initialClaimVenueId && appliedTarget.current !== target &&
      claimableVenues.some((v) => v.id === initialClaimVenueId)
    ) {
      appliedTarget.current = target;
      setBranchQuery("");
      chooseBranch(initialClaimVenueId);
      setPanelMode("claim");
      return;
    }
    if (pilot) {
      if (venueId && !claimableVenues.some(v => v.id === venueId)) chooseBranch("");
    } else if (
      claimableVenues.length > 0 &&
      !claimableVenues.some((v) => v.id === venueId)
    ) {
      setVenueId(claimableVenues[0].id);
    }
  }, [city, initialClaimVenueId, claimableVenues, venueId, pilot, chooseBranch]);

  useEffect(() => {
    if (myClaims.length > 0 && !initialClaimVenueId) {
      setPanelMode("manage");
    }
  }, [myClaims.length, initialClaimVenueId]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showClaim || !selectedVenue || claiming) return;
    setClaimError(null);
    setSubmitted(false);
    if (isConvexLive && !isSignedIn) {
      onOpenAuth?.();
      return;
    }
    setClaiming(true);
    try {
      const sendOffer = !pilot && includeOffer;
      const config = sendOffer ? draftToConfigPayload(claimCouponDraft, couponTitle).config : {};
      const ok = await onSubmitClaim({
        venueId,
        ownerEmail,
        contactName,
        couponTitle: sendOffer ? couponTitle : "",
        couponCode: sendOffer ? couponCode : "",
        ...config,
        ...(!pilot ? { offerRadiusKm } : {}),
        ...(hoursOverride.trim() ? { hoursOverride: hoursOverride.trim() } : {}),
        ...(venueNotes.trim() ? { venueNotes: venueNotes.trim() } : {}),
        ...(bookingUrlOverride.trim()
          ? { bookingUrlOverride: bookingUrlOverride.trim() }
          : {}),
        ...(instagramOverride.trim()
          ? { instagramOverride: instagramOverride.trim() }
          : {})
      });
      if (ok) {
        setSubmitted(true);
        setCouponTitle("");
        setIncludeOffer(false);
        setClaimCouponDraft(DEFAULT_COUPON_DRAFT);
        setHoursOverride("");
        setVenueNotes("");
        setBookingUrlOverride("");
        setInstagramOverride("");
      }
    } catch (err) {
      setClaimError(
        err instanceof Error ? err.message : "Could not submit claim right now."
      );
    } finally {
      setClaiming(false);
    }
  };

  return (
    <section ref={studio} id={pilot ? "restaurant-owner" : undefined} tabIndex={-1}
      aria-label="Restaurant owners" className="scroll-mt-24 rounded-2xl border border-line bg-surface p-5 shadow-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
            For {cityName} Shop &amp; Restaurant Owners
          </span>
          <h3 className="font-display mt-1 text-lg font-bold text-ink">
            {pilot ? "List or claim your restaurant" : "Claim your restaurant"}
          </h3>
          {!pilot && <p className="text-xs text-muted max-w-2xl">
            {isConvexLive ? "Ownership requires review. Offers are optional."
              : "Local preview only. Use sample details. This browser stores the preview. Nothing is sent for verification or published."}
          </p>}
        </div>

        {myClaims.length > 0 && (
          <div className="inline-flex rounded-xl border border-line bg-subtle p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPanelMode("manage")}
              className={`rounded-lg px-3 py-1.5 transition ${
                panelMode === "manage"
                  ? "bg-ink text-ink-fg"
                  : "text-muted hover:text-ink"
              }`}
            >
              My Venues ({myClaims.length})
            </button>
            <button
              type="button"
              onClick={() => { setPanelMode("claim"); setOwnerPath(null); }}
              className={`rounded-lg px-3 py-1.5 transition ${
                panelMode === "claim"
                  ? "bg-ink text-ink-fg"
                  : "text-muted hover:text-ink"
              }`}
            >
              {pilot && !isConvexLive ? "Owner options" : "+ Claim Another"}
            </button>
          </div>
        )}
      </div>

      {client && isSignedIn && isConvexLive && <ClaimCorrectionQueue />}
      {panelMode === "manage" && myClaims.length > 0 ? (
        <div className="space-y-4">
          {myClaims.map((claim) => (
            <ClaimedVenueManagerCard
              key={claim.id}
              claim={claim}
              signedIn={!!isSignedIn}
              localPreview={!isConvexLive}
              menuVenue={pilot ? claimableVenues.find(v => v.id === claim.venueId && v.city === claim.city) : undefined}
              offers={myOffers.filter(
                (o) => o.claimId === claim.id || o.venueId === claim.venueId
              )}
              onUpdateOwnerVenueDetails={onUpdateOwnerVenueDetails}
              onUpsertVenueOffer={onUpsertVenueOffer}
              onToggleVenueOfferActive={onToggleVenueOfferActive}
              onDeleteVenueOffer={onDeleteVenueOffer}
              onEstimateOfferReach={onEstimateOfferReach}
              onBroadcastVenueOffer={onBroadcastVenueOffer}
            />
          ))}
        </div>
      ) : (
        <>
        {pilot && (
          <div className="space-y-3 text-sm">
            <label className="block font-semibold">Find your branch in {cityName}
              <input type="search" value={branchQuery} disabled={claiming}
                placeholder="Restaurant, suburb or street"
                className="mt-1 block min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-base font-normal"
                onChange={e => {
                  setBranchQuery(e.target.value);
                  chooseBranch("");
                }} />
            </label>
            <p aria-live="polite" className="text-muted">
              {matches.length ? `${matches.length} ${matches.length === 1 ? "branch" : "branches"} found` : "No matching branches. Try a shorter name or check the city."}
            </p>
            {matches.length > 0 && <label className="block min-w-0 font-semibold">Choose the exact branch
              <select value={venueId} disabled={claiming} onChange={e => chooseBranch(e.target.value)}
                className="mt-1 block min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-base font-normal">
                <option value="">Select a branch</option>
                {matches.map(v => <option key={v.id} value={v.id}>
                  {v.name} · {v.address || v.neighborhood}
                </option>)}
              </select>
            </label>}
            {selectedVenue && <p className="font-semibold">{selectedVenue.name} · {selectedVenue.address || selectedVenue.neighborhood}</p>}
            <button type="button" className="min-h-11 font-semibold underline" onClick={() => {
              // Reuse the app's existing + Spot launcher and its submission guards.
              const launcher = document.querySelector<HTMLButtonElement>('button[aria-label^="+ Spot"]');
              setSpotHelp(!launcher);
              launcher?.click();
            }}>Missing branch? Suggest a listing with + Spot</button>
            {spotHelp && <p role="status">Open + Spot in the header or under More header tools. Suggest the branch first, then return when it appears here.</p>}
            {rejectedClaim ? <RejectedClaimHelp key={rejectedClaim.id + rejectedClaim.status} claim={rejectedClaim} signedIn={!!isSignedIn} /> : (
              <>
                <h4 className="font-bold">What you need for verification</h4>
                <ul className="list-disc space-y-1 pl-5">
                  <li>Check the branch address, then sign in to request a review.</li>
                  <li>Provide the manager’s name and a work email for that venue.</li>
                  <li>Check My Venues for the review decision. You can add offers after approval.</li>
                </ul>
              </>
            )}
            <p className="text-muted">
              {isConvexLive
                ? "Practise a fictional claim or try a sample reward without signing in."
                : "Local preview only. Real claims are unavailable. Choose a branch and try owner tools to practise a fictional claim."}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!selectedVenue || !isConvexLive || rejected || claiming}
                aria-expanded={!rejected && ownerPath === "claim" && isConvexLive}
                onClick={() => setOwnerPath("claim")}
                className="btn-press min-h-11 rounded-xl bg-ink px-4 font-semibold text-ink-fg disabled:opacity-50">
                Claim this venue
              </button>
              <button type="button" disabled={claiming} aria-expanded={ownerPath === "preview"}
                onClick={() => setOwnerPath("preview")}
                className="btn-press min-h-11 rounded-xl border border-line-strong px-4 font-semibold">
                Try owner tools
              </button>
            </div>
            {ownerPath === "preview" && <OwnerToolsPreview venue={selectedVenue} />}
            {!rejected && selectedVenue && ownerPath === "claim" && isConvexLive && !isSignedIn && (
              <button type="button" onClick={onOpenAuth} className="min-h-11 font-semibold underline">
                Sign in to continue
              </button>
            )}
          </div>
        )}
        {!pilot && (
        <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Venue</span>
              <select
                value={venueId}
                disabled={claiming}
                onChange={(e) => {
                  setVenueId(e.target.value);
                  setSubmitted(false);
                  setClaimError(null);
                }}
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2.5 text-base sm:text-xs"
              >
                {claimableVenues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.neighborhood})
                  </option>
                ))}
              </select>
        </label>
        )}
        {!pilot && rejectedClaim && <RejectedClaimHelp key={rejectedClaim.id + rejectedClaim.status} claim={rejectedClaim} signedIn={!!isSignedIn} />}
        {pilot && selectedVenue && <VenueCorrection venue={selectedVenue} />}
        {showClaim && <>
        <form onSubmit={handleClaim} className="space-y-4" onChange={() => { setSubmitted(false); setClaimError(null); }}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Manager Name</span>
              <input
                type="text"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Alex Chen"
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2.5 text-base sm:text-xs"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Venue Work Email</span>
              <input
                type="email"
                required
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="bookings@yourvenue.com.au"
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2.5 text-base sm:text-xs"
              />
            </label>
            {!pilot && <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={includeOffer} onChange={e => setIncludeOffer(e.target.checked)} />
              Include a promotional offer after verification (optional)
            </label>}
            {!pilot && includeOffer && <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Initial Offer, Coupon Code &amp; Radius
              </span>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  value={couponTitle}
                  onChange={(e) => setCouponTitle(e.target.value)}
                  placeholder="Free pastry with batch brew"
                  className="flex-1 min-w-0 rounded-xl border border-line-strong bg-subtle px-3 py-2.5 text-base sm:text-xs"
                />
                <input
                  type="text"
                  required
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  aria-label="Coupon code"
                  className="w-24 rounded-xl border border-line-strong bg-subtle px-2.5 py-2.5 text-base sm:text-xs font-mono uppercase"
                />
                <select
                  value={offerRadiusKm}
                  onChange={(e) => setOfferRadiusKm(Number(e.target.value))}
                  aria-label="Offer proximity radius"
                  className="w-24 rounded-xl border border-line-strong bg-subtle px-2 py-2.5 text-base sm:text-xs"
                >
                  {OFFER_RADIUS_OPTIONS_KM.map((km) => (
                    <option key={km} value={km}>
                      ≤ {km} km
                    </option>
                  ))}
                </select>
              </div>
            </label>}
          </div>

          {!pilot && includeOffer && <div className="rounded-xl border border-line bg-subtle/60 p-3 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowClaimRuleBuilder((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-ink"
            >
              <span>
                Add meal punch-card (X meals) or spend threshold ($X) reward rule (optional)
              </span>
              <span className="text-accent">
                {showClaimRuleBuilder ? "Hide rule" : "Configure reward"}
              </span>
            </button>
            {showClaimRuleBuilder && (
              <div className="pt-1">
                <CouponRuleBuilderFields
                  draft={claimCouponDraft}
                  onChange={setClaimCouponDraft}
                  compact
                  onApplyPreset={(preset) => {
                    setCouponTitle(preset.title);
                    setCouponCode(preset.code);
                    setClaimCouponDraft((prev) => ({
                      ...prev,
                      ...preset.patch
                    }));
                  }}
                />
              </div>
            )}
          </div>}

          <div className="rounded-xl border border-line bg-subtle/60 p-3 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowOptionalDetails((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-ink"
            >
              <span>Also update hours, notes or booking link (optional)</span>
              <span className="text-accent">
                {showOptionalDetails ? "Hide" : "Add details"}
              </span>
            </button>
            {showOptionalDetails && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                <label className="block space-y-1">
                  <span className="font-semibold text-ink">Opening Hours</span>
                  <input
                    type="text"
                    value={hoursOverride}
                    onChange={(e) => setHoursOverride(e.target.value)}
                    placeholder="Daily 7am–4pm, Late Fri–Sat"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-ink">Instagram Handle</span>
                  <input
                    type="text"
                    value={instagramOverride}
                    onChange={(e) => setInstagramOverride(e.target.value)}
                    placeholder="@yourvenue"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs"
                  />
                </label>
                <label className="block space-y-1 sm:col-span-2">
                  <span className="font-semibold text-ink">
                    Booking / Website Link (https://)
                  </span>
                  <input
                    type="url"
                    value={bookingUrlOverride}
                    onChange={(e) => setBookingUrlOverride(e.target.value)}
                    placeholder="https://yourvenue.com.au/book"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs"
                  />
                </label>
                <label className="block space-y-1 sm:col-span-2">
                  <span className="font-semibold text-ink">
                    Owner Note / Walk-In Tip
                  </span>
                  <input
                    type="text"
                    value={venueNotes}
                    onChange={(e) => setVenueNotes(e.target.value)}
                    placeholder="Show conference badge at counter; walk-ins welcome after 2pm."
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {claimError ? (
              <span role="alert" className="text-xs font-medium text-closed-ink">
                {claimError}
              </span>
            ) : submitted ? (
              <span role="status" className="text-xs font-semibold text-accent-ink">
                {isConvexLive ? "Claim submitted for verification. Check My Venues for the decision." : "Local preview saved. No claim was submitted."}
              </span>
            ) : (
              <span className="text-[11px] text-muted">
                You can claim a listing without an offer and add one after verification.
              </span>
            )}
            <button
              type="submit"
              disabled={claiming || !selectedVenue}
              className="btn-press rounded-xl bg-ink px-5 py-2.5 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
            >
              {claiming
                ? (isConvexLive ? "Submitting..." : "Saving...")
                : !isConvexLive ? "Save local preview" : !isSignedIn
                  ? "Sign in to continue"
                  : "Submit Claim"}
            </button>
          </div>
        </form>
        </>}
        </>
      )}
    </section>
  );
}

function ClaimedVenueManagerCard({
  claim, signedIn,
  localPreview,
  menuVenue,
  offers,
  onUpdateOwnerVenueDetails,
  onUpsertVenueOffer,
  onToggleVenueOfferActive,
  onDeleteVenueOffer,
  onEstimateOfferReach,
  onBroadcastVenueOffer
}: {
  claim: OwnerClaimSummary;
  signedIn: boolean;
  localPreview: boolean;
  menuVenue?: Venue;
  offers: VenueOwnerOffer[];
  onUpdateOwnerVenueDetails?: (args: {
    claimId: string;
    venueNotes?: string;
    hoursOverride?: string;
    bookingUrlOverride?: string;
    instagramOverride?: string;
  }) => Promise<void>;
  onUpsertVenueOffer?: (args: {
    claimId: string;
    offerId?: string;
    title: string;
    description?: string;
    couponCode: string;
    badgeLabel?: string;
    rewardType?: OfferRewardType;
    discountPercent?: number;
    discountAmountAud?: number;
    freeItemName?: string;
    qualifierType?: OfferQualifierType;
    requiredMeals?: number;
    requiredSpendAud?: number;
    spendMode?: OfferSpendMode;
    staffPinCode?: string;
    clearStaffPin?: boolean;
    radiusKm: number;
    targetMode: "nearby" | "all";
    active?: boolean;
    expiresInDays?: number;
  }) => Promise<{ offerId: string } | void>;
  onToggleVenueOfferActive?: (args: {
    offerId: string;
    active: boolean;
  }) => Promise<void>;
  onDeleteVenueOffer?: (offerId: string) => Promise<void>;
  onEstimateOfferReach?: (args: {
    claimId: string;
    radiusKm: number;
    targetMode: "nearby" | "all";
  }) => Promise<{
    label: string;
    exactCount: number | null;
    hasPush: boolean;
    hasEmail: boolean;
  }>;
  onBroadcastVenueOffer?: (offerId: string) => Promise<{
    scheduled: boolean;
    logId: string;
  } | void>;
}) {
  const [editingDetails, setEditingDetails] = useState(false);
  const [hoursOverride, setHoursOverride] = useState(claim.hoursOverride || "");
  const [venueNotes, setVenueNotes] = useState(claim.venueNotes || "");
  const [bookingUrlOverride, setBookingUrlOverride] = useState(
    claim.bookingUrlOverride || ""
  );
  const [instagramOverride, setInstagramOverride] = useState(
    claim.instagramOverride || ""
  );
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsMsg, setDetailsMsg] = useState<string | null>(null);

  const [offerTitle, setOfferTitle] = useState("");
  const [offerDescription, setOfferDescription] = useState("");
  const [offerCode, setOfferCode] = useState("NEURIPS26");
  const [badgeLabel, setBadgeLabel] = useState(BADGE_PRESETS[0]);
  const [offerDraft, setOfferDraft] =
    useState<CouponDraftState>(DEFAULT_COUPON_DRAFT);
  const [radiusKm, setRadiusKm] = useState<number>(claim.offerRadiusKm || 2);
  const [targetMode, setTargetMode] = useState<"nearby" | "all">("nearby");
  const [expiresInDays, setExpiresInDays] = useState<number>(7);
  const [savingOffer, setSavingOffer] = useState(false);
  const [offerMsg, setOfferMsg] = useState<string | null>(null);
  const [reachLabel, setReachLabel] = useState<string | null>(null);
  const [estimatingReach, setEstimatingReach] = useState(false);
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateOwnerVenueDetails) return;
    setSavingDetails(true);
    setDetailsMsg(null);
    try {
      await onUpdateOwnerVenueDetails({
        claimId: claim.id,
        venueNotes: venueNotes.trim(),
        hoursOverride: hoursOverride.trim(),
        bookingUrlOverride: bookingUrlOverride.trim(),
        instagramOverride: instagramOverride.trim()
      });
      setDetailsMsg("Venue details saved!");
      setEditingDetails(false);
    } catch (err) {
      setDetailsMsg(
        err instanceof Error ? err.message : "Could not save venue details."
      );
    } finally {
      setSavingDetails(false);
    }
  };

  const handleEstimateReach = async () => {
    if (!onEstimateOfferReach) return;
    setEstimatingReach(true);
    try {
      const res = await onEstimateOfferReach({
        claimId: claim.id,
        radiusKm,
        targetMode
      });
      setReachLabel(res.label);
    } finally {
      setEstimatingReach(false);
    }
  };

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpsertVenueOffer) return;
    setSavingOffer(true);
    setOfferMsg(null);
    try {
      const { config, staffPinCode } = draftToConfigPayload(
        offerDraft,
        offerTitle
      );
      await onUpsertVenueOffer({
        claimId: claim.id,
        title: offerTitle,
        description: offerDescription.trim() || undefined,
        couponCode: offerCode,
        badgeLabel,
        ...config,
        ...(staffPinCode ? { staffPinCode } : {}),
        radiusKm,
        targetMode,
        active: true,
        expiresInDays
      });
      setOfferTitle("");
      setOfferDescription("");
      setOfferDraft(DEFAULT_COUPON_DRAFT);
      setOfferMsg(localPreview ? "Offer saved in local preview." : "Offer published live on the atlas!");
    } catch (err) {
      setOfferMsg(
        err instanceof Error ? err.message : "Could not publish offer."
      );
    } finally {
      setSavingOffer(false);
    }
  };

  const statusBadge =
    localPreview ? (
      <span className="text-sm font-bold">Local preview · Ownership unverified</span>
    ) : claim.status === "verified" ? (
      <span className="rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-0.5 text-[10.5px] font-bold text-matcha-ink">
        Verified Owner
      </span>
    ) : claim.status === "rejected" ? (
      <span className="rounded-full bg-closed-soft border border-closed-border px-2.5 py-0.5 text-[10.5px] font-bold text-closed-ink-ink">
        Rejected
      </span>
    ) : (
      <span className="rounded-full bg-honey-soft border border-honey-border px-2.5 py-0.5 text-[10.5px] font-bold text-honey-ink">
        Pending Verification
      </span>
    );

  return (
    <div className="rounded-2xl border border-line bg-subtle/50 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-display text-base font-bold text-ink">
              {claim.venueName}
            </h4>
            {statusBadge}
          </div>
          <p className="text-[11px] text-muted">
            {claim.neighborhood ? `${claim.neighborhood} · ` : ""}Contact:{" "}
            {claim.contactName} ({claim.ownerEmail})
          </p>
        </div>

        {claim.status !== "rejected" && !(claim.status === "pending" && claim.correctionRevision) && onUpdateOwnerVenueDetails && (
          <button
            type="button"
            onClick={() => setEditingDetails((v) => !v)}
            className="btn-press rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
          >
            {editingDetails ? "Close Details" : "Update Venue Details"}
          </button>
        )}
      </div>

      {!localPreview && (claim.status === "rejected" || (claim.status === "pending" && !!claim.correctionRevision)) && <RejectedClaimHelp key={claim.status} claim={claim} signedIn={signedIn} />}
      {menuVenue && <VenueCorrection venue={menuVenue} />}
      {detailsMsg && !editingDetails && (
        <p className="text-xs font-semibold text-matcha-ink">{detailsMsg}</p>
      )}

      {editingDetails && claim.status !== "rejected" && (
        <form
          onSubmit={handleSaveDetails}
          className="rounded-xl border border-line bg-surface p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs"
        >
          <label className="block space-y-1">
            <span className="font-semibold text-ink">Opening Hours</span>
            <input
              type="text"
              value={hoursOverride}
              onChange={(e) => setHoursOverride(e.target.value)}
              placeholder="Mon–Sun 7am–4pm"
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-ink">Instagram Handle</span>
            <input
              type="text"
              value={instagramOverride}
              onChange={(e) => setInstagramOverride(e.target.value)}
              placeholder="@yourvenue"
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs"
            />
          </label>
          <label className="block space-y-1 sm:col-span-2">
            <span className="font-semibold text-ink">
              Booking / Website URL (https://)
            </span>
            <input
              type="url"
              value={bookingUrlOverride}
              onChange={(e) => setBookingUrlOverride(e.target.value)}
              placeholder="https://yourvenue.com.au/book"
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs"
            />
          </label>
          <label className="block space-y-1 sm:col-span-2">
            <span className="font-semibold text-ink">
              Owner Announcement / Arrival Tip
            </span>
            <input
              type="text"
              value={venueNotes}
              onChange={(e) => setVenueNotes(e.target.value)}
              placeholder="Walk-ins welcome; mention NeurIPS for table priority."
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs"
            />
          </label>
          <div className="sm:col-span-2 flex items-center justify-between gap-2">
            {detailsMsg ? (
              <span className="text-xs font-medium text-closed-ink">
                {detailsMsg}
              </span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={savingDetails}
              className="btn-press rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {savingDetails ? "Saving..." : "Save Venue Details"}
            </button>
          </div>
        </form>
      )}

      {claim.status === "pending" && !claim.couponTitle ? (
        <p>Listing verification pending. No offer requested.</p>
      ) : claim.status === "pending" ? (
        <div className="rounded-xl border border-honey-border bg-honey-soft/60 p-3.5 text-xs text-honey-ink space-y-1">
          <div className="font-bold">
            Draft Offer Queued: {claim.couponTitle} (Code:{" "}
            <span className="font-mono">{claim.couponCode}</span> · ≤{" "}
            {claim.offerRadiusKm} km)
          </div>
          <p className="text-[11px] leading-relaxed">
            Once your claim is verified, this offer goes live across the map and you can broadcast push &amp; email alerts to subscribers within{" "}
            {claim.offerRadiusKm} km or city-wide.
          </p>
        </div>
      ) : claim.status === "verified" ? (
        <div className="space-y-3">
          {offers.length > 0 && (
            <div className="space-y-2.5">
              {offers.map((offer) => (
                <div
                  key={offer.id}
                  className="rounded-xl border border-line bg-surface p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <span
                        className={`rounded-full px-2 py-0.5 font-bold border ${
                          offer.active
                            ? "bg-matcha-soft text-matcha-ink border-matcha-border"
                            : "bg-subtle text-muted border-line"
                        }`}
                      >
                        {offer.active ? "Active" : "Paused"}
                      </span>
                      <span className="rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 font-mono font-bold text-honey-ink">
                        {offer.couponCode}
                      </span>
                      {(offer.qualifierType === "meal_count" ||
                        offer.qualifierType === "spend_threshold" ||
                        (offer.rewardType && offer.rewardType !== "custom")) && (
                        <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 font-bold text-accent-ink">
                          {formatOfferRuleSummary(offer)}
                        </span>
                      )}
                      {offer.staffPinCode && (
                        <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-mono font-semibold text-ink">
                          🔒 PIN: {offer.staffPinCode}
                        </span>
                      )}
                      <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-semibold text-ink">
                        {offer.targetMode === "all"
                          ? "All subscribers"
                          : `Within ${offer.radiusKm} km`}
                      </span>
                    </div>
                    <div className="font-semibold text-xs text-ink">
                      {offer.title}
                    </div>
                    <div className="text-[11px] text-muted flex flex-wrap gap-3">
                      <span>{offer.redemptionClicks ?? 0} coupon copies</span>
                      <span>{offer.redemptionCount ?? 0} reward redemptions</span>
                      <span>
                        Broadcast {offer.broadcastCount ?? 0}×
                        {typeof offer.lastBroadcastReach === "number"
                          ? ` (last reach: ${offer.lastBroadcastReach})`
                          : ""}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {onBroadcastVenueOffer && offer.active && (
                      <button
                        type="button"
                        disabled={busyOfferId === offer.id}
                        onClick={async () => {
                          setBusyOfferId(offer.id);
                          setOfferMsg(null);
                          try {
                            await onBroadcastVenueOffer(offer.id);
                            setOfferMsg(
                              offer.targetMode === "all"
                                ? "Alert queued for all city subscribers!"
                                : `Alert queued for subscribers within ${offer.radiusKm} km!`
                            );
                          } catch (err) {
                            setOfferMsg(
                              err instanceof Error
                                ? err.message
                                : "Could not send offer alert."
                            );
                          } finally {
                            setBusyOfferId(null);
                          }
                        }}
                        className="btn-press rounded-xl bg-accent px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                      >
                        {busyOfferId === offer.id
                          ? "Sending..."
                          : offer.targetMode === "all"
                            ? "Send Alert to All Subscribers"
                            : `Send Alert (≤ ${offer.radiusKm} km)`}
                      </button>
                    )}
                    {onToggleVenueOfferActive && (
                      <button
                        type="button"
                        disabled={busyOfferId === offer.id}
                        onClick={async () => {
                          setBusyOfferId(offer.id);
                          try {
                            await onToggleVenueOfferActive({
                              offerId: offer.id,
                              active: !offer.active
                            });
                          } finally {
                            setBusyOfferId(null);
                          }
                        }}
                        className="btn-press rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                      >
                        {offer.active ? "Pause" : "Activate"}
                      </button>
                    )}
                    {onDeleteVenueOffer && (
                      <button
                        type="button"
                        disabled={busyOfferId === offer.id}
                        onClick={async () => {
                          setBusyOfferId(offer.id);
                          try {
                            await onDeleteVenueOffer(offer.id);
                          } finally {
                            setBusyOfferId(null);
                          }
                        }}
                        className="btn-press rounded-xl border border-closed-border bg-closed-soft px-2.5 py-1.5 text-[11px] font-semibold text-closed-ink-ink"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {onUpsertVenueOffer && (
            <form
              onSubmit={handleCreateOffer}
              className="rounded-xl border border-line bg-surface p-3.5 space-y-3 text-xs"
            >
              <div className="font-bold text-ink">
                Post a New Coupon / Loyalty Reward &amp; Target Subscribers
              </div>
              <CouponRuleBuilderFields
                draft={offerDraft}
                onChange={setOfferDraft}
                includeStaffPin
                onApplyPreset={(preset) => {
                  setOfferTitle(preset.title);
                  setOfferCode(preset.code);
                  setOfferDraft((prev) => ({
                    ...prev,
                    ...preset.patch
                  }));
                }}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-semibold text-ink">Offer Title</span>
                  <input
                    type="text"
                    required
                    value={offerTitle}
                    onChange={(e) => setOfferTitle(e.target.value)}
                    placeholder="Free espresso tonic with any pastry"
                    className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-ink">Coupon Code</span>
                  <input
                    type="text"
                    required
                    value={offerCode}
                    onChange={(e) => setOfferCode(e.target.value)}
                    className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-mono uppercase"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-ink">Badge Label</span>
                  <select
                    value={badgeLabel}
                    onChange={(e) => setBadgeLabel(e.target.value)}
                    className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs"
                  >
                    {BADGE_PRESETS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="space-y-1">
                  <span className="block font-semibold text-ink">
                    Subscriber Targeting &amp; Radius
                  </span>
                  <div className="flex gap-1.5">
                    <label className="flex-1 min-w-0">
                      <span className="sr-only">Subscriber targeting mode</span>
                      <select
                        value={targetMode}
                        onChange={(e) =>
                          setTargetMode(
                            e.target.value === "all" ? "all" : "nearby"
                          )
                        }
                        className="w-full rounded-xl border border-line-strong bg-subtle px-2.5 py-2 text-base sm:text-xs"
                      >
                        <option value="nearby">Within X km only</option>
                        <option value="all">All city subscribers</option>
                      </select>
                    </label>
                    <label className="w-24 shrink-0">
                      <span className="sr-only">Targeting radius</span>
                      <select
                        value={radiusKm}
                        onChange={(e) => setRadiusKm(Number(e.target.value))}
                        className="w-full rounded-xl border border-line-strong bg-subtle px-2 py-2 text-base sm:text-xs"
                      >
                        {OFFER_RADIUS_OPTIONS_KM.map((km) => (
                          <option key={km} value={km}>
                            {km} km
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
                <label className="block space-y-1">
                  <span className="font-semibold text-ink">
                    Terms / Note (optional)
                  </span>
                  <input
                    type="text"
                    value={offerDescription}
                    onChange={(e) => setOfferDescription(e.target.value)}
                    placeholder="Valid Mon–Fri 2–5pm for badge holders"
                    className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-ink">Expires After</span>
                  <select
                    value={expiresInDays}
                    onChange={(e) => setExpiresInDays(Number(e.target.value))}
                    className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs"
                  >
                    <option value={1}>24 hours</option>
                    <option value={3}>3 days</option>
                    <option value={7}>7 days</option>
                    <option value={14}>14 days</option>
                    <option value={30}>30 days</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {onEstimateOfferReach && (
                    <button
                      type="button"
                      disabled={estimatingReach}
                      onClick={() => void handleEstimateReach()}
                      className="btn-press rounded-xl border border-line bg-subtle px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      {estimatingReach ? "Estimating..." : "Estimate Reach"}
                    </button>
                  )}
                  {reachLabel && (
                    <span className="text-[11px] font-semibold text-muted">
                      {reachLabel}
                    </span>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={savingOffer}
                  className="btn-press rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
                >
                  {localPreview ? "Preview offer" : savingOffer ? "Publishing..." : "Publish Offer"}
                </button>
              </div>

              {offerMsg && (
                <p className="text-xs font-semibold text-accent-ink">
                  {offerMsg}
                </p>
              )}
            </form>
          )}
        </div>
      ) : null}
    </div>
  );
}
