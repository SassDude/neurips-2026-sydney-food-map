"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TriedEntry, UserListItem, Venue } from "@/lib/types";
import { computeBench } from "@/lib/bench";
import { parseIcsText, type CalendarBusyEvent } from "@/lib/ics";
import { isSafeHttpUrl } from "@/lib/url-safety";
import { CuisineIcon, StarIcon } from "./CuisineIcon";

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
  onCreateList,
  onUpvoteList,
  onOpenVenue,
  onHostTable,
  onViewListOnMap,
  userDisplayName
}: {
  cityName?: string;
  venues: Venue[];
  savedIds: Set<string>;
  triedMap: Record<string, TriedEntry>;
  lists: UserListItem[];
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
  userDisplayName: string;
}) {
  const [showBuilder, setShowBuilder] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [pickSearch, setPickSearch] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);

  const venueMap = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues]
  );
  const physicalCount = venues.filter(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  ).length;
  const triedEntries = Object.values(triedMap);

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

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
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

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-2">
          <div>
            <div className="font-mono text-[10.5px] font-bold uppercase text-ink">
              Publish a Custom List
            </div>
            <p className="mt-1 text-xs text-muted">
              Share your public list for upvotes or keep it private.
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
