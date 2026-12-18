"use client";

import { ApprovedMentions } from "./ApprovedMentions";
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
  advanceYmdOneDay,
  downloadBookingIcs,
  format24hToLabel,
  getUpcomingCityBookingIso,
  normalizeBookingDateTime,
  parseZonedDateTimeToMs,
  resolveVenueBooking
} from "@/lib/bookings";
import { OfferLoyaltyTracker } from "./ShopOffersSection";
import { computeBench } from "@/lib/bench";
import { BenchBadge } from "./BenchBadge";
import {
  buildSharedMealUrl,
  detectNearbyVenue,
  formatWaitTierLabel,
  haversineMeters,
  sanitizeCompanionsClient,
  sanitizeDishesClient
} from "@/lib/visits";
import { checkCalendarConflict, type CalendarBusyEvent } from "@/lib/ics";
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
  sanitizePhoneHref,
  toSafeXCitationUrl
} from "@/lib/url-safety";
import { resolveVenueRecommenders } from "@/lib/creator-avatars";
import { blurActiveElement } from "@/lib/modal-lock";
import { useBottomSheetDrag } from "@/hooks/useBottomSheetDrag";
import {
  CameraIcon,
  CuisineIcon,
  HeartIcon,
  StarIcon
} from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";
import { ModalShell } from "./ModalShell";
import { VenueMenu } from "./VenueMenu";
import { VenuePhotoGalleries } from "./VenuePhotoGalleries";
import { venuePhotos } from "@/lib/venue-photos";
import { VenueCorrection } from "./VenueCorrection";
import { pilotEnabled } from "@/lib/pilots";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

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

