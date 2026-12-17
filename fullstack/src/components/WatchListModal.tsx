"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { track } from "@vercel/analytics";
import type {
  ListCustomPlace,
  SpotVoteChoice,
  TriedEntry,
  UserListItem,
  Venue,
  VenueReviewStats,
  VenueYouTubeVideo
} from "@/lib/types";
import { computeBench } from "@/lib/bench";
import {
  buildNativeInstagramUrl,
  buildTikTokDirectTagUrl,
  buildYouTubeShortsSearchUrl
} from "@/lib/referrals";
import { isSafeEmbedUrl, isSafeHttpUrl } from "@/lib/url-safety";
import { useBottomSheetDrag } from "@/hooks/useBottomSheetDrag";
import { ModalShell } from "./ModalShell";

interface WatchSlide {
  slideKey: string;
  placeName: string;
  neighborhood: string;
  venue?: Venue;
  customPlace?: ListCustomPlace;
  platform: "tiktok" | "instagram" | "youtube" | "card";
  isShort?: boolean;
  embedUrl?: string;
  sourceUrl?: string;
  author?: string;
  caption?: string;
  thumbnailUrl?: string;
  tips?: string;
  tiktokFallbackUrl: string;
  instagramFallbackUrl: string;
  youtubeShortsFallbackUrl: string;
}

const PLATFORM_LABEL: Record<WatchSlide["platform"], string> = {
  tiktok: "TikTok",
  instagram: "IG Reel",
  youtube: "YouTube",
  card: "Spot Card"
};

function getSlidePlatformLabel(slide: WatchSlide): string {
  if (slide.platform === "youtube" && slide.isShort) return "YT Short";
  return PLATFORM_LABEL[slide.platform];
}

