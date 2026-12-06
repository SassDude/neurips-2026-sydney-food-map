"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  TriedEntry,
  UserListItem,
  Venue,
  VenueIntentItem,
  VenueReviewStats,
  WouldReturnChoice
} from "@/lib/types";
import type { TasteProfile } from "@/lib/taste";
import { computeBench } from "@/lib/bench";
import {
  computeConversionSummary,
  formatWaitTierLabel,
  sanitizeCompanionsClient,
  sanitizeDishesClient
} from "@/lib/visits";
import { parseIcsText, type CalendarBusyEvent } from "@/lib/ics";
import { isSafeHttpUrl, isSafeReviewPhotoUrl } from "@/lib/url-safety";
import { CameraIcon, CuisineIcon, StarIcon } from "./CuisineIcon";

export function BenchView({
  cityName = "Sydney",
  venues,
  triedMap,
  reviewStatsMap = {},
  onOpenVenue,
  onToggleTried,
  onHostTable
}: {
  cityName?: string;
  venues: Venue[];
  triedMap: Record<string, TriedEntry>;
  reviewStatsMap?: Record<string, VenueReviewStats>;
  onOpenVenue: (v: Venue) => void;
  onToggleTried: (venueId: string) => void;
  onHostTable?: (v: Venue) => void;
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
                  {isSafeHttpUrl(v.booking_url) && v.booking_url && (
                    <a
                      href={v.booking_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="btn-press rounded-xl bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-ink-2"
                    >
                      Book
                    </a>
                  )}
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
  cityName = "Sydney",
  venues,
  savedIds,
  triedMap,
  lists,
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
  onToggleVenueInList,
  onCreateList,
  onUpvoteList,
  onOpenVenue,
  onHostTable,
  onViewListOnMap,
  onViewAllVisitedOnMap,
  userDisplayName
}: {
  cityName?: string;
  venues: Venue[];
  savedIds: Set<string>;
  triedMap: Record<string, TriedEntry>;
  lists: UserListItem[];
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
    wouldReturn?: WouldReturnChoice;
    companions?: string[];
  }) => Promise<void> | void;
  onToggleVenueInList?: (
    listId: string,
    venueId: string
  ) => Promise<void> | void;
  onCreateList: (list: {
    title: string;
    description: string;
    venueIds: string[];
    isPublic: boolean;
  }) => Promise<boolean> | boolean | void;
  onUpvoteList: (listId: string) => void;
  onOpenVenue: (v: Venue) => void;
  onHostTable?: (v: Venue) => void;
  onViewListOnMap: (venueIds: string[]) => void;
  onViewAllVisitedOnMap?: (venueIds: string[]) => void;
  userDisplayName: string;
}) {
  const [showBuilder, setShowBuilder] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [pickSearch, setPickSearch] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);
  const [visitFilter, setVisitFilter] = useState<
    "all" | "yes" | "maybe" | "no" | "gps" | "converted"
  >("all");
  const [crewFilter, setCrewFilter] = useState<string | null>(null);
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
  const physicalCount = venues.filter(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  ).length;
  const triedEntries = useMemo(
    () =>
      Object.values(triedMap).sort(
        (a, b) => (b.triedAt || 0) - (a.triedAt || 0)
      ),
    [triedMap]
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

  const filteredTriedEntries = useMemo(() => {
    return triedEntries.filter((entry) => {
      if (visitFilter === "yes" && entry.wouldReturn !== "yes") return false;
      if (visitFilter === "maybe" && entry.wouldReturn !== "maybe") return false;
      if (visitFilter === "no" && entry.wouldReturn !== "no") return false;
      if (visitFilter === "gps" && !entry.gpsVerified) return false;
      if (
        visitFilter === "converted" &&
        !conversion.convertedVenueIds.includes(entry.venueId)
      ) {
        return false;
      }

      if (crewFilter === "__solo__") {
        if (sanitizeCompanionsClient(entry.companions ?? []).length > 0) {
          return false;
        }
      } else if (crewFilter) {
        const clean = sanitizeCompanionsClient(entry.companions ?? []).map(
          (c) => c.toLowerCase()
        );
        if (!clean.includes(crewFilter)) return false;
      }
      return true;
    });
  }, [triedEntries, visitFilter, crewFilter, conversion.convertedVenueIds]);

  const searchableVenues = useMemo(() => {
    const q = pickSearch.trim().toLowerCase();
    return venues
      .filter((v) => v.tier !== "hq" && v.tier !== "precinct")
      .filter(
        (v) =>
          !q ||
          v.name.toLowerCase().includes(q) ||
          v.neighborhood.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [venues, pickSearch]);

  const togglePick = (id: string) => {
    setFormErr(null);
    setPickedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || pickedIds.length === 0) {
      setFormErr("Enter a title and pick at least 1 restaurant below.");
      return;
    }
    setFormErr(null);
    const res = await onCreateList({
      title: title.trim(),
      description:
        description.trim() ||
        `Curated ${cityName} food list by ${userDisplayName || "a diner"}.`,
      venueIds: pickedIds,
      isPublic
    });
    if (res === false) {
      return;
    }
    setTitle("");
    setDescription("");
    setPickedIds([]);
    setShowBuilder(false);
  };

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
      title: "Would Go Again · Sydney",
      description: "Restaurants I visited and definitely want to revisit.",
      venueIds: venueIdsToAdd,
      isPublic: false
    });
    if (ok !== false) {
      setCrewBusyMsg(
        `Created private list "Would Go Again · Sydney" (${venueIdsToAdd.length} spot${venueIdsToAdd.length === 1 ? "" : "s"}).`
      );
      setListPickerVenueId(null);
    }
  };

  return (
    <div className="space-y-6">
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
              Keep private revisit lists or publish recommendations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (pickedIds.length === 0 && savedIds.size > 0) {
                setPickedIds(Array.from(savedIds).slice(0, 8));
              }
              setShowBuilder((v) => !v);
            }}
            className="btn-press rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
          >
            {showBuilder ? "Close List Builder" : "+ Create New List"}
          </button>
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

      {showBuilder && (
        <form
          onSubmit={handlePublish}
          className="anim-arc-in rounded-2xl border border-line-strong bg-surface p-5 shadow-card space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-ink">
              Create &amp; Publish a Custom Food List
            </h3>
            <div className="inline-flex rounded-full bg-subtle p-1 border border-line text-xs font-semibold">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`rounded-full px-3 py-1 transition ${
                  isPublic ? "bg-ink text-white" : "text-muted"
                }`}
              >
                Public (Upvotable)
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`rounded-full px-3 py-1 transition ${
                  !isPublic ? "bg-ink text-white" : "text-muted"
                }`}
              >
                Private (Only You)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="List title (e.g. Best Post-Poster Late Bites Near ICC)"
              className="rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs text-ink"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description / vibe"
              className="rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs text-ink"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">
                Pick spots ({pickedIds.length} selected)
              </span>
              <input
                type="search"
                value={pickSearch}
                onChange={(e) => setPickSearch(e.target.value)}
                placeholder="Filter venues..."
                className="rounded-lg border border-line bg-subtle px-2.5 py-1 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-1">
              {searchableVenues.map((v) => {
                const picked = pickedIds.includes(v.id);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => togglePick(v.id)}
                    className={`btn-press rounded-full px-3 py-1 text-xs font-medium border ${
                      picked
                        ? "bg-accent text-white border-accent"
                        : "bg-subtle text-ink border-line hover:border-ink"
                    }`}
                  >
                    {picked ? "✓ " : "+ "}
                    {v.name}
                  </button>
                );
              })}
            </div>
          </div>

          {formErr && (
            <p className="rounded-xl bg-accent-soft border border-accent/25 px-3 py-2 text-xs font-semibold text-accent-ink">
              {formErr}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-press rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white"
            >
              {isPublic ? "Publish Public List" : "Save Private List"}
            </button>
          </div>
        </form>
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

      {savedIds.size > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-ink">
              Your Saved Places ({savedIds.size})
            </h3>
            <button
              type="button"
              onClick={() => onViewListOnMap(Array.from(savedIds))}
              className="btn-press rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
            >
              Show Saved on Map
            </button>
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

      {triedEntries.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-ink">
              Places You&apos;ve Gone ({filteredTriedEntries.length}
              {filteredTriedEntries.length !== triedEntries.length
                ? ` of ${triedEntries.length}`
                : ""}
              )
            </h3>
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

          {crewBusyMsg && (
            <div className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 text-xs font-semibold text-matcha-ink">
              {crewBusyMsg}
            </div>
          )}

          {/* Visit filters + Dining Crew ("Who you went with") filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${triedEntries.length})` },
                { id: "yes", label: `👍 Go Again (${conversion.wouldReturnYes})` },
                { id: "maybe", label: `🤔 Maybe (${conversion.wouldReturnMaybe})` },
                { id: "no", label: `👎 One-Time (${conversion.wouldReturnNo})` },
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

              return (
                <article
                  key={entry.venueId}
                  onClick={() => onOpenVenue(v)}
                  className="hover-lift rounded-2xl border border-matcha-border bg-[#FAFDFB] p-4 shadow-card cursor-pointer space-y-2.5"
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

                  {/* Quick Would Go Again + Save to List controls */}
                  <div
                    className="pt-2 border-t border-line/70 space-y-2"
                    onClick={(e) => e.stopPropagation()}
                  >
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
              No visited spots match the active filters.{" "}
              <button
                type="button"
                onClick={() => {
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
        <h3 className="font-display text-sm font-bold text-ink">
          Community &amp; Personal Lists ({lists.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {lists.map((list) => (
            <article
              key={list.id}
              className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase">
                    <span
                      className={`rounded-full px-2 py-0.5 ${
                        list.isPublic
                          ? "bg-accent-soft text-accent-ink border border-accent/25"
                          : "bg-subtle text-muted border border-line"
                      }`}
                    >
                      {list.isPublic ? "Public List" : "Private"}
                    </span>
                    <span className="text-muted">
                      by {list.authorHandle} · {list.venueIds.length} spots
                    </span>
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
                {list.venueIds.slice(0, 5).map((vid) => {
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
                      {v.name}{" "}
                      <span className="text-[10px] text-muted font-normal">
                        · {v.cuisine}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-line flex justify-end">
                <button
                  type="button"
                  onClick={() => onViewListOnMap(list.venueIds)}
                  className="btn-press rounded-xl bg-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ink-2"
                >
                  View {list.venueIds.length} Spots on Map
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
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
  const pointerDownOnBackdropRef = useRef(false);
  const [vpBounds, setVpBounds] = useState<{ top: number; height: number } | null>(
    null
  );

  useEffect(() => {
    if (!open || typeof window === "undefined") {
      setVpBounds(null);
      return;
    }

    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const vp = window.visualViewport;
    const syncViewport = () => {
      if (!vp) {
        setVpBounds(null);
        return;
      }
      const keyboardOpen = vp.height < window.innerHeight - 80;
      const viewportShifted = vp.offsetTop > 0;
      if (!keyboardOpen && !viewportShifted) {
        setVpBounds((prev) => (prev === null ? prev : null));
        return;
      }
      const nextTop = Math.max(0, Math.round(vp.offsetTop));
      const nextHeight = Math.max(200, Math.round(vp.height));
      setVpBounds((prev) =>
        prev && prev.top === nextTop && prev.height === nextHeight
          ? prev
          : { top: nextTop, height: nextHeight }
      );
    };

    syncViewport();
    if (vp) {
      vp.addEventListener("resize", syncViewport);
      vp.addEventListener("scroll", syncViewport);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      if (vp) {
        vp.removeEventListener("resize", syncViewport);
        vp.removeEventListener("scroll", syncViewport);
      }
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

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

  const modalNode = (
    <div
      style={
        vpBounds
          ? { top: vpBounds.top, left: 0, right: 0, height: vpBounds.height }
          : undefined
      }
      className={`fixed ${vpBounds ? "" : "inset-0 "}z-[70] flex justify-center overflow-y-auto overscroll-contain bg-ink/55 sm:bg-ink/45 p-4 sm:backdrop-blur-[3px]`}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const startedOnBackdrop = pointerDownOnBackdropRef.current;
        pointerDownOnBackdropRef.current = false;
        if (startedOnBackdrop && e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Sync Calendar"
    >
      <div
        className="anim-modal-fade my-auto w-full max-w-lg rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-float space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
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
            onClick={onClose}
            aria-label="Close"
            className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-full border border-line bg-surface text-lg leading-none text-ink hover:bg-subtle active:scale-95"
          >
            ×
          </button>
        </div>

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
              className="btn-press rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white shrink-0"
            >
              {loading ? "..." : "Sync"}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <label className="btn-press cursor-pointer rounded-xl border border-line bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink">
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
            className="btn-press rounded-xl border border-matcha-border bg-matcha-soft px-3.5 py-2 text-xs font-semibold text-matcha-ink hover:border-matcha"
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
              className="text-xs text-muted underline"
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

        <div className="pt-1 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-press rounded-xl border border-line bg-subtle px-4 py-2 text-xs font-semibold text-ink hover:border-ink"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalNode, document.body);
}