function formatBookingDayLabel(
  dateYmd: string,
  time24: string,
  timeZone: string,
  now: Date = new Date()
): string {
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
    const toYmd = (dt: Date) => {
      const parts = fmt.formatToParts(dt);
      const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
      return `${get("year")}-${get("month")}-${get("day")}`;
    };
    const todayYmd = toYmd(now);
    const tomorrowYmd = advanceYmdOneDay(todayYmd);
    if (dateYmd === todayYmd) {
      return time24 >= "16:00" ? "Tonight" : "Today";
    }
    if (dateYmd === tomorrowYmd) {
      return "Tomorrow";
    }
    const parsed = new Date(`${dateYmd}T12:00:00Z`);
    if (Number.isFinite(parsed.getTime())) {
      return new Intl.DateTimeFormat("en-AU", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC"
      }).format(parsed);
    }
  } catch {
    // Fallback below
  }
  return "Tonight";
}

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
  nowDate?: Date;
  distanceLabel?: string;
  walkMinutes?: number;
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
  onRedeemOfferReward,
  nowDate,
  distanceLabel,
  walkMinutes
}: VenueSheetProps) {
  const [fallbackNow] = useState<Date>(() => nowDate ?? new Date());
  const effectiveNow = nowDate ?? fallbackNow;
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
  const [embedIsError, setEmbedIsError] = useState(false);
  const socialEmbedInputId = useId();
  const defaultBookingDateTimeLocal = getUpcomingCityBookingIso(
    effectiveNow,
    venue?.city
  );
  const userEditedBookingRef = useRef(false);
  const lastBookingVenueKeyRef = useRef(
    `${venue?.id ?? ""}::${venue?.city ?? ""}`
  );
  const [bookDateTime, setBookDateTime] = useState(
    defaultBookingDateTimeLocal
  );
  const [bookTimeEdited, setBookTimeEdited] = useState(false);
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
  const [listPickerDockOpen, setListPickerDockOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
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
  const [benchExpanded, setBenchExpanded] = useState(false);
  const [sheetScrolled, setSheetScrolled] = useState(false);
  const [sheetTab, setSheetTab] = useState<"overview" | "reviews" | "creators">(
    focusReview ? "reviews" : "overview"
  );
  const [scrollToReviewTick, setScrollToReviewTick] = useState(0);
  const [scrollToBookingTick, setScrollToBookingTick] = useState(0);
  const [scrollToCreatorsTick, setScrollToCreatorsTick] = useState(0);
  const [copyLiveMsg, setCopyLiveMsg] = useState("");
  const [highlightedCreatorHandle, setHighlightedCreatorHandle] = useState<string | null>(null);
  const [allowLocalConvex, setAllowLocalConvex] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const bookingCardRef = useRef<HTMLDivElement | null>(null);
  const [sheetEl, setSheetEl] = useState<HTMLDivElement | null>(null);
  const setSheetCardRef = useCallback((el: HTMLDivElement | null) => {
    sheetRef.current = el;
    setSheetEl(el);
  }, []);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [dragHandleEl, setDragHandleEl] = useState<HTMLDivElement | null>(null);
  const [headerDragEl, setHeaderDragEl] = useState<HTMLDivElement | null>(null);
  const [heroDragEl, setHeroDragEl] = useState<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const starRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const reviewFormRef = useRef<HTMLFormElement | null>(null);
  const reviewTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const listPromptRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollToReviewRef = useRef(false);
  const pendingScrollToBookingRef = useRef(false);
  const pendingScrollToCreatorsRef = useRef(false);
  const pendingScrollToCreatorHandleRef = useRef<string | null>(null);
  const activeVenueIdRef = useRef<string | null>(venue?.id ?? null);
  const isMountedRef = useRef(true);
  const gpsInFlightRef = useRef(false);
  const reviewInFlightRef = useRef(false);
  const listInFlightRef = useRef(false);
  const gpsReqSeqRef = useRef(0);
  const reviewOpSeqRef = useRef(0);
  const listOpSeqRef = useRef(0);
  const dirtyDraftRef = useRef(false);
  const lastSyncedVenueIdRef = useRef<string | null>(null);
  const reviewDraftRef = useRef({
    triedRating,
    triedNote,
    photoFile,
    clearExistingPhoto,
    wouldReturn,
    companions,
    dishes,
    dishInput,
    waitTier,
    logNewVisit,
    triedEntry
  });
  const onCloseRef = useRef(onClose);
  const onAttachMediaRef = useRef(onAttachMedia);
  const embedReqSeqRef = useRef(0);
  const embedAbortRef = useRef<AbortController | null>(null);
  const shareInviteTimerRef = useRef<number | null>(null);
  const shareCopiedTimerRef = useRef<number | null>(null);
  const copiedOfferTimerRef = useRef<number | null>(null);
  const copyLiveTimerRef = useRef<number | null>(null);
  const reviewScrollTimerRef = useRef<number | null>(null);
  const reviewScrollRafRef = useRef<number | null>(null);

  useEffect(() => {
    activeVenueIdRef.current = venue?.id ?? null;
  }, [venue?.id]);

  useEffect(() => {
    reviewDraftRef.current = {
      triedRating,
      triedNote,
      photoFile,
      clearExistingPhoto,
      wouldReturn,
      companions,
      dishes,
      dishInput,
      waitTier,
      logNewVisit,
      triedEntry
    };
  }, [
    triedRating,
    triedNote,
    photoFile,
    clearExistingPhoto,
    wouldReturn,
    companions,
    dishes,
    dishInput,
    waitTier,
    logNewVisit,
    triedEntry
  ]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    onAttachMediaRef.current = onAttachMedia;
  }, [onAttachMedia]);

  const clearAllSheetTimers = () => {
    if (shareInviteTimerRef.current !== null) {
      window.clearTimeout(shareInviteTimerRef.current);
      shareInviteTimerRef.current = null;
    }
    if (shareCopiedTimerRef.current !== null) {
      window.clearTimeout(shareCopiedTimerRef.current);
      shareCopiedTimerRef.current = null;
    }
    if (copiedOfferTimerRef.current !== null) {
      window.clearTimeout(copiedOfferTimerRef.current);
      copiedOfferTimerRef.current = null;
    }
    if (copyLiveTimerRef.current !== null) {
      window.clearTimeout(copyLiveTimerRef.current);
      copyLiveTimerRef.current = null;
    }
    if (reviewScrollTimerRef.current !== null) {
      window.clearTimeout(reviewScrollTimerRef.current);
      reviewScrollTimerRef.current = null;
    }
    if (reviewScrollRafRef.current !== null) {
      window.cancelAnimationFrame(reviewScrollRafRef.current);
      reviewScrollRafRef.current = null;
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      gpsInFlightRef.current = false;
      reviewInFlightRef.current = false;
      listInFlightRef.current = false;
      gpsReqSeqRef.current += 1;
      reviewOpSeqRef.current += 1;
      listOpSeqRef.current += 1;
      embedReqSeqRef.current += 1;
      embedAbortRef.current?.abort();
      embedAbortRef.current = null;
      clearAllSheetTimers();
    };
  }, []);

  useEffect(() => {
    const venueKey = `${venue?.id ?? ""}::${venue?.city ?? ""}`;
    if (lastBookingVenueKeyRef.current !== venueKey) {
      lastBookingVenueKeyRef.current = venueKey;
      userEditedBookingRef.current = false;
      setBookTimeEdited(false);
    }
    if (!userEditedBookingRef.current) {
      setBookDateTime(defaultBookingDateTimeLocal);
      setBookTimeEdited(false);
    }
  }, [venue?.id, venue?.city, defaultBookingDateTimeLocal]);

  useEffect(() => {
    gpsInFlightRef.current = false;
    reviewInFlightRef.current = false;
    listInFlightRef.current = false;
    gpsReqSeqRef.current += 1;
    reviewOpSeqRef.current += 1;
    listOpSeqRef.current += 1;
    embedReqSeqRef.current += 1;
    embedAbortRef.current?.abort();
    embedAbortRef.current = null;
    dirtyDraftRef.current = false;
    clearAllSheetTimers();
    setScrubHour(null);
    setCopiedOfferId(null);
    setCopyLiveMsg("");
    setMediaFilter("all");
    setEmbedMessage(null);
    setEmbedIsError(false);
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    setClearExistingPhoto(false);
    setReviewError(null);
    setLightboxPhoto(null);
    setCompanionInput("");
    setDishInput("");
    setLogNewVisit(false);
    setShareInviteCopied(false);
    setShareCopied(false);
    setGpsStatus(null);
    setShowListPrompt(false);
    setListPickerDockOpen(false);
    setBookTimeEdited(false);
    pendingScrollToReviewRef.current = false;
    pendingScrollToBookingRef.current = false;
    pendingScrollToCreatorsRef.current = false;
    pendingScrollToCreatorHandleRef.current = null;
    setHighlightedCreatorHandle(null);
    setNewListTitle("");
    setListPromptMessage(null);
    setBenchExpanded(false);
    setSheetScrolled(false);
    setSheetTab(focusReview ? "reviews" : "overview");
    setEmbedding(false);
    setReviewBusy(false);
    setGpsChecking(false);
    if (photoInputRef.current) photoInputRef.current.value = "";
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [venue?.id]);

  useEffect(() => {
    if (sheetTab !== "reviews" || !pendingScrollToReviewRef.current) return;
    pendingScrollToReviewRef.current = false;
    const behavior: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth";
    reviewFormRef.current?.scrollIntoView({
      behavior,
      block: "center"
    });
    reviewTextareaRef.current?.focus({ preventScroll: true });

    if (reviewScrollRafRef.current !== null) {
      window.cancelAnimationFrame(reviewScrollRafRef.current);
      reviewScrollRafRef.current = null;
    }
    if (reviewScrollTimerRef.current !== null) {
      window.clearTimeout(reviewScrollTimerRef.current);
      reviewScrollTimerRef.current = null;
    }

    reviewScrollRafRef.current = window.requestAnimationFrame(() => {
      reviewScrollRafRef.current = null;
      reviewScrollTimerRef.current = window.setTimeout(() => {
        reviewScrollTimerRef.current = null;
        if (!isMountedRef.current) return;
        reviewFormRef.current?.scrollIntoView({
          behavior,
          block: "center"
        });
      }, 280);
    });

    return () => {
      if (reviewScrollRafRef.current !== null) {
        window.cancelAnimationFrame(reviewScrollRafRef.current);
        reviewScrollRafRef.current = null;
      }
      if (reviewScrollTimerRef.current !== null) {
        window.clearTimeout(reviewScrollTimerRef.current);
        reviewScrollTimerRef.current = null;
      }
    };
  }, [sheetTab, scrollToReviewTick]);

  useEffect(() => {
    if (sheetTab !== "overview" || !pendingScrollToBookingRef.current) return;
    pendingScrollToBookingRef.current = false;
    const rafId = window.requestAnimationFrame(() => {
      if (!isMountedRef.current) return;
      bookingCardRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "center"
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [sheetTab, scrollToBookingTick]);

  useEffect(() => {
    if (sheetTab !== "creators" || !pendingScrollToCreatorsRef.current) return;
    pendingScrollToCreatorsRef.current = false;
    const requestedHandle = pendingScrollToCreatorHandleRef.current;
    pendingScrollToCreatorHandleRef.current = null;
    const rafId = window.requestAnimationFrame(() => {
      const container = scrollRef.current;
      const section = document.getElementById("venue-creators-section");
      const matchedCard =
        requestedHandle && section
          ? Array.from(
              section.querySelectorAll<HTMLElement>("[data-creator-handle]")
            ).find(
              (el) =>
                (el.getAttribute("data-creator-handle") || "").toLowerCase() ===
                requestedHandle.toLowerCase()
            ) || null
          : null;
      const target = matchedCard || section;
      if (container && target) {
        const containerRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const top = Math.max(
          0,
          container.scrollTop + (targetRect.top - containerRect.top) - 64
        );
        container.scrollTo({
          top,
          behavior: prefersReducedMotion() ? "auto" : "smooth"
        });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [sheetTab, scrollToCreatorsTick]);

  useEffect(() => {
    const currentVenueId = venue?.id ?? null;
    const isVenueSwitch = lastSyncedVenueIdRef.current !== currentVenueId;
    if (!isVenueSwitch && dirtyDraftRef.current) {
      return;
    }
    lastSyncedVenueIdRef.current = currentVenueId;
    if (isVenueSwitch) {
      dirtyDraftRef.current = false;
    }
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
    setSheetTab("reviews");
    const t = window.setTimeout(() => {
      reviewFormRef.current?.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "center"
      });
    }, 140);
    return () => window.clearTimeout(t);
  }, [venue?.id, focusReview]);

  useEffect(() => {
    const url = photoPreviewUrl;
    return () => {
      if (url && url.startsWith("blob:")) {
        URL.revokeObjectURL(url);
      }
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    setAllowLocalConvex(
      window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1"
    );
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!venue || venue.tier === "hq") {
      setAutoLoading(false);
      return;
    }
    const venueCity = venue.city || "sydney";
    const cacheKey = `${venueCity}:${venue.id}`;
    const hasAllMedia =
      venue.youtube_videos.length > 0 &&
      venue.tiktok_videos.length > 0 &&
      venue.instagram_reels.length > 0;
    if (hasAllMedia || autoFetchedVenues.has(cacheKey)) {
      setAutoLoading(false);
      return;
    }

    const requestVenueId = venue.id;
    const ctrl = new AbortController();
    const skipYoutubeParam =
      venue.youtube_videos.length > 0 ? "&skipYoutube=1" : "";
    const debounceTimer = window.setTimeout(() => {
      setAutoLoading(true);
      fetch(
        `/api/venue-media?venueId=${encodeURIComponent(requestVenueId)}&name=${encodeURIComponent(venue.name)}&neighborhood=${encodeURIComponent(venue.neighborhood)}&city=${encodeURIComponent(venueCity)}${skipYoutubeParam}`,
        { signal: ctrl.signal }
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
          if (
            ctrl.signal.aborted ||
            !result ||
            activeVenueIdRef.current !== requestVenueId
          ) {
            return;
          }
          const { data: d, hasTransientStatus } = result;
          if (!hasTransientStatus) {
            autoFetchedVenues.add(cacheKey);
            if (autoFetchedVenues.size > 200) {
              const oldest = autoFetchedVenues.values().next().value;
              if (oldest !== undefined) autoFetchedVenues.delete(oldest);
            }
          }
          const yt = Array.isArray(d.videos) ? d.videos : [];
          const tt = Array.isArray(d.tiktoks) ? d.tiktoks : [];
          const ig = Array.isArray(d.instagramReels)
            ? d.instagramReels
            : Array.isArray(d.reels)
              ? d.reels
              : [];
          if (yt.length > 0 || tt.length > 0 || ig.length > 0) {
            onAttachMediaRef.current(
              requestVenueId,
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
          if (
            !ctrl.signal.aborted &&
            activeVenueIdRef.current === requestVenueId
          ) {
            setAutoLoading(false);
          }
        });
    }, 250);
    return () => {
      window.clearTimeout(debounceTimer);
      ctrl.abort();
      setAutoLoading(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.id]);

  useEffect(() => {
    if (!venue || venue.tier === "hq" || venue.tier === "precinct") {
      setLiveIntegrations(null);
      setIntegrationsLoading(false);
      return;
    }
    const requestVenueId = venue.id;
    const ctrl = new AbortController();
    setLiveIntegrations(null);
    setIntegrationsLoading(true);
    const debounceTimer = window.setTimeout(() => {
      fetch(
        `/api/venue-integrations?venueId=${encodeURIComponent(requestVenueId)}&dateTime=${encodeURIComponent(bookDateTime)}&covers=${bookGuests}`,
        { signal: ctrl.signal }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((d: VenueIntegrationsPayload | null) => {
          if (
            !ctrl.signal.aborted &&
            d &&
            d.venueId === requestVenueId &&
            activeVenueIdRef.current === requestVenueId
          ) {
            setLiveIntegrations(d);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (
            !ctrl.signal.aborted &&
            activeVenueIdRef.current === requestVenueId
          ) {
            setIntegrationsLoading(false);
          }
        });
    }, 250);
    return () => {
      window.clearTimeout(debounceTimer);
      ctrl.abort();
      setIntegrationsLoading(false);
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
    const requestVenueId = venue.id;
    const { date, time } = normalizeBookingDateTime(bookDateTime);
    const ctrl = new AbortController();
    setSrSlots([]);
    setSrSlotsLoading(true);
    const debounceTimer = window.setTimeout(() => {
      fetch(
        `/api/booking-slots?venueId=${encodeURIComponent(requestVenueId)}&date=${encodeURIComponent(date)}&time=${encodeURIComponent(time)}&guests=${bookGuests}`,
        { signal: ctrl.signal }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { venueId?: string; slots?: BookingTimeSlot[] } | null) => {
          if (
            !ctrl.signal.aborted &&
            d &&
            d.venueId === requestVenueId &&
            activeVenueIdRef.current === requestVenueId
          ) {
            setSrSlots(Array.isArray(d.slots) ? d.slots : []);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (
            !ctrl.signal.aborted &&
            activeVenueIdRef.current === requestVenueId
          ) {
            setSrSlotsLoading(false);
          }
        });
    }, 250);
    return () => {
      window.clearTimeout(debounceTimer);
      ctrl.abort();
      setSrSlotsLoading(false);
    };
  }, [
    venue?.id,
    venue?.tier,
    venue?.business_status,
    venue?.booking_mode,
    venue?.booking_embed_type,
    bookDateTime,
    bookGuests
  ]);

  const dragEls = useMemo(
    () =>
      [dragHandleEl, headerDragEl, heroDragEl].filter(
        (el): el is HTMLDivElement => el !== null
      ),
    [dragHandleEl, headerDragEl, heroDragEl]
  );

  const handleSheetDismiss = useCallback(() => {
    blurActiveElement();
    onCloseRef.current();
  }, []);

  useBottomSheetDrag({
    enabled: Boolean(
      venue && isMobileViewport && (dragHandleEl || headerDragEl)
    ),
    sheetRef,
    sheetEl,
    scrollRef,
    dragEls,
    onDismiss: handleSheetDismiss
  });

  const allRecommenders = useMemo(
    () => (venue ? resolveVenueRecommenders(venue) : []),
    [venue]
  );
  const safeEditorialRefs = useMemo(
    () =>
      venue
        ? (venue.editorial_refs || []).filter((ref) =>
            isSafeEditorialUrl(ref.url)
          )
        : [],
    [venue]
  );

  const openStatus = useMemo(
    () => (venue ? getCityOpenStatus(venue, effectiveNow) : null),
    [venue, effectiveNow]
  );
  const bench = useMemo(
    () => (venue ? computeBench(venue, reviewStats) : null),
    [venue, reviewStats]
  );
  const resolvedBooking = useMemo(
    () =>
      venue
        ? resolveVenueBooking(venue, {
            dateTimeLocal: bookDateTime,
            guests: bookGuests
          })
        : null,
    [venue, bookDateTime, bookGuests]
  );
  const mergedReviews = useMemo(() => {
    if (!venue) return [] as VenueReviewSnippet[];
    const list: VenueReviewSnippet[] = [...venue.featured_reviews];
    for (const rev of liveIntegrations?.reviews || []) {
      const dup = list.some(
        (existing) =>
          existing.source === rev.source &&
          existing.author.toLowerCase() === rev.author.toLowerCase() &&
          existing.snippet.slice(0, 40).toLowerCase() ===
            rev.snippet.slice(0, 40).toLowerCase()
      );
      if (!dup) list.push(rev);
    }
    return list;
  }, [venue, liveIntegrations?.reviews]);

  const venueListCount = useMemo(
    () =>
      venue
        ? myLists.filter((list) => list.venueIds.includes(venue.id)).length
        : 0,
    [myLists, venue]
  );
  const isInAnyList = venueListCount > 0;

  if (!venue || !openStatus || !bench || !resolvedBooking) return null;

  const venueCity = venue.city || "sydney";
  const cityCfg = CITY_CONFIGS[venueCity];
  const isClosedPerm = venue.business_status === "CLOSED_PERMANENTLY";
  const hoursMeta = getVenueHoursMeta(venue);
  const cityClock = getCityClock(venueCity, effectiveNow);
  const sydneyClock = cityClock;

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
    dirtyDraftRef.current = true;
    setClearExistingPhoto(false);
    setPhotoFile(file);
    const nextPreviewUrl = URL.createObjectURL(file);
    setPhotoPreviewUrl(nextPreviewUrl);
  };

  const handleClearPhoto = () => {
    dirtyDraftRef.current = true;
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
    if (triedEntry?.photoUrl) {
      setClearExistingPhoto(true);
    }
  };

  const commitCompanionInput = () => {
    const trimmed = companionInput.trim();
    if (!trimmed) return;
    dirtyDraftRef.current = true;
    setCompanions((prev) => sanitizeCompanionsClient([...prev, trimmed]));
    setCompanionInput("");
  };

  const toggleCompanionChip = (name: string) => {
    dirtyDraftRef.current = true;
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
    dirtyDraftRef.current = true;
    setDishes((prev) => sanitizeDishesClient([...prev, trimmed]));
    setDishInput("");
  };

  const removeDishChip = (dish: string) => {
    dirtyDraftRef.current = true;
    setDishes((prev) =>
      prev.filter((d) => d.toLowerCase() !== dish.toLowerCase())
    );
  };

  const announceCopy = (msg: string) => {
    if (!isMountedRef.current) return;
    setCopyLiveMsg(msg);
    if (copyLiveTimerRef.current !== null) {
      window.clearTimeout(copyLiveTimerRef.current);
    }
    copyLiveTimerRef.current = window.setTimeout(() => {
      copyLiveTimerRef.current = null;
      if (isMountedRef.current) {
        setCopyLiveMsg("");
      }
    }, 2500);
  };

  const handleShareMealInvite = async () => {
    if (!venue || typeof window === "undefined") return;
    const requestVenueId = venue.id;
    const targetVenueName = venue.name;
    const pendingDishes = dishInput.trim()
      ? sanitizeDishesClient([...dishes, dishInput.trim()])
      : sanitizeDishesClient(dishes);
    const shareUrl = buildSharedMealUrl(window.location.origin, {
      venueId: requestVenueId,
      host: userDisplayName || "A friend",
      dishes: pendingDishes,
      waitTier
    });
    try {
      await navigator.clipboard.writeText(shareUrl);
      if (!isMountedRef.current || activeVenueIdRef.current !== requestVenueId) {
        return;
      }
      setShareInviteCopied(true);
      announceCopy(`Meal invite link copied for ${targetVenueName}.`);
      if (shareInviteTimerRef.current !== null) {
        window.clearTimeout(shareInviteTimerRef.current);
      }
      shareInviteTimerRef.current = window.setTimeout(() => {
        shareInviteTimerRef.current = null;
        if (isMountedRef.current) {
          setShareInviteCopied(false);
        }
      }, 2500);
    } catch {
      if (isMountedRef.current && activeVenueIdRef.current === requestVenueId) {
        setShareInviteCopied(false);
      }
    }
  };

  const handleGpsCheckIn = () => {
    if (
      !venue ||
      gpsInFlightRef.current ||
      reviewInFlightRef.current ||
      gpsChecking ||
      reviewBusy
    ) {
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("Location is unavailable in this browser.");
      return;
    }
    gpsInFlightRef.current = true;
    const reqSeq = ++gpsReqSeqRef.current;
    const requestVenueId = venue.id;
    const targetVenue = venue;
    setGpsChecking(true);
    setGpsStatus(null);
    try {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const isCurrentGps =
            isMountedRef.current &&
            gpsReqSeqRef.current === reqSeq &&
            activeVenueIdRef.current === requestVenueId;
          if (
            gpsReqSeqRef.current === reqSeq &&
            activeVenueIdRef.current === requestVenueId
          ) {
            gpsInFlightRef.current = false;
          }
          if (!isCurrentGps) {
            return;
          }
          const dist = Math.round(
            haversineMeters(
              pos.coords.latitude,
              pos.coords.longitude,
              targetVenue.lat,
              targetVenue.lng
            )
          );
          const nearby = detectNearbyVenue(
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.accuracy,
            [targetVenue]
          );
          const isAtVenue = Boolean(nearby && nearby.withinGeofence);
          setDistanceMetersDraft(dist);
          setGpsVerifiedDraft(isAtVenue);
          setGpsChecking(false);
          if (isAtVenue) {
            setGpsStatus(`✓ GPS Verified at ${targetVenue.name} (${dist}m away)`);
            if (reviewInFlightRef.current) return;
            reviewInFlightRef.current = true;
            const reviewSeq = ++reviewOpSeqRef.current;
            setReviewBusy(true);
            setReviewError(null);
            try {
              const draft = reviewDraftRef.current;
              const pendingDishes = draft.dishInput.trim()
                ? sanitizeDishesClient([...draft.dishes, draft.dishInput.trim()])
                : sanitizeDishesClient(draft.dishes);
              await onSaveTried({
                venueId: requestVenueId,
                rating: draft.triedRating,
                note: draft.triedNote.trim(),
                photoFile: draft.photoFile,
                clearPhoto: draft.clearExistingPhoto,
                wouldReturn: draft.wouldReturn,
                companions: sanitizeCompanionsClient(draft.companions),
                dishes: pendingDishes,
                waitTier: draft.waitTier,
                logNewVisit: Boolean(draft.logNewVisit && draft.triedEntry),
                visitSource: "gps_checkin",
                gpsVerified: true,
                distanceMeters: dist
              });
              if (
                !isMountedRef.current ||
                gpsReqSeqRef.current !== reqSeq ||
                reviewOpSeqRef.current !== reviewSeq ||
                activeVenueIdRef.current !== requestVenueId
              ) {
                return;
              }
              dirtyDraftRef.current = false;
              setLogNewVisit(false);
              setPhotoFile(null);
              setPhotoPreviewUrl(null);
              setClearExistingPhoto(false);
              if (photoInputRef.current) photoInputRef.current.value = "";
              setShowListPrompt(true);
            } catch (err) {
              if (
                isMountedRef.current &&
                gpsReqSeqRef.current === reqSeq &&
                reviewOpSeqRef.current === reviewSeq &&
                activeVenueIdRef.current === requestVenueId
              ) {
                setReviewError(
                  err instanceof Error
                    ? err.message
                    : "Could not save your GPS check-in."
                );
              }
            } finally {
              if (
                gpsReqSeqRef.current === reqSeq &&
                reviewOpSeqRef.current === reviewSeq &&
                activeVenueIdRef.current === requestVenueId
              ) {
                reviewInFlightRef.current = false;
                if (isMountedRef.current) {
                  setReviewBusy(false);
                }
              }
            }
          } else {
            setGpsStatus(
              `You appear ~${dist}m from ${targetVenue.name}. Save manually below if you already went.`
            );
          }
        },
        (err) => {
          if (
            gpsReqSeqRef.current === reqSeq &&
            activeVenueIdRef.current === requestVenueId
          ) {
            gpsInFlightRef.current = false;
          }
          if (
            !isMountedRef.current ||
            gpsReqSeqRef.current !== reqSeq ||
            activeVenueIdRef.current !== requestVenueId
          ) {
            return;
          }
          setGpsChecking(false);
          setGpsStatus(
            err.code === 1
              ? "Location permission denied — you can still log this visit manually."
              : "Could not read GPS location right now."
          );
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    } catch {
      if (
        gpsReqSeqRef.current === reqSeq &&
        activeVenueIdRef.current === requestVenueId
      ) {
        gpsInFlightRef.current = false;
        if (isMountedRef.current) {
          setGpsChecking(false);
          setGpsStatus("Could not read GPS location right now.");
        }
      }
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reviewInFlightRef.current || reviewBusy) return;
    reviewInFlightRef.current = true;
    const requestVenueId = venue.id;
    const reqSeq = ++reviewOpSeqRef.current;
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
        venueId: requestVenueId,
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
      if (
        !isMountedRef.current ||
        reviewOpSeqRef.current !== reqSeq ||
        activeVenueIdRef.current !== requestVenueId
      ) {
        return;
      }
      dirtyDraftRef.current = false;
      setLogNewVisit(false);
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
      setClearExistingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
      setShowListPrompt(true);
    } catch (err) {
      if (
        isMountedRef.current &&
        reviewOpSeqRef.current === reqSeq &&
        activeVenueIdRef.current === requestVenueId
      ) {
        setReviewError(
          err instanceof Error
            ? err.message
            : "Could not save your review right now."
        );
      }
    } finally {
      if (
        reviewOpSeqRef.current === reqSeq &&
        activeVenueIdRef.current === requestVenueId
      ) {
        reviewInFlightRef.current = false;
        if (isMountedRef.current) {
          setReviewBusy(false);
        }
      }
    }
  };

  const handleRemoveReview = async () => {
    if (reviewInFlightRef.current || reviewBusy) return;
    reviewInFlightRef.current = true;
    const requestVenueId = venue.id;
    const reqSeq = ++reviewOpSeqRef.current;
    setReviewBusy(true);
    setReviewError(null);
    try {
      await onSaveTried({
        venueId: requestVenueId,
        rating: triedRating,
        note: "",
        remove: true
      });
      if (
        !isMountedRef.current ||
        reviewOpSeqRef.current !== reqSeq ||
        activeVenueIdRef.current !== requestVenueId
      ) {
        return;
      }
      dirtyDraftRef.current = false;
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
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
      if (
        isMountedRef.current &&
        reviewOpSeqRef.current === reqSeq &&
        activeVenueIdRef.current === requestVenueId
      ) {
        setReviewError(
          err instanceof Error
            ? err.message
            : "Could not remove your review right now."
        );
      }
    } finally {
      if (
        reviewOpSeqRef.current === reqSeq &&
        activeVenueIdRef.current === requestVenueId
      ) {
        reviewInFlightRef.current = false;
        if (isMountedRef.current) {
          setReviewBusy(false);
        }
      }
    }
  };
  const normalizedDt = normalizeBookingDateTime(bookDateTime);
  const useFirstLiveBookingSlot =
    !bookTimeEdited && Boolean(srSlots[0]?.time24);
  const syncedBookingTime = useFirstLiveBookingSlot
    ? srSlots[0].time24
    : normalizedDt.time;
  const bookingDayLabel = formatBookingDayLabel(
    normalizedDt.date,
    syncedBookingTime,
    cityCfg.timezone,
    effectiveNow
  );
  const syncedBookingDateTime = useFirstLiveBookingSlot
    ? `${normalizedDt.date}T${srSlots[0].time24}`
    : normalizedDt.iso;
  const syncedBookingFullTime =
    !bookTimeEdited && srSlots[0]?.label
      ? srSlots[0].label
      : format24hToLabel(normalizedDt.time);
  const syncedBookingCompactTime = syncedBookingFullTime
    .replace(/:00\s*(AM|PM)$/i, (_, ap: string) => ap.toLowerCase())
    .replace(/\s*(AM|PM)$/i, (_, ap: string) => ap.toLowerCase());
  const slotMs = parseZonedDateTimeToMs(syncedBookingDateTime, cityCfg.timezone);
  const calCheck = Number.isFinite(slotMs)
    ? checkCalendarConflict(calendarEvents, slotMs, 90)
    : { free: true };

  const openTableBookingUrl = buildOpenTableUrl(venue, {
    dateTimeLocal: syncedBookingDateTime,
    covers: bookGuests
  });
  const resyBookingUrl = buildResyUrl(venue, {
    dateTimeLocal: syncedBookingDateTime,
    covers: bookGuests
  });
  const sevenRoomsBookingUrl = buildSevenRoomsBookingUrl(venue.booking_url, {
    dateTimeLocal: syncedBookingDateTime,
    covers: bookGuests
  });
  const dynamicDistance =
    distanceLabel && typeof walkMinutes === "number" && Number.isFinite(walkMinutes)
      ? `${distanceLabel} (~${Math.round(walkMinutes)}m walk)`
      : distanceLabel
        ? distanceLabel
        : typeof walkMinutes === "number" && Number.isFinite(walkMinutes)
          ? `~${Math.round(walkMinutes)}m walk`
          : null;
  const currentBookingId = `${venue.id}::${syncedBookingDateTime}::${bookGuests}`;
  const isCurrentBookingSaved = savedBookings.some(
    (b) => b.id === currentBookingId
  );
  const hasDedicatedBooking = Boolean(
    isSafeHttpUrl(resolvedBooking.externalUrl) && resolvedBooking.externalUrl
  );
  const directBookUrl =
    sevenRoomsBookingUrl ||
    (hasDedicatedBooking ? resolvedBooking.externalUrl! : openTableBookingUrl);
  const rawDirectionsUrl = isSafeHttpUrl(venue.urls.directions_from_here)
    ? venue.urls.directions_from_here
    : venue.urls.google_maps_exact;
  const safeDirectionsUrl = isSafeHttpUrl(rawDirectionsUrl)
    ? rawDirectionsUrl
    : null;

  const yelpInfo = liveIntegrations?.yelp || venue.integrations?.yelp;
  const zomatoInfo = liveIntegrations?.zomato || venue.integrations?.zomato;
  const fsqInfo = liveIntegrations?.foursquare || venue.integrations?.foursquare;
  const taInfo = liveIntegrations?.tripadvisor || venue.integrations?.tripadvisor;
  const otInfo = liveIntegrations?.opentable || venue.integrations?.opentable;
  const osmInfo = liveIntegrations?.osm || venue.integrations?.osm;

  const venueUrlParams = new URLSearchParams();
  if (venueCity !== "sydney") venueUrlParams.set("city", venueCity);
  venueUrlParams.set("venue", venue.id);
  const shareVenueUrl = `https://wheresgood.food/?${venueUrlParams.toString()}`;

  const handleShareVenue = async () => {
    const requestVenueId = venue.id;
    const targetVenueName = venue.name;
    const shareData = {
      title: targetVenueName,
      text: `${targetVenueName} (${venue.neighborhood}) — found on wheresgood.food`,
      url: shareVenueUrl
    };
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareVenueUrl);
        if (!isMountedRef.current || activeVenueIdRef.current !== requestVenueId) {
          return;
        }
        setShareCopied(true);
        announceCopy(`Venue link copied for ${targetVenueName}.`);
        if (shareCopiedTimerRef.current !== null) {
          window.clearTimeout(shareCopiedTimerRef.current);
        }
        shareCopiedTimerRef.current = window.setTimeout(() => {
          shareCopiedTimerRef.current = null;
          if (isMountedRef.current) {
            setShareCopied(false);
          }
        }, 2000);
      }
    } catch {
      // Ignore clipboard rejection
    }
  };

  const scrollToBookingCard = () => {
    pendingScrollToBookingRef.current = true;
    if (sheetTab !== "overview") {
      setSheetTab("overview");
    }
    setScrollToBookingTick((n) => n + 1);
  };

  const triggerScrollToReview = () => {
    pendingScrollToReviewRef.current = true;
    setSheetTab("reviews");
    setScrollToReviewTick((n) => n + 1);
  };

  const triggerScrollToCreators = (handle?: string) => {
    const nextHandle =
      typeof handle === "string" && handle.trim() ? handle.trim() : null;
    setHighlightedCreatorHandle(nextHandle);
    pendingScrollToCreatorsRef.current = true;
    pendingScrollToCreatorHandleRef.current = nextHandle;
    setSheetTab("creators");
    setScrollToCreatorsTick((n) => n + 1);
  };

  const handleCreateNamedList = async (title: string, clearInput: boolean) => {
    if (!onCreateListWithVenue || listInFlightRef.current || listPromptBusy) return;
    listInFlightRef.current = true;
    const requestVenueId = venue.id;
    const targetVenueName = venue.name;
    const reqSeq = ++listOpSeqRef.current;
    setListPromptBusy(true);
    setListPromptMessage(null);
    try {
      const ok = await onCreateListWithVenue({
        title,
        venueId: requestVenueId,
        isPublic: false
      });
      if (
        !isMountedRef.current ||
        listOpSeqRef.current !== reqSeq ||
        activeVenueIdRef.current !== requestVenueId
      ) {
        return;
      }
      if (ok !== false) {
        setListPromptMessage(
          clearInput
            ? `Created "${title}" with ${targetVenueName}.`
            : `Saved ${targetVenueName} into new list "${title}".`
        );
        if (clearInput) setNewListTitle("");
      }
    } catch (err) {
      if (
        isMountedRef.current &&
        listOpSeqRef.current === reqSeq &&
        activeVenueIdRef.current === requestVenueId
      ) {
        setListPromptMessage(
          err instanceof Error ? err.message : "Could not create list right now."
        );
      }
    } finally {
      if (
        listOpSeqRef.current === reqSeq &&
        activeVenueIdRef.current === requestVenueId
      ) {
        listInFlightRef.current = false;
        if (isMountedRef.current) {
          setListPromptBusy(false);
        }
      }
    }
  };

  const renderListPickerCard = (
    mode: "dock" | "visit",
    onDone: () => void,
    cardRef?: React.RefObject<HTMLDivElement | null>
  ) => (
    <div
      ref={cardRef}
      className={
        mode === "dock"
          ? "rounded-2xl border border-line bg-surface p-3.5 shadow-card space-y-2.5"
          : "scroll-mt-16 rounded-xl border border-matcha-border bg-matcha-soft/80 p-3 space-y-2.5"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div
            className={`text-xs font-bold ${
              mode === "dock" ? "text-ink" : "text-matcha-ink"
            }`}
          >
            {mode === "dock"
              ? `Save ${venue.name} to a list`
              : wouldReturn === "yes"
                ? `Glad you'd go back! Save ${venue.name} to a list?`
                : `Visit logged for ${venue.name}. Save it to a list?`}
          </div>
          <p className="text-[11px] text-muted">
            Keep track of favorites or revisit spots in your Passport &amp; Lists.
          </p>
        </div>
        <button
          type="button"
          onClick={onDone}
          className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center text-[11px] font-semibold text-muted hover:text-ink px-2"
        >
          Done
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={saved}
          onClick={() => onToggleSave(venue.id)}
          className="btn-press group/save-list inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0"
        >
          <span
            className={`inline-flex items-center rounded-full border h-8 [@media(pointer:fine)]:sm:h-7 px-3 text-[11px] font-semibold transition ${
              saved
                ? "bg-accent text-white border-accent"
                : "bg-surface text-ink border-line-strong group-hover/save-list:border-ink"
            }`}
          >
            {saved ? "✓ In Want to Go" : "+ Save to Want to Go"}
          </span>
        </button>

        {myLists.map((list) => {
          const inList = list.venueIds.includes(venue.id);
          return (
            <button
              key={list.id}
              type="button"
              aria-pressed={inList}
              disabled={listPromptBusy || !onToggleVenueInList}
              onClick={async () => {
                if (!onToggleVenueInList || listInFlightRef.current || listPromptBusy) {
                  return;
                }
                listInFlightRef.current = true;
                const requestVenueId = venue.id;
                const targetVenueName = venue.name;
                const reqSeq = ++listOpSeqRef.current;
                setListPromptBusy(true);
                setListPromptMessage(null);
                try {
                  await onToggleVenueInList(list.id, requestVenueId);
                  if (
                    !isMountedRef.current ||
                    listOpSeqRef.current !== reqSeq ||
                    activeVenueIdRef.current !== requestVenueId
                  ) {
                    return;
                  }
                  setListPromptMessage(
                    inList
                      ? `Removed from "${list.title}".`
                      : `Added ${targetVenueName} to "${list.title}".`
                  );
                } catch (err) {
                  if (
                    isMountedRef.current &&
                    listOpSeqRef.current === reqSeq &&
                    activeVenueIdRef.current === requestVenueId
                  ) {
                    setListPromptMessage(
                      err instanceof Error
                        ? err.message
                        : "Could not update list right now."
                    );
                  }
                } finally {
                  if (
                    listOpSeqRef.current === reqSeq &&
                    activeVenueIdRef.current === requestVenueId
                  ) {
                    listInFlightRef.current = false;
                    if (isMountedRef.current) {
                      setListPromptBusy(false);
                    }
                  }
                }
              }}
              className="btn-press group/list-pill inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0 disabled:opacity-50"
            >
              <span
                className={`inline-flex items-center rounded-full border h-8 [@media(pointer:fine)]:sm:h-7 px-3 text-[11px] font-semibold transition ${
                  inList
                    ? "bg-matcha text-white border-matcha"
                    : "bg-surface text-ink border-line-strong group-hover/list-pill:border-ink"
                }`}
              >
                {inList ? "✓ " : "+ "}
                {list.title} ({list.venueIds.length})
              </span>
            </button>
          );
        })}

        {mode === "visit" &&
          onCreateListWithVenue &&
          !myLists.some((l) =>
            l.title.toLowerCase().includes("would go again")
          ) && (
            <button
              type="button"
              disabled={listPromptBusy}
              onClick={() => handleCreateNamedList(`Would Go Again · ${cityCfg.name}`, false)}
              className="btn-press group/create-again inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0 disabled:opacity-50"
            >
              <span className="inline-flex items-center rounded-full border border-dashed border-matcha h-8 [@media(pointer:fine)]:sm:h-7 px-3 text-[11px] font-semibold text-matcha-ink group-hover/create-again:bg-matcha-soft transition">
                + Create &ldquo;Would Go Again · {cityCfg.name}&rdquo;
              </span>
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
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const trimmed = newListTitle.trim();
                if (trimmed) void handleCreateNamedList(trimmed, true);
              }
            }}
            placeholder="Or name a new private list..."
            aria-label="New private list name"
            className="flex-1 min-w-0 min-h-[44px] rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-xs text-ink placeholder:text-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          <button
            type="button"
            disabled={listPromptBusy || !newListTitle.trim()}
            onClick={() => {
              const trimmed = newListTitle.trim();
              if (trimmed) void handleCreateNamedList(trimmed, true);
            }}
            className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg bg-ink hover:bg-ink-2 px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40"
          >
            Create &amp; Save
          </button>
        </div>
      )}

      {listPromptMessage && (
        <p role="status" aria-live="polite" className="text-[11px] font-semibold text-matcha-ink">
          {listPromptMessage}
        </p>
      )}
    </div>
  );

  const totalOnPlatformVideos =
    venue.youtube_videos.length +
    venue.tiktok_videos.length +
    venue.instagram_reels.length;
  const totalCreatorsPressCount =
    allRecommenders.length + totalOnPlatformVideos + safeEditorialRefs.length;
  const primaryIsVisitFallback =
    !isClosedPerm &&
    !(
      resolvedBooking.mode === "embedded" &&
      resolvedBooking.embedUrl &&
      onOpenBookingModal &&
      !resolvedBooking.isClosed
    ) &&
    !(
      isSafeHttpUrl(directBookUrl) &&
      resolvedBooking.mode !== "walk_in" &&
      !resolvedBooking.isClosed
    ) &&
    !safeDirectionsUrl;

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

  const handleEmbedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socialUrl.trim()) return;
    const requestVenueId = venue.id;
    const targetVenueName = venue.name;
    const targetVenueHandle = venue.instagram_handle;
    const targetVenueCity = venue.city || "sydney";
    embedAbortRef.current?.abort();
    const ctrl = new AbortController();
    embedAbortRef.current = ctrl;
    const reqSeq = ++embedReqSeqRef.current;
    setEmbedding(true);
    setEmbedMessage(null);
    setEmbedIsError(false);
    try {
      const resp = await fetch("/api/parse-social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({ url: socialUrl.trim(), note: targetVenueName, city: targetVenueCity })
      });
      const data = await resp.json();
      if (
        !isMountedRef.current ||
        ctrl.signal.aborted ||
        embedReqSeqRef.current !== reqSeq ||
        activeVenueIdRef.current !== requestVenueId
      ) {
        return;
      }
      if (!resp.ok) {
        setEmbedIsError(true);
        setEmbedMessage(data.error || "Could not parse link.");
      } else if (
        data.platform === "youtube" &&
        (data.youtubeVideoId || data.videoId) &&
        data.embedUrl
      ) {
        const ytId = data.youtubeVideoId || data.videoId;
        onAttachMediaRef.current(
          requestVenueId,
          {
            youtube: [
              {
                videoId: ytId,
                title: data.caption || `${targetVenueName} Video`,
                author: data.authorName || "YouTube Creator",
                url: data.sourceUrl,
                embedUrl: data.embedUrl,
                thumbnailUrl:
                  data.thumbnailUrl ||
                  `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
                ...(data.isShort ? { isShort: true } : {})
              }
            ]
          },
          { targetCity: targetVenueCity }
        );
        setSocialUrl("");
        setMediaFilter("all");
        setEmbedIsError(false);
        setEmbedMessage(
          data.isShort
            ? "YouTube Short embedded right on this venue card."
            : "YouTube video embedded right on this venue card."
        );
      } else if (data.reelShortcode && data.embedUrl) {
        const kind = data.instagramKind === "post" ? "post" : "reel";
        onAttachMediaRef.current(
          requestVenueId,
          {
            reel: {
              shortcode: data.reelShortcode,
              url: data.sourceUrl,
              embedUrl: data.embedUrl,
              author: targetVenueHandle
                ? `@${targetVenueHandle}`
                : kind === "post"
                  ? "Instagram Post"
                  : "Instagram Reel",
              caption:
                data.caption ||
                `${targetVenueName} ${kind === "post" ? "Post" : "Reel"}`,
              kind
            }
          },
          { targetCity: targetVenueCity }
        );
        setSocialUrl("");
        setMediaFilter("all");
        setEmbedIsError(false);
        setEmbedMessage(
          kind === "post"
            ? "Instagram Post embedded right on this venue card."
            : "Instagram Reel embedded right on this venue card."
        );
      } else if (data.videoId && data.embedUrl) {
        onAttachMediaRef.current(
          requestVenueId,
          {
            tiktok: {
              videoId: data.videoId,
              url: data.sourceUrl || data.embedUrl,
              embedUrl: data.embedUrl,
              author: data.authorName || "TikTok Creator",
              caption: data.caption || `${targetVenueName} on TikTok`,
              thumbnailUrl: data.thumbnailUrl
            }
          },
          { targetCity: targetVenueCity }
        );
        setSocialUrl("");
        setMediaFilter("all");
        setEmbedIsError(false);
        setEmbedMessage("TikTok embedded right on this venue card.");
      } else {
        setEmbedIsError(true);
        setEmbedMessage(
          "Paste a direct TikTok, Instagram Reel / Post, or YouTube Shorts URL."
        );
      }
    } catch {
      if (
        isMountedRef.current &&
        !ctrl.signal.aborted &&
        embedReqSeqRef.current === reqSeq &&
        activeVenueIdRef.current === requestVenueId
      ) {
        setEmbedIsError(true);
        setEmbedMessage("Network error while fetching embed metadata.");
      }
    } finally {
      if (
        isMountedRef.current &&
        !ctrl.signal.aborted &&
        embedReqSeqRef.current === reqSeq &&
        activeVenueIdRef.current === requestVenueId
      ) {
        setEmbedding(false);
      }
    }
  };

  return (
    <>
      <ModalShell
        open
        onClose={onClose}
        ariaLabel={venue.name}
        ariaLabelledBy="venue-sheet-title"
        layer="sheet"
        placement="bottom-sheet"
        backdropClassName="bg-ink/45 dark:bg-black/70 sm:backdrop-blur-[3px]"
        closeOnEscape={!lightboxPhoto}
      >
        {({ maxCardHeight, keyboardOpen, handleClose }) => (
          <div
            ref={setSheetCardRef}
            style={
              maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
            }
            className="relative z-10 w-full max-h-[92dvh] sm:max-h-[88dvh] [@media(max-height:500px)]:max-h-full sm:max-w-xl overflow-hidden rounded-t-3xl sm:rounded-2xl bg-sheet shadow-float border-t sm:border border-line dark:border-line-strong flex flex-col"
          >
            {/* Child 1: Mobile Drag Grabber Header Bar (centered hit zone so corner buttons remain unobstructed) */}
            <div
              className={`relative z-30 sm:hidden shrink-0 pointer-events-none ${
                galleryPhotos.length > 0 ? "h-0" : "h-5 bg-sheet"
              }`}
            >
              {galleryPhotos.length > 0 && !sheetScrolled && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/45 via-black/15 to-transparent sm:hidden"
                />
              )}
              <div
                ref={setDragHandleEl}
                data-venue-drag-handle="true"
                className={`absolute left-16 right-16 top-0 flex items-start justify-center pt-2.5 touch-none select-none cursor-grab active:cursor-grabbing ${
                  sheetScrolled
                    ? "pointer-events-none h-7 min-h-0"
                    : galleryPhotos.length > 0
                      ? "pointer-events-auto h-7 min-h-0"
                      : "pointer-events-auto min-h-[44px]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1 w-9 rounded-full transition-colors ${
                    galleryPhotos.length > 0 && !sheetScrolled
                      ? "bg-white/90 shadow-[0_1px_4px_rgba(0,0,0,0.65)]"
                      : "bg-line-strong/80"
                  }`}
                />
              </div>
            </div>

            {/* Child 2: Scrollable Sheet Body */}
            <div className="relative flex-1 min-h-0 flex flex-col">
              <div
                ref={scrollRef}
                data-modal-scroll="true"
                onScroll={(e) =>
                  setSheetScrolled(
                    e.currentTarget.scrollTop >
                      (typeof window !== "undefined" && window.innerWidth < 640 ? 96 : 128)
                  )
                }
                className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain scroll-pt-16 touch-pan-y [-webkit-overflow-scrolling:touch]"
              >
              {/* Sticky Top Header (single-surface when scrolled, overlays flush photo strip when present) */}
              <div
                ref={setHeaderDragEl}
                data-venue-header-bar="true"
                className={
                  galleryPhotos.length > 0
                    ? `sticky top-0 z-20 h-16 -mb-16 sm:h-14 sm:-mb-14 flex items-center justify-between gap-2 pl-3.5 pr-14 py-2.5 sm:py-2 touch-none transition-colors ${
                        sheetScrolled
                          ? "bg-sheet/95 sm:backdrop-blur-md border-b border-line-strong/70 shadow-sm pointer-events-auto"
                          : "pointer-events-none"
                      }`
                    : `sticky top-0 z-20 flex items-center justify-between gap-3 border-b bg-sheet px-4 sm:px-5 py-3 touch-none transition-shadow ${
                        sheetScrolled
                          ? "border-line-strong/70 shadow-sm"
                          : "border-line dark:border-line-strong/60"
                      }`
                }
              >
                <div
                  aria-hidden={galleryPhotos.length > 0 ? !sheetScrolled : undefined}
                  className={
                    galleryPhotos.length > 0
                      ? `flex items-center gap-2 min-w-0 flex-1 transition-opacity duration-150 ${
                          sheetScrolled
                            ? "opacity-100 pointer-events-auto"
                            : "opacity-0 pointer-events-none"
                        }`
                      : "flex items-center gap-2 min-w-0 flex-1"
                  }
                >
                  <CuisineIcon
                    cuisine={venue.cuisine}
                    className="w-3.5 h-3.5 text-accent shrink-0"
                  />
                  <span className="font-display text-sm font-bold text-ink truncate">
                    {venue.name}
                  </span>
                  {!isClosedPerm && (
                    <BenchBadge
                      grade={bench.grade}
                      score={bench.score}
                      variant="compact"
                    />
                  )}
                </div>
                <div
                  className={
                    galleryPhotos.length > 0
                      ? "pointer-events-auto absolute top-2.5 sm:top-2 right-3 flex items-center shrink-0"
                      : "pointer-events-auto flex items-center shrink-0"
                  }
                >
                  <button
                    type="button"
                    data-no-sheet-drag="true"
                    onClick={handleClose}
                    className={`inline-flex min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[40px] [@media(pointer:fine)]:sm:min-w-[40px] [@media(pointer:fine)]:sm:h-10 [@media(pointer:fine)]:sm:w-10 cursor-pointer touch-manipulation items-center justify-center rounded-full border text-lg leading-none transition-colors ${
                      !sheetScrolled && galleryPhotos.length > 0
                        ? "bg-black/55 text-white border-white/20 shadow-md hover:bg-black/75"
                        : "bg-surface text-ink border-line-strong shadow-none hover:border-ink"
                    }`}
                    aria-label="Close venue details"
                  >
                    ×
                  </button>
                </div>
              </div>

              {/* Edge-to-Edge S-A Hero Photo Strip (2.15fr : 1fr) */}
              {galleryPhotos.length > 0 && (
                <div
                  ref={setHeroDragEl}
                  className={`relative shrink-0 touch-pan-y grid gap-0.5 bg-stone-950 border-b border-line overflow-hidden h-[148px] [@media(max-height:500px)]:h-[96px] ${
                    galleryPhotos.length > 1
                      ? "sm:h-[184px] grid-cols-[2.15fr_1fr]"
                      : "sm:h-[208px] grid-cols-1"
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/40 to-transparent z-[1]"
                  />
                  <figure className="relative h-full overflow-hidden">
                    <button
                      type="button"
                      aria-label={`Enlarge photo: ${galleryPhotos[0].caption}`}
                      onClick={() =>
                        setLightboxPhoto({
                          url: galleryPhotos[0].url,
                          caption: galleryPhotos[0].caption
                        })
                      }
                      className="block h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                    >
                      <img
                        src={galleryPhotos[0].url}
                        alt={galleryPhotos[0].caption}
                        referrerPolicy="no-referrer"
                        className={`h-full w-full object-cover transition duration-300 hover:scale-[1.03] ${
                          galleryPhotos.length === 1 ? "object-[50%_38%]" : ""
                        }`}
                      />
                    </button>
                    {venue.deal && (
                      <span className="pointer-events-none absolute left-3 bottom-2.5 rounded-full bg-accent px-2.5 py-0.5 text-[10.5px] font-bold text-white border border-white/25 shadow-sm">
                        {venue.deal.badge}
                      </span>
                    )}
                  </figure>
                  {galleryPhotos.length > 1 && (
                    <figure className="relative h-full overflow-hidden">
                      <button
                        type="button"
                        aria-label={
                          galleryPhotos.length > 2
                            ? `Enlarge photo: ${galleryPhotos[1].caption} (view all ${galleryPhotos.length} photos)`
                            : `Enlarge photo: ${galleryPhotos[1].caption}`
                        }
                        onClick={() =>
                          setLightboxPhoto({
                            url: galleryPhotos[1].url,
                            caption: galleryPhotos[1].caption
                          })
                        }
                        className="relative block h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                      >
                        <img
                          src={galleryPhotos[1].url}
                          alt={galleryPhotos[1].caption}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition duration-300 hover:scale-[1.03]"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-full bg-black/75 px-2.5 py-1 font-mono text-[10.5px] font-bold text-white shadow-sm"
                        >
                          {galleryPhotos.length > 2
                            ? `+${galleryPhotos.length - 2} photos`
                            : `${galleryPhotos.length} photos`}
                        </span>
                      </button>
                    </figure>
                  )}
                </div>
              )}

              <div className="px-3.5 py-2 pb-8 sm:px-5 sm:py-3 sm:pb-8 space-y-1.5 sm:space-y-2">
          {/* Open / Closed Verification Banner */}
          {isClosedPerm && (
            <div className="rounded-xl border border-dashed border-closed-border bg-closed-soft px-4 py-3 text-xs text-closed-ink">
              <p className="font-bold">
                Flagged Closed ({venue.last_verified_label})
              </p>
              <p className="mt-0.5 text-closed-ink/85">
                Our still-open check caught that this location is no longer trading.
              </p>
            </div>
          )}

          {/* Clean Title Card (S-A) */}
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2.5">
              <h2
                id="venue-sheet-title"
                className="font-display min-w-0 flex-1 text-2xl font-bold tracking-tight text-ink leading-tight"
              >
                {venue.name}
              </h2>
            </div>
            <p className="text-xs text-muted">
              {venue.cuisine} · {venue.address} ·{" "}
              {dynamicDistance || venue.transit_label || `${venue.walk_min}m walk from ${cityCfg.hubShort}`}
            </p>
            {!isClosedPerm && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                <span
                  suppressHydrationWarning
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    openStatus.isOpenNow ? "text-matcha-ink" : "text-muted"
                  }`}
                >
                  <span
                    suppressHydrationWarning
                    className={`w-1.5 h-1.5 rounded-full ${
                      openStatus.isOpenNow ? "bg-matcha" : "bg-line-strong"
                    }`}
                  />
                  <span suppressHydrationWarning>{openStatus.label}</span>
                </span>
                {venue.price && (
                  <>
                    <span aria-hidden="true" className="text-muted">
                      ·
                    </span>
                    <span className="text-muted">{venue.price}</span>
                  </>
                )}
                {venue.hot_30d && (
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent-ink">
                    Hot 30d ({venue.recent_30d_mentions})
                  </span>
                )}
                {liveWaitSummary && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-subtle border border-line px-2 py-0.5 text-[10px] font-semibold text-ink">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-2.5 h-2.5 shrink-0"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                    <span>
                      {liveWaitSummary.label} ({liveWaitSummary.reportCount})
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* S-C 4-Tile Quick-Action Dock: Book · Directions · Save · Meetup */}
          <div className="grid grid-cols-4 gap-2">
            {!resolvedBooking.isClosed &&
            ((resolvedBooking.mode === "embedded" &&
              resolvedBooking.embedUrl &&
              onOpenBookingModal) ||
              (resolvedBooking.mode !== "walk_in" &&
                isSafeHttpUrl(directBookUrl))) ? (
              <button
                type="button"
                title="Jump to live times & availability"
                aria-label="Times — jump to live slots & availability"
                onClick={scrollToBookingCard}
                className="btn-press flex min-w-0 min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink py-1.5 px-1 text-[11px] font-bold text-ink transition"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M8 2v4" />
                  <path d="M16 2v4" />
                  <rect width="18" height="18" x="3" y="4" rx="2" />
                  <path d="M3 10h18" />
                </svg>
                <span className="max-w-full truncate whitespace-nowrap">Times</span>
              </button>
            ) : isClosedPerm ? (
              <span className="flex min-w-0 min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line bg-subtle py-1.5 px-1 text-[11px] font-bold text-muted cursor-default">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                </svg>
                <span className="max-w-full truncate whitespace-nowrap">Closed</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={scrollToBookingCard}
                className="btn-press flex min-w-0 min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink py-1.5 px-1 text-[11px] font-bold text-ink transition"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M8 2v4" />
                  <path d="M16 2v4" />
                  <rect width="18" height="18" x="3" y="4" rx="2" />
                  <path d="M3 10h18" />
                </svg>
                <span className="max-w-full truncate whitespace-nowrap">Walk-In</span>
              </button>
            )}

            {safeDirectionsUrl ? (
              <a
                href={safeDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onRecordIntent?.(venue.id, "directions")}
                className="btn-press flex min-w-0 min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink py-1.5 px-1 text-[11px] font-bold text-ink transition"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polygon points="3 11 22 2 13 21 11 13 3 11" />
                </svg>
                <span className="max-w-full truncate whitespace-nowrap">Directions</span>
              </a>
            ) : (
              <span className="flex min-w-0 min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line bg-subtle py-1.5 px-1 text-[11px] font-bold text-muted cursor-default">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polygon points="3 11 22 2 13 21 11 13 3 11" />
                </svg>
                <span className="max-w-full truncate whitespace-nowrap">No Map</span>
              </span>
            )}

            <button
              type="button"
              aria-pressed={saved}
              onClick={() => onToggleSave(venue.id)}
              className={`btn-press flex min-w-0 min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border py-1.5 px-1 text-[11px] font-bold transition ${
                saved
                  ? "border-accent/75 bg-accent-soft text-accent-ink hover:border-accent"
                  : "border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink text-ink"
              }`}
            >
              <HeartIcon filled={saved} className="w-[14px] h-[14px]" />
              <span className="max-w-full truncate whitespace-nowrap">
                Save
              </span>
            </button>

            <button
              type="button"
              onClick={() => onHostMeetupAtVenue(venue)}
              className="btn-press flex min-w-0 min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink py-1.5 px-1 text-[11px] font-bold text-ink transition"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              <span className="max-w-full truncate whitespace-nowrap">
                Meetup
              </span>
            </button>
          </div>

          {venue.ownerUpdate?.venueNotes && (
            <div className="rounded-xl border border-matcha-border bg-matcha-soft/50 px-3.5 py-2.5 text-xs text-matcha-ink space-y-0.5">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider">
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

          {/* S-C Glanceable Metric Strip (hairline section directly on bg-sheet) */}
          {!isClosedPerm && (
            <div className="border-t border-line pt-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-muted">
                    BENCH
                  </span>
                  <BenchBadge
                    grade={bench.grade}
                    score={bench.score}
                    variant="compact"
                  />
                  <span aria-hidden="true" className="text-muted">
                    ·
                  </span>
                  <div className="inline-flex items-center gap-1 text-xs font-bold text-ink tabular">
                    <StarIcon className="w-3.5 h-3.5 text-honey" />
                    <span>{venue.google_rating ? venue.google_rating.toFixed(1) : "N/A"}</span>
                    <span className="font-normal text-muted">
                      (
                      {venue.google_reviews_label ? (
                        <>
                          {venue.google_reviews_label}
                          <span className="max-[379px]:hidden"> Google</span>
                        </>
                      ) : venue.google_reviews ? (
                        <>
                          {venue.google_reviews.toLocaleString()}
                          <span className="max-[379px]:hidden"> Google</span>
                        </>
                      ) : (
                        "Google"
                      )}
                      )
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-expanded={benchExpanded}
                  aria-controls={benchExpanded ? "venue-bench-breakdown" : undefined}
                  onClick={() => setBenchExpanded((v) => !v)}
                  className="btn-press group/bd -my-1.5 sm:my-0 inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] shrink-0 items-center py-1 [@media(pointer:fine)]:sm:py-0"
                >
                  <span className="inline-flex items-center gap-1 justify-center rounded-full border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink group-hover/bd:border-ink h-8 [@media(pointer:fine)]:sm:h-7 px-2.5 text-[11px] font-bold text-ink whitespace-nowrap transition">
                    {benchExpanded ? (
                      <>
                        Hide <span aria-hidden="true">▴</span>
                      </>
                    ) : (
                      <>
                        Score breakdown <span aria-hidden="true">▾</span>
                      </>
                    )}
                  </span>
                </button>
              </div>

              {!benchExpanded && (
                <div
                  aria-hidden="true"
                  className="grid gap-1 h-1.5"
                  style={{ gridTemplateColumns: "30fr 30fr 20fr 10fr 10fr" }}
                >
                  {(
                    [
                      [bench.breakdown.consensus, 30, "bg-matcha"],
                      [bench.breakdown.google, 30, "bg-matcha"],
                      [bench.breakdown.sentiment, 20, "bg-matcha"],
                      [bench.breakdown.buzz, 10, "bg-matcha"],
                      [bench.breakdown.access, 10, "bg-matcha"]
                    ] as const
                  ).map(([val, max, colorCls], idx) => (
                    <div
                      key={idx}
                      className="h-full rounded-full bg-line-strong overflow-hidden"
                    >
                      <div
                        className={`h-full rounded-full ${colorCls}`}
                        style={{
                          width: `${Math.max(0, Math.min(100, Math.round((val / max) * 100)))}%`
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}

              {benchExpanded && (
                <div id="venue-bench-breakdown" className="pt-1.5 space-y-1.5">
                  {(
                    [
                      ["Community Recs", bench.breakdown.consensus, 30],
                      ["Google × Volume", bench.breakdown.google, 30],
                      ["Diner Sentiment", bench.breakdown.sentiment, 20],
                      ["30d Buzz & Video", bench.breakdown.buzz, 10],
                      ["Walk & Deals", bench.breakdown.access, 10]
                    ] as const
                  ).map(([lbl, val, max]) => (
                    <div
                      key={lbl}
                      className="grid grid-cols-[118px_1fr_42px] items-center gap-2 text-[11px]"
                    >
                      <span className="font-semibold text-muted truncate">{lbl}</span>
                      <div
                        role="progressbar"
                        aria-label={lbl}
                        aria-valuemin={0}
                        aria-valuemax={max}
                        aria-valuenow={val}
                        className="h-1.5 rounded-full bg-line-strong overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-matcha"
                          style={{ width: `${Math.round((val / max) * 100)}%` }}
                        />
                      </div>
                      <span className="font-mono text-right font-semibold text-ink tabular">
                        {val}/{max}
                      </span>
                    </div>
                  ))}
                  {bench.reviewCount > 0 && (
                    <p className="text-[10.5px] text-matcha-ink font-semibold pt-1">
                      Includes {bench.reviewCount} live diner review
                      {bench.reviewCount === 1 ? "" : "s"}
                      {bench.userDelta !== 0
                        ? ` (${bench.userDelta > 0 ? "+" : ""}${bench.userDelta} Bench delta)`
                        : ""}
                      .
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Who's Been & Curator Proof Strip (hairline section directly on bg-sheet) */}
          {(() => {
            const recCount =
              allRecommenders.length > 0 ? allRecommenders.length : venue.citations;
            const whoRecommenders = allRecommenders.slice(0, 6);
            const reviewerNames = Array.from(
              new Set(userReviews.map((r) => r.authorName).filter(Boolean))
            ).slice(0, 3);
            return (
              <div className="border-t border-line pt-2 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap gap-y-1">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-muted shrink-0 whitespace-nowrap">
                    {reviewerNames.length === 0
                      ? "Who\u2019s been · Creators"
                      : "Who\u2019s been"}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {userReviews.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSheetTab("reviews")}
                        className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center text-[11px] font-bold text-matcha-ink shrink-0 whitespace-nowrap tabular hover:underline"
                      >
                        {`${userReviews.length} diner visit${userReviews.length === 1 ? "" : "s"}`}{" "}
                        <span aria-hidden="true">▸</span>
                      </button>
                    )}
                    {recCount > 0 ? (
                      <button
                        type="button"
                        aria-label={`${recCount} ${recCount === 1 ? "rec" : "recs"} · ${totalCreatorsPressCount} items — Open Creators & Press`}
                        onClick={() => triggerScrollToCreators()}
                        className="btn-press group/recs -my-1.5 sm:my-0 inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] shrink-0 items-center py-1 [@media(pointer:fine)]:sm:py-0"
                      >
                        <span className="inline-flex items-center gap-1 justify-center rounded-full border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink group-hover/recs:border-ink h-8 [@media(pointer:fine)]:sm:h-7 px-2.5 text-[11px] font-semibold text-ink whitespace-nowrap tabular transition">
                          {recCount} {recCount === 1 ? "rec" : "recs"} · {totalCreatorsPressCount} items{" "}
                          <span aria-hidden="true">▸</span>
                        </span>
                      </button>
                    ) : userReviews.length === 0 ? (
                      <button
                        type="button"
                        onClick={triggerScrollToReview}
                        className="btn-press group/first -my-1.5 sm:my-0 inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] shrink-0 items-center py-1 [@media(pointer:fine)]:sm:py-0"
                      >
                        <span className="inline-flex items-center gap-1 justify-center rounded-full border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink group-hover/first:border-ink h-8 [@media(pointer:fine)]:sm:h-7 px-2.5 text-[11px] font-semibold text-ink whitespace-nowrap transition">
                          Log first visit <span aria-hidden="true">▸</span>
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>
                {reviewerNames.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSheetTab("reviews")}
                    className="flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] items-center text-left text-[11px] font-semibold text-ink hover:text-accent truncate w-full"
                  >
                    <span className="truncate">
                      {reviewerNames.join(", ")}
                      {recCount > 0 ? ` · ${recCount} creator ${recCount === 1 ? "rec" : "recs"}` : ""}
                    </span>
                  </button>
                )}
                {whoRecommenders.length > 0 && (() => {
                  const desktopExtraCount = Math.max(0, allRecommenders.length - 4);
                  const mobileExtraCount = Math.max(0, allRecommenders.length - whoRecommenders.length);
                  return (
                  <div
                    data-no-sheet-drag="true"
                    className="no-scrollbar overscroll-x-contain flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-8 sm:flex-wrap sm:overflow-visible sm:pr-0 [mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent_100%)] sm:[mask-image:none] sm:[-webkit-mask-image:none]"
                  >
                    {whoRecommenders.map((h, idx) => (
                      <button
                        key={h.handle}
                        type="button"
                        onClick={() => triggerScrollToCreators(h.handle)}
                        title={`See ${h.handle} in Creators tab`}
                        className={`btn-press group/chip min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] shrink-0 items-center py-0.5 ${
                          idx >= 4 ? "inline-flex sm:hidden" : "inline-flex"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink group-hover/chip:border-ink h-8 [@media(pointer:fine)]:sm:h-7 pl-1 pr-2.5 text-[11px] font-semibold text-ink group-hover/chip:text-accent-ink transition">
                          <CreatorAvatar
                            handle={h.handle}
                            platform={h.platform}
                            size="xs"
                            decorative
                          />
                          <span className="max-w-[170px] truncate">{h.handle}</span>
                        </span>
                      </button>
                    ))}
                    {mobileExtraCount > 0 && (
                      <button
                        type="button"
                        onClick={() => triggerScrollToCreators()}
                        className="btn-press group/more inline-flex sm:hidden min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] shrink-0 items-center py-0.5"
                      >
                        <span className="inline-flex items-center justify-center rounded-full border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink group-hover/more:border-ink h-8 [@media(pointer:fine)]:sm:h-7 px-2.5 text-[11px] font-semibold text-muted group-hover/more:text-ink whitespace-nowrap transition">
                          +{mobileExtraCount} more
                        </span>
                      </button>
                    )}
                    {desktopExtraCount > 0 && (
                      <button
                        type="button"
                        onClick={() => triggerScrollToCreators()}
                        className="btn-press group/more hidden sm:inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] shrink-0 items-center py-0.5"
                      >
                        <span className="inline-flex items-center justify-center rounded-full border border-line-strong bg-surface shadow-[0_1px_2px_rgba(24,20,17,0.06)] hover:border-ink group-hover/more:border-ink h-8 [@media(pointer:fine)]:sm:h-7 px-2.5 text-[11px] font-semibold text-muted group-hover/more:text-ink whitespace-nowrap transition">
                          +{desktopExtraCount} more
                        </span>
                      </button>
                    )}
                  </div>
                  );
                })()}
              </div>
            );
          })()}

          {/* Progressive Section Switcher: Overview · Reviews · Creators */}
          <div
            role="tablist"
            aria-label="Venue detail sections"
            className="grid grid-cols-[0.82fr_0.96fr_1.22fr] sm:grid-cols-3 gap-1 rounded-full border border-line-strong bg-track p-1"
            onKeyDown={(e) => {
              const tabs: Array<"overview" | "reviews" | "creators"> = [
                "overview",
                "reviews",
                "creators"
              ];
              const currentIdx = tabs.indexOf(sheetTab);
              let nextIdx = -1;
              if (e.key === "ArrowRight") {
                nextIdx = (currentIdx + 1) % tabs.length;
              } else if (e.key === "ArrowLeft") {
                nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
              } else if (e.key === "Home") {
                nextIdx = 0;
              } else if (e.key === "End") {
                nextIdx = tabs.length - 1;
              }
              if (nextIdx >= 0) {
                e.preventDefault();
                setSheetTab(tabs[nextIdx]);
                tabRefs.current[nextIdx]?.focus();
              }
            }}
          >
            <button
              ref={(el) => {
                tabRefs.current[0] = el;
              }}
              id="venue-tab-overview"
              type="button"
              role="tab"
              aria-selected={sheetTab === "overview"}
              aria-controls="venue-tabpanel"
              tabIndex={sheetTab === "overview" ? 0 : -1}
              onClick={() => setSheetTab("overview")}
              className="-my-1.5 sm:my-0 inline-flex items-center justify-center min-w-0 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px]"
            >
              <span
                className={`inline-flex items-center justify-center w-full h-8 whitespace-nowrap rounded-full px-1.5 sm:px-2 text-[11px] sm:text-xs transition ${
                  sheetTab === "overview"
                    ? "bg-segment-active border border-line-strong shadow-xs text-ink font-bold"
                    : "font-medium text-muted hover:text-ink"
                }`}
              >
                Overview
              </span>
            </button>
            <button
              ref={(el) => {
                tabRefs.current[1] = el;
              }}
              id="venue-tab-reviews"
              type="button"
              role="tab"
              aria-selected={sheetTab === "reviews"}
              aria-controls="venue-tabpanel"
              tabIndex={sheetTab === "reviews" ? 0 : -1}
              onClick={() => setSheetTab("reviews")}
              className="-my-1.5 sm:my-0 inline-flex items-center justify-center min-w-0 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px]"
            >
              <span
                className={`inline-flex items-center justify-center w-full h-8 whitespace-nowrap rounded-full px-1.5 sm:px-2 text-[11px] sm:text-xs transition ${
                  sheetTab === "reviews"
                    ? "bg-segment-active border border-line-strong shadow-xs text-ink font-bold"
                    : "font-medium text-muted hover:text-ink"
                }`}
              >
                Reviews ({userReviews.length + mergedReviews.length})
              </span>
            </button>
            <button
              ref={(el) => {
                tabRefs.current[2] = el;
              }}
              id="venue-tab-creators"
              type="button"
              role="tab"
              aria-selected={sheetTab === "creators"}
              aria-controls="venue-tabpanel"
              tabIndex={sheetTab === "creators" ? 0 : -1}
              onClick={() => setSheetTab("creators")}
              className="-my-1.5 sm:my-0 inline-flex items-center justify-center min-w-0 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px]"
            >
              <span
                className={`inline-flex items-center justify-center w-full h-8 whitespace-nowrap rounded-full px-1.5 sm:px-2 text-[11px] sm:text-xs transition ${
                  sheetTab === "creators"
                    ? "bg-segment-active border border-line-strong shadow-xs text-ink font-bold"
                    : "font-medium text-muted hover:text-ink"
                }`}
              >
                <span className="truncate">
                  <span className="hidden min-[390px]:inline">
                    Creators &amp; Press
                  </span>
                  <span className="min-[390px]:hidden">Creators</span> (
                  {totalCreatorsPressCount})
                </span>
              </span>
            </button>
          </div>

          <div
            role="tabpanel"
            id="venue-tabpanel"
            aria-labelledby={`venue-tab-${sheetTab}`}
            className="space-y-3"
          >
          {sheetTab !== "creators" && (
            <>
              {sheetTab === "overview" && (
                <VenuePhotoGalleries
                  key={`photos-${venueCity}-${venue.id}`}
                  venue={venue}
                  photos={venuePhotos(venue)}
                  reviews={userReviews}
                  allowLocalConvex={allowLocalConvex}
                />
              )}
              {/* Know Before You Go (positive copy first) */}
              {sheetTab === "overview" && venue.tier !== "hq" && venue.tier !== "precinct" &&
                !venue.business_status?.startsWith("CLOSED") && venue.city && !venue.id.startsWith("custom-") &&
                <a className="inline-flex min-h-11 items-center text-sm font-semibold underline"
                  href={`/guide/${venueCity}/venue/${encodeURIComponent(venue.id)}`}>Restaurant guide and nearby places</a>}
              {sheetTab === "overview" && (
                <div className="pt-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-muted">
                      Know Before You Go
                    </h3>
                    <span className="text-[10.5px] font-semibold text-muted">
                      What to order &amp; queue tips
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-ink">{venue.tips}</p>
                  {venue.watch_out && (
                    <div className="rounded-xl bg-honey-soft border border-honey-border px-3 py-2 text-xs text-honey-ink flex items-start gap-2">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5" aria-hidden="true">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" x2="12" y1="8" y2="12" />
                        <line x1="12" x2="12.01" y1="16" y2="16" />
                      </svg>
                      <span>
                        <strong className="font-bold">Watch out:</strong>{" "}
                        {venue.watch_out}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {sheetTab === "overview" && (
                <>
                  <VenueMenu key={`menu-${venueCity}-${venue.id}`} venue={venue} />
                  {pilotEnabled("venues") && <VenueCorrection venue={venue} />}
                </>
              )}

              {/* Quick Access Booking & Party Stepper */}
              {sheetTab === "overview" && (
                <div
                  ref={bookingCardRef}
                  className="rounded-2xl border border-line bg-surface p-3.5 shadow-card space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                        Book a Table &amp; Check Calendar
                      </h3>
                      <p className="text-[11px] font-semibold text-matcha-ink">
                        {resolvedBooking.mode === "embedded"
                          ? `${resolvedBooking.provider || "Direct"} instant slots · Calendar check`
                          : resolvedBooking.mode === "external"
                            ? `${resolvedBooking.provider || "Venue Site"} reservation`
                            : `Walk-In Friendly${hoursMeta.quiet_window ? ` · ${hoursMeta.quiet_window}` : ""}`}
                      </p>
                    </div>
                    <div
                      role="group"
                      aria-label="Party size stepper"
                      className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-subtle p-0.5 text-xs font-bold text-ink"
                    >
                      <button
                        type="button"
                        aria-label="Decrease guests"
                        onClick={() => {
                          userEditedBookingRef.current = true;
                          setBookGuests((g) => Math.max(1, g - 1));
                        }}
                        className="min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[36px] [@media(pointer:fine)]:sm:min-w-[36px] [@media(pointer:fine)]:sm:h-9 [@media(pointer:fine)]:sm:w-9 inline-flex items-center justify-center rounded-full text-sm leading-none hover:bg-surface hover:text-accent"
                      >
                        −
                      </button>
                      <span aria-live="polite" className="tabular px-1.5">
                        {bookGuests} {bookGuests === 1 ? "guest" : "guests"}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase guests"
                        onClick={() => {
                          userEditedBookingRef.current = true;
                          setBookGuests((g) => Math.min(8, g + 1));
                        }}
                        className="min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[36px] [@media(pointer:fine)]:sm:min-w-[36px] [@media(pointer:fine)]:sm:h-9 [@media(pointer:fine)]:sm:w-9 inline-flex items-center justify-center rounded-full text-sm leading-none hover:bg-surface hover:text-accent"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {resolvedBooking.embedType === "sevenrooms" &&
                    (srSlotsLoading || srSlots.length > 0) && (
                      <div className="space-y-1.5 text-[11px]">
                        <div className="font-mono text-[11px] font-bold uppercase text-matcha-ink">
                          {srSlotsLoading
                            ? "Checking SevenRooms slots..."
                            : `Live SevenRooms slots (${bookGuests}p)`}
                        </div>
                        {srSlots.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {srSlots.map((slot) => (
                              <button
                                key={slot.time24}
                                type="button"
                                aria-label={`Book ${slot.label} for ${bookGuests} guests`}
                                onClick={() => {
                                  const slotIso = `${normalizedDt.date}T${slot.time24}`;
                                  userEditedBookingRef.current = true;
                                  setBookDateTime(slotIso);
                                  setBookTimeEdited(true);
                                  onRecordIntent?.(venue.id, "booking");
                                  onTrackIntegrationClick?.("sevenrooms_slot", venue);
                                  onOpenBookingModal?.(venue, {
                                    dateTimeLocal: slotIso,
                                    guests: bookGuests
                                  });
                                }}
                                title={slot.shift ? `${slot.shift} — book in-app` : "Book in-app"}
                                className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border px-3 py-1 font-mono text-[11px] font-bold transition bg-matcha-soft text-matcha-ink border-matcha-border hover:bg-matcha hover:text-white"
                              >
                                {slot.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                  {otInfo?.availableSlots && otInfo.availableSlots.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-mono text-[11px] font-bold uppercase text-matcha-ink">
                        Live OpenTable slots:
                      </span>
                      {otInfo.availableSlots.map((slot) => (
                        <a
                          key={slot}
                          href={openTableBookingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onTrackIntegrationClick?.("opentable_slot", venue)}
                          className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-matcha bg-matcha-soft px-3 py-1 font-mono text-[11px] font-bold text-matcha-ink hover:bg-matcha hover:text-white"
                        >
                          {slot}
                        </a>
                      ))}
                    </div>
                  )}

                  <div>
                    <input
                      type="datetime-local"
                      aria-label="Booking date and time"
                      value={syncedBookingDateTime}
                      onChange={(e) => {
                        userEditedBookingRef.current = true;
                        setBookDateTime(e.target.value);
                        setBookTimeEdited(true);
                      }}
                      className="w-full min-h-[44px] rounded-xl border border-line-strong bg-subtle px-3 py-1.5 text-base sm:text-xs text-ink focus:border-accent focus:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    />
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
                        className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center text-[11px] font-semibold text-accent underline"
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
                              dateTimeLocal: syncedBookingDateTime,
                              guests: bookGuests
                            });
                          }}
                          className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full border border-line-strong bg-subtle px-4 py-1.5 text-xs font-bold text-ink hover:border-accent transition"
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
                            className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center gap-1 px-2 text-xs font-semibold text-muted hover:text-ink underline"
                          >
                            Open {resolvedBooking.provider || "Booking"}{" "}
                            <span aria-hidden="true">↗</span>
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
                                dateTimeLocal: syncedBookingDateTime,
                                guests: bookGuests,
                                provider: resolvedBooking.provider || "SevenRooms",
                                bookingUrl:
                                  resolvedBooking.externalUrl || venue.urls.google_maps_exact,
                                createdAt: Date.now()
                              })
                            }
                            className={`btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full border px-3 py-1.5 text-xs font-semibold ${
                              isCurrentBookingSaved
                                ? "bg-matcha text-white border-matcha"
                                : "border-line-strong bg-subtle text-ink hover:border-ink"
                            }`}
                          >
                            {isCurrentBookingSaved ? "✓ Saved" : "Save Booking"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            downloadBookingIcs(venue, syncedBookingDateTime, bookGuests)
                          }
                          className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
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
                          className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center gap-1 rounded-full border border-line-strong bg-subtle px-4 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                        >
                          Reserve on {resolvedBooking.provider || "Venue Site"} ({bookGuests}){" "}
                          <span aria-hidden="true">↗</span>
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
                                dateTimeLocal: syncedBookingDateTime,
                                guests: bookGuests,
                                provider: resolvedBooking.provider || "Direct",
                                bookingUrl: resolvedBooking.externalUrl!,
                                createdAt: Date.now()
                              })
                            }
                            className={`btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full border px-3 py-1.5 text-xs font-semibold ${
                              isCurrentBookingSaved
                                ? "bg-matcha text-white border-matcha"
                                : "border-line-strong bg-subtle text-ink hover:border-ink"
                            }`}
                          >
                            {isCurrentBookingSaved ? "✓ Saved" : "Save Booking"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            downloadBookingIcs(venue, syncedBookingDateTime, bookGuests)
                          }
                          className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                        >
                          + .ics
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          downloadBookingIcs(venue, syncedBookingDateTime, bookGuests)
                        }
                        className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                      >
                        Add Visit to Calendar (.ics)
                      </button>
                    )}
                  </div>

                  {resolvedBooking.note && !resolvedBooking.isClosed && (
                    <div className="text-[11px] text-muted">{resolvedBooking.note}</div>
                  )}

                  {resolvedBooking.mode !== "walk_in" &&
                    resolvedBooking.mode !== "embedded" &&
                    !(resolvedBooking.mode === "external" && Boolean(resolvedBooking.externalUrl)) &&
                    (() => {
                      const primaryProviderNorm = (
                        resolvedBooking.provider || ""
                      )
                        .trim()
                        .toLowerCase();
                      const showOpenTable =
                        resolvedBooking.embedType !== "opentable" &&
                        !primaryProviderNorm.includes("opentable");
                      const showResy = !primaryProviderNorm.includes("resy");
                      if (!showOpenTable && !showResy) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-line text-[11px]">
                          <span className="font-mono text-[11px] font-bold uppercase text-muted mr-1">
                            Also check:
                          </span>
                          {showOpenTable && (
                            <a
                              href={openTableBookingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                onTrackIntegrationClick?.("opentable", venue)
                              }
                              className="btn-press group/ot inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0"
                            >
                              <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent-soft h-8 [@media(pointer:fine)]:sm:h-7 px-3 font-semibold text-accent-ink group-hover/ot:border-accent transition">
                                OpenTable ({bookGuests}p)
                              </span>
                            </a>
                          )}
                          {showResy && (
                            <a
                              href={resyBookingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                onTrackIntegrationClick?.("resy", venue)
                              }
                              className="btn-press group/resy inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0"
                            >
                              <span className="inline-flex items-center rounded-full border border-line-strong bg-subtle h-8 [@media(pointer:fine)]:sm:h-7 px-3 font-semibold text-ink group-hover/resy:border-ink transition">
                                Resy
                              </span>
                            </a>
                          )}
                        </div>
                      );
                    })()}
                </div>
              )}

              {/* Venue Pros Highlights (below Quick Book) */}
              {sheetTab === "overview" && venue.pros.length > 0 && (
                <ul className="space-y-1 text-xs text-ink pt-0.5">
                  {venue.pros.map((pro) => (
                    <li
                      key={pro}
                      className="flex items-start gap-2 leading-snug"
                    >
                      <span
                        aria-hidden="true"
                        className="font-bold text-matcha shrink-0 select-none"
                      >
                        +
                      </span>
                      <span>{pro}</span>
                    </li>
                  ))}
                </ul>
              )}

              {/* Full Photo Grid when in Reviews tab */}
              {sheetTab === "reviews" && galleryPhotos.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {galleryPhotos.slice(0, 6).map((photo, idx) => (
                    <figure
                      key={`${photo.url}-${idx}`}
                      className={`group relative overflow-hidden rounded-xl border border-line bg-surface ${
                        idx === 0 && Math.min(galleryPhotos.length, 6) % 2 === 1
                          ? "col-span-2"
                          : ""
                      }`}
                    >
                      <button
                        type="button"
                        aria-label={`Enlarge photo: ${photo.caption}`}
                        onClick={() =>
                          setLightboxPhoto({
                            url: photo.url,
                            caption: photo.caption
                          })
                        }
                        className="block w-full cursor-zoom-in text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                      >
                        <img
                          src={photo.url}
                          alt={photo.caption}
                          referrerPolicy="no-referrer"
                          className="h-44 w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                      </button>
                      {photo.isUserPhoto && (
                        <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-matcha px-2 py-0.5 text-[10px] font-bold text-white">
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
            </>
          )}

          {sheetTab === "overview" && (
            <>
              {/* Direct Action Links */}
              {isSafeHttpUrl(venue.urls.google_maps_exact) && (
                <div>
                  <a
                    href={venue.urls.google_maps_exact}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-press flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[38px] w-full items-center justify-center rounded-xl bg-ink px-3 py-3 text-xs font-semibold text-white hover:bg-ink-2"
                  >
                    Open in Google Maps
                  </a>
                </div>
              )}

              {/* Practical Info: Live OpenStreetMap Amenity & Contact Bar + Delivery & Ride Deep-Links */}
              <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                    Practical Info &amp; Getting There
                  </h3>
                  <span className="font-mono text-[10px] font-semibold text-muted">
                    {integrationsLoading
                      ? "Checking OSM..."
                      : osmInfo
                        ? "OpenStreetMap Data"
                        : "Synced Deep-Links"}
                  </span>
                </div>

                {osmInfo && (
                  <div className="rounded-xl border border-matcha-border bg-matcha-soft/50 px-3 py-2.5 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase text-matcha-ink">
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
                                className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] items-center px-1 font-semibold text-ink underline hover:text-accent"
                              >
                                Website (OSM · {hostLabel})
                              </a>
                            );
                          })()}
                        {sanitizePhoneHref(osmInfo.phone) && (
                          <a
                            href={sanitizePhoneHref(osmInfo.phone)!}
                            onClick={() => onTrackIntegrationClick?.("phone", venue)}
                            className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] items-center px-1 font-semibold text-ink underline hover:text-accent"
                          >
                            {osmInfo.phone}
                          </a>
                        )}
                        {isSafeProviderUrl(osmInfo.osmUrl, ["openstreetmap.org"]) && (
                          <a
                            href={osmInfo.osmUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] items-center px-1 text-muted underline hover:text-ink"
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

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-mono text-[11px] font-bold uppercase text-muted mr-0.5">
                    {venue.category === "Beaches & Ocean Pools" ||
                    venue.category === "Walks & Sights"
                      ? "Get There:"
                      : "Order / Ride:"}
                  </span>
                  {venue.category !== "Beaches & Ocean Pools" &&
                    venue.category !== "Walks & Sights" && (
                      <>
                        <a
                          href={venue.urls.ubereats_search}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onTrackIntegrationClick?.("ubereats", venue)}
                          className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-matcha-border bg-matcha-soft px-3 py-1 font-semibold text-matcha-ink hover:border-matcha"
                        >
                          Uber Eats AU
                        </a>
                        <a
                          href={venue.urls.doordash_search}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onTrackIntegrationClick?.("doordash", venue)}
                          className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-semibold text-ink hover:border-ink"
                        >
                          DoorDash AU
                        </a>
                      </>
                    )}
                  <a
                    href={venue.urls.uber_ride}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackIntegrationClick?.("uber_ride", venue)}
                    className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-ink px-3 py-1 font-semibold text-white hover:bg-ink-2"
                  >
                    Uber Ride Here
                  </a>
                  <a
                    href={venue.urls.apple_maps}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-medium text-ink hover:border-ink"
                  >
                    Apple Maps
                  </a>
                  <a
                    href={venue.urls.osm_map}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-medium text-ink hover:border-ink"
                  >
                    OpenStreetMap
                  </a>
                </div>
              </div>

              {/* Interactive 17-Hour Opening & Busy Scrubber */}
              <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                suppressHydrationWarning
                className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted"
              >
                Busyness Scrubber ({cityClock.formattedTime})
              </h3>
              <span className="rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 font-mono text-[10px] font-bold text-accent-ink tabular">
                {scrubHour ? (
                  `${formatHourFloat(scrubHour.hr)} · ${
                    scrubHour.val === 0 ? "Closed" : `${scrubHour.val}% busy`
                  }`
                ) : (
                  <>
                    {hoursMeta.verified ? "Listed hours" : "Typical"} · Slide hour
                  </>
                )}
              </span>
            </div>

            <p className="text-xs font-semibold text-ink">{hoursMeta.summary}</p>

            <div>
              <div
                aria-hidden="true"
                className="flex items-end gap-1 h-16 pt-2"
              >
                {hoursMeta.busy_bars.map((val, idx) => {
                  const hourNum = 6 + idx;
                  const isNow = hourNum === cityClock.hourInt;
                  const isScrub = scrubHour?.hr === hourNum;
                  const hPct = Math.max(8, val);
                  return (
                    <div
                      key={BUSY_HOURS_LABELS[idx]}
                      className="flex-1 flex flex-col items-center justify-end h-full px-[1px]"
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
                    </div>
                  );
                })}
              </div>
              {(() => {
                const defaultBusyHr = Math.min(22, Math.max(6, cityClock.hourInt));
                const activeBusyHr = scrubHour ? scrubHour.hr : defaultBusyHr;
                const activeBusyVal = scrubHour
                  ? scrubHour.val
                  : (hoursMeta.busy_bars[activeBusyHr - 6] ?? 0);
                return (
                  <input
                    type="range"
                    min={6}
                    max={22}
                    step={1}
                    value={activeBusyHr}
                    aria-label="Inspect busyness by hour"
                    aria-valuetext={`${BUSY_HOURS_LABELS[activeBusyHr - 6] ?? formatHourFloat(activeBusyHr)}: ${
                      activeBusyVal === 0 ? "Closed" : `${activeBusyVal}% busy`
                    }`}
                    onChange={(e) => {
                      const hr = Number(e.target.value);
                      const idx = Math.max(0, Math.min(16, hr - 6));
                      setScrubHour({ hr, val: hoursMeta.busy_bars[idx] ?? 0 });
                    }}
                    className="mt-1.5 block w-full min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] cursor-pointer accent-accent"
                  />
                );
              })()}
              <div className="flex justify-between text-[9.5px] font-mono text-muted">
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

              {similarVenues.length > 0 && (
                <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-2.5">
                  <div>
                    <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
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
                        className="btn-press min-h-[44px] text-left rounded-xl border border-line-strong bg-subtle p-2.5 hover:border-ink transition space-y-1"
                      >
                        <div className="text-xs font-bold text-ink truncate">
                          {sim.name}
                        </div>
                        <div className="text-[10.5px] font-semibold text-matcha-ink truncate">
                          {reason}
                        </div>
                        <div className="text-[10px] text-muted truncate">
                          {sim.cuisine} · {sim.walk_min}m from {cityCfg.hubShort}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {sheetTab === "reviews" && (
            <>
              {/* Diner Reviews & Photos on this Restaurant (above composer) */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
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

            {isConvexLive && <ApprovedMentions venueId={venue.id} />}
            {userReviews.length === 0 ? (
              mergedReviews.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line bg-subtle px-3 py-3 text-xs text-muted">
                  No diner reviews yet for {venue.name}. Be the first to rate it and attach a dish photo below!
                </p>
              ) : null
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

          {mergedReviews.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
              <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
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
                            className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] items-center px-1 text-[10px] font-semibold text-accent underline"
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

              {/* Rate, Review, Check-In & Save to List */}
          <form
            ref={reviewFormRef}
            onSubmit={handleSaveReview}
            className="scroll-mt-16 rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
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
                  className={`btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-xl border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                    gpsVerifiedDraft
                      ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                      : "bg-subtle border-line-strong text-ink hover:border-ink"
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
                      aria-expanded={logNewVisit}
                      disabled={reviewBusy}
                      onClick={() => {
                        const next = !logNewVisit;
                        setLogNewVisit(next);
                        setTriedNote(next ? "" : (triedEntry.note ?? ""));
                        dirtyDraftRef.current = next;
                      }}
                      className={`btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-xl border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                        logNewVisit
                          ? "bg-accent text-white border-accent"
                          : "bg-subtle border-line-strong text-ink hover:border-ink"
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
                      className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center px-1.5 text-[11px] text-muted underline disabled:opacity-50"
                    >
                      Delete visit
                    </button>
                  </>
                )}
              </div>
            </div>

            {gpsStatus && (
              <div
                role="status"
                aria-live="polite"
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
                    className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-lg bg-accent px-3 py-1 font-bold text-white"
                  >
                    Sign in
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="flex items-center gap-1"
                role="radiogroup"
                aria-label="Star rating"
                onKeyDown={(e) => {
                  if (reviewBusy) return;
                  let nextRating: number | null = null;
                  if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                    nextRating = triedRating >= 5 ? 1 : triedRating + 1;
                  } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                    nextRating = triedRating <= 1 ? 5 : triedRating - 1;
                  } else if (e.key === "Home") {
                    nextRating = 1;
                  } else if (e.key === "End") {
                    nextRating = 5;
                  }
                  if (nextRating !== null) {
                    e.preventDefault();
                    dirtyDraftRef.current = true;
                    setTriedRating(nextRating);
                    starRefs.current[nextRating - 1]?.focus();
                  }
                }}
              >
                {[1, 2, 3, 4, 5].map((n, idx) => (
                  <button
                    key={n}
                    ref={(el) => {
                      starRefs.current[idx] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={n === triedRating}
                    tabIndex={n === triedRating ? 0 : -1}
                    disabled={reviewBusy}
                    onClick={() => {
                      dirtyDraftRef.current = true;
                      setTriedRating(n);
                    }}
                    aria-label={`${n} star${n === 1 ? "" : "s"}`}
                    className={`btn-press inline-flex items-center justify-center gap-0.5 min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[40px] [@media(pointer:fine)]:sm:min-w-[36px] px-2.5 rounded-lg border text-xs font-bold ${
                      n <= triedRating
                        ? "bg-honey-soft border-honey text-honey-ink"
                        : "bg-subtle border-line-strong text-muted"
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
                ref={reviewTextareaRef}
                rows={2}
                maxLength={500}
                aria-label={`Review notes for ${venue.name}`}
                value={triedNote}
                disabled={reviewBusy}
                onChange={(e) => {
                  dirtyDraftRef.current = true;
                  setTriedNote(e.target.value);
                }}
                placeholder={`What did you order at ${venue.name}? Worth the walk, queue tips, standout dish...`}
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent resize-y"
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
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                Would you go again?
              </div>
              <div
                className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-1.5"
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
                      aria-pressed={selected}
                      disabled={reviewBusy}
                      onClick={() => {
                        dirtyDraftRef.current = true;
                        setWouldReturn((prev) =>
                          prev === opt.id ? undefined : opt.id
                        );
                      }}
                      className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border px-1.5 sm:px-2.5 py-2 text-[10.5px] sm:text-[11px] font-semibold leading-tight transition ${
                        selected
                          ? opt.activeCls
                          : "bg-subtle border-line-strong text-muted hover:border-ink hover:text-ink"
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
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                  Who did you go with? (Private to your Passport)
                </span>
                <button
                  type="button"
                  aria-pressed={companions.length === 0}
                  disabled={reviewBusy}
                  onClick={() => {
                    dirtyDraftRef.current = true;
                    setCompanions([]);
                    setCompanionInput("");
                  }}
                  className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0"
                >
                  <span
                    className={`inline-flex items-center rounded-full border h-7 sm:h-6 px-2.5 text-[11px] font-semibold ${
                      companions.length === 0
                        ? "bg-ink text-white border-ink"
                        : "bg-subtle text-muted border-line-strong hover:text-ink"
                    }`}
                  >
                    Solo
                  </span>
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
                      className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0"
                      title={`Remove ${person}`}
                    >
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft border border-accent/25 h-8 [@media(pointer:fine)]:sm:h-7 px-2.5 text-[11px] font-semibold text-accent-ink">
                        <span className="sr-only">Remove </span>@{person}{" "}
                        <span aria-hidden="true">×</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex gap-1.5">
                <input
                  type="text"
                  maxLength={48}
                  aria-label="Dining companion name or handle"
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
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-line-strong bg-subtle px-3 py-1.5 text-base sm:text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
                <button
                  type="button"
                  disabled={reviewBusy || !companionInput.trim()}
                  onClick={commitCompanionInput}
                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-xl border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink disabled:opacity-40"
                >
                  + Add
                </button>
              </div>

              {recentCompanions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  <span className="text-[11px] text-muted">Recent:</span>
                  {recentCompanions.slice(0, 6).map((person) => {
                    const active = companions.some(
                      (c) => c.toLowerCase() === person.toLowerCase()
                    );
                    return (
                      <button
                        key={person}
                        type="button"
                        aria-pressed={active}
                        disabled={reviewBusy}
                        onClick={() => toggleCompanionChip(person)}
                        className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0"
                      >
                        <span
                          className={`inline-flex items-center rounded-full border h-8 [@media(pointer:fine)]:sm:h-7 px-2.5 text-[11px] font-medium ${
                            active
                              ? "bg-accent text-white border-accent"
                              : "bg-subtle text-muted border-line-strong hover:text-ink"
                          }`}
                        >
                          {active ? "✓ " : "+ "}
                          {person}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Standout Dishes & Live Wait Check-In */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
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
                        className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0"
                      >
                        <span className="inline-flex items-center gap-1 rounded-full bg-honey-soft border border-honey-border h-8 [@media(pointer:fine)]:sm:h-7 px-2.5 text-[11px] font-semibold text-honey-ink">
                          <span className="sr-only">Remove </span>
                          <span aria-hidden="true">🍽 </span>
                          {dish} <span aria-hidden="true">×</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={40}
                    aria-label="Standout dish ordered"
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
                    className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  />
                  <button
                    type="button"
                    disabled={reviewBusy || !dishInput.trim()}
                    onClick={commitDishInput}
                    className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-xl border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink disabled:opacity-40"
                  >
                    + Dish
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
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
                        aria-pressed={active}
                        disabled={reviewBusy}
                        onClick={() =>
                          setWaitTier((prev) =>
                            prev === opt.id ? undefined : opt.id
                          )
                        }
                        className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border px-2 py-2 text-[11px] font-semibold ${
                          active
                            ? opt.id === "no_wait"
                              ? "bg-matcha-soft border-matcha text-matcha-ink"
                              : opt.id === "wait_15"
                                ? "bg-honey-soft border-honey text-honey-ink"
                                : "bg-rush-soft border-rush text-rush-ink"
                            : "bg-subtle border-line-strong text-muted hover:text-ink"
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
                <label className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-line-strong bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink focus-within:ring-2 focus-within:ring-accent">
                  <CameraIcon className="w-3.5 h-3.5 text-accent" />
                  <span>{activePhotoPreview ? "Change photo" : "Add photo"}</span>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    aria-label="Upload review photo"
                    disabled={reviewBusy}
                    onChange={handlePhotoChange}
                    className="sr-only"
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
                      className="h-11 w-11 sm:h-10 sm:w-10 overflow-hidden rounded-lg border border-line bg-subtle"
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
                      className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center text-[11px] font-semibold text-muted underline hover:text-ink"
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
                    className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[38px] rounded-xl border border-accent/75 bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-ink hover:border-accent"
                  >
                    {shareInviteCopied ? "✓ Meal Invite Copied" : "Share Meal Invite"}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={reviewBusy}
                  className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[38px] rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 ${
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
                <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                  Your Visit History ({triedEntry.visitCount ?? triedEntry.visitHistory.length} visits)
                </div>
                <div
                  data-modal-scroll="true"
                  className="space-y-1 max-h-32 overflow-y-auto overscroll-contain touch-pan-y"
                >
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
              <p
                role="alert"
                className="rounded-xl bg-closed-soft border border-closed-border px-3 py-2 text-[11px] font-semibold text-closed-ink"
              >
                {reviewError}
              </p>
            )}

            {showListPrompt &&
              renderListPickerCard(
                "visit",
                () => setShowListPrompt(false),
                listPromptRef
              )}
          </form>

          {/* Cross-Platform Ratings & Press Guides */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                Cross-Platform Ratings &amp; Press Guides
              </h3>
              <span className="font-mono text-[10px] font-semibold text-muted">
                {integrationsLoading
                  ? "Checking Yelp & OpenTable..."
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
                className="rounded-xl border border-line-strong bg-subtle p-2.5 hover:border-ink transition"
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
                  {yelpInfo?.reviewCount ? (
                    `${yelpInfo.reviewCount.toLocaleString()} reviews${yelpInfo.price ? ` · ${yelpInfo.price}` : ""}`
                  ) : (
                    <>
                      Reviews &amp; photos <span aria-hidden="true">→</span>
                    </>
                  )}
                </div>
              </a>

              <a
                href={openTableBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("opentable", venue)}
                className="rounded-xl border border-accent/75 bg-accent-soft/60 p-2.5 hover:border-accent transition"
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
                  Book {bookGuests}p · {syncedBookingFullTime}{" "}
                  <span aria-hidden="true">→</span>
                </div>
              </a>

              {zomatoInfo?.rating ? (
                <a
                  href={
                    isSafeProviderUrl(zomatoInfo?.url, ["zomato.com"])
                      ? zomatoInfo.url
                      : venue.urls.zomato_search
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("zomato", venue)}
                  className="rounded-xl border border-line-strong bg-subtle p-2.5 hover:border-ink transition"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-ink">Zomato</span>
                    <span className="rounded-full bg-matcha-soft border border-matcha-border px-1.5 py-0.5 text-[10px] font-bold text-matcha-ink tabular">
                      {zomatoInfo.rating.toFixed(1)}★
                    </span>
                  </div>
                  <div className="mt-1 text-[10.5px] text-muted truncate">
                    {zomatoInfo.reviewCount || "Rated"} votes
                  </div>
                </a>
              ) : null}

              <a
                href={
                  isSafeProviderUrl(fsqInfo?.url, ["foursquare.com"])
                    ? fsqInfo!.url
                    : venue.urls.foursquare_search
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("foursquare", venue)}
                className="rounded-xl border border-line-strong bg-subtle p-2.5 hover:border-ink transition"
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
                  {fsqInfo?.tastes?.length ? (
                    fsqInfo.tastes.slice(0, 2).join(", ")
                  ) : (
                    <>
                      City Guide &amp; tips <span aria-hidden="true">→</span>
                    </>
                  )}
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
                className="rounded-xl border border-line-strong bg-subtle p-2.5 hover:border-ink transition"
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
                  {taInfo?.reviewCount ? (
                    `${taInfo.reviewCount.toLocaleString()} reviews`
                  ) : (
                    <>
                      Traveler rankings <span aria-hidden="true">→</span>
                    </>
                  )}
                </div>
              </a>

              <a
                href={resyBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("resy", venue)}
                className="rounded-xl border border-line-strong bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">Resy</span>
                  <span className="rounded-full bg-surface border border-line px-1.5 py-0.5 text-[9px] font-semibold text-muted">
                    Tables
                  </span>
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  Check {bookGuests} seats <span aria-hidden="true">→</span>
                </div>
              </a>
            </div>

            {/* Editorial Guides & Global Rankings */}
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-mono text-[11px] font-bold uppercase text-muted mr-0.5">
                  Guides:
                </span>
                <a
                  href={venue.urls.broadsheet_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("broadsheet", venue)}
                  className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-medium text-ink hover:border-ink"
                >
                  Broadsheet
                </a>
                <a
                  href={venue.urls.goodfood_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("goodfood", venue)}
                  className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-medium text-ink hover:border-ink"
                >
                  Good Food
                </a>
                <a
                  href={venue.urls.timeout_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("timeout", venue)}
                  className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-medium text-ink hover:border-ink"
                >
                  Time Out
                </a>
                <a
                  href={venue.urls.concrete_playground_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("concrete_playground", venue)}
                  className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-medium text-ink hover:border-ink"
                >
                  Concrete Playground
                </a>
                <a
                  href={venue.urls.gourmet_traveller_search || buildGourmetTravellerUrl(venue.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("gourmet_traveller", venue)}
                  className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-medium text-ink hover:border-ink"
                >
                  Gourmet Traveller
                </a>
                <a
                  href={venue.urls.urban_list_search || buildUrbanListUrl(venue.name, venueCity)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("urban_list", venue)}
                  className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-medium text-ink hover:border-ink"
                >
                  Urban List
                </a>
                <a
                  href={venue.urls.sitchu_search || buildSitchuUrl(venue.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("sitchu", venue)}
                  className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-line-strong bg-subtle px-3 py-1 font-medium text-ink hover:border-ink"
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
                      className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-honey-border bg-honey-soft px-3 py-1 font-semibold text-honey-ink hover:border-honey"
                    >
                      World&apos;s 101 Best Burgers
                    </a>
                    <a
                      href={venue.urls.burgerdudes_url || BURGERDUDES_BEST_BURGERS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrackIntegrationClick?.("burgerdudes", venue)}
                      className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center rounded-full border border-honey-border bg-honey-soft px-3 py-1 font-semibold text-honey-ink hover:border-honey"
                    >
                      Burgerdudes
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>
            </>
          )}

          {sheetTab === "creators" && (
            <div className="grid grid-cols-2 gap-2">
              <a
                href={venue.urls.instagram_direct}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-press flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[38px] items-center justify-center rounded-xl border border-accent/75 bg-accent-soft px-3 py-3 text-xs font-semibold text-accent-ink hover:border-accent"
              >
                {venue.instagram_handle
                  ? `IG @${venue.instagram_handle}`
                  : "Open Instagram"}
              </a>
              <a
                href={venue.urls.tiktok_search}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-press flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[38px] items-center justify-center rounded-xl border border-line-strong bg-surface px-3 py-3 text-xs font-semibold text-ink hover:border-ink"
              >
                TikTok Places
              </a>
            </div>
          )}

          {sheetTab === "creators" && allRecommenders.length > 0 && (
              <div
                id="venue-creators-section"
                className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                    Recommended By ({allRecommenders.length})
                  </h3>
                  {highlightedCreatorHandle && (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent-ink">
                      <span>Showing {highlightedCreatorHandle}</span>
                      <button
                        type="button"
                        onClick={() => setHighlightedCreatorHandle(null)}
                        className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[24px] items-center px-1 font-bold underline hover:text-ink"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {allRecommenders.map((h) => {
                    const isHighlighted =
                      Boolean(highlightedCreatorHandle) &&
                      highlightedCreatorHandle!.toLowerCase() ===
                        h.handle.toLowerCase();
                    return (
                      <div
                        key={h.handle}
                        data-creator-handle={h.handle}
                        className={`inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] items-center gap-2 rounded-full border pl-1.5 pr-3 py-0.5 text-xs transition ${
                          isHighlighted
                            ? "border-accent bg-accent-soft ring-2 ring-accent/35"
                            : "border-line bg-subtle"
                        }`}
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
                          className={`inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center font-semibold transition ${
                            isHighlighted
                              ? "text-accent-ink"
                              : "text-ink hover:text-accent"
                          }`}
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
                              className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center px-1 text-[11px] text-accent underline"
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
                    );
                  })}
                </div>
              </div>
          )}
          {/* Auto-pulled Videos + Embedder (Creators tab) */}
          {sheetTab === "creators" && (
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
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
                            aria-pressed={active}
                            onClick={() => setMediaFilter(pill.id)}
                            className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center py-1 [@media(pointer:fine)]:sm:py-0"
                          >
                            <span
                              className={`inline-flex items-center rounded-full h-8 sm:h-7 px-3 text-[11px] font-semibold transition-colors ${
                                active
                                  ? "bg-ink text-white"
                                  : "border border-line-strong bg-subtle text-muted hover:text-ink"
                              }`}
                            >
                              {pill.label}
                            </span>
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
                            data-no-sheet-drag="true"
                            className="overflow-hidden rounded-xl border border-line bg-subtle"
                          >
                            <iframe
                              src={v.embedUrl}
                              title={v.caption || `${venue.name} TikTok review`}
                              loading="lazy"
                              sandbox="allow-scripts allow-same-origin allow-presentation"
                              referrerPolicy="no-referrer"
                              className="w-full h-[340px] sm:h-[460px] [@media(max-height:500px)]:h-[200px]"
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
                                  className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center gap-1 px-1 text-accent font-semibold hover:underline shrink-0"
                                >
                                  {v.author || "@tiktok"}{" "}
                                  <span aria-hidden="true">↗</span>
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
                            data-no-sheet-drag="true"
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
                              className="w-full h-[340px] sm:h-[460px] [@media(max-height:500px)]:h-[200px]"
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
                                  className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center gap-1 px-1 text-accent font-semibold hover:underline shrink-0"
                                >
                                  {r.author || "Instagram"}{" "}
                                  <span aria-hidden="true">↗</span>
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
                            data-no-sheet-drag="true"
                            className="overflow-hidden rounded-xl border border-line bg-subtle"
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
                                    ? "w-full max-w-[300px] h-[340px] sm:h-[460px] rounded-lg"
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
              <label
                htmlFor={socialEmbedInputId}
                className="block text-[11px] font-semibold text-ink"
              >
                Add a TikTok, Instagram Reel / Post, or YouTube Short for{" "}
                {venue.name}
              </label>
              <div className="flex gap-2">
                <input
                  id={socialEmbedInputId}
                  type="url"
                  aria-label={`Social video URL for ${venue.name}`}
                  value={socialUrl}
                  onChange={(e) => setSocialUrl(e.target.value)}
                  placeholder="https://youtube.com/shorts/... or tiktok.com/... or instagram.com/reel/..."
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-line-strong bg-subtle px-3 py-2.5 text-base sm:text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
                <button
                  type="submit"
                  disabled={embedding}
                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl bg-ink px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
                >
                  {embedding ? "..." : "Embed"}
                </button>
              </div>
              {embedMessage && (
                <p
                  role={embedIsError ? "alert" : "status"}
                  className="text-[11px] font-semibold text-accent-ink"
                >
                  {embedMessage}
                </p>
              )}
            </form>
          </div>
          )}

          {sheetTab === "creators" &&
            safeEditorialRefs.length > 0 && (
              <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted">
                    Press, Guides &amp; Global Rankings ({safeEditorialRefs.length})
                  </h3>
                  <span className="font-mono text-[11px] font-semibold text-muted">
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
                      className="block rounded-xl border border-line-strong bg-subtle p-3 hover:border-ink transition"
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
                          Read <span aria-hidden="true">↗</span>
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
            )}

          {sheetTab === "overview" && (
            <>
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
                  aria-pressed={verification?.status === "ok"}
                  onClick={() => onVerifyVenue(venue.id, "ok")}
                  className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full px-3 py-1.5 text-xs font-semibold border ${
                    verification?.status === "ok"
                      ? "bg-matcha text-white border-matcha"
                      : "bg-subtle text-ink border-line-strong hover:border-ink"
                  }`}
                >
                  Confirm Open
                </button>
                <button
                  type="button"
                  aria-pressed={verification?.status === "flag"}
                  onClick={() => onVerifyVenue(venue.id, "flag")}
                  className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full px-3 py-1.5 text-xs font-semibold border ${
                    verification?.status === "flag"
                      ? "bg-ink text-white border-ink"
                      : "bg-subtle text-ink border-line-strong hover:border-ink"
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
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-honey-ink">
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
                          announceCopy(`Coupon code ${offer.couponCode} copied.`);
                          if (copiedOfferTimerRef.current !== null) {
                            window.clearTimeout(copiedOfferTimerRef.current);
                          }
                          copiedOfferTimerRef.current = window.setTimeout(() => {
                            copiedOfferTimerRef.current = null;
                            if (!isMountedRef.current) return;
                            setCopiedOfferId((prev) =>
                              prev === offer.id ? null : prev
                            );
                          }, 2200);
                        }}
                        className="btn-press min-h-[44px] w-full rounded-xl border border-honey-border bg-honey-soft px-3 py-2 flex items-center justify-between gap-2 text-left hover:border-honey"
                      >
                        <div>
                          <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-honey-ink">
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
                              day: "numeric",
                              timeZone: cityCfg.timezone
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
                  className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[38px] items-center rounded-xl border border-line-strong bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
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
                      className={`btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[38px] items-center rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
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
                  className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[38px] items-center rounded-xl border border-line-strong bg-subtle px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink"
                >
                  Host Group Table
                </button>
              </div>
            </div>
          )}
            </>
          )}

          </div>

          {onReportVenueFeedback && (
            <button
              type="button"
              onClick={() => onReportVenueFeedback(venue)}
              className="btn-press min-h-[44px] w-full rounded-xl border border-line-strong bg-subtle py-2.5 text-xs font-semibold text-muted hover:border-ink hover:text-ink"
            >
              Wrong hours, closed, or spot tip? Report an update
            </button>
          )}
          {onClaimThisVenue &&
            venue.tier !== "hq" &&
            venue.tier !== "precinct" && (
              <button
                type="button"
                onClick={() => onClaimThisVenue(venue)}
                className="min-h-[44px] w-full rounded-xl border border-dashed border-line-strong bg-subtle/70 px-4 py-2.5 text-[11.5px] font-semibold text-muted hover:border-ink hover:text-ink transition"
              >
                Own or manage {venue.name}? Claim or update the listing{" "}
                <span aria-hidden="true">→</span>
              </button>
            )}
            </div>
              </div>
            </div>

        {/* Subtle fade above fixed bottom conversion bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none h-6 -mt-6 relative z-20 bg-gradient-to-t from-sheet/80 to-transparent"
        />

        {listPickerDockOpen && (
          <div
            id="venue-list-picker-dock"
            data-modal-scroll="true"
            className={`shrink-0 z-20 border-t border-line bg-sheet px-3 sm:px-4 pt-2.5 pb-1 ${
              keyboardOpen ? "max-h-[26dvh]" : "max-h-[42dvh]"
            } overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch]`}
          >
            {renderListPickerCard("dock", () => setListPickerDockOpen(false))}
          </div>
        )}

        {/* Child 3: Fixed Bottom Conversion Bar (outside scrollable body) */}
        <div
          data-venue-bottom-bar="true"
          className={`shrink-0 z-20 border-t border-line bg-sheet px-2.5 sm:px-4 py-3 ${
            keyboardOpen
              ? "hidden sm:grid pb-3"
              : "grid pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          } grid-cols-[minmax(0,1fr)_auto] gap-1 sm:gap-2 items-center shadow-[var(--wg-shadow-dock)]`}
        >
          {isClosedPerm ? (
            <span className="inline-flex h-11 min-w-0 items-center justify-center rounded-full border border-closed-border bg-closed-soft px-3.5 text-xs font-bold text-closed-ink whitespace-nowrap">
              Permanently Closed
            </span>
          ) : resolvedBooking.mode === "embedded" &&
            resolvedBooking.embedUrl &&
            onOpenBookingModal &&
            !resolvedBooking.isClosed ? (
            <button
              type="button"
              onClick={() => {
                onRecordIntent?.(venue.id, "booking");
                onTrackIntegrationClick?.("booking_in_app", venue);
                onOpenBookingModal(venue, {
                  dateTimeLocal: syncedBookingDateTime,
                  guests: bookGuests
                });
              }}
              className="btn-press inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full bg-accent px-2.5 sm:px-4 text-xs font-bold text-white hover:bg-accent-hover whitespace-nowrap"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
                <path d="M8 2v4" />
                <path d="M16 2v4" />
                <rect width="18" height="18" x="3" y="4" rx="2" />
                <path d="M3 10h18" />
              </svg>
              <span className="truncate">
                Book <span className="max-[379px]:hidden">{bookingDayLabel} </span>
                {syncedBookingCompactTime} · {bookGuests}p
              </span>
              <span className="sr-only">
                {" "}({bookGuests} {bookGuests === 1 ? "guest" : "guests"})
              </span>
            </button>
          ) : isSafeHttpUrl(resolvedBooking.externalUrl || directBookUrl) &&
            resolvedBooking.mode !== "walk_in" &&
            !resolvedBooking.isClosed ? (
            <a
              href={resolvedBooking.externalUrl || directBookUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                onRecordIntent?.(venue.id, "booking");
                onTrackIntegrationClick?.("booking", venue);
              }}
              className="btn-press inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full bg-accent px-2.5 sm:px-4 text-xs font-bold text-white hover:bg-accent-hover whitespace-nowrap"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
                <path d="M8 2v4" />
                <path d="M16 2v4" />
                <rect width="18" height="18" x="3" y="4" rx="2" />
                <path d="M3 10h18" />
              </svg>
              <span className="truncate">
                Book <span className="max-[379px]:hidden">{bookingDayLabel} </span>
                {syncedBookingCompactTime} · {bookGuests}p
                <span aria-hidden="true"> ↗</span>
              </span>
              <span className="sr-only">
                {" "}({bookGuests} {bookGuests === 1 ? "guest" : "guests"} via{" "}
                {resolvedBooking.provider || "Table"})
              </span>
            </a>
          ) : safeDirectionsUrl ? (
            <a
              href={safeDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRecordIntent?.(venue.id, "directions")}
              className="btn-press inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full bg-accent px-3.5 sm:px-4 text-xs font-bold text-white hover:bg-accent-hover whitespace-nowrap"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
                <polygon points="3 11 22 2 13 21 11 13 3 11" />
              </svg>
              <span className="truncate">Directions</span>
            </a>
          ) : (
            <button
              type="button"
              aria-label={triedEntry ? "Been — view or edit visit" : "Log Visit"}
              onClick={triggerScrollToReview}
              className="btn-press inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full bg-accent px-3.5 sm:px-4 text-xs font-bold text-white hover:bg-accent-hover whitespace-nowrap"
            >
              <span className="truncate">
                {triedEntry ? "✓ Been" : "Log Visit"}
              </span>
            </button>
          )}

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {!primaryIsVisitFallback && (
              <button
                type="button"
                onClick={triggerScrollToReview}
                className={`btn-press inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-full border px-1.5 min-[360px]:px-2 sm:px-3 text-[11px] min-[360px]:text-[11.5px] sm:text-xs font-bold whitespace-nowrap transition ${
                  triedEntry
                    ? "border-matcha-border bg-matcha-soft text-matcha-ink hover:border-matcha"
                    : "border-line-strong bg-surface text-ink hover:border-ink"
                }`}
              >
                {triedEntry ? (
                  <>
                    <span className="sm:hidden">✓ Been</span>
                    <span className="hidden sm:inline">✓ Been</span>
                  </>
                ) : (
                  <>
                    <span className="sm:hidden">+ Been</span>
                    <span className="hidden sm:inline">Log Visit</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              aria-expanded={listPickerDockOpen}
              aria-controls={listPickerDockOpen ? "venue-list-picker-dock" : undefined}
              title={isInAnyList ? `In ${venueListCount} list(s)` : undefined}
              onClick={() => {
                setListPromptMessage(null);
                setListPickerDockOpen((v) => !v);
              }}
              className={`btn-press inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-full border px-1.5 min-[360px]:px-2 sm:px-3 text-[11px] min-[360px]:text-[11.5px] sm:text-xs font-bold whitespace-nowrap transition ${
                listPickerDockOpen
                  ? "border-ink bg-subtle text-ink"
                  : isInAnyList
                    ? "border-accent/75 bg-accent-soft text-accent-ink hover:border-accent"
                    : "border-line-strong bg-surface text-ink hover:border-ink"
              }`}
            >
              {isInAnyList ? (
                <>
                  <span className="sm:hidden">In List</span>
                  <span className="hidden sm:inline">In List</span>
                </>
              ) : (
                <>
                  <span className="sm:hidden">+ List</span>
                  <span className="hidden sm:inline">Add List</span>
                </>
              )}
            </button>

            <button
              type="button"
              aria-label={shareCopied ? "Link copied" : "Share venue"}
              title={shareCopied ? "Link copied" : "Share venue"}
              onClick={handleShareVenue}
              className={`btn-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition ${
                shareCopied
                  ? "border-matcha-border bg-matcha-soft text-matcha-ink"
                  : "border-line-strong bg-surface text-ink hover:border-ink"
              }`}
            >
              {shareCopied ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                  <polyline points="16 6 12 2 8 6" />
                  <line x1="12" x2="12" y1="2" y2="15" />
                </svg>
              )}
            </button>
          </div>
          <span className="sr-only" role="status" aria-live="polite">
            {copyLiveMsg}
          </span>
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
        closeOnEscape
        adjustForKeyboard={false}
      >
        {({ handleClose }) =>
          lightboxPhoto ? (
            <div className="anim-modal-fade relative z-10 max-w-2xl w-full rounded-2xl overflow-hidden bg-surface border border-line shadow-float">
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close photo preview"
                className="absolute right-3 top-3 z-10 min-h-[44px] min-w-[44px] h-11 w-11 sm:h-10 sm:w-10 cursor-pointer touch-manipulation rounded-full bg-black/80 text-white font-bold flex items-center justify-center hover:bg-black"
              >
                ×
              </button>
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.caption}
                referrerPolicy="no-referrer"
                className="max-h-[75dvh] w-full object-contain bg-subtle"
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