export function WatchListModal({
  list,
  venues,
  savedIds,
  triedMap,
  reviewStatsByVenue,
  onToggleSave,
  onToggleTried,
  onClose,
  onOpenVenue,
  onOpenCustomPlace,
  onExportList,
  onShareList,
  onAttachVenueYoutube,
  onVoteSpot,
  onHostTableFromList
}: {
  list: UserListItem | null;
  venues: Venue[];
  savedIds?: Set<string>;
  triedMap?: Record<string, TriedEntry>;
  reviewStatsByVenue?: Record<string, VenueReviewStats>;
  onToggleSave?: (venueId: string) => void;
  onToggleTried?: (venueId: string) => void;
  onClose: () => void;
  onOpenVenue: (v: Venue) => void;
  onOpenCustomPlace?: (place: ListCustomPlace, authorName: string) => void;
  onExportList: (list: UserListItem) => void;
  onShareList?: (list: UserListItem) => void;
  onAttachVenueYoutube?: (venueId: string, videos: VenueYouTubeVideo[]) => void;
  onVoteSpot?: (args: {
    listId: string;
    spotKey: string;
    vote: SpotVoteChoice | null;
    note?: string;
  }) => Promise<void> | void;
  onHostTableFromList?: (list: UserListItem, preferredVenue?: Venue) => void;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [votingChoice, setVotingChoice] = useState<
    SpotVoteChoice | "clear" | null
  >(null);
  const votingRef = useRef(false);
  const fetchedIdsRef = useRef<Set<string>>(new Set());
  const trackedOpenRef = useRef<string | null>(null);
  const trackedPlaysRef = useRef<Set<string>>(new Set());
  const touchStartRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [sheetEl, setSheetEl] = useState<HTMLDivElement | null>(null);
  const [grabberEl, setGrabberEl] = useState<HTMLDivElement | null>(null);
  const handleSheetRef = useCallback((el: HTMLDivElement | null) => {
    cardRef.current = el;
    setSheetEl(el);
  }, []);
  const mountedRef = useRef(true);
  const activeListIdRef = useRef<string | null>(list?.id ?? null);
  useEffect(() => {
    activeListIdRef.current = list?.id ?? null;
  }, [list?.id]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useBottomSheetDrag({
    enabled: Boolean(list) && isMobileViewport,
    sheetRef: cardRef,
    sheetEl,
    scrollRef,
    dragEls: [grabberEl],
    onDismiss: onClose
  });

  const venueMap = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues]
  );

  const slides = useMemo<WatchSlide[]>(() => {
    if (!list) return [];
    const out: WatchSlide[] = [];
    const seenVideoKeys = new Set<string>();
    const coveredVenueIds = new Set<string>();
    const coveredCustomNames = new Set<string>();

    for (const vid of list.attachedVideos ?? []) {
      const key = `${vid.platform}:${vid.externalId}`;
      if (seenVideoKeys.has(key)) continue;
      if (!isSafeEmbedUrl(vid.embedUrl)) continue;
      seenVideoKeys.add(key);

      const matchedVenue = vid.venueId ? venueMap.get(vid.venueId) : undefined;
      if (matchedVenue) coveredVenueIds.add(matchedVenue.id);
      coveredCustomNames.add(vid.placeName.toLowerCase());

      const attIsShort =
        vid.platform === "youtube" &&
        (vid.url.includes("/shorts/") || /#shorts?\b/i.test(vid.caption || ""));

      const defaultCityLabel =
        list.city === "melbourne" ? "Melbourne" : "Sydney";

      out.push({
        slideKey: `att-${key}`,
        placeName: matchedVenue?.name || vid.placeName,
        neighborhood: matchedVenue?.neighborhood || defaultCityLabel,
        venue: matchedVenue,
        platform: vid.platform,
        ...(attIsShort ? { isShort: true } : {}),
        embedUrl: vid.embedUrl,
        sourceUrl: isSafeHttpUrl(vid.url) ? vid.url : undefined,
        author: vid.author,
        caption: vid.caption,
        thumbnailUrl: vid.thumbnailUrl || matchedVenue?.thumbnail,
        tips: matchedVenue?.tips,
        tiktokFallbackUrl:
          matchedVenue?.urls.tiktok_search ||
          buildTikTokDirectTagUrl(vid.placeName),
        instagramFallbackUrl:
          matchedVenue?.urls.instagram_direct ||
          buildNativeInstagramUrl(vid.placeName),
        youtubeShortsFallbackUrl: buildYouTubeShortsSearchUrl(
          matchedVenue?.name || vid.placeName
        )
      });
    }

    for (const vid of list.venueIds) {
      const v = venueMap.get(vid);
      if (!v) continue;

      const venueVideos: Array<{
        platform: "tiktok" | "instagram" | "youtube";
        isShort?: boolean;
        externalId: string;
        embedUrl: string;
        url: string;
        author: string;
        caption: string;
        thumbnailUrl?: string;
      }> = [];

      for (const tt of v.tiktok_videos) {
        venueVideos.push({
          platform: "tiktok",
          externalId: tt.videoId,
          embedUrl: tt.embedUrl,
          url: tt.url,
          author: tt.author,
          caption: tt.caption,
          thumbnailUrl: tt.thumbnailUrl
        });
      }
      for (const ig of v.instagram_reels) {
        venueVideos.push({
          platform: "instagram",
          externalId: ig.shortcode,
          embedUrl: ig.embedUrl,
          url: ig.url,
          author: ig.author,
          caption: ig.caption
        });
      }
      const ytOrdered = [...v.youtube_videos].sort((a, b) => {
        const aShort = Boolean(
          a.isShort || a.url.includes("/shorts/") || /#shorts?\b/i.test(a.title)
        );
        const bShort = Boolean(
          b.isShort || b.url.includes("/shorts/") || /#shorts?\b/i.test(b.title)
        );
        return Number(bShort) - Number(aShort);
      });
      for (const yt of ytOrdered) {
        const ytIsShort = Boolean(
          yt.isShort ||
            yt.url.includes("/shorts/") ||
            /#shorts?\b/i.test(yt.title)
        );
        venueVideos.push({
          platform: "youtube",
          isShort: ytIsShort,
          externalId: yt.videoId,
          embedUrl: yt.embedUrl,
          url: yt.url,
          author: yt.author,
          caption: yt.title,
          thumbnailUrl: yt.thumbnailUrl
        });
      }

      let addedForVenue = 0;
      for (const item of venueVideos) {
        if (addedForVenue >= 1 && coveredVenueIds.has(v.id)) break;
        const key = `${item.platform}:${item.externalId}`;
        if (seenVideoKeys.has(key) || !isSafeEmbedUrl(item.embedUrl)) continue;
        seenVideoKeys.add(key);
        coveredVenueIds.add(v.id);
        addedForVenue += 1;
        out.push({
          slideKey: `v-${v.id}-${key}`,
          placeName: v.name,
          neighborhood: v.neighborhood,
          venue: v,
          platform: item.platform,
          ...(item.isShort ? { isShort: true } : {}),
          embedUrl: item.embedUrl,
          sourceUrl: isSafeHttpUrl(item.url) ? item.url : undefined,
          author: item.author,
          caption: item.caption,
          thumbnailUrl: item.thumbnailUrl || v.thumbnail,
          tips: v.tips,
          tiktokFallbackUrl: v.urls.tiktok_search,
          instagramFallbackUrl: v.urls.instagram_direct,
          youtubeShortsFallbackUrl: buildYouTubeShortsSearchUrl(v.name)
        });
        if (addedForVenue >= 1) break;
      }

      if (!coveredVenueIds.has(v.id)) {
        coveredVenueIds.add(v.id);
        out.push({
          slideKey: `card-${v.id}`,
          placeName: v.name,
          neighborhood: v.neighborhood,
          venue: v,
          platform: "card",
          thumbnailUrl: v.thumbnail,
          tips: v.tips,
          tiktokFallbackUrl: v.urls.tiktok_search,
          instagramFallbackUrl: v.urls.instagram_direct,
          youtubeShortsFallbackUrl: buildYouTubeShortsSearchUrl(v.name)
        });
      }
    }

    for (const cp of list.customPlaces ?? []) {
      if (coveredCustomNames.has(cp.name.toLowerCase())) continue;
      out.push({
        slideKey: `custom-${cp.id}`,
        placeName: cp.name,
        neighborhood:
          cp.neighborhood || (list.city === "melbourne" ? "Melbourne" : "Sydney"),
        customPlace: cp,
        platform: "card",
        sourceUrl: isSafeHttpUrl(cp.sourceUrl) ? cp.sourceUrl : undefined,
        tips: cp.note,
        tiktokFallbackUrl: buildTikTokDirectTagUrl(cp.name),
        instagramFallbackUrl: buildNativeInstagramUrl(cp.name),
        youtubeShortsFallbackUrl: buildYouTubeShortsSearchUrl(cp.name)
      });
    }

    return out;
  }, [list, venueMap]);

  useEffect(() => {
    setActiveIdx(0);
    setExpanded(false);
    setVotingChoice(null);
  }, [list?.id]);

  useEffect(() => {
    setActiveIdx((prev) => Math.min(prev, Math.max(0, slides.length - 1)));
  }, [slides.length]);

  useEffect(() => {
    if (!list) return;
    if (trackedOpenRef.current !== list.id) {
      trackedOpenRef.current = list.id;
      try {
        track("watch_list_open", {
          listId: list.id,
          totalSlides: slides.length,
          videoSlides: slides.filter((s) => s.platform !== "card").length
        });
      } catch {
        // Ignore analytics errors
      }
    }
  }, [list, slides]);

  const venueMapRef = useRef(venueMap);
  const onAttachVenueYoutubeRef = useRef(onAttachVenueYoutube);
  useEffect(() => {
    venueMapRef.current = venueMap;
    onAttachVenueYoutubeRef.current = onAttachVenueYoutube;
  }, [venueMap, onAttachVenueYoutube]);

  const listVenueIdsKey = list?.venueIds.join(",") ?? "";
  const hasAttachHandler = Boolean(onAttachVenueYoutube);

  // Lazy-enrich up to 4 Atlas spots in this list that have no embedded videos yet
  useEffect(() => {
    if (!list || !onAttachVenueYoutubeRef.current) return;
    const missing = list.venueIds
      .map((id) => venueMapRef.current.get(id))
      .filter(
        (v): v is Venue =>
          Boolean(v) &&
          v!.tier !== "hq" &&
          v!.tiktok_videos.length === 0 &&
          v!.instagram_reels.length === 0 &&
          v!.youtube_videos.length === 0 &&
          !fetchedIdsRef.current.has(`${v!.city ?? "sydney"}:${v!.id}`)
      )
      .slice(0, 4);

    if (missing.length === 0) return;
    const controller = new AbortController();

    for (const v of missing) {
      const venueCity = v.city ?? "sydney";
      fetch(
        `/api/venue-media?venueId=${encodeURIComponent(v.id)}&name=${encodeURIComponent(v.name)}&neighborhood=${encodeURIComponent(v.neighborhood)}&city=${encodeURIComponent(venueCity)}`,
        { signal: controller.signal }
      )
        .then(async (r) => {
          if (!r.ok) return;
          const d = (await r.json()) as { videos?: VenueYouTubeVideo[] } | null;
          if (controller.signal.aborted) return;
          fetchedIdsRef.current.add(`${venueCity}:${v.id}`);
          if (d && Array.isArray(d.videos) && d.videos.length > 0) {
            onAttachVenueYoutubeRef.current?.(v.id, d.videos);
          }
        })
        .catch(() => {});
    }

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list?.id, listVenueIdsKey, hasAttachHandler]);

  useEffect(() => {
    if (!list) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("input, textarea, select")) {
        return;
      }
      const myDialog = cardRef.current?.closest<HTMLElement>(
        '[data-modal-shell="true"]'
      );
      if (myDialog) {
        if (
          myDialog.hasAttribute("inert") ||
          myDialog.getAttribute("aria-hidden") === "true"
        ) {
          return;
        }
      }
      if (e.key === "ArrowRight" && slides.length > 1) {
        setActiveIdx((idx) => (idx + 1) % slides.length);
      } else if (e.key === "ArrowLeft" && slides.length > 1) {
        setActiveIdx((idx) => (idx - 1 + slides.length) % slides.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [list, slides.length]);

  const safeIdx = slides.length > 0 ? Math.min(activeIdx, slides.length - 1) : 0;
  const activeSlide = slides[safeIdx] ?? null;

  useEffect(() => {
    if (!list || !activeSlide || activeSlide.platform === "card") return;
    const playKey = `${list.id}:${activeSlide.slideKey}`;
    if (trackedPlaysRef.current.has(playKey)) return;
    trackedPlaysRef.current.add(playKey);
    try {
      track("watch_list_play", {
        listId: list.id,
        platform: activeSlide.platform,
        placeName: activeSlide.placeName
      });
    } catch {
      // Ignore analytics errors
    }
  }, [list, activeSlide]);

  if (!list) return null;

  const playableCount = slides.filter((s) => s.platform !== "card").length;
  const canShare = Boolean(
    onShareList && (list.isPublic || list.id.startsWith("seed-"))
  );

  const stepSlide = (delta: number) => {
    if (slides.length <= 1) return;
    setActiveIdx((idx) => (idx + delta + slides.length) % slides.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches?.[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY, at: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || slides.length <= 1) return;
    const t = e.changedTouches?.[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.at;
    if (dt > 750) return;

    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      stepSlide(dx < 0 ? 1 : -1);
    }
  };

  const handleTouchCancel = () => {
    touchStartRef.current = null;
  };

  const activeVenueId = activeSlide?.venue?.id;
  const activeSpotKey = activeSlide?.venue?.id ?? activeSlide?.customPlace?.id;
  const isOwner =
    Boolean(list.isOwner) ||
    (!list.id.startsWith("seed-") && list.id.startsWith("list-"));
  const canVote = Boolean(onVoteSpot && activeSpotKey && (list.canEdit ?? isOwner));
  const activeVote = activeSpotKey ? list.spotVotes?.[activeSpotKey] : undefined;
  const myVote = activeVote?.myVote;
  const hasVotes = Boolean(
    activeVote &&
      (activeVote.mustGo > 0 || activeVote.maybe > 0 || activeVote.pass > 0)
  );
  const handleCastVote = async (choice: SpotVoteChoice) => {
    if (
      !onVoteSpot ||
      !activeSpotKey ||
      votingRef.current ||
      votingChoice !== null
    ) {
      return;
    }
    votingRef.current = true;
    const targetListId = list.id;
    const clearing = myVote === choice;
    setVotingChoice(clearing ? "clear" : choice);
    try {
      await onVoteSpot({
        listId: targetListId,
        spotKey: activeSpotKey,
        vote: clearing ? null : choice
      });
    } catch {
      // Prevent unhandled rejection; reset voting indicator in finally
    } finally {
      votingRef.current = false;
      if (mountedRef.current && activeListIdRef.current === targetListId) {
        setVotingChoice(null);
      }
    }
  };
  const isSavedActive = Boolean(activeVenueId && savedIds?.has(activeVenueId));
  const isTriedActive = Boolean(activeVenueId && triedMap?.[activeVenueId]);
  const activeDirectionsUrl = activeSlide?.venue
    ? activeSlide.venue.urls.directions_from_here
    : activeSlide?.customPlace
      ? typeof activeSlide.customPlace.lat === "number" &&
        typeof activeSlide.customPlace.lng === "number"
        ? `https://www.google.com/maps/dir/?api=1&destination=${activeSlide.customPlace.lat.toFixed(6)},${activeSlide.customPlace.lng.toFixed(6)}&travelmode=walking`
        : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
            [
              activeSlide.customPlace.name,
              activeSlide.customPlace.address ||
                activeSlide.customPlace.neighborhood ||
                (list.city === "melbourne" ? "Melbourne" : "Sydney")
            ]
              .filter(Boolean)
              .join(" ")
          )}&travelmode=walking`
      : undefined;

  return (
    <ModalShell
      open={Boolean(list)}
      onClose={onClose}
      ariaLabel={`Watch ${list.title}`}
      layer="modal"
      placement="bottom-sheet"
      closeOnEscape
      backdropClassName="bg-ink/55 dark:bg-black/70 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          ref={handleSheetRef}
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className={`anim-modal-fade relative z-10 flex w-full flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-line bg-surface shadow-float ${
            expanded
              ? "h-[96dvh] sm:h-[92dvh] sm:max-w-3xl"
              : "max-h-[92dvh] sm:max-w-2xl"
          }`}
        >
          <div
            ref={setGrabberEl}
            className="sm:hidden flex min-h-[44px] w-full shrink-0 items-center justify-center touch-none cursor-grab active:cursor-grabbing"
          >
            <span className="h-1 w-10 rounded-full bg-line-strong/60" />
          </div>
          <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-1 pb-3 sm:px-6 sm:pt-6">
            <div className="min-w-0">
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
                Watch List Tour · {playableCount} video{playableCount === 1 ? "" : "s"} / {slides.length} spots
              </span>
              <h2 className="font-display text-lg font-bold text-ink mt-0.5 truncate">
                {list.title}
              </h2>
              <p className="text-xs text-muted mt-0.5">
                by {list.authorHandle} · Swipe ← / →, use ← / →, or click spots below
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-pressed={expanded}
                onClick={() => setExpanded((v) => !v)}
                className="btn-press min-h-[44px] sm:min-h-[36px] cursor-pointer touch-manipulation rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-subtle"
              >
                {expanded ? "Compact" : "Full-Screen"}
              </button>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close"
                className="h-11 w-11 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-full border border-line bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95"
              >
                ×
              </button>
            </div>
          </div>

          <div
            ref={scrollRef}
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6 space-y-4 [-webkit-overflow-scrolling:touch]"
          >

        {!activeSlide ? (
          <div className="rounded-xl border border-line bg-subtle p-6 text-center text-xs text-muted">
            No spots found in this list yet.
          </div>
        ) : (
          <div className="space-y-3">
            {/* Active Video / Fallback Spot Card with touch swipe */}
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchCancel}
              className="rounded-2xl border border-line bg-surface text-ink overflow-hidden touch-pan-y"
            >
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-line text-xs">
                <div className="min-w-0 flex items-center gap-2">
                  <span className="rounded-full bg-accent px-2 py-0.5 font-mono text-[10px] font-bold text-white shrink-0">
                    {safeIdx + 1}/{slides.length}
                  </span>
                  <strong className="truncate">{activeSlide.placeName}</strong>
                  <span className="text-muted hidden sm:inline">
                    · {activeSlide.neighborhood}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="rounded-full border border-line bg-subtle px-2 py-0.5 font-mono text-[10px]">
                    {getSlidePlatformLabel(activeSlide)}
                  </span>
                  {slides.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveIdx(
                            (idx) => (idx - 1 + slides.length) % slides.length
                          )
                        }
                        aria-label="Previous spot"
                        className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-line bg-subtle px-2 py-1 text-[11px] font-bold hover:border-ink"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveIdx((idx) => (idx + 1) % slides.length)
                        }
                        aria-label="Next spot"
                        className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-line bg-subtle px-2 py-1 text-[11px] font-bold hover:border-ink"
                      >
                        →
                      </button>
                    </>
                  )}
                </div>
              </div>

              {activeSlide.platform !== "card" &&
              activeSlide.embedUrl &&
              isSafeEmbedUrl(activeSlide.embedUrl) ? (
                <div className="p-3 bg-stone-950 flex flex-col items-center">
                  <div
                    className={
                      activeSlide.platform === "youtube" && !activeSlide.isShort
                        ? "w-full aspect-video rounded-xl overflow-hidden bg-black"
                        : activeSlide.platform === "youtube"
                          ? "w-full max-w-[300px] aspect-[9/16] max-h-[480px] rounded-xl overflow-hidden bg-black"
                          : "w-full max-w-[330px] h-[420px] rounded-xl overflow-hidden bg-black"
                    }
                  >
                    <iframe
                      key={activeSlide.slideKey}
                      src={activeSlide.embedUrl}
                      title={`${activeSlide.placeName} ${getSlidePlatformLabel(activeSlide)}`}
                      className="w-full h-full border-0"
                      sandbox="allow-scripts allow-same-origin allow-presentation"
                      loading="lazy"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allow="encrypted-media; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                  {(activeSlide.author || activeSlide.caption) && (
                    <div className="w-full mt-2.5 text-[11px] text-white/80 flex items-center justify-between gap-2 flex-wrap">
                      <span className="truncate">
                        {activeSlide.author ? `${activeSlide.author} · ` : ""}
                        {activeSlide.caption}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    {activeSlide.thumbnailUrl && (
                      <img
                        src={activeSlide.thumbnailUrl}
                        alt={activeSlide.placeName}
                        className="w-full sm:w-44 h-32 object-cover rounded-xl border border-line shrink-0"
                      />
                    )}
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeSlide.venue && (
                          <span className="rounded-full bg-subtle px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-ink">
                            Bench {computeBench(activeSlide.venue, reviewStatsByVenue?.[activeSlide.venue.id]).grade} ·{" "}
                            {computeBench(activeSlide.venue, reviewStatsByVenue?.[activeSlide.venue.id]).score}/100
                          </span>
                        )}
                        <span className="text-[11px] text-muted">
                          {activeSlide.neighborhood}
                        </span>
                      </div>
                      <p className="text-xs text-ink leading-relaxed">
                        {activeSlide.tips ||
                          "No embedded video clipped yet — jump straight to TikTok or Instagram clips for this spot."}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <a
                          href={activeSlide.youtubeShortsFallbackUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-press inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                        >
                          YouTube Shorts ↗
                        </a>
                        <a
                          href={activeSlide.tiktokFallbackUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-press inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] rounded-xl border border-line bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                        >
                          Watch on TikTok ↗
                        </a>
                        <a
                          href={activeSlide.instagramFallbackUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-press inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] rounded-xl border border-line bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                        >
                          Open Instagram ↗
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Reels Action Rail */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-subtle/70 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {slides.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepSlide(-1)}
                      className="btn-press inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      ← Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => stepSlide(1)}
                      className="btn-press inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      → Next
                    </button>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeVenueId && onToggleSave && (
                  <button
                    type="button"
                    aria-pressed={isSavedActive}
                    onClick={() => onToggleSave(activeVenueId)}
                    className={`btn-press inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      isSavedActive
                        ? "border-accent bg-accent text-white"
                        : "border-line bg-surface text-ink hover:border-ink"
                    }`}
                  >
                    {isSavedActive ? "♥ Saved" : "♥ Save"}
                  </button>
                )}
                {activeVenueId && onToggleTried && (
                  <button
                    type="button"
                    aria-pressed={isTriedActive}
                    onClick={() => onToggleTried(activeVenueId)}
                    className={`btn-press inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      isTriedActive
                        ? "border-matcha bg-matcha text-white"
                        : "border-line bg-surface text-ink hover:border-ink"
                    }`}
                  >
                    {isTriedActive ? "✓ Tried" : "✓ Mark Tried"}
                  </button>
                )}
                {activeDirectionsUrl && (
                  <a
                    href={activeDirectionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-press inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                  >
                    ↗ Walk
                  </a>
                )}
              </div>
            </div>

            {/* In-Feed Group Consensus & Voting */}
            {(canVote || hasVotes) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-subtle/60 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono text-[10px] font-bold uppercase text-muted">
                    Group Consensus
                  </span>
                  {hasVotes && activeVote ? (
                    <span className="rounded-full border border-matcha-border bg-matcha-soft px-2 py-0.5 font-mono text-[10.5px] font-bold text-matcha-ink">
                      {activeVote.score >= 0
                        ? `+${activeVote.score}`
                        : activeVote.score}{" "}
                      pts · {activeVote.mustGo} Must-Go
                    </span>
                  ) : (
                    <span className="text-muted">No votes on this stop yet</span>
                  )}
                </div>
                {canVote && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "must_go", label: "Must-Go", activeClass: "border-matcha bg-matcha text-white" },
                        { id: "maybe", label: "Maybe", activeClass: "border-honey-border bg-honey-soft text-honey-ink" },
                        { id: "pass", label: "Pass", activeClass: "border-closed bg-closed text-white" }
                      ] as const
                    ).map((opt) => {
                      const isActive = myVote === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={isActive}
                          disabled={votingChoice !== null}
                          onClick={() => handleCastVote(opt.id)}
                          className={`btn-press inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                            isActive
                              ? opt.activeClass
                              : "border-line bg-surface text-ink hover:border-ink"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {activeSlide.sourceUrl && (
                  <a
                    href={activeSlide.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-press inline-flex items-center min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                  >
                    Open in {getSlidePlatformLabel(activeSlide)} ↗
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (activeSlide.venue) {
                      onClose();
                      onOpenVenue(activeSlide.venue);
                    } else if (activeSlide.customPlace && onOpenCustomPlace) {
                      onClose();
                      onOpenCustomPlace(
                        activeSlide.customPlace,
                        list.authorName
                      );
                    }
                  }}
                  className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                >
                  Inspect Spot
                </button>
                {onHostTableFromList && activeSlide.venue && (
                  <button
                    type="button"
                    onClick={() => {
                      const chosenVenue = activeSlide.venue;
                      onClose();
                      onHostTableFromList(list, chosenVenue);
                    }}
                    className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-matcha-border bg-matcha-soft px-3 py-1.5 text-xs font-semibold text-matcha-ink hover:bg-matcha hover:text-white"
                  >
                    Host Here
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canShare && (
                  <button
                    type="button"
                    onClick={() => onShareList?.(list)}
                    className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                  >
                    Share List
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onExportList(list);
                  }}
                  className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ink-2"
                >
                  Export to Google Maps
                </button>
              </div>
            </div>

            {/* Playlist Strip */}
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-bold uppercase text-muted">
                Playlist ({slides.length} stops)
              </div>
              <div
                data-no-sheet-drag="true"
                className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1 no-scrollbar"
              >
                {slides.map((s, idx) => {
                  const active = idx === safeIdx;
                  return (
                    <button
                      key={s.slideKey}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setActiveIdx(idx)}
                      className={`btn-press min-h-[44px] sm:min-h-[36px] shrink-0 rounded-xl border px-3 py-2 text-left transition min-w-[140px] max-w-[190px] ${
                        active
                          ? "border-accent bg-accent-soft text-accent-ink"
                          : "border-line bg-subtle text-ink hover:border-ink"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono font-bold uppercase">
                        <span>#{idx + 1}</span>
                        <span>{getSlidePlatformLabel(s)}</span>
                      </div>
                      <div className="text-xs font-bold truncate mt-0.5">
                        {s.placeName}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
          </div>
        </div>
      )}
    </ModalShell>
  );
}
