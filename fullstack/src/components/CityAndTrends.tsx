"use client";

import React, { useState } from "react";
import type { Venue } from "@/lib/types";
import { FlameIcon } from "./CuisineIcon";

export interface TrendingDiscoveryItem {
  id: string;
  city: string;
  source: "reddit" | "youtube" | "tiktok" | "x";
  title: string;
  url: string;
  author: string;
  score: number;
  snippet: string;
  matchedVenueId?: string;
  publishedAt: string;
  discoveredAt: number;
}

export interface CronRunSummary {
  jobName: string;
  status: "ok" | "skipped" | "error";
  refreshedCount: number;
  closedDetected: string[];
  message: string;
  ranAt: number;
}

export interface CityVoteSummary {
  counts: Record<string, number>;
  nominations: Record<
    string,
    Array<{ spot: string; socialUrl?: string; createdAt: number }>
  >;
}

export const EXPANSION_CITIES = [
  {
    slug: "melbourne",
    name: "Melbourne",
    tag: "Laneway Coffee & Wine Bars",
    region: "Australia"
  },
  {
    slug: "tokyo",
    name: "Tokyo",
    tag: "Ramen, Kissaten & Izakayas",
    region: "Japan"
  },
  {
    slug: "sf",
    name: "San Francisco",
    tag: "Mission Tacos, Bakeries & Sourdough",
    region: "USA"
  },
  {
    slug: "london",
    name: "London",
    tag: "Soho, Borough & East End",
    region: "UK"
  },
  {
    slug: "nyc",
    name: "New York",
    tag: "Slices, Omakase & Late-Night",
    region: "USA"
  }
] as const;

function formatRelativeTime(ts: number): string {
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}

