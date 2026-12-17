"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useConvex, useConvexAuth, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../../convex/_generated/api";
import { computeBench } from "@/lib/bench";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { formatCommunityVenueError } from "@/lib/convex-errors";
import { performConvexSignOut } from "@/lib/convex-signout";
import { getCityOpenStatus } from "@/lib/hours";
import { buildAllVenuePlatformUrls } from "@/lib/integrations";
import { buildDirectDirectionsUrl, buildExactGoogleMapsUrl, buildNativeInstagramUrl, buildTikTokDirectTagUrl } from "@/lib/referrals";
import { extractSharePayload, type ShareIntentPayload } from "@/lib/share-intent";
import {
  ACCOUNT_SCOPED_STORAGE_KEYS,
  purgeAccountScopedStorage,
  writeAccountScopedStorage
} from "@/lib/storage-ownership";
import type { UserProfile, Venue } from "@/lib/types";
import { BrandLogo } from "./BrandLogo";
import { ThemeToggle } from "./ThemeProvider";
import type { CommunityVenueRow, PasswordAuthArgs } from "./ConvexBridge";
import { isConvexConfigured } from "./ConvexClientProvider";
import { AuthModal } from "./Modals";
import {
  appendLocalImportedMedia,
  buildMediaEmbedFromParsed,
  buildSubmitPrefillFromParsed,
  formatPlatformBadge,
  PhoneDirectShareCard,
  ShareVenuePicker,
  type ParsedSocialApiResponse,
  type ShareMediaEmbed
} from "./ShareImportBlocks";
import { SubmitSpotModal, type SubmitSpotPrefill } from "./SubmitSpotModal";

export interface SharePageSearchParams {
  share_url?: string;
  share_text?: string;
  share_title?: string;
  url?: string;
  text?: string;
  title?: string;
}

interface ShareConvexBridge {
  isLive: boolean;
  authResolved: boolean;
  savedLoaded: boolean;
  user: UserProfile | null;
  googleAuthEnabled: boolean;
  savedIds: string[];
  liveCommunityVenuesByCity: Record<CitySlug, CommunityVenueRow[]>;
  onToggleSave: (
    venueId: string,
    meta?: { folder?: string; note?: string; sourceLink?: string }
  ) => Promise<void>;
  onAttachMedia: (venueId: string, payload: ShareMediaEmbed) => Promise<void>;
  onSubmitCommunityVenue: (spot: {
    city: CitySlug;
    name: string;
    neighborhood: string;
    cuisine: string;
    address: string;
    lat: number;
    lng: number;
    price: string;
    tips: string;
    instagramHandle?: string;
    sourceUrl?: string;
  }) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onPasswordAuth: (args: PasswordAuthArgs) => Promise<{ signingIn: boolean }>;
  onSignOut: () => Promise<boolean>;
}

