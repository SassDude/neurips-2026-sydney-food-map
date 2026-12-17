"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import type {
  CommunityGraphVisit,
  ListAttachedVideo,
  ListCustomPlace,
  ListExportFormat,
  ListExportLogEntry,
  SavedBookingItem,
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
import { BenchBadge } from "./BenchBadge";
import { pilotEnabled } from "@/lib/pilots";
import { SavedPlaceUpdates } from "./SavedPlaceUpdates";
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
import {
  checkCalendarConflict,
  parseIcsText,
  type CalendarBusyEvent
} from "@/lib/ics";
import {
  downloadBookingIcs,
  getUpcomingCityBookingIso,
  parseZonedDateTimeToMs,
  resolveVenueBooking
} from "@/lib/bookings";
import { buildDirectDirectionsUrl } from "@/lib/referrals";
import { isSafeHttpUrl, isSafeReviewPhotoUrl } from "@/lib/url-safety";
import {
  CameraIcon,
  CuisineIcon,
  HeartIcon,
  MapPinIcon,
  StarIcon
} from "./CuisineIcon";
import { ListBuilder } from "./ListBuilder";
import { ListExportModal } from "./ListExportModal";
import { hasOpenModal, ModalShell } from "./ModalShell";
import { WatchListModal } from "./WatchListModal";

function SparklesIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z" />
      <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
    </svg>
  );
}

function BellIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function BellOffIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" />
      <path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      <path d="M2 2l20 20" />
    </svg>
  );
}

function UsersIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function MapOutlineIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
      <line x1="9" y1="3" x2="9" y2="18" />
      <line x1="15" y1="6" x2="15" y2="21" />
    </svg>
  );
}

function UtensilsIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
      <path d="M7 2v20" />
      <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
    </svg>
  );
}

function ThumbsUpIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </svg>
  );
}

function HelpCircleIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <path d="M12 17h.01" />
    </svg>
  );
}

function ThumbsDownIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M17 14V2" />
      <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
    </svg>
  );
}

function FlameOutlineIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  );
}

