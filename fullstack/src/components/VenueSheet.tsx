"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  BookingTimeSlot,
  LiveWaitSummary,
  SavedBookingItem,
  OfferLoyaltyProgress,
  TriedEntry,
  UserListItem,
  UserVenueReview,
  Venue,
  VenueInstagramReel,
  VenueIntentType,
  VenueIntegrationsPayload,
  VenueMediaAttachPayload,
  VenueOwnerOffer,
  VenueReviewSnippet,
  VenueReviewStats,
  VenueTikTokVideo,
  VenueYouTubeVideo,
  VisitSource,
  WaitTier,
  WouldReturnChoice
} from "@/lib/types";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { formatOfferDistance, formatOfferRuleSummary } from "@/lib/offers";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import {
  downloadBookingIcs,
  normalizeBookingDateTime,
  resolveVenueBooking
} from "@/lib/bookings";
import { OfferLoyaltyTracker } from "./ShopOffersSection";
import { computeBench } from "@/lib/bench";
import {
  buildSharedMealUrl,
  detectNearbyVenue,
  formatWaitTierLabel,
  haversineMeters,
  sanitizeCompanionsClient,
  sanitizeDishesClient
} from "@/lib/visits";
import { checkCalendarConflict, type CalendarBusyEvent } from "@/lib/ics";
import { blurActiveElement } from "@/lib/modal-lock";
import {
  formatHourFloat,
  getCityClock,
  getCityOpenStatus,
  getVenueHoursMeta
} from "@/lib/hours";
import {
  BURGERDUDES_BEST_BURGERS_URL,
  WORLDS_101_BEST_BURGERS_URL,
  buildGourmetTravellerUrl,
  buildOpenTableUrl,
  buildResyUrl,
  buildSevenRoomsBookingUrl,
  buildSitchuUrl,
  buildUrbanListUrl
} from "@/lib/integrations";
import {
  isSafeEditorialUrl,
  isSafeEmbedUrl,
  isSafeHttpUrl,
  isSafeProviderUrl,
  isSafeReviewPhotoUrl,
  parseSocialUrl,
  sanitizePhoneHref,
  toSafeXCitationUrl
} from "@/lib/url-safety";
import {
  CameraIcon,
  CuisineIcon,
  HeartIcon,
  StarIcon
} from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";
import { ModalShell } from "./ModalShell";

const BUSY_HOURS_LABELS = [
  "6a", "7a", "8a", "9a", "10a", "11a", "12p", "1p", "2p",
  "3p", "4p", "5p", "6p", "7p", "8p", "9p", "10p"
];

const RATING_LABELS: Record<number, string> = {
  1: "1 · Skip",
  2: "2 · Meh",
  3: "3 · Solid",
  4: "4 · Great",
  5: "5 · Must Visit"
};

const autoFetchedVenues = new Set<string>();

interface VenueSheetProps {
  venue: Venue | null;
  saved: boolean;
  triedEntry?: TriedEntry;
  userReviews?: UserVenueReview[];
  reviewStats?: VenueReviewStats;
  isSignedIn?: boolean;
  isConvexLive?: boolean;
  verification?: { status: "ok" | "flag"; at: string };
  calendarEvents: CalendarBusyEvent[];
  referralOverrides: { ft: string; ec: string };
  myLists?: UserListItem[];
  recentCompanions?: string[];
  focusReview?: boolean;
  initialPromptRating?: number | null;
  liveWaitSummary?: LiveWaitSummary;
  userDisplayName?: string;
  similarVenues?: Array<{ venue: Venue; reason: string }>;
  onSelectSimilarVenue?: (venue: Venue) => void;
  onClose: () => void;
  onOpenAuth?: () => void;
  onToggleSave: (venueId: string) => void;
  onRecordIntent?: (venueId: string, intentType: VenueIntentType) => void;
  onToggleVenueInList?: (
    listId: string,
    venueId: string
  ) => Promise<void> | void;
  onCreateListWithVenue?: (args: {
    title: string;
    venueId: string;
    isPublic: boolean;
  }) => Promise<boolean> | boolean | void;
  onSaveTried: (entry: {
    venueId: string;
    rating: number;
    note: string;
    photoFile?: File | null;
    clearPhoto?: boolean;
    remove?: boolean;
    wouldReturn?: WouldReturnChoice;
    companions?: string[];
    dishes?: string[];
    waitTier?: WaitTier;
    logNewVisit?: boolean;
    visitSource?: VisitSource;
    gpsVerified?: boolean;
    distanceMeters?: number;
  }) => Promise<void> | void;
  onVerifyVenue?: (venueId: string, status: "ok" | "flag") => void;
  onOpenCalendarSync: () => void;
  onFilterByCreator: (handle: string) => void;
  onAttachMedia: (
    venueId: string,
    payload: VenueMediaAttachPayload,
    targetCityOrOptions?:
      | CitySlug
      | { targetCity?: CitySlug; persist?: boolean }
  ) => void;
  onTrackIntegrationClick?: (provider: string, venue: Venue) => void;
  onHostMeetupAtVenue: (venue: Venue) => void;
  savedBookings?: SavedBookingItem[];
  onOpenBookingModal?: (
    venue: Venue,
    opts?: { dateTimeLocal?: string; guests?: number }
  ) => void;
  onSaveBooking?: (item: SavedBookingItem) => void;
  onReportVenueFeedback?: (venue: Venue) => void;
  userCoords?: { lat: number; lng: number } | null;
  highlightedOfferId?: string | null;
  onCopyOfferCode?: (offer: VenueOwnerOffer) => void;
  onClaimThisVenue?: (venue: Venue) => void;
  loyaltyProgressByOffer?: Record<string, OfferLoyaltyProgress>;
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
}

