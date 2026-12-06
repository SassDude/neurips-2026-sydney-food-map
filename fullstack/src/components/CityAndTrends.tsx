"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import type { Venue } from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/url-safety";
import { FlameIcon } from "./CuisineIcon";

export interface TrendingDiscoveryItem {
  id: string;
  city: string;
  source: "reddit" | "youtube" | "tiktok" | "x" | "editorial";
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
  ranAt: number;
}

export interface CityVoteSummary {
  counts: Record<string, number>;
  pendingCities?: string[];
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
  city = "sydney",
  trends,
  cronRuns,
  venues,
  onOpenVenue
}: {
  city?: CitySlug;
  trends: TrendingDiscoveryItem[];
  cronRuns: CronRunSummary[];
  venues: Venue[];
  onOpenVenue: (v: Venue) => void;
}) {
  const cfg = CITY_CONFIGS[city];
  const trendJobName =
    city === "melbourne"
      ? "daily-melbourne-trend-discovery"
      : "daily-sydney-trend-discovery";
  const auditJobName =
    city === "melbourne"
      ? "daily-melbourne-places-open-audit"
      : "daily-google-places-open-audit";
  const latestTrendRun =
    cronRuns.find((r) => r.jobName === trendJobName) ||
    cronRuns.find((r) => r.jobName === "daily-sydney-trend-discovery");
  const latestAuditRun =
    cronRuns.find((r) => r.jobName === auditJobName) ||
    cronRuns.find((r) => r.jobName === "daily-google-places-open-audit");
  const latestMultiRun = cronRuns.find(
    (r) => r.jobName === "daily-multi-platform-sync"
  );

  const venueById = new Map(venues.map((v) => [v.id, v]));

  if (trends.length === 0 && !latestTrendRun && !latestAuditRun && !latestMultiRun) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-rush-soft border border-rush-border px-2.5 py-0.5 text-[11px] font-bold text-rush-ink">
            <FlameIcon className="w-3 h-3 text-rush" />
            Daily Auto-Discovery
          </span>
          <h2 className="font-display text-base sm:text-lg font-bold text-ink">
            Fresh {cfg.name} Food Buzz
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
          {latestTrendRun && (
            <span className="rounded-full bg-subtle border border-line px-2.5 py-0.5 font-medium">
              Trend sync: {formatRelativeTime(latestTrendRun.ranAt)} (
              {latestTrendRun.refreshedCount} posts)
            </span>
          )}
          {latestAuditRun && (
            <span
              className={`rounded-full border px-2.5 py-0.5 font-medium ${
                latestAuditRun.status === "ok"
                  ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                  : "bg-subtle border-line text-muted"
              }`}
            >
              Open-status cron:{" "}
              {latestAuditRun.status === "ok"
                ? `Verified ${latestAuditRun.refreshedCount} spots`
                : "Daily 5:00 AM AEDT"}
            </span>
          )}
          {latestMultiRun && latestMultiRun.status === "ok" && (
            <span className="rounded-full bg-matcha-soft border border-matcha-border text-matcha-ink px-2.5 py-0.5 font-medium">
              Platforms synced: {latestMultiRun.refreshedCount} records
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
                className="rounded-xl border border-line bg-subtle p-3.5 flex flex-col justify-between gap-2.5 hover:border-line-strong transition"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
                    <span className="truncate">{item.author}</span>
                    {item.score > 0 && (
                      <span className="shrink-0 rounded-full bg-surface border border-line px-2 py-0.5 text-ink">
                        ▲ {item.score}
                      </span>
                    )}
                  </div>
                  {isSafeHttpUrl(item.url) ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-xs sm:text-sm font-bold text-ink hover:text-accent leading-snug line-clamp-2"
                    >
                      {item.title}
                    </a>
                  ) : (
                    <span className="block text-xs sm:text-sm font-bold text-ink leading-snug line-clamp-2">
                      {item.title}
                    </span>
                  )}
                  <p className="text-[11px] text-muted line-clamp-2 leading-relaxed">
                    {item.snippet}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {matched ? (
                    <button
                      type="button"
                      onClick={() => onOpenVenue(matched)}
                      className="rounded-full bg-accent-soft border border-accent/25 px-2.5 py-1 text-[11px] font-bold text-accent-ink hover:bg-accent hover:text-white transition"
                    >
                      Open {matched.name}
                    </button>
                  ) : (
                    <span className="text-[10px] font-medium text-muted">
                      Live daily index · {cfg.name}
                    </span>
                  )}
                  {isSafeHttpUrl(item.url) && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-ink underline hover:text-accent"
                    >
                      Read thread
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted">
          Daily {cfg.name} food trend sync runs automatically every morning at 5:15 AM AEDT.
        </p>
      )}
    </section>
  );
}

