"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { track } from "@vercel/analytics";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import type {
  OfferLoyaltyProgress,
  OfferQualifierType,
  OfferRewardType,
  OfferSpendMode,
  OfferSubscriptionPrefs,
  OwnerClaimSummary,
  SnapshotItem,
  Venue,
  VenueOwnerOffer
} from "@/lib/types";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import { isSafeHttpUrl, isSafeSnapshotImageUrl } from "@/lib/url-safety";
import {
  normalizeCreatorHandle,
  resolveCatalogCreatorPlatforms,
  resolveVenueRecommenders,
  type CreatorPlatform
} from "@/lib/creator-avatars";
import { CreatorAvatar } from "./CreatorAvatar";
import { OfficialXLink } from "./OfficialXLink";
import {
  NearbyOffersBrowser,
  OfferAlertsSubscriberCard,
  OwnerOffersStudio
} from "./ShopOffersSection";
export { TableMatchView } from "./TableMatchView";

export function CuratorsView({
  city = "sydney",
  venues,
  onSelectCreator,
  onShareCreator
}: {
  city?: CitySlug;
  venues: Venue[];
  onSelectCreator: (handle: string) => void;
  onShareCreator?: (handle: string) => void;
}) {
  const cfg = CITY_CONFIGS[city];
  const [copiedHandle, setCopiedHandle] = useState<string | null>(null);

  const sorted = useMemo(() => {
    const platformByHandle = resolveCatalogCreatorPlatforms(venues);
    const byCreator = new Map<
      string,
      {
        handle: string;
        platform: CreatorPlatform;
        venues: Venue[];
        topCuisine: string;
      }
    >();

    venues.forEach((v) => {
      for (const rec of resolveVenueRecommenders(v)) {
        const key = normalizeCreatorHandle(rec.handle).toLowerCase();
        if (!key) continue;
        const resolvedPlatform = platformByHandle.get(key) ?? rec.platform;
        const existing = byCreator.get(key) || {
          handle: rec.handle,
          platform: resolvedPlatform,
          venues: [],
          topCuisine: v.cuisine
        };
        if (!existing.venues.some((x) => x.id === v.id)) {
          existing.venues.push(v);
        }
        byCreator.set(key, existing);
      }
    });

    return Array.from(byCreator.values())
      .map((c) => {
        const counts = new Map<string, number>();
        c.venues.forEach((v) =>
          counts.set(v.cuisine, (counts.get(v.cuisine) || 0) + 1)
        );
        const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
        return { ...c, topCuisine: top ? top[0] : "Dining" };
      })
      .sort((a, b) => b.venues.length - a.venues.length);
  }, [venues]);

  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const copyListLink = (e: React.MouseEvent, handle: string) => {
    e.stopPropagation();
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("creator", handle);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setCopiedHandle(handle);
    onShareCreator?.(handle);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      setCopiedHandle(null);
    }, 2000);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
          Creator Leaderboard &amp; Shareable Ranked Lists
        </span>
        <h1 className="font-display mt-1 text-xl font-bold text-ink">
          Top {city === "sydney" ? "NeurIPS & " : ""}{cfg.name} Food Recommenders ({sorted.length})
        </h1>
        <p className="mt-1 text-xs text-muted">
          Tap any recommender to filter the atlas to their picks, or copy a shareable link (<code>?creator=@handle</code>).
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <OfficialXLink variant="ink" size="sm" />
          <span className="text-[11px] text-muted">
            Follow or tag us on X with any food thread to get listed.
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {sorted.map((c, idx) => (
          <article
            key={c.handle}
            className="hover-lift relative rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative">
                  <CreatorAvatar
                    handle={c.handle}
                    platform={c.platform}
                    size="lg"
                  />
                  <span
                    className={`absolute -left-1.5 -top-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold ${
                      idx < 3
                        ? "bg-ink text-white"
                        : "bg-surface text-muted border border-line"
                    }`}
                  >
                    #{idx + 1}
                  </span>
                </div>
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectCreator(c.handle)}
                    className="block w-full text-left font-bold text-sm text-ink truncate hover:text-accent focus-visible:outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:rounded-2xl"
                  >
                    {c.handle}
                  </button>
                  <div className="text-xs text-muted">
                    {c.venues.length} pick{c.venues.length > 1 ? "s" : ""} ·{" "}
                    {c.topCuisine}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => copyListLink(e, c.handle)}
                className="relative z-10 shrink-0 min-h-[44px] sm:min-h-[36px] rounded-full border border-line bg-subtle px-2.5 py-1 text-[10.5px] font-semibold text-ink hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {copiedHandle === c.handle ? "Copied" : "Share List"}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {c.venues.slice(0, 4).map((v) => (
                <span
                  key={v.id}
                  className="rounded-full bg-subtle border border-line px-2.5 py-0.5 text-[11px] font-medium text-ink"
                >
                  {v.name}
                </span>
              ))}
              {c.venues.length > 4 && (
                <span className="text-[11px] text-muted px-1 py-0.5">
                  +{c.venues.length - 4} more
                </span>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function SnapshotsView({
  city = "sydney",
  snapshots,
  venues,
  onAddSnapshot,
  onOpenVenue,
  userDisplayName
}: {
  city?: CitySlug;
  snapshots: SnapshotItem[];
  venues: Venue[];
  onAddSnapshot: (s: SnapshotItem) => Promise<boolean> | boolean | void;
  onOpenVenue: (venueId: string) => void;
  userDisplayName: string;
}) {
  const cfg = CITY_CONFIGS[city];
  const [showDrop, setShowDrop] = useState(false);
  const [venueId, setVenueId] = useState(
    venues.find((v) => v.tier !== "hq" && v.tier !== "precinct")?.id || "single-o"
  );
  const [imageUrl, setImageUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    const first = venues.find((v) => v.tier !== "hq" && v.tier !== "precinct");
    if (first && !venues.some((v) => v.id === venueId)) {
      setVenueId(first.id);
    }
  }, [city, venues, venueId]);

  const venueThumbById = new Map(venues.map((v) => [v.id, v.thumbnail || ""]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = venues.find((x) => x.id === venueId);
    const trimmed = imageUrl.trim();
    if (trimmed && !isSafeSnapshotImageUrl(trimmed)) {
      setPhotoError(
        "Use a verified https:// CDN photo URL or leave blank to use the venue's cover photo."
      );
      return;
    }
    setPhotoError(null);
    const resolvedImageUrl = trimmed || v?.thumbnail || "";
    if (!resolvedImageUrl) return;
    const item: SnapshotItem = {
      id: `snap-${Date.now()}`,
      authorName: userDisplayName || `${cfg.name} Diner`,
      authorHandle: `@${(userDisplayName || "diner").toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      venueId,
      venueName: v?.name || `${cfg.name} Spot`,
      neighborhood: v?.neighborhood || cfg.name,
      imageUrl: resolvedImageUrl,
      caption: caption.trim(),
      vibeTag: "IRL Drop",
      createdAtLabel: "Just now"
    };
    const ok = await onAddSnapshot(item);
    if (ok === false) {
      return;
    }
    setShowDrop(false);
    setCaption("");
    setImageUrl("");
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[10.5px] font-bold uppercase text-accent">
            IRL Table Archive
          </span>
          <h1 className="font-display mt-0.5 text-xl font-bold text-ink">
            {cfg.name} Food &amp; Table Snapshots
          </h1>
          <p className="mt-1 text-xs text-muted max-w-xl">
            Candid food photos dropped by diners across {cfg.name}. Tap any snapshot to open the venue card and walking route.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowDrop((v) => !v)}
          className="btn-press min-h-[44px] sm:min-h-[36px] rounded-full bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover"
        >
          {showDrop ? "Close" : "+ Drop a Snapshot"}
        </button>
      </div>

      {showDrop && (
        <form
          onSubmit={handleSubmit}
          className="anim-arc-in rounded-2xl border border-line bg-surface p-5 shadow-card grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">Venue</span>
            <select
              value={venueId}
              onChange={(e) => setVenueId(e.target.value)}
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-base sm:text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {venues
                .filter((v) => v.tier !== "hq" && v.tier !== "precinct")
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.neighborhood})
                  </option>
                ))}
            </select>
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">
              Photo URL (optional if venue has cover)
            </span>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-base sm:text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </label>
          <label className="block space-y-1 text-xs sm:col-span-2">
            <span className="font-semibold text-ink">What did you order?</span>
            <input
              type="text"
              required
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="e.g. Char Kway Teow + kopi ice before afternoon workshops"
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-base sm:text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </label>
          <div className="sm:col-span-2 flex items-center justify-between gap-2">
            {photoError ? (
              <span className="text-xs font-medium text-closed-ink">{photoError}</span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-full bg-ink px-5 py-2.5 text-xs font-semibold text-white"
            >
              Post Snapshot
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {snapshots.map((s) => {
          const safeImageSrc = isSafeSnapshotImageUrl(s.imageUrl)
            ? s.imageUrl
            : venueThumbById.get(s.venueId) || "";
          return (
          <article
            key={s.id}
            className="hover-lift group relative overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
          >
            <div className="relative h-56 w-full bg-muted-soft overflow-hidden">
              {safeImageSrc ? (
                <img
                  src={safeImageSrc}
                  alt={s.venueName}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition duration-300 ease-out group-hover:scale-[1.03]"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs font-medium text-muted">
                  Venue photo
                </div>
              )}
              <span className="absolute left-3 top-3 rounded-full bg-surface/95 backdrop-blur px-2.5 py-0.5 text-[10px] font-bold text-ink">
                {s.vibeTag}
              </span>
            </div>
            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onOpenVenue(s.venueId)}
                  className="text-left font-display font-bold text-ink hover:text-accent focus-visible:outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:rounded-2xl"
                >
                  {s.venueName}
                </button>
                <span className="font-mono text-[10.5px] text-muted shrink-0">
                  {s.neighborhood}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted">{s.caption}</p>
              <div className="pt-1 flex items-center justify-between text-[11px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CreatorAvatar handle={s.authorHandle} size="xs" />
                  <span className="font-medium text-ink">{s.authorHandle}</span>
                </span>
                <span>{s.createdAtLabel}</span>
              </div>
            </div>
          </article>
          );
        })}
      </div>
    </div>
  );
}

export function DealsView({
  city = "sydney",
  venues,
  offers = [],
  loyaltyProgressByOffer = {},
  myClaims = [],
  myOffers = [],
  offerSubscription = null,
  userLocation = null,
  radarCoords = null,
  initialClaimVenueId = null,
  pushEnabled = false,
  isSignedIn = false,
  isConvexLive = false,
  referralOverrides = { ft: "", ec: "" },
  onSaveReferrals,
  onOpenVenue,
  onOpenOfferVenue,
  onHostAtVenue,
  onOpenAuth,
  onRequestGps,
  onTogglePushAlerts,
  onSaveOfferSubscription,
  onCopyOfferCode,
  onLogOfferProgress,
  onRedeemOfferReward,
  onSubmitClaim,
  onUpdateOwnerVenueDetails,
  onUpsertVenueOffer,
  onToggleVenueOfferActive,
  onDeleteVenueOffer,
  onEstimateOfferReach,
  onBroadcastVenueOffer
}: {
  city?: CitySlug;
  venues: Venue[];
  offers?: VenueOwnerOffer[];
  loyaltyProgressByOffer?: Record<string, OfferLoyaltyProgress>;
  myClaims?: OwnerClaimSummary[];
  myOffers?: VenueOwnerOffer[];
  offerSubscription?: OfferSubscriptionPrefs | null;
  userLocation?: { lat: number; lng: number } | null;
  radarCoords?: { lat: number; lng: number } | null;
  initialClaimVenueId?: string | null;
  pushEnabled?: boolean;
  isSignedIn?: boolean;
  isConvexLive?: boolean;
  referralOverrides?: { ft: string; ec: string };
  onSaveReferrals?: (next: { ft: string; ec: string }) => void;
  onOpenVenue: (v: Venue) => void;
  onOpenOfferVenue?: (venueId: string, offerId?: string) => void;
  onHostAtVenue: (v: Venue) => void;
  onOpenAuth?: () => void;
  onRequestGps?: () => void;
  onTogglePushAlerts?: () => Promise<void> | void;
  onSaveOfferSubscription?: (args: {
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
  onCopyOfferCode?: (offer: VenueOwnerOffer) => void;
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
  onSubmitClaim?: (claim: {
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
  const cfg = CITY_CONFIGS[city];
  const dealVenues = venues.filter((v) => Boolean(v.deal));
  const [ftInput, setFtInput] = useState(referralOverrides.ft);
  const [ecInput, setEcInput] = useState(referralOverrides.ec);
  const [refSaved, setRefSaved] = useState(false);

  const activeOrigin = radarCoords || userLocation || cfg.center;
  const hasLiveGps = Boolean(radarCoords || userLocation);

  const ftHeader = getDealReferralUrl(
    "first_table",
    undefined,
    undefined,
    referralOverrides.ft,
    city
  );
  const ecHeader = getDealReferralUrl(
    "eatclub",
    undefined,
    undefined,
    referralOverrides.ec,
    city
  );
  const safeFtHeaderUrl = isSafeHttpUrl(ftHeader.url) ? ftHeader.url : cfg.firstTableBase;
  const safeEcHeaderUrl = isSafeHttpUrl(ecHeader.url) ? ecHeader.url : cfg.eatClubBase;

  const refSavedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (refSavedTimerRef.current !== null) {
        window.clearTimeout(refSavedTimerRef.current);
      }
    };
  }, []);

  const handleSaveRefs = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveReferrals?.({ ft: ftInput.trim(), ec: ecInput.trim() });
    setRefSaved(true);
    if (refSavedTimerRef.current !== null) {
      window.clearTimeout(refSavedTimerRef.current);
    }
    refSavedTimerRef.current = window.setTimeout(() => {
      refSavedTimerRef.current = null;
      setRefSaved(false);
    }, 2500);
  };

  const handleOpenVenueById = (venueId: string, offerId?: string) => {
    if (onOpenOfferVenue) {
      onOpenOfferVenue(venueId, offerId);
      return;
    }
    const found = venues.find((item) => item.id === venueId);
    if (found) onOpenVenue(found);
  };

  const handleHostById = (venueId: string) => {
    const found = venues.find((item) => item.id === venueId);
    if (found) onHostAtVenue(found);
  };

  return (
    <div className="space-y-6">
      <NearbyOffersBrowser
        cityName={cfg.name}
        hubShort={cfg.hubShort}
        origin={activeOrigin}
        hasLiveGps={hasLiveGps}
        offers={offers}
        loyaltyProgressByOffer={loyaltyProgressByOffer}
        isSignedIn={isSignedIn}
        isConvexLive={isConvexLive}
        onOpenAuth={onOpenAuth}
        onRequestGps={onRequestGps ?? (() => {})}
        onCopyOfferCode={onCopyOfferCode ?? (() => {})}
        onOpenVenueById={handleOpenVenueById}
        onHostAtVenueId={handleHostById}
        onLogOfferProgress={onLogOfferProgress}
        onRedeemOfferReward={onRedeemOfferReward}
      />

      {onSaveOfferSubscription && (
        <OfferAlertsSubscriberCard
          city={city}
          cityName={cfg.name}
          subscription={offerSubscription}
          userCoords={radarCoords || userLocation}
          pushEnabled={pushEnabled}
          isSignedIn={isSignedIn}
          isConvexLive={isConvexLive}
          onOpenAuth={onOpenAuth}
          onTogglePushAlerts={onTogglePushAlerts}
          onSaveSubscription={onSaveOfferSubscription}
        />
      )}

      <div className="rounded-2xl border-[1.5px] border-matcha bg-surface p-5 shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-matcha">
            {dealVenues.length} Verified {cfg.name} EatClub &amp; First Table Partners
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              ftHeader.isReferralActive || ecHeader.isReferralActive
                ? "bg-matcha text-white"
                : "bg-subtle text-ink border border-line"
            }`}
          >
            {ftHeader.isReferralActive || ecHeader.isReferralActive
              ? "Host Referral Active"
              : "Paste Your Referral Link Below"}
          </span>
        </div>
        <h1 className="font-display text-xl font-bold text-ink">
          50% Off First Table &amp; Up to 40% Off EatClub in {cfg.name}
        </h1>
        <p className="text-xs text-muted max-w-2xl leading-relaxed">
          {ftHeader.isReferralActive && ecHeader.isReferralActive
            ? `Use the First Table and EatClub links below to sign up with our host promo and unlock 50% off early-bird bookings or up to 40% off off-peak tables across ${cfg.name}.`
            : "Paste your First Table or EatClub invite URL below so every booking credits your account."}
        </p>

        {onSaveReferrals && !(ftHeader.isReferralActive && ecHeader.isReferralActive) && (
          <form
            onSubmit={handleSaveRefs}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1"
          >
            <input
              type="url"
              value={ftInput}
              onChange={(e) => setFtInput(e.target.value)}
              aria-label="First Table referral URL"
              placeholder="Your First Table invite URL (https://www.firsttable.com.au/sign-up/promo?...)"
              className="sm:col-span-5 rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
            />
            <input
              type="url"
              value={ecInput}
              onChange={(e) => setEcInput(e.target.value)}
              aria-label="EatClub referral URL"
              placeholder="Your EatClub referral URL (https://links.eatclub.com.au/...)"
              className="sm:col-span-5 rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
            />
            <button
              type="submit"
              className="btn-press min-h-[44px] sm:min-h-[36px] sm:col-span-2 rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-ink-2"
            >
              {refSaved ? "Activated!" : "Save Links"}
            </button>
          </form>
        )}

        <div className="pt-1 flex flex-wrap gap-2">
          <a
            href={safeFtHeaderUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("referral_first_table", { source: "deals_header" })}
            className="btn-press rounded-xl bg-matcha px-4 py-2.5 text-xs font-semibold text-white hover:bg-matcha-hover"
          >
            {ftHeader.isReferralActive
              ? `First Table · ${HOST_REFERRAL_LABEL}`
              : `Browse First Table ${cfg.name}`}
          </a>
          <a
            href={safeEcHeaderUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("referral_eatclub", { source: "deals_header" })}
            className="btn-press rounded-xl border-[1.5px] border-matcha bg-matcha-soft px-4 py-2.5 text-xs font-semibold text-matcha-ink hover:bg-matcha hover:text-white transition"
          >
            {ecHeader.isReferralActive
              ? `EatClub · ${HOST_REFERRAL_LABEL}`
              : `Browse EatClub ${cfg.name}`}
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {dealVenues.map((v) => (
          <article
            key={v.id}
            className="hover-lift relative rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-3"
          >
            <div>
              <span className="inline-block rounded-full bg-matcha-soft border-[1.5px] border-matcha text-matcha-ink px-2.5 py-0.5 text-[11px] font-bold">
                {v.deal?.badge}
              </span>
              <h2 className="font-display mt-2 text-base font-bold text-ink">
                <button
                  type="button"
                  onClick={() => onOpenVenue(v)}
                  className="text-left hover:text-accent focus-visible:outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:rounded-2xl"
                >
                  {v.name}
                </button>
              </h2>
              <p className="text-xs text-muted">
                {v.cuisine} · {v.neighborhood} · {v.walk_min}m from {cfg.hubShort}
              </p>
              <p className="mt-2 text-xs text-ink leading-relaxed">
                {v.deal?.detail}
              </p>
            </div>
            <div className="relative z-10 flex flex-wrap gap-2 pt-2 border-t border-line">
              {v.deal?.platforms.map((p) => {
                const res = getDealReferralUrl(
                  p,
                  v.name,
                  v.deal?.platform_urls?.[p] || v.deal?.url,
                  p === "first_table"
                    ? referralOverrides.ft
                    : referralOverrides.ec,
                  city
                );
                const safeUrl = isSafeHttpUrl(res.url)
                  ? res.url
                  : p === "first_table"
                    ? cfg.firstTableBase
                    : cfg.eatClubBase;
                return (
                  <a
                    key={p}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`btn-press rounded-xl px-3 py-2 text-xs font-semibold ${
                      p === "first_table"
                        ? "bg-matcha text-white hover:bg-matcha-hover"
                        : "bg-matcha-soft text-matcha-ink border-[1.5px] border-matcha"
                    }`}
                  >
                    {p === "first_table"
                      ? res.isReferralActive
                        ? "First Table (Referral)"
                        : "Book First Table"
                      : res.isReferralActive
                        ? "EatClub (Referral)"
                        : "Open EatClub"}
                  </a>
                );
              })}
              <button
                type="button"
                onClick={() => onHostAtVenue(v)}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                Host Group Table
              </button>
            </div>
          </article>
        ))}
      </div>

      <OwnerOffersStudio
        city={city}
        cityName={cfg.name}
        venues={venues}
        initialClaimVenueId={initialClaimVenueId}
        myClaims={myClaims}
        myOffers={myOffers}
        isSignedIn={isSignedIn}
        isConvexLive={isConvexLive}
        onOpenAuth={onOpenAuth}
        onSubmitClaim={onSubmitClaim ?? (async () => true)}
        onUpdateOwnerVenueDetails={onUpdateOwnerVenueDetails}
        onUpsertVenueOffer={onUpsertVenueOffer}
        onToggleVenueOfferActive={onToggleVenueOfferActive}
        onDeleteVenueOffer={onDeleteVenueOffer}
        onEstimateOfferReach={onEstimateOfferReach}
        onBroadcastVenueOffer={onBroadcastVenueOffer}
      />
    </div>
  );
}