const SHARE_RESET_STORAGE_KEYS = ACCOUNT_SCOPED_STORAGE_KEYS;

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function safeReadSavedLocal(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("wg_saved");
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function safeWriteSavedLocal(
  ids: Set<string>,
  ownerId = "local",
  isLive = false,
  authResolved = true
) {
  if (typeof window === "undefined") return;
  try {
    writeAccountScopedStorage({
      storage: window.localStorage,
      keys: SHARE_RESET_STORAGE_KEYS,
      key: "wg_saved",
      value: Array.from(ids),
      isLive,
      authResolved,
      userId: ownerId === "local" ? null : ownerId
    });
  } catch {
    // Ignore storage errors
  }
}

class QueryErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function ShareAuthProvidersProbe({
  onChange
}: {
  onChange: (googleEnabled: boolean) => void;
}) {
  const data = useQuery(api.social.authProviders);
  useEffect(() => {
    if (data !== undefined) {
      onChange(Boolean(data?.google));
    }
  }, [data, onChange]);
  return null;
}

function ShareCommunityVenuesProbe({
  city,
  onChange
}: {
  city: CitySlug;
  onChange: (rows: CommunityVenueRow[]) => void;
}) {
  const data = useQuery(api.venues.listCommunityVenues, { city });
  useEffect(() => {
    if (data !== undefined) {
      onChange(data as CommunityVenueRow[]);
    }
  }, [data, onChange]);
  return null;
}

function spotAtlasHref(venue: Venue): string {
  const q = `?venue=${encodeURIComponent(venue.id)}`;
  return venue.city === "melbourne" ? `/melbourne${q}` : `/${q}`;
}

function ShareReceiverView({
  initialVenues,
  initialParams,
  convex
}: {
  initialVenues: Venue[];
  initialParams: SharePageSearchParams;
  convex?: ShareConvexBridge;
}) {
  const initialPayload = useMemo(() => {
    const fromProps = extractSharePayload(initialParams);
    if (fromProps.hasPayload || typeof window === "undefined") {
      return fromProps;
    }
    const qs = new URLSearchParams(window.location.search);
    return extractSharePayload({
      share_url: qs.get("share_url"),
      share_text: qs.get("share_text"),
      share_title: qs.get("share_title"),
      url: qs.get("url"),
      text: qs.get("text"),
      title: qs.get("title")
    });
  }, [initialParams]);

  const venues = useMemo<Venue[]>(() => {
    const byCity = convex?.liveCommunityVenuesByCity;
    if (!byCity) return initialVenues;
    const existingIds = new Set(initialVenues.map((v) => v.id));
    const extras: Venue[] = [];
    let rankCounter = initialVenues.length;
    for (const vCity of ["sydney", "melbourne"] as CitySlug[]) {
      const cfg = CITY_CONFIGS[vCity];
      const rows = byCity[vCity] ?? [];
      for (const c of rows) {
        if (existingIds.has(c.id)) continue;
        existingIds.add(c.id);
        rankCounter += 1;
        const distKm = Number(
          haversineKm(cfg.center.lat, cfg.center.lng, c.lat, c.lng).toFixed(2)
        );
        const walkMin = Math.max(3, Math.round((distKm / 4.8) * 60));
        extras.push({
          id: c.id,
          city: vCity,
          canonical_name: c.name,
          name: c.name,
          rank: rankCounter,
          tier: "community",
          citations: 1,
          recent_30d_mentions: 1,
          hot_30d: false,
          business_status: "OPERATIONAL",
          last_verified_label: "Community Added",
          category: c.cuisine,
          cuisine: c.cuisine,
          neighborhood: c.neighborhood,
          address: c.address,
          lat: c.lat,
          lng: c.lng,
          dist_km: distKm,
          walk_min: walkMin,
          transit_label: `${walkMin}m walk from ${cfg.hubShort}`,
          tips: c.tips,
          price: c.price,
          pros: [`Added by ${c.submittedByName}`],
          dietary_tags: [],
          instagram_handle: c.instagramHandle,
          sources: ["community"],
          handles: [
            {
              handle: `@${c.submittedByName.toLowerCase().replace(/[^a-z0-9]/g, "") || "community"}`,
              url: c.sourceUrl || "https://wheresgood.food"
            }
          ],
          creators: [],
          photos: [],
          tiktok_videos: [],
          instagram_reels: [],
          youtube_videos: [],
          featured_reviews: [
            {
              source: "x",
              author: c.submittedByName,
              snippet: c.tips,
              dateLabel: "Just added",
              url: c.sourceUrl
            }
          ],
          urls: {
            ...buildAllVenuePlatformUrls({
              name: c.name,
              neighborhood: c.neighborhood,
              address: c.address,
              lat: c.lat,
              lng: c.lng
            }),
            google_maps_exact: buildExactGoogleMapsUrl(c.lat, c.lng, c.name),
            directions_from_here: buildDirectDirectionsUrl(c.lat, c.lng),
            directions_from_icc: buildDirectDirectionsUrl(c.lat, c.lng, cfg.center.lat, cfg.center.lng),
            apple_maps: `https://maps.apple.com/?ll=${c.lat.toFixed(6)},${c.lng.toFixed(6)}&q=${encodeURIComponent(c.name)}`,
            tiktok_search: buildTikTokDirectTagUrl(c.name, vCity),
            instagram_direct: buildNativeInstagramUrl(c.name, c.instagramHandle, vCity),
            google_reviews: buildExactGoogleMapsUrl(c.lat, c.lng, c.name)
          }
        });
      }
    }
    return extras.length > 0 ? [...initialVenues, ...extras] : initialVenues;
  }, [initialVenues, convex?.liveCommunityVenuesByCity]);

  const [urlInput, setUrlInput] = useState(initialPayload.rawUrl);
  const [noteInput, setNoteInput] = useState(initialPayload.hintText);
  const [titleInput, setTitleInput] = useState(initialPayload.rawTitle);

  const [localSavedIds, setLocalSavedIds] = useState<Set<string>>(new Set());
  const [localUser, setLocalUser] = useState<UserProfile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [submitSpotOpen, setSubmitSpotOpen] = useState(false);
  const [submitSpotPrefill, setSubmitSpotPrefill] =
    useState<SubmitSpotPrefill | null>(null);

  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [parsedData, setParsedData] = useState<ParsedSocialApiResponse | null>(
    null
  );
  const [matchedPreview, setMatchedPreview] = useState<{
    venue: Venue;
    embed: ShareMediaEmbed;
    meta?: { folder?: string; note?: string; sourceLink?: string };
  } | null>(null);
  const [savedCard, setSavedCard] = useState<{
    venue: Venue;
    embed: ShareMediaEmbed;
    meta?: { folder?: string; note?: string; sourceLink?: string };
    wasAlreadySaved: boolean;
    syncedToCloud: boolean;
  } | null>(null);
  const [changingVenue, setChangingVenue] = useState(false);
  const [offlineTimedOut, setOfflineTimedOut] = useState(false);
  const [sessionResetKey, setSessionResetKey] = useState(0);

  const [pendingAutoSave, setPendingAutoSave] = useState<{
    venueId: string;
    embed: ShareMediaEmbed;
    meta?: { folder?: string; note?: string; sourceLink?: string };
  } | null>(null);
  const pendingCloudSyncRef = useRef<{
    venueId: string;
    embed: ShareMediaEmbed;
    meta?: { folder?: string; note?: string; sourceLink?: string };
  } | null>(null);
  const autoRanRef = useRef(false);
  const parseAbortRef = useRef<AbortController | null>(null);
  const parseSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      parseAbortRef.current?.abort();
    };
  }, []);
  const prevConvexUserIdRef = useRef<string | null>(null);
  const clearedForUserIdRef = useRef<string | null>(null);

  const clearShareStorageOnly = useCallback(() => {
    purgeAccountScopedStorage(window.localStorage, SHARE_RESET_STORAGE_KEYS);
  }, []);

  const clearShareSessionAndStorage = useCallback(() => {
    if (prevConvexUserIdRef.current !== null) {
      clearedForUserIdRef.current = prevConvexUserIdRef.current;
    }
    clearShareStorageOnly();
    setLocalUser(null);
    setLocalSavedIds(new Set());
    setSavedCard(null);
    setMatchedPreview(null);
    setParsedData(null);
    setUrlInput("");
    setNoteInput("");
    setTitleInput("");
    setChangingVenue(false);
    setSubmitSpotOpen(false);
    setSubmitSpotPrefill(null);
    setErrorMsg(null);
    setNoticeMsg(null);
    setPendingAutoSave(null);
    pendingCloudSyncRef.current = null;
    setSessionResetKey((k) => k + 1);
  }, [clearShareStorageOnly]);

  useEffect(() => {
    try {
      const storedOwner = window.localStorage.getItem("wg_storage_owner");
      if (!storedOwner || storedOwner === "local") {
        setLocalSavedIds(new Set(safeReadSavedLocal()));
        const rawUser = window.localStorage.getItem("wg_user");
        if (rawUser) setLocalUser(JSON.parse(rawUser) as UserProfile);
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    const curId = convex?.user?.id ?? null;
    if (
      prevConvexUserIdRef.current !== null &&
      prevConvexUserIdRef.current !== curId
    ) {
      if (
        curId === null &&
        clearedForUserIdRef.current === prevConvexUserIdRef.current
      ) {
        clearedForUserIdRef.current = null;
      } else {
        clearedForUserIdRef.current = null;
        clearShareSessionAndStorage();
      }
    } else if (curId !== null) {
      clearedForUserIdRef.current = null;
      try {
        const owner = window.localStorage.getItem("wg_storage_owner");
        const hasUnownedKeys =
          owner === null &&
          SHARE_RESET_STORAGE_KEYS.some(
            (k) => window.localStorage.getItem(k) !== null
          );
        if ((owner && owner !== curId) || hasUnownedKeys) {
          clearShareStorageOnly();
          setLocalUser(null);
          setLocalSavedIds(new Set());
          if (
            !(
              (owner === "local" || owner === null) &&
              pendingCloudSyncRef.current !== null
            )
          ) {
            setSavedCard(null);
            pendingCloudSyncRef.current = null;
          }
        }
        window.localStorage.setItem("wg_storage_owner", curId);
      } catch {
        // Ignore storage errors
      }
    } else if (!convex?.isLive || convex.authResolved) {
      try {
        const owner = window.localStorage.getItem("wg_storage_owner");
        if (owner && owner !== "local") {
          clearShareStorageOnly();
          setLocalUser(null);
          setLocalSavedIds(new Set());
          setSavedCard(null);
          pendingCloudSyncRef.current = null;
        }
      } catch {
        // Ignore storage errors
      }
    }
    prevConvexUserIdRef.current = curId;
  }, [
    convex?.isLive,
    convex?.authResolved,
    convex?.user?.id,
    clearShareStorageOnly,
    clearShareSessionAndStorage
  ]);

  // Clean share query parameters from URL bar once captured
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.location.search) return;
    const params = new URLSearchParams(window.location.search);
    if (
      params.has("share_url") ||
      params.has("share_text") ||
      params.has("share_title") ||
      params.has("url") ||
      params.has("text") ||
      params.has("title")
    ) {
      window.history.replaceState(null, "", "/share");
    }
  }, []);

  useEffect(() => {
    if (!convex?.isLive || convex.authResolved) return;
    const t = setTimeout(() => setOfflineTimedOut(true), 3500);
    return () => clearTimeout(t);
  }, [convex?.isLive, convex?.authResolved]);

  const user = convex?.isLive ? convex.user : localUser;
  const handleCloseAuth = useCallback(() => setAuthOpen(false), []);
  const wasAnonymousAuthOpenRef = useRef(false);

  useEffect(() => {
    if (!authOpen) {
      wasAnonymousAuthOpenRef.current = false;
      return;
    }
    if (!user) {
      wasAnonymousAuthOpenRef.current = true;
    } else if (wasAnonymousAuthOpenRef.current) {
      wasAnonymousAuthOpenRef.current = false;
      setAuthOpen(false);
    }
  }, [authOpen, user]);

  const savedIds = useMemo(
    () =>
      convex?.isLive && convex.user
        ? new Set(convex.savedIds)
        : localSavedIds,
    [convex?.isLive, convex?.user, convex?.savedIds, localSavedIds]
  );

  // Race-free readiness gate: wait until auth and saved state are resolved before auto-saving
  const saveReady =
    !convex?.isLive ||
    (convex.authResolved && (!convex.user || convex.savedLoaded)) ||
    (!convex.authResolved && offlineTimedOut);

  const performSave = useCallback(
    async (
      venue: Venue,
      embed: ShareMediaEmbed,
      meta?: { folder?: string; note?: string; sourceLink?: string }
    ) => {
      setSaving(true);
      setErrorMsg(null);
      try {
        const cloudSignedIn = Boolean(
          convex?.isLive && convex.user && convex.savedLoaded
        );
        const alreadySaved = savedIds.has(venue.id);

        if (cloudSignedIn && convex) {
          if (!alreadySaved) {
            await convex.onToggleSave(venue.id, meta);
          }
          if (embed.tiktok || embed.reel || embed.youtube) {
            appendLocalImportedMedia(venue.id, embed, convex.user!.id);
            try {
              await convex.onAttachMedia(venue.id, embed);
            } catch {
              // Non-fatal media embed failure (e.g., per-venue quota); venue save still stands
            }
          }
          pendingCloudSyncRef.current = null;
          setMatchedPreview(null);
          setSavedCard({
            venue,
            embed,
            meta,
            wasAlreadySaved: alreadySaved,
            syncedToCloud: true
          });
        } else {
          const next = new Set(localSavedIds);
          next.add(venue.id);
          setLocalSavedIds(next);
          safeWriteSavedLocal(
            next,
            "local",
            Boolean(convex?.isLive),
            convex ? Boolean(convex.authResolved) : true
          );
          if (embed.tiktok || embed.reel || embed.youtube) {
            appendLocalImportedMedia(venue.id, embed, "local", {
              isLive: Boolean(convex?.isLive),
              authResolved: convex ? Boolean(convex.authResolved) : true
            });
          }
          pendingCloudSyncRef.current = { venueId: venue.id, embed, meta };
          setMatchedPreview(null);
          setSavedCard({
            venue,
            embed,
            meta,
            wasAlreadySaved: alreadySaved,
            syncedToCloud: false
          });
        }
        setChangingVenue(false);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Could not save this spot right now."
        );
      } finally {
        setSaving(false);
      }
    },
    [convex, savedIds, localSavedIds]
  );

  // If guest saved and then signed into Convex on /share, automatically sync that save to Convex
  useEffect(() => {
    const pending = pendingCloudSyncRef.current;
    if (!pending) return;
    if (!convex?.isLive || !convex.user || !convex.savedLoaded) return;
    pendingCloudSyncRef.current = null;

    const syncNow = async () => {
      try {
        if (!convex.savedIds.includes(pending.venueId)) {
          await convex.onToggleSave(pending.venueId, pending.meta);
        }
        if (
          pending.embed.tiktok ||
          pending.embed.reel ||
          pending.embed.youtube
        ) {
          appendLocalImportedMedia(
            pending.venueId,
            pending.embed,
            convex.user!.id
          );
          try {
            await convex.onAttachMedia(pending.venueId, pending.embed);
          } catch {
            // Non-fatal media embed failure
          }
        }
        setSavedCard((prev) =>
          prev && prev.venue.id === pending.venueId
            ? { ...prev, syncedToCloud: true }
            : prev
        );
      } catch {
        // Keep local save intact if cloud sync fails
      }
    };
    void syncNow();
  }, [convex]);

  // Execute queued auto-save as soon as auth + saved state finish hydrating
  useEffect(() => {
    if (!saveReady || !pendingAutoSave) return;
    const item = pendingAutoSave;
    const targetVenue = venues.find((v) => v.id === item.venueId);
    setPendingAutoSave(null);
    if (!targetVenue) return;
    void performSave(targetVenue, item.embed, item.meta);
  }, [saveReady, pendingAutoSave, venues, performSave]);

  const runParse = useCallback(
    async (
      rawUrl: string,
      note: string,
      title?: string,
      options?: { autoCommit?: boolean }
    ) => {
      const cleanUrl = rawUrl.trim();
      const cleanNote = note.trim();
      const cleanTitle = title?.trim() || "";
      if (!cleanUrl && !cleanNote && !cleanTitle) return;

      parseAbortRef.current?.abort();
      const controller = new AbortController();
      parseAbortRef.current = controller;
      parseSeqRef.current += 1;
      const seq = parseSeqRef.current;

      setParsing(true);
      setErrorMsg(null);
      setNoticeMsg(null);
      setSavedCard(null);
      setMatchedPreview(null);
      setChangingVenue(false);
      setPendingAutoSave(null);

      try {
        const resp = await fetch("/api/parse-social", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            url: cleanUrl || undefined,
            note: cleanNote || undefined,
            title: cleanTitle || undefined
          })
        });
        if (controller.signal.aborted || seq !== parseSeqRef.current) return;
        const data = (await resp.json()) as ParsedSocialApiResponse;
        if (controller.signal.aborted || seq !== parseSeqRef.current) return;
        if (!resp.ok) {
          setErrorMsg(data.error || "Unable to parse shared item.");
          setParsedData(null);
          return;
        }
        setParsedData(data);
        if (data.isCollection) {
          setMatchedPreview(null);
          setChangingVenue(false);
          setNoticeMsg(
            `Detected TikTok collection "${data.collectionName || "Saved List"}" (@${data.collectionOwner || "creator"}). TikTok collection pages require login in the browser — run python scripts/sync_from_social.py --collection "${data.sourceUrl}" locally or upload your TikTok/Instagram GDPR JSON export.`
          );
          return;
        }
        if (data.matchedVenueId) {
          const matchedVenue = venues.find((v) => v.id === data.matchedVenueId);
          if (matchedVenue) {
            const embed = buildMediaEmbedFromParsed(data, matchedVenue.name);
            const meta = {
              folder: "Saved from Share",
              note: (data.caption || cleanNote || undefined)?.slice(0, 280),
              sourceLink: data.sourceUrl || cleanUrl || undefined
            };
            if (options?.autoCommit) {
              if (saveReady) {
                await performSave(matchedVenue, embed, meta);
              } else {
                setPendingAutoSave({ venueId: matchedVenue.id, embed, meta });
              }
            } else {
              setMatchedPreview({ venue: matchedVenue, embed, meta });
            }
          }
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError" || controller.signal.aborted) return;
        setErrorMsg("Could not reach /api/parse-social right now.");
      } finally {
        if (seq === parseSeqRef.current) {
          setParsing(false);
        }
      }
    },
    [venues, saveReady, performSave]
  );

  useEffect(() => {
    if (autoRanRef.current) return;
    if (!initialPayload.hasPayload) return;
    autoRanRef.current = true;
    void runParse(
      initialPayload.rawUrl,
      initialPayload.hintText,
      initialPayload.rawTitle,
      { autoCommit: false }
    );
  }, [initialPayload, runParse]);

  const handleUndo = async () => {
    if (!savedCard) return;
    const { venue, wasAlreadySaved } = savedCard;
    if (!wasAlreadySaved) {
      if (convex?.isLive && convex.user && convex.savedLoaded) {
        if (convex.savedIds.includes(venue.id)) {
          await convex.onToggleSave(venue.id);
        }
      } else {
        const next = new Set(localSavedIds);
        next.delete(venue.id);
        setLocalSavedIds(next);
        safeWriteSavedLocal(
          next,
          "local",
          Boolean(convex?.isLive),
          convex ? Boolean(convex.authResolved) : true
        );
      }
    }
    pendingCloudSyncRef.current = null;
    setSavedCard(null);
    setChangingVenue(true);
  };

  const handleSwitchVenue = async (picked: Venue) => {
    if (savedCard && !savedCard.wasAlreadySaved && savedCard.venue.id !== picked.id) {
      if (convex?.isLive && convex.user && convex.savedLoaded) {
        if (convex.savedIds.includes(savedCard.venue.id)) {
          await convex.onToggleSave(savedCard.venue.id);
        }
      } else {
        const next = new Set(localSavedIds);
        next.delete(savedCard.venue.id);
        setLocalSavedIds(next);
        safeWriteSavedLocal(
          next,
          "local",
          Boolean(convex?.isLive),
          convex ? Boolean(convex.authResolved) : true
        );
      }
    }
    const embed = parsedData
      ? buildMediaEmbedFromParsed(parsedData, picked.name)
      : {};
    const meta = {
      folder: "Saved from Share",
      note: (parsedData?.caption || noteInput.trim() || undefined)?.slice(
        0,
        280
      ),
      sourceLink: parsedData?.sourceUrl || urlInput.trim() || undefined
    };
    await performSave(picked, embed, meta);
  };

  const handlePasteClipboard = async () => {
    try {
      const clip = (await navigator.clipboard?.readText())?.trim();
      if (!clip) return;
      setTitleInput("");
      const extracted = extractSharePayload({ text: clip });
      if (extracted.rawUrl) {
        setUrlInput(extracted.rawUrl);
        if (extracted.hintText && !noteInput.trim()) {
          setNoteInput(extracted.hintText);
        }
      } else {
        setNoteInput(clip);
      }
    } catch {
      // Clipboard access denied
    }
  };

  const resetForAnother = () => {
    setUrlInput("");
    setNoteInput("");
    setTitleInput("");
    setParsedData(null);
    setMatchedPreview(null);
    setSavedCard(null);
    setChangingVenue(false);
    setErrorMsg(null);
    setNoticeMsg(null);
    setPendingAutoSave(null);
  };

  return (
    <div data-app-shell="true" className="min-h-screen bg-mist text-ink pb-10">
      <a
        href="#share-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-surface focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink focus:shadow-float"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-mist/90 backdrop-blur-md">
        <div className="mx-auto max-w-lg px-4 py-2.5 flex items-center justify-between gap-2">
          <Link
            href="/"
            aria-label="wheresgood.food home"
            className="flex items-center shrink-0 min-h-[44px]"
          >
            <BrandLogo size="sm" />
          </Link>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="btn-press inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
            >
              <span className="max-w-[92px] truncate">
                {user ? user.displayName : "Sign In"}
              </span>
            </button>
            <Link
              href="/"
              className="btn-press inline-flex min-h-[44px] sm:min-h-[36px] items-center whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2"
            >
              Open Atlas →
            </Link>
          </div>
        </div>
      </header>

      <main
        id="share-main-content"
        tabIndex={-1}
        className="mx-auto max-w-lg px-4 py-5 space-y-4 focus:outline-none"
      >
        {/* Status / Result Area */}
        {(parsing || pendingAutoSave || saving) && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-line bg-surface p-5 shadow-card space-y-2"
          >
            <div className="inline-flex items-center gap-2 font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
              <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
              {parsing ? "Reading shared link..." : "Saving to wheresgood..."}
            </div>
            <p className="text-xs text-muted">
              Matching against 420+ verified Sydney &amp; Melbourne restaurants, cafes &amp; bars...
            </p>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl border border-accent/30 bg-accent-soft p-4 text-xs font-semibold text-accent-ink"
          >
            {errorMsg}
          </div>
        )}

        {noticeMsg && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-matcha-border bg-matcha-soft p-4 text-xs font-semibold text-matcha-ink"
          >
            {noticeMsg}
          </div>
        )}

        {savedCard && (() => {
          const bench = computeBench(savedCard.venue);
          const openStatus = getCityOpenStatus(savedCard.venue);
          const hasEmbed = Boolean(
            savedCard.embed.tiktok ||
              savedCard.embed.reel ||
              savedCard.embed.youtube
          );
          return (
            <section className="anim-arc-in rounded-2xl border border-matcha-border bg-surface p-5 shadow-float space-y-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-1 font-mono text-[10.5px] font-bold text-matcha-ink">
                  ✓{" "}
                  {savedCard.wasAlreadySaved
                    ? "Already saved — pinned to spot!"
                    : "Saved to wheresgood!"}
                </span>
                {parsedData && (
                  <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-mono text-[10px] font-bold text-muted">
                    {formatPlatformBadge(parsedData.platform)}
                  </span>
                )}
              </div>

              <div>
                <h1 className="font-display text-xl font-bold text-ink">
                  {savedCard.venue.name}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="font-semibold text-ink">
                    {savedCard.venue.cuisine}
                  </span>
                  <span>· {savedCard.venue.neighborhood}</span>
                  <span>· Bench {bench.score}</span>
                  <span
                    className={
                      openStatus.isOpenNow
                        ? "font-semibold text-matcha-ink"
                        : "text-muted"
                    }
                  >
                    · {openStatus.label}
                  </span>
                </div>
                {hasEmbed && (
                  <p className="mt-2 text-xs text-matcha-ink font-medium">
                    Video review embedded directly on the venue card.
                  </p>
                )}
              </div>

              {!savedCard.syncedToCloud && convex?.isLive && !convex.user && (
                <div className="rounded-xl border border-line bg-subtle p-3 flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] text-muted">
                    Saved on this phone. Sign in to sync across devices.
                  </span>
                  <button
                    type="button"
                    onClick={() => setAuthOpen(true)}
                    className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Sign in to sync
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href={spotAtlasHref(savedCard.venue)}
                  className="btn-press inline-flex min-h-[44px] items-center justify-center flex-1 text-center rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover"
                >
                  Open Spot in Atlas →
                </Link>
                <button
                  type="button"
                  onClick={() => void handleUndo()}
                  className="btn-press min-h-[44px] rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink"
                >
                  Undo
                </button>
                <button
                  type="button"
                  aria-expanded={changingVenue}
                  onClick={() => setChangingVenue((v) => !v)}
                  className="btn-press min-h-[44px] rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink"
                >
                  Wrong spot?
                </button>
              </div>
            </section>
          );
        })()}

        {matchedPreview && !savedCard && !parsing && (() => {
          const bench = computeBench(matchedPreview.venue);
          const openStatus = getCityOpenStatus(matchedPreview.venue);
          const hasEmbed = Boolean(
            matchedPreview.embed.tiktok ||
              matchedPreview.embed.reel ||
              matchedPreview.embed.youtube
          );
          const alreadySaved = savedIds.has(matchedPreview.venue.id);
          const waitingForCloudSaved = Boolean(
            convex?.isLive && convex.user && !convex.savedLoaded
          );
          const embedPlatformLabel = matchedPreview.embed.youtube
            ? "YouTube"
            : matchedPreview.embed.tiktok
              ? "TikTok"
              : "Instagram Reel";
          const snippet =
            matchedPreview.meta?.note ||
            parsedData?.caption ||
            parsedData?.placeQuery;
          return (
            <section className="anim-arc-in rounded-2xl border border-matcha-border bg-surface p-5 shadow-float space-y-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-1 font-mono text-[10.5px] font-bold text-matcha-ink">
                  Matched Spot — Tap to Save
                </span>
                {parsedData && (
                  <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-mono text-[10px] font-bold text-muted">
                    {formatPlatformBadge(parsedData.platform)}
                  </span>
                )}
              </div>

              <div>
                <h1 className="font-display text-xl font-bold text-ink">
                  {matchedPreview.venue.name}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="font-semibold text-ink">
                    {matchedPreview.venue.cuisine}
                  </span>
                  <span>· {matchedPreview.venue.neighborhood}</span>
                  <span>· Bench {bench.score}</span>
                  <span
                    className={
                      openStatus.isOpenNow
                        ? "font-semibold text-matcha-ink"
                        : "text-muted"
                    }
                  >
                    · {openStatus.label}
                  </span>
                </div>
                {snippet && (
                  <p className="mt-2 text-xs text-muted line-clamp-2">
                    {snippet}
                  </p>
                )}
                {hasEmbed && (
                  <p className="mt-2 text-xs text-matcha-ink font-medium">
                    Includes embeddable {embedPlatformLabel} video — tapping Save attaches it to this spot&apos;s card.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {alreadySaved && !hasEmbed ? (
                  <>
                    <span className="inline-flex items-center rounded-xl bg-matcha-soft border border-matcha-border px-3.5 py-2.5 text-xs font-semibold text-matcha-ink">
                      Already in Saved Places ✓
                    </span>
                    <Link
                      href={spotAtlasHref(matchedPreview.venue)}
                      className="btn-press flex-1 text-center rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover"
                    >
                      Open Spot in Atlas →
                    </Link>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={saving || waitingForCloudSaved}
                    onClick={() =>
                      void performSave(
                        matchedPreview.venue,
                        matchedPreview.embed,
                        matchedPreview.meta
                      )
                    }
                    className="btn-press min-h-[44px] flex-1 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                  >
                    {saving
                      ? "Saving..."
                      : waitingForCloudSaved
                        ? "Syncing Saved Spots..."
                        : alreadySaved && hasEmbed
                          ? "Attach Video to Saved Spot"
                          : hasEmbed
                            ? "Save Spot & Embed Video"
                            : "Save Spot to wheresgood"}
                  </button>
                )}
                <button
                  type="button"
                  aria-expanded={changingVenue}
                  onClick={() => setChangingVenue((v) => !v)}
                  className="btn-press min-h-[44px] rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink"
                >
                  Wrong spot?
                </button>
              </div>
            </section>
          );
        })()}

        {((parsedData && !matchedPreview && !savedCard && !parsing) || changingVenue) && (
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-card space-y-3">
            {parsedData && !matchedPreview && !savedCard && (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 font-mono text-[10px] font-bold text-accent-ink">
                    {formatPlatformBadge(parsedData.platform)}
                  </span>
                  <span className="text-xs font-bold text-ink">
                    Couldn&apos;t auto-match an exact spot yet
                  </span>
                </div>
                {(parsedData.placeQuery || parsedData.caption) && (
                  <p className="text-xs text-muted line-clamp-2">
                    {parsedData.placeQuery || parsedData.caption}
                  </p>
                )}
              </div>
            )}

            <ShareVenuePicker
              venues={venues}
              suggestedVenues={parsedData?.suggestedVenues}
              geocodedCandidate={parsedData?.geocodedCandidate}
              busy={saving}
              onPickVenue={(v) => void handleSwitchVenue(v)}
              onSubmitMissingSpot={() => {
                setSubmitSpotPrefill(
                  buildSubmitPrefillFromParsed(
                    parsedData,
                    urlInput.trim(),
                    noteInput.trim(),
                    titleInput.trim()
                  )
                );
                setSubmitSpotOpen(true);
              }}
            />
          </section>
        )}

        {/* Rodeo / Corner Style Input Card */}
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-card space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
                Rodeo / Corner Style Import
              </span>
              {savedCard || matchedPreview ? (
                <h2 className="font-display text-lg font-bold text-ink mt-0.5">
                  Import Another Spot
                </h2>
              ) : (
                <h1 className="font-display text-lg font-bold text-ink mt-0.5">
                  Save a Shared Link or Spot
                </h1>
              )}
            </div>
            {(parsedData || savedCard) && (
              <button
                type="button"
                onClick={resetForAnother}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-full border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runParse(urlInput, noteInput, undefined, { autoCommit: true });
            }}
            className="space-y-3"
          >
            <div className="space-y-1 text-xs">
              <label
                htmlFor="share-url-input"
                className="block font-semibold text-ink"
              >
                TikTok / Instagram / YouTube / X / Maps URL
              </label>
              <div className="flex gap-1.5">
                <input
                  id="share-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setTitleInput("");
                  }}
                  placeholder="https://www.tiktok.com/... or https://maps.app.goo.gl/..."
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={() => void handlePasteClipboard()}
                  className="btn-press min-h-[44px] rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink shrink-0"
                >
                  Paste
                </button>
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <label
                htmlFor="share-note-input"
                className="block font-semibold text-ink"
              >
                Spot Name or Caption Hint
              </label>
              <input
                id="share-note-input"
                type="text"
                value={noteInput}
                onChange={(e) => {
                  setNoteInput(e.target.value);
                  setTitleInput("");
                }}
                placeholder="e.g. Bistecca, Single O, Ho Jiak Haymarket"
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
              />
            </div>

            <button
              type="submit"
              disabled={parsing || (!urlInput.trim() && !noteInput.trim())}
              className="btn-press min-h-[44px] w-full rounded-xl bg-accent py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {parsing ? "Matching & Saving..." : "Parse, Pin & Save"}
            </button>
          </form>

          <PhoneDirectShareCard />
        </section>
      </main>

      <AuthModal
        key={`share-auth-${sessionResetKey}`}
        open={authOpen}
        onClose={handleCloseAuth}
        user={user}
        googleAuthEnabled={convex?.googleAuthEnabled}
        onGoogleSignIn={convex?.onGoogleSignIn}
        onPasswordAuth={convex?.onPasswordAuth}
        onLocalSignIn={(profile) => {
          setLocalUser(profile);
          try {
            writeAccountScopedStorage({
              storage: window.localStorage,
              keys: SHARE_RESET_STORAGE_KEYS,
              key: "wg_user",
              value: profile,
              isLive: false,
              authResolved: true,
              userId: null
            });
          } catch {
            // Ignore
          }
        }}
        onSignOut={async () => {
          clearShareSessionAndStorage();
          const revoked = convex?.isLive ? await convex.onSignOut() : true;
          setNoticeMsg(
            revoked
              ? "Signed out."
              : "Signed out locally — server session revocation could not be verified."
          );
        }}
      />

      <SubmitSpotModal
        key={`share-submit-spot-${sessionResetKey}`}
        open={submitSpotOpen}
        activeCity={submitSpotPrefill?.city || "sydney"}
        onClose={() => {
          setSubmitSpotOpen(false);
          setSubmitSpotPrefill(null);
        }}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        prefill={submitSpotPrefill}
        onSubmitSpot={async (spot) => {
          if (!convex?.isLive) {
            throw new Error(
              "Live cloud sync is currently unavailable — please try again shortly."
            );
          }
          try {
            await convex.onSubmitCommunityVenue(spot);
          } catch (err) {
            throw new Error(formatCommunityVenueError(err));
          }
          setNoticeMsg(
            `Submitted "${spot.name}" for review — it will appear on the live map once approved.`
          );
        }}
      />
    </div>
  );
}