export function FreshSydneyFeed({
  trends,
  cronRuns,
  venues,
  onOpenVenue
}: {
  trends: TrendingDiscoveryItem[];
  cronRuns: CronRunSummary[];
  venues: Venue[];
  onOpenVenue: (v: Venue) => void;
}) {
  const latestTrendRun = cronRuns.find(
    (r) => r.jobName === "daily-sydney-trend-discovery"
  );
  const latestAuditRun = cronRuns.find(
    (r) => r.jobName === "daily-google-places-open-audit"
  );

  const venueById = new Map(venues.map((v) => [v.id, v]));

  if (trends.length === 0 && !latestTrendRun && !latestAuditRun) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-line bg-white p-4 sm:p-5 shadow-card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[11px] font-bold text-orange-900">
            <FlameIcon className="w-3 h-3 text-flame" />
            Daily Auto-Discovery
          </span>
          <h2 className="text-base sm:text-lg font-bold text-ink">
            Fresh Sydney Food Buzz
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
          {latestTrendRun && (
            <span className="rounded-full bg-paper border border-line px-2.5 py-0.5 font-medium">
              Trend sync: {formatRelativeTime(latestTrendRun.ranAt)} (
              {latestTrendRun.refreshedCount} posts)
            </span>
          )}
          {latestAuditRun && (
            <span
              className={`rounded-full border px-2.5 py-0.5 font-medium ${
                latestAuditRun.status === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-paper border-line text-muted"
              }`}
            >
              Open-status cron:{" "}
              {latestAuditRun.status === "ok"
                ? `Verified ${latestAuditRun.refreshedCount} spots`
                : "Daily 5:00 AM AEDT"}
            </span>
          )}
        </div>
      </div>

      {trends.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {trends.slice(0, 6).map((item) => {
            const matched = item.matchedVenueId
              ? venueById.get(item.matchedVenueId)
              : undefined;
            return (
              <article
                key={item.id}
                className="rounded-xl border border-line/90 bg-paper/45 p-3.5 flex flex-col justify-between gap-2.5 hover:border-ink/40 transition"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
                    <span className="truncate">{item.author}</span>
                    {item.score > 0 && (
                      <span className="shrink-0 rounded-full bg-white border border-line px-2 py-0.5 text-ink">
                        ▲ {item.score}
                      </span>
                    )}
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-xs sm:text-sm font-bold text-ink hover:text-rose-maple leading-snug line-clamp-2"
                  >
                    {item.title}
                  </a>
                  <p className="text-[11px] text-muted line-clamp-2 leading-relaxed">
                    {item.snippet}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {matched ? (
                    <button
                      type="button"
                      onClick={() => onOpenVenue(matched)}
                      className="rounded-full bg-rose-soft border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-900 hover:bg-rose-100"
                    >
                      Open {matched.name}
                    </button>
                  ) : (
                    <span className="text-[10px] font-medium text-muted">
                      Live daily index · Sydney
                    </span>
                  )}
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold text-ink underline hover:text-rose-maple"
                  >
                    Read thread
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted">
          Daily Sydney food trend sync runs automatically every morning at 5:15 AM AEDT.
        </p>
      )}
    </section>
  );
}

export function CitySwitcherModal({
  open,
  onClose,
  cityVotes,
  onVoteCity
}: {
  open: boolean;
  onClose: () => void;
  cityVotes: CityVoteSummary;
  onVoteCity: (args: {
    citySlug: string;
    spotSuggestion?: string;
    socialUrl?: string;
  }) => Promise<void>;
}) {
  const [selectedCity, setSelectedCity] = useState<string>("melbourne");
  const [spot, setSpot] = useState("");
  const [socialUrl, setSocialUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleVote = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSavedMsg(null);
    try {
      await onVoteCity({
        citySlug: selectedCity,
        spotSuggestion: spot.trim() || undefined,
        socialUrl: socialUrl.trim() || undefined
      });
      setSpot("");
      setSocialUrl("");
      setSavedMsg("Vote & nomination recorded in Convex!");
    } catch {
      setSavedMsg("Saved locally. Sign in or try again to sync.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-line bg-paper p-5 sm:p-6 shadow-sheet space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="font-script text-2xl text-rose-maple">
              wheresgood.food
            </span>
            <h2 className="text-lg font-bold text-ink">
              City Editions &amp; Multi-City Rollout
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Sydney is live with 112 verified pins. Vote on which city launches next or drop a spot lead.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink hover:border-ink"
          >
            Close
          </button>
        </div>

        {/* Live City */}
        <div className="rounded-xl border-2 border-rose-maple bg-white p-3.5 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-ink">
                Sydney · NeurIPS 2026
              </span>
              <span className="rounded-full bg-emerald-100 text-emerald-900 px-2 py-0.5 text-[10px] font-bold">
                LIVE NOW
              </span>
            </div>
            <p className="text-[11px] text-muted mt-0.5">
              112 verified spots · RestaurantBench · Daily trend discovery · 14 deals
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white"
          >
            Viewing
          </button>
        </div>

        {/* Upcoming Cities */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
            Vote for Next City Edition
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EXPANSION_CITIES.map((c) => {
              const votes = cityVotes.counts[c.slug] || 0;
              const active = selectedCity === c.slug;
              return (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => {
                    setSelectedCity(c.slug);
                    setSavedMsg(null);
                  }}
                  className={`rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-ink bg-white shadow-card"
                      : "border-line bg-white/70 hover:border-ink/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-ink">{c.name}</span>
                    <span className="rounded-full bg-paper border border-line px-2 py-0.5 text-[10px] font-bold text-ink">
                      {votes} {votes === 1 ? "vote" : "votes"}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted mt-0.5">{c.tag}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Vote + Nominate Form */}
        <form
          onSubmit={handleVote}
          className="rounded-xl border border-line bg-white p-3.5 space-y-2.5"
        >
          <div className="text-xs font-bold text-ink">
            Upvote{" "}
            {EXPANSION_CITIES.find((c) => c.slug === selectedCity)?.name} &amp;
            optionally nominate a spot
          </div>
          <input
            type="text"
            value={spot}
            onChange={(e) => setSpot(e.target.value)}
            placeholder="Optional: must-try restaurant or bar name"
            className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
          />
          <input
            type="url"
            value={socialUrl}
            onChange={(e) => setSocialUrl(e.target.value)}
            placeholder="Optional: TikTok, Instagram Reel, or Google Maps URL (https://...)"
            className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-emerald-800 font-medium">
              {savedMsg || ""}
            </span>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-rose-maple px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              {busy ? "Saving..." : "Cast Vote"}
            </button>
          </div>
        </form>

        {(cityVotes.nominations[selectedCity] || []).length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
              Recent Community Spot Leads
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(cityVotes.nominations[selectedCity] || []).map((n, idx) => (
                <span
                  key={`${n.spot}-${idx}`}
                  className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-ink"
                >
                  {n.spot}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
