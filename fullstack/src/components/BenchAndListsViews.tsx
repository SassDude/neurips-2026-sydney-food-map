"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CitySlug } from "@/lib/cities";
import type {
  CommunityGraphVisit,
  ListAttachedVideo,
  ListCustomPlace,
  ListExportFormat,
  ListExportLogEntry,
  SpotVoteChoice,
  TriedEntry,
  UserListItem,
  Venue,
  VenueIntentItem,
  VenueReviewStats,
  VenueYouTubeVideo,
  WouldReturnChoice
} from "@/lib/types";
import type { TasteProfile, TasteRecommendation } from "@/lib/taste";
import { KnowledgeGraphView } from "./KnowledgeGraphView";
import { computeBench } from "@/lib/bench";
import {
  computeConversionSummary,
  filterAndSortVisitedEntries,
  formatWaitTierLabel,
  sanitizeCompanionsClient,
  sanitizeDishesClient,
  type VisitedFilterMode,
  type VisitedSortBy
} from "@/lib/visits";
import {
  MAX_GOOGLE_SYNC_FILES,
  MAX_IMPORT_FILE_BYTES,
  parseMultiFileGoogleImport,
  type MultiFileGoogleSyncBundle,
  type ResolvedImportCandidate
} from "@/lib/list-import";
import { parseIcsText, type CalendarBusyEvent } from "@/lib/ics";
import { resolveVenueBooking } from "@/lib/bookings";
import { isSafeHttpUrl, isSafeReviewPhotoUrl } from "@/lib/url-safety";
import { CameraIcon, CuisineIcon, StarIcon } from "./CuisineIcon";
import { ListBuilder } from "./ListBuilder";
import { ListExportModal } from "./ListExportModal";
import { ModalShell } from "./ModalShell";
import { WatchListModal } from "./WatchListModal";