export function VenueSheet({
  venue,
  saved,
  triedEntry,
  userReviews = [],
  reviewStats,
  isSignedIn = false,
  isConvexLive = false,
  verification,
  calendarEvents,
  referralOverrides,
  myLists = [],
  recentCompanions = [],
  focusReview = false,
  initialPromptRating = null,
  liveWaitSummary,
  userDisplayName = "A friend",
  similarVenues = [],
  onSelectSimilarVenue,
  onClose,
  onOpenAuth,
  onToggleSave,
  onRecordIntent,
  onToggleVenueInList,
  onCreateListWithVenue,
  onSaveTried,
  onVerifyVenue,
  onOpenCalendarSync,
  onFilterByCreator,
  onAttachMedia,
  onTrackIntegrationClick,
  onHostMeetupAtVenue,
  savedBookings = [],
  onOpenBookingModal,
  onSaveBooking,
  onReportVenueFeedback,
  userCoords = null,
  highlightedOfferId = null,
  onCopyOfferCode,
  onClaimThisVenue,
  loyaltyProgressByOffer = {},
  onLogOfferProgress,
  onRedeemOfferReward
}: VenueSheetProps) {
  const [socialUrl, setSocialUrl] = useState("");
  const [embedding, setEmbedding] = useState(false);
  const [autoLoading, setAutoLoading] = useState(false);
  const [mediaFilter, setMediaFilter] = useState<
    "all" | "tiktok" | "instagram" | "youtube"
  >("all");
  const [liveIntegrations, setLiveIntegrations] =
    useState<VenueIntegrationsPayload | null>(null);
  const [integrationsLoading, setIntegrationsLoading] = useState(false);
  const [embedMessage, setEmbedMessage] = useState<string | null>(null);
  const [bookDateTime, setBookDateTime] = useState("2026-12-08T19:00");
  const [bookGuests, setBookGuests] = useState(2);
  const [srSlots, setSrSlots] = useState<BookingTimeSlot[]>([]);
  const [srSlotsLoading, setSrSlotsLoading] = useState(false);
  const [triedRating, setTriedRating] = useState(triedEntry?.rating ?? 5);
  const [triedNote, setTriedNote] = useState(triedEntry?.note ?? "");
  const [wouldReturn, setWouldReturn] = useState<WouldReturnChoice | undefined>(
    triedEntry?.wouldReturn
  );
  const [companions, setCompanions] = useState<string[]>(
    triedEntry?.companions ?? []
  );
  const [companionInput, setCompanionInput] = useState("");
  const [dishes, setDishes] = useState<string[]>(triedEntry?.dishes ?? []);
  const [dishInput, setDishInput] = useState("");
  const [waitTier, setWaitTier] = useState<WaitTier | undefined>(
    triedEntry?.lastWaitTier
  );
  const [logNewVisit, setLogNewVisit] = useState(false);
  const [shareInviteCopied, setShareInviteCopied] = useState(false);
  const [gpsChecking, setGpsChecking] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsVerifiedDraft, setGpsVerifiedDraft] = useState(
    Boolean(triedEntry?.gpsVerified)
  );
  const [distanceMetersDraft, setDistanceMetersDraft] = useState<
    number | undefined
  >(triedEntry?.distanceMeters);
  const [showListPrompt, setShowListPrompt] = useState(false);
  const [listPromptBusy, setListPromptBusy] = useState(false);
  const [newListTitle, setNewListTitle] = useState("");
  const [listPromptMessage, setListPromptMessage] = useState<string | null>(
    null
  );
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [clearExistingPhoto, setClearExistingPhoto] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const [scrubHour, setScrubHour] = useState<{ hr: number; val: number } | null>(
    null
  );
  const [copiedOfferId, setCopiedOfferId] = useState<string | null>(null);

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const reviewFormRef = useRef<HTMLFormElement | null>(null);
  const dragRef = useRef<{ startY: number | null; lastDy: number; startT: number }>({
    startY: null,
    lastDy: 0,
    startT: 0
  });

  useEffect(() => {
    setScrubHour(null);
    setCopiedOfferId(null);
    setMediaFilter("all");
    setPhotoFile(null);
    setPhotoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setClearExistingPhoto(false);
    setReviewError(null);
    setLightboxPhoto(null);
    setCompanionInput("");
    setDishInput("");
    setLogNewVisit(false);
    setShareInviteCopied(false);
    setGpsStatus(null);
    setShowListPrompt(false);
    setNewListTitle("");
    setListPromptMessage(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
    if (sheetRef.current) {
      sheetRef.current.style.transform = "";
      sheetRef.current.style.transition = "";
    }
  }, [venue?.id]);

  useEffect(() => {
    setTriedRating(
      initialPromptRating && initialPromptRating >= 1 && initialPromptRating <= 5
        ? Math.round(initialPromptRating)
        : (triedEntry?.rating ?? 5)
    );
    setTriedNote(triedEntry?.note ?? "");
    setWouldReturn(triedEntry?.wouldReturn);
    setCompanions(triedEntry?.companions ?? []);
    setDishes(triedEntry?.dishes ?? []);
    setWaitTier(triedEntry?.lastWaitTier);
    setGpsVerifiedDraft(Boolean(triedEntry?.gpsVerified));
    setDistanceMetersDraft(triedEntry?.distanceMeters);
  }, [
    venue?.id,
    triedEntry?.rating,
    triedEntry?.note,
    triedEntry?.wouldReturn,
    triedEntry?.companions,
    triedEntry?.dishes,
    triedEntry?.lastWaitTier,
    triedEntry?.gpsVerified,
    triedEntry?.distanceMeters,
    initialPromptRating
  ]);

  useEffect(() => {
    if (!venue || !focusReview) return;
    const t = setTimeout(() => {
      reviewFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center"
      });
    }, 140);
    return () => clearTimeout(t);
  }, [venue?.id, focusReview]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    if (!venue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxPhoto) {
          setLightboxPhoto(null);
        } else {
          blurActiveElement();
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [venue, lightboxPhoto, onClose]);

  const allowLocalConvex = useMemo(
    () =>
      typeof window !== "undefined" &&
      (window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1"),
    []
  );

  useEffect(() => {
    if (!venue || venue.tier === "hq") return;
    const venueCity = venue.city || "sydney";
    const cacheKey = `${venueCity}:${venue.id}`;
    const hasAllMedia =
      venue.youtube_videos.length > 0 &&
      venue.tiktok_videos.length > 0 &&
      venue.instagram_reels.length > 0;
    if (hasAllMedia || autoFetchedVenues.has(cacheKey)) return;

    let cancelled = false;
    setAutoLoading(true);
    const skipYoutubeParam =
      venue.youtube_videos.length > 0 ? "&skipYoutube=1" : "";
    fetch(
      `/api/venue-media?venueId=${encodeURIComponent(venue.id)}&name=${encodeURIComponent(venue.name)}&neighborhood=${encodeURIComponent(venue.neighborhood)}&city=${encodeURIComponent(venueCity)}${skipYoutubeParam}`
    )
      .then(async (r) => {
        if (!r.ok) return null;
        const cacheControl = (
          r.headers.get("cache-control") || ""
        ).toLowerCase();
        const data = (await r.json()) as {
          videos?: VenueYouTubeVideo[];
          tiktoks?: VenueTikTokVideo[];
          instagramReels?: VenueInstagramReel[];
          reels?: VenueInstagramReel[];
          discoveryStatus?: {
            youtube?: string;
            tiktok?: string;
            instagram?: string;
          };
        } | null;
        if (!data) return null;
        const statuses = [
          data.discoveryStatus?.youtube,
          data.discoveryStatus?.tiktok,
          data.discoveryStatus?.instagram
        ].filter((s): s is string => typeof s === "string");
        const hasTransientStatus =
          cacheControl.includes("no-store") ||
          statuses.some(
            (s) =>
              s === "http_429" ||
              s === "error" ||
              s === "provider_error" ||
              s === "rate_limited" ||
              s.startsWith("http_")
          );
        return { data, hasTransientStatus };
      })
      .then((result) => {
        if (cancelled || !result) return;
        const { data: d, hasTransientStatus } = result;
        if (!hasTransientStatus) {
          autoFetchedVenues.add(cacheKey);
        }
        const yt = Array.isArray(d.videos) ? d.videos : [];
        const tt = Array.isArray(d.tiktoks) ? d.tiktoks : [];
        const ig = Array.isArray(d.instagramReels)
          ? d.instagramReels
          : Array.isArray(d.reels)
            ? d.reels
            : [];
        if (yt.length > 0 || tt.length > 0 || ig.length > 0) {
          onAttachMedia(
            venue.id,
            {
              ...(yt.length > 0 ? { youtube: yt } : {}),
              ...(tt.length > 0 ? { tiktoks: tt } : {}),
              ...(ig.length > 0 ? { reels: ig } : {})
            },
            { persist: false, targetCity: venueCity }
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAutoLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.id]);

  useEffect(() => {
    if (!venue || venue.tier === "hq" || venue.tier === "precinct") {
      setLiveIntegrations(null);
      return;
    }
    let cancelled = false;
    setLiveIntegrations(null);
    setIntegrationsLoading(true);
    fetch(
      `/api/venue-integrations?venueId=${encodeURIComponent(venue.id)}&dateTime=${encodeURIComponent(bookDateTime)}&covers=${bookGuests}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d: VenueIntegrationsPayload | null) => {
        if (!cancelled && d && d.venueId === venue.id) {
          setLiveIntegrations(d);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIntegrationsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [venue?.id, venue?.tier, bookDateTime, bookGuests]);

  useEffect(() => {
    if (
      !venue ||
      venue.tier === "hq" ||
      venue.tier === "precinct" ||
      venue.business_status === "CLOSED_PERMANENTLY" ||
      venue.booking_mode !== "embedded" ||
      venue.booking_embed_type !== "sevenrooms"
    ) {
      setSrSlots([]);
      setSrSlotsLoading(false);
      return;
    }
    const { date, time } = normalizeBookingDateTime(bookDateTime);
    const ctrl = new AbortController();
    setSrSlots([]);
    setSrSlotsLoading(true);
    fetch(
      `/api/booking-slots?venueId=${encodeURIComponent(venue.id)}&date=${encodeURIComponent(date)}&time=${encodeURIComponent(time)}&guests=${bookGuests}`,
      { signal: ctrl.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { venueId?: string; slots?: BookingTimeSlot[] } | null) => {
        if (!ctrl.signal.aborted && d && d.venueId === venue.id) {
          setSrSlots(Array.isArray(d.slots) ? d.slots : []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ctrl.signal.aborted) setSrSlotsLoading(false);
      });
    return () => ctrl.abort();
  }, [
    venue?.id,
    venue?.tier,
    venue?.business_status,
    venue?.booking_mode,
    venue?.booking_embed_type,
    bookDateTime,
    bookGuests
  ]);

  if (!venue) return null;

  const venueCity = venue.city || "sydney";
  const cityCfg = CITY_CONFIGS[venueCity];
  const isClosedPerm = venue.business_status === "CLOSED_PERMANENTLY";
  const openStatus = getCityOpenStatus(venue);
  const hoursMeta = getVenueHoursMeta(venue);
  const cityClock = getCityClock(venueCity);
  const sydneyClock = cityClock;
  const bench = computeBench(venue, reviewStats);

  const validExistingPhotoUrl =
    !clearExistingPhoto &&
    triedEntry?.photoUrl &&
    isSafeReviewPhotoUrl(triedEntry.photoUrl, allowLocalConvex)
      ? triedEntry.photoUrl
      : null;
  const activePhotoPreview = photoPreviewUrl || validExistingPhotoUrl;

  const oldRating = triedEntry
    ? Math.max(1, Math.min(5, Math.round(triedEntry.rating)))
    : 0;
  const oldHasPhoto = Boolean(triedEntry?.photoUrl);
  const oldHasNote = Boolean(triedEntry?.note?.trim());

  const baseCount = Math.max(
    0,
    (reviewStats?.count ?? 0) - (triedEntry ? 1 : 0)
  );
  const baseSum = Math.max(
    0,
    (reviewStats ? reviewStats.avgRating * reviewStats.count : 0) - oldRating
  );
  const basePos = Math.max(
    0,
    (reviewStats?.positiveCount ?? 0) - (triedEntry && oldRating >= 4 ? 1 : 0)
  );
  const baseNeg = Math.max(
    0,
    (reviewStats?.negativeCount ?? 0) - (triedEntry && oldRating <= 2 ? 1 : 0)
  );
  const basePhotos = Math.max(
    0,
    (reviewStats?.photoCount ?? 0) - (oldHasPhoto ? 1 : 0)
  );
  const baseComments = Math.max(
    0,
    (reviewStats?.commentCount ?? 0) - (oldHasNote ? 1 : 0)
  );

  const projCount = baseCount + 1;
  const projectedStats: VenueReviewStats = {
    count: projCount,
    avgRating: (baseSum + triedRating) / projCount,
    positiveCount: basePos + (triedRating >= 4 ? 1 : 0),
    negativeCount: baseNeg + (triedRating <= 2 ? 1 : 0),
    photoCount: basePhotos + (activePhotoPreview ? 1 : 0),
    commentCount: baseComments + (triedNote.trim() ? 1 : 0)
  };
  const projectedBench = computeBench(venue, projectedStats);
  const draftStepDelta = projectedBench.score - bench.score;

  const userGalleryPhotos = userReviews
    .filter((r) => isSafeReviewPhotoUrl(r.photoUrl, allowLocalConvex))
    .map((r) => ({
      url: r.photoUrl as string,
      caption: r.comment
        ? `${r.authorHandle} · ${r.rating}★ — ${r.comment}`
        : `${r.authorHandle} · ${r.rating}★ diner photo`,
      credit: r.authorHandle,
      isUserPhoto: true
    }));

  const galleryPhotos = [
    ...userGalleryPhotos,
    ...venue.photos.map((p) => ({ ...p, isUserPhoto: false }))
  ];

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mime = (file.type || "").toLowerCase();
    if (
      !mime ||
      mime === "image/svg+xml" ||
      (!mime.startsWith("image/") &&
        mime !== "image/jpeg" &&
        mime !== "image/png" &&
        mime !== "image/webp")
    ) {
      setReviewError("Please select a JPEG, PNG, or WebP photo.");
      e.target.value = "";
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setReviewError("Photo must be smaller than 15 MB.");
      e.target.value = "";
      return;
    }
    setReviewError(null);
    setClearExistingPhoto(false);
    setPhotoFile(file);
    setPhotoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const handleClearPhoto = () => {
    setPhotoFile(null);
    setPhotoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (photoInputRef.current) photoInputRef.current.value = "";
    if (triedEntry?.photoUrl) {
      setClearExistingPhoto(true);
    }
  };

  const commitCompanionInput = () => {
    const trimmed = companionInput.trim();
    if (!trimmed) return;
    setCompanions((prev) => sanitizeCompanionsClient([...prev, trimmed]));
    setCompanionInput("");
  };

  const toggleCompanionChip = (name: string) => {
    setCompanions((prev) => {
      const lower = name.toLowerCase();
      if (prev.some((c) => c.toLowerCase() === lower)) {
        return prev.filter((c) => c.toLowerCase() !== lower);
      }
      return sanitizeCompanionsClient([...prev, name]);
    });
  };

  const commitDishInput = () => {
    const trimmed = dishInput.trim();
    if (!trimmed) return;
    setDishes((prev) => sanitizeDishesClient([...prev, trimmed]));
    setDishInput("");
  };

  const removeDishChip = (dish: string) => {
    setDishes((prev) =>
      prev.filter((d) => d.toLowerCase() !== dish.toLowerCase())
    );
  };

  const handleShareMealInvite = async () => {
    if (!venue || typeof window === "undefined") return;
    const pendingDishes = dishInput.trim()
      ? sanitizeDishesClient([...dishes, dishInput.trim()])
      : sanitizeDishesClient(dishes);
    const shareUrl = buildSharedMealUrl(window.location.origin, {
      venueId: venue.id,
      host: userDisplayName || "A friend",
      dishes: pendingDishes,
      waitTier
    });
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareInviteCopied(true);
      setTimeout(() => setShareInviteCopied(false), 2500);
    } catch {
      setShareInviteCopied(false);
    }
  };

  const handleGpsCheckIn = () => {
    if (!venue || gpsChecking || reviewBusy) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("Location is unavailable in this browser.");
      return;
    }
    setGpsChecking(true);
    setGpsStatus(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const dist = Math.round(
          haversineMeters(
            pos.coords.latitude,
            pos.coords.longitude,
            venue.lat,
            venue.lng
          )
        );
        const nearby = detectNearbyVenue(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy,
          [venue]
        );
        const isAtVenue = Boolean(nearby && nearby.withinGeofence);
        setDistanceMetersDraft(dist);
        setGpsVerifiedDraft(isAtVenue);
        setGpsChecking(false);
        if (isAtVenue) {
          setGpsStatus(`✓ GPS Verified at ${venue.name} (${dist}m away)`);
          setReviewBusy(true);
          setReviewError(null);
          try {
            const pendingDishes = dishInput.trim()
              ? sanitizeDishesClient([...dishes, dishInput.trim()])
              : sanitizeDishesClient(dishes);
            await onSaveTried({
              venueId: venue.id,
              rating: triedRating,
              note: triedNote.trim(),
              photoFile,
              clearPhoto: clearExistingPhoto,
              wouldReturn,
              companions: sanitizeCompanionsClient(companions),
              dishes: pendingDishes,
              waitTier,
              logNewVisit: Boolean(logNewVisit && triedEntry),
              visitSource: "gps_checkin",
              gpsVerified: true,
              distanceMeters: dist
            });
            setLogNewVisit(false);
            setPhotoFile(null);
            setPhotoPreviewUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return null;
            });
            setClearExistingPhoto(false);
            if (photoInputRef.current) photoInputRef.current.value = "";
            setShowListPrompt(true);
          } catch (err) {
            setReviewError(
              err instanceof Error
                ? err.message
                : "Could not save your GPS check-in."
            );
          } finally {
            setReviewBusy(false);
          }
        } else {
          setGpsStatus(
            `You appear ~${dist}m from ${venue.name}. Save manually below if you already went.`
          );
        }
      },
      (err) => {
        setGpsChecking(false);
        setGpsStatus(
          err.code === 1
            ? "Location permission denied — you can still log this visit manually."
            : "Could not read GPS location right now."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reviewBusy) return;
    setReviewBusy(true);
    setReviewError(null);
    const pendingCompanions = companionInput.trim()
      ? sanitizeCompanionsClient([...companions, companionInput.trim()])
      : sanitizeCompanionsClient(companions);
    if (companionInput.trim()) {
      setCompanions(pendingCompanions);
      setCompanionInput("");
    }
    const pendingDishes = dishInput.trim()
      ? sanitizeDishesClient([...dishes, dishInput.trim()])
      : sanitizeDishesClient(dishes);
    if (dishInput.trim()) {
      setDishes(pendingDishes);
      setDishInput("");
    }
    try {
      await onSaveTried({
        venueId: venue.id,
        rating: triedRating,
        note: triedNote.trim(),
        photoFile,
        clearPhoto: clearExistingPhoto,
        wouldReturn,
        companions: pendingCompanions,
        dishes: pendingDishes,
        waitTier,
        logNewVisit: Boolean(logNewVisit && triedEntry),
        visitSource: gpsVerifiedDraft ? "gps_checkin" : "manual",
        gpsVerified: gpsVerifiedDraft,
        distanceMeters: distanceMetersDraft
      });
      setLogNewVisit(false);
      setPhotoFile(null);
      setPhotoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setClearExistingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
      setShowListPrompt(true);
    } catch (err) {
      setReviewError(
        err instanceof Error
          ? err.message
          : "Could not save your review right now."
      );
    } finally {
      setReviewBusy(false);
    }
  };

  const handleRemoveReview = async () => {
    if (reviewBusy) return;
    setReviewBusy(true);
    setReviewError(null);
    try {
      await onSaveTried({
        venueId: venue.id,
        rating: triedRating,
        note: "",
        remove: true
      });
      setPhotoFile(null);
      setPhotoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setClearExistingPhoto(false);
      setTriedNote("");
      setTriedRating(5);
      setWouldReturn(undefined);
      setCompanions([]);
      setCompanionInput("");
      setDishes([]);
      setDishInput("");
      setWaitTier(undefined);
      setLogNewVisit(false);
      setShareInviteCopied(false);
      setGpsVerifiedDraft(false);
      setDistanceMetersDraft(undefined);
      setGpsStatus(null);
      setShowListPrompt(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    } catch (err) {
      setReviewError(
        err instanceof Error
          ? err.message
          : "Could not remove your review right now."
      );
    } finally {
      setReviewBusy(false);
    }
  };
  const slotMs = Date.parse(`${bookDateTime}:00+11:00`);
  const calCheck = Number.isFinite(slotMs)
    ? checkCalendarConflict(calendarEvents, slotMs, 90)
    : { free: true };

  const openTableBookingUrl = buildOpenTableUrl(venue, {
    dateTimeLocal: bookDateTime,
    covers: bookGuests
  });
  const resyBookingUrl = buildResyUrl(venue, {
    dateTimeLocal: bookDateTime,
    covers: bookGuests
  });
  const sevenRoomsBookingUrl = buildSevenRoomsBookingUrl(venue.booking_url, {
    dateTimeLocal: bookDateTime,
    covers: bookGuests
  });
  const resolvedBooking = resolveVenueBooking(venue, {
    dateTimeLocal: bookDateTime,
    guests: bookGuests
  });
  const normalizedDt = normalizeBookingDateTime(bookDateTime);
  const currentBookingId = `${venue.id}::${normalizedDt.iso}::${bookGuests}`;
  const isCurrentBookingSaved = savedBookings.some(
    (b) => b.id === currentBookingId
  );
  const hasDedicatedBooking = Boolean(
    isSafeHttpUrl(resolvedBooking.externalUrl) && resolvedBooking.externalUrl
  );
  const directBookUrl =
    sevenRoomsBookingUrl ||
    (hasDedicatedBooking ? resolvedBooking.externalUrl! : openTableBookingUrl);

  const yelpInfo = liveIntegrations?.yelp || venue.integrations?.yelp;
  const zomatoInfo = liveIntegrations?.zomato || venue.integrations?.zomato;
  const fsqInfo = liveIntegrations?.foursquare || venue.integrations?.foursquare;
  const taInfo = liveIntegrations?.tripadvisor || venue.integrations?.tripadvisor;
  const otInfo = liveIntegrations?.opentable || venue.integrations?.opentable;
  const osmInfo = liveIntegrations?.osm || venue.integrations?.osm;

  const mergedReviews: VenueReviewSnippet[] = [...venue.featured_reviews];
  for (const rev of liveIntegrations?.reviews || []) {
    const dup = mergedReviews.some(
      (existing) =>
        existing.source === rev.source &&
        existing.author.toLowerCase() === rev.author.toLowerCase() &&
        existing.snippet.slice(0, 40).toLowerCase() ===
          rev.snippet.slice(0, 40).toLowerCase()
    );
    if (!dup) mergedReviews.push(rev);
  }

  const venueUrlParams = new URLSearchParams();
  if (venueCity !== "sydney") venueUrlParams.set("city", venueCity);
  venueUrlParams.set("venue", venue.id);
  const xShareUrl = `https://x.com/intent/tweet?${new URLSearchParams({
    text: `${venue.name} (${venue.neighborhood}) — found on wheresgood.food`,
    url: `https://wheresgood.food/?${venueUrlParams.toString()}`,
    via: "wheresgoodfood"
  }).toString()}`;

  const totalOnPlatformVideos =
    venue.youtube_videos.length +
    venue.tiktok_videos.length +
    venue.instagram_reels.length;

  const tiktokCountLabel =
    venue.tiktok_videos.length > 0
      ? `${venue.tiktok_videos.length} embedded`
      : venue.sources.includes("tiktok")
        ? "Viral buzz"
        : "Search live";

  const igCountLabel =
    venue.instagram_reels.length > 0
      ? `${venue.instagram_reels.length} reels & posts`
      : venue.instagram_handle
        ? `@${venue.instagram_handle}`
        : "Tag feed";

  const handleTouchStart = (e: React.TouchEvent) => {
    if (typeof window !== "undefined" && window.innerWidth >= 640) return;
    dragRef.current = {
      startY: e.touches[0].clientY,
      lastDy: 0,
      startT: Date.now()
    };
    if (sheetRef.current) sheetRef.current.style.transition = "none";
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const startY = dragRef.current.startY;
    if (startY === null || !sheetRef.current) return;
    const raw = e.touches[0].clientY - startY;
    const dy = raw < 0 ? raw * 0.22 : raw;
    dragRef.current.lastDy = dy;
    sheetRef.current.style.transform = `translate3d(0, ${dy}px, 0)`;
  };

  const handleTouchEnd = () => {
    const { startY, lastDy, startT } = dragRef.current;
    if (startY === null || !sheetRef.current) return;
    const dt = Math.max(1, Date.now() - startT);
    const velocity = lastDy / dt;
    sheetRef.current.style.transition =
      "transform 260ms cubic-bezier(0.32, 0.72, 0, 1)";
    if (lastDy > 95 || (velocity > 0.55 && lastDy > 30)) {
      sheetRef.current.style.transform = "";
      onClose();
    } else {
      sheetRef.current.style.transform = "translate3d(0, 0, 0)";
    }
    dragRef.current.startY = null;
  };

  const handleEmbedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socialUrl.trim()) return;
    setEmbedding(true);
    setEmbedMessage(null);
    try {
      const resp = await fetch("/api/parse-social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: socialUrl.trim(), note: venue.name, city: venueCity })
      });
      const data = await resp.json();
      if (!resp.ok) {
        setEmbedMessage(data.error || "Could not parse link.");
      } else if (
        data.platform === "youtube" &&
        (data.youtubeVideoId || data.videoId) &&
        data.embedUrl
      ) {
        const ytId = data.youtubeVideoId || data.videoId;
        onAttachMedia(venue.id, {
          youtube: [
            {
              videoId: ytId,
              title: data.caption || `${venue.name} Video`,
              author: data.authorName || "YouTube Creator",
              url: data.sourceUrl,
              embedUrl: data.embedUrl,
              thumbnailUrl:
                data.thumbnailUrl ||
                `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
              ...(data.isShort ? { isShort: true } : {})
            }
          ]
        });
        setSocialUrl("");
        setMediaFilter("all");
        setEmbedMessage(
          data.isShort
            ? "YouTube Short embedded right on this venue card."
            : "YouTube video embedded right on this venue card."
        );
      } else if (data.reelShortcode && data.embedUrl) {
        const kind = data.instagramKind === "post" ? "post" : "reel";
        onAttachMedia(venue.id, {
          reel: {
            shortcode: data.reelShortcode,
            url: data.sourceUrl,
            embedUrl: data.embedUrl,
            author: venue.instagram_handle
              ? `@${venue.instagram_handle}`
              : kind === "post"
                ? "Instagram Post"
                : "Instagram Reel",
            caption:
              data.caption ||
              `${venue.name} ${kind === "post" ? "Post" : "Reel"}`,
            kind
          }
        });
        setSocialUrl("");
        setMediaFilter("all");
        setEmbedMessage(
          kind === "post"
            ? "Instagram Post embedded right on this venue card."
            : "Instagram Reel embedded right on this venue card."
        );
      } else if (data.videoId && data.embedUrl) {
        onAttachMedia(venue.id, {
          tiktok: {
            videoId: data.videoId,
            url: data.sourceUrl || data.embedUrl,
            embedUrl: data.embedUrl,
            author: data.authorName || "TikTok Creator",
            caption: data.caption || `${venue.name} on TikTok`,
            thumbnailUrl: data.thumbnailUrl
          }
        });
        setSocialUrl("");
        setMediaFilter("all");
        setEmbedMessage("TikTok embedded right on this venue card.");
      } else {
        setEmbedMessage(
          "Paste a direct TikTok, Instagram Reel / Post, or YouTube Shorts URL."
        );
      }
    } catch {
      setEmbedMessage("Network error while fetching embed metadata.");
    } finally {
      setEmbedding(false);
    }
  };

  return (
    <>
      <ModalShell
        open
        onClose={onClose}
        ariaLabel={venue.name}
        layer="sheet"
        placement="drawer-right"
        backdropClassName="bg-ink/45 dark:bg-black/70 sm:backdrop-blur-[3px]"
        closeOnEscape={false}
      >
        {({ maxCardHeight, handleClose }) => (
          <div
            ref={sheetRef}
            data-modal-scroll="true"
            style={
              maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
            }
            className="relative z-10 w-full max-h-[92dvh] sm:max-h-full sm:h-full sm:max-w-xl overflow-y-auto overscroll-contain touch-pan-y rounded-t-3xl sm:rounded-none bg-mist shadow-float border-t sm:border-t-0 sm:border-l border-line flex flex-col [-webkit-overflow-scrolling:touch]"
          >
            {/* Mobile rubber-band drag handle */}
            <div
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="sm:hidden pt-2.5 pb-1 flex justify-center bg-mist/95 touch-none cursor-grab"
            >
              <div className="h-1 w-10 rounded-full bg-line-strong" />
            </div>

            {/* Sticky Top Header */}
            <div
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-mist/92 backdrop-blur-md px-4 sm:px-5 py-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CuisineIcon
                  cuisine={venue.cuisine}
                  className="w-4 h-4 text-accent shrink-0"
                />
                <span className="truncate text-xs font-semibold text-muted">
                  {venue.cuisine} · {venue.neighborhood}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={xShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Share on X"
                  className="btn-press inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-3.5 h-3.5"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                  <span className="hidden sm:inline">Post</span>
                </a>
                <button
                  type="button"
                  onClick={() => onToggleSave(venue.id)}
                  className={`btn-press hidden sm:inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border ${
                    saved
                      ? "bg-accent text-white border-accent"
                      : "bg-surface text-ink border-line hover:border-ink"
                  }`}
                >
                  <HeartIcon filled={saved} className="w-3.5 h-3.5" />
                  {saved ? "Saved" : "Save"}
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="inline-flex h-10 w-10 cursor-pointer touch-manipulation items-center justify-center rounded-full border border-line bg-surface text-ink hover:border-ink"
                  aria-label="Close venue details"
                >
                  ×
                </button>
              </div>
            </div>

        <div className="p-4 sm:p-5 pb-24 sm:pb-8 space-y-3.5 flex-1">
          {/* Open / Closed Verification Banner */}
          {isClosedPerm ? (
            <div className="anim-arc-in rounded-xl border border-dashed border-closed-border bg-closed-soft px-4 py-3 text-xs text-closed-ink">
              <p className="font-bold">
                Flagged Closed ({venue.last_verified_label})
              </p>
              <p className="mt-0.5 text-closed-ink/85">
                Our still-open check caught that this location is no longer trading.
              </p>
            </div>
          ) : (
            <div className="anim-arc-in flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
                  openStatus.isOpenNow
                    ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                    : "bg-surface border-line text-muted"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    openStatus.isOpenNow ? "bg-matcha" : "bg-line-strong"
                  }`}
                />
                {openStatus.label}
              </span>
              {venue.hot_30d && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 font-bold text-white">
                  Hot 30d ({venue.recent_30d_mentions} mentions)
                </span>
              )}
              {venue.deal && (
                <span className="inline-flex items-center rounded-full bg-matcha-soft border-[1.5px] border-matcha px-2.5 py-1 font-bold text-matcha-ink">
                  {venue.deal.badge}
                </span>
              )}
              {liveWaitSummary && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-1 font-bold ${
                    liveWaitSummary.dominantTier === "no_wait"
                      ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                      : liveWaitSummary.dominantTier === "wait_15"
                        ? "bg-honey-soft border-honey-border text-honey-ink"
                        : "bg-rush-soft border-rush-border text-rush-ink"
                  }`}
                >
                  ⏱ {liveWaitSummary.label} · {liveWaitSummary.reportCount}{" "}
                  recent report{liveWaitSummary.reportCount === 1 ? "" : "s"}
                </span>
              )}
            </div>
          )}

          {/* Title & Address */}
          <div className="anim-arc-in">
            <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
              {venue.name}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {venue.address} ·{" "}
              {venue.transit_label || `${venue.walk_min}m walk from ${cityCfg.hubShort}`}
            </p>
          </div>

          {venue.ownerUpdate?.venueNotes && (
            <div className="rounded-xl border border-matcha-border bg-matcha-soft/50 px-3.5 py-2.5 text-xs text-matcha-ink space-y-0.5">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider">
                Owner Verified Update
                {venue.ownerUpdate.contactName
                  ? ` · ${venue.ownerUpdate.contactName}`
                  : ""}
              </div>
              <p className="font-medium leading-relaxed text-ink">
                {venue.ownerUpdate.venueNotes}
              </p>
            </div>
          )}

          {/* Photo Gallery */}
          {galleryPhotos.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {galleryPhotos.slice(0, 6).map((photo, idx) => (
                <figure
                  key={`${photo.url}-${idx}`}
                  onClick={() =>
                    setLightboxPhoto({
                      url: photo.url,
                      caption: photo.caption
                    })
                  }
                  className={`group relative cursor-zoom-in overflow-hidden rounded-xl border border-line bg-surface ${
                    idx === 0 && Math.min(galleryPhotos.length, 6) % 2 === 1
                      ? "col-span-2"
                      : ""
                  }`}
                >
                  <img
                    src={photo.url}
                    alt={photo.caption}
                    referrerPolicy="no-referrer"
                    className="h-44 w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                  />
                  {photo.isUserPhoto && (
                    <span className="absolute left-2 top-2 rounded-full bg-matcha/90 backdrop-blur px-2 py-0.5 text-[10px] font-bold text-white">
                      Diner Photo
                    </span>
                  )}
                  <figcaption className="px-2.5 py-1.5 text-[10px] text-muted truncate">
                    {photo.caption}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}

          {/* 4-Metric Scoreboard */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
              <div className="font-mono text-[9.5px] font-bold uppercase text-muted">
                Google Maps
              </div>
              <div className="font-display tabular mt-1 flex items-center gap-1 text-base font-bold text-ink">
                <StarIcon className="w-3.5 h-3.5 text-honey" />
                {venue.google_rating ? venue.google_rating.toFixed(1) : "N/A"}
              </div>
              <div className="text-[10px] text-muted">
                {venue.google_reviews
                  ? `${venue.google_reviews.toLocaleString()} reviews`
                  : venue.google_reviews_label
                    ? `${venue.google_reviews_label} reviews`
                    : "Places sync"}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
              <div className="font-mono text-[9.5px] font-bold uppercase text-muted">
                Sentiment
              </div>
              <div className="font-display tabular mt-1 text-base font-bold text-ink">
                {venue.sentiment_score ? `${venue.sentiment_score}%` : "Tracked"}
              </div>
              <div className="text-[10px] text-muted truncate">
                {venue.sentiment_label || "Verified"}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
              <div className="font-mono text-[9.5px] font-bold uppercase text-muted">
                Videos
              </div>
              <div className="font-display tabular mt-1 text-base font-bold text-ink">
                {totalOnPlatformVideos > 0
                  ? `${totalOnPlatformVideos} live`
                  : venue.citations > 0
                    ? `${venue.citations}x X`
                    : "Live"}
              </div>
              <div className="text-[10px] text-muted truncate">
                {tiktokCountLabel}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
              <div className="font-mono text-[9.5px] font-bold uppercase text-muted">
                Instagram
              </div>
              <div className="mt-1 text-sm font-bold text-accent truncate">
                {igCountLabel}
              </div>
              <div className="text-[10px] text-muted">
                {venue.citations > 0 ? `${venue.citations}x X recs` : "Direct app"}
              </div>
            </div>
          </div>

          {/* Interactive 17-Hour Opening & Busy Scrubber */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Busyness Scrubber ({cityClock.formattedTime})
              </h3>
              <span className="rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 font-mono text-[10px] font-bold text-accent-ink tabular">
                {scrubHour
                  ? `${formatHourFloat(scrubHour.hr)} · ${
                      scrubHour.val === 0 ? "Closed" : `${scrubHour.val}% busy`
                    }`
                  : `${hoursMeta.verified ? "Verified Hours" : "Typical"} · Hover bar`}
              </span>
            </div>

            <p className="text-xs font-semibold text-ink">{hoursMeta.summary}</p>

            <div>
              <div className="flex items-end gap-1 h-16 pt-2">
                {hoursMeta.busy_bars.map((val, idx) => {
                  const hourNum = 6 + idx;
                  const isNow = hourNum === cityClock.hourInt;
                  const isScrub = scrubHour?.hr === hourNum;
                  const hPct = Math.max(8, val);
                  return (
                    <button
                      key={BUSY_HOURS_LABELS[idx]}
                      type="button"
                      onMouseEnter={() => setScrubHour({ hr: hourNum, val })}
                      onClick={() => setScrubHour({ hr: hourNum, val })}
                      className="flex-1 flex flex-col items-center justify-end h-full px-[1px] cursor-pointer"
                      aria-label={`${BUSY_HOURS_LABELS[idx]}: ${val}% busy`}
                    >
                      <div
                        style={{ height: `${hPct}%` }}
                        className={`anim-bar-grow w-full rounded-t transition ${
                          isScrub || isNow
                            ? "bg-accent"
                            : val >= 85
                              ? "bg-rush"
                              : val > 0
                                ? "bg-line-strong"
                                : "bg-subtle border border-line"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="mt-1 flex justify-between text-[9.5px] font-mono text-muted">
                <span>6a</span>
                <span>9a</span>
                <span>12p</span>
                <span>3p</span>
                <span>6p</span>
                <span>9p</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl bg-rush-soft border border-rush-border px-3 py-2 text-rush-ink">
                <span className="font-bold">Peak rush:</span> {hoursMeta.busy_peak}
              </div>
              <div className="rounded-xl bg-matcha-soft border border-matcha-border px-3 py-2 text-matcha-ink">
                <span className="font-bold">Best walk-in:</span>{" "}
                {hoursMeta.quiet_window}
              </div>
            </div>
          </div>

          {/* Direct Booking & Calendar Availability */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Book a Table &amp; Check Calendar
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold tabular border ${
                    bench.tier === "Must Visit"
                      ? "bg-honey-soft text-honey-ink border-honey-border"
                      : bench.tier === "Need to Try"
                        ? "bg-accent text-white border-accent"
                        : "bg-ink text-white border-ink"
                  }`}
                >
                  Bench {bench.score}/100 · {bench.tier}
                </span>
                {(bench.userDelta !== 0 || bench.reviewCount > 0) && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold border tabular ${
                      bench.userDelta < 0
                        ? "bg-rush-soft text-rush-ink border-rush-border"
                        : "bg-matcha-soft text-matcha-ink border-matcha-border"
                    }`}
                  >
                    {bench.userDelta !== 0
                      ? `${bench.userDelta > 0 ? "+" : ""}${bench.userDelta} from ${bench.reviewCount} review${bench.reviewCount === 1 ? "" : "s"}`
                      : `${bench.reviewCount} diner review${bench.reviewCount === 1 ? "" : "s"}`}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="datetime-local"
                value={bookDateTime}
                onChange={(e) => setBookDateTime(e.target.value)}
                className="rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
              />
              <select
                value={bookGuests}
                onChange={(e) => setBookGuests(Number(e.target.value))}
                className="rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink"
              >
                <option value={1}>1 guest (Solo)</option>
                <option value={2}>2 guests</option>
                <option value={4}>4 guests (Ideal First Table)</option>
                <option value={6}>6 guests (Group)</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              {calendarEvents.length > 0 ? (
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                    calCheck.free
                      ? "bg-matcha-soft text-matcha-ink border-matcha-border"
                      : "bg-rush-soft text-rush-ink border-rush-border"
                  }`}
                >
                  {calCheck.free
                    ? "Calendar Free at this time"
                    : `Conflict: ${calCheck.conflictTitle}`}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCalendarSync}
                  className="text-[11px] font-semibold text-accent underline"
                >
                  Sync .ics calendar to check if you&apos;re free
                </button>
              )}

              {resolvedBooking.isClosed ? (
                <span className="rounded-full border border-closed-border bg-closed-soft px-3 py-1 text-[11px] font-bold text-closed-ink">
                  {resolvedBooking.note || "Permanently Closed"}
                </span>
              ) : resolvedBooking.mode === "embedded" &&
                resolvedBooking.embedUrl ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onRecordIntent?.(venue.id, "booking");
                      onTrackIntegrationClick?.("booking_in_app", venue);
                      onOpenBookingModal?.(venue, {
                        dateTimeLocal: normalizedDt.iso,
                        guests: bookGuests
                      });
                    }}
                    className="btn-press rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover"
                  >
                    Book on wheresgood.food ({bookGuests})
                  </button>
                  {resolvedBooking.externalUrl && (
                    <a
                      href={resolvedBooking.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        onRecordIntent?.(venue.id, "booking");
                        onTrackIntegrationClick?.("booking", venue);
                      }}
                      className="btn-press rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                    >
                      Open {resolvedBooking.provider || "Booking"} ↗
                    </a>
                  )}
                  {onSaveBooking && (
                    <button
                      type="button"
                      onClick={() =>
                        onSaveBooking({
                          id: currentBookingId,
                          venueId: venue.id,
                          venueName: venue.name,
                          city: venueCity,
                          neighborhood: venue.neighborhood,
                          dateTimeLocal: normalizedDt.iso,
                          guests: bookGuests,
                          provider: resolvedBooking.provider || "SevenRooms",
                          bookingUrl:
                            resolvedBooking.externalUrl || venue.urls.google_maps_exact,
                          createdAt: Date.now()
                        })
                      }
                      className={`btn-press rounded-xl border px-3 py-2 text-xs font-semibold ${
                        isCurrentBookingSaved
                          ? "bg-matcha text-white border-matcha"
                          : "bg-matcha-soft text-matcha-ink border-matcha-border hover:bg-matcha hover:text-white"
                      }`}
                    >
                      {isCurrentBookingSaved ? "✓ Saved" : "Save Booking"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      downloadBookingIcs(venue, normalizedDt.iso, bookGuests)
                    }
                    className="btn-press rounded-xl border border-line bg-subtle px-2.5 py-2 text-xs font-semibold text-ink hover:border-ink"
                  >
                    + .ics
                  </button>
                </div>
              ) : resolvedBooking.mode === "external" &&
                resolvedBooking.externalUrl ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href={resolvedBooking.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      onRecordIntent?.(venue.id, "booking");
                      onTrackIntegrationClick?.("booking", venue);
                    }}
                    className="btn-press rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover"
                  >
                    Reserve on {resolvedBooking.provider || "Venue Site"} (
                    {bookGuests}) ↗
                  </a>
                  {onSaveBooking && (
                    <button
                      type="button"
                      onClick={() =>
                        onSaveBooking({
                          id: currentBookingId,
                          venueId: venue.id,
                          venueName: venue.name,
                          city: venueCity,
                          neighborhood: venue.neighborhood,
                          dateTimeLocal: normalizedDt.iso,
                          guests: bookGuests,
                          provider: resolvedBooking.provider || "Direct",
                          bookingUrl: resolvedBooking.externalUrl!,
                          createdAt: Date.now()
                        })
                      }
                      className={`btn-press rounded-xl border px-3 py-2 text-xs font-semibold ${
                        isCurrentBookingSaved
                          ? "bg-matcha text-white border-matcha"
                          : "bg-matcha-soft text-matcha-ink border-matcha-border hover:bg-matcha hover:text-white"
                      }`}
                    >
                      {isCurrentBookingSaved ? "✓ Saved" : "Save Booking"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      downloadBookingIcs(venue, normalizedDt.iso, bookGuests)
                    }
                    className="btn-press rounded-xl border border-line bg-subtle px-2.5 py-2 text-xs font-semibold text-ink hover:border-ink"
                  >
                    + .ics
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-matcha-border bg-matcha-soft px-3 py-1 text-[11px] font-semibold text-matcha-ink">
                    Walk-In Friendly
                    {hoursMeta.quiet_window ? ` · ${hoursMeta.quiet_window}` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadBookingIcs(venue, normalizedDt.iso, bookGuests)
                    }
                    className="btn-press rounded-xl border border-line bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                  >
                    Add Visit to Calendar (.ics)
                  </button>
                </div>
              )}
            </div>

            {resolvedBooking.note && !resolvedBooking.isClosed && (
              <div className="text-[11px] text-muted">{resolvedBooking.note}</div>
            )}

            {resolvedBooking.embedType === "sevenrooms" &&
              (srSlotsLoading || srSlots.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line text-[11px]">
                  <span className="font-mono text-[10px] font-bold uppercase text-matcha-ink">
                    {srSlotsLoading
                      ? "Checking SevenRooms slots..."
                      : `Live SevenRooms slots (${bookGuests}p):`}
                  </span>
                  {srSlots.map((slot) => (
                    <button
                      key={slot.time24}
                      type="button"
                      onClick={() => {
                        const slotIso = `${normalizedDt.date}T${slot.time24}`;
                        setBookDateTime(slotIso);
                        onRecordIntent?.(venue.id, "booking");
                        onTrackIntegrationClick?.("sevenrooms_slot", venue);
                        onOpenBookingModal?.(venue, {
                          dateTimeLocal: slotIso,
                          guests: bookGuests
                        });
                      }}
                      title={slot.shift ? `${slot.shift} — book in-app` : "Book in-app"}
                      className="btn-press rounded-lg border border-matcha-border bg-matcha-soft px-2.5 py-1 font-mono text-[10.5px] font-bold text-matcha-ink hover:bg-matcha hover:text-white"
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              )}

            {resolvedBooking.mode !== "walk_in" && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line text-[11px]">
                <span className="font-mono text-[10px] font-bold uppercase text-muted mr-1">
                  Also check:
                </span>
                <a
                  href={openTableBookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("opentable", venue)}
                  className="btn-press rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 font-semibold text-accent-ink hover:border-accent"
                >
                  OpenTable ({bookGuests}p)
                </a>
                <a
                  href={resyBookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("resy", venue)}
                  className="btn-press rounded-full border border-line bg-subtle px-2.5 py-1 font-semibold text-ink hover:border-ink"
                >
                  Resy
                </a>
                {hasDedicatedBooking && resolvedBooking.externalUrl && (
                  <a
                    href={directBookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      onTrackIntegrationClick?.("direct_booking", venue)
                    }
                    className="btn-press rounded-full border border-line bg-subtle px-2.5 py-1 font-semibold text-ink hover:border-ink"
                  >
                    {resolvedBooking.provider || "Direct Booking"}
                  </a>
                )}
              </div>
            )}

            {otInfo?.availableSlots && otInfo.availableSlots.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                <span className="font-mono text-[10px] font-bold uppercase text-matcha-ink">
                  Live OpenTable slots:
                </span>
                {otInfo.availableSlots.map((slot) => (
                  <a
                    key={slot}
                    href={openTableBookingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackIntegrationClick?.("opentable_slot", venue)}
                    className="rounded-lg border border-matcha-border bg-matcha-soft px-2 py-0.5 font-mono text-[10.5px] font-bold text-matcha-ink hover:bg-matcha hover:text-white"
                  >
                    {slot}
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Rate, Review, Check-In & Save to List */}
          <form
            ref={reviewFormRef}
            onSubmit={handleSaveReview}
            className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                  Visit Check-In, Review &amp; Photo
                </h3>
                <p className="text-[11px] text-muted mt-0.5">
                  Went to {venue.name}? Log your visit, mark if you&apos;d return &amp; who joined you.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={gpsChecking || reviewBusy}
                  onClick={handleGpsCheckIn}
                  className={`btn-press rounded-xl border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                    gpsVerifiedDraft
                      ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                      : "bg-subtle border-line text-ink hover:border-ink"
                  }`}
                >
                  {gpsChecking
                    ? "Checking GPS..."
                    : gpsVerifiedDraft
                      ? `✓ GPS Verified${distanceMetersDraft !== undefined ? ` (${distanceMetersDraft}m)` : ""}`
                      : "📍 Check In Here (GPS)"}
                </button>
                {triedEntry && (
                  <>
                    <button
                      type="button"
                      disabled={reviewBusy}
                      onClick={() => {
                        setLogNewVisit((v) => {
                          const next = !v;
                          if (next) {
                            setTriedNote("");
                          } else {
                            setTriedNote(triedEntry.note ?? "");
                          }
                          return next;
                        });
                      }}
                      className={`btn-press rounded-xl border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                        logNewVisit
                          ? "bg-accent text-white border-accent"
                          : "bg-subtle border-line text-ink hover:border-ink"
                      }`}
                    >
                      {logNewVisit
                        ? `Logging Visit #${(triedEntry.visitCount ?? 1) + 1}`
                        : "+ Log Another Visit"}
                    </button>
                    <button
                      type="button"
                      disabled={reviewBusy}
                      onClick={handleRemoveReview}
                      className="text-[11px] text-muted underline disabled:opacity-50"
                    >
                      Delete visit
                    </button>
                  </>
                )}
              </div>
            </div>

            {gpsStatus && (
              <div
                className={`rounded-xl border px-3 py-2 text-[11px] font-semibold ${
                  gpsVerifiedDraft
                    ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                    : "bg-subtle border-line text-muted"
                }`}
              >
                {gpsStatus}
              </div>
            )}

            {triedEntry &&
              (triedEntry.convertedFromIntent ||
                triedEntry.switchedFromVenueId) && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                  {triedEntry.convertedFromIntent && (
                    <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 font-semibold text-matcha-ink">
                      Converted from {triedEntry.convertedFromIntent}
                    </span>
                  )}
                  {triedEntry.switchedFromVenueId && (
                    <span className="rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 font-semibold text-honey-ink">
                      Switched plans → went here instead
                    </span>
                  )}
                </div>
              )}

            {isConvexLive && !isSignedIn && (
              <div className="rounded-xl border border-accent/25 bg-accent-soft px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-accent-ink">
                <span>
                  Saving now creates a local preview. Sign in to publish your review &amp; photo live to everyone.
                </span>
                {onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="btn-press rounded-lg bg-accent px-2.5 py-1 font-bold text-white"
                  >
                    Sign in
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1" role="group" aria-label="Star rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => setTriedRating(n)}
                    aria-label={`${n} star${n > 1 ? "s" : ""}`}
                    className={`btn-press inline-flex items-center justify-center gap-0.5 h-8 px-2.5 rounded-lg border text-xs font-bold ${
                      n <= triedRating
                        ? "bg-honey-soft border-honey text-honey-ink"
                        : "bg-subtle border-line text-muted"
                    }`}
                  >
                    <StarIcon className="w-3.5 h-3.5 text-current" />
                    {n}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] font-bold text-ink">
                {RATING_LABELS[triedRating] || `${triedRating}/5`}
              </span>
            </div>

            <div className="space-y-1">
              <textarea
                rows={2}
                maxLength={500}
                value={triedNote}
                disabled={reviewBusy}
                onChange={(e) => setTriedNote(e.target.value)}
                placeholder={`What did you order at ${venue.name}? Worth the walk, queue tips, standout dish...`}
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none resize-y"
              />
              <div className="flex items-center justify-between text-[10.5px] text-muted">
                <span>
                  Projected Bench:{" "}
                  <strong className="text-ink tabular">
                    {projectedBench.score}/100 ({projectedBench.grade})
                  </strong>
                  {draftStepDelta !== 0 && (
                    <span
                      className={`ml-1 font-bold tabular ${
                        draftStepDelta > 0 ? "text-matcha-ink" : "text-rush-ink"
                      }`}
                    >
                      ({draftStepDelta > 0 ? "+" : ""}
                      {draftStepDelta} vs current)
                    </span>
                  )}
                </span>
                <span className="font-mono tabular">{triedNote.length}/500</span>
              </div>
            </div>

            {/* Would You Go Again? (3-way selector) */}
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                Would you go again?
              </div>
              <div
                className="grid grid-cols-3 gap-1.5"
                role="group"
                aria-label="Would you go again?"
              >
                {(
                  [
                    {
                      id: "yes",
                      label: "👍 Would Go Again",
                      activeCls:
                        "bg-matcha-soft border-matcha text-matcha-ink"
                    },
                    {
                      id: "maybe",
                      label: "🤔 Maybe",
                      activeCls: "bg-honey-soft border-honey text-honey-ink"
                    },
                    {
                      id: "no",
                      label: "👎 One-Time Visit",
                      activeCls: "bg-ink text-white border-ink"
                    }
                  ] as const
                ).map((opt) => {
                  const selected = wouldReturn === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={reviewBusy}
                      onClick={() =>
                        setWouldReturn((prev) =>
                          prev === opt.id ? undefined : opt.id
                        )
                      }
                      className={`btn-press rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition ${
                        selected
                          ? opt.activeCls
                          : "bg-subtle border-line text-muted hover:border-ink hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Who Did You Go With? (Private Dining Crew) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                  Who did you go with? (Private to your Passport)
                </span>
                <button
                  type="button"
                  disabled={reviewBusy}
                  onClick={() => {
                    setCompanions([]);
                    setCompanionInput("");
                  }}
                  className={`btn-press rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                    companions.length === 0
                      ? "bg-ink text-white border-ink"
                      : "bg-subtle text-muted border-line hover:text-ink"
                  }`}
                >
                  Solo
                </button>
              </div>

              {companions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {companions.map((person) => (
                    <button
                      key={person}
                      type="button"
                      disabled={reviewBusy}
                      onClick={() => toggleCompanionChip(person)}
                      className="btn-press inline-flex items-center gap-1 rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 text-[11px] font-semibold text-accent-ink"
                      title={`Remove ${person}`}
                    >
                      @{person} <span aria-hidden="true">×</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex gap-1.5">
                <input
                  type="text"
                  maxLength={48}
                  value={companionInput}
                  disabled={reviewBusy}
                  onChange={(e) => setCompanionInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      commitCompanionInput();
                    }
                  }}
                  placeholder="Add companion name or @handle (press Enter)"
                  className="flex-1 rounded-xl border border-line bg-subtle px-3 py-1.5 text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
                />
                <button
                  type="button"
                  disabled={reviewBusy || !companionInput.trim()}
                  onClick={commitCompanionInput}
                  className="btn-press rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink disabled:opacity-40"
                >
                  + Add
                </button>
              </div>

              {recentCompanions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  <span className="text-[10px] text-muted">Recent:</span>
                  {recentCompanions.slice(0, 6).map((person) => {
                    const active = companions.some(
                      (c) => c.toLowerCase() === person.toLowerCase()
                    );
                    return (
                      <button
                        key={person}
                        type="button"
                        disabled={reviewBusy}
                        onClick={() => toggleCompanionChip(person)}
                        className={`btn-press rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                          active
                            ? "bg-accent text-white border-accent"
                            : "bg-subtle text-muted border-line hover:text-ink"
                        }`}
                      >
                        {active ? "✓ " : "+ "}
                        {person}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Standout Dishes & Live Wait Check-In */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                  Standout Dishes Ordered
                </div>
                {dishes.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {dishes.map((dish) => (
                      <button
                        key={dish}
                        type="button"
                        disabled={reviewBusy}
                        onClick={() => removeDishChip(dish)}
                        className="btn-press inline-flex items-center gap-1 rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 text-[10.5px] font-semibold text-honey-ink"
                      >
                        🍽 {dish} <span aria-hidden="true">×</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={40}
                    value={dishInput}
                    disabled={reviewBusy}
                    onChange={(e) => setDishInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        commitDishInput();
                      }
                    }}
                    placeholder="e.g. Char Kway Teow"
                    className="flex-1 rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={reviewBusy || !dishInput.trim()}
                    onClick={commitDishInput}
                    className="btn-press rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink disabled:opacity-40"
                  >
                    + Dish
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                  Wait Time Right Now
                </div>
                <div
                  className="grid grid-cols-3 gap-1"
                  role="group"
                  aria-label="Wait time right now"
                >
                  {(
                    [
                      { id: "no_wait", label: "Walk-in" },
                      { id: "wait_15", label: "~15m wait" },
                      { id: "wait_30_plus", label: "30m+ wait" }
                    ] as const
                  ).map((opt) => {
                    const active = waitTier === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={reviewBusy}
                        onClick={() =>
                          setWaitTier((prev) =>
                            prev === opt.id ? undefined : opt.id
                          )
                        }
                        className={`btn-press rounded-xl border px-2 py-2 text-[10.5px] font-semibold ${
                          active
                            ? opt.id === "no_wait"
                              ? "bg-matcha-soft border-matcha text-matcha-ink"
                              : opt.id === "wait_15"
                                ? "bg-honey-soft border-honey text-honey-ink"
                                : "bg-rush-soft border-rush text-rush-ink"
                            : "bg-subtle border-line text-muted hover:text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink">
                  <CameraIcon className="w-3.5 h-3.5 text-accent" />
                  <span>{activePhotoPreview ? "Change photo" : "Add photo"}</span>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    disabled={reviewBusy}
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>

                {activePhotoPreview && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxPhoto({
                          url: activePhotoPreview,
                          caption: `${venue.name} · Draft photo`
                        })
                      }
                      className="h-10 w-10 overflow-hidden rounded-lg border border-line bg-subtle"
                      aria-label="Preview uploaded review photo"
                    >
                      <img
                        src={activePhotoPreview}
                        alt="Review photo preview"
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      disabled={reviewBusy}
                      onClick={handleClearPhoto}
                      className="text-[11px] font-semibold text-muted underline hover:text-ink"
                    >
                      Remove photo
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(triedEntry || companions.length > 0 || dishes.length > 0) && (
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => void handleShareMealInvite()}
                    className="btn-press rounded-xl border border-accent/35 bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-ink hover:border-accent"
                  >
                    {shareInviteCopied ? "✓ Meal Invite Copied" : "Share Meal Invite"}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={reviewBusy}
                  className={`btn-press rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 ${
                    triedEntry
                      ? "bg-matcha text-white hover:bg-matcha-hover"
                      : "bg-ink text-white hover:bg-ink-2"
                  }`}
                >
                  {reviewBusy
                    ? "Saving..."
                    : logNewVisit && triedEntry
                      ? `✓ Log Visit #${(triedEntry.visitCount ?? 1) + 1}`
                      : triedEntry
                        ? "✓ Update Visit & Review"
                        : "Post Review & Log Visit"}
                </button>
              </div>
            </div>

            {triedEntry?.visitHistory && triedEntry.visitHistory.length > 1 && (
              <div className="rounded-xl border border-line bg-subtle p-3 space-y-1.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                  Your Visit History ({triedEntry.visitCount ?? triedEntry.visitHistory.length} visits)
                </div>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {triedEntry.visitHistory.map((log, i) => (
                    <div
                      key={`${log.visitedAt}-${i}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] border-b border-line/60 last:border-b-0 pb-1 last:pb-0"
                    >
                      <span className="font-semibold text-ink">
                        {log.visitedAtLabel} · {log.rating}★
                        {log.companions && log.companions.length > 0
                          ? ` with ${log.companions.join(", ")}`
                          : ""}
                        {log.waitTier ? ` · ${formatWaitTierLabel(log.waitTier)}` : ""}
                      </span>
                      {log.note && (
                        <span className="text-muted truncate max-w-[260px]">
                          &ldquo;{log.note}&rdquo;
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {reviewError && (
              <p className="rounded-xl bg-closed-soft border border-closed-border px-3 py-2 text-[11px] font-semibold text-closed-ink">
                {reviewError}
              </p>
            )}

            {showListPrompt && (
              <div className="rounded-xl border border-matcha-border bg-matcha-soft/80 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-matcha-ink">
                      {wouldReturn === "yes"
                        ? `Glad you'd go back! Save ${venue.name} to a list?`
                        : `Visit logged for ${venue.name}. Save it to a list?`}
                    </div>
                    <p className="text-[11px] text-muted">
                      Keep track of favorites or revisit spots in your Passport &amp; Lists.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowListPrompt(false)}
                    className="text-[11px] font-semibold text-muted hover:text-ink"
                  >
                    Done
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleSave(venue.id)}
                    className={`btn-press rounded-full border px-3 py-1 text-[11px] font-semibold ${
                      saved
                        ? "bg-accent text-white border-accent"
                        : "bg-surface text-ink border-line hover:border-ink"
                    }`}
                  >
                    {saved ? "✓ In Want-to-Try" : "+ Save to Want-to-Try"}
                  </button>

                  {myLists.map((list) => {
                    const inList = list.venueIds.includes(venue.id);
                    return (
                      <button
                        key={list.id}
                        type="button"
                        disabled={listPromptBusy || !onToggleVenueInList}
                        onClick={async () => {
                          if (!onToggleVenueInList) return;
                          setListPromptBusy(true);
                          setListPromptMessage(null);
                          try {
                            await onToggleVenueInList(list.id, venue.id);
                            setListPromptMessage(
                              inList
                                ? `Removed from "${list.title}".`
                                : `Added ${venue.name} to "${list.title}".`
                            );
                          } finally {
                            setListPromptBusy(false);
                          }
                        }}
                        className={`btn-press rounded-full border px-3 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                          inList
                            ? "bg-matcha text-white border-matcha"
                            : "bg-surface text-ink border-line hover:border-ink"
                        }`}
                      >
                        {inList ? "✓ " : "+ "}
                        {list.title} ({list.venueIds.length})
                      </button>
                    );
                  })}

                  {onCreateListWithVenue &&
                    !myLists.some((l) =>
                      l.title.toLowerCase().includes("would go again")
                    ) && (
                      <button
                        type="button"
                        disabled={listPromptBusy}
                        onClick={async () => {
                          setListPromptBusy(true);
                          setListPromptMessage(null);
                          try {
                            const ok = await onCreateListWithVenue({
                              title: "Would Go Again · Sydney",
                              venueId: venue.id,
                              isPublic: false
                            });
                            if (ok !== false) {
                              setListPromptMessage(
                                `Saved ${venue.name} into new list "Would Go Again · Sydney".`
                              );
                            }
                          } finally {
                            setListPromptBusy(false);
                          }
                        }}
                        className="btn-press rounded-full border border-dashed border-matcha px-3 py-1 text-[11px] font-semibold text-matcha-ink hover:bg-matcha-soft disabled:opacity-50"
                      >
                        + Create &ldquo;Would Go Again · Sydney&rdquo;
                      </button>
                    )}
                </div>

                {onCreateListWithVenue && (
                  <div className="flex gap-1.5 pt-0.5">
                    <input
                      type="text"
                      maxLength={80}
                      value={newListTitle}
                      onChange={(e) => setNewListTitle(e.target.value)}
                      onKeyDown={async (e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const trimmed = newListTitle.trim();
                          if (!trimmed || listPromptBusy) return;
                          setListPromptBusy(true);
                          setListPromptMessage(null);
                          try {
                            const ok = await onCreateListWithVenue({
                              title: trimmed,
                              venueId: venue.id,
                              isPublic: false
                            });
                            if (ok !== false) {
                              setListPromptMessage(
                                `Created "${trimmed}" with ${venue.name}.`
                              );
                              setNewListTitle("");
                            }
                          } finally {
                            setListPromptBusy(false);
                          }
                        }
                      }}
                      placeholder="Or name a new private list..."
                      className="flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={listPromptBusy || !newListTitle.trim()}
                      onClick={async () => {
                        const trimmed = newListTitle.trim();
                        if (!trimmed || listPromptBusy) return;
                        setListPromptBusy(true);
                        setListPromptMessage(null);
                        try {
                          const ok = await onCreateListWithVenue({
                            title: trimmed,
                            venueId: venue.id,
                            isPublic: false
                          });
                          if (ok !== false) {
                            setListPromptMessage(
                              `Created "${trimmed}" with ${venue.name}.`
                            );
                            setNewListTitle("");
                          }
                        } finally {
                          setListPromptBusy(false);
                        }
                      }}
                      className="btn-press rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40"
                    >
                      Create &amp; Save
                    </button>
                  </div>
                )}

                {listPromptMessage && (
                  <p className="text-[11px] font-semibold text-matcha-ink">
                    {listPromptMessage}
                  </p>
                )}
              </div>
            )}
          </form>

          {/* Diner Reviews & Photos on this Restaurant */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                  Diner Reviews ({userReviews.length})
                </h3>
                {bench.reviewCount > 0 && bench.avgUserRating !== undefined && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink">
                    <span className="inline-flex items-center gap-1 font-bold text-honey-ink tabular">
                      <StarIcon className="w-3.5 h-3.5 text-honey" />
                      {bench.avgUserRating.toFixed(1)} avg
                    </span>
                    <span className="text-muted">
                      · {bench.reviewCount} review{bench.reviewCount === 1 ? "" : "s"}
                      {bench.photoReviewCount > 0
                        ? ` · ${bench.photoReviewCount} photo${bench.photoReviewCount === 1 ? "" : "s"}`
                        : ""}
                    </span>
                  </div>
                )}
              </div>
              {bench.userDelta !== 0 && (
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold border tabular ${
                    bench.userDelta > 0
                      ? "bg-matcha-soft text-matcha-ink border-matcha-border"
                      : "bg-rush-soft text-rush-ink border-rush-border"
                  }`}
                >
                  {bench.userDelta > 0 ? "+" : ""}
                  {bench.userDelta} Bench impact
                </span>
              )}
            </div>

            {userReviews.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-subtle px-3 py-3 text-xs text-muted">
                No diner reviews yet for {venue.name}. Be the first to rate it and attach a dish photo above!
              </p>
            ) : (
              <div className="space-y-2.5">
                {userReviews.map((rev) => {
                  const safePhoto =
                    rev.photoUrl &&
                    isSafeReviewPhotoUrl(rev.photoUrl, allowLocalConvex)
                      ? rev.photoUrl
                      : null;
                  return (
                    <article
                      key={rev.id}
                      className="rounded-xl border border-line bg-subtle p-3 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <CreatorAvatar handle={rev.authorHandle} size="sm" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-ink truncate">
                                {rev.authorName}
                              </span>
                              <span className="text-[11px] text-muted truncate">
                                {rev.authorHandle}
                              </span>
                              {rev.isMine && (
                                <span className="rounded-full bg-matcha-soft border border-matcha-border px-1.5 py-0.5 text-[9.5px] font-bold text-matcha-ink">
                                  You
                                </span>
                              )}
                              {rev.isLocal && (
                                <span className="rounded-full bg-honey-soft border border-honey-border px-1.5 py-0.5 text-[9.5px] font-bold text-honey-ink">
                                  Local preview
                                </span>
                              )}
                              {rev.wouldReturn && (
                                <span
                                  className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold ${
                                    rev.wouldReturn === "yes"
                                      ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                                      : rev.wouldReturn === "maybe"
                                        ? "bg-honey-soft border-honey-border text-honey-ink"
                                        : "bg-subtle border-line text-muted"
                                  }`}
                                >
                                  {rev.wouldReturn === "yes"
                                    ? "Would go again"
                                    : rev.wouldReturn === "maybe"
                                      ? "Maybe again"
                                      : "One-time visit"}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-muted">
                              {rev.triedAtLabel}
                            </span>
                          </div>
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 font-bold text-honey-ink tabular">
                          <StarIcon className="w-3 h-3 text-honey" />
                          {rev.rating}.0
                        </span>
                      </div>

                      {rev.comment && (
                        <p className="text-xs leading-relaxed text-ink">
                          &ldquo;{rev.comment}&rdquo;
                        </p>
                      )}

                      {rev.dishes && rev.dishes.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {rev.dishes.map((d) => (
                            <span
                              key={d}
                              className="rounded-md bg-honey-soft border border-honey-border px-1.5 py-0.5 text-[10px] font-semibold text-honey-ink"
                            >
                              🍽 {d}
                            </span>
                          ))}
                        </div>
                      )}

                      {safePhoto && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxPhoto({
                              url: safePhoto,
                              caption: rev.comment
                                ? `${rev.authorHandle} · ${rev.rating}★ — ${rev.comment}`
                                : `${rev.authorHandle} at ${venue.name}`
                            })
                          }
                          className="block w-full overflow-hidden rounded-lg border border-line bg-surface cursor-zoom-in"
                        >
                          <img
                            src={safePhoto}
                            alt={`Photo by ${rev.authorHandle} at ${venue.name}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-48 w-full object-cover transition duration-200 hover:scale-[1.02]"
                          />
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {similarVenues.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-2.5">
              <div>
                <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                  More Spots Like {venue.name}
                </h3>
                <p className="text-[11px] text-muted mt-0.5">
                  Similar cuisine, neighborhood, or trusted curators.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {similarVenues.map(({ venue: sim, reason }) => (
                  <button
                    key={sim.id}
                    type="button"
                    onClick={() => onSelectSimilarVenue?.(sim)}
                    className="btn-press text-left rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition space-y-1"
                  >
                    <div className="text-xs font-bold text-ink truncate">
                      {sim.name}
                    </div>
                    <div className="text-[10.5px] font-semibold text-matcha-ink truncate">
                      {reason}
                    </div>
                    <div className="text-[10px] text-muted truncate">
                      {sim.cuisine} · {sim.walk_min}m from ICC
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Direct Action Links */}
          <div className="grid grid-cols-2 gap-2">
            <a
              href={venue.urls.google_maps_exact}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl bg-ink px-3 py-3 text-xs font-semibold text-white hover:bg-ink-2"
            >
              Open in Google Maps
            </a>
            <a
              href={venue.urls.directions_from_here}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRecordIntent?.(venue.id, "directions")}
              className="btn-press flex items-center justify-center rounded-xl border border-line bg-surface px-3 py-3 text-xs font-semibold text-ink hover:border-ink"
            >
              Walk from Here
            </a>
            <a
              href={venue.urls.instagram_direct}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl border border-accent/25 bg-accent-soft px-3 py-3 text-xs font-semibold text-accent-ink hover:border-accent"
            >
              {venue.instagram_handle
                ? `IG @${venue.instagram_handle}`
                : "Open Instagram"}
            </a>
            <a
              href={venue.urls.tiktok_search}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl border border-line bg-surface px-3 py-3 text-xs font-semibold text-ink hover:border-ink"
            >
              TikTok Places
            </a>
          </div>

          {/* Cross-Platform Ratings, OpenStreetMap Live Info, Editorial Guides & Delivery/Ride */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Cross-Platform Ratings, Delivery &amp; Local Guides
              </h3>
              <span className="font-mono text-[10px] font-semibold text-muted">
                {integrationsLoading
                  ? "Checking Yelp, Zomato, OpenTable & OSM..."
                  : osmInfo
                    ? "OpenStreetMap Data"
                    : "Synced Deep-Links"}
              </span>
            </div>

            {/* 5-Platform Rating & Discovery Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <a
                href={
                  isSafeProviderUrl(yelpInfo?.url, ["yelp.com", "yelp.com.au"])
                    ? yelpInfo!.url
                    : venue.urls.yelp_search
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("yelp", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">Yelp AU</span>
                  {yelpInfo?.rating && (
                    <span className="rounded-full bg-honey-soft border border-honey-border px-1.5 py-0.5 text-[10px] font-bold text-honey-ink tabular">
                      {yelpInfo.rating.toFixed(1)}★
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  {yelpInfo?.reviewCount
                    ? `${yelpInfo.reviewCount.toLocaleString()} reviews${yelpInfo.price ? ` · ${yelpInfo.price}` : ""}`
                    : "Reviews & photos →"}
                </div>
              </a>

              <a
                href={openTableBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("opentable", venue)}
                className="rounded-xl border border-accent/25 bg-accent-soft/60 p-2.5 hover:border-accent transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-accent-ink">OpenTable</span>
                  {otInfo?.rating && (
                    <span className="rounded-full bg-surface border border-accent/25 px-1.5 py-0.5 text-[10px] font-bold text-accent-ink tabular">
                      {otInfo.rating.toFixed(1)}★
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-accent-ink/85 truncate">
                  Book {bookGuests}p · {bookDateTime.slice(11, 16)} →
                </div>
              </a>

              <a
                href={
                  isSafeProviderUrl(zomatoInfo?.url, ["zomato.com"])
                    ? zomatoInfo!.url
                    : venue.urls.zomato_search
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("zomato", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">Zomato</span>
                  {zomatoInfo?.rating ? (
                    <span className="rounded-full bg-matcha-soft border border-matcha-border px-1.5 py-0.5 text-[10px] font-bold text-matcha-ink tabular">
                      {zomatoInfo.rating.toFixed(1)}★
                    </span>
                  ) : (
                    <span className="rounded-full bg-surface border border-line px-1.5 py-0.5 text-[9px] font-semibold text-muted">
                      Archive
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  {zomatoInfo?.rating
                    ? `${zomatoInfo.reviewCount || "Rated"} votes`
                    : "Exited AU · global/archive"}
                </div>
              </a>

              <a
                href={
                  isSafeProviderUrl(fsqInfo?.url, ["foursquare.com"])
                    ? fsqInfo!.url
                    : venue.urls.foursquare_search
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("foursquare", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">Foursquare</span>
                  {fsqInfo?.rating && (
                    <span className="rounded-full bg-honey-soft border border-honey-border px-1.5 py-0.5 text-[10px] font-bold text-honey-ink tabular">
                      {fsqInfo.rating.toFixed(1)}/{fsqInfo.maxRating || 10}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  {fsqInfo?.tastes?.length
                    ? fsqInfo.tastes.slice(0, 2).join(", ")
                    : "City Guide & tips →"}
                </div>
              </a>

              <a
                href={
                  isSafeProviderUrl(taInfo?.url, [
                    "tripadvisor.com",
                    "tripadvisor.com.au"
                  ])
                    ? taInfo!.url
                    : venue.urls.tripadvisor_search
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("tripadvisor", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">TripAdvisor</span>
                  {taInfo?.rating && (
                    <span className="rounded-full bg-matcha-soft border border-matcha-border px-1.5 py-0.5 text-[10px] font-bold text-matcha-ink tabular">
                      {taInfo.rating.toFixed(1)}/5
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  {taInfo?.reviewCount
                    ? `${taInfo.reviewCount.toLocaleString()} reviews`
                    : "Traveler rankings →"}
                </div>
              </a>

              <a
                href={resyBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("resy", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">Resy</span>
                  <span className="rounded-full bg-surface border border-line px-1.5 py-0.5 text-[9px] font-semibold text-muted">
                    Tables
                  </span>
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  Check {bookGuests} seats →
                </div>
              </a>
            </div>

            {/* Live OpenStreetMap Overpass Amenity & Contact Bar */}
            {osmInfo && (
              <div className="rounded-xl border border-matcha-border bg-matcha-soft/50 px-3 py-2.5 space-y-1.5 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-matcha-ink">
                    OpenStreetMap Tag Info
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {isSafeHttpUrl(osmInfo.website) &&
                      osmInfo.website!.startsWith("https://") && (() => {
                        let hostLabel = "site";
                        try {
                          hostLabel = new URL(osmInfo.website!).hostname.replace(/^www\./, "");
                        } catch {
                          return null;
                        }
                        return (
                          <a
                            href={osmInfo.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onTrackIntegrationClick?.("website", venue)}
                            className="font-semibold text-ink underline hover:text-accent"
                          >
                            Website (OSM · {hostLabel})
                          </a>
                        );
                      })()}
                    {sanitizePhoneHref(osmInfo.phone) && (
                      <a
                        href={sanitizePhoneHref(osmInfo.phone)!}
                        onClick={() => onTrackIntegrationClick?.("phone", venue)}
                        className="font-semibold text-ink underline hover:text-accent"
                      >
                        {osmInfo.phone}
                      </a>
                    )}
                    {isSafeProviderUrl(osmInfo.osmUrl, ["openstreetmap.org"]) && (
                      <a
                        href={osmInfo.osmUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-muted underline hover:text-ink"
                      >
                        OSM Map
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {osmInfo.openingHours && (
                    <span className="rounded-full bg-surface border border-matcha-border px-2 py-0.5 text-[10px] font-medium text-ink">
                      Hours: {osmInfo.openingHours}
                    </span>
                  )}
                  {osmInfo.wheelchair && osmInfo.wheelchair !== "no" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Wheelchair: {osmInfo.wheelchair}
                    </span>
                  )}
                  {osmInfo.outdoorSeating === "yes" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Outdoor seating
                    </span>
                  )}
                  {osmInfo.takeaway && osmInfo.takeaway !== "no" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Takeaway
                    </span>
                  )}
                  {osmInfo.delivery && osmInfo.delivery !== "no" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Delivery
                    </span>
                  )}
                  {osmInfo.wifi && osmInfo.wifi !== "no" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Wi-Fi
                    </span>
                  )}
                  {(osmInfo.dietary || []).map((d) => (
                    <span
                      key={d}
                      className="rounded-full bg-surface border border-matcha-border px-2 py-0.5 text-[10px] font-semibold text-matcha-ink"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Editorial Guides + Global Rankings + Delivery & Ride Deep-Links */}
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-mono text-[10px] font-bold uppercase text-muted mr-0.5">
                  Guides:
                </span>
                <a
                  href={venue.urls.broadsheet_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("broadsheet", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Broadsheet
                </a>
                <a
                  href={venue.urls.goodfood_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("goodfood", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Good Food
                </a>
                <a
                  href={venue.urls.timeout_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("timeout", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Time Out
                </a>
                <a
                  href={venue.urls.concrete_playground_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("concrete_playground", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Concrete Playground
                </a>
                <a
                  href={venue.urls.gourmet_traveller_search || buildGourmetTravellerUrl(venue.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("gourmet_traveller", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Gourmet Traveller
                </a>
                <a
                  href={venue.urls.urban_list_search || buildUrbanListUrl(venue.name, venueCity)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("urban_list", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Urban List
                </a>
                <a
                  href={venue.urls.sitchu_search || buildSitchuUrl(venue.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("sitchu", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Sitchu
                </a>
                {(venue.cuisine === "Burgers & Casual" ||
                  (venue.editorial_refs || []).some(
                    (r) => r.slug === "worlds_best_burgers" || r.slug === "burgerdudes"
                  ) ||
                  /burger/i.test(`${venue.name} ${venue.tips}`)) && (
                  <>
                    <a
                      href={venue.urls.worlds_best_burgers_url || WORLDS_101_BEST_BURGERS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrackIntegrationClick?.("worlds_best_burgers", venue)}
                      className="rounded-full border border-honey-border bg-honey-soft px-2.5 py-1 font-semibold text-honey-ink hover:border-honey"
                    >
                      World&apos;s 101 Best Burgers
                    </a>
                    <a
                      href={venue.urls.burgerdudes_url || BURGERDUDES_BEST_BURGERS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrackIntegrationClick?.("burgerdudes", venue)}
                      className="rounded-full border border-honey-border bg-honey-soft px-2.5 py-1 font-semibold text-honey-ink hover:border-honey"
                    >
                      Burgerdudes
                    </a>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-mono text-[10px] font-bold uppercase text-muted mr-0.5">
                  Order / Ride:
                </span>
                <a
                  href={venue.urls.ubereats_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("ubereats", venue)}
                  className="rounded-full border border-matcha-border bg-matcha-soft px-2.5 py-1 font-semibold text-matcha-ink hover:border-matcha"
                >
                  Uber Eats AU
                </a>
                <a
                  href={venue.urls.doordash_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("doordash", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-semibold text-ink hover:border-ink"
                >
                  DoorDash AU
                </a>
                <a
                  href={venue.urls.uber_ride}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("uber_ride", venue)}
                  className="rounded-full border border-line bg-ink px-2.5 py-1 font-semibold text-white hover:bg-ink-2"
                >
                  Uber Ride Here
                </a>
                <a
                  href={venue.urls.apple_maps}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Apple Maps
                </a>
                <a
                  href={venue.urls.osm_map}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  OpenStreetMap
                </a>
              </div>
            </div>
          </div>

          {/* 1-Tap Crowd Verification */}
          {onVerifyVenue && (
            <div className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-card flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs">
                <strong className="text-ink">Still open &amp; accurate?</strong>
                <span className="block font-mono text-[10px] text-muted">
                  {verification
                    ? verification.status === "ok"
                      ? `Confirmed open by you (${verification.at})`
                      : `Issue flagged (${verification.at})`
                    : "1-tap crowd check"}
                </span>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onVerifyVenue(venue.id, "ok")}
                  className={`btn-press rounded-full px-3 py-1.5 text-xs font-semibold border ${
                    verification?.status === "ok"
                      ? "bg-matcha text-white border-matcha"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  Confirm Open
                </button>
                <button
                  type="button"
                  onClick={() => onVerifyVenue(venue.id, "flag")}
                  className={`btn-press rounded-full px-3 py-1.5 text-xs font-semibold border ${
                    verification?.status === "flag"
                      ? "bg-ink text-white border-ink"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  Flag Issue
                </button>
              </div>
            </div>
          )}

          {/* Verified Shop Offers & Coupons */}
          {venue.ownerOffers && venue.ownerOffers.length > 0 && (
            <div className="rounded-2xl border-[1.5px] border-honey bg-surface p-4 shadow-card space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-honey-ink">
                  Verified Shop Offers &amp; Coupons ({venue.ownerOffers.length})
                </span>
                {userCoords && (
                  <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-mono text-[10px] font-bold text-ink tabular">
                    {formatOfferDistance(
                      haversineMeters(
                        userCoords.lat,
                        userCoords.lng,
                        venue.lat,
                        venue.lng
                      ) / 1000
                    )}{" "}
                    from you
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {venue.ownerOffers.map((offer) => {
                  const distKm = userCoords
                    ? haversineMeters(
                        userCoords.lat,
                        userCoords.lng,
                        offer.lat,
                        offer.lng
                      ) / 1000
                    : null;
                  const withinZone =
                    distKm !== null && distKm <= offer.radiusKm;
                  const isHighlighted = highlightedOfferId === offer.id;
                  const isLoyalty =
                    offer.qualifierType === "meal_count" ||
                    offer.qualifierType === "spend_threshold";
                  const ruleSummary = formatOfferRuleSummary(offer);
                  return (
                    <div
                      key={offer.id}
                      className={`rounded-xl border p-3 space-y-2 ${
                        isHighlighted
                          ? "border-honey bg-honey-soft/50 ring-2 ring-honey/40"
                          : "border-honey-border bg-subtle/40"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
                        <span className="rounded-full bg-honey-soft border border-honey-border px-2.5 py-0.5 font-bold text-honey-ink">
                          {isLoyalty ? ruleSummary : offer.badgeLabel || ruleSummary}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {withinZone && (
                            <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 font-bold text-matcha-ink">
                              Inside {offer.radiusKm} km offer zone
                            </span>
                          )}
                          {offer.isLocalPreview && (
                            <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 font-bold text-accent-ink">
                              Local Preview
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-sm font-bold text-ink">
                        {offer.title}
                      </div>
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
                        onClick={() => {
                          onCopyOfferCode?.(offer);
                          setCopiedOfferId(offer.id);
                          window.setTimeout(() => {
                            setCopiedOfferId((prev) =>
                              prev === offer.id ? null : prev
                            );
                          }, 2200);
                        }}
                        className="btn-press w-full rounded-xl border border-honey-border bg-honey-soft px-3 py-2 flex items-center justify-between gap-2 text-left hover:border-honey"
                      >
                        <div>
                          <span className="block font-mono text-[9.5px] font-bold uppercase tracking-wider text-honey-ink">
                            Tap to Copy Code
                          </span>
                          <span className="font-mono text-sm font-extrabold tracking-wider text-ink">
                            {offer.couponCode}
                          </span>
                        </div>
                        <span className="rounded-lg bg-surface border border-honey-border px-2.5 py-1 text-[11px] font-bold text-honey-ink">
                          {copiedOfferId === offer.id ? "Copied ✓" : "Copy Code"}
                        </span>
                      </button>
                      {offer.expiresAt && (
                        <p className="text-[10.5px] font-mono text-muted">
                          Valid until{" "}
                          {new Date(offer.expiresAt).toLocaleDateString(
                            "en-AU",
                            {
                              month: "short",
                              day: "numeric"
                            }
                          )}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {!venue.deal && (
                <button
                  type="button"
                  onClick={() => onHostMeetupAtVenue(venue)}
                  className="btn-press inline-flex items-center rounded-xl border border-line bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
                >
                  Host Group Table
                </button>
              )}
            </div>
          )}

          {/* Deal Card */}
          {venue.deal && (
            <div className="rounded-2xl border-[1.5px] border-matcha bg-surface p-4 shadow-card space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-matcha-ink">
                  {venue.deal.badge}
                </span>
                <span className="rounded-full bg-matcha-soft px-2 py-0.5 text-[10px] font-bold text-matcha-ink border border-matcha-border">
                  Partner Verified
                </span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                {venue.deal.detail}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {venue.deal.platforms.map((platform) => {
                  const res = getDealReferralUrl(
                    platform,
                    venue.name,
                    venue.deal?.platform_urls?.[platform] || venue.deal?.url,
                    platform === "first_table"
                      ? referralOverrides.ft
                      : referralOverrides.ec,
                    venueCity
                  );
                  const safeDealHref = isSafeHttpUrl(res.url) ? res.url : undefined;
                  return safeDealHref ? (
                    <a
                      key={platform}
                      href={safeDealHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onRecordIntent?.(venue.id, "deal")}
                      className={`btn-press inline-flex items-center rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                        platform === "first_table"
                          ? "bg-matcha text-white hover:bg-matcha-hover"
                          : "bg-matcha-soft text-matcha-ink border-[1.5px] border-matcha"
                      }`}
                    >
                      {platform === "first_table"
                        ? res.isReferralActive
                          ? `First Table · ${HOST_REFERRAL_LABEL}`
                          : `Book on First Table ${cityCfg.name}`
                        : res.isReferralActive
                          ? `EatClub · ${HOST_REFERRAL_LABEL}`
                          : "View Deal on EatClub"}
                    </a>
                  ) : null;
                })}
                <button
                  type="button"
                  onClick={() => onHostMeetupAtVenue(venue)}
                  className="btn-press inline-flex items-center rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink"
                >
                  Host Group Table
                </button>
              </div>
            </div>
          )}

          {/* Auto-pulled Videos + Embedder */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Food Reviews, TikToks &amp; Reels
              </h3>
              <span className="font-mono text-[11px] font-bold text-accent tabular">
                {autoLoading
                  ? "Pulling live videos..."
                  : `${totalOnPlatformVideos} playable`}
              </span>
            </div>

            {venue.tiktok_buzz && (
              <p className="text-xs text-muted leading-relaxed">
                {venue.tiktok_buzz}
              </p>
            )}

            {(() => {
              const safeYt = venue.youtube_videos.filter((v) =>
                isSafeEmbedUrl(v.embedUrl)
              );
              const safeTt = venue.tiktok_videos.filter((v) =>
                isSafeEmbedUrl(v.embedUrl)
              );
              const safeIg = venue.instagram_reels.filter((r) =>
                isSafeEmbedUrl(r.embedUrl)
              );
              const totalSafe = safeYt.length + safeTt.length + safeIg.length;
              const showTt = mediaFilter === "all" || mediaFilter === "tiktok";
              const showIg =
                mediaFilter === "all" || mediaFilter === "instagram";
              const showYt = mediaFilter === "all" || mediaFilter === "youtube";

              const filterPills: Array<{
                id: "all" | "tiktok" | "instagram" | "youtube";
                label: string;
              }> = [
                { id: "all", label: `All (${totalSafe})` },
                ...(safeTt.length > 0
                  ? [{ id: "tiktok" as const, label: `TikTok (${safeTt.length})` }]
                  : []),
                ...(safeIg.length > 0
                  ? [
                      {
                        id: "instagram" as const,
                        label: `Instagram (${safeIg.length})`
                      }
                    ]
                  : []),
                ...(safeYt.length > 0
                  ? [{ id: "youtube" as const, label: `YouTube (${safeYt.length})` }]
                  : [])
              ];

              return (
                <>
                  {totalSafe > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {filterPills.map((pill) => {
                        const active = mediaFilter === pill.id;
                        return (
                          <button
                            key={pill.id}
                            type="button"
                            onClick={() => setMediaFilter(pill.id)}
                            className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                              active
                                ? "bg-ink text-white"
                                : "border border-line bg-subtle text-muted hover:text-ink"
                            }`}
                          >
                            {pill.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {showTt && safeTt.length > 0 && (
                    <div className="space-y-3">
                      {safeTt.map((v) => {
                        const safePostUrl = isSafeHttpUrl(v.url)
                          ? v.url
                          : undefined;
                        return (
                          <div
                            key={v.videoId}
                            className="overflow-hidden rounded-xl border border-line bg-ink"
                          >
                            <iframe
                              src={v.embedUrl}
                              title={v.caption || `${venue.name} TikTok review`}
                              loading="lazy"
                              sandbox="allow-scripts allow-same-origin allow-presentation"
                              referrerPolicy="no-referrer"
                              className="w-full h-[500px]"
                              allow="encrypted-media; picture-in-picture"
                            />
                            <div className="bg-surface px-3 py-2 flex items-center justify-between gap-2 text-[11px] border-t border-line">
                              <span className="inline-flex items-center gap-1.5 font-medium text-ink truncate">
                                <span className="rounded bg-ink/10 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-ink shrink-0">
                                  TikTok
                                </span>
                                <span className="truncate">
                                  {v.caption || `${venue.name} on TikTok`}
                                </span>
                              </span>
                              {safePostUrl ? (
                                <a
                                  href={safePostUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-accent font-semibold hover:underline shrink-0"
                                >
                                  {v.author || "@tiktok"} ↗
                                </a>
                              ) : (
                                <span className="text-muted shrink-0">
                                  {v.author || "@tiktok"}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {showIg && safeIg.length > 0 && (
                    <div className="space-y-3">
                      {safeIg.map((r) => {
                        const safeReelUrl = isSafeHttpUrl(r.url)
                          ? r.url
                          : undefined;
                        const isPost =
                          r.kind === "post" || r.embedUrl.includes("/p/");
                        return (
                          <div
                            key={r.shortcode}
                            className="overflow-hidden rounded-xl border border-line bg-surface"
                          >
                            <iframe
                              src={r.embedUrl}
                              title={
                                r.caption ||
                                `${venue.name} Instagram ${isPost ? "Post" : "Reel"}`
                              }
                              loading="lazy"
                              sandbox="allow-scripts allow-same-origin allow-presentation"
                              referrerPolicy="no-referrer"
                              className="w-full h-[480px]"
                            />
                            <div className="bg-surface px-3 py-2 flex items-center justify-between gap-2 text-[11px] border-t border-line">
                              <span className="inline-flex items-center gap-1.5 font-medium text-ink truncate">
                                <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-accent-ink shrink-0">
                                  {isPost ? "IG Post" : "IG Reel"}
                                </span>
                                <span className="truncate">
                                  {r.caption ||
                                    `${venue.name} ${isPost ? "Post" : "Reel"}`}
                                </span>
                              </span>
                              {safeReelUrl ? (
                                <a
                                  href={safeReelUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-accent font-semibold hover:underline shrink-0"
                                >
                                  {r.author || "Instagram"} ↗
                                </a>
                              ) : (
                                <span className="text-muted shrink-0">
                                  {r.author || "Instagram"}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {showYt && safeYt.length > 0 && (
                    <div className="space-y-3">
                      {safeYt.map((v) => {
                        const isShort = Boolean(
                          v.isShort ||
                            v.url.includes("/shorts/") ||
                            /#shorts?\b/i.test(v.title)
                        );
                        return (
                          <div
                            key={v.videoId}
                            className="overflow-hidden rounded-xl border border-line bg-ink"
                          >
                            <div
                              className={
                                isShort
                                  ? "bg-black flex justify-center py-2"
                                  : "bg-black"
                              }
                            >
                              <iframe
                                src={v.embedUrl}
                                title={v.title}
                                loading="lazy"
                                sandbox="allow-scripts allow-same-origin allow-presentation"
                                referrerPolicy="strict-origin-when-cross-origin"
                                className={
                                  isShort
                                    ? "w-full max-w-[300px] aspect-[9/16] rounded-lg"
                                    : "w-full aspect-video"
                                }
                                allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                              />
                            </div>
                            <div className="bg-surface px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-ink truncate">
                                <span
                                  className={
                                    isShort
                                      ? "shrink-0 rounded-full bg-accent-soft border border-accent/25 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-accent-ink"
                                      : "rounded bg-ink/10 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-ink shrink-0"
                                  }
                                >
                                  {isShort ? "YT Short" : "YouTube"}
                                </span>
                                <span className="truncate">{v.title}</span>
                              </span>
                              <span className="text-muted shrink-0">
                                {v.author}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}

            <form onSubmit={handleEmbedSubmit} className="space-y-2 pt-1">
              <label className="block text-[11px] font-semibold text-ink">
                Add a TikTok, Instagram Reel / Post, or YouTube Short for{" "}
                {venue.name}
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={socialUrl}
                  onChange={(e) => setSocialUrl(e.target.value)}
                  placeholder="https://youtube.com/shorts/... or tiktok.com/... or instagram.com/reel/..."
                  className="flex-1 min-w-0 rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={embedding}
                  className="btn-press rounded-xl bg-ink px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
                >
                  {embedding ? "..." : "Embed"}
                </button>
              </div>
              {embedMessage && (
                <p className="text-[11px] font-semibold text-accent-ink">
                  {embedMessage}
                </p>
              )}
            </form>
          </div>

          {/* What to Order + Watch Out */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
              Local Consensus &amp; What to Order
            </h3>
            <p className="text-sm leading-relaxed text-ink">{venue.tips}</p>
            {venue.pros.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {venue.pros.map((pro) => (
                  <span
                    key={pro}
                    className="rounded-full bg-subtle border border-line px-2.5 py-1 text-xs font-medium text-ink"
                  >
                    + {pro}
                  </span>
                ))}
              </div>
            )}
            {venue.watch_out && (
              <p className="rounded-xl bg-honey-soft border border-honey-border px-3 py-2 text-xs text-honey-ink">
                <strong className="font-semibold">Watch out:</strong>{" "}
                {venue.watch_out}
              </p>
            )}
          </div>

          {(() => {
            const safeEditorialRefs = (venue.editorial_refs || []).filter((ref) =>
              isSafeEditorialUrl(ref.url)
            );
            if (safeEditorialRefs.length === 0) return null;
            return (
              <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                    Press, Guides &amp; Global Rankings ({safeEditorialRefs.length})
                  </h3>
                  <span className="font-mono text-[10px] font-semibold text-muted">
                    Verified Outlets
                  </span>
                </div>
                <div className="space-y-2">
                  {safeEditorialRefs.map((ref, idx) => (
                    <a
                      key={`${ref.slug}-${ref.url}-${idx}`}
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrackIntegrationClick?.(ref.slug, venue)}
                      className="block rounded-xl border border-line bg-subtle p-3 hover:border-ink transition"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                              ref.kind === "ranking"
                                ? "bg-honey-soft border-honey-border text-honey-ink"
                                : ref.kind === "hat"
                                  ? "bg-ink border-ink text-white"
                                  : "bg-surface border-line text-ink"
                            }`}
                          >
                            {ref.badge}
                          </span>
                          <span className="text-[11px] font-semibold text-muted">
                            {ref.outlet}
                          </span>
                        </div>
                        <span className="text-[10.5px] font-semibold text-accent">
                          Read ↗
                        </span>
                      </div>
                      <div className="mt-1.5 text-xs font-semibold text-ink leading-snug">
                        {ref.title}
                      </div>
                      {ref.quote && (
                        <p className="mt-1 text-[11px] text-muted leading-relaxed">
                          &ldquo;{ref.quote}&rdquo;
                        </p>
                      )}
                    </a>
                  ))}
                </div>
              </div>
            );
          })()}

          {mergedReviews.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Best Verified Reviews ({mergedReviews.length})
              </h3>
              <div className="space-y-2.5">
                {mergedReviews.map((rev, i) => (
                  <blockquote
                    key={`${rev.source}-${rev.author}-${i}`}
                    className="rounded-xl bg-subtle border border-line p-3 text-xs leading-relaxed text-ink"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold">
                        {rev.author}{" "}
                        <span className="font-normal text-muted">
                          · {rev.source.toUpperCase()}
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        {rev.rating && (
                          <span className="inline-flex items-center gap-0.5 font-bold text-honey-ink tabular">
                            <StarIcon className="w-3 h-3 text-honey" />
                            {rev.rating.toFixed(1)}
                          </span>
                        )}
                        {isSafeHttpUrl(rev.url) && (
                          <a
                            href={rev.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-semibold text-accent underline"
                          >
                            source
                          </a>
                        )}
                      </div>
                    </div>
                    <p className="text-muted">&ldquo;{rev.snippet}&rdquo;</p>
                  </blockquote>
                ))}
              </div>
            </div>
          )}

          {(() => {
            const seenHandles = new Set<string>();
            const recommenders: Array<{
              handle: string;
              platform: "x" | "tiktok" | "instagram";
              url?: string;
            }> = [];
            for (const h of venue.handles) {
              const key = h.handle.toLowerCase();
              if (!seenHandles.has(key)) {
                seenHandles.add(key);
                const detectedPlatform = h.url ? parseSocialUrl(h.url)?.platform : undefined;
                const plat: "x" | "tiktok" | "instagram" =
                  detectedPlatform === "tiktok" ||
                  detectedPlatform === "instagram" ||
                  detectedPlatform === "x"
                    ? detectedPlatform
                    : "x";
                const validUrl =
                  plat === "x"
                    ? (toSafeXCitationUrl(h.handle, h.url) ?? undefined)
                    : detectedPlatform === plat && isSafeHttpUrl(h.url)
                      ? h.url
                      : undefined;
                recommenders.push({ handle: h.handle, platform: plat, url: validUrl });
              }
            }
            for (const c of venue.creators) {
              const key = c.handle.toLowerCase();
              if (!seenHandles.has(key)) {
                seenHandles.add(key);
                const validUrl =
                  c.platform === "x"
                    ? (toSafeXCitationUrl(c.handle, c.url) ?? undefined)
                    : isSafeHttpUrl(c.url)
                      ? c.url
                      : undefined;
                recommenders.push({
                  handle: c.handle,
                  platform: c.platform,
                  url: validUrl
                });
              }
            }
            if (recommenders.length === 0) return null;
            return (
              <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
                <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                  Recommended By ({recommenders.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  {recommenders.map((h) => (
                    <div
                      key={h.handle}
                      className="inline-flex items-center gap-2 rounded-full border border-line bg-subtle pl-1.5 pr-3 py-1 text-xs"
                    >
                      <CreatorAvatar
                        handle={h.handle}
                        platform={h.platform}
                        size="sm"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onFilterByCreator(h.handle);
                          onClose();
                        }}
                        className="font-semibold text-ink hover:text-accent"
                      >
                        {h.handle}
                      </button>
                      {(() => {
                        const citationUrl =
                          h.platform === "x"
                            ? toSafeXCitationUrl(h.handle, h.url)
                            : isSafeHttpUrl(h.url)
                              ? h.url
                              : undefined;
                        if (!citationUrl) return null;
                        return (
                          <a
                            href={citationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-accent underline"
                          >
                            {citationUrl.includes("/status/")
                              ? "post"
                              : h.platform === "tiktok"
                                ? "tiktok"
                                : "profile"}
                          </a>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {!venue.deal && (
            <button
              type="button"
              onClick={() => onHostMeetupAtVenue(venue)}
              className="btn-press w-full rounded-xl border border-ink bg-surface py-3 text-xs font-semibold text-ink hover:bg-ink hover:text-white"
            >
              {venueCity === "melbourne"
                ? `Host a Group Table Meetup at ${venue.name}`
                : `Host a NeurIPS Table Meetup at ${venue.name}`}
            </button>
          )}

          {onReportVenueFeedback && (
            <button
              type="button"
              onClick={() => onReportVenueFeedback(venue)}
              className="btn-press w-full rounded-xl border border-line bg-subtle py-2.5 text-xs font-semibold text-muted hover:border-ink hover:text-ink"
            >
              Wrong hours, closed, or spot tip? Send feedback -&gt; PR
            </button>
          )}
          {onClaimThisVenue &&
            venue.tier !== "hq" &&
            venue.tier !== "precinct" && (
              <button
                type="button"
                onClick={() => onClaimThisVenue(venue)}
                className="w-full rounded-xl border border-dashed border-line bg-subtle/70 px-4 py-2.5 text-[11.5px] font-semibold text-muted hover:border-ink hover:text-ink transition"
              >
                Own or manage {venue.name}? Claim listing, update details &amp; post an offer →
              </button>
            )}
        </div>

        {/* Sticky Mobile Bottom Action Bar */}
        <div className="sm:hidden sticky bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] grid grid-cols-3 gap-2">
          {isSafeHttpUrl(venue.urls.directions_from_here) && (
            <a
              href={venue.urls.directions_from_here}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRecordIntent?.(venue.id, "directions")}
              className="btn-press flex items-center justify-center rounded-xl bg-ink py-2.5 text-xs font-bold text-white"
            >
              Walk There
            </a>
          )}
          {isSafeHttpUrl(venue.urls.instagram_direct) && (
            <a
              href={venue.urls.instagram_direct}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl bg-accent-soft py-2.5 text-xs font-bold text-accent-ink border border-accent/25"
            >
              Instagram
            </a>
          )}
          <button
            type="button"
            onClick={() => onToggleSave(venue.id)}
            className={`btn-press rounded-xl py-2.5 text-xs font-bold border ${
              saved
                ? "bg-accent text-white border-accent"
                : "bg-subtle text-ink border-line"
            }`}
          >
            {saved ? "Saved" : "Save Spot"}
          </button>
        </div>
        </div>
        )}
      </ModalShell>

      <ModalShell
        open={Boolean(lightboxPhoto)}
        onClose={() => setLightboxPhoto(null)}
        ariaLabel="Enlarged venue photo"
        backdropAriaLabel="Close photo preview"
        layer="lightbox"
        placement="center"
        backdropClassName="bg-ink/85 dark:bg-black/85 sm:backdrop-blur-sm"
        closeOnEscape={false}
        adjustForKeyboard={false}
      >
        {({ handleClose }) =>
          lightboxPhoto ? (
            <div className="anim-modal-fade relative z-10 max-w-2xl w-full rounded-2xl overflow-hidden bg-surface border border-line shadow-float">
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close photo preview"
                className="absolute right-3 top-3 z-10 h-10 w-10 cursor-pointer touch-manipulation rounded-full bg-ink/80 text-white font-bold flex items-center justify-center hover:bg-ink"
              >
                ×
              </button>
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.caption}
                referrerPolicy="no-referrer"
                className="max-h-[75dvh] w-full object-contain bg-ink"
              />
              <div className="px-4 py-2.5 text-xs text-ink bg-surface border-t border-line">
                {lightboxPhoto.caption}
              </div>
            </div>
          ) : null
        }
      </ModalShell>
    </>
  );
}