export const FreshCityFeed = FreshSydneyFeed;

export function CitySwitcherModal({
  open,
  activeCity = "sydney",
  onSwitchCity,
  onClose,
  cityVotes,
  onVoteCity
}: {
  open: boolean;
  activeCity?: CitySlug;
  onSwitchCity?: (city: CitySlug) => void;
  onClose: () => void;
  cityVotes: CityVoteSummary;
  onVoteCity: (args: {
    citySlug: string;
    spotSuggestion?: string;
    socialUrl?: string;
  }) => Promise<void>;
}) {
  const [selectedCity, setSelectedCity] = useState<string>("tokyo");
  const [spot, setSpot] = useState("");
  const [socialUrl, setSocialUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const pointerDownOnBackdropRef = useRef(false);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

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

  const modalNode = (
    <div
      className="fixed inset-0 z-[70] flex justify-center overflow-y-auto overscroll-contain bg-ink/55 sm:bg-ink/45 p-4 sm:backdrop-blur-[3px]"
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
      aria-label="City Editions"
    >
      <div
        className="anim-modal-fade my-auto w-full max-w-lg rounded-2xl border border-line bg-mist p-5 sm:p-6 shadow-float space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="font-display text-lg font-bold text-ink">
              wheresgood<span className="text-accent">.food</span>
            </span>
            <h2 className="font-display text-lg font-bold text-ink">
              City Editions &amp; Multi-City Rollout
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Sydney &amp; Melbourne are live now. Vote on which city launches next or drop a spot lead.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 min-h-[36px] rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
          >
            Close
          </button>
        </div>

        {/* Live Cities */}
        <div className="space-y-2">
          {(["sydney", "melbourne"] as CitySlug[]).map((slug) => {
            const c = CITY_CONFIGS[slug];
            const isViewing = activeCity === slug;
            return (
              <div
                key={slug}
                className={`rounded-xl border-2 p-3.5 flex items-center justify-between gap-3 bg-surface ${
                  isViewing ? "border-accent" : "border-line"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-ink">
                      {c.badgeLabel}
                    </span>
                    <span className="rounded-full bg-matcha-soft border border-matcha-border text-matcha-ink px-2 py-0.5 text-[10px] font-bold">
                      LIVE NOW
                    </span>
                  </div>
                  <p className="text-[11px] text-muted mt-0.5">
                    {slug === "melbourne"
                      ? "191 verified pins · Fitzroy, CBD & Collingwood · TikTok & YouTube embeds"
                      : "156 verified pins · RestaurantBench · Daily trend discovery · 14 deals"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!isViewing) onSwitchCity?.(slug);
                    onClose();
                  }}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    isViewing
                      ? "bg-ink text-white"
                      : "border border-ink text-ink hover:bg-ink hover:text-white"
                  }`}
                >
                  {isViewing ? "Viewing" : `Switch to ${c.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Upcoming Cities */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
            Vote for Next City Edition
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EXPANSION_CITIES.filter((c) => c.slug !== "melbourne").map((c) => {
              const votes = cityVotes.counts[c.slug] || 0;
              const isPending = Boolean(cityVotes.pendingCities?.includes(c.slug));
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
                      ? "border-ink bg-surface shadow-card"
                      : "border-line bg-surface/75 hover:border-ink/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-ink">{c.name}</span>
                    <span className="rounded-full bg-subtle border border-line px-2 py-0.5 text-[10px] font-bold text-ink">
                      {isPending
                        ? "Syncing…"
                        : `${votes} ${votes === 1 ? "vote" : "votes"}`}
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
          className="rounded-xl border border-line bg-surface p-3.5 space-y-2.5"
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
            className="w-full min-w-0 rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
          />
          <input
            type="url"
            value={socialUrl}
            onChange={(e) => setSocialUrl(e.target.value)}
            placeholder="Optional: TikTok, Instagram Reel, or Google Maps URL (https://...)"
            className="w-full min-w-0 rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-matcha-ink font-medium">
              {savedMsg || ""}
            </span>
            <button
              type="submit"
              disabled={busy}
              className="btn-press rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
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
                  className="rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink"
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

  return createPortal(modalNode, document.body);
}