function ShareConvexConnected(props: {
  initialVenues: Venue[];
  initialParams: SharePageSearchParams;
}) {
  const convexClient = useConvex();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const { signIn, signOut } = useAuthActions();
  const [signingOut, setSigningOut] = useState(false);
  const [locallySignedOut, setLocallySignedOut] = useState(false);
  const signOutInFlightRef = useRef<Promise<boolean> | null>(null);
  const authEpochRef = useRef(0);
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(false);
  const [liveSydneyCommunityVenues, setLiveSydneyCommunityVenues] = useState<
    CommunityVenueRow[]
  >([]);
  const [liveMelbourneCommunityVenues, setLiveMelbourneCommunityVenues] =
    useState<CommunityVenueRow[]>([]);

  useEffect(() => {
    if (!isAuthenticated) {
      setLocallySignedOut(false);
    }
  }, [isAuthenticated]);

  const effectiveAuthenticated =
    isAuthenticated && !signingOut && !locallySignedOut;

  const currentUser = useQuery(
    api.social.currentUser,
    effectiveAuthenticated ? {} : "skip"
  );
  const mySaved = useQuery(
    api.saved.listMine,
    effectiveAuthenticated ? {} : "skip"
  );

  const toggleSaveMut = useMutation(api.saved.toggle);
  const attachMediaMut = useMutation(api.social.attachVenueMedia);
  const submitCommunityVenueMut = useMutation(api.venues.submitCommunityVenue);
  const revokeSessionMut = useMutation(api.social.revokeCurrentSession);

  const bridge: ShareConvexBridge = {
    isLive: true,
    authResolved:
      !authLoading && (!effectiveAuthenticated || currentUser !== undefined),
    savedLoaded:
      !authLoading && (!effectiveAuthenticated || mySaved !== undefined),
    user: effectiveAuthenticated ? (currentUser ?? null) : null,
    googleAuthEnabled,
    savedIds: effectiveAuthenticated ? (mySaved ?? []) : [],
    liveCommunityVenuesByCity: {
      sydney: liveSydneyCommunityVenues,
      melbourne: liveMelbourneCommunityVenues
    },
    onToggleSave: async (venueId, meta) => {
      await toggleSaveMut({
        venueId,
        ...(meta?.folder ? { folder: meta.folder } : {}),
        ...(meta?.note ? { note: meta.note } : {}),
        ...(meta?.sourceLink ? { sourceLink: meta.sourceLink } : {})
      });
    },
    onAttachMedia: async (venueId, payload) => {
      if (payload.tiktok) {
        await attachMediaMut({
          venueId,
          mediaType: "tiktok_video",
          externalId: payload.tiktok.videoId,
          url: payload.tiktok.url,
          embedUrl: payload.tiktok.embedUrl,
          author: payload.tiktok.author,
          caption: payload.tiktok.caption,
          thumbnailUrl: payload.tiktok.thumbnailUrl
        });
      }
      if (payload.reel) {
        await attachMediaMut({
          venueId,
          mediaType: "instagram_reel",
          externalId: payload.reel.shortcode,
          url: payload.reel.url,
          embedUrl: payload.reel.embedUrl,
          author: payload.reel.author,
          caption: payload.reel.caption
        });
      }
      if (payload.youtube) {
        await attachMediaMut({
          venueId,
          mediaType: "youtube_video",
          externalId: payload.youtube.videoId,
          url: payload.youtube.url,
          embedUrl: payload.youtube.embedUrl,
          author: payload.youtube.author,
          caption: payload.youtube.title,
          thumbnailUrl: payload.youtube.thumbnailUrl
        });
      }
    },
    onSubmitCommunityVenue: async (spot) => {
      await submitCommunityVenueMut(spot);
    },
    onGoogleSignIn: async () => {
      authEpochRef.current += 1;
      signOutInFlightRef.current = null;
      setSigningOut(false);
      const res = await signIn("google");
      if (res?.signingIn) {
        setLocallySignedOut(false);
      }
    },
    onPasswordAuth: async (args) => {
      authEpochRef.current += 1;
      signOutInFlightRef.current = null;
      setSigningOut(false);
      const normalizedEmail = args.email.trim().toLowerCase();
      let payload: Record<string, string>;
      if (args.flow === "signUp") {
        payload = {
          email: normalizedEmail,
          password: args.password,
          name: args.displayName?.trim() || "",
          flow: "signUp"
        };
      } else if (args.flow === "signIn") {
        payload = {
          email: normalizedEmail,
          password: args.password,
          flow: "signIn"
        };
      } else if (args.flow === "email-verification") {
        payload = {
          email: normalizedEmail,
          flow: "email-verification",
          ...(args.code !== undefined
            ? { code: args.code.replace(/\s+/g, "") }
            : {})
        };
      } else if (args.flow === "reset") {
        payload = {
          email: normalizedEmail,
          flow: "reset"
        };
      } else {
        payload = {
          email: normalizedEmail,
          flow: "reset-verification",
          code: args.code.replace(/\s+/g, ""),
          newPassword: args.newPassword
        };
      }
      const res = await signIn("password", payload);
      const signingIn = Boolean(res?.signingIn);
      if (signingIn) {
        setLocallySignedOut(false);
      }
      return { signingIn };
    },
    onSignOut: async () => {
      if (signOutInFlightRef.current) {
        return await signOutInFlightRef.current;
      }
      const signOutEpoch = ++authEpochRef.current;
      setSigningOut(true);
      let task!: Promise<boolean>;
      task = (async () => {
        try {
          const result = await performConvexSignOut({
            revokeServerSession: () => revokeSessionMut({}),
            clientSignOut: () => signOut(),
            clearClientAuth: () => convexClient.clearAuth(),
            storageNamespace: convexClient.url,
            shouldSkipLocalCleanup: () => authEpochRef.current !== signOutEpoch
          });
          if (
            !result.localSignOutCompleted &&
            authEpochRef.current === signOutEpoch
          ) {
            setLocallySignedOut(true);
          }
          return result.revokedServer;
        } finally {
          if (authEpochRef.current === signOutEpoch) {
            setSigningOut(false);
          }
          if (signOutInFlightRef.current === task) {
            signOutInFlightRef.current = null;
          }
        }
      })();
      signOutInFlightRef.current = task;
      return await task;
    }
  };

  return (
    <>
      <QueryErrorBoundary>
        <ShareAuthProvidersProbe onChange={setGoogleAuthEnabled} />
      </QueryErrorBoundary>
      <QueryErrorBoundary>
        <ShareCommunityVenuesProbe
          city="sydney"
          onChange={setLiveSydneyCommunityVenues}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary>
        <ShareCommunityVenuesProbe
          city="melbourne"
          onChange={setLiveMelbourneCommunityVenues}
        />
      </QueryErrorBoundary>
      <ShareReceiverView {...props} convex={bridge} />
    </>
  );
}

class ShareConvexErrorBoundary extends React.Component<
  {
    fallbackProps: {
      initialVenues: Venue[];
      initialParams: SharePageSearchParams;
    };
    children: React.ReactNode;
  },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return <ShareReceiverView {...this.props.fallbackProps} />;
    }
    return this.props.children;
  }
}

export function ShareReceiverShell(props: {
  initialVenues: Venue[];
  initialParams: SharePageSearchParams;
}) {
  if (isConvexConfigured()) {
    return (
      <ShareConvexErrorBoundary fallbackProps={props}>
        <ShareConvexConnected {...props} />
      </ShareConvexErrorBoundary>
    );
  }
  return <ShareReceiverView {...props} />;
}
