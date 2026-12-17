"use client";

import { BrandLogo } from "./BrandLogo";
import React, { useEffect, useMemo, useState } from "react";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { EXPANSION_REGIONS, resolveAreaRequestTarget } from "@/lib/location";
import type { Venue } from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/url-safety";
import { FlameIcon } from "./CuisineIcon";
import { ModalShell } from "./ModalShell";
import { MarketDemand } from "./MarketDemand";
import { pilotEnabled } from "@/lib/pilots";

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
  ...EXPANSION_REGIONS,
  {
    slug: "suburb-request",
    name: "Specific Suburb / Other Area",
    tag: "Request any unmapped suburb, neighbourhood, or city",
    region: "Anywhere",
    lat: 0,
    lng: 0,
    radiusKm: 0,
    aliases: [] as string[]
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
  const tzLabel = useMemo(() => {
    try {
      return (
        new Intl.DateTimeFormat("en-AU", {
          timeZone: cfg.timezone,
          timeZoneName: "short"
        })
          .formatToParts(new Date())
          .find((p) => p.type === "timeZoneName")?.value || "AEST"
      );
    } catch {
      return "AEST";
    }
  }, [cfg.timezone]);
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
                : `Daily 5:00 AM ${tzLabel}`}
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
                      className="min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full bg-accent-soft border border-accent/75 px-2.5 py-1 text-[11px] font-bold text-accent-ink hover:bg-accent hover:text-white transition"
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
          Daily {cfg.name} food trend sync runs automatically every morning at 5:15 AM {tzLabel}.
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
  sharedVotes = false,
  onVoteCity,
  initialRequestArea = null,
  initialRequestSlug = null,
  cityPinCounts
}: {
  open: boolean;
  activeCity?: CitySlug;
  onSwitchCity?: (city: CitySlug) => void;
  onClose: () => void;
  cityVotes: CityVoteSummary;
  sharedVotes?: boolean;
  onVoteCity: (args: {
    citySlug: string;
    spotSuggestion?: string;
    socialUrl?: string;
  }) => Promise<"shared" | "preview">;
  initialRequestArea?: string | null;
  initialRequestSlug?: string | null;
  cityPinCounts?: Partial<Record<CitySlug, number>>;
}) {
  const [selectedCity, setSelectedCity] = useState<string>("brisbane");
  const [spot, setSpot] = useState("");
  const [socialUrl, setSocialUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSavedMsg(null);
    if (initialRequestArea || initialRequestSlug) {
      const target = resolveAreaRequestTarget(
        initialRequestArea || "",
        initialRequestSlug
      );
      setSelectedCity(target.citySlug);
      if (initialRequestArea) {
        setSpot(target.displayLabel);
      }
    } else {
      setSelectedCity("brisbane");
      setSpot("");
    }
  }, [open, initialRequestArea, initialRequestSlug]);

  const handleVote = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSavedMsg(null);
    try {
      const outcome = await onVoteCity({
        citySlug: selectedCity,
        spotSuggestion: spot.trim() || undefined,
        socialUrl: socialUrl.trim() || undefined
      });
      setSpot("");
      setSocialUrl("");
      setSavedMsg(outcome === "shared" ? "Request received." : "Preview only. Nothing was sent. Reloading clears it.");
    } catch (error) {
      setSavedMsg(error instanceof Error && error.message === "Sign in to send your request."
        ? error.message : "Could not confirm your request. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  };

  const selectedEntry = EXPANSION_CITIES.find((c) => c.slug === selectedCity);
  const recentSuburbRequests = cityVotes.nominations["suburb-request"] || [];
  const selectedNominations = cityVotes.nominations[selectedCity] || [];

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      ariaLabel="City Editions"
      layer="modal"
      placement="center"
      backdropClassName="bg-ink/55 dark:bg-black/70 sm:bg-ink/45 sm:dark:bg-black/70 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className="anim-modal-fade relative z-10 flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-mist shadow-float"
        >
          <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
            <div>
              <BrandLogo size="sm" />
              <h2 className="font-display text-lg font-bold text-ink">
                City Editions &amp; Request Missing Areas
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Sydney &amp; Melbourne are live now. Request your suburb, city, or drop a spot lead.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="shrink-0 min-h-[44px] sm:min-h-[36px] cursor-pointer touch-manipulation rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink hover:border-ink"
            >
              Close
            </button>
          </div>

          <div
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6 space-y-4 [-webkit-overflow-scrolling:touch]"
          >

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
                      ? `${cityPinCounts?.[slug] ?? 192} verified pins · Fitzroy, CBD & Collingwood · TikTok & YouTube embeds`
                      : `${cityPinCounts?.[slug] ?? 274} verified pins · RestaurantBench · Daily trend discovery · 14 deals`}
                  </p>
                </div>
                <button
                  type="button"
                  aria-pressed={isViewing}
                  onClick={() => {
                    if (!isViewing) onSwitchCity?.(slug);
                    handleClose();
                  }}
                  className={`min-h-[44px] sm:min-h-[36px] rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    isViewing
                      ? "bg-ink text-ink-fg"
                      : "border border-ink text-ink hover:bg-ink hover:text-white"
                  }`}
                >
                  {isViewing ? "Viewing" : `Switch to ${c.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Request Cities & Suburbs */}
        {pilotEnabled("markets") && <MarketDemand votes={cityVotes} shared={sharedVotes} />}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
            Request Your City or Suburb Next
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
            {EXPANSION_CITIES.map((c) => {
              const votes = cityVotes.counts[c.slug] || 0;
              const isPending = Boolean(cityVotes.pendingCities?.includes(c.slug));
              const active = selectedCity === c.slug;
              return (
                <button
                  key={c.slug}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedCity(c.slug);
                    setSavedMsg(null);
                  }}
                  className={`min-h-[44px] sm:min-h-[36px] rounded-xl border p-2.5 text-left transition ${
                    active
                      ? "border-accent bg-surface shadow-card"
                      : "border-line bg-surface/75 hover:border-ink/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-ink truncate">
                      {c.name}
                    </span>
                    <span className="shrink-0 rounded-full bg-subtle border border-line px-2 py-0.5 text-[10px] font-bold text-ink tabular">
                      {isPending
                        ? "Syncing…"
                        : `${votes} ${votes === 1 ? "req" : "reqs"}`}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-muted mt-0.5 line-clamp-1">
                    {c.tag}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Vote + Area Request Form */}
        <form
          onSubmit={handleVote}
          className="rounded-xl border border-line bg-surface p-3.5 space-y-2.5"
        >
          <div className="text-xs font-bold text-ink">
            Request{" "}
            {selectedEntry?.slug === "suburb-request"
              ? "a suburb or neighbourhood"
              : selectedEntry?.name}{" "}
            &amp; optionally name a spot
          </div>
          <input
            type="text"
            aria-label="Suburb or must-try spot suggestion"
            value={spot}
            onChange={(e) => setSpot(e.target.value)}
            placeholder={
              selectedCity === "suburb-request"
                ? "Suburb, area, or spot (e.g. Parramatta, St Kilda, Cronulla...)"
                : "Optional: suburb or must-try restaurant/bar name"
            }
            className="w-full min-w-0 rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
          />
          <input
            type="url"
            aria-label="Social or Google Maps URL"
            value={socialUrl}
            onChange={(e) => setSocialUrl(e.target.value)}
            placeholder="Optional: TikTok, Instagram Reel, or Google Maps URL (https://...)"
            className="w-full min-w-0 rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
          />
          <div className="flex items-center justify-between gap-2">
            <span
              role={savedMsg ? "status" : undefined}
              aria-live="polite"
              className="text-[11px] text-matcha-ink font-medium"
            >
              {savedMsg || ""}
            </span>
            <button
              type="submit"
              disabled={busy}
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {busy ? "Saving..." : sharedVotes ? "Request Area" : "Preview request"}
            </button>
          </div>
        </form>

        {(selectedNominations.length > 0 || recentSuburbRequests.length > 0) && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
              Recent Area &amp; Spot Requests
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(selectedNominations.length > 0
                ? selectedNominations
                : recentSuburbRequests
              ).map((n, idx) => (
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
      )}
    </ModalShell>
  );
}
