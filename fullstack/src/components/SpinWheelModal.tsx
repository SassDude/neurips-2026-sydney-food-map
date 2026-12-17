"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ModalShell } from "./ModalShell";
import type { CitySlug } from "@/lib/cities";
import { computeBench } from "@/lib/bench";
import { getCityOpenStatus } from "@/lib/hours";
import { haversineKm } from "@/lib/location";
import { isSafeHttpUrl } from "@/lib/url-safety";
import {
  buildNearbyWheelEntries,
  cleanWheelLabel,
  computeSpinTarget,
  encodeWheelShareParam,
  formatSpinCode,
  getSliceIndexAtPointer,
  sliceColorAt,
  type SpinWheelEntry,
  type SpinWheelMode,
  type SpinWheelMood
} from "@/lib/spin-wheel";
import type { UserListItem, Venue, VenueReviewStats } from "@/lib/types";

export interface SpinWheelModalProps {
  open: boolean;
  city: CitySlug;
  cityName: string;
  hubShort: string;
  venues: Venue[];
  userLocation: { lat: number; lng: number } | null;
  distanceOrigin: { lat: number; lng: number };
  liveAreaLabel?: string | null;
  locating?: boolean;
  savedIds: Set<string>;
  lists: UserListItem[];
  reviewStatsByVenue: Record<string, VenueReviewStats>;
  initialMode?: SpinWheelMode;
  initialRadiusKm?: number | null;
  initialSharedEntries?: Array<{
    label: string;
    addedBy?: string;
    venueId?: string;
  }> | null;
  spinDurationMs?: number;
  nowDate?: Date;
  onLocateMe: () => void;
  onRequestArea: (areaLabel?: string) => void;
  onOpenVenue: (venue: Venue) => void;
  onHostTable: (venue: Venue) => void;
  onRecordIntent?: (venueId: string, intentType: "roulette" | "directions") => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

const RADIUS_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: 1, label: "1 km" },
  { value: 2, label: "2 km" },
  { value: 5, label: "5 km" },
  { value: 10, label: "10 km" },
  { value: null, label: "All" }
];

const MOOD_CHIPS: Array<{ id: SpinWheelMood; label: string }> = [
  { id: "all", label: "All" },
  { id: "open_close", label: "Open Now" },
  { id: "coffee", label: "Coffee" },
  { id: "lunch", label: "Lunch" },
  { id: "dinner", label: "Dinner" },
  { id: "deal", label: "50% Deals" },
  { id: "saved", label: "Saved" }
];

function polarToCartesian(
  cx: number,
  cy: number,
  r: number,
  angleFromTopDeg: number
): { x: number; y: number } {
  const rad = ((angleFromTopDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad)
  };
}

function buildWedgePath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

function playPegTick(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new Ctor();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(760, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(280, ctx.currentTime + 0.03);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.04);
  } catch {
    // Ignore audio context restrictions
  }
}

function playWinChime(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new Ctor();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = ctx.currentTime + idx * 0.075;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.08, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.25);
    });
  } catch {
    // Ignore audio errors
  }
}