export function BenchView({
  city,
  cityName = "Sydney",
  venues,
  triedMap,
  reviewStatsMap = {},
  onOpenVenue,
  onToggleTried,
  onHostTable,
  onOpenBookingModal,
  nowDate
}: {
  city?: CitySlug;
  cityName?: string;
  venues: Venue[];
  triedMap: Record<string, TriedEntry>;
  reviewStatsMap?: Record<string, VenueReviewStats>;
  onOpenVenue: (v: Venue) => void;
  onToggleTried: (venueId: string) => void;
  onHostTable?: (v: Venue) => void;
  onOpenBookingModal?: (v: Venue) => void;
  nowDate?: Date;
}) {
  const [tierFilter, setTierFilter] = useState<string>("All");
  const [cuisineFilter, setCuisineFilter] = useState<string>("All");
  const [benchVisibleLimit, setBenchVisibleLimit] = useState(50);
  const [fallbackNow] = useState(() => new Date());
  const effectiveNow = nowDate ?? fallbackNow;
  const resolvedCity = city ?? venues[0]?.city ?? "sydney";
  useEffect(() => {
    setBenchVisibleLimit(50);
  }, [resolvedCity, cityName, tierFilter, cuisineFilter]);
  const defaultBookingDateTimeLocal = useMemo(
    () => getUpcomingCityBookingIso(effectiveNow, resolvedCity),
    [resolvedCity, effectiveNow]
  );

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
            <h1 className="font-display mt-0.5 text-xl font-bold text-ink">
              {cityName} RestaurantBench Leaderboard
            </h1>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
            <span className="rounded-full bg-matcha border border-matcha text-white px-2.5 py-1 tabular">
              S · Must Visit ({mustCount})
            </span>
            <span className="rounded-full bg-matcha-soft border border-matcha-border text-matcha-ink px-2.5 py-1 tabular">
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
                aria-pressed={tierFilter === t}
                onClick={() => {
                  setTierFilter(t);
                  setBenchVisibleLimit(50);
                }}
                className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full px-3 py-1.5 text-xs font-semibold border ${
                  tierFilter === t
                    ? "bg-ink text-white border-ink"
                    : "bg-subtle text-ink border-line-strong hover:border-ink"
                }`}
              >
                {t === "All" ? `All (${ranked.length})` : t}
              </button>
            )
          )}
          <div className="relative ml-auto shrink-0">
            <select
              aria-label="Filter Bench by cuisine"
              value={cuisineFilter}
              onChange={(e) => {
                setCuisineFilter(e.target.value);
                setBenchVisibleLimit(50);
              }}
              className={`appearance-none min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl px-3 py-1.5 pr-8 text-base sm:text-xs font-semibold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                cuisineFilter !== "All"
                  ? "bg-accent-soft text-accent-ink border-accent"
                  : "bg-subtle text-ink border-line-strong"
              }`}
            >
              <option value="All">All Cuisines</option>
              {cuisines.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted"
            >
              <path d="m6 8 4 4 4-4" />
            </svg>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        {visible.slice(0, benchVisibleLimit).map(({ venue: v, bench }, idx) => {
          const isTried = Boolean(triedMap[v.id]);
          const meters = [
            { label: "Recs", val: bench.breakdown.consensus, max: 30, colorCls: "bg-matcha" },
            { label: "Ggl", val: bench.breakdown.google, max: 30, colorCls: "bg-matcha" },
            { label: "Sent", val: bench.breakdown.sentiment, max: 20, colorCls: "bg-matcha" },
            { label: "Buzz", val: bench.breakdown.buzz, max: 10, colorCls: "bg-matcha" },
            { label: "Walk", val: bench.breakdown.access, max: 10, colorCls: "bg-matcha" }
          ];
          return (
            <article
              key={v.id}
              className="hover-lift relative rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`flex flex-col items-center justify-center shrink-0 w-12 h-12 rounded-xl border ${
                    bench.grade === "S" || bench.grade === "A"
                      ? "bg-matcha-soft border-matcha-border"
                      : "bg-subtle border-line"
                  }`}
                >
                  <span className="font-display tabular text-base font-bold text-ink leading-none">
                    {bench.score}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-bold ${
                      bench.grade === "S" || bench.grade === "A"
                        ? "text-matcha-ink"
                        : "text-muted"
                    }`}
                  >
                    #{idx + 1}·{bench.grade}
                  </span>
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <BenchBadge grade={bench.grade} score={bench.score} variant="compact" />
                    <span className="text-[11px] font-semibold text-muted">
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

                  <h2 className="font-display text-base font-bold text-ink truncate">
                    <button
                      type="button"
                      onClick={() => onOpenVenue(v)}
                      className="inline-flex items-center min-h-[44px] max-w-full text-left hover:text-accent focus-visible:outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:rounded-2xl"
                    >
                      <span className="truncate">{v.name}</span>
                    </button>
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className="inline-flex items-center gap-1 text-ink font-medium">
                      <CuisineIcon cuisine={v.cuisine} className="w-3.5 h-3.5 text-ink-2" />
                      {v.cuisine}
                    </span>
                    <span>· {v.neighborhood}</span>
                    {v.google_rating && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-ink tabular">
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
                <div className="grid grid-cols-5 gap-1.5 w-full max-w-[310px]">
                  {meters.map((m) => (
                    <div key={m.label} className="flex flex-col gap-1">
                      <div className="flex justify-between font-mono text-[9.5px] text-muted tabular">
                        <span>{m.label}</span>
                        <span>{m.val}</span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`${v.name} ${m.label} score`}
                        aria-valuenow={m.val}
                        aria-valuemin={0}
                        aria-valuemax={m.max}
                        className="h-1.5 rounded-full bg-line-strong overflow-hidden"
                      >
                        <div
                          style={{
                            transform: `scaleX(${Math.max(0.06, m.val / m.max).toFixed(2)})`
                          }}
                          className={`h-full rounded-full origin-left transition-transform duration-300 ${m.colorCls}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="relative z-10 flex items-center gap-2">
                  {onHostTable && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onHostTable(v);
                      }}
                      className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      Meetup
                    </button>
                  )}
                  <button
                    type="button"
                    aria-pressed={isTried}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTried(v.id);
                    }}
                    className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full px-3 py-1.5 text-xs font-semibold border ${
                      isTried
                        ? "bg-matcha text-white border-matcha"
                        : "bg-subtle text-ink border-line-strong hover:border-ink"
                    }`}
                  >
                    {isTried ? "✓ Been" : "+ Been"}
                  </button>
                  {(() => {
                    const resolved = resolveVenueBooking(v, {
                      dateTimeLocal: defaultBookingDateTimeLocal
                    });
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
                          className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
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
                          className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-ink-2"
                        >
                          Book ↗
                        </a>
                      );
                    }
                    return (
                      <span className="inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line bg-subtle px-2.5 py-1.5 text-[11px] font-medium text-muted">
                        Walk-in
                      </span>
                    );
                  })()}
                </div>
              </div>
            </article>
          );
        })}
        {visible.length > benchVisibleLimit && (
          <div className="flex justify-center pt-1.5">
            <button
              type="button"
              onClick={() => setBenchVisibleLimit((prev) => prev + 50)}
              className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-surface px-4 py-1.5 text-xs font-semibold text-ink hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Show more ({benchVisibleLimit} of {visible.length})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function closeDetailsAndRestoreFocus(details: HTMLDetailsElement | null) {
  if (!details) return;
  const sum = details.querySelector<HTMLElement>("summary");
  details.open = false;
  sum?.focus({ preventScroll: true });
}

export type ListsViewProps = {
  savesReady?: boolean;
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
    customPlaces?: ListCustomPlace[],
    title?: string
  ) => void;
  onViewAllVisitedOnMap?: (venueIds: string[]) => void;
  onViewSavedOnMap?: () => void;
  onOpenBookingModal?: (v: Venue) => void;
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
  reviewStatsByVenue?: Record<string, VenueReviewStats>;
  subView?: "lists" | "graph";
  onSubViewChange?: (next: "lists" | "graph") => void;
  onOpenCitySwitcher?: () => void;
  savedBookings?: SavedBookingItem[];
  onRemoveSavedBooking?: (bookingId: string) => void;
  nowDate?: Date;
  otherCityVenueIds?: Set<string>;
};

export function ListsView({
  savesReady = false,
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
  onViewSavedOnMap,
  onOpenBookingModal,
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
  reviewStatsByVenue = {},
  subView,
  onSubViewChange,
  onOpenCitySwitcher,
  savedBookings = [],
  onRemoveSavedBooking,
  nowDate,
  otherCityVenueIds
}: ListsViewProps) {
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
  const joinCollabRef = useRef(false);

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
  const mountedRef = useRef(true);
  const autoWatchAppliedRef = useRef<string | null>(null);
  const syncMenuRef = useRef<HTMLDetailsElement | null>(null);
  const syncSummaryRef = useRef<HTMLElement | null>(null);
  const focusOutTimerRef = useRef<number | null>(null);
  const copyLiveTimerRef = useRef<number | null>(null);
  const downloadWrappedInFlightRef = useRef(false);
  const wrappedDownloadAbortRef = useRef<AbortController | null>(null);
  const quickListInFlightRef = useRef(false);
  const deleteListInFlightRef = useRef(false);
  const passportTabsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const passportTabTrackRef = useRef<HTMLDivElement | null>(null);
  const [tabScrollState, setTabScrollState] = useState<{
    hasOverflow: boolean;
    atEnd: boolean;
  }>({ hasOverflow: false, atEnd: true });
  const ratingStarsRef = useRef<Record<string, Array<HTMLButtonElement | null>>>({});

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
  const cityRef = useRef(city);
  useEffect(() => {
    cityRef.current = city;
  }, [city]);
  const googleSyncAbortRef = useRef<AbortController | null>(null);
  const googleSyncSeqRef = useRef(0);
  const confirmSyncRef = useRef(false);
  const [listPickerVenueId, setListPickerVenueId] = useState<string | null>(
    null
  );
  const cardBusyRef = useRef<Set<string>>(new Set());
  const [quickBusyVenueIds, setQuickBusyVenueIds] = useState<Set<string>>(
    () => new Set()
  );
  const markQuickBusy = (venueId: string) => {
    setQuickBusyVenueIds((prev) => {
      if (prev.has(venueId)) return prev;
      const next = new Set(prev);
      next.add(venueId);
      return next;
    });
  };
  const unmarkQuickBusy = (venueId: string) => {
    setQuickBusyVenueIds((prev) => {
      if (!prev.has(venueId)) return prev;
      const next = new Set(prev);
      next.delete(venueId);
      return next;
    });
  };
  const [crewBusyMsg, setCrewBusyMsg] = useState<string | null>(null);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [copyLiveStatus, setCopyLiveStatus] = useState("");
  const [passportSection, setPassportSection] = useState<
    "all" | "been" | "want" | "lists"
  >("all");
  const [showVisitedInSaved, setShowVisitedInSaved] = useState(false);
  const [visitedControlsOpen, setVisitedControlsOpen] = useState(false);
  const [tasteProfileOpen, setTasteProfileOpen] = useState(false);
  const [confirmRemoveVenueId, setConfirmRemoveVenueId] = useState<string | null>(null);
  const [allowLocalConvex, setAllowLocalConvex] = useState(false);

  useEffect(() => {
    setAllowLocalConvex(
      window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1"
    );
  }, []);

  useEffect(() => {
    const handlePassportMenuOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      const openMenus = document.querySelectorAll<HTMLDetailsElement>(
        'details[data-passport-menu="true"][open]'
      );
      let closedAny = false;
      openMenus.forEach((menu) => {
        if (!target || !menu.contains(target)) {
          menu.open = false;
          closedAny = true;
        }
      });
      if (closedAny) {
        setConfirmDeleteId(null);
      }
    };
    document.addEventListener("pointerdown", handlePassportMenuOutside);
    return () => {
      document.removeEventListener("pointerdown", handlePassportMenuOutside);
    };
  }, []);

  useEffect(() => {
    for (const key of Object.keys(ratingStarsRef.current)) {
      if (!triedMap[key]) {
        delete ratingStarsRef.current[key];
      }
    }
  }, [triedMap]);

  useEffect(() => {
    const handleOutside = (e: Event) => {
      const menu = syncMenuRef.current;
      if (menu && menu.open && !menu.contains(e.target as Node)) {
        menu.open = false;
      }
    };
    const handleFocusIn = (e: FocusEvent) => {
      const menu = syncMenuRef.current;
      if (menu && menu.open && !menu.contains(e.target as Node)) {
        menu.open = false;
      }
    };
    const handleFocusOut = (e: FocusEvent) => {
      const menu = syncMenuRef.current;
      if (!menu || !menu.open) return;
      if (!menu.contains(e.target as Node)) return;
      const next = e.relatedTarget as Node | null;
      if (next) {
        if (!menu.contains(next)) {
          menu.open = false;
        }
        return;
      }
      if (focusOutTimerRef.current !== null) {
        window.clearTimeout(focusOutTimerRef.current);
      }
      focusOutTimerRef.current = window.setTimeout(() => {
        focusOutTimerRef.current = null;
        const currentMenu = syncMenuRef.current;
        if (
          currentMenu &&
          currentMenu.open &&
          !currentMenu.contains(document.activeElement)
        ) {
          currentMenu.open = false;
        }
      }, 0);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (hasOpenModal()) return;
      if (e.key === "Escape") {
        const menu = syncMenuRef.current;
        if (menu && menu.open) {
          const hadFocus = menu.contains(document.activeElement);
          menu.open = false;
          if (hadFocus) {
            syncSummaryRef.current?.focus();
          }
        }
      }
    };
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      if (focusOutTimerRef.current !== null) {
        window.clearTimeout(focusOutTimerRef.current);
        focusOutTimerRef.current = null;
      }
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyLiveTimerRef.current !== null) {
        window.clearTimeout(copyLiveTimerRef.current);
        copyLiveTimerRef.current = null;
      }
      googleSyncSeqRef.current += 1;
      confirmSyncRef.current = false;
      joinCollabRef.current = false;
      googleSyncAbortRef.current?.abort();
      googleSyncAbortRef.current = null;
      wrappedDownloadAbortRef.current?.abort();
      wrappedDownloadAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    googleSyncSeqRef.current += 1;
    confirmSyncRef.current = false;
    googleSyncAbortRef.current?.abort();
    googleSyncAbortRef.current = null;
    setGoogleSyncBusy(false);
    setGoogleSyncPreview(null);
    setGoogleSyncError(null);
    setGoogleSyncConfirmMsg(null);
  }, [city]);

  const [fallbackNow] = useState(() => new Date());
  const effectiveNow = nowDate ?? fallbackNow;
  const defaultBookingDateTimeLocal = useMemo(
    () => getUpcomingCityBookingIso(effectiveNow, city),
    [city, effectiveNow]
  );

  const citySavedBookings = useMemo(
    () =>
      (savedBookings ?? []).filter((b) => !b.city || b.city === city),
    [savedBookings, city]
  );
  const otherCitiesBookingsCount = Math.max(
    0,
    (savedBookings?.length ?? 0) - citySavedBookings.length
  );

  const venueMap = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues]
  );
  const citySavedVenues = useMemo(
    () =>
      Array.from(savedIds)
        .map((id) => venueMap.get(id))
        .filter((v): v is Venue => Boolean(v)),
    [savedIds, venueMap]
  );
  const citySavedIds = useMemo(
    () => new Set(citySavedVenues.map((v) => v.id)),
    [citySavedVenues]
  );
  const unvisitedSavedVenues = useMemo(
    () => citySavedVenues.filter((v) => !triedMap[v.id]),
    [citySavedVenues, triedMap]
  );
  const visitedSavedCount = citySavedVenues.length - unvisitedSavedVenues.length;
  const otherCitiesSavedCount = useMemo(() => {
    let count = 0;
    for (const id of savedIds) {
      if (
        !venueMap.has(id) &&
        (otherCityVenueIds === undefined || otherCityVenueIds.has(id))
      ) {
        count += 1;
      }
    }
    return count;
  }, [savedIds, venueMap, otherCityVenueIds]);
  const diningVenues = useMemo(
    () => venues.filter((v) => v.tier !== "hq" && v.tier !== "precinct"),
    [venues]
  );
  const physicalCount = useMemo(
    () =>
      venues.filter(
        (v) => v.tier !== "hq" && v.business_status !== "CLOSED_PERMANENTLY"
      ).length,
    [venues]
  );
  const triedEntries = useMemo(
    () =>
      Object.values(triedMap).sort(
        (a, b) => (b.triedAt || 0) - (a.triedAt || 0)
      ),
    [triedMap]
  );
  const cityTriedEntries = useMemo(
    () => triedEntries.filter((e) => venueMap.has(e.venueId)),
    [triedEntries, venueMap]
  );
  const otherCitiesTriedCount = useMemo(
    () =>
      triedEntries.filter(
        (e) =>
          !venueMap.has(e.venueId) &&
          (otherCityVenueIds === undefined || otherCityVenueIds.has(e.venueId))
      ).length,
    [triedEntries, venueMap, otherCityVenueIds]
  );
  const otherCitiesTotalCount = useMemo(() => {
    const otherIds = new Set<string>();
    const isKnownOtherCityId = (id: string) =>
      !venueMap.has(id) &&
      (otherCityVenueIds === undefined || otherCityVenueIds.has(id));
    for (const id of savedIds) {
      if (isKnownOtherCityId(id)) otherIds.add(id);
    }
    for (const entry of triedEntries) {
      if (isKnownOtherCityId(entry.venueId)) otherIds.add(entry.venueId);
    }
    return otherIds.size;
  }, [savedIds, triedEntries, venueMap, otherCityVenueIds]);
  const googleTrackedCount = useMemo(
    () =>
      cityTriedEntries.filter((e) => e.visitSource === "google_import").length,
    [cityTriedEntries]
  );
  const conversion = useMemo(
    () => computeConversionSummary(cityTriedEntries, intents, citySavedIds),
    [cityTriedEntries, intents, citySavedIds]
  );
  const wouldReturnYesIds = useMemo(
    () =>
      cityTriedEntries
        .filter((e) => e.wouldReturn === "yes")
        .map((e) => e.venueId),
    [cityTriedEntries]
  );
  const editableLists = useMemo(
    () => lists.filter((l) => l.isOwner),
    [lists]
  );

  const wrappedQuery = useMemo(() => {
    const favoriteEntry =
      [...cityTriedEntries].sort(
        (a, b) =>
          (b.wouldReturn === "yes" ? 1 : 0) - (a.wouldReturn === "yes" ? 1 : 0) ||
          b.rating - a.rating ||
          (b.visitCount ?? 1) - (a.visitCount ?? 1)
      )[0] ?? null;
    const favoriteVenueName = favoriteEntry
      ? venueMap.get(favoriteEntry.venueId)?.name || `${cityName} Picks`
      : `Exploring ${cityName}`;
    const params = new URLSearchParams();
    params.set("mode", "passport");
    params.set("name", (userDisplayName || `${cityName} Diner`).slice(0, 28));
    params.set("visited", String(cityTriedEntries.length));
    params.set("goAgain", String(conversion.wouldReturnYes));
    params.set("conv", String(conversion.conversionRatePct));
    params.set("crew", String(conversion.crewCounts.length));
    params.set(
      "cuisine",
      tasteProfile?.topCuisines.slice(0, 2).join(" & ") || `${cityName} Dining`
    );
    params.set(
      "suburb",
      tasteProfile?.topNeighborhoods[0] || cityName
    );
    params.set("top", favoriteVenueName.slice(0, 38));
    if (tasteProfile && tasteProfile.topDishes.length > 0) {
      params.set("dishes", tasteProfile.topDishes.slice(0, 3).join(", "));
    }
    return `/api/og?${params.toString()}`;
  }, [cityTriedEntries, venueMap, userDisplayName, conversion, tasteProfile, cityName]);

  const announceCopyStatus = (message: string) => {
    setCopyLiveStatus(message);
    if (copyLiveTimerRef.current !== null) {
      window.clearTimeout(copyLiveTimerRef.current);
    }
    copyLiveTimerRef.current = window.setTimeout(() => {
      copyLiveTimerRef.current = null;
      if (mountedRef.current) {
        setCopyLiveStatus("");
      }
    }, 2500);
  };

  const handleCopyWrappedLink = async () => {
    if (typeof window === "undefined") return;
    const fullUrl = `${window.location.origin}${wrappedQuery}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      if (!mountedRef.current) return;
      announceCopyStatus("Link copied");
    } catch {
      if (mountedRef.current) announceCopyStatus("Copy failed. Try again");
    }
  };

  const handleDownloadWrappedPng = async () => {
    if (downloadWrappedInFlightRef.current) return;
    downloadWrappedInFlightRef.current = true;
    wrappedDownloadAbortRef.current?.abort();
    const controller = new AbortController();
    wrappedDownloadAbortRef.current = controller;
    try {
      const resp = await fetch(wrappedQuery, { signal: controller.signal });
      if (!mountedRef.current || !resp.ok) return;
      const blob = await resp.blob();
      if (!mountedRef.current) return;
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `${city}-food-wrapped.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      // Download failed
    } finally {
      if (wrappedDownloadAbortRef.current === controller) {
        wrappedDownloadAbortRef.current = null;
      }
      downloadWrappedInFlightRef.current = false;
    }
  };

  const handleGoogleFilesSelected = async (fileList: FileList) => {
    const rawFiles = Array.from(fileList);
    if (rawFiles.length === 0) return;
    const requestCity = city;
    const seq = ++googleSyncSeqRef.current;
    confirmSyncRef.current = false;
    googleSyncAbortRef.current?.abort();
    googleSyncAbortRef.current = null;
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
        const text = await f.text();
        if (
          !mountedRef.current ||
          googleSyncSeqRef.current !== seq ||
          cityRef.current !== requestCity
        ) {
          return;
        }
        loaded.push({ name: f.name, text });
      }
      if (
        !mountedRef.current ||
        googleSyncSeqRef.current !== seq ||
        cityRef.current !== requestCity
      ) {
        return;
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
      if (
        !mountedRef.current ||
        googleSyncSeqRef.current !== seq ||
        cityRef.current !== requestCity
      ) {
        return;
      }
      setGoogleSyncError("Could not parse one or more Google Takeout files.");
    } finally {
      if (
        mountedRef.current &&
        googleSyncSeqRef.current === seq &&
        cityRef.current === requestCity
      ) {
        setGoogleSyncBusy(false);
      }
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
    const requestCity = city;
    const seq = ++googleSyncSeqRef.current;
    confirmSyncRef.current = false;
    googleSyncAbortRef.current?.abort();
    const controller = new AbortController();
    googleSyncAbortRef.current = controller;
    setGoogleSyncBusy(true);
    setGoogleSyncError(null);
    setGoogleSyncConfirmMsg(null);
    try {
      const resp = await fetch("/api/import-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "google_maps", city: requestCity, urls }),
        signal: controller.signal
      });
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        seq !== googleSyncSeqRef.current ||
        cityRef.current !== requestCity
      ) {
        return;
      }
      const data = (await resp.json()) as {
        error?: string;
        items?: ResolvedImportCandidate[];
        warnings?: string[];
      };
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        seq !== googleSyncSeqRef.current ||
        cityRef.current !== requestCity
      ) {
        return;
      }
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
    } catch (err) {
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        (err as { name?: string })?.name === "AbortError" ||
        seq !== googleSyncSeqRef.current ||
        cityRef.current !== requestCity
      ) {
        return;
      }
      setGoogleSyncError("Network error fetching Google Maps link.");
    } finally {
      if (
        mountedRef.current &&
        googleSyncAbortRef.current === controller &&
        seq === googleSyncSeqRef.current &&
        cityRef.current === requestCity
      ) {
        googleSyncAbortRef.current = null;
        setGoogleSyncBusy(false);
      }
    }
  };

  const handleConfirmSyncSaved = async () => {
    if (
      confirmSyncRef.current ||
      googleSyncBusy ||
      !googleSyncPreview ||
      !onBulkSyncSavedVenues
    ) {
      return;
    }
    const chosen = Array.from(googleSyncPreview.selectedSavedIds);
    if (chosen.length === 0) return;
    confirmSyncRef.current = true;
    const seq = googleSyncSeqRef.current;
    const startCity = cityRef.current;
    setGoogleSyncBusy(true);
    setGoogleSyncError(null);
    try {
      await onBulkSyncSavedVenues(chosen);
      if (
        !mountedRef.current ||
        googleSyncSeqRef.current !== seq ||
        cityRef.current !== startCity
      ) {
        return;
      }
      setGoogleSyncConfirmMsg(
        `Synced ${chosen.length} spot${chosen.length === 1 ? "" : "s"} into Want to Go.`
      );
      setGoogleSyncPreview((prev) =>
        prev ? { ...prev, selectedSavedIds: new Set() } : null
      );
    } catch (err) {
      if (
        !mountedRef.current ||
        googleSyncSeqRef.current !== seq ||
        cityRef.current !== startCity
      ) {
        return;
      }
      setGoogleSyncError(
        err instanceof Error && err.message
          ? err.message
          : "Could not sync saved spots. Please try again."
      );
    } finally {
      if (googleSyncSeqRef.current === seq) {
        confirmSyncRef.current = false;
      }
      if (
        mountedRef.current &&
        googleSyncSeqRef.current === seq &&
        cityRef.current === startCity
      ) {
        setGoogleSyncBusy(false);
      }
    }
  };

  const handleConfirmTrackVisited = async () => {
    if (
      confirmSyncRef.current ||
      googleSyncBusy ||
      !googleSyncPreview ||
      !onBulkSyncVisitedVenues
    ) {
      return;
    }
    const chosen = googleSyncPreview.bundle.visitedMatches.filter((m) =>
      googleSyncPreview.selectedVisitedIds.has(m.venueId)
    );
    if (chosen.length === 0) return;
    confirmSyncRef.current = true;
    const seq = googleSyncSeqRef.current;
    const startCity = cityRef.current;
    setGoogleSyncBusy(true);
    setGoogleSyncError(null);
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
      if (
        !mountedRef.current ||
        googleSyncSeqRef.current !== seq ||
        cityRef.current !== startCity
      ) {
        return;
      }
      setGoogleSyncConfirmMsg(
        `Tracked ${chosen.length} visited spot${chosen.length === 1 ? "" : "s"} from Google and updated your For You taste profile.`
      );
      setGoogleSyncPreview((prev) =>
        prev ? { ...prev, selectedVisitedIds: new Set() } : null
      );
    } catch (err) {
      if (
        !mountedRef.current ||
        googleSyncSeqRef.current !== seq ||
        cityRef.current !== startCity
      ) {
        return;
      }
      setGoogleSyncError(
        err instanceof Error && err.message
          ? err.message
          : "Could not track visited spots. Please try again."
      );
    } finally {
      if (googleSyncSeqRef.current === seq) {
        confirmSyncRef.current = false;
      }
      if (
        mountedRef.current &&
        googleSyncSeqRef.current === seq &&
        cityRef.current === startCity
      ) {
        setGoogleSyncBusy(false);
      }
    }
  };

  const filteredTriedEntries = useMemo(
    () =>
      filterAndSortVisitedEntries(cityTriedEntries, venueMap, {
        query: visitedSearchQuery,
        visitFilter,
        crewFilter,
        sortBy: visitedSortBy,
        convertedVenueIds: conversion.convertedVenueIds
      }),
    [
      cityTriedEntries,
      venueMap,
      visitedSearchQuery,
      visitFilter,
      crewFilter,
      visitedSortBy,
      conversion.convertedVenueIds
    ]
  );

  const savedAdHocList = useMemo<UserListItem | null>(() => {
    if (citySavedVenues.length === 0) return null;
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
      venueIds: citySavedVenues.map((v) => v.id),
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
  }, [citySavedVenues, userDisplayName, exportHistory, city, cityName]);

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

  const personalListsCount = useMemo(
    () =>
      lists.filter(
        (l) =>
          Boolean(l.isOwner) ||
          (!l.id.startsWith("seed-") && l.id.startsWith("list-"))
      ).length,
    [lists]
  );

  const otherCityLabel = city === "sydney" ? "Melbourne" : "Sydney";
  const renderOtherCityBadge = (count: number) => {
    if (count <= 0) return null;
    const label = `+${count} in ${otherCityLabel}`;
    if (!onOpenCitySwitcher) {
      return (
        <span className="inline-flex h-6 items-center rounded-full border border-line-strong bg-subtle px-2 text-[10.5px] font-semibold text-muted">
          {label}
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={onOpenCitySwitcher}
        title={`Switch to ${otherCityLabel}`}
        className="group btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] -my-2 sm:my-0 inline-flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span className="inline-flex h-6 items-center rounded-full border border-line-strong bg-subtle px-2 text-[10.5px] font-semibold text-muted group-hover:border-accent group-hover:text-ink transition">
          {label}
        </span>
      </button>
    );
  };

  useEffect(() => {
    const el = passportTabTrackRef.current;
    if (!el) return;
    const measure = () => {
      const hasOverflow = el.scrollWidth > el.clientWidth + 2;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      setTabScrollState((prev) =>
        prev.hasOverflow === hasOverflow && prev.atEnd === atEnd
          ? prev
          : { hasOverflow, atEnd }
      );
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }
    return () => {
      el.removeEventListener("scroll", measure);
      ro?.disconnect();
    };
  }, [
    unvisitedSavedVenues.length,
    cityTriedEntries.length,
    sortedLists.length,
    activeSubView,
    passportSection
  ]);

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
    if (venueIdsToAdd.length === 0 || quickListInFlightRef.current) return;
    quickListInFlightRef.current = true;
    setCrewBusyMsg(null);
    try {
      const existingGoAgain = editableLists.find((l) =>
        l.title.toLowerCase().includes("would go again")
      );
      if (existingGoAgain) {
        const missingIds = venueIdsToAdd.filter(
          (id) => !existingGoAgain.venueIds.includes(id)
        );
        if (missingIds.length === 0) {
          setCrewBusyMsg(
            `"${existingGoAgain.title}" already includes ${venueIdsToAdd.length === 1 ? "this spot" : "all selected spots"}.`
          );
          setListPickerVenueId(null);
          return;
        }
        if (onUpdateList) {
          const ok = await onUpdateList(existingGoAgain.id, {
            title: existingGoAgain.title,
            description: existingGoAgain.description,
            venueIds: [...existingGoAgain.venueIds, ...missingIds],
            customPlaces: existingGoAgain.customPlaces ?? [],
            attachedVideos: existingGoAgain.attachedVideos ?? [],
            isPublic: existingGoAgain.isPublic,
            collaborative: Boolean(existingGoAgain.collaborative)
          });
          if (!mountedRef.current) return;
          if (ok !== false) {
            setCrewBusyMsg(
              `Updated "${existingGoAgain.title}" (+${missingIds.length}).`
            );
            setListPickerVenueId(null);
          }
          return;
        }
        if (onToggleVenueInList) {
          for (const id of missingIds) {
            await onToggleVenueInList(existingGoAgain.id, id);
            if (!mountedRef.current) return;
          }
          setCrewBusyMsg(
            `Updated "${existingGoAgain.title}" (+${missingIds.length}).`
          );
          setListPickerVenueId(null);
          return;
        }
        setCrewBusyMsg(
          `"${existingGoAgain.title}" could not be updated right now.`
        );
        return;
      }
      const ok = await onCreateList({
        title: `Would Go Again · ${cityName}`,
        description: "Restaurants I visited and definitely want to revisit.",
        venueIds: venueIdsToAdd,
        isPublic: false
      });
      if (!mountedRef.current) return;
      if (ok !== false) {
        setCrewBusyMsg(
          `Created private list "Would Go Again · ${cityName}" (${venueIdsToAdd.length} spot${venueIdsToAdd.length === 1 ? "" : "s"}).`
        );
        setListPickerVenueId(null);
      }
    } catch {
      if (mountedRef.current) {
        setCrewBusyMsg("Could not save list right now. Please try again.");
      }
    } finally {
      quickListInFlightRef.current = false;
    }
  };

  return (
    <div className="space-y-2 sm:space-y-3.5">
      {/* Borderless Editorial Header (S-A × S-C) */}
      <div className="flex flex-wrap items-end justify-between gap-2 sm:gap-3 pt-0.5">
        <div className="space-y-1 sm:space-y-1.5 min-w-0">
          <h1 className="font-editorial text-[26px] sm:text-[32px] font-normal tracking-[-0.015em] text-ink leading-[1.04]">
            Dining <em className="italic text-accent">Passport</em>
          </h1>
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-2.5 text-xs text-muted">
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 tabular font-medium">
              <span>
                <strong className="text-ink">{cityTriedEntries.length}</strong> / {physicalCount} Been
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-ink">{unvisitedSavedVenues.length}</strong> Want to Go
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {personalListsCount > 0 ? (
                  <>
                    <strong className="text-ink">{personalListsCount}</strong> personal ·{" "}
                    <strong className="text-ink">{sortedLists.length}</strong> total Lists
                  </>
                ) : (
                  <>
                    <strong className="text-ink">{sortedLists.length}</strong> Lists
                  </>
                )}
              </span>
              {renderOtherCityBadge(otherCitiesTotalCount)}
            </span>
            {(() => {
              const visitedPct =
                physicalCount > 0 && cityTriedEntries.length > 0
                  ? Math.min(
                      100,
                      Math.max(
                        1,
                        Math.round((cityTriedEntries.length / physicalCount) * 100)
                      )
                    )
                  : 0;
              const exploredPctLabel = Math.round(
                (cityTriedEntries.length / Math.max(1, physicalCount)) * 100
              );
              return (
                <div className="inline-flex items-center gap-2">
                  <div
                    role="progressbar"
                    aria-label={`${cityName} spots visited: ${cityTriedEntries.length} of ${physicalCount}`}
                    aria-valuenow={visitedPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuetext={`${cityTriedEntries.length} of ${physicalCount} spots visited (${exploredPctLabel}%)`}
                    className="h-1.5 w-24 sm:w-28 overflow-hidden rounded-full bg-line-strong"
                  >
                    <div
                      className={`h-full rounded-full bg-matcha transition-all ${
                        visitedPct > 0 ? "min-w-[8px]" : ""
                      }`}
                      style={{
                        width: `${visitedPct}%`
                      }}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-medium text-muted tabular">
                    {exploredPctLabel}% explored
                  </span>
                </div>
              );
            })()}
          </div>
        </div>

        <div className="relative flex flex-wrap items-center gap-1 min-[360px]:gap-1.5">
          <button
            type="button"
            aria-expanded={Boolean(builderSession) && activeSubView !== "graph"}
            aria-controls={
              builderSession && activeSubView !== "graph"
                ? "passport-list-builder"
                : undefined
            }
            onClick={() => {
              setActiveSubView("lists");
              setBuilderSession((prev) => (prev ? null : { mode: "create" }));
            }}
            className="btn-press inline-flex items-center justify-center whitespace-nowrap min-h-[44px] [@media(pointer:fine)]:sm:min-h-[40px] rounded-full bg-ink px-2 min-[360px]:px-2.5 sm:px-3.5 py-2 text-[11px] min-[360px]:text-[11.5px] sm:text-xs font-semibold text-white hover:bg-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {builderSession ? "Close Builder" : "+ New List"}
          </button>
          <button
            type="button"
            aria-expanded={wrappedOpen && activeSubView !== "graph"}
            aria-controls={
              wrappedOpen && activeSubView !== "graph"
                ? "passport-wrapped-panel"
                : undefined
            }
            onClick={() => {
              if (activeSubView === "graph") {
                setActiveSubView("lists");
                setWrappedOpen(true);
              } else {
                setWrappedOpen((v) => !v);
              }
            }}
            className="btn-press inline-flex items-center justify-center whitespace-nowrap min-h-[44px] [@media(pointer:fine)]:sm:min-h-[40px] rounded-full border border-line-strong bg-surface px-2 min-[360px]:px-2.5 sm:px-3.5 py-2 text-[11px] min-[360px]:text-[11.5px] sm:text-xs font-semibold text-ink hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span>{wrappedOpen ? "Hide Wrapped" : "Share Wrapped"}</span>
          </button>
          <details
            ref={syncMenuRef}
            data-passport-menu="true"
            className="static sm:relative"
            onKeyDown={(e) => {
              if (e.key === "Escape" && syncMenuRef.current?.open) {
                e.preventDefault();
                e.stopPropagation();
                syncMenuRef.current.open = false;
                syncSummaryRef.current?.focus();
              }
            }}
          >
            <summary
              ref={syncSummaryRef}
              className="btn-press list-none cursor-pointer inline-flex items-center whitespace-nowrap gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[40px] rounded-full border border-line-strong bg-surface px-2 min-[360px]:px-2.5 sm:px-3.5 py-2 text-[11px] min-[360px]:text-[11.5px] sm:text-xs font-semibold text-ink hover:border-ink select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-details-marker]:hidden"
            >
              <span>Sync &amp; Map</span>
              <span aria-hidden="true">▾</span>
            </summary>
            <div className="absolute inset-x-0 sm:inset-x-auto sm:right-0 mt-1.5 z-30 sm:min-w-[210px] rounded-2xl border border-line-strong bg-surface p-1.5 shadow-float space-y-1">
              <button
                type="button"
                onClick={(e) => {
                  closeDetailsAndRestoreFocus(
                    e.currentTarget.closest("details") ?? syncMenuRef.current
                  );
                  setActiveSubView("lists");
                  setGoogleSyncOpen((prev) => !prev);
                }}
                className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] text-left text-xs font-semibold text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {googleSyncOpen ? "Close Google Sync" : "Sync Google Maps"}
              </button>
              {unvisitedSavedVenues.length > 0 && onViewSavedOnMap && (
                <button
                  type="button"
                  onClick={(e) => {
                    closeDetailsAndRestoreFocus(
                      e.currentTarget.closest("details") ?? syncMenuRef.current
                    );
                    onViewSavedOnMap();
                  }}
                  className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] text-left text-xs font-semibold text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Want to Go on Map
                </button>
              )}
              {cityTriedEntries.length > 0 && onViewAllVisitedOnMap && (
                <button
                  type="button"
                  onClick={(e) => {
                    closeDetailsAndRestoreFocus(
                      e.currentTarget.closest("details") ?? syncMenuRef.current
                    );
                    onViewAllVisitedOnMap(cityTriedEntries.map((entry) => entry.venueId));
                  }}
                  className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] text-left text-xs font-semibold text-matcha-ink hover:bg-matcha-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Been on Map
                </button>
              )}
            </div>
          </details>
        </div>
      </div>

      {/* Unified Tab Bar: All | Want to Go | Been | Lists | Knowledge Graph */}
      {(() => {
        const passportTabs: Array<{
          id: "all" | "want" | "been" | "lists" | "graph";
          label: string;
        }> = [
          { id: "all", label: "All" },
          { id: "want", label: `Want to Go (${unvisitedSavedVenues.length})` },
          { id: "been", label: `Been (${cityTriedEntries.length})` },
          { id: "lists", label: `Lists (${sortedLists.length})` },
          { id: "graph", label: "Knowledge Graph" }
        ];
        const activePassportTabId =
          activeSubView === "graph" ? "graph" : passportSection;
        const selectPassportTab = (
          tabId: (typeof passportTabs)[number]["id"]
        ) => {
          if (tabId === "graph") {
            setActiveSubView("graph");
          } else {
            setActiveSubView("lists");
            setPassportSection(tabId);
          }
        };
        return (
          <div className="relative w-fit max-w-full">
            <div
              ref={passportTabTrackRef}
              className={`flex items-center justify-start gap-1 sm:gap-1.5 overflow-x-auto overscroll-x-contain no-scrollbar rounded-full border border-line-strong bg-track py-2 -my-1 pl-1 ${
                tabScrollState.hasOverflow && !tabScrollState.atEnd
                  ? "pr-8"
                  : "pr-1"
              } text-[11.5px] sm:text-xs font-semibold w-fit max-w-full`}
              role="tablist"
              aria-label="Passport sections and Knowledge Graph"
            >
              {passportTabs.map((tab, idx) => {
                const selected = activePassportTabId === tab.id;
                const isGraph = tab.id === "graph";
                return (
                  <button
                    key={tab.id}
                    id={`passport-tab-${tab.id}`}
                    ref={(el) => {
                      passportTabsRef.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls="passport-tabpanel"
                    aria-label={isGraph ? "Knowledge Graph" : undefined}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => selectPassportTab(tab.id)}
                    onKeyDown={(e) => {
                      let nextIdx: number | null = null;
                      if (e.key === "ArrowRight") {
                        nextIdx = (idx + 1) % passportTabs.length;
                      } else if (e.key === "ArrowLeft") {
                        nextIdx =
                          (idx - 1 + passportTabs.length) % passportTabs.length;
                      } else if (e.key === "Home") {
                        nextIdx = 0;
                      } else if (e.key === "End") {
                        nextIdx = passportTabs.length - 1;
                      }
                      if (nextIdx !== null) {
                        e.preventDefault();
                        const nextTab = passportTabs[nextIdx];
                        selectPassportTab(nextTab.id);
                        passportTabsRef.current[nextIdx]?.focus();
                      }
                    }}
                    className="group/tab shrink-0 inline-flex items-center justify-center whitespace-nowrap rounded-full min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] -my-1.5 sm:my-0 py-1.5 [@media(pointer:fine)]:sm:py-0 transition focus-visible:outline-none focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span
                      className={`inline-flex h-8 items-center justify-center rounded-full ${
                        tab.id === "all" ? "min-w-[44px] px-3" : "px-2.5 sm:px-3"
                      } transition ${
                        selected
                          ? isGraph
                            ? "bg-accent text-white shadow-xs font-bold"
                            : "bg-segment-active text-ink border border-line-strong shadow-xs font-bold"
                          : "text-muted group-hover/tab:text-ink"
                      }`}
                    >
                      {isGraph ? (
                        <>
                          <span className="sm:hidden">Graph</span>
                          <span className="hidden sm:inline">Knowledge Graph</span>
                        </>
                      ) : (
                        tab.label
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            {tabScrollState.hasOverflow && !tabScrollState.atEnd && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-full bg-gradient-to-l from-track via-track/80 to-transparent"
              />
            )}
          </div>
        );
      })()}

      <div
        id="passport-tabpanel"
        role="tabpanel"
        aria-labelledby={`passport-tab-${activeSubView === "graph" ? "graph" : passportSection}`}
        className="flex flex-col gap-2 sm:gap-3.5"
      >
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
      {(() => {
        const showTasteProfile =
          (passportSection === "all" || passportSection === "been") &&
          Boolean(tasteProfile && tasteProfile.signalCount > 0);
        return (
          <div
            className={`order-3 lg:order-none ${
              showTasteProfile
                ? "grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch"
                : "grid grid-cols-1 gap-2.5"
            }`}
          >
            {/* Collapsible Visit Radar, Alerts & Export Toolbar */}
            <details className="group flex flex-col rounded-2xl border border-line bg-surface shadow-card">
              <summary className="flex flex-1 min-h-[44px] cursor-pointer list-none items-center justify-between gap-2.5 px-3.5 py-2.5 sm:p-4 text-xs select-none [&::-webkit-details-marker]:hidden">
                <span className="block min-w-0 space-y-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-ink">
                      Radar, Alerts &amp; Export
                    </span>
                    {radarActive && (
                      <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
                        ● Radar On
                      </span>
                    )}
                    {duePromptsCount > 0 && (
                      <span className="rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 text-[10px] font-bold text-honey-ink tabular">
                        {duePromptsCount} due
                      </span>
                    )}
                  </span>
                  <span className="hidden sm:block text-[11px] text-muted">
                    Visit Radar · Post-visit alerts · CSV &amp; Google export
                  </span>
                  <span className="block font-mono text-[11px] text-muted tabular">
                    Visited{" "}
                    <span className="text-matcha-ink font-bold">
                      {conversion.convertedVenueIds.length}
                    </span>{" "}
                    of {conversion.totalIntendedVenues} planned ({conversion.conversionRatePct}%)
                  </span>
                  <span className="hidden sm:block font-mono text-[10.5px] font-medium text-muted pt-0.5">
                    {reviewAlertsEnabled
                      ? notificationPermission === "granted"
                        ? "Alerts On"
                        : "In-App Alerts"
                      : "Alerts Off"}
                    {!radarActive ? " · Radar Ready" : ""}
                  </span>
                </span>
                <span className="inline-flex items-center shrink-0 rounded-full border border-line-strong bg-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                  <span className="group-open:hidden">
                    Expand <span aria-hidden="true">▾</span>
                  </span>
                  <span className="hidden group-open:inline">
                    Collapse <span aria-hidden="true">▴</span>
                  </span>
                </span>
              </summary>
        <div className="border-t border-line px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {onToggleRadar && (
              <button
                type="button"
                onClick={onToggleRadar}
                className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full px-3 py-1 text-[11px] font-semibold border ${
                  radarActive
                    ? "bg-matcha text-white border-matcha"
                    : "bg-subtle text-ink border-line-strong hover:border-ink"
                }`}
              >
                {radarActive ? "● Radar Active (Stop)" : "Enable Visit Radar"}
              </button>
            )}
            {onToggleReviewAlerts && (
              <button
                type="button"
                aria-pressed={reviewAlertsEnabled}
                onClick={onToggleReviewAlerts}
                className={`btn-press inline-flex items-center justify-center gap-1.5 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border px-3 py-1 text-[11px] font-semibold ${
                  reviewAlertsEnabled
                    ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                    : "bg-subtle border-line-strong text-muted hover:text-ink"
                }`}
              >
                {reviewAlertsEnabled ? (
                  <BellIcon className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <BellOffIcon className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {reviewAlertsEnabled
                    ? notificationPermission === "granted"
                      ? "Alerts On"
                      : "In-App Alerts"
                    : "Review Alerts"}
                </span>
              </button>
            )}
            {onPreviewReviewPrompt && (
              <button
                type="button"
                title="Preview a post-visit rating prompt"
                onClick={onPreviewReviewPrompt}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-surface px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
              >
                Test Prompt
              </button>
            )}
            {duePromptsCount > 0 && (
              <span className="rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 text-[10.5px] font-bold text-honey-ink tabular">
                {duePromptsCount} due
              </span>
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
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-white"
              >
                Check In: {nearbyDetected.venue.name} (~{nearbyDetected.distanceMeters}m)
              </button>
            )}
          </div>

          {citySavedVenues.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWatchTargetId("saved-want-to-try")}
                className="btn-press inline-flex items-center justify-center gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-accent/75 bg-accent-soft px-3 py-1 text-[11px] font-semibold text-accent-ink hover:border-accent"
              >
                <span aria-hidden="true">▶</span>
                <span>Watch Saved</span>
              </button>
              {citySavedVenues.length >= 2 && (
                <button
                  type="button"
                  onClick={() => openExportModal("saved-want-to-try", "itinerary")}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-subtle px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                >
                  Plan Days
                </button>
              )}
              <button
                type="button"
                onClick={() => openExportModal("saved-want-to-try", "export")}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-subtle px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
              >
                Export Saved
              </button>
              {onShareSavedShortlist && (
                <button
                  type="button"
                  onClick={() => onShareSavedShortlist()}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-matcha-border bg-matcha-soft px-3 py-1 text-[11px] font-semibold text-matcha-ink hover:border-matcha"
                >
                  Share Link
                </button>
              )}
            </div>
          )}
        </div>
      </details>

            {showTasteProfile && tasteProfile && (() => {
              const tasteChips = (
                <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                  {tasteProfile.topCuisines.map((c) => (
                    <span
                      key={c}
                      className="inline-flex items-center gap-1 rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-0.5 font-semibold text-matcha-ink"
                    >
                      <HeartIcon className="w-3 h-3 shrink-0" />
                      {c}
                    </span>
                  ))}
                  {tasteProfile.topNeighborhoods.map((n) => (
                    <span
                      key={n}
                      className="inline-flex items-center gap-1 rounded-full bg-subtle border border-line px-2.5 py-0.5 font-semibold text-ink"
                    >
                      <MapPinIcon className="w-3 h-3 shrink-0" />
                      {n}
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
              );
              const tasteCta = onExploreForYou ? (
                <button
                  type="button"
                  onClick={onExploreForYou}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover shrink-0"
                >
                  See For You Picks →
                </button>
              ) : null;
              return (
                <div className="flex flex-col justify-center rounded-2xl border border-line bg-surface px-3.5 py-2.5 sm:p-4 shadow-card">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="relative flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase text-accent">
                            <SparklesIcon className="w-3.5 h-3.5 shrink-0" />
                            Learned Taste Profile
                          </span>
                          <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 text-[10px] font-bold text-accent-ink uppercase tabular">
                            {tasteProfile.confidence} · {tasteProfile.confidencePct}%
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-expanded={tasteProfileOpen}
                          aria-controls={
                            tasteProfileOpen
                              ? "passport-taste-profile-body"
                              : undefined
                          }
                          aria-label={
                            tasteProfileOpen
                              ? "Collapse Learned Taste Profile"
                              : "Expand Learned Taste Profile"
                          }
                          onClick={() => setTasteProfileOpen((prev) => !prev)}
                          className="group sm:hidden inline-flex min-h-[44px] shrink-0 -my-2 -mr-1 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent after:absolute after:inset-0 after:content-['']"
                        >
                          <span className="inline-flex items-center rounded-full border border-line-strong bg-subtle px-2.5 py-0.5 text-[11px] font-semibold text-muted group-hover:text-ink">
                            {tasteProfileOpen ? "Collapse ▴" : "Expand ▾"}
                          </span>
                        </button>
                      </div>
                      <div
                        id="passport-taste-profile-body"
                        className={`${
                          tasteProfileOpen ? "block" : "hidden sm:block"
                        } space-y-2 pt-1 sm:pt-0`}
                      >
                        <p className="text-xs font-medium text-ink">
                          {tasteProfile.summaryLine}
                        </p>
                        {tasteChips}
                      </div>
                    </div>
                    {tasteCta && (
                      <div
                        className={`${
                          tasteProfileOpen ? "block" : "hidden sm:block"
                        } shrink-0`}
                      >
                        {tasteCta}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        );
      })()}

      {/* My Upcoming Bookings in Passport */}
      {citySavedBookings.length > 0 &&
        (passportSection === "all" || passportSection === "want") && (
          <div className="order-1 lg:order-none rounded-2xl border border-line bg-surface p-3.5 shadow-card space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                <h2 className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent truncate">
                  My Upcoming Bookings ({citySavedBookings.length})
                </h2>
                {renderOtherCityBadge(otherCitiesBookingsCount)}
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-matcha-ink shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-matcha" />
                Saved tables
              </span>
            </div>
            <div
              className={`grid gap-2 ${
                citySavedBookings.length === 1
                  ? "grid-cols-1 sm:max-w-xl"
                  : citySavedBookings.length === 2
                    ? "grid-cols-1 sm:grid-cols-2"
                    : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {citySavedBookings.map((booking) => {
                const venue = venueMap.get(booking.venueId);
                const tz =
                  CITY_CONFIGS[booking.city || city]?.timezone ??
                  "Australia/Sydney";
                const bookingMs = parseZonedDateTimeToMs(
                  booking.dateTimeLocal,
                  tz
                );
                const formattedWhen = Number.isNaN(bookingMs)
                  ? booking.dateTimeLocal
                  : new Date(bookingMs).toLocaleString("en-AU", {
                      timeZone: tz,
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit"
                    });
                const calCheck =
                  calendarEvents.length > 0 && Number.isFinite(bookingMs)
                    ? checkCalendarConflict(calendarEvents, bookingMs, 90)
                    : null;
                const safeDirections =
                  venue && isSafeHttpUrl(venue.urls.directions_from_here)
                    ? venue.urls.directions_from_here
                    : undefined;
                const safeBookingUrl =
                  booking.bookingUrl && isSafeHttpUrl(booking.bookingUrl)
                    ? booking.bookingUrl
                    : undefined;

                return (
                  <div
                    key={booking.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-line bg-subtle p-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-display text-xs font-bold text-ink truncate">
                        {booking.venueName}
                      </div>
                      <div className="text-[11px] text-muted truncate">
                        {formattedWhen} · {booking.guests}{" "}
                        {booking.guests === 1 ? "guest" : "guests"}
                        {booking.neighborhood ? ` · ${booking.neighborhood}` : ""}
                      </div>
                      {calCheck && (
                        <div>
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              calCheck.free
                                ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                                : "bg-rush-soft border-rush-border text-rush-ink"
                            }`}
                          >
                            {calCheck.free
                              ? "Calendar Free"
                              : `Conflict: ${calCheck.conflictTitle}`}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          downloadBookingIcs(
                            venue ?? {
                              id: booking.venueId,
                              name: booking.venueName,
                              neighborhood: booking.neighborhood || cityName,
                              address: "",
                              tips: "",
                              city: booking.city || city,
                              booking_url: safeBookingUrl
                            },
                            booking.dateTimeLocal,
                            booking.guests
                          )
                        }
                        className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border border-line-strong bg-surface px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                      >
                        + .ics
                      </button>
                      {venue && (
                        <button
                          type="button"
                          onClick={() => onOpenVenue(venue)}
                          className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border border-line-strong bg-surface px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                        >
                          Open Spot
                        </button>
                      )}
                      {safeDirections && (
                        <a
                          href={safeDirections}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border border-line-strong bg-surface px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                        >
                          Directions ↗
                        </a>
                      )}
                      {safeBookingUrl && (
                        <a
                          href={safeBookingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-white hover:bg-accent-hover"
                        >
                          Open ↗
                        </a>
                      )}
                      {onRemoveSavedBooking && (
                        <button
                          type="button"
                          onClick={() => onRemoveSavedBooking(booking.id)}
                          aria-label={`Remove booking at ${booking.venueName}`}
                          className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-closed-ink"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      {wrappedOpen && (
        <div
          id="passport-wrapped-panel"
          className="anim-arc-in rounded-2xl border border-line-strong bg-surface p-4 sm:p-5 shadow-card space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[10.5px] font-bold uppercase text-accent">
                Shareable {cityName} Food Wrapped
              </div>
              <h2 className="font-display text-base font-bold text-ink">
                Your 1200×630 wheresgood.food Dining Passport Card
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadWrappedPng()}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink-2"
              >
                Download PNG
              </button>
              <button
                type="button"
                onClick={() => void handleCopyWrappedLink()}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                {copyLiveStatus || "Copy Card Link"}
              </button>
              <a
                href={`https://x.com/intent/tweet?text=${encodeURIComponent(
                  `My ${cityName} Food Wrapped: ${cityTriedEntries.length} spots visited (${conversion.wouldReturnYes} would go again) via wheresgood.food`
                )}&url=${encodeURIComponent("https://wheresgood.food")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-accent/30 bg-accent-soft px-3 py-2 text-xs font-bold text-accent-ink hover:border-accent"
              >
                Share on X
              </a>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-subtle">
            <img
              src={wrappedQuery}
              alt={`${cityName} Food Wrapped summary card`}
              className="w-full h-auto block"
            />
          </div>
        </div>
      )}

      <span className="sr-only" role="status" aria-live="polite">
        {copyLiveStatus}
      </span>

      {builderSession && (
        <div id="passport-list-builder">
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
        </div>
      )}

      {pendingJoinInvite && (
        <section
          aria-label="Collaborative list invitation"
          className="rounded-2xl border-2 border-matcha bg-matcha-soft/75 p-4 sm:p-5 shadow-card flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-matcha px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
              <UsersIcon className="w-3 h-3 shrink-0" />
              Collaborative Invite
            </div>
            <h2 className="font-display text-base font-bold text-ink">
              {sharedList
                ? `You've been invited to co-edit "${sharedList.title}"`
                : "You've been invited to co-edit a collaborative food list"}
            </h2>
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
                if (!onAcceptJoinInvite || joinCollabRef.current) return;
                joinCollabRef.current = true;
                setJoiningInvite(true);
                try {
                  await onAcceptJoinInvite();
                } catch {
                  // Parent surfaces collaborative join errors
                } finally {
                  joinCollabRef.current = false;
                  if (mountedRef.current) {
                    setJoiningInvite(false);
                  }
                }
              }}
              className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-matcha px-4 py-2 text-xs font-bold text-white hover:bg-matcha/90 disabled:opacity-50"
            >
              {joiningInvite ? "Joining..." : "Join as Co-Editor"}
            </button>
            {onDismissJoinInvite && (
              <button
                type="button"
                disabled={joiningInvite}
                onClick={() => {
                  if (joinCollabRef.current) return;
                  onDismissJoinInvite();
                }}
                className="inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-muted hover:text-ink"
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
              <h2 className="font-display text-lg font-bold text-ink">
                {sharedList.title}
              </h2>
              <p className="text-xs text-muted">{sharedList.description}</p>
            </div>
            {onDismissSharedList && (
              <button
                type="button"
                onClick={onDismissSharedList}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-2.5 py-1 text-xs font-semibold text-muted hover:text-ink"
              >
                Dismiss ×
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWatchTargetId(sharedList.id)}
              className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              ▶ Watch Video Tour
            </button>
            <button
              type="button"
              onClick={() =>
                onViewListOnMap(
                  sharedList.venueIds,
                  sharedList.customPlaces,
                  sharedList.title
                )
              }
              className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink-2"
            >
              View{" "}
              {sharedList.venueIds.length +
                (sharedList.customPlaces?.length ?? 0)}{" "}
              Spots on Map
            </button>
            <button
              type="button"
              onClick={() => openExportModal(sharedList.id, "export")}
              className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
            >
              Export to Google Maps
            </button>
            {sharedList.venueIds.length + (sharedList.customPlaces?.length ?? 0) >=
              2 && (
              <button
                type="button"
                onClick={() => openExportModal(sharedList.id, "itinerary")}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                Plan Days
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setBuilderSession({ mode: "fork", list: sharedList })
              }
              className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
            >
              Remix
            </button>
            {onShareList && sharedList.isPublic && (
              <button
                type="button"
                onClick={() => onShareList(sharedList)}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                Share Link
              </button>
            )}
          </div>
        </section>
      )}

      {(passportSection === "all" || passportSection === "been") &&
        (intents.length > 0 ||
        nearbyDetected ||
        nearestCandidates.length > 0 ||
        conversion.detours.length > 0 ||
        conversion.otherVisitedVenueIds.length > 0) && (
        <div className="order-3 lg:order-none rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">
                Visit Radar, Conversion &amp; Detours
              </h2>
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
                    className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-matcha px-3 py-1.5 text-xs font-bold text-white"
                  >
                    ✓ Check In (GPS)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenVenue(nearbyDetected.venue)}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-matcha-border bg-surface px-3 py-1.5 text-xs font-semibold text-matcha-ink"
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
                    className="btn-press inline-flex items-center gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-subtle px-3 py-1 text-[11px] font-medium text-ink hover:border-ink"
                  >
                    <MapPinIcon className="w-3 h-3 shrink-0" />
                    <span>
                      {cand.name} · {distanceMeters}m
                    </span>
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
                      className="group/chip btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <span className="inline-flex h-8 sm:h-7 items-center rounded-full border border-honey-border bg-honey-soft px-2.5 text-[11px] font-semibold text-honey-ink group-hover/chip:border-honey">
                        Planned {planned?.name ?? d.plannedVenueId} → Went to{" "}
                        {visited.name}
                      </span>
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
                      className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center gap-1 rounded-full border border-line-strong bg-subtle pl-3 pr-1 py-0.5 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenVenue(v)}
                        className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center font-medium text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-full"
                      >
                        {v.name}
                      </button>
                      {onQuickCheckIn && (
                        <button
                          type="button"
                          onClick={() => void onQuickCheckIn(v)}
                          className="group/went btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          title={`Mark ${v.name} visited`}
                        >
                          <span className="inline-flex h-7 sm:h-6 items-center rounded-full bg-matcha-soft border border-matcha-border px-2 text-[10px] font-bold text-matcha-ink group-hover/went:border-matcha">
                            ✓ Went
                          </span>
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
                      className="group/chip btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <span className="inline-flex h-8 sm:h-7 items-center rounded-full border border-accent/25 bg-accent-soft px-2.5 text-[11px] font-medium text-accent-ink group-hover/chip:border-accent">
                        {v.name}
                      </span>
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
              <h2 className="font-display text-sm sm:text-base font-bold text-ink mt-0.5">
                Sync Saved Places &amp; Track Visited Restaurants from Google
              </h2>
              <p className="text-[11px] text-muted mt-0.5 leading-relaxed">
                Takeout files are parsed locally in your browser — personal exports never leave your device. Export at{" "}
                <a
                  href="https://takeout.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-accent-ink underline"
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
              className="inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-lg border border-line-strong px-3 py-1 text-[11px] font-semibold text-muted hover:text-ink"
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
                Select up to {MAX_GOOGLE_SYNC_FILES} files at once (<code className="font-mono">.csv</code>, <code className="font-mono">.json</code>, <code className="font-mono">.geojson</code>, <code className="font-mono">.kml</code>). Saved lists sync to <strong>Want to Go</strong>; Timeline &amp; Reviews populate <strong>Been</strong>.
              </p>
              <label className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] cursor-pointer gap-2 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2 focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-1">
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
                  className="sr-only"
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
                placeholder="https://maps.app.goo.gl/... or My Maps URL"
                className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              <button
                type="button"
                disabled={googleSyncBusy || !googleSyncUrlInput.trim()}
                onClick={() => void handleGoogleUrlFetch()}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
              >
                {googleSyncBusy ? "Fetching..." : "Fetch Shared Maps Link"}
              </button>
            </div>
          </div>

          {googleSyncError && (
            <div
              role="alert"
              className="rounded-xl border border-closed-border bg-closed-soft px-3 py-2 text-xs font-semibold text-closed-ink"
            >
              {googleSyncError}
            </div>
          )}

          {googleSyncConfirmMsg && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 text-xs font-semibold text-matcha-ink"
            >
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
                  className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] px-1.5 text-[11px] font-semibold text-muted underline hover:text-ink"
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
                        className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] px-1.5 text-[11px] font-semibold text-ink underline"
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
                        className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
                      >
                        Sync {googleSyncPreview.selectedSavedIds.size} to Want to Go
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
                            className="mt-0.5 rounded border-line-strong text-accent"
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
                        className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] px-1.5 text-[11px] font-semibold text-ink underline"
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
                        className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-matcha px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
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
                            className="mt-0.5 rounded border-line-strong text-matcha"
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

      {/* Passport saved area, above Want to Go. Keep reset accessible after the last unsave. */}
      {savesReady && (passportSection === "all" || passportSection === "want") && pilotEnabled("updates") && (
        <SavedPlaceUpdates
          key={city}
          city={city}
          cityName={cityName}
          venues={citySavedVenues}
          now={effectiveNow.getTime()}
          onOpenVenue={onOpenVenue}
        />
      )}
      {(passportSection === "all" || passportSection === "want") &&
        (citySavedVenues.length === 0 ? (
          passportSection === "want" ? (
            <div className="order-1 lg:order-none rounded-2xl border border-line bg-surface p-3.5 sm:p-4 shadow-card space-y-1.5 sm:space-y-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="font-display text-sm font-bold text-ink">
                  Want to Go · 0 left
                </h2>
                {renderOtherCityBadge(otherCitiesSavedCount)}
              </div>
              <p className="text-xs text-muted">
                Save spots from Explore or Map to build your {cityName} shortlist.
              </p>
            </div>
          ) : null
        ) : (() => {
          const visibleSavedVenues = showVisitedInSaved
            ? citySavedVenues
            : unvisitedSavedVenues;
          const isSingleSavedCard = visibleSavedVenues.length === 1;
          return (
        <div className="order-1 lg:order-none space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <h2 className="font-display text-sm font-bold text-ink">
                Want to Go · {unvisitedSavedVenues.length} left
              </h2>
              {passportSection === "want" && renderOtherCityBadge(otherCitiesSavedCount)}
            </div>
            {passportSection === "want" && visitedSavedCount > 0 && (
              <button
                type="button"
                onClick={() => setShowVisitedInSaved((prev) => !prev)}
                className="group/pill btn-press shrink-0 whitespace-nowrap inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span
                  className={`inline-flex h-8 sm:h-7 items-center rounded-full border px-3 text-[11px] sm:text-xs font-semibold transition ${
                    showVisitedInSaved
                      ? "bg-ink text-white border-ink"
                      : "bg-subtle text-ink border-line-strong group-hover/pill:border-ink"
                  }`}
                >
                  {showVisitedInSaved
                    ? "Hide visited"
                    : `Show visited (${visitedSavedCount})`}
                </span>
              </button>
            )}
          </div>
          {visibleSavedVenues.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface p-3.5 sm:p-4 shadow-card text-xs text-muted">
              All {citySavedVenues.length} saved spots are already in Been.
            </div>
          ) : (
          <div
            className={
              isSingleSavedCard
                ? "grid grid-cols-1"
                : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
            }
          >
            {visibleSavedVenues.map((v) => {
              const resolved = resolveVenueBooking(v, {
                dateTimeLocal: defaultBookingDateTimeLocal
              });
              const isAlreadyTried = Boolean(triedMap[v.id]);
              const bench = computeBench(v, reviewStatsByVenue?.[v.id]);
              const safeWalkHref = isSafeHttpUrl(v.urls.directions_from_here)
                ? v.urls.directions_from_here
                : undefined;
              return (
                <article
                  key={v.id}
                  className={`hover-lift relative rounded-2xl border border-line bg-surface p-3 sm:p-3.5 shadow-card flex flex-col justify-between gap-2 sm:gap-2.5 ${
                    isSingleSavedCard
                      ? "sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                      : ""
                  }`}
                >
                  <div className={isSingleSavedCard ? "min-w-0 flex-1 space-y-2" : "space-y-2"}>
                    <div className="flex items-start justify-between gap-1">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {v.thumbnail && (
                          <img
                            src={v.thumbnail}
                            alt=""
                            loading="lazy"
                            className="h-12 w-12 shrink-0 rounded-xl object-cover border border-line"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <h3 className="min-w-0 font-display text-sm font-bold leading-snug">
                            <button
                              type="button"
                              onClick={() => onOpenVenue(v)}
                              className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] -my-1.5 sm:my-0 w-full text-left font-display text-sm font-bold text-ink hover:text-accent focus-visible:outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:rounded-2xl"
                            >
                              <span className="truncate">{v.name}</span>
                            </button>
                          </h3>
                          {isSingleSavedCard ? (
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                              <span className="truncate">
                                {v.cuisine} · {v.neighborhood}
                              </span>
                              <BenchBadge grade={bench.grade} score={bench.score} variant="compact" />
                              {v.google_rating && (
                                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-ink tabular">
                                  <StarIcon className="w-3 h-3 text-honey" />
                                  {v.google_rating.toFixed(1)}
                                  {v.google_reviews_label || v.google_reviews
                                    ? ` (${v.google_reviews_label || v.google_reviews})`
                                    : ""}
                                </span>
                              )}
                              {isAlreadyTried && (
                                <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
                                  ✓ Been
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] text-muted truncate">
                              {v.cuisine} · {v.neighborhood}
                            </div>
                          )}
                        </div>
                      </div>
                      {onToggleSave && (
                        <button
                          type="button"
                          aria-label={`Remove ${v.name} from Want to Go`}
                          title={`Remove ${v.name} from Want to Go`}
                          onClick={() => onToggleSave(v.id)}
                          className={`group/remove relative z-10 btn-press -mr-2 -mt-2 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                            isSingleSavedCard ? "sm:hidden" : ""
                          }`}
                        >
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-line-strong bg-mist dark:bg-sheet text-sm font-semibold text-muted hover:border-ink group-hover/remove:border-closed-border group-hover/remove:text-closed-ink">
                            ×
                          </span>
                        </button>
                      )}
                    </div>

                    {!isSingleSavedCard && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <BenchBadge grade={bench.grade} score={bench.score} variant="compact" />
                        {v.google_rating && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-ink tabular">
                            <StarIcon className="w-3 h-3 text-honey" />
                            {v.google_rating.toFixed(1)}
                            {v.google_reviews_label || v.google_reviews
                              ? ` (${v.google_reviews_label || v.google_reviews})`
                              : ""}
                          </span>
                        )}
                        {isAlreadyTried && (
                          <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
                            ✓ Been
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div
                    className={`relative z-10 flex flex-wrap items-center gap-1.5 ${
                      isSingleSavedCard ? "shrink-0 sm:justify-end" : ""
                    }`}
                  >
                    {!resolved.isClosed &&
                    resolved.mode === "embedded" &&
                    resolved.embedUrl &&
                    onOpenBookingModal ? (
                      <button
                        type="button"
                        onClick={() => onOpenBookingModal(v)}
                        className="group/pill btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                      >
                        <span className="inline-flex h-8 sm:h-7 items-center rounded-full bg-accent px-3 text-[11px] font-bold text-white group-hover/pill:bg-accent-hover">
                          Book
                        </span>
                      </button>
                    ) : !resolved.isClosed &&
                      resolved.mode !== "walk_in" &&
                      resolved.externalUrl &&
                      isSafeHttpUrl(resolved.externalUrl) ? (
                      <a
                        href={resolved.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group/pill btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="inline-flex h-8 sm:h-7 items-center rounded-full bg-ink px-3 text-[11px] font-bold text-white group-hover/pill:bg-ink-2">
                          Book ↗
                        </span>
                      </a>
                    ) : null}
                    {onToggleTried && !isAlreadyTried && (
                      <button
                        type="button"
                        onClick={() => onToggleTried(v.id)}
                        className="group/pill btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="inline-flex h-8 sm:h-7 items-center rounded-full border border-matcha-border bg-matcha-soft px-3 text-[11px] font-semibold text-matcha-ink group-hover/pill:border-matcha">
                          + Been
                        </span>
                      </button>
                    )}
                    {onHostTable && (
                      <button
                        type="button"
                        onClick={() => onHostTable(v)}
                        className="group/pill btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="inline-flex h-8 sm:h-7 items-center rounded-full border border-line-strong bg-mist dark:bg-sheet px-3 text-[11px] font-semibold text-ink hover:border-ink group-hover/pill:border-ink">
                          Meetup
                        </span>
                      </button>
                    )}
                    {safeWalkHref && (
                      <a
                        href={safeWalkHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group/pill btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="inline-flex h-8 sm:h-7 items-center rounded-full border border-line-strong bg-mist dark:bg-sheet px-3 text-[11px] font-semibold text-ink hover:border-ink group-hover/pill:border-ink">
                          Directions ↗
                        </span>
                      </a>
                    )}
                    {onToggleSave && isSingleSavedCard && (
                      <button
                        type="button"
                        aria-label={`Remove ${v.name} from Want to Go`}
                        title={`Remove ${v.name} from Want to Go`}
                        onClick={() => onToggleSave(v.id)}
                        className="group/remove hidden sm:inline-flex ml-auto min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[36px] [@media(pointer:fine)]:sm:min-w-[36px] shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-line-strong bg-mist dark:bg-sheet text-sm font-semibold text-muted hover:border-ink group-hover/remove:border-closed-border group-hover/remove:text-closed-ink">
                          ×
                        </span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          )}
        </div>
          );
        })())}

      {(passportSection === "all" || passportSection === "been") &&
        (cityTriedEntries.length === 0 ? (
        <div className="order-2 lg:order-none rounded-2xl border border-line bg-surface p-3.5 sm:p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="font-display text-sm font-bold text-ink">
                Been · Visited Spots (0)
              </h2>
              {passportSection === "been" && renderOtherCityBadge(otherCitiesTriedCount)}
            </div>
            <p className="text-xs text-muted mt-0.5">
              Track restaurants you&apos;ve visited manually or import your Google Timeline &amp; Maps Reviews to tune For You picks.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGoogleSyncOpen(true)}
            className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
          >
            Sync Google Timeline / Reviews
          </button>
        </div>
      ) : (() => {
        const hasActiveVisitedFilter =
          visitedSearchQuery.trim().length > 0 ||
          visitFilter !== "all" ||
          crewFilter !== null ||
          visitedSortBy !== "recent";
        const showVisitedControls =
          cityTriedEntries.length >= 5 ||
          visitedControlsOpen ||
          hasActiveVisitedFilter;
        return (
        <div className="order-2 lg:order-none space-y-2.5 sm:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="font-display text-sm font-bold text-ink">
                Been · Visited Spots ({filteredTriedEntries.length}
                {filteredTriedEntries.length !== cityTriedEntries.length
                  ? ` of ${cityTriedEntries.length}`
                  : ""}
                )
              </h2>
              {passportSection === "been" && renderOtherCityBadge(otherCitiesTriedCount)}
            </div>
            {(cityTriedEntries.length < 5 || wouldReturnYesIds.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {cityTriedEntries.length < 5 && (
                  hasActiveVisitedFilter ? (
                    <button
                      type="button"
                      onClick={() => {
                        setVisitedSearchQuery("");
                        setVisitFilter("all");
                        setCrewFilter(null);
                        setVisitedSortBy("recent");
                        setVisitedControlsOpen(false);
                      }}
                      className="group/pill btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] -my-1 sm:my-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <span className="inline-flex h-8 sm:h-7 items-center rounded-full border border-ink bg-ink px-2.5 text-[11px] font-semibold text-white">
                        Clear filters
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-expanded={showVisitedControls}
                      aria-controls={
                        showVisitedControls
                          ? "passport-visited-controls"
                          : undefined
                      }
                      onClick={() => setVisitedControlsOpen((prev) => !prev)}
                      className="group/pill btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] -my-1 sm:my-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <span
                        className={`inline-flex h-8 sm:h-7 items-center rounded-full border px-2.5 text-[11px] font-semibold transition ${
                          showVisitedControls
                            ? "bg-ink text-white border-ink"
                            : "bg-subtle text-ink border-line-strong group-hover/pill:border-ink"
                        }`}
                      >
                        Filter &amp; sort
                      </span>
                    </button>
                  )
                )}
                {wouldReturnYesIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleCreateQuickList(wouldReturnYesIds)}
                    className="group/pill btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] -my-1 sm:my-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="inline-flex h-8 sm:h-7 items-center whitespace-nowrap rounded-full border border-matcha-border bg-matcha-soft px-2.5 text-[11px] font-semibold text-matcha-ink group-hover/pill:border-matcha">
                      Save &ldquo;Would Go Again&rdquo; ({wouldReturnYesIds.length})
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {crewBusyMsg && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 text-xs font-semibold text-matcha-ink"
            >
              {crewBusyMsg}
            </div>
          )}

          {showVisitedControls && (
            <div id="passport-visited-controls" className="space-y-2.5 sm:space-y-3">
          {/* Visited Search & Personalization Sort Bar */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type="search"
                enterKeyHint="search"
                aria-label="Search visited restaurants"
                value={visitedSearchQuery}
                onChange={(e) => setVisitedSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  }
                }}
                placeholder="Search visited spots..."
                className="w-full min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border border-line-strong bg-surface px-3.5 py-2 pr-11 text-base sm:text-xs text-ink focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              {visitedSearchQuery && (
                <button
                  type="button"
                  aria-label="Clear visited search"
                  onClick={() => setVisitedSearchQuery("")}
                  className="absolute right-0 top-1/2 -translate-y-1/2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-subtle text-xs font-bold">
                    ×
                  </span>
                </button>
              )}
            </div>
            <div className="relative shrink-0">
              <select
                aria-label="Sort visited restaurants"
                value={visitedSortBy}
                onChange={(e) => setVisitedSortBy(e.target.value as VisitedSortBy)}
                className="w-full sm:w-auto appearance-none min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border border-line-strong bg-surface px-3 py-2 pr-8 text-base sm:text-xs font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent cursor-pointer"
              >
                <option value="recent">Sort: Most recent</option>
                <option value="highest_rated">Sort: Highest rated</option>
                <option value="lowest_rated">Sort: Lowest rated</option>
                <option value="most_visited">Sort: Most visited</option>
                <option value="name_az">Sort: Name A–Z</option>
              </select>
              <svg
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted"
              >
                <path d="m6 8 4 4 4-4" />
              </svg>
            </div>
          </div>

          {/* Visit filters + Dining Crew ("Who you went with") filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${cityTriedEntries.length})`, count: cityTriedEntries.length },
                { id: "yes", label: `Go Again (${conversion.wouldReturnYes})`, count: conversion.wouldReturnYes },
                { id: "maybe", label: `Maybe (${conversion.wouldReturnMaybe})`, count: conversion.wouldReturnMaybe },
                { id: "no", label: `One-Time (${conversion.wouldReturnNo})`, count: conversion.wouldReturnNo },
                { id: "google", label: `Google Synced (${googleTrackedCount})`, count: googleTrackedCount },
                { id: "gps", label: `GPS Verified (${conversion.gpsVerifiedCount})`, count: conversion.gpsVerifiedCount },
                {
                  id: "converted",
                  label: `✓ From Saved (${conversion.convertedVenueIds.length})`,
                  count: conversion.convertedVenueIds.length
                }
              ] as const
            )
              .filter((tab) => tab.id === "all" || visitFilter === tab.id || tab.count > 0)
              .map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={visitFilter === tab.id}
                onClick={() => setVisitFilter(tab.id)}
                className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full px-3 py-1 text-xs font-semibold border ${
                  visitFilter === tab.id
                    ? "bg-ink text-white border-ink"
                    : "bg-subtle text-ink border-line-strong hover:border-ink"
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
                aria-pressed={crewFilter === null}
                onClick={() => setCrewFilter(null)}
                className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full px-3 py-1 text-[11px] font-semibold border ${
                  crewFilter === null
                    ? "bg-ink text-white border-ink"
                    : "bg-subtle text-ink border-line-strong hover:border-ink"
                }`}
              >
                Everyone ({cityTriedEntries.length})
              </button>
              {(conversion.soloCount > 0 || crewFilter === "__solo__") && (
                <button
                  type="button"
                  aria-pressed={crewFilter === "__solo__"}
                  onClick={() =>
                    setCrewFilter((prev) =>
                      prev === "__solo__" ? null : "__solo__"
                    )
                  }
                  className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full px-3 py-1 text-[11px] font-semibold border ${
                    crewFilter === "__solo__"
                      ? "bg-ink text-white border-ink"
                      : "bg-subtle text-ink border-line-strong hover:border-ink"
                  }`}
                >
                  Solo ({conversion.soloCount})
                </button>
              )}
              {conversion.crewCounts
                .filter((member) => member.count > 0 || crewFilter === member.name.toLowerCase())
                .map((member) => {
                const key = member.name.toLowerCase();
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={crewFilter === key}
                    onClick={() =>
                      setCrewFilter((prev) => (prev === key ? null : key))
                    }
                    className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full px-3 py-1 text-[11px] font-semibold border ${
                      crewFilter === key
                        ? "bg-ink text-white border-ink"
                        : "bg-subtle text-ink border-line-strong hover:border-ink"
                    }`}
                  >
                    @{member.name} ({member.count})
                  </button>
                );
              })}
            </div>
          )}
            </div>
          )}

          <div
            className={`grid grid-cols-1 gap-3 ${
              filteredTriedEntries.length === 1
                ? "sm:max-w-xl"
                : filteredTriedEntries.length === 2
                  ? "sm:grid-cols-2"
                  : "sm:grid-cols-2 lg:grid-cols-3"
            }`}
          >
            {filteredTriedEntries.map((entry) => {
              const v = venueMap.get(entry.venueId);
              if (!v) return null;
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
              const cardBusy = quickBusyVenueIds.has(entry.venueId);
              const resolvedBooking = resolveVenueBooking(v, {
                dateTimeLocal: defaultBookingDateTimeLocal
              });
              const beenDirectionsRaw = buildDirectDirectionsUrl(
                v.lat,
                v.lng,
                undefined,
                undefined,
                v.name,
                v.address,
                v.neighborhood,
                v.google_place_id,
                undefined,
                v.city ?? city
              );
              const safeBeenDirectionsHref = isSafeHttpUrl(beenDirectionsRaw)
                ? beenDirectionsRaw
                : undefined;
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
                  className="hover-lift relative overflow-hidden flex flex-col rounded-2xl border border-line bg-surface shadow-card"
                >
                  {hasPhoto && entry.photoUrl ? (
                    <div className="h-[152px] sm:h-[188px] w-full overflow-hidden bg-subtle">
                      <img
                        src={entry.photoUrl}
                        alt={`Your photo at ${v.name}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : v.thumbnail ? (
                    <div className="h-[152px] sm:h-[188px] w-full overflow-hidden bg-subtle">
                      <img
                        src={v.thumbnail}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : null}
                  <div className="flex flex-1 flex-col justify-between p-3 sm:p-3.5 gap-2">
                  <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between text-xs gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-[120px] flex-1">
                      <h3 className="min-w-0 max-w-full font-display text-sm font-bold leading-snug">
                        <button
                          type="button"
                          onClick={() => onOpenVenue(v)}
                          className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-0 -my-1.5 [@media(pointer:fine)]:sm:my-0 max-w-full text-left font-display text-sm font-bold text-ink hover:text-accent focus-visible:outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:rounded-2xl"
                        >
                          <span className="truncate">{v.name}</span>
                        </button>
                      </h3>
                    </div>
                    <div className="relative z-10 flex flex-wrap items-center gap-1.5 max-w-full">
                      {entry.rating > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-honey-border bg-honey-soft px-2 py-0.5 text-[11px] font-bold text-honey-ink tabular">
                          <StarIcon className="w-3 h-3 text-honey shrink-0" aria-hidden="true" />
                          <span aria-hidden="true">{entry.rating}/5</span>
                          <span className="sr-only">Your rating: {entry.rating} out of 5</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-line bg-mist/85 dark:bg-sheet/85 px-2 py-0.5 text-[11px] font-semibold text-muted">
                          Visited
                        </span>
                      )}
                      {!resolvedBooking.isClosed &&
                      resolvedBooking.mode === "embedded" &&
                      resolvedBooking.embedUrl &&
                      onOpenBookingModal ? (
                        <button
                          type="button"
                          onClick={() => onOpenBookingModal(v)}
                          className="group/pill btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] -my-1.5 sm:my-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                        >
                          <span className="inline-flex h-8 sm:h-7 items-center rounded-full bg-accent px-3 text-[11px] font-bold text-white group-hover/pill:bg-accent-hover">
                            Book
                          </span>
                        </button>
                      ) : !resolvedBooking.isClosed &&
                        resolvedBooking.mode !== "walk_in" &&
                        resolvedBooking.externalUrl &&
                        isSafeHttpUrl(resolvedBooking.externalUrl) ? (
                        <a
                          href={resolvedBooking.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group/pill btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] -my-1.5 sm:my-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <span className="inline-flex h-8 sm:h-7 items-center rounded-full bg-ink px-3 text-[11px] font-bold text-white group-hover/pill:bg-ink-2">
                            Book ↗
                          </span>
                        </a>
                      ) : null}
                      {!resolvedBooking.isClosed && safeBeenDirectionsHref && (
                        <a
                          href={safeBeenDirectionsHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group/pill btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] -my-1.5 sm:my-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <span className="inline-flex h-8 sm:h-7 items-center rounded-full border border-line-strong bg-mist dark:bg-sheet px-3 text-[11px] font-semibold text-ink hover:border-ink group-hover/pill:border-ink">
                            Directions ↗
                          </span>
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] text-muted truncate">
                    {v.cuisine} · {v.neighborhood} · Visited {entry.triedAtLabel}
                    {(entry.visitCount ?? 1) > 1
                      ? ` · ${entry.visitCount}x visits`
                      : ""}
                  </div>

                  {(() => {
                    const secondaryTags: React.ReactNode[] = [];
                    if (cleanCompanions.length > 0) {
                      secondaryTags.push(
                        <span
                          key="crew"
                          className="shrink-0 truncate max-w-[140px] rounded-[6px] bg-mist/85 dark:bg-sheet/85 border border-line px-2 py-0.5 font-medium text-muted"
                        >
                          with {cleanCompanions.join(", ")}
                        </span>
                      );
                    }
                    if (entry.gpsVerified) {
                      secondaryTags.push(
                        <span
                          key="gps"
                          className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-matcha-soft border border-matcha-border px-2 py-0.5 font-semibold text-matcha-ink"
                        >
                          <MapPinIcon className="w-3 h-3 shrink-0" />
                          GPS Verified
                          {entry.distanceMeters !== undefined
                            ? ` (${entry.distanceMeters}m)`
                            : ""}
                        </span>
                      );
                    }
                    if (entry.switchedFromVenueId) {
                      secondaryTags.push(
                        <span
                          key="detour"
                          className="shrink-0 truncate max-w-[140px] rounded-[6px] bg-honey-soft border border-honey-border px-2 py-0.5 font-semibold text-honey-ink"
                        >
                          Detour from {switchedVenue?.name ?? entry.switchedFromVenueId}
                        </span>
                      );
                    }
                    if (entry.visitSource === "google_import") {
                      secondaryTags.push(
                        <span
                          key="google"
                          className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-mist/85 dark:bg-sheet/85 border border-line px-2 py-0.5 font-medium text-muted"
                        >
                          <MapOutlineIcon className="w-3 h-3 shrink-0" />
                          Google
                        </span>
                      );
                    }
                    if (entry.lastWaitTier) {
                      secondaryTags.push(
                        <span
                          key="wait"
                          className="shrink-0 rounded-[6px] bg-mist/85 dark:bg-sheet/85 border border-line px-2 py-0.5 font-medium text-muted"
                        >
                          {formatWaitTierLabel(entry.lastWaitTier)}
                        </span>
                      );
                    }
                    if (entry.convertedFromIntent) {
                      secondaryTags.push(
                        <span
                          key="conv"
                          className="shrink-0 rounded-[6px] bg-mist/85 dark:bg-sheet/85 border border-line px-2 py-0.5 font-medium text-muted"
                        >
                          ✓ Converted ({entry.convertedFromIntent})
                        </span>
                      );
                    }
                    if (secondaryTags.length === 0) {
                      secondaryTags.push(
                        <span
                          key="solo"
                          className="shrink-0 rounded-[6px] bg-mist/85 dark:bg-sheet/85 border border-line px-2 py-0.5 font-medium text-muted"
                        >
                          Solo
                        </span>
                      );
                    }
                    return (
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0 text-[11px]">
                        {secondaryTags.slice(0, 2)}
                      </div>
                    );
                  })()}

                  {cleanDishes.length > 0 && (
                    <div className="flex flex-wrap gap-x-1.5 gap-y-1 text-[11px]">
                      {cleanDishes.map((d) => (
                        <span
                          key={d}
                          className="inline-flex items-center gap-1 rounded-[6px] bg-mist/85 dark:bg-sheet/85 border border-line px-2 py-0.5 font-medium text-muted"
                        >
                          <UtensilsIcon className="w-3 h-3 shrink-0" />
                          {d}
                        </span>
                      ))}
                    </div>
                  )}

                  {entry.note && (
                    <p className="text-xs leading-snug text-ink">&ldquo;{entry.note}&rdquo;</p>
                  )}

                  <div className="text-[11px] text-muted truncate">
                    {tasteImpact.label}
                  </div>
                  </div>

                  {/* Inline Personalization Rating, Would Go Again, Save to List & Remove */}
                  <div className="relative z-10 pt-1.5 border-t border-line/70 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <div className="inline-flex items-center gap-1">
                        <span className="sr-only sm:not-sr-only text-[11px] font-semibold text-muted mr-0.5">
                          Update rating
                        </span>
                        <div
                          className="inline-flex items-center gap-0 [@media(pointer:fine)]:sm:gap-0.5 -ml-1.5 [@media(pointer:fine)]:sm:ml-0"
                          role="radiogroup"
                          aria-label={`Your rating for ${v.name}`}
                        >
                          {[1, 2, 3, 4, 5].map((star, starIdx) => {
                            const filled = star <= entry.rating;
                            const isTabStop =
                              entry.rating === star ||
                              (star === 1 &&
                                ![1, 2, 3, 4, 5].includes(entry.rating));
                            return (
                              <button
                                key={star}
                                ref={(el) => {
                                  if (!ratingStarsRef.current[entry.venueId]) {
                                    ratingStarsRef.current[entry.venueId] = [];
                                  }
                                  ratingStarsRef.current[entry.venueId][starIdx] =
                                    el;
                                }}
                                type="button"
                                role="radio"
                                aria-checked={entry.rating === star}
                                tabIndex={isTabStop ? 0 : -1}
                                disabled={cardBusy || !onUpdateTriedQuick}
                                aria-label={`Set ${v.name} rating to ${star} stars`}
                                onKeyDown={(e) => {
                                  let nextStar: number | null = null;
                                  if (
                                    e.key === "ArrowRight" ||
                                    e.key === "ArrowDown"
                                  ) {
                                    nextStar = star < 5 ? star + 1 : 1;
                                  } else if (
                                    e.key === "ArrowLeft" ||
                                    e.key === "ArrowUp"
                                  ) {
                                    nextStar = star > 1 ? star - 1 : 5;
                                  } else if (e.key === "Home") {
                                    nextStar = 1;
                                  } else if (e.key === "End") {
                                    nextStar = 5;
                                  }
                                  if (nextStar !== null) {
                                    e.preventDefault();
                                    ratingStarsRef.current[entry.venueId]?.[
                                      nextStar - 1
                                    ]?.focus();
                                    if (onUpdateTriedQuick && !cardBusy && !cardBusyRef.current.has(entry.venueId)) {
                                      cardBusyRef.current.add(entry.venueId);
                                      markQuickBusy(entry.venueId);
                                      void (async () => {
                                        try {
                                          await onUpdateTriedQuick({
                                            venueId: entry.venueId,
                                            rating: nextStar
                                          });
                                        } catch {
                                          // Handled upstream
                                        } finally {
                                          cardBusyRef.current.delete(entry.venueId);
                                          if (mountedRef.current) {
                                            unmarkQuickBusy(entry.venueId);
                                          }
                                        }
                                      })();
                                    }
                                  }
                                }}
                                onClick={async () => {
                                  if (!onUpdateTriedQuick || cardBusyRef.current.has(entry.venueId)) return;
                                  cardBusyRef.current.add(entry.venueId);
                                  markQuickBusy(entry.venueId);
                                  try {
                                    await onUpdateTriedQuick({
                                      venueId: entry.venueId,
                                      rating: star
                                    });
                                  } catch {
                                    // Handled upstream
                                  } finally {
                                    cardBusyRef.current.delete(entry.venueId);
                                    if (mountedRef.current) {
                                      unmarkQuickBusy(entry.venueId);
                                    }
                                  }
                                }}
                                className={`inline-flex min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[26px] [@media(pointer:fine)]:sm:min-w-[24px] items-center justify-center rounded-full px-1 py-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                                  filled
                                    ? "text-honey"
                                    : "text-line-strong hover:text-honey/70"
                                }`}
                              >
                                <StarIcon className="w-4 h-4" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {confirmRemoveVenueId === entry.venueId ? (
                        <button
                          type="button"
                          disabled={cardBusy || !onUpdateTriedQuick}
                          title={`Confirm removing ${v.name} from visited`}
                          onClick={async () => {
                            if (!onUpdateTriedQuick || cardBusyRef.current.has(entry.venueId)) return;
                            cardBusyRef.current.add(entry.venueId);
                            markQuickBusy(entry.venueId);
                            try {
                              await onUpdateTriedQuick({
                                venueId: entry.venueId,
                                remove: true
                              });
                              if (!mountedRef.current) return;
                              setConfirmRemoveVenueId(null);
                            } catch {
                              // Handled upstream
                            } finally {
                              cardBusyRef.current.delete(entry.venueId);
                              if (mountedRef.current) {
                                unmarkQuickBusy(entry.venueId);
                              }
                            }
                          }}
                          className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[26px] items-center rounded-full border border-closed-border bg-closed-soft px-2.5 text-[11px] font-bold text-closed-ink hover:bg-closed hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Confirm?
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={cardBusy || !onUpdateTriedQuick}
                          title="Remove from visited & personalization"
                          onClick={() => setConfirmRemoveVenueId(entry.venueId)}
                          className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[26px] -mr-1.5 [@media(pointer:fine)]:sm:mr-0 items-center rounded-full px-2 text-[11px] font-semibold text-muted hover:text-closed-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div
                        className="inline-flex rounded-full border border-line-strong bg-mist dark:bg-sheet hover:border-ink p-0.5 text-[11px] font-semibold transition-colors"
                        role="group"
                        aria-label={`Would you go again to ${v.name}`}
                      >
                        {(
                          [
                            {
                              id: "yes",
                              label: "Go Again",
                              icon: <ThumbsUpIcon className="w-3 h-3 shrink-0" />
                            },
                            {
                              id: "maybe",
                              label: "Maybe",
                              icon: <HelpCircleIcon className="w-3 h-3 shrink-0" />
                            },
                            {
                              id: "no",
                              label: "No",
                              icon: <ThumbsDownIcon className="w-3 h-3 shrink-0" />
                            }
                          ] as const
                        ).map((opt) => {
                          const active = entry.wouldReturn === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              disabled={cardBusy || !onUpdateTriedQuick}
                              onClick={async () => {
                                if (!onUpdateTriedQuick || cardBusyRef.current.has(entry.venueId)) return;
                                cardBusyRef.current.add(entry.venueId);
                                markQuickBusy(entry.venueId);
                                try {
                                  await onUpdateTriedQuick({
                                    venueId: entry.venueId,
                                    wouldReturn: opt.id
                                  });
                                  if (!mountedRef.current) return;
                                  if (opt.id === "yes") {
                                    setListPickerVenueId(entry.venueId);
                                  }
                                } catch {
                                  // Handled upstream
                                } finally {
                                  cardBusyRef.current.delete(entry.venueId);
                                  if (mountedRef.current) {
                                    unmarkQuickBusy(entry.venueId);
                                  }
                                }
                              }}
                              className={`inline-flex items-center gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full px-2.5 py-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                                active
                                  ? opt.id === "yes"
                                    ? "bg-matcha text-white"
                                    : opt.id === "maybe"
                                      ? "bg-honey text-white"
                                      : "bg-ink text-white"
                                  : "text-muted hover:text-ink"
                              }`}
                            >
                              {opt.icon}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        aria-expanded={pickerOpen}
                        aria-controls={
                          pickerOpen ? `been-list-picker-${v.id}` : undefined
                        }
                        onClick={() =>
                          setListPickerVenueId((prev) =>
                            prev === entry.venueId ? null : entry.venueId
                          )
                        }
                        className="btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] items-center rounded-full border border-line-strong bg-mist dark:bg-sheet px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                      >
                        {pickerOpen ? "Hide Lists" : "+ Save to List"}
                      </button>
                    </div>

                    {pickerOpen && (
                      <div
                        id={`been-list-picker-${v.id}`}
                        className="rounded-xl border border-line bg-surface p-2.5 space-y-1.5"
                      >
                        <div className="text-[11px] font-bold text-ink">
                          Save {v.name} to a list:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {editableLists.map((list) => {
                            const inList = list.venueIds.includes(entry.venueId);
                            return (
                              <button
                                key={list.id}
                                type="button"
                                aria-pressed={inList}
                                disabled={!onToggleVenueInList}
                                onClick={() =>
                                  void onToggleVenueInList?.(
                                    list.id,
                                    entry.venueId
                                  )
                                }
                                className={`btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full px-3 py-0.5 text-[11px] font-semibold border ${
                                  inList
                                    ? "bg-matcha text-white border-matcha"
                                    : "bg-mist dark:bg-sheet text-ink border-line-strong hover:border-ink"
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
                            className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-dashed border-accent px-3 py-0.5 text-[11px] font-semibold text-accent-ink hover:bg-accent-soft"
                          >
                            + New &ldquo;Would Go Again&rdquo; List
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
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
                  setVisitedSortBy("recent");
                }}
                className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] px-1.5 font-semibold text-accent-ink underline"
              >
                Reset visit filters
              </button>
            </div>
          )}
        </div>
        );
      })())}

      {(passportSection === "all" || passportSection === "lists") && (
      <div className="order-4 lg:order-none space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-ink">
            {personalListsCount === 0
              ? `Lists & Curated Guides (${sortedLists.length})`
              : `Your Lists & Guides (${personalListsCount} personal · ${Math.max(0, sortedLists.length - personalListsCount)} curated)`}
          </h2>
          <div
            role="group"
            aria-label="Sort lists"
            className="inline-flex flex-wrap rounded-2xl sm:rounded-full bg-track p-1 border border-line-strong text-[11px] font-semibold"
          >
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
                aria-pressed={sortBy === opt.id}
                onClick={() => setSortBy(opt.id)}
                className="group/sort inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-0 -my-1.5 [@media(pointer:fine)]:sm:my-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span
                  className={`inline-flex h-8 items-center justify-center rounded-full px-3 transition ${
                    sortBy === opt.id
                      ? "bg-segment-active text-ink border border-line-strong shadow-xs font-bold"
                      : "text-muted group-hover/sort:text-ink"
                  }`}
                >
                  {opt.label}
                </span>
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
            const mosaicThumbs = list.venueIds
              .map((id) => venueMap.get(id)?.thumbnail)
              .filter((src): src is string => Boolean(src))
              .slice(0, 3);
            const listVenues = list.venueIds
              .map((id) => venueMap.get(id))
              .filter((lv): lv is Venue => Boolean(lv));
            let firstBookable:
              | { venue: Venue; resolved: ReturnType<typeof resolveVenueBooking> }
              | null = null;
            for (const lv of listVenues) {
              const rb = resolveVenueBooking(lv, {
                dateTimeLocal: defaultBookingDateTimeLocal
              });
              if (rb.isClosed || rb.mode === "walk_in") continue;
              const canEmbed =
                rb.mode === "embedded" &&
                Boolean(rb.embedUrl) &&
                Boolean(onOpenBookingModal);
              const canExternal = Boolean(
                rb.externalUrl && isSafeHttpUrl(rb.externalUrl)
              );
              if (canEmbed || canExternal) {
                firstBookable = { venue: lv, resolved: rb };
                break;
              }
            }

            return (
              <article
                key={list.id}
                className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-3"
              >
                {mosaicThumbs.length > 0 && (
                  <div
                    className={`grid gap-1 rounded-xl overflow-hidden border border-line/60 bg-subtle ${
                      mosaicThumbs.length === 1
                        ? "grid-cols-1 h-[128px]"
                        : mosaicThumbs.length === 2
                          ? "grid-cols-2 h-[128px]"
                          : "grid-cols-2 grid-rows-2 h-[172px]"
                    }`}
                  >
                    {mosaicThumbs.map((thumb, idx) => (
                      <img
                        key={`${list.id}-thumb-${idx}`}
                        src={thumb}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className={`h-full w-full min-h-0 min-w-0 object-cover object-[50%_20%]${
                          mosaicThumbs.length >= 3 && idx === 0
                            ? " row-span-2"
                            : ""
                        }`}
                      />
                    ))}
                  </div>
                )}
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono text-[10.5px] font-bold uppercase tracking-wider">
                      {isTrending ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-honey-soft text-honey-ink border border-honey-border px-2 py-0.5">
                          <FlameOutlineIcon className="w-3 h-3 shrink-0" />
                          Trending
                        </span>
                      ) : (
                        <span className="rounded-full px-2 py-0.5 bg-subtle text-muted border border-line">
                          {list.isPublic ? "Public" : "Private"}
                        </span>
                      )}
                      <span className="rounded-full bg-subtle border border-line px-2 py-0.5 text-muted tabular">
                        {totalSpots} {totalSpots === 1 ? "spot" : "spots"}
                      </span>
                      <span className="font-sans text-[11px] font-medium normal-case tracking-normal text-muted">
                        by {list.authorHandle}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-ink">
                      {list.title}
                    </h3>
                    <p className="text-xs text-muted">{list.description}</p>
                  </div>

                  <button
                    type="button"
                    aria-pressed={Boolean(list.upvotedByMe)}
                    onClick={() => onUpvoteList(list.id)}
                    className={`btn-press shrink-0 flex flex-col items-center justify-center w-12 h-12 rounded-xl border text-xs font-extrabold ${
                      list.upvotedByMe
                        ? "bg-accent text-white border-accent"
                        : "bg-mist dark:bg-sheet text-ink border-line-strong hover:border-ink"
                    }`}
                    aria-label={`Upvote ${list.title} (${list.upvotes})`}
                  >
                    <span className="leading-none text-[10px]" aria-hidden="true">▲</span>
                    <span className="tabular">{list.upvotes}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  {visibleAtlas.map((vid) => {
                    const v = venueMap.get(vid);
                    if (!v) return null;
                    return (
                      <button
                        key={vid}
                        type="button"
                        onClick={() => onOpenVenue(v)}
                        title={`${v.name} · ${v.cuisine} · ${v.neighborhood}`}
                        className="group/tag btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="inline-flex h-8 sm:h-7 items-center rounded-full bg-mist dark:bg-sheet border border-line-strong px-2.5 text-[11px] font-medium text-ink group-hover/tag:border-ink">
                          {v.name}
                        </span>
                      </button>
                    );
                  })}
                  {visibleCustom.map((cp) => (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => onOpenCustomPlace?.(cp, list.authorName)}
                      className="group/tag btn-press inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <span className="inline-flex h-8 sm:h-7 items-center rounded-full bg-mist dark:bg-sheet border border-line-strong px-2.5 text-[11px] font-medium text-muted group-hover/tag:border-ink group-hover/tag:text-ink">
                        {cp.name}
                      </span>
                    </button>
                  ))}
                  {overflowCount > 0 && (
                    <span className="inline-flex h-8 sm:h-7 items-center rounded-full bg-subtle border border-line px-2.5 text-[11px] font-semibold text-muted">
                      +{overflowCount} more
                    </span>
                  )}
                </div>

                <div className="pt-2 border-t border-line flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onViewListOnMap(list.venueIds, list.customPlaces, list.title)
                    }
                    className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    View {totalSpots} {totalSpots === 1 ? "Spot" : "Spots"} on Map
                  </button>
                  <button
                    type="button"
                    onClick={() => setWatchTargetId(list.id)}
                    className="btn-press inline-flex items-center justify-center gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-accent/75 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-ink hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span aria-hidden="true">▶</span>
                    <span>Watch</span>
                  </button>
                  {firstBookable &&
                    (firstBookable.resolved.mode === "embedded" &&
                    firstBookable.resolved.embedUrl &&
                    onOpenBookingModal ? (
                      <button
                        type="button"
                        onClick={() => onOpenBookingModal(firstBookable.venue)}
                        aria-label={`Book ${firstBookable.venue.name} from ${list.title}`}
                        className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-accent/70 bg-accent-soft px-3.5 py-1.5 text-xs font-semibold text-accent-ink hover:bg-accent hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="max-w-[165px] truncate">
                          Book {firstBookable.venue.name}
                        </span>
                      </button>
                    ) : firstBookable.resolved.externalUrl &&
                      isSafeHttpUrl(firstBookable.resolved.externalUrl) ? (
                      <a
                        href={firstBookable.resolved.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Book ${firstBookable.venue.name} from ${list.title}`}
                        className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-accent/70 bg-accent-soft px-3.5 py-1.5 text-xs font-semibold text-accent-ink hover:bg-accent hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="max-w-[165px] truncate">
                          Book {firstBookable.venue.name}
                        </span>
                        <span aria-hidden="true" className="ml-1 shrink-0">
                          ↗
                        </span>
                      </a>
                    ) : null)}
                  <details
                    data-passport-menu="true"
                    className="relative ml-auto"
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        e.currentTarget.open = false;
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && e.currentTarget.open) {
                        e.preventDefault();
                        e.stopPropagation();
                        e.currentTarget.open = false;
                        setConfirmDeleteId(null);
                        const summary = e.currentTarget.querySelector("summary");
                        if (summary instanceof HTMLElement) summary.focus();
                      }
                    }}
                  >
                    <summary
                      aria-label={`More actions for ${list.title}`}
                      className="btn-press list-none cursor-pointer inline-flex items-center gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-details-marker]:hidden"
                    >
                      <span aria-hidden="true">•••</span>
                      <span>More</span>
                    </summary>
                    <div className="absolute right-0 mt-1.5 z-30 min-w-[210px] max-w-[calc(100vw-2rem)] rounded-2xl border border-line-strong bg-surface p-1.5 shadow-float space-y-1">
                      {totalSpots >= 2 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            closeDetailsAndRestoreFocus(e.currentTarget.closest("details"));
                            openExportModal(list.id, "itinerary");
                          }}
                          className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] text-left text-xs font-semibold text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Plan Days
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          closeDetailsAndRestoreFocus(e.currentTarget.closest("details"));
                          setBuilderSession({ mode: "fork", list });
                        }}
                        className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] text-left text-xs font-semibold text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        Remix
                      </button>
                      {(isOwned || list.isCollaborator) && onOpenCollabList && (
                        <button
                          type="button"
                          onClick={(e) => {
                            closeDetailsAndRestoreFocus(e.currentTarget.closest("details"));
                            onOpenCollabList(list);
                          }}
                          className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] text-left text-xs font-semibold text-matcha-ink hover:bg-matcha-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Collaborate
                        </button>
                      )}
                      {onHostTableFromList && hasAtlasVenue && (
                        <button
                          type="button"
                          onClick={(e) => {
                            closeDetailsAndRestoreFocus(e.currentTarget.closest("details"));
                            onHostTableFromList(list);
                          }}
                          className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] text-left text-xs font-semibold text-matcha-ink hover:bg-matcha-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Host Table
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            closeDetailsAndRestoreFocus(e.currentTarget.closest("details"));
                            setBuilderSession({ mode: "edit", list });
                          }}
                          className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] text-left text-xs font-semibold text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Edit
                        </button>
                      )}
                      {onShareList &&
                        (list.isPublic ||
                          (list.id.startsWith("list-") &&
                            list.venueIds.length > 0)) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              closeDetailsAndRestoreFocus(e.currentTarget.closest("details"));
                              onShareList(list);
                            }}
                            className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] text-left text-xs font-semibold text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            {list.id.startsWith("list-") ? "Share Link" : "Share"}
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={(e) => {
                          closeDetailsAndRestoreFocus(e.currentTarget.closest("details"));
                          openExportModal(list.id, "export");
                        }}
                        className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] text-left text-xs font-semibold text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        Export to Google Maps
                      </button>
                      {isOwned && (
                        <>
                          {confirmDeleteId === list.id ? (
                            <button
                              type="button"
                              onClick={async (e) => {
                                if (deleteListInFlightRef.current) return;
                                deleteListInFlightRef.current = true;
                                const d = e.currentTarget.closest("details");
                                try {
                                  await onDeleteList?.(list.id);
                                  if (!mountedRef.current) return;
                                  setConfirmDeleteId(null);
                                  if (d) d.open = false;
                                } catch {
                                  if (mountedRef.current) {
                                    setConfirmDeleteId(null);
                                  }
                                } finally {
                                  deleteListInFlightRef.current = false;
                                }
                              }}
                              className="btn-press flex w-full items-center rounded-xl bg-accent px-3 py-2 min-h-[44px] text-left text-xs font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                            >
                              Confirm Delete?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(list.id)}
                              className="btn-press flex w-full items-center rounded-xl px-3 py-2 min-h-[44px] text-left text-xs font-semibold text-muted hover:bg-subtle hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                              Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </details>
                </div>
              </article>
            );
          })}
        </div>
        </div>
      )}
        </>
      )}
      </div>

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
        reviewStatsByVenue={reviewStatsByVenue}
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
  onSetEvents,
  city = "sydney"
}: {
  open: boolean;
  onClose: () => void;
  events: CalendarBusyEvent[];
  onSetEvents: (next: CalendarBusyEvent[]) => void;
  city?: CitySlug;
}) {
  const cityTimeZone = CITY_CONFIGS[city]?.timezone ?? "Australia/Sydney";
  const [icsUrl, setIcsUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const openRef = useRef(open);
  const urlAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      urlAbortRef.current?.abort();
      urlAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) {
      urlAbortRef.current?.abort();
      urlAbortRef.current = null;
      setLoading(false);
    }
  }, [open]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("Please choose an .ics file under 5 MB.");
      inputEl.value = "";
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      if (!mountedRef.current || !openRef.current) return;
      const parsed = parseIcsText(text, city);
      onSetEvents(parsed);
      setStatusMsg(
        `Imported ${parsed.length} busy calendar events from ${file.name}.`
      );
    } catch {
      if (mountedRef.current && openRef.current) {
        setErrorMsg("Could not read .ics file.");
      }
    } finally {
      inputEl.value = "";
    }
  };

  const handleUrlSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!icsUrl.trim()) return;
    urlAbortRef.current?.abort();
    const controller = new AbortController();
    urlAbortRef.current = controller;
    setLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const resp = await fetch("/api/parse-ics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: icsUrl.trim(), city }),
        signal: controller.signal
      });
      if (!mountedRef.current || controller.signal.aborted) return;
      const data = await resp.json();
      if (!mountedRef.current || controller.signal.aborted) return;
      if (!resp.ok) {
        setErrorMsg(data.error || "Could not load .ics calendar URL.");
      } else {
        onSetEvents(data.events || []);
        setStatusMsg(
          `Synced ${(data.events || []).length} events from calendar URL.`
        );
        setIcsUrl("");
      }
    } catch (err) {
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        (err as { name?: string })?.name === "AbortError"
      ) {
        return;
      }
      setErrorMsg("Network error syncing .ics URL.");
    } finally {
      if (mountedRef.current && urlAbortRef.current === controller) {
        urlAbortRef.current = null;
        setLoading(false);
      }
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
    setErrorMsg(null);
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
      dismissDisabled={loading}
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
              disabled={loading}
              onClick={handleClose}
              aria-label="Close"
              className="h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full border border-line-strong bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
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
              <label
                htmlFor="calendar-sync-ics-url"
                className="block text-xs font-semibold text-ink"
              >
                Paste Public / Secret .ics Calendar URL
              </label>
              <div className="flex gap-2">
                <input
                  id="calendar-sync-ics-url"
                  type="url"
                  value={icsUrl}
                  onChange={(e) => setIcsUrl(e.target.value)}
                  placeholder="https://.../calendar.ics"
                  className="flex-1 min-w-0 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] cursor-pointer touch-manipulation rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2 shrink-0"
                >
                  {loading ? "..." : "Sync"}
                </button>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <label className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] cursor-pointer touch-manipulation rounded-full border border-line-strong bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-1">
                Upload .ics File
                <input
                  type="file"
                  accept=".ics,text/calendar"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={addNeuripsPreset}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] cursor-pointer touch-manipulation rounded-full border border-matcha-border bg-matcha-soft px-3.5 py-2 text-xs font-semibold text-matcha-ink hover:border-matcha"
              >
                Load NeurIPS Daytime Schedule
              </button>
              {events.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onSetEvents([]);
                    setErrorMsg(null);
                    setStatusMsg("Cleared synced calendar.");
                  }}
                  className="inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] cursor-pointer touch-manipulation text-xs text-muted underline"
                >
                  Clear ({events.length})
                </button>
              )}
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-closed-soft border border-closed-border px-3 py-2 text-xs font-semibold text-closed-ink"
              >
                {errorMsg}
              </div>
            )}

            {statusMsg && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl bg-matcha-soft border border-matcha-border px-3 py-2 text-xs font-semibold text-matcha-ink"
              >
                {statusMsg}
              </div>
            )}

            {events.length > 0 && (
              <div
                data-modal-scroll="true"
                className="space-y-1.5 max-h-44 overflow-y-auto overscroll-contain touch-pan-y pt-1 [-webkit-overflow-scrolling:touch]"
              >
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
                        timeZone: cityTimeZone,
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

          <div className="shrink-0 border-t border-line bg-surface px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-3 [@media(max-height:500px)]:py-1.5 flex justify-end">
            <button
              type="button"
              disabled={loading}
              onClick={handleClose}
              className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] cursor-pointer touch-manipulation rounded-full border border-line-strong bg-subtle px-4 py-2 text-xs font-semibold text-ink hover:border-ink disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