export function BenchView({
  cityName = "Sydney",
  venues,
  triedMap,
  reviewStatsMap = {},
  onOpenVenue,
  onToggleTried,
  onHostTable,
  onOpenBookingModal
}: {
  cityName?: string;
  venues: Venue[];
  triedMap: Record<string, TriedEntry>;
  reviewStatsMap?: Record<string, VenueReviewStats>;
  onOpenVenue: (v: Venue) => void;
  onToggleTried: (venueId: string) => void;
  onHostTable?: (v: Venue) => void;
  onOpenBookingModal?: (v: Venue) => void;
}) {
  const [tierFilter, setTierFilter] = useState<string>("All");
  const [cuisineFilter, setCuisineFilter] = useState<string>("All");

  const ranked = useMemo(() => {
    return venues
      .filter(
        (v) =>
          v.tier !== "hq" &&
          v.tier !== "precinct" &&
          v.business_status !== "CLOSED_PERMANENTLY"
      )
      .map((v) => ({ venue: v, bench: computeBench(v, reviewStatsMap[v.id]) }))
      .sort((a, b) => b.bench.score - a.bench.score);
  }, [venues, reviewStatsMap]);

  const cuisines = useMemo(() => {
    return Array.from(new Set(ranked.map((r) => r.venue.cuisine))).sort();
  }, [ranked]);

  const visible = ranked.filter((r) => {
    if (tierFilter !== "All" && r.bench.tier !== tierFilter) return false;
    if (cuisineFilter !== "All" && r.venue.cuisine !== cuisineFilter) return false;
    return true;
  });

  const mustCount = ranked.filter((r) => r.bench.tier === "Must Visit").length;
  const needCount = ranked.filter((r) => r.bench.tier === "Need to Try").length;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
              wheresgood.food Composite Index (0–100)
            </span>
            <h2 className="font-display mt-0.5 text-xl font-bold text-ink">
              {cityName} RestaurantBench Leaderboard
            </h2>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
            <span className="rounded-full bg-honey-soft border border-honey-border text-honey-ink px-2.5 py-1 tabular">
              S · Must Visit ({mustCount})
            </span>
            <span className="rounded-full bg-accent text-white px-2.5 py-1 tabular">
              A · Need to Try ({needCount})
            </span>
          </div>
        </div>
        <p className="text-xs text-muted leading-relaxed max-w-3xl">
          Scores every open {cityName} venue on 5 transparent telemetry signals blended with{" "}
          <strong>live diner reviews &amp; photos</strong>:{" "}
          <strong>Community Recs (30)</strong> +{" "}
          <strong>Google Rating × Volume (30)</strong> +{" "}
          <strong>Online &amp; Diner Sentiment (20)</strong> +{" "}
          <strong>30d Buzz, Videos &amp; Photos (10)</strong> +{" "}
          <strong>Walkability &amp; Deals (10)</strong>.
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {(["All", "Must Visit", "Need to Try", "Strong Pick"] as const).map(
            (t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTierFilter(t)}
                className={`btn-press rounded-full px-3 py-1.5 text-xs font-semibold border ${
                  tierFilter === t
                    ? "bg-ink text-white border-ink"
                    : "bg-subtle text-ink border-line hover:border-ink"
                }`}
              >
                {t === "All" ? `All (${ranked.length})` : t}
              </button>
            )
          )}
          <select
            aria-label="Filter Bench by cuisine"
            value={cuisineFilter}
            onChange={(e) => setCuisineFilter(e.target.value)}
            className={`ml-auto rounded-xl px-3 py-1.5 text-xs font-semibold border cursor-pointer focus:outline-none ${
              cuisineFilter !== "All"
                ? "bg-accent-soft text-accent-ink border-accent"
                : "bg-subtle text-ink border-line"
            }`}
          >
            <option value="All">All Cuisines</option>
            {cuisines.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2.5">
        {visible.slice(0, 50).map(({ venue: v, bench }, idx) => {
          const isTried = Boolean(triedMap[v.id]);
          const meters = [
            { label: "Recs", val: bench.breakdown.consensus, max: 30, tone: "accent" },
            { label: "Ggl", val: bench.breakdown.google, max: 30, tone: "honey" },
            { label: "Sent", val: bench.breakdown.sentiment, max: 20, tone: "ink" },
            { label: "Buzz", val: bench.breakdown.buzz, max: 10, tone: "accent" },
            { label: "Walk", val: bench.breakdown.access, max: 10, tone: "matcha" }
          ];
          return (
            <article
              key={v.id}
              onClick={() => onOpenVenue(v)}
              className="hover-lift rounded-2xl border border-line bg-surface p-4 shadow-card cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`flex flex-col items-center justify-center shrink-0 w-12 h-12 rounded-xl border ${
                    bench.tier === "Must Visit"
                      ? "bg-honey-soft border-honey-border"
                      : "bg-subtle border-line"
                  }`}
                >
                  <span className="font-display tabular text-base font-bold text-ink leading-none">
                    {bench.score}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-bold ${
                      bench.tier === "Must Visit" ? "text-honey-ink" : "text-accent"
                    }`}
                  >
                    #{idx + 1}·{bench.grade}
                  </span>
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                        bench.tier === "Must Visit"
                          ? "bg-honey-soft text-honey-ink border-honey-border"
                          : bench.tier === "Need to Try"
                            ? "bg-accent text-white border-accent"
                            : "bg-subtle border-line text-ink"
                      }`}
                    >
                      {bench.tier}
                    </span>
                    {v.deal && (
                      <span className="rounded-full bg-matcha-soft border-[1.5px] border-matcha text-matcha-ink px-2 py-0.5 text-[10px] font-bold">
                        {v.deal.badge}
                      </span>
                    )}
                    {bench.reviewCount > 0 && bench.avgUserRating !== undefined && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border tabular ${
                          bench.userDelta < 0
                            ? "bg-rush-soft text-rush-ink border-rush-border"
                            : "bg-matcha-soft text-matcha-ink border-matcha-border"
                        }`}
                      >
                        <StarIcon className="w-2.5 h-2.5 text-current" />
                        {bench.avgUserRating.toFixed(1)} ({bench.reviewCount})
                        {bench.photoReviewCount > 0 && (
                          <CameraIcon className="w-2.5 h-2.5 text-current" />
                        )}
                        {bench.userDelta !== 0
                          ? ` · ${bench.userDelta > 0 ? "+" : ""}${bench.userDelta} Bench`
                          : ""}
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-base font-bold text-ink truncate">
                    {v.name}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className="inline-flex items-center gap-1 text-ink font-medium">
                      <CuisineIcon cuisine={v.cuisine} className="w-3.5 h-3.5 text-ink-2" />
                      {v.cuisine}
                    </span>
                    <span>· {v.neighborhood}</span>
                    {v.google_rating && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-honey-ink tabular">
                        <StarIcon className="w-3 h-3 text-honey" />
                        {v.google_rating.toFixed(1)} ({v.google_reviews_label || v.google_reviews})
                      </span>
                    )}
                    {v.citations > 0 && <span>· {v.citations}x X</span>}
                  </div>
                </div>
              </div>

              {/* 5-Factor Vector Telemetry Bars + Actions */}
              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <div className="grid grid-cols-5 gap-1.5 w-[280px] sm:w-[310px]">
                  {meters.map((m) => (
                    <div key={m.label} className="flex flex-col gap-1">
                      <div className="flex justify-between font-mono text-[9.5px] text-muted tabular">
                        <span>{m.label}</span>
                        <span>{m.val}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-muted-soft overflow-hidden">
                        <div
                          style={{
                            transform: `scaleX(${Math.max(0.06, m.val / m.max).toFixed(2)})`
                          }}
                          className={`h-full rounded-full origin-left transition-transform duration-300 ${
                            m.tone === "accent"
                              ? "bg-accent"
                              : m.tone === "honey"
                                ? "bg-honey"
                                : m.tone === "matcha"
                                  ? "bg-matcha"
                                  : "bg-ink"
                          }`}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {onHostTable && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onHostTable(v);
                      }}
                      className="btn-press rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      Host
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTried(v.id);
                    }}
                    className={`btn-press rounded-xl px-3 py-1.5 text-xs font-semibold border ${
                      isTried
                        ? "bg-matcha text-white border-matcha"
                        : "bg-subtle text-ink border-line hover:border-ink"
                    }`}
                  >
                    {isTried ? "✓ Tried" : "Mark Tried"}
                  </button>
                  {(() => {
                    const resolved = resolveVenueBooking(v);
                    if (
                      resolved.mode === "embedded" &&
                      resolved.embedUrl &&
                      onOpenBookingModal
                    ) {
                      return (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenBookingModal(v);
                          }}
                          className="btn-press rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                        >
                          Book In-App
                        </button>
                      );
                    }
                    if (
                      resolved.externalUrl &&
                      isSafeHttpUrl(resolved.externalUrl)
                    ) {
                      return (
                        <a
                          href={resolved.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="btn-press rounded-xl bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-ink-2"
                        >
                          Book ↗
                        </a>
                      );
                    }
                    return (
                      <span className="rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-[11px] font-medium text-muted">
                        Walk-in
                      </span>
                    );
                  })()}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function ListsView({
  city = "sydney",
  cityName = "Sydney",
  venues,
  savedIds,
  triedMap,
  lists,
  exportHistory,
  sharedListId,
  autoWatchSharedList,
  onDismissSharedList,
  intents = [],
  radarActive = false,
  radarStatus = null,
  nearbyDetected = null,
  nearestCandidates = [],
  tasteProfile,
  reviewAlertsEnabled = false,
  notificationPermission = "default",
  duePromptsCount = 0,
  onToggleRadar,
  onToggleReviewAlerts,
  onPreviewReviewPrompt,
  onExploreForYou,
  onQuickCheckIn,
  onUpdateTriedQuick,
  onBulkSyncSavedVenues,
  onBulkSyncVisitedVenues,
  onToggleVenueInList,
  onCreateList,
  onUpdateList,
  onDeleteList,
  onUpvoteList,
  onTrackListExport,
  onShareList,
  onShareSavedShortlist,
  onAttachVenueYoutube,
  onToggleSave,
  onToggleTried,
  onOpenVenue,
  onOpenCustomPlace,
  onHostTable,
  onHostTableFromList,
  onViewListOnMap,
  onViewAllVisitedOnMap,
  userDisplayName,
  isAuthenticated = true,
  calendarEvents = [],
  onOpenCalendarSync,
  onOpenCollabList,
  onVoteListSpot,
  pendingJoinInvite,
  onAcceptJoinInvite,
  onDismissJoinInvite,
  externalEditList,
  onConsumeExternalEdit,
  communityVisits = [],
  viewerName,
  viewerHandle,
  forYouRecommendations = [],
  subView,
  onSubViewChange
}: {
  city?: CitySlug;
  cityName?: string;
  venues: Venue[];
  savedIds: Set<string>;
  triedMap: Record<string, TriedEntry>;
  lists: UserListItem[];
  exportHistory: ListExportLogEntry[];
  sharedListId?: string | null;
  autoWatchSharedList?: boolean;
  onDismissSharedList?: () => void;
  intents?: VenueIntentItem[];
  radarActive?: boolean;
  radarStatus?: string | null;
  nearbyDetected?: {
    venue: Venue;
    distanceMeters: number;
    withinGeofence: boolean;
  } | null;
  nearestCandidates?: Array<{ venue: Venue; distanceMeters: number }>;
  tasteProfile?: TasteProfile;
  reviewAlertsEnabled?: boolean;
  notificationPermission?: NotificationPermission | "unsupported";
  duePromptsCount?: number;
  onToggleRadar?: () => void;
  onToggleReviewAlerts?: () => void;
  onPreviewReviewPrompt?: () => void;
  onExploreForYou?: () => void;
  onQuickCheckIn?: (
    venue: Venue,
    distanceMeters?: number,
    gpsVerified?: boolean
  ) => Promise<void> | void;
  onUpdateTriedQuick?: (args: {
    venueId: string;
    rating?: number;
    wouldReturn?: WouldReturnChoice;
    companions?: string[];
    remove?: boolean;
  }) => Promise<void> | void;
  onBulkSyncSavedVenues?: (venueIds: string[]) => Promise<void> | void;
  onBulkSyncVisitedVenues?: (
    visits: Array<{
      venueId: string;
      rating?: number;
      note?: string;
      wouldReturn?: WouldReturnChoice;
      visitCount?: number;
      visitedAtIso?: string;
    }>
  ) => Promise<void> | void;
  onToggleVenueInList?: (
    listId: string,
    venueId: string
  ) => Promise<void> | void;
  onCreateList: (list: {
    title: string;
    description: string;
    venueIds: string[];
    customPlaces?: ListCustomPlace[];
    attachedVideos?: ListAttachedVideo[];
    isPublic: boolean;
    collaborative?: boolean;
  }) => Promise<boolean> | boolean | void;
  onUpdateList?: (
    listId: string,
    list: {
      title: string;
      description: string;
      venueIds: string[];
      customPlaces: ListCustomPlace[];
      attachedVideos: ListAttachedVideo[];
      isPublic: boolean;
      collaborative: boolean;
    }
  ) => Promise<boolean> | boolean | void;
  onDeleteList?: (listId: string) => Promise<boolean> | boolean | void;
  onUpvoteList: (listId: string) => void;
  onTrackListExport: (
    list: UserListItem,
    format: ListExportFormat,
    spotCount: number
  ) => Promise<void> | void;
  onShareList?: (list: UserListItem) => void;
  onShareSavedShortlist?: () => void;
  onAttachVenueYoutube?: (
    venueId: string,
    videos: VenueYouTubeVideo[]
  ) => void;
  onToggleSave?: (venueId: string) => void;
  onToggleTried?: (venueId: string) => void;
  onOpenVenue: (v: Venue) => void;
  onOpenCustomPlace?: (place: ListCustomPlace, authorName: string) => void;
  onHostTable?: (v: Venue) => void;
  onHostTableFromList?: (list: UserListItem, preferredVenue?: Venue) => void;
  onViewListOnMap: (
    venueIds: string[],
    customPlaces?: ListCustomPlace[]
  ) => void;
  onViewAllVisitedOnMap?: (venueIds: string[]) => void;
  userDisplayName: string;
  isAuthenticated?: boolean;
  calendarEvents?: CalendarBusyEvent[];
  onOpenCalendarSync?: () => void;
  onOpenCollabList?: (list: UserListItem) => void;
  onVoteListSpot?: (args: {
    listId: string;
    spotKey: string;
    vote: SpotVoteChoice | null;
    note?: string;
  }) => Promise<void> | void;
  pendingJoinInvite?: { listId: string; inviteCode: string } | null;
  onAcceptJoinInvite?: () => Promise<void> | void;
  onDismissJoinInvite?: () => void;
  externalEditList?: UserListItem | null;
  onConsumeExternalEdit?: () => void;
  communityVisits?: CommunityGraphVisit[];
  viewerName?: string;
  viewerHandle?: string;
  forYouRecommendations?: TasteRecommendation[];
  subView?: "lists" | "graph";
  onSubViewChange?: (next: "lists" | "graph") => void;
}) {
  const [internalSubView, setInternalSubView] = useState<"lists" | "graph">("lists");
  const activeSubView = subView ?? internalSubView;
  const setActiveSubView = (next: "lists" | "graph") => {
    if (onSubViewChange) onSubViewChange(next);
    else setInternalSubView(next);
  };
  const [builderSession, setBuilderSession] = useState<{
    mode: "create" | "edit" | "fork";
    list?: UserListItem;
  } | null>(null);
  const [joiningInvite, setJoiningInvite] = useState(false);

  useEffect(() => {
    if (externalEditList) {
      setBuilderSession({ mode: "edit", list: externalEditList });
      onConsumeExternalEdit?.();
    }
  }, [externalEditList, onConsumeExternalEdit]);
  const [exportTargetId, setExportTargetId] = useState<string | null>(null);
  const [exportModalTab, setExportModalTab] = useState<"export" | "itinerary">(
    "export"
  );
  const [watchTargetId, setWatchTargetId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"upvotes" | "most_exported" | "newest">(
    "upvotes"
  );
  const autoWatchAppliedRef = useRef<string | null>(null);

  const openExportModal = (
    listId: string,
    initialTab: "export" | "itinerary" = "export"
  ) => {
    setExportModalTab(initialTab);
    setExportTargetId(listId);
  };
  const [visitFilter, setVisitFilter] = useState<VisitedFilterMode>("all");
  const [visitedSearchQuery, setVisitedSearchQuery] = useState("");
  const [visitedSortBy, setVisitedSortBy] = useState<VisitedSortBy>("recent");
  const [crewFilter, setCrewFilter] = useState<string | null>(null);
  const [googleSyncOpen, setGoogleSyncOpen] = useState(false);
  const [googleSyncBusy, setGoogleSyncBusy] = useState(false);
  const [googleSyncUrlInput, setGoogleSyncUrlInput] = useState("");
  const [googleSyncError, setGoogleSyncError] = useState<string | null>(null);
  const [googleSyncConfirmMsg, setGoogleSyncConfirmMsg] = useState<string | null>(null);
  const [googleSyncPreview, setGoogleSyncPreview] = useState<{
    bundle: MultiFileGoogleSyncBundle;
    selectedSavedIds: Set<string>;
    selectedVisitedIds: Set<string>;
  } | null>(null);
  const [listPickerVenueId, setListPickerVenueId] = useState<string | null>(
    null
  );
  const [quickBusyVenueId, setQuickBusyVenueId] = useState<string | null>(null);
  const [crewBusyMsg, setCrewBusyMsg] = useState<string | null>(null);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [wrappedCopied, setWrappedCopied] = useState(false);

  const venueMap = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues]
  );
  const diningVenues = useMemo(
    () => venues.filter((v) => v.tier !== "hq" && v.tier !== "precinct"),
    [venues]
  );
  const physicalCount = diningVenues.length;
  const triedEntries = useMemo(
    () =>
      Object.values(triedMap).sort(
        (a, b) => (b.triedAt || 0) - (a.triedAt || 0)
      ),
    [triedMap]
  );
  const googleTrackedCount = useMemo(
    () =>
      triedEntries.filter((e) => e.visitSource === "google_import").length,
    [triedEntries]
  );
  const conversion = useMemo(
    () => computeConversionSummary(triedEntries, intents, savedIds),
    [triedEntries, intents, savedIds]
  );
  const wouldReturnYesIds = useMemo(
    () =>
      triedEntries
        .filter((e) => e.wouldReturn === "yes")
        .map((e) => e.venueId),
    [triedEntries]
  );
  const editableLists = useMemo(
    () => lists.filter((l) => l.isOwner),
    [lists]
  );

  const wrappedQuery = useMemo(() => {
    const favoriteEntry =
      [...triedEntries].sort(
        (a, b) =>
          (b.wouldReturn === "yes" ? 1 : 0) - (a.wouldReturn === "yes" ? 1 : 0) ||
          b.rating - a.rating ||
          (b.visitCount ?? 1) - (a.visitCount ?? 1)
      )[0] ?? null;
    const favoriteVenueName = favoriteEntry
      ? venueMap.get(favoriteEntry.venueId)?.name || "Sydney Picks"
      : "Exploring ICC Sydney";
    const params = new URLSearchParams();
    params.set("mode", "passport");
    params.set("name", (userDisplayName || "Sydney Diner").slice(0, 28));
    params.set("visited", String(triedEntries.length));
    params.set("goAgain", String(conversion.wouldReturnYes));
    params.set("conv", String(conversion.conversionRatePct));
    params.set("crew", String(conversion.crewCounts.length));
    params.set(
      "cuisine",
      tasteProfile?.topCuisines.slice(0, 2).join(" & ") || "Sydney Dining"
    );
    params.set(
      "suburb",
      tasteProfile?.topNeighborhoods[0] || "Darling Harbour"
    );
    params.set("top", favoriteVenueName.slice(0, 38));
    if (tasteProfile && tasteProfile.topDishes.length > 0) {
      params.set("dishes", tasteProfile.topDishes.slice(0, 3).join(", "));
    }
    return `/api/og?${params.toString()}`;
  }, [triedEntries, venueMap, userDisplayName, conversion, tasteProfile]);

  const handleCopyWrappedLink = async () => {
    if (typeof window === "undefined") return;
    const fullUrl = `${window.location.origin}${wrappedQuery}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setWrappedCopied(true);
      setTimeout(() => setWrappedCopied(false), 2500);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadWrappedPng = async () => {
    try {
      const resp = await fetch(wrappedQuery);
      if (!resp.ok) return;
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = "sydney-food-wrapped.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      // Download failed
    }
  };

  const handleGoogleFilesSelected = async (fileList: FileList) => {
    const rawFiles = Array.from(fileList);
    if (rawFiles.length === 0) return;
    setGoogleSyncBusy(true);
    setGoogleSyncError(null);
    setGoogleSyncConfirmMsg(null);
    try {
      const loaded: Array<{ name: string; text: string }> = [];
      const sizeWarnings: string[] = [];
      for (const f of rawFiles.slice(0, MAX_GOOGLE_SYNC_FILES)) {
        if (f.size > MAX_IMPORT_FILE_BYTES) {
          sizeWarnings.push(`Skipped "${f.name}" (exceeds 5 MB limit).`);
          continue;
        }
        loaded.push({ name: f.name, text: await f.text() });
      }
      if (loaded.length === 0) {
        setGoogleSyncError(
          sizeWarnings[0] || "No readable Google Takeout files were selected."
        );
        return;
      }
      const bundle = parseMultiFileGoogleImport(loaded, diningVenues);
      for (const w of sizeWarnings) {
        if (!bundle.warnings.includes(w)) bundle.warnings.push(w);
      }
      if (bundle.savedMatches.length === 0 && bundle.visitedMatches.length === 0) {
        setGoogleSyncPreview({
          bundle,
          selectedSavedIds: new Set(),
          selectedVisitedIds: new Set()
        });
        setGoogleSyncError(
          `Parsed ${bundle.totalParsedItems} Google entry/entries, but none matched ${cityName} Atlas restaurants yet.`
        );
        return;
      }
      setGoogleSyncPreview({
        bundle,
        selectedSavedIds: new Set(
          bundle.savedMatches
            .filter((m) => !savedIds.has(m.venueId))
            .map((m) => m.venueId)
        ),
        selectedVisitedIds: new Set(
          bundle.visitedMatches
            .filter((m) => !triedMap[m.venueId])
            .map((m) => m.venueId)
        )
      });
    } catch {
      setGoogleSyncError("Could not parse one or more Google Takeout files.");
    } finally {
      setGoogleSyncBusy(false);
    }
  };

  const handleGoogleUrlFetch = async () => {
    const urls = googleSyncUrlInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith("http"))
      .slice(0, 25);
    if (urls.length === 0) {
      setGoogleSyncError("Paste at least one https:// Google Maps List, My Maps, or place URL.");
      return;
    }
    setGoogleSyncBusy(true);
    setGoogleSyncError(null);
    setGoogleSyncConfirmMsg(null);
    try {
      const resp = await fetch("/api/import-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "google_maps", city, urls })
      });
      const data = (await resp.json()) as {
        error?: string;
        items?: ResolvedImportCandidate[];
        warnings?: string[];
      };
      if (!resp.ok) {
        setGoogleSyncError(data.error || "Could not fetch shared Google Maps link.");
        return;
      }
      const items = data.items ?? [];
      const savedById = new Map<
        string,
        MultiFileGoogleSyncBundle["savedMatches"][number]
      >();
      let unmatched = 0;
      for (const item of items) {
        if (!item.matchedVenueId || !venueMap.has(item.matchedVenueId)) {
          unmatched += 1;
          continue;
        }
        const v = venueMap.get(item.matchedVenueId)!;
        if (!savedById.has(v.id)) {
          savedById.set(v.id, {
            venueId: v.id,
            venueName: v.name,
            neighborhood: v.neighborhood,
            collections: item.collectionName ? [item.collectionName] : [],
            ...(item.note ? { note: item.note } : {}),
            matchReason: item.matchReason || "Google Maps link match"
          });
        }
      }
      const savedMatches = Array.from(savedById.values());
      const bundle: MultiFileGoogleSyncBundle = {
        savedMatches,
        visitedMatches: [],
        totalParsedItems: items.length,
        unmatchedCount: unmatched,
        detectedFormats: ["google_maps_links"],
        warnings: data.warnings ?? []
      };
      setGoogleSyncPreview({
        bundle,
        selectedSavedIds: new Set(
          savedMatches
            .filter((m) => !savedIds.has(m.venueId))
            .map((m) => m.venueId)
        ),
        selectedVisitedIds: new Set()
      });
      if (savedMatches.length === 0) {
        setGoogleSyncError(
          `No ${cityName} Atlas restaurants matched from those Google Maps URLs.`
        );
      }
    } catch {
      setGoogleSyncError("Network error fetching Google Maps link.");
    } finally {
      setGoogleSyncBusy(false);
    }
  };

  const handleConfirmSyncSaved = async () => {
    if (!googleSyncPreview || !onBulkSyncSavedVenues) return;
    const chosen = Array.from(googleSyncPreview.selectedSavedIds);
    if (chosen.length === 0) return;
    setGoogleSyncBusy(true);
    try {
      await onBulkSyncSavedVenues(chosen);
      setGoogleSyncConfirmMsg(
        `Synced ${chosen.length} spot${chosen.length === 1 ? "" : "s"} into Your Saved Places.`
      );
      setGoogleSyncPreview((prev) =>
        prev ? { ...prev, selectedSavedIds: new Set() } : null
      );
    } finally {
      setGoogleSyncBusy(false);
    }
  };

  const handleConfirmTrackVisited = async () => {
    if (!googleSyncPreview || !onBulkSyncVisitedVenues) return;
    const chosen = googleSyncPreview.bundle.visitedMatches.filter((m) =>
      googleSyncPreview.selectedVisitedIds.has(m.venueId)
    );
    if (chosen.length === 0) return;
    setGoogleSyncBusy(true);
    try {
      await onBulkSyncVisitedVenues(
        chosen.map((m) => ({
          venueId: m.venueId,
          ...(m.rating !== undefined ? { rating: m.rating } : {}),
          ...(m.note ? { note: m.note } : {}),
          ...(m.wouldReturn ? { wouldReturn: m.wouldReturn } : {}),
          visitCount: m.visitCount,
          ...(m.visitedAtIso ? { visitedAtIso: m.visitedAtIso } : {})
        }))
      );
      setGoogleSyncConfirmMsg(
        `Tracked ${chosen.length} visited spot${chosen.length === 1 ? "" : "s"} from Google and updated your For You taste profile.`
      );
      setGoogleSyncPreview((prev) =>
        prev ? { ...prev, selectedVisitedIds: new Set() } : null
      );
    } finally {
      setGoogleSyncBusy(false);
    }
  };

  const filteredTriedEntries = useMemo(
    () =>
      filterAndSortVisitedEntries(triedEntries, venueMap, {
        query: visitedSearchQuery,
        visitFilter,
        crewFilter,
        sortBy: visitedSortBy,
        convertedVenueIds: conversion.convertedVenueIds
      }),
    [
      triedEntries,
      venueMap,
      visitedSearchQuery,
      visitFilter,
      crewFilter,
      visitedSortBy,
      conversion.convertedVenueIds
    ]
  );

  const savedAdHocList = useMemo<UserListItem | null>(() => {
    if (savedIds.size === 0) return null;
    const savedLogs = exportHistory.filter(
      (e) => e.listId === "saved-want-to-try"
    );
    return {
      id: "saved-want-to-try",
      city,
      title: "Saved Want-to-Try",
      description: `Your saved ${cityName} spots from wheresgood.food.`,
      authorName: userDisplayName || `${cityName} Diner`,
      authorHandle: "@you",
      venueIds: Array.from(savedIds),
      isPublic: false,
      upvotes: 0,
      createdAtLabel: "Saved",
      exportCount: savedLogs.length,
      ...(savedLogs[0]
        ? {
            lastExportedAt: savedLogs[0].exportedAt,
            lastExportedLabel: savedLogs[0].exportedAtLabel
          }
        : {})
    };
  }, [savedIds, userDisplayName, exportHistory, city, cityName]);

  const exportTarget =
    exportTargetId === "saved-want-to-try"
      ? savedAdHocList
      : lists.find((l) => l.id === exportTargetId) ?? null;

  const sharedList = useMemo(
    () =>
      sharedListId
        ? lists.find((l) => l.id === sharedListId) ?? null
        : null,
    [lists, sharedListId]
  );

  useEffect(() => {
    if (
      autoWatchSharedList &&
      sharedList &&
      autoWatchAppliedRef.current !== sharedList.id
    ) {
      autoWatchAppliedRef.current = sharedList.id;
      setWatchTargetId(sharedList.id);
    }
  }, [autoWatchSharedList, sharedList]);

  const watchTarget =
    watchTargetId === "saved-want-to-try"
      ? savedAdHocList
      : lists.find((l) => l.id === watchTargetId) ?? null;

  const sortedLists = useMemo(() => {
    const copy = [...lists];
    if (sortBy === "most_exported") {
      copy.sort(
        (a, b) =>
          (b.exportCount ?? 0) - (a.exportCount ?? 0) || b.upvotes - a.upvotes
      );
    } else if (sortBy === "newest") {
      copy.sort(
        (a, b) =>
          (b.createdAt ?? 0) - (a.createdAt ?? 0) || b.upvotes - a.upvotes
      );
    } else {
      copy.sort(
        (a, b) =>
          b.upvotes - a.upvotes || (b.exportCount ?? 0) - (a.exportCount ?? 0)
      );
    }
    return copy;
  }, [lists, sortBy]);

  const trendingIds = useMemo(() => {
    const ranked = lists
      .filter((l) => (l.exportCount ?? 0) >= 3 || l.upvotes >= 10)
      .sort(
        (a, b) =>
          (b.exportCount ?? 0) * 2 +
          b.upvotes -
          ((a.exportCount ?? 0) * 2 + a.upvotes)
      )
      .slice(0, 2);
    return new Set(ranked.map((l) => l.id));
  }, [lists]);

  const handleCreateQuickList = async (venueIdsToAdd: string[]) => {
    if (venueIdsToAdd.length === 0) return;
    setCrewBusyMsg(null);
    const existingGoAgain = editableLists.find((l) =>
      l.title.toLowerCase().includes("would go again")
    );
    if (existingGoAgain && onToggleVenueInList && venueIdsToAdd.length === 1) {
      await onToggleVenueInList(existingGoAgain.id, venueIdsToAdd[0]);
      setCrewBusyMsg(`Updated "${existingGoAgain.title}".`);
      return;
    }
    const ok = await onCreateList({
      title: `Would Go Again · ${cityName}`,
      description: "Restaurants I visited and definitely want to revisit.",
      venueIds: venueIdsToAdd,
      isPublic: false
    });
    if (ok !== false) {
      setCrewBusyMsg(
        `Created private list "Would Go Again · ${cityName}" (${venueIdsToAdd.length} spot${venueIdsToAdd.length === 1 ? "" : "s"}).`
      );
      setListPickerVenueId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-card px-3.5 py-2.5 shadow-sm">
        <div
          className="inline-flex rounded-xl border border-line bg-surface p-0.5 text-xs font-semibold"
          role="tablist"
          aria-label="Lists and Knowledge Graph views"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === "lists"}
            onClick={() => setActiveSubView("lists")}
            className={`rounded-lg px-3 py-1.5 transition ${
              activeSubView === "lists"
                ? "bg-ink text-white shadow-2xs"
                : "text-muted hover:text-ink"
            }`}
          >
            📋 Lists &amp; Passport
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSubView === "graph"}
            onClick={() => setActiveSubView("graph")}
            className={`rounded-lg px-3 py-1.5 transition ${
              activeSubView === "graph"
                ? "bg-accent text-white shadow-2xs"
                : "text-muted hover:text-ink"
            }`}
          >
            🕸 Knowledge Graph
          </button>
        </div>
        <span className="text-[11px] text-muted">
          {activeSubView === "graph"
            ? "Explore people, creators, lists, visited spots, recs & place types"
            : "Manage saved lists, Google sync, and visited history"}
        </span>
      </div>

      {activeSubView === "graph" ? (
        <KnowledgeGraphView
          city={city}
          venues={venues}
          lists={lists}
          triedMap={triedMap}
          savedIds={savedIds}
          communityVisits={communityVisits}
          viewerName={viewerName || userDisplayName || "You"}
          viewerHandle={viewerHandle || "@you"}
          tasteProfile={tasteProfile}
          forYouRecommendations={forYouRecommendations}
          onSelectVenue={(venueId) => {
            const targetVenue = venueMap.get(venueId);
            if (targetVenue) onOpenVenue(targetVenue);
          }}
          onJumpToLists={() => setActiveSubView("lists")}
        />
      ) : (
        <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-2">
          <div>
            <div className="font-mono text-[10.5px] font-bold uppercase text-matcha">
              Places You&apos;ve Gone
            </div>
            <div className="font-display tabular mt-1 text-2xl font-bold text-ink">
              {triedEntries.length}{" "}
              <span className="text-sm font-normal text-muted">
                / {physicalCount} spots
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {conversion.wouldReturnYes} would go again ·{" "}
              {conversion.gpsVerifiedCount} GPS verified.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {triedEntries.length > 0 && onViewAllVisitedOnMap && (
              <button
                type="button"
                onClick={() =>
                  onViewAllVisitedOnMap(triedEntries.map((e) => e.venueId))
                }
                className="btn-press rounded-xl border border-matcha-border bg-matcha-soft px-3 py-1.5 text-xs font-semibold text-matcha-ink hover:border-matcha"
              >
                View All on Map
              </button>
            )}
            <button
              type="button"
              onClick={() => setWrappedOpen((v) => !v)}
              className="btn-press rounded-xl border border-accent/35 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-ink hover:border-accent"
            >
              {wrappedOpen ? "Hide Wrapped Card" : "Share My Food Wrapped"}
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-2">
          <div>
            <div className="font-mono text-[10.5px] font-bold uppercase text-ink">
              Plan → Visit Conversion
            </div>
            <div className="font-display tabular mt-1 text-2xl font-bold text-ink">
              {conversion.conversionRatePct}%{" "}
              <span className="text-sm font-normal text-muted tabular">
                ({conversion.convertedVenueIds.length}/
                {conversion.totalIntendedVenues})
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {conversion.unvisitedIntendedVenueIds.length} planned unvisited ·{" "}
              {conversion.otherVisitedVenueIds.length} spontaneous / other spots.
            </p>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
            <div
              className="h-full rounded-full bg-matcha transition-all"
              style={{ width: `${conversion.conversionRatePct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-[10.5px] font-bold uppercase text-ink">
                On-Device Visit Radar
              </div>
              {duePromptsCount > 0 && (
                <span className="rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 text-[10px] font-bold text-honey-ink tabular">
                  {duePromptsCount} prompt{duePromptsCount === 1 ? "" : "s"} due
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted">
              {nearbyDetected
                ? `Detected near ${nearbyDetected.venue.name} (~${nearbyDetected.distanceMeters}m).`
                : radarStatus ||
                  "Checks proximity inside your browser only — raw GPS never leaves your device."}
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              {onToggleRadar && (
                <button
                  type="button"
                  onClick={onToggleRadar}
                  className={`btn-press flex-1 rounded-xl px-3 py-2 text-xs font-semibold border ${
                    radarActive
                      ? "bg-matcha text-white border-matcha"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  {radarActive ? "● Radar Active (Stop)" : "Enable Visit Radar"}
                </button>
              )}
              {nearbyDetected && onQuickCheckIn && (
                <button
                  type="button"
                  onClick={() =>
                    void onQuickCheckIn(
                      nearbyDetected.venue,
                      nearbyDetected.distanceMeters,
                      nearbyDetected.withinGeofence
                    )
                  }
                  className="btn-press rounded-xl bg-accent px-3 py-2 text-xs font-bold text-white"
                >
                  Check In
                </button>
              )}
            </div>
            {(onToggleReviewAlerts || onPreviewReviewPrompt) && (
              <div className="flex items-center justify-between gap-1.5 pt-0.5">
                {onToggleReviewAlerts && (
                  <button
                    type="button"
                    onClick={onToggleReviewAlerts}
                    className={`btn-press rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold ${
                      reviewAlertsEnabled
                        ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                        : "bg-subtle border-line text-muted hover:text-ink"
                    }`}
                  >
                    {reviewAlertsEnabled
                      ? notificationPermission === "granted"
                        ? "🔔 Review Alerts On"
                        : "🔔 In-App Alerts On"
                      : "🔕 Enable Review Alerts"}
                  </button>
                )}
                {onPreviewReviewPrompt && (
                  <button
                    type="button"
                    onClick={onPreviewReviewPrompt}
                    className="btn-press rounded-lg border border-line bg-surface px-2 py-1 text-[10.5px] font-semibold text-ink hover:border-ink"
                  >
                    Test Prompt
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-2">
          <div>
            <div className="font-mono text-[10.5px] font-bold uppercase text-ink">
              Saved &amp; Custom Lists
            </div>
            <div className="font-display tabular mt-1 text-2xl font-bold text-ink">
              {savedIds.size}{" "}
              <span className="text-sm font-normal text-muted">
                saved · {lists.length} lists
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {!isAuthenticated
                ? "Local saves & private lists work with zero sign-up — sign in only to sync across devices."
                : "Import from Google Maps, TikTok, Instagram, YouTube Shorts, or CSV."}
            </p>
          </div>
          <div className="space-y-1.5">
            {savedIds.size > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWatchTargetId("saved-want-to-try")}
                  className="btn-press rounded-lg border border-accent/30 bg-accent-soft px-2.5 py-1 text-[10.5px] font-semibold text-accent-ink hover:border-accent"
                >
                  ▶ Watch Saved
                </button>
                {savedIds.size >= 2 && (
                  <button
                    type="button"
                    onClick={() => openExportModal("saved-want-to-try", "itinerary")}
                    className="btn-press rounded-lg border border-line bg-subtle px-2.5 py-1 text-[10.5px] font-semibold text-ink hover:border-ink"
                  >
                    Plan Days
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openExportModal("saved-want-to-try", "export")}
                  className="btn-press rounded-lg border border-line bg-subtle px-2.5 py-1 text-[10.5px] font-semibold text-ink hover:border-ink"
                >
                  Export Saved
                </button>
                {onShareSavedShortlist && (
                  <button
                    type="button"
                    onClick={onShareSavedShortlist}
                    className="btn-press rounded-lg border border-matcha-border bg-matcha-soft px-2.5 py-1 text-[10.5px] font-semibold text-matcha-ink hover:border-matcha"
                  >
                    Share Link
                  </button>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setGoogleSyncOpen((prev) => !prev)}
                className="btn-press rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                {googleSyncOpen ? "Close Google Sync" : "Sync Google Maps"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setBuilderSession((prev) => (prev ? null : { mode: "create" }))
                }
                className="btn-press rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-ink-2"
              >
                {builderSession ? "Close Builder" : "+ New List"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {wrappedOpen && (
        <div className="anim-arc-in rounded-2xl border border-line-strong bg-surface p-4 sm:p-5 shadow-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[10.5px] font-bold uppercase text-accent">
                Shareable Sydney Food Wrapped
              </div>
              <h3 className="font-display text-base font-bold text-ink">
                Your 1200×630 NeurIPS 2026 Dining Passport Card
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadWrappedPng()}
                className="btn-press rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink-2"
              >
                Download PNG
              </button>
              <button
                type="button"
                onClick={() => void handleCopyWrappedLink()}
                className="btn-press rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                {wrappedCopied ? "✓ Link Copied" : "Copy Card Link"}
              </button>
              <a
                href={`https://x.com/intent/tweet?text=${encodeURIComponent(
                  `My NeurIPS 2026 Sydney Food Wrapped: ${triedEntries.length} spots visited (${conversion.wouldReturnYes} would go again) via wheresgood.food`
                )}&url=${encodeURIComponent("https://wheresgood.food")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-press rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-xs font-bold text-accent-ink hover:border-accent"
              >
                Share on X
              </a>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-subtle">
            <img
              src={wrappedQuery}
              alt="Sydney Food Wrapped summary card"
              className="w-full h-auto block"
            />
          </div>
        </div>
      )}

      {tasteProfile && tasteProfile.signalCount > 0 && (
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10.5px] font-bold uppercase text-accent">
                ✨ Learned Taste Profile
              </span>
              <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 text-[10px] font-bold text-accent-ink uppercase tabular">
                {tasteProfile.confidence} · {tasteProfile.confidencePct}%
              </span>
            </div>
            <p className="text-xs font-medium text-ink">
              {tasteProfile.summaryLine}
            </p>
            <div className="flex flex-wrap gap-1.5 text-[10.5px]">
              {tasteProfile.topCuisines.map((c) => (
                <span
                  key={c}
                  className="rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-0.5 font-semibold text-matcha-ink"
                >
                  ♥ {c}
                </span>
              ))}
              {tasteProfile.topNeighborhoods.map((n) => (
                <span
                  key={n}
                  className="rounded-full bg-subtle border border-line px-2.5 py-0.5 font-semibold text-ink"
                >
                  📍 {n}
                </span>
              ))}
              {tasteProfile.avoidedCuisines.map((c) => (
                <span
                  key={c}
                  className="rounded-full bg-closed-soft border border-closed-border px-2.5 py-0.5 font-semibold text-closed-ink"
                >
                  Skip: {c}
                </span>
              ))}
            </div>
          </div>
          {onExploreForYou && (
            <button
              type="button"
              onClick={onExploreForYou}
              className="btn-press rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover shrink-0"
            >
              See For You Picks →
            </button>
          )}
        </div>
      )}

      {builderSession && (
        <ListBuilder
          city={city}
          venues={venues}
          savedIds={savedIds}
          triedMap={triedMap}
          userDisplayName={userDisplayName}
          mode={builderSession.mode}
          initialList={builderSession.list ?? null}
          isAuthenticated={isAuthenticated}
          onBulkSyncSavedVenues={onBulkSyncSavedVenues}
          onCreateList={async (payload) => {
            if (
              builderSession.mode === "edit" &&
              builderSession.list &&
              onUpdateList
            ) {
              return onUpdateList(builderSession.list.id, payload);
            }
            return onCreateList(payload);
          }}
          onClose={() => setBuilderSession(null)}
        />
      )}

      {pendingJoinInvite && (
        <section
          aria-label="Collaborative list invitation"
          className="rounded-2xl border-2 border-matcha bg-matcha-soft/75 p-4 sm:p-5 shadow-card flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-matcha px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
              👥 Collaborative Invite
            </div>
            <h3 className="font-display text-base font-bold text-ink">
              {sharedList
                ? `You've been invited to co-edit "${sharedList.title}"`
                : "You've been invited to co-edit a collaborative food list"}
            </h3>
            <p className="text-xs text-muted">
              {sharedList
                ? `Created by ${sharedList.authorHandle} · Join to add & curate spots together.`
                : "Accept the invite to join as a co-editor and collaborate on spots together."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={joiningInvite}
              onClick={async () => {
                if (!onAcceptJoinInvite) return;
                setJoiningInvite(true);
                try {
                  await onAcceptJoinInvite();
                } finally {
                  setJoiningInvite(false);
                }
              }}
              className="btn-press rounded-xl bg-matcha px-4 py-2 text-xs font-bold text-white hover:bg-matcha/90 disabled:opacity-50"
            >
              {joiningInvite ? "Joining..." : "Join as Co-Editor"}
            </button>
            {onDismissJoinInvite && (
              <button
                type="button"
                disabled={joiningInvite}
                onClick={onDismissJoinInvite}
                className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-muted hover:text-ink"
              >
                Dismiss
              </button>
            )}
          </div>
        </section>
      )}

      {sharedList && (
        <section
          aria-label="Shared list spotlight"
          className="rounded-2xl border-2 border-accent/40 bg-accent-soft/35 p-4 sm:p-5 shadow-card space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                  Shared List Spotlight
                </span>
                <span className="text-[11px] font-semibold text-muted">
                  by {sharedList.authorHandle} ·{" "}
                  {sharedList.venueIds.length +
                    (sharedList.customPlaces?.length ?? 0)}{" "}
                  spots
                </span>
              </div>
              <h3 className="font-display text-lg font-bold text-ink">
                {sharedList.title}
              </h3>
              <p className="text-xs text-muted">{sharedList.description}</p>
            </div>
            {onDismissSharedList && (
              <button
                type="button"
                onClick={onDismissSharedList}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-muted hover:text-ink"
              >
                Dismiss ×
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWatchTargetId(sharedList.id)}
              className="btn-press rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              ▶ Watch Video Tour
            </button>
            <button
              type="button"
              onClick={() =>
                onViewListOnMap(sharedList.venueIds, sharedList.customPlaces)
              }
              className="btn-press rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink-2"
            >
              View{" "}
              {sharedList.venueIds.length +
                (sharedList.customPlaces?.length ?? 0)}{" "}
              Spots on Map
            </button>
            <button
              type="button"
              onClick={() => openExportModal(sharedList.id, "export")}
              className="btn-press rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
            >
              Export to Google Maps
            </button>
            {sharedList.venueIds.length + (sharedList.customPlaces?.length ?? 0) >=
              2 && (
              <button
                type="button"
                onClick={() => openExportModal(sharedList.id, "itinerary")}
                className="btn-press rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                Plan Days
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setBuilderSession({ mode: "fork", list: sharedList })
              }
              className="btn-press rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
            >
              Remix
            </button>
            {onShareList && sharedList.isPublic && (
              <button
                type="button"
                onClick={() => onShareList(sharedList)}
                className="btn-press rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                Copy Share Link
              </button>
            )}
          </div>
        </section>
      )}

      {(intents.length > 0 ||
        nearbyDetected ||
        nearestCandidates.length > 0 ||
        conversion.detours.length > 0 ||
        conversion.otherVisitedVenueIds.length > 0) && (
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-ink">
                Visit Radar, Conversion &amp; Detours
              </h3>
              <p className="text-[11px] text-muted">
                Tracks planned spots you actually visited vs. last-minute switches and other discoveries.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-0.5 font-semibold text-matcha-ink tabular">
                Converted: {conversion.convertedVenueIds.length}
              </span>
              <span className="rounded-full bg-subtle border border-line px-2.5 py-0.5 font-semibold text-ink tabular">
                Unvisited Plans: {conversion.unvisitedIntendedVenueIds.length}
              </span>
              <span className="rounded-full bg-honey-soft border border-honey-border px-2.5 py-0.5 font-semibold text-honey-ink tabular">
                Detours: {conversion.detours.length}
              </span>
              <span className="rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 font-semibold text-accent-ink tabular">
                Other / Spontaneous: {conversion.otherVisitedVenueIds.length}
              </span>
            </div>
          </div>

          {nearbyDetected && (
            <div className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-matcha-ink">
                <strong>At {nearbyDetected.venue.name}?</strong> Radar detects ~
                {nearbyDetected.distanceMeters}m away.
              </div>
              <div className="flex items-center gap-2">
                {onQuickCheckIn && (
                  <button
                    type="button"
                    onClick={() =>
                      void onQuickCheckIn(
                        nearbyDetected.venue,
                        nearbyDetected.distanceMeters,
                        nearbyDetected.withinGeofence
                      )
                    }
                    className="btn-press rounded-lg bg-matcha px-3 py-1.5 text-xs font-bold text-white"
                  >
                    ✓ Check In (GPS)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenVenue(nearbyDetected.venue)}
                  className="btn-press rounded-lg border border-matcha-border bg-surface px-3 py-1.5 text-xs font-semibold text-matcha-ink"
                >
                  Add Review &amp; Companions
                </button>
              </div>
            </div>
          )}

          {nearestCandidates.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                Closest Spots Near You
              </div>
              <div className="flex flex-wrap gap-1.5">
                {nearestCandidates.map(({ venue: cand, distanceMeters }) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => onOpenVenue(cand)}
                    className="btn-press rounded-full border border-line bg-subtle px-2.5 py-1 text-[11px] font-medium text-ink hover:border-ink"
                  >
                    📍 {cand.name} · {distanceMeters}m
                  </button>
                ))}
              </div>
            </div>
          )}

          {conversion.detours.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                Switched Plans / Detours
              </div>
              <div className="flex flex-wrap gap-1.5">
                {conversion.detours.slice(0, 6).map((d, idx) => {
                  const planned = venueMap.get(d.plannedVenueId);
                  const visited = venueMap.get(d.visitedVenueId);
                  if (!visited) return null;
                  return (
                    <button
                      key={`${d.plannedVenueId}-${d.visitedVenueId}-${idx}`}
                      type="button"
                      onClick={() => onOpenVenue(visited)}
                      className="btn-press rounded-full border border-honey-border bg-honey-soft px-2.5 py-1 text-[11px] font-semibold text-honey-ink"
                    >
                      Planned {planned?.name ?? d.plannedVenueId} → Went to{" "}
                      {visited.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {conversion.unvisitedIntendedVenueIds.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                Planned / Saved But Not Visited Yet (
                {conversion.unvisitedIntendedVenueIds.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {conversion.unvisitedIntendedVenueIds.slice(0, 8).map((vid) => {
                  const v = venueMap.get(vid);
                  if (!v) return null;
                  return (
                    <div
                      key={vid}
                      className="inline-flex items-center gap-1 rounded-full border border-line bg-subtle pl-2.5 pr-1 py-0.5 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenVenue(v)}
                        className="font-medium text-ink hover:underline"
                      >
                        {v.name}
                      </button>
                      {onQuickCheckIn && (
                        <button
                          type="button"
                          onClick={() => void onQuickCheckIn(v)}
                          className="btn-press rounded-full bg-matcha-soft border border-matcha-border px-1.5 py-0.5 text-[10px] font-bold text-matcha-ink"
                          title={`Mark ${v.name} visited`}
                        >
                          ✓ Went
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {conversion.otherVisitedVenueIds.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                Other / Spontaneous Spots Visited (
                {conversion.otherVisitedVenueIds.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {conversion.otherVisitedVenueIds.slice(0, 8).map((vid) => {
                  const v = venueMap.get(vid);
                  if (!v) return null;
                  return (
                    <button
                      key={vid}
                      type="button"
                      onClick={() => onOpenVenue(v)}
                      className="btn-press rounded-full border border-accent/25 bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent-ink"
                    >
                      {v.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {googleSyncOpen && (
        <section
          aria-label="Sync from Google Maps"
          className="rounded-2xl border border-line-strong bg-surface p-4 sm:p-5 shadow-card space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase text-accent">
                Google Maps &amp; Takeout Sync
              </span>
              <h3 className="font-display text-sm sm:text-base font-bold text-ink mt-0.5">
                Sync Saved Places &amp; Track Visited Restaurants from Google
              </h3>
              <p className="text-[11px] text-muted mt-0.5 leading-relaxed">
                Takeout files are parsed locally in your browser — personal exports never leave your device. Export at{" "}
                <a
                  href="https://takeout.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-accent underline"
                >
                  takeout.google.com
                </a>{" "}
                → <strong className="text-ink">Saved</strong> (CSV / <code className="font-mono">Saved Places.json</code>),{" "}
                <strong className="text-ink">Maps (your places)</strong> (<code className="font-mono">Reviews.json</code>), or{" "}
                <strong className="text-ink">Timeline</strong> (<code className="font-mono">Timeline.json</code>).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGoogleSyncOpen(false)}
              className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-xl border border-line bg-subtle/60 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-ink">
                Upload Google Takeout / Timeline / Reviews Files
              </div>
              <p className="text-[11px] text-muted">
                Select up to {MAX_GOOGLE_SYNC_FILES} files at once (<code className="font-mono">.csv</code>, <code className="font-mono">.json</code>, <code className="font-mono">.geojson</code>, <code className="font-mono">.kml</code>). Saved lists sync to <strong>My Saved Places</strong>; Timeline &amp; Reviews populate <strong>Places You&apos;ve Gone</strong>.
              </p>
              <label className="btn-press inline-flex cursor-pointer items-center gap-2 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2">
                <span>
                  {googleSyncBusy ? "Parsing Files..." : "Choose Google Takeout Files"}
                </span>
                <input
                  type="file"
                  multiple
                  accept=".csv,.json,.geojson,.kml,.txt"
                  disabled={googleSyncBusy}
                  onChange={(e) => {
                    const fl = e.target.files;
                    if (fl && fl.length > 0) {
                      void handleGoogleFilesSelected(fl);
                    }
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
            </div>

            <div className="rounded-xl border border-line bg-subtle/60 p-3.5 space-y-2">
              <label
                htmlFor="google-sync-url-input"
                className="block text-xs font-semibold text-ink"
              >
                Or paste shared Google Maps List / My Maps URLs
              </label>
              <textarea
                id="google-sync-url-input"
                rows={2}
                value={googleSyncUrlInput}
                onChange={(e) => setGoogleSyncUrlInput(e.target.value)}
                placeholder="https://maps.app.goo.gl/... or https://www.google.com/maps/d/edit?mid=..."
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink"
              />
              <button
                type="button"
                disabled={googleSyncBusy || !googleSyncUrlInput.trim()}
                onClick={() => void handleGoogleUrlFetch()}
                className="btn-press rounded-xl border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
              >
                {googleSyncBusy ? "Fetching..." : "Fetch Shared Maps Link"}
              </button>
            </div>
          </div>

          {googleSyncError && (
            <div className="rounded-xl border border-closed-border bg-closed-soft px-3 py-2 text-xs font-semibold text-closed-ink">
              {googleSyncError}
            </div>
          )}

          {googleSyncConfirmMsg && (
            <div className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 text-xs font-semibold text-matcha-ink">
              ✓ {googleSyncConfirmMsg}
            </div>
          )}

          {googleSyncPreview && (
            <div className="rounded-xl border border-line-strong bg-subtle/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-semibold text-ink">
                  Preview: {googleSyncPreview.bundle.savedMatches.length} saved match
                  {googleSyncPreview.bundle.savedMatches.length === 1 ? "" : "es"} ·{" "}
                  {googleSyncPreview.bundle.visitedMatches.length} visited match
                  {googleSyncPreview.bundle.visitedMatches.length === 1 ? "" : "es"}
                  {googleSyncPreview.bundle.unmatchedCount > 0 && (
                    <span className="font-normal text-muted">
                      {" "}
                      ({googleSyncPreview.bundle.unmatchedCount} outside {cityName} Atlas skipped)
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setGoogleSyncPreview(null)}
                  className="text-[11px] font-semibold text-muted underline hover:text-ink"
                >
                  Discard Preview
                </button>
              </div>

              {googleSyncPreview.bundle.warnings.length > 0 && (
                <div className="text-[11px] text-honey-ink">
                  {googleSyncPreview.bundle.warnings.join(" ")}
                </div>
              )}

              {googleSyncPreview.bundle.savedMatches.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase text-ink">
                      Matched Saved Places ({googleSyncPreview.selectedSavedIds.size} selected)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setGoogleSyncPreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  selectedSavedIds: new Set(
                                    prev.bundle.savedMatches.map((m) => m.venueId)
                                  )
                                }
                              : null
                          )
                        }
                        className="text-[11px] font-semibold text-ink underline"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        disabled={
                          googleSyncBusy ||
                          !onBulkSyncSavedVenues ||
                          googleSyncPreview.selectedSavedIds.size === 0
                        }
                        onClick={() => void handleConfirmSyncSaved()}
                        className="btn-press rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
                      >
                        Sync {googleSyncPreview.selectedSavedIds.size} to My Saved Places
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                    {googleSyncPreview.bundle.savedMatches.map((item) => {
                      const alreadySaved = savedIds.has(item.venueId);
                      const checked = googleSyncPreview.selectedSavedIds.has(
                        item.venueId
                      );
                      return (
                        <label
                          key={item.venueId}
                          className="flex items-start gap-2 rounded-lg border border-line bg-surface p-2 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const nextChecked = e.target.checked;
                              setGoogleSyncPreview((prev) => {
                                if (!prev) return null;
                                const next = new Set(prev.selectedSavedIds);
                                if (nextChecked) next.add(item.venueId);
                                else next.delete(item.venueId);
                                return { ...prev, selectedSavedIds: next };
                              });
                            }}
                            className="mt-0.5 rounded border-line text-accent"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-ink truncate">
                              {item.venueName}
                            </div>
                            <div className="text-[10.5px] text-muted truncate">
                              {item.neighborhood} · {item.matchReason}
                              {alreadySaved ? " · Already saved" : ""}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {googleSyncPreview.bundle.visitedMatches.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-line">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase text-matcha-ink">
                      Matched Visited Restaurants ({googleSyncPreview.selectedVisitedIds.size} selected)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setGoogleSyncPreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  selectedVisitedIds: new Set(
                                    prev.bundle.visitedMatches.map((m) => m.venueId)
                                  )
                                }
                              : null
                          )
                        }
                        className="text-[11px] font-semibold text-ink underline"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        disabled={
                          googleSyncBusy ||
                          !onBulkSyncVisitedVenues ||
                          googleSyncPreview.selectedVisitedIds.size === 0
                        }
                        onClick={() => void handleConfirmTrackVisited()}
                        className="btn-press rounded-lg bg-matcha px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      >
                        Track {googleSyncPreview.selectedVisitedIds.size} Visited &amp; Tune Taste
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                    {googleSyncPreview.bundle.visitedMatches.map((item) => {
                      const alreadyTried = Boolean(triedMap[item.venueId]);
                      const checked = googleSyncPreview.selectedVisitedIds.has(
                        item.venueId
                      );
                      return (
                        <label
                          key={item.venueId}
                          className="flex items-start gap-2 rounded-lg border border-matcha-border bg-surface p-2 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const nextChecked = e.target.checked;
                              setGoogleSyncPreview((prev) => {
                                if (!prev) return null;
                                const next = new Set(prev.selectedVisitedIds);
                                if (nextChecked) next.add(item.venueId);
                                else next.delete(item.venueId);
                                return { ...prev, selectedVisitedIds: next };
                              });
                            }}
                            className="mt-0.5 rounded border-line text-matcha"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-ink truncate">
                              {item.venueName}
                              {item.rating !== undefined ? ` · ${item.rating}★` : ""}
                            </div>
                            <div className="text-[10.5px] text-muted truncate">
                              {item.neighborhood} · {item.visitCount}x · {item.matchReason}
                              {alreadyTried ? " · Already tracked" : ""}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {savedIds.size > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-ink">
              Your Saved Places ({savedIds.size})
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGoogleSyncOpen(true)}
                className="btn-press rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
              >
                + Sync from Google
              </button>
              <button
                type="button"
                onClick={() => onViewListOnMap(Array.from(savedIds))}
                className="btn-press rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
              >
                Show Saved on Map
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from(savedIds).map((id) => {
              const v = venueMap.get(id);
              if (!v) return null;
              return (
                <article
                  key={v.id}
                  onClick={() => onOpenVenue(v)}
                  className="hover-lift rounded-2xl border border-line bg-surface p-3.5 shadow-card cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-ink truncate">
                      {v.name}
                    </div>
                    <div className="text-[11px] text-muted truncate">
                      {v.cuisine} · {v.neighborhood}
                    </div>
                  </div>
                  {onHostTable && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onHostTable(v);
                      }}
                      className="btn-press shrink-0 rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      Host
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {triedEntries.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-ink">
              Places You&apos;ve Gone (0)
            </h3>
            <p className="text-xs text-muted mt-0.5">
              Track restaurants you&apos;ve visited manually or import your Google Timeline &amp; Maps Reviews to tune For You picks.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGoogleSyncOpen(true)}
            className="btn-press rounded-xl border border-line bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
          >
            Sync Google Timeline / Reviews
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-ink">
              Places You&apos;ve Gone ({filteredTriedEntries.length}
              {filteredTriedEntries.length !== triedEntries.length
                ? ` of ${triedEntries.length}`
                : ""}
              )
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setGoogleSyncOpen(true)}
                className="btn-press rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                Sync from Google
              </button>
              {wouldReturnYesIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCreateQuickList(wouldReturnYesIds)}
                  className="btn-press rounded-xl border border-matcha-border bg-matcha-soft px-3 py-1.5 text-xs font-semibold text-matcha-ink hover:border-matcha"
                >
                  + Save &ldquo;Would Go Again&rdquo; List ({wouldReturnYesIds.length})
                </button>
              )}
            </div>
          </div>

          {crewBusyMsg && (
            <div className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 text-xs font-semibold text-matcha-ink">
              {crewBusyMsg}
            </div>
          )}

          {/* Visited Search & Personalization Sort Bar */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type="search"
                aria-label="Search visited restaurants"
                value={visitedSearchQuery}
                onChange={(e) => setVisitedSearchQuery(e.target.value)}
                placeholder="Search visited spots by name, suburb, cuisine, dish, crew, or note..."
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2 pr-8 text-xs text-ink focus:border-accent focus:outline-none"
              />
              {visitedSearchQuery && (
                <button
                  type="button"
                  aria-label="Clear visited search"
                  onClick={() => setVisitedSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-muted hover:text-ink"
                >
                  ×
                </button>
              )}
            </div>
            <select
              aria-label="Sort visited restaurants"
              value={visitedSortBy}
              onChange={(e) => setVisitedSortBy(e.target.value as VisitedSortBy)}
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink"
            >
              <option value="recent">Sort: Most recent</option>
              <option value="highest_rated">Sort: Highest rated</option>
              <option value="lowest_rated">Sort: Lowest rated</option>
              <option value="most_visited">Sort: Most visited</option>
              <option value="name_az">Sort: Name A–Z</option>
            </select>
          </div>

          {/* Visit filters + Dining Crew ("Who you went with") filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${triedEntries.length})` },
                { id: "yes", label: `👍 Go Again (${conversion.wouldReturnYes})` },
                { id: "maybe", label: `🤔 Maybe (${conversion.wouldReturnMaybe})` },
                { id: "no", label: `👎 One-Time (${conversion.wouldReturnNo})` },
                { id: "google", label: `🗺 Google Tracked (${googleTrackedCount})` },
                { id: "gps", label: `📍 GPS Verified (${conversion.gpsVerifiedCount})` },
                {
                  id: "converted",
                  label: `✓ Converted (${conversion.convertedVenueIds.length})`
                }
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setVisitFilter(tab.id)}
                className={`btn-press rounded-full px-3 py-1 text-xs font-semibold border ${
                  visitFilter === tab.id
                    ? "bg-ink text-white border-ink"
                    : "bg-subtle text-ink border-line hover:border-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {(conversion.crewCounts.length > 0 || conversion.soloCount > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted mr-1">
                Dining Crew:
              </span>
              <button
                type="button"
                onClick={() => setCrewFilter(null)}
                className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                  crewFilter === null
                    ? "bg-accent text-white border-accent"
                    : "bg-subtle text-ink border-line hover:border-ink"
                }`}
              >
                Everyone ({triedEntries.length})
              </button>
              <button
                type="button"
                onClick={() =>
                  setCrewFilter((prev) =>
                    prev === "__solo__" ? null : "__solo__"
                  )
                }
                className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                  crewFilter === "__solo__"
                    ? "bg-accent text-white border-accent"
                    : "bg-subtle text-ink border-line hover:border-ink"
                }`}
              >
                Solo ({conversion.soloCount})
              </button>
              {conversion.crewCounts.map((member) => {
                const key = member.name.toLowerCase();
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      setCrewFilter((prev) => (prev === key ? null : key))
                    }
                    className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                      crewFilter === key
                        ? "bg-accent text-white border-accent"
                        : "bg-subtle text-ink border-line hover:border-ink"
                    }`}
                  >
                    @{member.name} ({member.count})
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredTriedEntries.map((entry) => {
              const v = venueMap.get(entry.venueId);
              if (!v) return null;
              const allowLocalConvex =
                typeof window !== "undefined" &&
                (window.location.hostname === "localhost" ||
                  window.location.hostname === "127.0.0.1");
              const hasPhoto = isSafeReviewPhotoUrl(
                entry.photoUrl,
                allowLocalConvex
              );
              const cleanCompanions = sanitizeCompanionsClient(
                entry.companions ?? []
              );
              const cleanDishes = sanitizeDishesClient(entry.dishes ?? []);
              const switchedVenue = entry.switchedFromVenueId
                ? venueMap.get(entry.switchedFromVenueId)
                : undefined;
              const pickerOpen = listPickerVenueId === entry.venueId;
              const cardBusy = quickBusyVenueId === entry.venueId;
              const tasteImpact =
                entry.rating >= 4 || entry.wouldReturn === "yes"
                  ? {
                      label: `↑ Boosts ${v.cuisine} · ${v.neighborhood}`,
                      cls: "bg-matcha-soft border-matcha-border text-matcha-ink"
                    }
                  : entry.rating <= 2 || entry.wouldReturn === "no"
                    ? {
                        label: "↓ Downranks similar spots",
                        cls: "bg-closed-soft border-closed-border text-closed-ink"
                      }
                    : {
                        label: "• Neutral taste signal",
                        cls: "bg-subtle border-line text-muted"
                      };

              return (
                <article
                  key={entry.venueId}
                  onClick={() => onOpenVenue(v)}
                  className="hover-lift rounded-2xl border border-matcha-border bg-surface p-4 shadow-card cursor-pointer space-y-2.5"
                >
                  {hasPhoto && entry.photoUrl && (
                    <div className="h-28 w-full overflow-hidden rounded-xl border border-line bg-subtle">
                      <img
                        src={entry.photoUrl}
                        alt={`Your photo at ${v.name}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-bold text-matcha-ink truncate">
                      ✓ {v.name}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 font-bold text-honey-ink tabular">
                      <StarIcon className="w-3 h-3 text-honey" />
                      {entry.rating}/5
                    </span>
                  </div>
                  <div className="text-[11px] text-muted">
                    {v.cuisine} · {v.neighborhood} · Visited {entry.triedAtLabel}
                    {(entry.visitCount ?? 1) > 1
                      ? ` · ${entry.visitCount}x visits`
                      : ""}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-[10px]">
                    <span
                      className={`rounded-full border px-2 py-0.5 font-semibold ${tasteImpact.cls}`}
                    >
                      {tasteImpact.label}
                    </span>
                    {entry.visitSource === "google_import" && (
                      <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-semibold text-ink">
                        🗺 Google
                      </span>
                    )}
                    {entry.lastWaitTier && (
                      <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-semibold text-ink">
                        {formatWaitTierLabel(entry.lastWaitTier)}
                      </span>
                    )}
                    {entry.gpsVerified && (
                      <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 font-semibold text-matcha-ink">
                        📍 GPS Verified
                        {entry.distanceMeters !== undefined
                          ? ` (${entry.distanceMeters}m)`
                          : ""}
                      </span>
                    )}
                    {entry.convertedFromIntent && (
                      <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-semibold text-ink">
                        ✓ Converted ({entry.convertedFromIntent})
                      </span>
                    )}
                    {entry.switchedFromVenueId && (
                      <span className="rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 font-semibold text-honey-ink">
                        Detour from {switchedVenue?.name ?? entry.switchedFromVenueId}
                      </span>
                    )}
                    {cleanCompanions.length > 0 ? (
                      <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 font-semibold text-accent-ink">
                        with {cleanCompanions.join(", ")}
                      </span>
                    ) : (
                      <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-medium text-muted">
                        Solo
                      </span>
                    )}
                  </div>

                  {cleanDishes.length > 0 && (
                    <div className="flex flex-wrap gap-1 text-[10px]">
                      {cleanDishes.map((d) => (
                        <span
                          key={d}
                          className="rounded-md bg-honey-soft border border-honey-border px-1.5 py-0.5 font-semibold text-honey-ink"
                        >
                          🍽 {d}
                        </span>
                      ))}
                    </div>
                  )}

                  {entry.note && (
                    <p className="text-xs text-ink">&ldquo;{entry.note}&rdquo;</p>
                  )}

                  {/* Inline Personalization Rating, Would Go Again, Save to List & Remove */}
                  <div
                    className="pt-2 border-t border-line/70 space-y-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div
                        className="inline-flex items-center gap-0.5"
                        role="group"
                        aria-label={`Rate ${v.name} for personalization`}
                      >
                        <span className="text-[10px] font-semibold text-muted mr-1">
                          Taste:
                        </span>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            disabled={cardBusy || !onUpdateTriedQuick}
                            aria-label={`Set ${v.name} rating to ${star} stars`}
                            onClick={async () => {
                              if (!onUpdateTriedQuick) return;
                              setQuickBusyVenueId(entry.venueId);
                              try {
                                await onUpdateTriedQuick({
                                  venueId: entry.venueId,
                                  rating: star
                                });
                              } finally {
                                setQuickBusyVenueId(null);
                              }
                            }}
                            className={`rounded px-1 py-0.5 text-xs font-bold transition ${
                              star <= entry.rating
                                ? "text-honey"
                                : "text-muted/45 hover:text-honey"
                            }`}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={cardBusy || !onUpdateTriedQuick}
                        title="Remove from visited & personalization"
                        onClick={async () => {
                          if (!onUpdateTriedQuick) return;
                          setQuickBusyVenueId(entry.venueId);
                          try {
                            await onUpdateTriedQuick({
                              venueId: entry.venueId,
                              remove: true
                            });
                          } finally {
                            setQuickBusyVenueId(null);
                          }
                        }}
                        className="text-[10.5px] font-semibold text-muted hover:text-closed-ink"
                      >
                        Remove
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div
                        className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-[10.5px] font-semibold"
                        role="group"
                        aria-label={`Would you go again to ${v.name}`}
                      >
                        {(
                          [
                            { id: "yes", label: "👍 Go Again" },
                            { id: "maybe", label: "🤔 Maybe" },
                            { id: "no", label: "👎 No" }
                          ] as const
                        ).map((opt) => {
                          const active = entry.wouldReturn === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={cardBusy || !onUpdateTriedQuick}
                              onClick={async () => {
                                if (!onUpdateTriedQuick) return;
                                setQuickBusyVenueId(entry.venueId);
                                try {
                                  await onUpdateTriedQuick({
                                    venueId: entry.venueId,
                                    wouldReturn: opt.id
                                  });
                                  if (opt.id === "yes") {
                                    setListPickerVenueId(entry.venueId);
                                  }
                                } finally {
                                  setQuickBusyVenueId(null);
                                }
                              }}
                              className={`rounded-md px-2 py-0.5 transition ${
                                active
                                  ? opt.id === "yes"
                                    ? "bg-matcha text-white"
                                    : opt.id === "maybe"
                                      ? "bg-honey text-white"
                                      : "bg-ink text-white"
                                  : "text-muted hover:text-ink"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setListPickerVenueId((prev) =>
                            prev === entry.venueId ? null : entry.venueId
                          )
                        }
                        className="btn-press rounded-lg border border-line bg-surface px-2.5 py-1 text-[10.5px] font-semibold text-ink hover:border-ink"
                      >
                        {pickerOpen ? "Hide Lists" : "+ Save to List"}
                      </button>
                    </div>

                    {pickerOpen && (
                      <div className="rounded-xl border border-line bg-surface p-2.5 space-y-1.5">
                        <div className="text-[10.5px] font-bold text-ink">
                          Save {v.name} to a list:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {editableLists.map((list) => {
                            const inList = list.venueIds.includes(entry.venueId);
                            return (
                              <button
                                key={list.id}
                                type="button"
                                disabled={!onToggleVenueInList}
                                onClick={() =>
                                  void onToggleVenueInList?.(
                                    list.id,
                                    entry.venueId
                                  )
                                }
                                className={`btn-press rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold border ${
                                  inList
                                    ? "bg-matcha text-white border-matcha"
                                    : "bg-subtle text-ink border-line hover:border-ink"
                                }`}
                              >
                                {inList ? "✓ " : "+ "}
                                {list.title}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() =>
                              void handleCreateQuickList([entry.venueId])
                            }
                            className="btn-press rounded-full border border-dashed border-accent px-2.5 py-0.5 text-[10.5px] font-semibold text-accent-ink hover:bg-accent-soft"
                          >
                            + New &ldquo;Would Go Again&rdquo; List
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {filteredTriedEntries.length === 0 && (
            <div className="rounded-2xl border border-line bg-surface p-6 text-center text-xs text-muted">
              No visited spots match the active search or filters.{" "}
              <button
                type="button"
                onClick={() => {
                  setVisitedSearchQuery("");
                  setVisitFilter("all");
                  setCrewFilter(null);
                }}
                className="font-semibold text-accent underline"
              >
                Reset visit filters
              </button>
            </div>
          )}
        </div>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-ink">
            Community &amp; Personal Lists ({sortedLists.length})
          </h3>
          <div className="inline-flex flex-wrap rounded-xl bg-subtle p-1 border border-line text-[11px] font-semibold">
            {(
              [
                { id: "upvotes", label: "Most Upvoted" },
                { id: "most_exported", label: "Most Exported" },
                { id: "newest", label: "Newest" }
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortBy(opt.id)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  sortBy === opt.id
                    ? "bg-ink text-white"
                    : "text-muted hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedLists.map((list) => {
            const customList = list.customPlaces ?? [];
            const totalSpots = list.venueIds.length + customList.length;
            const isOwned =
              Boolean(list.isOwner) ||
              (!list.id.startsWith("seed-") && list.id.startsWith("list-"));
            const canEdit = Boolean(list.canEdit ?? isOwned);
            const collabCount = list.collaborators?.length ?? 0;
            const isTrending = trendingIds.has(list.id);
            const hasAtlasVenue = list.venueIds.some((id) => venueMap.has(id));
            let topConsensusPick: { name: string; score: number } | null = null;
            if (list.spotVotes) {
              for (const [spotKey, summary] of Object.entries(list.spotVotes)) {
                if (
                  summary.score > 0 &&
                  (!topConsensusPick || summary.score > topConsensusPick.score)
                ) {
                  const spotName =
                    venueMap.get(spotKey)?.name ||
                    customList.find((c) => c.id === spotKey)?.name;
                  if (spotName) {
                    topConsensusPick = { name: spotName, score: summary.score };
                  }
                }
              }
            }
            const attachedCount = list.attachedVideos?.length ?? 0;
            const atlasVideoCount = list.venueIds.reduce((acc, vid) => {
              const v = venueMap.get(vid);
              if (!v) return acc;
              return (
                acc +
                v.tiktok_videos.length +
                v.instagram_reels.length +
                v.youtube_videos.length
              );
            }, 0);
            const totalVideos = attachedCount + atlasVideoCount;
            const visibleAtlas = list.venueIds.slice(0, 6);
            const visibleCustom = customList.slice(
              0,
              Math.max(0, 6 - visibleAtlas.length)
            );
            const overflowCount = Math.max(
              0,
              totalSpots - visibleAtlas.length - visibleCustom.length
            );

            return (
              <article
                key={list.id}
                className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase">
                      <span
                        className={`rounded-full px-2 py-0.5 ${
                          list.isPublic
                            ? "bg-accent-soft text-accent-ink border border-accent/25"
                            : "bg-subtle text-muted border border-line"
                        }`}
                      >
                        {list.isPublic ? "Public List" : "Private"}
                      </span>
                      {list.collaborative && (
                        <span className="rounded-full bg-matcha-soft text-matcha-ink border border-matcha-border px-2 py-0.5 tabular">
                          👥 Collab{collabCount > 0 ? ` (${collabCount + 1})` : ""}
                        </span>
                      )}
                      {topConsensusPick && (
                        <span className="rounded-full bg-matcha-soft text-matcha-ink border border-matcha-border px-2 py-0.5 tabular">
                          ★ Top Pick: {topConsensusPick.name} (+{topConsensusPick.score})
                        </span>
                      )}
                      {isTrending && (
                        <span className="rounded-full bg-honey-soft text-honey-ink border border-honey-border px-2 py-0.5">
                          🔥 Trending
                        </span>
                      )}
                      {customList.length > 0 && (
                        <span className="rounded-full bg-matcha-soft text-matcha-ink border border-matcha-border px-2 py-0.5">
                          +{customList.length} custom
                        </span>
                      )}
                      {totalVideos > 0 && (
                        <span className="rounded-full bg-accent-soft/80 border border-accent/25 px-2 py-0.5 text-accent-ink tabular">
                          ▶ {totalVideos}{" "}
                          {totalVideos === 1 ? "video" : "videos"}
                        </span>
                      )}
                      {(list.exportCount ?? 0) > 0 && (
                        <span
                          title={
                            list.lastExportedLabel
                              ? `Last exported ${list.lastExportedLabel}`
                              : undefined
                          }
                          className="rounded-full bg-subtle border border-line px-2 py-0.5 text-ink tabular"
                        >
                          ↗ {list.exportCount}{" "}
                          {list.exportCount === 1 ? "export" : "exports"}
                        </span>
                      )}
                      <span className="text-muted">
                        by {list.authorHandle} · {totalSpots} spots
                      </span>
                      {list.lastEditedByHandle &&
                        list.lastEditedByHandle !== list.authorHandle && (
                          <span className="text-muted/85 lowercase font-medium">
                            · edited by {list.lastEditedByHandle}
                            {list.lastEditedAtLabel
                              ? ` (${list.lastEditedAtLabel})`
                              : ""}
                          </span>
                        )}
                    </div>
                    <h4 className="font-display text-base font-bold text-ink">
                      {list.title}
                    </h4>
                    <p className="text-xs text-muted">{list.description}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onUpvoteList(list.id)}
                    className={`btn-press shrink-0 flex flex-col items-center justify-center w-12 h-12 rounded-xl border text-xs font-extrabold ${
                      list.upvotedByMe
                        ? "bg-accent text-white border-accent"
                        : "bg-subtle text-ink border-line hover:border-ink"
                    }`}
                    aria-label={`Upvote ${list.title}`}
                  >
                    <span className="leading-none text-[10px]">▲</span>
                    <span className="tabular">{list.upvotes}</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {visibleAtlas.map((vid) => {
                    const v = venueMap.get(vid);
                    if (!v) return null;
                    return (
                      <button
                        key={vid}
                        type="button"
                        onClick={() => onOpenVenue(v)}
                        title={`${v.name} · ${v.cuisine} · ${v.neighborhood}`}
                        className="rounded-full bg-subtle border border-line px-2.5 py-0.5 text-[11px] font-medium text-ink hover:border-ink"
                      >
                        {v.name}
                      </button>
                    );
                  })}
                  {visibleCustom.map((cp) => (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => onOpenCustomPlace?.(cp, list.authorName)}
                      className="rounded-full bg-matcha-soft/60 border border-matcha-border px-2.5 py-0.5 text-[11px] font-medium text-matcha-ink hover:border-matcha"
                    >
                      {cp.name}
                    </button>
                  ))}
                  {overflowCount > 0 && (
                    <span className="rounded-full bg-subtle border border-line px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                      +{overflowCount} more
                    </span>
                  )}
                </div>

                <div className="pt-2 border-t border-line flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWatchTargetId(list.id)}
                    className="btn-press rounded-xl border border-accent/30 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-ink hover:border-accent"
                  >
                    ▶ Watch
                  </button>
                  {totalSpots >= 2 && (
                    <button
                      type="button"
                      onClick={() => openExportModal(list.id, "itinerary")}
                      className="btn-press rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      Plan Days
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setBuilderSession({ mode: "fork", list })
                    }
                    className="btn-press rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                  >
                    Remix
                  </button>
                  {(isOwned || list.isCollaborator) && onOpenCollabList && (
                    <button
                      type="button"
                      onClick={() => onOpenCollabList(list)}
                      className="btn-press rounded-xl border border-matcha-border bg-matcha-soft/70 px-2.5 py-1.5 text-xs font-semibold text-matcha-ink hover:border-matcha"
                    >
                      Collaborate
                    </button>
                  )}
                  {onHostTableFromList && hasAtlasVenue && (
                    <button
                      type="button"
                      onClick={() => onHostTableFromList(list)}
                      className="btn-press rounded-xl border border-matcha-border bg-matcha-soft px-2.5 py-1.5 text-xs font-semibold text-matcha-ink hover:border-matcha"
                    >
                      Host Table
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        setBuilderSession({ mode: "edit", list })
                      }
                      className="btn-press rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      Edit
                    </button>
                  )}
                  {isOwned && (
                    <>
                      {confirmDeleteId === list.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteList?.(list.id);
                            setConfirmDeleteId(null);
                          }}
                          className="btn-press rounded-xl border border-accent bg-accent px-2.5 py-1.5 text-xs font-semibold text-white"
                        >
                          Confirm Delete?
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(list.id)}
                          className="btn-press rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-xs font-semibold text-muted hover:text-accent hover:border-accent"
                        >
                          Delete
                        </button>
                      )}
                    </>
                  )}
                  {onShareList &&
                    (list.isPublic ||
                      (list.id.startsWith("list-") &&
                        list.venueIds.length > 0)) && (
                    <button
                      type="button"
                      onClick={() => onShareList(list)}
                      className="btn-press rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      {list.id.startsWith("list-") ? "Share Link" : "Share"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openExportModal(list.id, "export")}
                    className="btn-press rounded-xl border border-line bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                  >
                    Export to Google Maps
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onViewListOnMap(list.venueIds, list.customPlaces)
                    }
                    className="btn-press rounded-xl bg-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ink-2"
                  >
                    View {totalSpots} {totalSpots === 1 ? "Spot" : "Spots"} on Map
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        </div>
        </>
      )}

      <ListExportModal
        list={exportTarget}
        city={city}
        venues={venues}
        exportHistory={exportHistory}
        calendarEvents={calendarEvents}
        onOpenCalendarSync={onOpenCalendarSync}
        initialTab={exportModalTab}
        onClose={() => setExportTargetId(null)}
        onExportTracked={onTrackListExport}
      />

      <WatchListModal
        list={watchTarget}
        venues={venues}
        savedIds={savedIds}
        triedMap={triedMap}
        onToggleSave={onToggleSave}
        onToggleTried={onToggleTried}
        onClose={() => setWatchTargetId(null)}
        onOpenVenue={onOpenVenue}
        onOpenCustomPlace={onOpenCustomPlace}
        onExportList={(l) => openExportModal(l.id, "export")}
        onShareList={onShareList}
        onAttachVenueYoutube={onAttachVenueYoutube}
        onVoteSpot={onVoteListSpot}
        onHostTableFromList={onHostTableFromList}
      />
    </div>
  );
}

export function CalendarSyncModal({
  open,
  onClose,
  events,
  onSetEvents
}: {
  open: boolean;
  onClose: () => void;
  events: CalendarBusyEvent[];
  onSetEvents: (next: CalendarBusyEvent[]) => void;
}) {
  const [icsUrl, setIcsUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseIcsText(text);
    onSetEvents(parsed);
    setStatusMsg(
      `Imported ${parsed.length} busy calendar events from ${file.name}.`
    );
  };

  const handleUrlSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!icsUrl.trim()) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      const resp = await fetch("/api/parse-ics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: icsUrl.trim() })
      });
      const data = await resp.json();
      if (!resp.ok) {
        setStatusMsg(data.error || "Could not load .ics calendar URL.");
      } else {
        onSetEvents(data.events || []);
        setStatusMsg(
          `Synced ${(data.events || []).length} events from calendar URL.`
        );
        setIcsUrl("");
      }
    } catch {
      setStatusMsg("Network error syncing .ics URL.");
    } finally {
      setLoading(false);
    }
  };

  const addNeuripsPreset = () => {
    const preset: CalendarBusyEvent[] = [
      { id: "n-mon", title: "NeurIPS Tutorials & Opening", startMs: Date.parse("2026-12-07T09:00:00+11:00"), endMs: Date.parse("2026-12-07T17:30:00+11:00") },
      { id: "n-tue", title: "NeurIPS Main Keynotes & Posters", startMs: Date.parse("2026-12-08T09:00:00+11:00"), endMs: Date.parse("2026-12-08T18:00:00+11:00") },
      { id: "n-wed", title: "NeurIPS Orals & Poster Session", startMs: Date.parse("2026-12-09T09:00:00+11:00"), endMs: Date.parse("2026-12-09T18:00:00+11:00") },
      { id: "n-thu", title: "NeurIPS Main Conference Day 3", startMs: Date.parse("2026-12-10T09:00:00+11:00"), endMs: Date.parse("2026-12-10T17:30:00+11:00") },
      { id: "n-fri", title: "NeurIPS Workshops", startMs: Date.parse("2026-12-11T09:00:00+11:00"), endMs: Date.parse("2026-12-11T17:00:00+11:00") }
    ];
    onSetEvents(preset);
    setStatusMsg(
      "Loaded NeurIPS 2026 daytime conference sessions (9am–5:30pm AEDT). Evenings show as Free!"
    );
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      ariaLabel="Sync Calendar"
      layer="modal"
      placement="center"
      backdropClassName="bg-ink/55 dark:bg-black/70 sm:bg-ink/45 sm:dark:bg-black/70 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className="anim-modal-fade relative z-10 flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-float"
        >
          <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
            <div>
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
                Smart Availability Check
              </span>
              <h2 className="font-display text-lg font-bold text-ink mt-0.5">
                Sync Your Calendar (.ics)
              </h2>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full border border-line bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95"
            >
              ×
            </button>
          </div>

          <div
            data-modal-scroll="true"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-4 sm:px-6 sm:pb-5 space-y-4 [-webkit-overflow-scrolling:touch]"
          >
            <p className="text-xs text-muted leading-relaxed">
              Import your Google Calendar, Apple Calendar, Outlook, or NeurIPS `.ics` file/URL. Every Meetup and Booking slot automatically shows whether you are <strong>Free</strong> or have a <strong>Conflict</strong>.
            </p>

            <form onSubmit={handleUrlSync} className="space-y-2">
              <label className="block text-xs font-semibold text-ink">
                Paste Public / Secret .ics Calendar URL
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={icsUrl}
                  onChange={(e) => setIcsUrl(e.target.value)}
                  placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                  className="flex-1 min-w-0 rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-press cursor-pointer touch-manipulation rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white shrink-0"
                >
                  {loading ? "..." : "Sync"}
                </button>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <label className="btn-press cursor-pointer touch-manipulation rounded-xl border border-line bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink">
                Upload .ics File
                <input
                  type="file"
                  accept=".ics,text/calendar"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={addNeuripsPreset}
                className="btn-press cursor-pointer touch-manipulation rounded-xl border border-matcha-border bg-matcha-soft px-3.5 py-2 text-xs font-semibold text-matcha-ink hover:border-matcha"
              >
                Load NeurIPS Daytime Schedule
              </button>
              {events.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onSetEvents([]);
                    setStatusMsg("Cleared synced calendar.");
                  }}
                  className="cursor-pointer touch-manipulation text-xs text-muted underline"
                >
                  Clear ({events.length})
                </button>
              )}
            </div>

            {statusMsg && (
              <div className="rounded-xl bg-matcha-soft border border-matcha-border px-3 py-2 text-xs font-semibold text-matcha-ink">
                {statusMsg}
              </div>
            )}

            {events.length > 0 && (
              <div className="space-y-1.5 max-h-44 overflow-y-auto pt-1">
                <div className="font-mono text-[10.5px] font-bold uppercase text-muted">
                  Synced Busy Blocks ({events.length})
                </div>
                {events.slice(0, 12).map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg bg-subtle border border-line px-3 py-1.5 text-xs flex justify-between gap-2"
                  >
                    <span className="font-semibold text-ink truncate">
                      {ev.title}
                    </span>
                    <span className="font-mono text-[10px] text-muted shrink-0">
                      {new Date(ev.startMs).toLocaleDateString("en-AU", {
                        weekday: "short",
                        day: "numeric",
                        month: "short"
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-line bg-surface px-5 py-3 sm:px-6 flex justify-end">
            <button
              type="button"
              onClick={handleClose}
              className="btn-press min-h-[40px] cursor-pointer touch-manipulation rounded-xl border border-line bg-subtle px-4 py-2 text-xs font-semibold text-ink hover:border-ink"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