export function SpinWheelModal({
  open,
  city,
  cityName,
  hubShort,
  venues,
  userLocation,
  distanceOrigin,
  liveAreaLabel,
  locating = false,
  savedIds,
  lists,
  reviewStatsByVenue,
  initialMode = "nearby",
  initialRadiusKm = 5,
  initialSharedEntries = null,
  spinDurationMs,
  nowDate,
  onLocateMe,
  onRequestArea,
  onOpenVenue,
  onHostTable,
  onRecordIntent,
  onToast,
  onClose
}: SpinWheelModalProps) {
  const [mode, setMode] = useState<SpinWheelMode>(initialMode);
  const [radiusKm, setRadiusKm] = useState<number | null>(initialRadiusKm);
  const [mood, setMood] = useState<SpinWheelMood>("all");
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [dealsOnly, setDealsOnly] = useState(false);
  const [shuffleOffset, setShuffleOffset] = useState(0);
  const [excludedVenueIds, setExcludedVenueIds] = useState<Set<string>>(
    () => new Set()
  );

  const [friendsEntries, setFriendsEntries] = useState<SpinWheelEntry[]>([]);
  const [friendName, setFriendName] = useState("");
  const [choiceQuery, setChoiceQuery] = useState("");
  const [selectedListId, setSelectedListId] = useState("");

  const [rotationDeg, setRotationDeg] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [winner, setWinner] = useState<{
    entry: SpinWheelEntry;
    code: string;
  } | null>(null);
  const [history, setHistory] = useState<
    Array<{ id: string; label: string; addedBy?: string; code: string }>
  >([]);

  const animFrameRef = useRef<number | null>(null);
  const wheelGroupRef = useRef<SVGGElement | null>(null);
  const pointerRef = useRef<HTMLDivElement | null>(null);
  const pointerTickActiveRef = useRef(false);
  const spinRunSeqRef = useRef(0);
  const spinningRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastSliceSoundRef = useRef<number>(-1);
  const rotationRef = useRef(0);
  const nearbyTabRef = useRef<HTMLButtonElement | null>(null);
  const friendsTabRef = useRef<HTMLButtonElement | null>(null);
  const venuesRef = useRef(venues);
  const soundEnabledRef = useRef(soundEnabled);
  const nowDateRef = useRef(nowDate);

  const setPointerTickVisual = useCallback((active: boolean) => {
    if (pointerTickActiveRef.current === active && pointerRef.current) return;
    pointerTickActiveRef.current = active;
    const el = pointerRef.current;
    if (!el) return;
    el.classList.toggle("-rotate-12", active);
    el.classList.toggle("scale-105", active);
    el.classList.toggle("rotate-0", !active);
  }, []);

  useEffect(() => {
    venuesRef.current = venues;
  }, [venues]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    nowDateRef.current = nowDate;
  }, [nowDate]);

  const handleModeTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (spinning) return;
    let nextMode: SpinWheelMode | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      nextMode = mode === "nearby" ? "friends" : "nearby";
    } else if (e.key === "Home") {
      nextMode = "nearby";
    } else if (e.key === "End") {
      nextMode = "friends";
    }
    if (!nextMode) return;
    e.preventDefault();
    setMode(nextMode);
    setWinner(null);
    if (nextMode === "nearby") {
      nearbyTabRef.current?.focus();
    } else {
      friendsTabRef.current?.focus();
    }
  };

  useEffect(() => {
    rotationRef.current = rotationDeg;
  }, [rotationDeg]);

  useEffect(() => {
    spinRunSeqRef.current += 1;
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (!open) {
      spinningRef.current = false;
      setSpinning(false);
      setPointerTickVisual(false);
      return;
    }
    spinningRef.current = false;
    setSpinning(false);
    setPointerTickVisual(false);
    setMode(initialMode);
    if (initialRadiusKm !== undefined) {
      setRadiusKm(initialRadiusKm);
    }
    setWinner(null);
    if (initialSharedEntries && initialSharedEntries.length > 0) {
      setMode("friends");
      setFriendsEntries(
        initialSharedEntries.slice(0, 16).map((item, idx) => {
          const pal = sliceColorAt(idx);
          const matchedV = item.venueId
            ? venuesRef.current.find((v) => v.id === item.venueId)
            : undefined;
          return {
            id: `shared-${idx}-${(nowDateRef.current ?? new Date()).getTime()}`,
            label: item.label,
            addedBy: item.addedBy,
            venueId: matchedV?.id || item.venueId,
            neighborhood: matchedV?.neighborhood,
            cuisine: matchedV?.cuisine,
            color: pal.bg,
            textColor: pal.text
          };
        })
      );
    }
    return () => {
      spinRunSeqRef.current += 1;
      spinningRef.current = false;
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [open, city, initialMode, initialRadiusKm, initialSharedEntries, setPointerTickVisual]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const venueById = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues]
  );

  const nearbyResult = useMemo(
    () =>
      buildNearbyWheelEntries({
        venues,
        origin: distanceOrigin,
        radiusKm,
        openNowOnly,
        dealsOnly,
        mood,
        savedIds,
        maxSlices: 8,
        excludeIds: excludedVenueIds,
        shuffleOffset,
        benchScoreFn: (v) => computeBench(v, reviewStatsByVenue[v.id]).score,
        nowDate
      }),
    [
      venues,
      distanceOrigin,
      radiusKm,
      openNowOnly,
      dealsOnly,
      mood,
      savedIds,
      excludedVenueIds,
      shuffleOffset,
      reviewStatsByVenue,
      nowDate
    ]
  );

  const activeEntries = useMemo(
    () => (mode === "nearby" ? nearbyResult.entries : friendsEntries),
    [mode, nearbyResult.entries, friendsEntries]
  );

  const autocompleteMatches = useMemo(() => {
    const q = choiceQuery.trim().toLowerCase();
    if (!q) return [];
    return venues
      .filter((v) => v.tier !== "hq" && v.business_status !== "CLOSED_PERMANENTLY")
      .filter((v) =>
        `${v.name} ${v.neighborhood} ${v.cuisine}`.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [venues, choiceQuery]);

  const recolorFriends = (items: SpinWheelEntry[]): SpinWheelEntry[] =>
    items.map((item, idx) => {
      const pal = sliceColorAt(idx);
      return { ...item, color: pal.bg, textColor: pal.text };
    });

  const addCustomOrVenueChoice = useCallback(
    (rawText: string, matchedVenue?: Venue) => {
      if (spinning) return;
      if (friendsEntries.length >= 16) {
        onToast("Wheel supports up to 16 slices.");
        return;
      }
      const cleanName = cleanWheelLabel(
        matchedVenue ? matchedVenue.name : rawText,
        60
      );
      if (!cleanName) return;
      const cleanFriend = cleanWheelLabel(friendName, 24) || undefined;
      const distKm = matchedVenue
        ? Number(
            haversineKm(
              distanceOrigin.lat,
              distanceOrigin.lng,
              matchedVenue.lat,
              matchedVenue.lng
            ).toFixed(2)
          )
        : undefined;

      const entry: SpinWheelEntry = {
        id: `fr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: cleanName,
        addedBy: cleanFriend,
        venueId: matchedVenue?.id,
        neighborhood: matchedVenue?.neighborhood,
        cuisine: matchedVenue?.cuisine,
        distKm,
        color: "#63233D",
        textColor: "#FFFFFF"
      };

      setFriendsEntries((prev) => recolorFriends([...prev, entry]));
      setChoiceQuery("");
      setWinner(null);
      if (mode !== "friends") {
        setMode("friends");
      }
    },
    [spinning, friendsEntries.length, friendName, distanceOrigin, mode, onToast]
  );

  const handleFillNearbyIntoFriends = () => {
    const { entries } = buildNearbyWheelEntries({
      venues,
      origin: distanceOrigin,
      radiusKm: radiusKm ?? 5,
      openNowOnly,
      dealsOnly,
      mood,
      savedIds,
      maxSlices: 6,
      benchScoreFn: (v) => computeBench(v, reviewStatsByVenue[v.id]).score,
      nowDate
    });
    if (entries.length === 0) {
      onToast(
        `No spots found within ${radiusKm ?? 5} km of this location yet.`
      );
      return;
    }
    setFriendsEntries((prev) => {
      const existingLabels = new Set(prev.map((e) => e.label.toLowerCase()));
      const merged = [
        ...prev,
        ...entries.filter((e) => !existingLabels.has(e.label.toLowerCase()))
      ].slice(0, 16);
      return recolorFriends(merged);
    });
    setMode("friends");
    setWinner(null);
  };

  const handleLoadList = (listId: string) => {
    setSelectedListId(listId);
    if (!listId) return;
    const list = lists.find((l) => l.id === listId);
    if (!list) return;
    const items: SpinWheelEntry[] = [];
    for (const vid of list.venueIds) {
      const v = venueById.get(vid);
      if (v && items.length < 16) {
        items.push({
          id: `lst-${v.id}`,
          label: v.name,
          venueId: v.id,
          neighborhood: v.neighborhood,
          cuisine: v.cuisine,
          addedBy: list.authorHandle,
          distKm: Number(
            haversineKm(
              distanceOrigin.lat,
              distanceOrigin.lng,
              v.lat,
              v.lng
            ).toFixed(2)
          ),
          color: "#63233D",
          textColor: "#FFFFFF"
        });
      }
    }
    for (const cp of list.customPlaces || []) {
      if (items.length >= 16) break;
      items.push({
        id: `lst-cp-${cp.id}`,
        label: cleanWheelLabel(cp.name, 60),
        neighborhood: cp.neighborhood,
        addedBy: list.authorHandle,
        color: "#63233D",
        textColor: "#FFFFFF"
      });
    }
    if (items.length === 0) {
      onToast("That list has no spots yet.");
      return;
    }
    setFriendsEntries(recolorFriends(items));
    setMode("friends");
    setWinner(null);
    onToast(`Loaded ${items.length} spots from "${list.title}"`);
  };

  const handleRemoveEntry = (entry: SpinWheelEntry) => {
    if (spinning) return;
    if (mode === "nearby" && entry.venueId) {
      setExcludedVenueIds((prev) => {
        const next = new Set(prev);
        next.add(entry.venueId!);
        return next;
      });
    } else {
      setFriendsEntries((prev) =>
        recolorFriends(prev.filter((e) => e.id !== entry.id))
      );
    }
    if (winner?.entry.id === entry.id) {
      setWinner(null);
    }
  };

  const triggerSpin = () => {
    if (spinningRef.current || spinning || activeEntries.length === 0) return;

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    spinRunSeqRef.current += 1;
    const runSeq = spinRunSeqRef.current;

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const currentRot = rotationRef.current;
    const { winnerIndex, nextRotationDeg } = computeSpinTarget({
      currentRotationDeg: currentRot,
      sliceCount: activeEntries.length,
      extraTurns: prefersReduced ? 0 : undefined
    });
    const chosen = activeEntries[winnerIndex] || activeEntries[0];

    const duration =
      typeof spinDurationMs === "number"
        ? Math.max(0, spinDurationMs)
        : prefersReduced
          ? 0
          : 3600;

    spinningRef.current = true;
    setSpinning(true);
    setWinner(null);
    lastSliceSoundRef.current = -1;

    const finishSpin = (finalDeg: number) => {
      if (spinRunSeqRef.current !== runSeq) {
        spinningRef.current = false;
        return;
      }
      rotationRef.current = finalDeg;
      if (wheelGroupRef.current) {
        wheelGroupRef.current.style.transform = `rotate(${finalDeg.toFixed(2)}deg)`;
      }
      setRotationDeg(finalDeg);
      spinningRef.current = false;
      setSpinning(false);
      setPointerTickVisual(false);
      const resolvedIdx = getSliceIndexAtPointer(
        finalDeg,
        activeEntries.length
      );
      const finalEntry = activeEntries[resolvedIdx] || chosen;
      const code = formatSpinCode(finalEntry.label, Date.now());
      setWinner({ entry: finalEntry, code });
      setHistory((prev) =>
        [
          {
            id: `${finalEntry.id}-${Date.now()}`,
            label: finalEntry.label,
            addedBy: finalEntry.addedBy,
            code
          },
          ...prev
        ].slice(0, 6)
      );
      if (finalEntry.venueId) {
        onRecordIntent?.(finalEntry.venueId, "roulette");
      }
      if (soundEnabledRef.current && duration > 40) {
        playWinChime(audioCtxRef);
      }
    };

    try {
      if (duration <= 20 || typeof requestAnimationFrame !== "function") {
        finishSpin(nextRotationDeg);
        return;
      }

      const startTime = performance.now();
      const delta = nextRotationDeg - currentRot;

      const step = (nowTs: number) => {
        if (spinRunSeqRef.current !== runSeq) {
          animFrameRef.current = null;
          spinningRef.current = false;
          return;
        }
        const elapsed = nowTs - startTime;
        const t = Math.max(0, Math.min(1, elapsed / duration));
        // Quartic ease-out for crisp deceleration
        const eased = 1 - Math.pow(1 - t, 4);
        const cur = currentRot + delta * eased;
        rotationRef.current = cur;
        if (wheelGroupRef.current) {
          wheelGroupRef.current.style.transform = `rotate(${cur.toFixed(2)}deg)`;
        }

        const curSlice = getSliceIndexAtPointer(cur, activeEntries.length);
        if (curSlice !== lastSliceSoundRef.current) {
          lastSliceSoundRef.current = curSlice;
          setPointerTickVisual(true);
          if (soundEnabledRef.current) playPegTick(audioCtxRef);
        } else {
          setPointerTickVisual(false);
        }

        if (t < 1) {
          if (spinRunSeqRef.current === runSeq) {
            animFrameRef.current = requestAnimationFrame(step);
          }
        } else {
          animFrameRef.current = null;
          finishSpin(nextRotationDeg);
        }
      };

      animFrameRef.current = requestAnimationFrame(step);
    } catch {
      spinningRef.current = false;
      setSpinning(false);
    }
  };

  const handleShareWheel = async () => {
    if (activeEntries.length === 0 || typeof window === "undefined") return;
    const token = encodeWheelShareParam({
      mode,
      city,
      radiusKm,
      entries: activeEntries.map((e) => ({
        label: e.label,
        addedBy: e.addedBy,
        venueId: e.venueId
      }))
    });
    const basePath = city === "melbourne" ? "/melbourne" : "/";
    const url = `${window.location.origin}${basePath}?wheel=${token}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: winner
            ? `Spin Winner: ${winner.entry.label} (${winner.code}) | wheresgood.food`
            : `Spin our ${cityName} food wheel | wheresgood.food`,
          text: winner
            ? `The wheel picked ${winner.entry.label}${winner.entry.addedBy ? ` (by ${winner.entry.addedBy})` : ""}!`
            : `Spin our ${activeEntries.length}-spot food wheel on wheresgood.food`,
          url
        });
        onToast("Shared food wheel!");
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      onToast("Copied shareable wheel link!");
    } catch {
      onToast("Ready to share from address bar.");
    }
  };

  const winnerVenue = winner?.entry.venueId
    ? venueById.get(winner.entry.venueId)
    : undefined;
  const winnerOpen = winnerVenue ? getCityOpenStatus(winnerVenue, nowDate) : null;
  const winnerBench = winnerVenue
    ? computeBench(winnerVenue, reviewStatsByVenue[winnerVenue.id])
    : null;
  const sliceCount = activeEntries.length;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      ariaLabel="Food Spin Wheel"
      layer="modal"
      placement="center"
      backdropClassName="bg-ink/55 dark:bg-black/75 sm:bg-ink/45 sm:dark:bg-black/75 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          style={maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined}
          className="anim-modal-fade relative z-10 flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-line bg-mist shadow-float"
        >
          <div
            data-modal-scroll="true"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 [@media(max-height:500px)]:p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 [-webkit-overflow-scrolling:touch]"
          >
        {/* Header */}
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-accent-ink">
                  Interactive Wheel
                </span>
                {userLocation && (
                  <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
                    📍 {liveAreaLabel || "Live GPS"}
                  </span>
                )}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-ink mt-1">
                Spin the {cityName} Food Wheel
              </h2>
            </div>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close food wheel"
              className="btn-press min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[36px] [@media(pointer:fine)]:sm:min-w-[36px] shrink-0 inline-flex items-center justify-center rounded-full border border-line-strong bg-surface text-base font-bold text-ink hover:border-ink cursor-pointer touch-manipulation"
            >
              ×
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="tablist"
              aria-label="Wheel mode"
              className="inline-flex rounded-full border border-line-strong bg-surface p-0.5"
            >
              <button
                ref={nearbyTabRef}
                id="wheel-tab-nearby"
                type="button"
                role="tab"
                disabled={spinning}
                aria-selected={mode === "nearby"}
                aria-controls="wheel-tabpanel"
                tabIndex={mode === "nearby" ? 0 : -1}
                onKeyDown={handleModeTabKeyDown}
                onClick={() => {
                  setMode("nearby");
                  setWinner(null);
                }}
                className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-full px-3 py-1 text-xs font-bold disabled:opacity-45 ${
                  mode === "nearby"
                    ? "bg-ink text-ink-fg"
                    : "text-muted hover:text-ink"
                }`}
              >
                {radiusKm ? `Within ${radiusKm} km` : `All ${cityName}`}
              </button>
              <button
                ref={friendsTabRef}
                id="wheel-tab-friends"
                type="button"
                role="tab"
                disabled={spinning}
                aria-selected={mode === "friends"}
                aria-controls="wheel-tabpanel"
                tabIndex={mode === "friends" ? 0 : -1}
                onKeyDown={handleModeTabKeyDown}
                onClick={() => {
                  setMode("friends");
                  setWinner(null);
                }}
                className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-full px-3 py-1 text-xs font-bold disabled:opacity-45 ${
                  mode === "friends"
                    ? "bg-accent text-white"
                    : "text-muted hover:text-ink"
                }`}
              >
                Friends&apos; Choices ({friendsEntries.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              aria-pressed={soundEnabled}
              aria-label="Wheel sound effects"
              title={soundEnabled ? "Sound on" : "Sound muted"}
              className="btn-press min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[36px] [@media(pointer:fine)]:sm:min-w-[36px] inline-flex items-center justify-center rounded-full border border-line-strong bg-surface text-xs text-ink hover:border-ink"
            >
              {soundEnabled ? "🔊" : "🔇"}
            </button>

            {activeEntries.length > 0 && (
              <button
                type="button"
                onClick={handleShareWheel}
                className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                Share Wheel
              </button>
            )}
          </div>
        </div>

        {/* Main 2-column Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: SVG Wheel + Primary Spin CTA */}
          <div className="lg:col-span-6 flex flex-col items-center gap-3.5 rounded-2xl border border-line bg-surface p-3 sm:p-4 shadow-card">
            <div className="relative w-full max-w-[280px] aspect-square sm:max-w-[330px] flex items-center justify-center select-none">
              {/* Top Pointer */}
              <div
                ref={pointerRef}
                aria-hidden="true"
                className="absolute -top-2 left-1/2 -translate-x-1/2 z-20 transition-transform duration-75 rotate-0"
              >
                <svg width="28" height="32" viewBox="0 0 28 32" fill="none">
                  <path
                    d="M14 31L3 9C1.8 6.5 3.6 3.5 6.4 3.5H21.6C24.4 3.5 26.2 6.5 25 9L14 31Z"
                    fill="#63233D"
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                  />
                  <circle cx="14" cy="10" r="3" fill="#FFFFFF" />
                </svg>
              </div>

              {sliceCount === 0 ? (
                <div className="w-full max-w-[260px] aspect-square sm:max-w-[300px] rounded-full border-2 border-dashed border-line-strong bg-subtle flex flex-col items-center justify-center p-6 text-center gap-2">
                  <span className="font-display text-sm font-bold text-ink">
                    {mode === "nearby"
                      ? `No verified spots within ${radiusKm ?? 5} km`
                      : "Add 2+ choices to spin"}
                  </span>
                  <p className="text-xs text-muted">
                    {mode === "nearby"
                      ? "Widen the radius, request your area, or switch to Friends' Choices."
                      : "You and your friends can add Atlas spots or type any takeaway / cuisine below."}
                  </p>
                </div>
              ) : (
                <svg
                  viewBox="0 0 360 360"
                  className="w-full h-full drop-shadow-md"
                  role="img"
                  aria-label={`Spin wheel with ${sliceCount} options`}
                >
                  {/* Outer Rim */}
                  <circle
                    cx="180"
                    cy="180"
                    r="168"
                    fill="#1C1917"
                    stroke="#A89F96"
                    strokeWidth="2"
                  />

                  <g
                    ref={wheelGroupRef}
                    style={{
                      transformOrigin: "180px 180px",
                      transform: `rotate(${rotationDeg.toFixed(2)}deg)`
                    }}
                  >
                    {activeEntries.map((entry, idx) => {
                      const sliceAngle = 360 / sliceCount;
                      const startDeg = idx * sliceAngle;
                      const endDeg = (idx + 1) * sliceAngle;
                      const midDeg = (startDeg + endDeg) / 2;
                      const maxChars = sliceCount > 10 ? 13 : sliceCount > 6 ? 16 : 19;
                      const shortLabel =
                        entry.label.length > maxChars
                          ? `${entry.label.slice(0, maxChars - 1)}…`
                          : entry.label;
                      const pegPos = polarToCartesian(180, 180, 162, startDeg);

                      return (
                        <g key={entry.id}>
                          {sliceCount === 1 ? (
                            <circle cx="180" cy="180" r="158" fill={entry.color} />
                          ) : (
                            <path
                              d={buildWedgePath(180, 180, 158, startDeg, endDeg)}
                              fill={entry.color}
                              stroke="#FFFFFF"
                              strokeOpacity="0.65"
                              strokeWidth="1.5"
                            />
                          )}
                          <text
                            x={sliceCount === 1 ? 180 : 180 + 144}
                            y={sliceCount === 1 ? 115 : 184}
                            fill={entry.textColor}
                            fontSize={sliceCount > 10 ? "10.5" : "11.5"}
                            fontWeight="700"
                            textAnchor={sliceCount === 1 ? "middle" : "end"}
                            transform={
                              sliceCount === 1
                                ? undefined
                                : `rotate(${midDeg - 90} 180 180)`
                            }
                          >
                            {shortLabel}
                          </text>
                          <circle
                            cx={pegPos.x}
                            cy={pegPos.y}
                            r="3"
                            fill="#FFFFFF"
                            opacity="0.9"
                          />
                        </g>
                      );
                    })}
                  </g>

                  {/* Center Hub */}
                  <circle
                    cx="180"
                    cy="180"
                    r="34"
                    fill="rgb(var(--wg-surface))"
                    stroke="rgb(var(--wg-line-strong))"
                    strokeWidth="4"
                  />
                </svg>
              )}

              {sliceCount > 0 && (
                <button
                  type="button"
                  onClick={triggerSpin}
                  disabled={spinning}
                  aria-label="Spin center button"
                  className="btn-press absolute z-10 h-14 w-14 rounded-full bg-accent text-white font-display text-xs font-bold tracking-wide shadow-pill hover:bg-accent-hover disabled:opacity-70 flex items-center justify-center"
                >
                  {spinning ? "•••" : "SPIN"}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              <button
                type="button"
                onClick={triggerSpin}
                disabled={spinning || sliceCount === 0}
                className="btn-press min-h-[44px] sm:min-h-[34px] flex-1 min-w-[160px] rounded-full bg-accent px-5 py-2.5 text-sm font-bold text-white shadow-pill hover:bg-accent-hover disabled:opacity-45"
              >
                {spinning ? "Spinning…" : "Spin the Wheel!"}
              </button>

              {mode === "nearby" && nearbyResult.totalMatching > 8 && (
                <button
                  type="button"
                  disabled={spinning}
                  onClick={() => {
                    setShuffleOffset((n) => n + 8);
                    setWinner(null);
                  }}
                  className="btn-press min-h-[44px] sm:min-h-[34px] rounded-full border border-line-strong bg-subtle px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink disabled:opacity-45"
                >
                  Shuffle ({nearbyResult.totalMatching})
                </button>
              )}
            </div>

            {/* Winner Reveal Card */}
            <div aria-live="polite" className="w-full">
            {winner && (
              <div className="anim-modal-fade w-full rounded-2xl border-2 border-accent bg-accent-soft/45 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-accent px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        WINNER · #{winner.code}
                      </span>
                      {winner.entry.addedBy && (
                        <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10.5px] font-bold text-ink">
                          Picked by {winner.entry.addedBy}
                        </span>
                      )}
                      {winnerBench && (
                        <span className="rounded-full bg-surface border border-line px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                          {winnerBench.score} · {winnerBench.grade}
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-bold text-ink mt-1 truncate">
                      {winner.entry.label}
                    </h3>
                    {winnerVenue ? (
                      <p className="text-[11.5px] text-muted">
                        {winnerVenue.cuisine} · {winnerVenue.neighborhood} ·{" "}
                        {winner.entry.distKm !== undefined
                          ? `${winner.entry.distKm} km away`
                          : `${winnerVenue.walk_min}m from ${hubShort}`}
                        {winnerOpen ? (
                          <span
                            className={
                              winnerOpen.isOpenNow
                                ? " font-semibold text-matcha-ink"
                                : ""
                            }
                          >
                            {" "}
                            · {winnerOpen.label}
                          </span>
                        ) : null}
                      </p>
                    ) : (
                      <p className="text-[11.5px] text-muted">
                        Custom group choice — ready to eat!
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {winnerVenue ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenVenue(winnerVenue);
                        }}
                        className="btn-press min-h-[44px] sm:min-h-[34px] inline-flex items-center rounded-full bg-ink px-3 py-1.5 text-[11px] font-bold text-ink-fg"
                      >
                        Inspect Spot
                      </button>
                      {isSafeHttpUrl(winnerVenue.urls.directions_from_here) && (
                        <a
                          href={winnerVenue.urls.directions_from_here}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            onRecordIntent?.(winnerVenue.id, "directions")
                          }
                          className="btn-press min-h-[44px] sm:min-h-[34px] inline-flex items-center rounded-full border border-matcha-border bg-matcha-soft px-3 py-1.5 text-[11px] font-bold text-matcha-ink"
                        >
                          Directions
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onHostTable(winnerVenue);
                        }}
                        className="btn-press min-h-[44px] sm:min-h-[34px] inline-flex items-center rounded-full border border-line-strong bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                      >
                        + Host Table
                      </button>
                    </>
                  ) : (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        `${winner.entry.label} ${liveAreaLabel || cityName}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-press min-h-[44px] sm:min-h-[34px] inline-flex items-center rounded-full bg-ink px-3 py-1.5 text-[11px] font-bold text-ink-fg"
                    >
                      Search Google Maps ↗
                    </a>
                  )}
                  {activeEntries.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveEntry(winner.entry)}
                      className="btn-press min-h-[44px] sm:min-h-[34px] inline-flex items-center rounded-full border border-closed-border bg-closed-soft px-3 py-1.5 text-[11px] font-bold text-closed-ink"
                    >
                      Eliminate Pick
                    </button>
                  )}
                </div>
              </div>
            )}
            </div>
          </div>

          {/* Right: Controls, Radius, Friends' Choices Input & Active Slices */}
          <div className="lg:col-span-6 space-y-3.5">
            <div
              id="wheel-tabpanel"
              role="tabpanel"
              aria-labelledby={mode === "nearby" ? "wheel-tab-nearby" : "wheel-tab-friends"}
            >
            {mode === "nearby" ? (
              <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-card space-y-3">
                {/* Radius & Live Location Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase text-muted">
                      Search Radius
                    </div>
                    <div className="text-xs font-bold text-ink">
                      {userLocation
                        ? `Near ${liveAreaLabel || "your live location"}`
                        : `Centered on ${cityName} ${hubShort}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLocateMe}
                    disabled={locating}
                    className={`btn-press min-h-[44px] sm:min-h-[34px] rounded-full border px-3 py-1 text-[11px] font-bold ${
                      userLocation
                        ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                        : "bg-accent-soft border-accent/30 text-accent-ink"
                    }`}
                  >
                    {locating
                      ? "Locating…"
                      : userLocation
                        ? "📍 Live GPS On"
                        : "📍 Use Live Location"}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {RADIUS_OPTIONS.map((opt) => {
                    const active = radiusKm === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        disabled={spinning}
                        aria-pressed={active}
                        onClick={() => {
                          setRadiusKm(opt.value);
                          setShuffleOffset(0);
                          setWinner(null);
                        }}
                        className={`btn-press min-h-[44px] sm:min-h-[34px] rounded-full border px-3 py-1 text-xs font-bold disabled:opacity-45 ${
                          active
                            ? "bg-ink text-ink-fg border-ink"
                            : "bg-subtle text-ink border-line-strong hover:border-ink"
                        }`}
                      >
                        {opt.value === null ? `All ${cityName}` : opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-line/70">
                  {MOOD_CHIPS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={spinning}
                      aria-pressed={mood === m.id}
                      onClick={() => {
                        setMood(m.id);
                        setShuffleOffset(0);
                        setWinner(null);
                      }}
                      className={`btn-press min-h-[44px] sm:min-h-[34px] rounded-full border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-45 ${
                        mood === m.id
                          ? "bg-accent text-white border-accent"
                          : "bg-subtle text-muted border-line-strong hover:text-ink"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={spinning}
                    aria-pressed={openNowOnly}
                    onClick={() => setOpenNowOnly((v) => !v)}
                    className={`btn-press min-h-[44px] sm:min-h-[34px] rounded-full border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-45 ${
                      openNowOnly
                        ? "bg-matcha text-white border-matcha"
                        : "bg-subtle text-muted border-line-strong hover:text-ink"
                    }`}
                  >
                    Open Right Now
                  </button>
                  <button
                    type="button"
                    disabled={spinning}
                    aria-pressed={dealsOnly}
                    onClick={() => setDealsOnly((v) => !v)}
                    className={`btn-press min-h-[44px] sm:min-h-[34px] rounded-full border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-45 ${
                      dealsOnly
                        ? "bg-matcha-soft border-matcha text-matcha-ink"
                        : "bg-subtle text-muted border-line-strong hover:text-ink"
                    }`}
                  >
                    50% Deals
                  </button>
                </div>

                {nearbyResult.totalMatching === 0 && (
                  <div className="rounded-xl border border-accent/30 bg-accent-soft/60 p-3 space-y-2">
                    <div className="text-xs font-bold text-ink">
                      Nothing mapped within {radiusKm ?? 5} km of{" "}
                      {liveAreaLabel || "this spot"} yet
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRequestArea(liveAreaLabel || undefined);
                        }}
                        className="btn-press min-h-[44px] sm:min-h-[34px] rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-white"
                      >
                        Request {liveAreaLabel || "This Area"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode("friends")}
                        className="btn-press min-h-[44px] sm:min-h-[34px] rounded-full border border-line-strong bg-surface px-3 py-1 text-[11px] font-semibold text-ink"
                      >
                        Add Friends&apos; Choices Instead
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-card space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase text-accent">
                      You &amp; Friends&apos; Choices
                    </div>
                    <div className="text-xs font-bold text-ink">
                      Add verified {cityName} spots or any custom pick
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={spinning}
                      onClick={handleFillNearbyIntoFriends}
                      className="btn-press min-h-[44px] sm:min-h-[34px] rounded-full border border-matcha-border bg-matcha-soft px-2.5 py-1 text-[10.5px] font-bold text-matcha-ink disabled:opacity-45"
                    >
                      + Fill Within {radiusKm ?? 5} km
                    </button>
                    {friendsEntries.length > 0 && (
                      <button
                        type="button"
                        disabled={spinning}
                        onClick={() => {
                          setFriendsEntries([]);
                          setWinner(null);
                        }}
                        className="btn-press min-h-[44px] sm:min-h-[34px] rounded-full border border-line-strong bg-subtle px-2.5 py-1 text-[10.5px] font-semibold text-muted hover:text-ink disabled:opacity-45"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addCustomOrVenueChoice(choiceQuery);
                  }}
                  className="space-y-2"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={friendName}
                      onChange={(e) => setFriendName(e.target.value)}
                      placeholder="Friend (e.g. Alex)"
                      aria-label="Friend's name"
                      maxLength={24}
                      className="min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                    />
                    <div className="sm:col-span-2 flex gap-1.5">
                      <input
                        type="text"
                        value={choiceQuery}
                        onChange={(e) => setChoiceQuery(e.target.value)}
                        placeholder={`Type a spot, suburb, or dish...`}
                        aria-label="Add restaurant or custom choice"
                        maxLength={60}
                        className="flex-1 min-w-0 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                      />
                      <button
                        type="submit"
                        disabled={!choiceQuery.trim() || spinning}
                        className="btn-press min-h-[44px] sm:min-h-[34px] shrink-0 rounded-xl bg-ink px-3.5 py-2 text-xs font-bold text-ink-fg disabled:opacity-45"
                      >
                        + Add
                      </button>
                    </div>
                  </div>

                  {autocompleteMatches.length > 0 && (
                    <div className="rounded-xl border border-line bg-subtle divide-y divide-line/60 overflow-hidden">
                      {autocompleteMatches.map((v) => {
                        const km = haversineKm(
                          distanceOrigin.lat,
                          distanceOrigin.lng,
                          v.lat,
                          v.lng
                        );
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => addCustomOrVenueChoice(v.name, v)}
                            className="min-h-[44px] sm:min-h-[34px] w-full px-3 py-2 text-left text-xs hover:bg-accent-soft flex items-center justify-between gap-2"
                          >
                            <span className="font-bold text-ink truncate">
                              {v.name}
                            </span>
                            <span className="shrink-0 font-mono text-[10.5px] text-muted">
                              {v.neighborhood} · {km.toFixed(1)} km
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </form>

                {lists.length > 0 && (
                  <div className="flex items-center gap-2 pt-1 border-t border-line/70">
                    <span className="text-[11px] font-semibold text-muted shrink-0">
                      Load list:
                    </span>
                    <select
                      value={selectedListId}
                      disabled={spinning}
                      onChange={(e) => handleLoadList(e.target.value)}
                      aria-label="Load list onto wheel"
                      className="flex-1 min-w-0 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-xs font-semibold text-ink disabled:opacity-45"
                    >
                      <option value="">Choose a saved/curated list…</option>
                      {lists.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.title} ({l.venueIds.length + (l.customPlaces?.length ?? 0)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
            </div>

            {/* Active Wheel Roster */}
            <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-card space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-xs font-bold text-ink">
                  On the Wheel ({activeEntries.length}
                  {mode === "nearby" && nearbyResult.totalMatching > activeEntries.length
                    ? ` of ${nearbyResult.totalMatching}`
                    : ""}
                  )
                </strong>
                {mode === "nearby" && excludedVenueIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setExcludedVenueIds(new Set())}
                    className="min-h-[44px] sm:min-h-[34px] inline-flex items-center text-[11px] font-bold text-accent underline"
                  >
                    Restore {excludedVenueIds.size} hidden
                  </button>
                )}
              </div>

              {activeEntries.length === 0 ? (
                <p className="text-xs text-muted py-2">
                  No slices on the wheel right now.
                </p>
              ) : (
                <div className="lg:max-h-52 lg:overflow-y-auto lg:overscroll-contain space-y-1.5 pr-0.5">
                  {activeEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: entry.color }}
                        />
                        <span className="font-semibold text-ink truncate">
                          {entry.label}
                        </span>
                        {entry.addedBy && (
                          <span className="rounded-full bg-surface border border-line px-1.5 py-0.5 text-[10px] font-semibold text-muted shrink-0">
                            {entry.addedBy}
                          </span>
                        )}
                        {entry.distKm !== undefined && (
                          <span className="font-mono text-[10px] text-muted shrink-0">
                            {entry.distKm < 1
                              ? `${Math.round(entry.distKm * 1000)}m`
                              : `${entry.distKm.toFixed(1)} km`}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveEntry(entry)}
                        disabled={spinning}
                        aria-label={`Remove ${entry.label}`}
                        className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] shrink-0 inline-flex items-center justify-center rounded-full border border-line-strong bg-surface text-xs font-bold text-muted hover:text-closed-ink"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {history.length > 0 && (
                <div className="pt-2 border-t border-line/70 space-y-1">
                  <div className="font-mono text-[10px] font-bold uppercase text-muted">
                    Recent Spins
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {history.map((h) => (
                      <span
                        key={h.id}
                        className="rounded-full border border-line bg-subtle px-2.5 py-0.5 text-[10.5px] font-semibold text-ink"
                      >
                        {h.label}
                        {h.addedBy ? ` (${h.addedBy})` : ""} · #{h.code}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
