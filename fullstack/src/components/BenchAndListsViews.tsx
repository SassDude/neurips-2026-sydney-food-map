"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  ListAttachedVideo,
  ListCustomPlace,
  ListExportFormat,
  ListExportLogEntry,
  TriedEntry,
  UserListItem,
  Venue,
  VenueYouTubeVideo
} from "@/lib/types";
import { computeBench } from "@/lib/bench";
import { parseIcsText, type CalendarBusyEvent } from "@/lib/ics";
import { isSafeHttpUrl } from "@/lib/url-safety";
import { CuisineIcon, StarIcon } from "./CuisineIcon";
import { ListBuilder } from "./ListBuilder";
import { ListExportModal } from "./ListExportModal";
import { WatchListModal } from "./WatchListModal";

export function BenchView({
  cityName = "Sydney",
  venues,
  triedMap,
  onOpenVenue,
  onToggleTried,
  onHostTable
}: {
  cityName?: string;
  venues: Venue[];
  triedMap: Record<string, TriedEntry>;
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
      .map((v) => ({ venue: v, bench: computeBench(v) }))
      .sort((a, b) => b.bench.score - a.bench.score);
  }, [venues]);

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
          Scores every open {cityName} venue on 5 transparent telemetry signals:{" "}
          <strong>Community Recs (30)</strong> +{" "}
          <strong>Google Rating × Volume (30)</strong> +{" "}
          <strong>Online Sentiment (20)</strong> +{" "}
          <strong>30d Buzz &amp; Videos (10)</strong> +{" "}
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
  exportHistory,
  sharedListId,
  autoWatchSharedList,
  onDismissSharedList,
  onCreateList,
  onUpdateList,
  onDeleteList,
  onUpvoteList,
  onTrackListExport,
  onShareList,
  onAttachVenueYoutube,
  onToggleSave,
  onToggleTried,
  onOpenVenue,
  onOpenCustomPlace,
  onHostTable,
  onViewListOnMap,
  userDisplayName,
  calendarEvents = [],
  onOpenCalendarSync,
  onOpenCollabList,
  pendingJoinInvite,
  onAcceptJoinInvite,
  onDismissJoinInvite,
  externalEditList,
  onConsumeExternalEdit
}: {
  cityName?: string;
  venues: Venue[];
  savedIds: Set<string>;
  triedMap: Record<string, TriedEntry>;
  lists: UserListItem[];
  exportHistory: ListExportLogEntry[];
  sharedListId?: string | null;
  autoWatchSharedList?: boolean;
  onDismissSharedList?: () => void;
  onCreateList: (list: {
    title: string;
    description: string;
    venueIds: string[];
    customPlaces: ListCustomPlace[];
    attachedVideos: ListAttachedVideo[];
    isPublic: boolean;
    collaborative: boolean;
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
  onAttachVenueYoutube?: (
    venueId: string,
    videos: VenueYouTubeVideo[]
  ) => void;
  onToggleSave?: (venueId: string) => void;
  onToggleTried?: (venueId: string) => void;
  onOpenVenue: (v: Venue) => void;
  onOpenCustomPlace?: (place: ListCustomPlace, authorName: string) => void;
  onHostTable?: (v: Venue) => void;
  onViewListOnMap: (
    venueIds: string[],
    customPlaces?: ListCustomPlace[]
  ) => void;
  userDisplayName: string;
  calendarEvents?: CalendarBusyEvent[];
  onOpenCalendarSync?: () => void;
  onOpenCollabList?: (list: UserListItem) => void;
  pendingJoinInvite?: { listId: string; inviteCode: string } | null;
  onAcceptJoinInvite?: () => Promise<void> | void;
  onDismissJoinInvite?: () => void;
  externalEditList?: UserListItem | null;
  onConsumeExternalEdit?: () => void;
}) {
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

  const venueMap = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues]
  );
  const physicalCount = venues.filter(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  ).length;
  const triedEntries = Object.values(triedMap);

  const savedAdHocList = useMemo<UserListItem | null>(() => {
    if (savedIds.size === 0) return null;
    const savedLogs = exportHistory.filter(
      (e) => e.listId === "saved-want-to-try"
    );
    return {
      id: "saved-want-to-try",
      title: "Saved Want-to-Try",
      description: "Your saved Sydney spots from wheresgood.food.",
      authorName: userDisplayName || "Sydney Diner",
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
  }, [savedIds, userDisplayName, exportHistory]);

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

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <div className="font-mono text-[10.5px] font-bold uppercase text-matcha">
            Your Tried Passport
          </div>
          <div className="font-display tabular mt-1 text-2xl font-bold text-ink">
            {triedEntries.length}{" "}
            <span className="text-sm font-normal text-muted">
              / {physicalCount} spots
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            Check off every {cityName} restaurant you visit and rate it 1–5 stars.
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-2">
          <div>
            <div className="font-mono text-[10.5px] font-bold uppercase text-ink">
              Saved Want-to-Try
            </div>
            <div className="font-display tabular mt-1 text-2xl font-bold text-ink">
              {savedIds.size}
            </div>
            <p className="mt-1 text-xs text-muted">
              Syncs across devices automatically when signed in via Convex.
            </p>
          </div>
          {savedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWatchTargetId("saved-want-to-try")}
                className="btn-press rounded-xl border border-accent/30 bg-accent-soft px-3 py-1.5 text-[11px] font-semibold text-accent-ink hover:border-accent"
              >
                ▶ Watch Saved
              </button>
              {savedIds.size >= 2 && (
                <button
                  type="button"
                  onClick={() => openExportModal("saved-want-to-try", "itinerary")}
                  className="btn-press rounded-xl border border-line bg-subtle px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                >
                  Plan Days
                </button>
              )}
              <button
                type="button"
                onClick={() => openExportModal("saved-want-to-try", "export")}
                className="btn-press rounded-xl border border-line bg-subtle px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
              >
                Export Saved to Google Maps
              </button>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-2">
          <div>
            <div className="font-mono text-[10.5px] font-bold uppercase text-ink">
              Publish a Custom List
            </div>
            <p className="mt-1 text-xs text-muted">
              Import from Google Maps, TikTok, Instagram, YouTube Shorts, CSV, or add new spots.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setBuilderSession((prev) => (prev ? null : { mode: "create" }))
            }
            className="btn-press rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
          >
            {builderSession ? "Close List Builder" : "+ Create New List"}
          </button>
        </div>
      </div>

      {builderSession && (
        <ListBuilder
          venues={venues}
          savedIds={savedIds}
          triedMap={triedMap}
          userDisplayName={userDisplayName}
          mode={builderSession.mode}
          initialList={builderSession.list ?? null}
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
          <h3 className="font-display text-sm font-bold text-ink">
            Places You&apos;ve Tried ({triedEntries.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {triedEntries.map((entry) => {
              const v = venueMap.get(entry.venueId);
              if (!v) return null;
              return (
                <article
                  key={entry.venueId}
                  onClick={() => onOpenVenue(v)}
                  className="hover-lift rounded-2xl border border-matcha-border bg-[#FAFDFB] p-4 shadow-card cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-matcha-ink">✓ {v.name}</span>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 font-bold text-honey-ink tabular">
                      <StarIcon className="w-3 h-3 text-honey" />
                      {entry.rating}/5
                    </span>
                  </div>
                  <div className="text-[11px] text-muted">
                    {v.cuisine} · {v.neighborhood} · Tried {entry.triedAtLabel}
                  </div>
                  {entry.note && (
                    <p className="text-xs text-ink">&ldquo;{entry.note}&rdquo;</p>
                  )}
                </article>
              );
            })}
          </div>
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
                  {onShareList && list.isPublic && (
                    <button
                      type="button"
                      onClick={() => onShareList(list)}
                      className="btn-press rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      Share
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

      <ListExportModal
        list={exportTarget}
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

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
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/45 p-0 sm:p-4 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Sync Calendar"
    >
      <div
        className="anim-arc-in w-full sm:max-w-lg max-h-[88%] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-line bg-surface p-6 shadow-float space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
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
            className="h-8 w-8 rounded-full border border-line text-ink hover:bg-subtle"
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
              className="flex-1 rounded-xl border border-line bg-subtle px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={loading}
              className="btn-press rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white"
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
      </div>
    </div>
  );
}
