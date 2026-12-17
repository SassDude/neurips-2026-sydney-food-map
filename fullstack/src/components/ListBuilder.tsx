"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CitySlug } from "@/lib/cities";
import type {
  ListAttachedVideo,
  ListCustomPlace,
  ListPlaceSourcePlatform,
  TriedEntry,
  UserListItem,
  Venue
} from "@/lib/types";
import {
  LIST_CUISINE_OPTIONS,
  MAX_GOOGLE_SYNC_FILES,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ITEMS,
  SAMPLE_IMPORT_CSV_BY_CITY,
  type ParsedImportPlace,
  type ResolvedImportCandidate,
  extractListVideoFromUrl,
  matchPlaceToAtlas,
  parseCsvImport,
  parseGoogleMapsUrl,
  parseImportedFileContent,
  parseInstagramBatchText,
  parseJsonImport,
  parseKmlImport,
  parseTikTokBatchText,
  parseYouTubeBatchText,
  resolvePlacesAgainstAtlas
} from "@/lib/list-import";

type BuilderTab =
  | "atlas"
  | "manual"
  | "google_maps"
  | "tiktok"
  | "instagram"
  | "youtube"
  | "csv";

interface StagedImportState {
  items: ResolvedImportCandidate[];
  selectedIds: Set<string>;
  collections: string[];
  activeCollection: string;
  suggestedTitle?: string;
  warnings: string[];
  detectedFormat: string;
}

const SOURCE_TABS: Array<{ id: BuilderTab; label: string }> = [
  { id: "atlas", label: "Pick from Atlas" },
  { id: "manual", label: "+ Add New Place" },
  { id: "google_maps", label: "Google Maps" },
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram" },
  { id: "youtube", label: "YouTube Shorts" },
  { id: "csv", label: "CSV / Mass Import" }
];

const PLATFORM_BADGE: Record<ListPlaceSourcePlatform, string> = {
  manual: "NEW",
  csv: "CSV",
  google_maps: "MAPS",
  tiktok: "TT",
  instagram: "IG",
  youtube: "YT"
};

export function ListBuilder({
  city = "sydney",
  venues,
  savedIds,
  triedMap,
  userDisplayName,
  mode = "create",
  initialList = null,
  isAuthenticated = true,
  onCreateList,
  onBulkSyncSavedVenues,
  onClose
}: {
  city?: CitySlug;
  venues: Venue[];
  savedIds: Set<string>;
  triedMap: Record<string, TriedEntry>;
  userDisplayName: string;
  mode?: "create" | "edit" | "fork";
  initialList?: UserListItem | null;
  isAuthenticated?: boolean;
  onCreateList: (list: {
    title: string;
    description: string;
    venueIds: string[];
    customPlaces: ListCustomPlace[];
    attachedVideos: ListAttachedVideo[];
    isPublic: boolean;
    collaborative: boolean;
  }) => Promise<boolean | void> | boolean | void;
  onBulkSyncSavedVenues?: (venueIds: string[]) => Promise<void> | void;
  onClose: () => void;
}) {
  const effectiveCity: CitySlug = initialList?.city ?? city;
  const cityLabel = effectiveCity === "melbourne" ? "Melbourne" : "Sydney";
  const defaultNeighborhood =
    effectiveCity === "melbourne" ? "Melbourne CBD" : "Sydney CBD";
  const initialTitle =
    mode === "edit" && initialList
      ? initialList.title
      : mode === "fork" && initialList
        ? `${initialList.title} (Remix)`.slice(0, 80)
        : "";
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialList?.description ?? "");
  const [isPublic, setIsPublic] = useState(
    mode === "edit" && initialList ? initialList.isPublic : isAuthenticated
  );
  const [collaborative, setCollaborative] = useState(
    mode === "edit" && initialList ? Boolean(initialList.collaborative) : false
  );
  const [sourceTab, setSourceTab] = useState<BuilderTab>("atlas");
  const isNonOwnerCoEditor =
    mode === "edit" &&
    Boolean(initialList) &&
    initialList?.isOwner === false &&
    Boolean(initialList?.isCollaborator);

  const [pickedIds, setPickedIds] = useState<string[]>(() => {
    if (initialList) return [...initialList.venueIds];
    return savedIds.size > 0 ? Array.from(savedIds).slice(0, 8) : [];
  });
  const [customPlaces, setCustomPlaces] = useState<ListCustomPlace[]>(() =>
    initialList?.customPlaces ? [...initialList.customPlaces] : []
  );
  const [attachedVideos, setAttachedVideos] = useState<ListAttachedVideo[]>(() =>
    initialList?.attachedVideos ? [...initialList.attachedVideos] : []
  );

  const initKeyRef = useRef<string | null>(null);
  const initialListRef = useRef(initialList);
  initialListRef.current = initialList;
  const savedIdsRef = useRef(savedIds);
  savedIdsRef.current = savedIds;
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;
  const importAbortRef = useRef<AbortController | null>(null);
  const importSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      importAbortRef.current?.abort();
    };
  }, []);

  const beginImportRequest = () => {
    importAbortRef.current?.abort();
    const controller = new AbortController();
    importAbortRef.current = controller;
    importSeqRef.current += 1;
    return { controller, seq: importSeqRef.current };
  };

  useEffect(() => {
    const sessionKey = `${mode}:${initialList?.id ?? "new"}`;
    if (initKeyRef.current === sessionKey) {
      return;
    }
    initKeyRef.current = sessionKey;
    const listSnapshot = initialListRef.current;
    const savedSnapshot = savedIdsRef.current;
    const authSnapshot = isAuthenticatedRef.current;

    if (!listSnapshot) {
      if (mode === "create") {
        setTitle("");
        setDescription("");
        setIsPublic(authSnapshot);
        setCollaborative(false);
        setPickedIds(
          savedSnapshot.size > 0 ? Array.from(savedSnapshot).slice(0, 8) : []
        );
        setCustomPlaces([]);
        setAttachedVideos([]);
      }
      return;
    }
    setTitle(
      mode === "edit"
        ? listSnapshot.title
        : `${listSnapshot.title} (Remix)`.slice(0, 80)
    );
    setDescription(listSnapshot.description);
    setIsPublic(mode === "edit" ? listSnapshot.isPublic : authSnapshot);
    setCollaborative(
      mode === "edit" ? Boolean(listSnapshot.collaborative) : false
    );
    setPickedIds([...listSnapshot.venueIds]);
    setCustomPlaces(
      listSnapshot.customPlaces ? [...listSnapshot.customPlaces] : []
    );
    setAttachedVideos(
      listSnapshot.attachedVideos ? [...listSnapshot.attachedVideos] : []
    );
    setFormErr(null);
    setStagedImport(null);
  }, [mode, initialList?.id]);
  const [pickSearch, setPickSearch] = useState("");

  // Manual place form state
  const [manualName, setManualName] = useState("");
  const [manualNeighborhood, setManualNeighborhood] = useState(defaultNeighborhood);
  const [manualCuisine, setManualCuisine] = useState<string>(LIST_CUISINE_OPTIONS[0]);
  const [manualAddress, setManualAddress] = useState("");
  const [manualLat, setManualLat] = useState<number | undefined>(undefined);
  const [manualLng, setManualLng] = useState<number | undefined>(undefined);
  const [manualNote, setManualNote] = useState("");
  const [manualSourceUrl, setManualSourceUrl] = useState("");
  const [manualPinBusy, setManualPinBusy] = useState(false);
  const [manualAddBusy, setManualAddBusy] = useState(false);
  const [manualStatus, setManualStatus] = useState<string | null>(null);

  // Importer input states
  const [gmapsInput, setGmapsInput] = useState("");
  const [tiktokInput, setTiktokInput] = useState("");
  const [igInput, setIgInput] = useState("");
  const [youtubeInput, setYoutubeInput] = useState("");
  const [csvPasteInput, setCsvPasteInput] = useState("");
  const [dragActive, setDragActive] = useState(false);

  const [importBusy, setImportBusy] = useState(false);
  const [batchPinBusy, setBatchPinBusy] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [stagedImport, setStagedImport] = useState<StagedImportState | null>(
    null
  );
  const [syncMatchedToSaved, setSyncMatchedToSaved] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const customSeq = useRef(0);
  const sourceTabRefs = useRef<Partial<Record<BuilderTab, HTMLButtonElement | null>>>({});

  const venueMap = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues]
  );

  const diningVenues = useMemo(
    () => venues.filter((v) => v.tier !== "hq" && v.tier !== "precinct"),
    [venues]
  );

  const searchableVenues = useMemo(() => {
    const q = pickSearch.trim().toLowerCase();
    return diningVenues
      .filter(
        (v) =>
          !q ||
          v.name.toLowerCase().includes(q) ||
          v.neighborhood.toLowerCase().includes(q) ||
          v.cuisine.toLowerCase().includes(q)
      )
      .slice(0, 28);
  }, [diningVenues, pickSearch]);

  const savedDiningIds = useMemo(
    () =>
      Array.from(savedIds).filter((id) => {
        const v = venueMap.get(id);
        return v && v.tier !== "hq" && v.tier !== "precinct";
      }),
    [savedIds, venueMap]
  );

  const triedDiningIds = useMemo(
    () =>
      Object.keys(triedMap).filter((id) => {
        const v = venueMap.get(id);
        return v && v.tier !== "hq" && v.tier !== "precinct";
      }),
    [triedMap, venueMap]
  );

  const manualAtlasMatch = useMemo(() => {
    const trimmed = manualName.trim();
    if (trimmed.length < 3) return null;
    return matchPlaceToAtlas({ name: trimmed }, diningVenues);
  }, [manualName, diningVenues]);

  const togglePick = (id: string) => {
    setFormErr(null);
    setPickedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const addQuickAtlasSet = (ids: string[], label: string) => {
    if (ids.length === 0) return;
    setFormErr(null);
    setPickedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (next.size >= MAX_IMPORT_ITEMS) break;
        next.add(id);
      }
      return Array.from(next);
    });
    setImportFeedback(`Added ${ids.length} ${label} spots to your list.`);
  };

  const openPreviewStage = (
    items: ResolvedImportCandidate[],
    meta: {
      collections?: string[];
      suggestedTitle?: string;
      warnings?: string[];
      detectedFormat: string;
    }
  ) => {
    setFormErr(null);
    setImportFeedback(null);
    if (meta.suggestedTitle && !title.trim()) {
      setTitle(meta.suggestedTitle.slice(0, 80));
    }
    setStagedImport({
      items,
      selectedIds: new Set(items.map((item) => item.tempId)),
      collections: meta.collections ?? [],
      activeCollection: "All",
      suggestedTitle: meta.suggestedTitle,
      warnings: meta.warnings ?? [],
      detectedFormat: meta.detectedFormat
    });
  };

  const geocodeSingle = async (
    name: string,
    address?: string,
    neighborhood?: string
  ) => {
    const { controller, seq } = beginImportRequest();
    const resp = await fetch("/api/import-list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: importAbortRef.current?.signal ?? controller.signal,
      body: JSON.stringify({
        mode: "geocode_batch",
        city: effectiveCity,
        places: [
          {
            tempId: "single",
            name,
            address: address || undefined,
            neighborhood: neighborhood || undefined
          }
        ]
      })
    });
    if (controller.signal.aborted || seq !== importSeqRef.current) return null;
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      results?: Record<
        string,
        {
          lat: number;
          lng: number;
          address?: string;
          neighborhood?: string;
        } | null
      >;
    };
    if (controller.signal.aborted || seq !== importSeqRef.current) return null;
    return data.results?.single ?? null;
  };

  const handleManualAutoPin = async () => {
    if (manualName.trim().length < 2) return;
    setManualPinBusy(true);
    setManualStatus(null);
    try {
      const geo = await geocodeSingle(
        manualName.trim(),
        manualAddress.trim(),
        manualNeighborhood.trim()
      );
      if (geo) {
        setManualLat(geo.lat);
        setManualLng(geo.lng);
        if (geo.address && !manualAddress.trim()) setManualAddress(geo.address);
        if (geo.neighborhood) setManualNeighborhood(geo.neighborhood);
        setManualStatus(
          `Pinned ${cityLabel} coordinates (${geo.lat.toFixed(4)}, ${geo.lng.toFixed(4)}).`
        );
      } else {
        setManualStatus(
          `Could not match an exact ${cityLabel} street pin — you can still add the place unpinned.`
        );
      }
    } catch {
      setManualStatus("Geocoder unavailable right now; place can still be added.");
    } finally {
      setManualPinBusy(false);
    }
  };

  const handleAddManualPlace = async () => {
    const cleanName = manualName.trim();
    if (cleanName.length < 2) {
      setManualStatus("Enter a place name (at least 2 characters).");
      return;
    }
    setFormErr(null);
    setManualStatus(null);
    setManualAddBusy(true);
    try {
      let lat = manualLat;
      let lng = manualLng;
      let address = manualAddress.trim() || undefined;
      let neighborhood = manualNeighborhood.trim() || undefined;

      if (lat === undefined || lng === undefined) {
        try {
          const geo = await geocodeSingle(cleanName, address, neighborhood);
          if (geo) {
            lat = geo.lat;
            lng = geo.lng;
            if (!address && geo.address) address = geo.address;
            if (!neighborhood && geo.neighborhood) neighborhood = geo.neighborhood;
          }
        } catch {
          // Non-fatal fallback: add unpinned custom place
        }
      }

      const duplicate = customPlaces.some(
        (p) => p.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (duplicate) {
        setManualStatus(`"${cleanName}" is already in your staged places.`);
        return;
      }

      customSeq.current += 1;
      const newPlace: ListCustomPlace = {
        id: `manual-${Date.now()}-${customSeq.current}`,
        name: cleanName.slice(0, 100),
        ...(neighborhood ? { neighborhood: neighborhood.slice(0, 60) } : {}),
        ...(manualCuisine ? { cuisine: manualCuisine } : {}),
        ...(address ? { address: address.slice(0, 160) } : {}),
        ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
        ...(manualNote.trim() ? { note: manualNote.trim().slice(0, 280) } : {}),
        ...(manualSourceUrl.trim()
          ? { sourceUrl: manualSourceUrl.trim().slice(0, 350) }
          : {}),
        sourcePlatform: "manual"
      };

      setCustomPlaces((prev) => [...prev, newPlace].slice(0, MAX_IMPORT_ITEMS));
      if (manualSourceUrl.trim()) {
        const extracted = extractListVideoFromUrl(manualSourceUrl.trim(), {
          placeName: newPlace.name,
          ...(manualNote.trim() ? { caption: manualNote.trim().slice(0, 280) } : {})
        });
        if (extracted) {
          setAttachedVideos((prev) => {
            const key = `${extracted.platform}:${extracted.externalId}`;
            if (
              prev.some((v) => `${v.platform}:${v.externalId}` === key) ||
              prev.length >= 60
            ) {
              return prev;
            }
            return [...prev, extracted];
          });
        }
      }
      setManualName("");
      setManualAddress("");
      setManualLat(undefined);
      setManualLng(undefined);
      setManualNote("");
      setManualSourceUrl("");
      setManualStatus(
        lat !== undefined
          ? `Added "${newPlace.name}" (pinned on map).`
          : `Added "${newPlace.name}" to your list.`
      );
    } finally {
      setManualAddBusy(false);
    }
  };

  const handleGoogleMapsLinkImport = async () => {
    const urls = gmapsInput
      .split(/[\r\n]+/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (urls.length === 0) {
      setImportFeedback("Paste at least one Google Maps URL above.");
      return;
    }

    const validUrls = urls.filter((u) => Boolean(parseGoogleMapsUrl(u)));
    if (validUrls.length === 0) {
      setImportFeedback(
        "No valid Google Maps links detected (supports google.com/maps, maps.app.goo.gl, and Google My Maps)."
      );
      return;
    }

    const { controller, seq } = beginImportRequest();
    setImportBusy(true);
    setImportFeedback(null);
    try {
      const resp = await fetch("/api/import-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode: "google_maps",
          city: effectiveCity,
          urls: validUrls.slice(0, 25)
        })
      });
      if (controller.signal.aborted || seq !== importSeqRef.current) return;
      const data = (await resp.json()) as {
        error?: string;
        items?: ResolvedImportCandidate[];
        suggestedTitle?: string;
        warnings?: string[];
      };
      if (controller.signal.aborted || seq !== importSeqRef.current) return;
      if (!resp.ok) {
        setImportFeedback(data.error || "Could not import Google Maps links.");
        return;
      }
      openPreviewStage(data.items ?? [], {
        suggestedTitle: data.suggestedTitle,
        warnings: data.warnings,
        detectedFormat: "google_maps_links"
      });
    } catch (err) {
      if ((err as Error)?.name === "AbortError" || controller.signal.aborted) return;
      setImportFeedback("Network error resolving Google Maps links.");
    } finally {
      if (seq === importSeqRef.current) {
        setImportBusy(false);
      }
    }
  };

  const handleTikTokLinkImport = async () => {
    const { entries, warnings } = parseTikTokBatchText(tiktokInput);
    if (entries.length === 0) {
      setImportFeedback(
        warnings[0] || "Paste at least one TikTok video or collection URL."
      );
      return;
    }

    const { controller, seq } = beginImportRequest();
    setImportBusy(true);
    setImportFeedback(null);
    try {
      const resp = await fetch("/api/import-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode: "tiktok",
          city: effectiveCity,
          entries: entries.slice(0, 25)
        })
      });
      if (controller.signal.aborted || seq !== importSeqRef.current) return;
      const data = (await resp.json()) as {
        error?: string;
        items?: ResolvedImportCandidate[];
        suggestedTitle?: string;
        warnings?: string[];
      };
      if (controller.signal.aborted || seq !== importSeqRef.current) return;
      if (!resp.ok) {
        setImportFeedback(data.error || "Could not import TikTok links.");
        return;
      }
      openPreviewStage(data.items ?? [], {
        suggestedTitle: data.suggestedTitle,
        warnings: [...warnings, ...(data.warnings ?? [])],
        detectedFormat: "tiktok_links"
      });
    } catch (err) {
      if ((err as Error)?.name === "AbortError" || controller.signal.aborted) return;
      setImportFeedback("Network error resolving TikTok links.");
    } finally {
      if (seq === importSeqRef.current) {
        setImportBusy(false);
      }
    }
  };

  const handleInstagramLinkImport = async () => {
    const bundle = parseInstagramBatchText(igInput);
    if (bundle.items.length === 0) {
      setImportFeedback("Paste at least one Instagram link, @handle, or spot name.");
      return;
    }

    const { controller, seq } = beginImportRequest();
    setImportBusy(true);
    setImportFeedback(null);
    try {
      const resp = await fetch("/api/import-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode: "instagram",
          city: effectiveCity,
          entries: bundle.items.slice(0, 100).map((item) => ({
            url: item.sourceUrl,
            handle: item.instagramHandle,
            hint: item.name,
            collectionName: item.collectionName
          }))
        })
      });
      if (controller.signal.aborted || seq !== importSeqRef.current) return;
      const data = (await resp.json()) as {
        error?: string;
        items?: ResolvedImportCandidate[];
        warnings?: string[];
      };
      if (controller.signal.aborted || seq !== importSeqRef.current) return;
      if (!resp.ok) {
        setImportFeedback(data.error || "Could not match Instagram saves.");
        return;
      }
      openPreviewStage(data.items ?? [], {
        warnings: [...bundle.warnings, ...(data.warnings ?? [])],
        detectedFormat: "instagram_links"
      });
    } catch (err) {
      if ((err as Error)?.name === "AbortError" || controller.signal.aborted) return;
      // Fallback to offline atlas matching
      const resolved = resolvePlacesAgainstAtlas(bundle.items, diningVenues);
      openPreviewStage(resolved, {
        warnings: bundle.warnings,
        detectedFormat: "instagram_links"
      });
    } finally {
      if (seq === importSeqRef.current) {
        setImportBusy(false);
      }
    }
  };

  const handleYouTubeLinkImport = async () => {
    const { entries, warnings } = parseYouTubeBatchText(youtubeInput);
    if (entries.length === 0) {
      setImportFeedback(
        warnings[0] || "Paste at least one YouTube Shorts or YouTube video URL."
      );
      return;
    }

    const { controller, seq } = beginImportRequest();
    setImportBusy(true);
    setImportFeedback(null);
    try {
      const resp = await fetch("/api/import-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode: "youtube",
          city: effectiveCity,
          entries: entries.slice(0, 25)
        })
      });
      if (controller.signal.aborted || seq !== importSeqRef.current) return;
      const data = (await resp.json()) as {
        error?: string;
        items?: ResolvedImportCandidate[];
        warnings?: string[];
      };
      if (controller.signal.aborted || seq !== importSeqRef.current) return;
      if (!resp.ok) {
        setImportFeedback(data.error || "Could not import YouTube links.");
        return;
      }
      openPreviewStage(data.items ?? [], {
        warnings: [...warnings, ...(data.warnings ?? [])],
        detectedFormat: "youtube_shorts_links"
      });
    } catch (err) {
      if ((err as Error)?.name === "AbortError" || controller.signal.aborted) return;
      setImportFeedback("Network error resolving YouTube links.");
    } finally {
      if (seq === importSeqRef.current) {
        setImportBusy(false);
      }
    }
  };

  const handleFileUpload = async (
    file: File,
    hintTab?: "google_maps" | "tiktok" | "instagram" | "csv"
  ) => {
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setImportFeedback(
        `File "${file.name}" exceeds the 5 MB import size limit.`
      );
      return;
    }
    setImportBusy(true);
    setImportFeedback(null);
    try {
      const text = await file.text();
      const bundle = parseImportedFileContent(file.name, text);

      // For TikTok exports with raw URLs, enrich up to 25 videos via official oEmbed
      if (
        (hintTab === "tiktok" ||
          bundle.detectedFormat === "tiktok_export_json" ||
          bundle.detectedFormat === "tiktok_export_txt") &&
        bundle.items.length > 0
      ) {
        const toEnrich = bundle.items
          .filter((item) => Boolean(item.sourceUrl))
          .slice(0, 25)
          .map((item) => ({
            url: item.sourceUrl!,
            hint: /^TikTok Saved #/i.test(item.name) ? undefined : item.name
          }));

        if (toEnrich.length > 0) {
          const { controller, seq } = beginImportRequest();
          try {
            const resp = await fetch("/api/import-list", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
              body: JSON.stringify({
                mode: "tiktok",
                city: effectiveCity,
                entries: toEnrich
              })
            });
            if (controller.signal.aborted || seq !== importSeqRef.current) return;
            if (resp.ok) {
              const data = (await resp.json()) as {
                items?: ResolvedImportCandidate[];
                warnings?: string[];
              };
              const enrichedItems = data.items ?? [];
              const extraRemainder = resolvePlacesAgainstAtlas(
                bundle.items.slice(25),
                diningVenues
              );
              openPreviewStage([...enrichedItems, ...extraRemainder], {
                collections: bundle.collections,
                suggestedTitle: bundle.suggestedTitle,
                warnings: [...bundle.warnings, ...(data.warnings ?? [])],
                detectedFormat: bundle.detectedFormat
              });
              return;
            }
          } catch {
            // Fall through to local resolution
          }
        }
      }

      const resolved = resolvePlacesAgainstAtlas(bundle.items, diningVenues);
      openPreviewStage(resolved, {
        collections: bundle.collections,
        suggestedTitle: bundle.suggestedTitle,
        warnings: bundle.warnings,
        detectedFormat: bundle.detectedFormat
      });
    } catch {
      setImportFeedback(`Could not read "${file.name}".`);
    } finally {
      setImportBusy(false);
    }
  };

  const handleMultiFileUpload = async (
    fileList: FileList,
    hintTab?: "google_maps" | "tiktok" | "instagram" | "csv"
  ) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    if (files.length === 1) {
      await handleFileUpload(files[0], hintTab);
      return;
    }
    setImportBusy(true);
    setImportFeedback(null);
    try {
      const mergedItems: ParsedImportPlace[] = [];
      const mergedCollections = new Set<string>();
      const warnings: string[] = [];
      let detectedFormat = "multi_file_import";
      if (files.length > MAX_GOOGLE_SYNC_FILES) {
        warnings.push(
          `Processed the first ${MAX_GOOGLE_SYNC_FILES} files (${files.length - MAX_GOOGLE_SYNC_FILES} extra files skipped).`
        );
      }
      for (const file of files.slice(0, MAX_GOOGLE_SYNC_FILES)) {
        if (file.size > MAX_IMPORT_FILE_BYTES) {
          warnings.push(`Skipped "${file.name}" (exceeds 5 MB size limit).`);
          continue;
        }
        const text = await file.text();
        const bundle = parseImportedFileContent(file.name, text);
        if (bundle.detectedFormat) detectedFormat = bundle.detectedFormat;
        for (const w of bundle.warnings) {
          if (!warnings.includes(w)) warnings.push(w);
        }
        const fileCol =
          bundle.suggestedTitle ||
          file.name
            .replace(/\.[^.]+$/, "")
            .replace(/[_-]+/g, " ")
            .trim();
        for (const c of bundle.collections ?? []) mergedCollections.add(c);
        if (fileCol && !/^(saved places|saved|timeline|reviews)$/i.test(fileCol)) {
          mergedCollections.add(fileCol);
        }
        for (const item of bundle.items) {
          mergedItems.push({
            ...item,
            collectionName: item.collectionName || fileCol
          });
        }
      }
      const resolved = resolvePlacesAgainstAtlas(mergedItems, diningVenues);
      openPreviewStage(resolved, {
        collections: Array.from(mergedCollections),
        warnings,
        detectedFormat: `multi_file_${detectedFormat}`
      });
    } catch {
      setImportFeedback("Could not read one or more selected files.");
    } finally {
      setImportBusy(false);
    }
  };

  const handleCsvTextParse = () => {
    const trimmed = csvPasteInput.trim();
    if (!trimmed) {
      setImportFeedback("Paste CSV rows, KML, JSON, or a list of places.");
      return;
    }
    const bundle =
      trimmed.startsWith("<kml") || /<Placemark\b/i.test(trimmed.slice(0, 2000))
        ? parseKmlImport(trimmed)
        : trimmed.startsWith("{") || trimmed.startsWith("[")
          ? parseJsonImport(trimmed)
          : parseCsvImport(trimmed);
    const resolved = resolvePlacesAgainstAtlas(bundle.items, diningVenues);
    openPreviewStage(resolved, {
      collections: bundle.collections,
      suggestedTitle: bundle.suggestedTitle,
      warnings: bundle.warnings,
      detectedFormat: bundle.detectedFormat
    });
  };

  const handleDownloadSampleCsv = () => {
    const blob = new Blob([SAMPLE_IMPORT_CSV_BY_CITY[effectiveCity]], {
      type: "text/csv;charset=utf-8;"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wheresgood-${effectiveCity}-sample-import.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const visibleStagedItems = useMemo(() => {
    if (!stagedImport) return [];
    if (stagedImport.activeCollection === "All") return stagedImport.items;
    return stagedImport.items.filter(
      (i) => i.collectionName === stagedImport.activeCollection
    );
  }, [stagedImport]);

  const unpinnedVisibleCount = useMemo(
    () =>
      visibleStagedItems.filter(
        (item) =>
          stagedImport?.selectedIds.has(item.tempId) &&
          !item.matchedVenueId &&
          (item.lat === undefined || item.lng === undefined)
      ).length,
    [visibleStagedItems, stagedImport?.selectedIds]
  );

  const handleAutoPinStaged = async () => {
    if (!stagedImport) return;
    const targets = visibleStagedItems.filter(
      (item) =>
        stagedImport.selectedIds.has(item.tempId) &&
        !item.matchedVenueId &&
        (item.lat === undefined || item.lng === undefined) &&
        item.name.trim().length >= 2
    );
    if (targets.length === 0) return;

    setBatchPinBusy(true);
    try {
      const mergedResults: Record<
        string,
        {
          lat: number;
          lng: number;
          address?: string;
          neighborhood?: string;
        } | null
      > = {};
      const { controller, seq } = beginImportRequest();
      for (let i = 0; i < targets.length; i += 20) {
        const chunk = targets.slice(i, i + 20);
        const resp = await fetch("/api/import-list", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            mode: "geocode_batch",
            city: effectiveCity,
            places: chunk.map((c) => ({
              tempId: c.tempId,
              name: c.name,
              address: c.address,
              neighborhood: c.neighborhood
            }))
          })
        });
        if (controller.signal.aborted || seq !== importSeqRef.current) return;
        if (resp.ok) {
          const data = (await resp.json()) as {
            results?: typeof mergedResults;
          };
          Object.assign(mergedResults, data.results ?? {});
        }
      }

      const pinnedCount = Object.values(mergedResults).filter(Boolean).length;
      setStagedImport((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          items: prev.items.map((item) => {
            const g = mergedResults[item.tempId];
            if (!g) return item;
            return {
              ...item,
              lat: g.lat,
              lng: g.lng,
              address: item.address || g.address,
              neighborhood: item.neighborhood || g.neighborhood
            };
          })
        };
      });
      setImportFeedback(
        pinnedCount > 0
          ? `Pinned ${pinnedCount} spot${pinnedCount === 1 ? "" : "s"} inside ${cityLabel}.`
          : `Could not match exact ${cityLabel} street coordinates for those names.`
      );
    } catch {
      setImportFeedback("Batch geocoding failed right now.");
    } finally {
      setBatchPinBusy(false);
    }
  };

  const handleApplyStagedImport = () => {
    if (!stagedImport) return;
    const selected = stagedImport.items.filter((item) =>
      stagedImport.selectedIds.has(item.tempId)
    );
    if (selected.length === 0) return;

    const nextPicked = new Set(pickedIds);
    const nextCustom = [...customPlaces];
    const seenCustomNames = new Set(
      nextCustom.map((p) => p.name.toLowerCase())
    );
    const nextVideos = [...attachedVideos];
    const seenVideoKeys = new Set(
      nextVideos.map((v) => `${v.platform}:${v.externalId}`)
    );

    let atlasAdded = 0;
    let customAdded = 0;
    let videosAdded = 0;

    for (const item of selected) {
      if (item.sourceUrl && nextVideos.length < 60) {
        const matchedVenue = item.matchedVenueId
          ? venueMap.get(item.matchedVenueId)
          : undefined;
        const extractedVideo = extractListVideoFromUrl(item.sourceUrl, {
          placeName: matchedVenue?.name || item.name.trim().slice(0, 100),
          ...(matchedVenue ? { venueId: matchedVenue.id } : {}),
          ...(item.authorName ? { author: item.authorName } : {}),
          ...(item.note ? { caption: item.note } : {}),
          ...(item.thumbnailUrl ? { thumbnailUrl: item.thumbnailUrl } : {})
        });
        if (extractedVideo) {
          const vKey = `${extractedVideo.platform}:${extractedVideo.externalId}`;
          if (!seenVideoKeys.has(vKey)) {
            seenVideoKeys.add(vKey);
            nextVideos.push(extractedVideo);
            videosAdded += 1;
          }
        }
      }

      if (item.matchedVenueId && venueMap.has(item.matchedVenueId)) {
        if (!nextPicked.has(item.matchedVenueId) && nextPicked.size < MAX_IMPORT_ITEMS) {
          nextPicked.add(item.matchedVenueId);
          atlasAdded += 1;
        }
        continue;
      }

      const cleanName = item.name.trim().slice(0, 100);
      if (!cleanName || seenCustomNames.has(cleanName.toLowerCase())) continue;
      if (nextCustom.length >= MAX_IMPORT_ITEMS) break;

      seenCustomNames.add(cleanName.toLowerCase());
      customSeq.current += 1;
      nextCustom.push({
        id: `imp-${Date.now()}-${customSeq.current}`,
        name: cleanName,
        ...(item.neighborhood ? { neighborhood: item.neighborhood } : {}),
        ...(item.cuisine ? { cuisine: item.cuisine } : {}),
        ...(item.address ? { address: item.address } : {}),
        ...(typeof item.lat === "number" && typeof item.lng === "number"
          ? { lat: item.lat, lng: item.lng }
          : {}),
        ...(item.note ? { note: item.note } : {}),
        ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
        sourcePlatform: item.sourcePlatform
      });
      customAdded += 1;
    }

    setPickedIds(Array.from(nextPicked));
    setCustomPlaces(nextCustom);
    setAttachedVideos(nextVideos);
    if (syncMatchedToSaved && onBulkSyncSavedVenues) {
      const matchedIds = selected
        .map((item) => item.matchedVenueId)
        .filter((id): id is string => Boolean(id && venueMap.has(id)));
      if (matchedIds.length > 0) {
        void onBulkSyncSavedVenues(matchedIds);
      }
    }
    setStagedImport(null);
    setImportFeedback(
      `Added ${atlasAdded} Atlas match${atlasAdded === 1 ? "" : "es"} and ${customAdded} custom place${customAdded === 1 ? "" : "s"}${
        videosAdded > 0
          ? ` (+${videosAdded} video${videosAdded === 1 ? "" : "s"} preserved for Watch Mode)`
          : ""
      } to your list.`
    );
  };

  const totalSpotsCount = pickedIds.length + customPlaces.length;

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || totalSpotsCount === 0) {
      setFormErr(
        "Enter a list title and add at least 1 restaurant or imported spot."
      );
      return;
    }
    setFormErr(null);
    setPublishing(true);
    try {
      const res = await onCreateList({
        title: title.trim(),
        description:
          description.trim() ||
          `Curated ${cityLabel} food list by ${userDisplayName || "a diner"}.`,
        venueIds: pickedIds,
        customPlaces,
        attachedVideos,
        isPublic,
        collaborative
      });
      if (res === false) return;
      setTitle("");
      setDescription("");
      setPickedIds([]);
      setCustomPlaces([]);
      setAttachedVideos([]);
      setStagedImport(null);
      onClose();
    } finally {
      setPublishing(false);
    }
  };

  return (
    <form
      onSubmit={handlePublish}
      className="anim-arc-in rounded-2xl border border-line-strong bg-surface p-5 shadow-card space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-ink">
            {mode === "edit"
              ? "Edit Custom List"
              : mode === "fork"
                ? "Remix List"
                : "Create & Publish a Custom Food List"}
          </h2>
          <p className="text-[11px] text-muted">
            {mode === "fork" && initialList
              ? `Cloning spots from ${initialList.authorHandle} into your own customizable list.`
              : "Pick Atlas spots, add new places, or mass import from Google Maps, TikTok, Instagram, YouTube Shorts, or CSV."}
          </p>
        </div>
        {isNonOwnerCoEditor && initialList ? (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-matcha-border bg-matcha-soft px-3 py-1 text-xs font-semibold text-matcha-ink">
            👥 Co-editing {initialList.authorHandle}&apos;s list
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full bg-subtle p-1 border border-line text-xs font-semibold">
              <button
                type="button"
                aria-pressed={isPublic}
                onClick={() => setIsPublic(true)}
                className={`min-h-[44px] sm:min-h-[32px] rounded-full px-3 py-1 transition ${
                  isPublic ? "bg-ink text-white" : "text-muted"
                }`}
              >
                Public (Upvotable)
              </button>
              <button
                type="button"
                aria-pressed={!isPublic}
                onClick={() => setIsPublic(false)}
                className={`min-h-[44px] sm:min-h-[32px] rounded-full px-3 py-1 transition ${
                  !isPublic ? "bg-ink text-white" : "text-muted"
                }`}
              >
                Private (Only You)
              </button>
            </div>
            <button
              type="button"
              onClick={() => setCollaborative((v) => !v)}
              aria-pressed={collaborative}
              className={`btn-press shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[34px] rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                collaborative
                  ? "bg-matcha text-white border-matcha"
                  : "bg-subtle text-muted border-line hover:border-ink hover:text-ink"
              }`}
            >
              {collaborative
                ? "✓ Collaborative (Co-Editors)"
                : "+ Collaborative (Co-Editors)"}
            </button>
          </div>
        )}
      </div>

      {!isAuthenticated && !isNonOwnerCoEditor && (
        <p
          className={`rounded-xl border px-3 py-1.5 text-[11px] font-medium ${
            !isPublic && !collaborative
              ? "border-matcha-border bg-matcha-soft/60 text-matcha-ink"
              : "border-accent/25 bg-accent-soft/60 text-accent-ink"
          }`}
        >
          {!isPublic && !collaborative
            ? "Saves right on this device with a 1-tap share link — no account required."
            : "Publishing publicly or collaborating requires quick sign-in — switch to Private to save locally now."}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="text"
          required
          aria-label="List title"
          maxLength={80}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="List title (e.g. Best Post-Poster Late Bites Near ICC)"
          className="rounded-xl border border-line-strong bg-subtle px-3 py-2.5 text-base sm:text-xs text-ink"
        />
        <input
          type="text"
          aria-label="Short description or vibe"
          maxLength={280}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short description / vibe"
          className="rounded-xl border border-line-strong bg-subtle px-3 py-2.5 text-base sm:text-xs text-ink"
        />
      </div>

      {/* Source Mode Tabs */}
      <div
        role="tablist"
        aria-label="List place sources"
        className="flex flex-nowrap sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar border-b border-line pb-2.5"
      >
        {SOURCE_TABS.map((t, idx) => {
          const active = sourceTab === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => {
                sourceTabRefs.current[t.id] = el;
              }}
              id={`list-src-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls="list-src-tabpanel"
              tabIndex={active ? 0 : -1}
              onClick={() => {
                setSourceTab(t.id);
                setImportFeedback(null);
              }}
              onKeyDown={(e) => {
                let nextIdx: number | null = null;
                if (e.key === "ArrowRight") {
                  nextIdx = (idx + 1) % SOURCE_TABS.length;
                } else if (e.key === "ArrowLeft") {
                  nextIdx = (idx - 1 + SOURCE_TABS.length) % SOURCE_TABS.length;
                } else if (e.key === "Home") {
                  nextIdx = 0;
                } else if (e.key === "End") {
                  nextIdx = SOURCE_TABS.length - 1;
                }
                if (nextIdx !== null) {
                  e.preventDefault();
                  const nextTab = SOURCE_TABS[nextIdx];
                  setSourceTab(nextTab.id);
                  setImportFeedback(null);
                  sourceTabRefs.current[nextTab.id]?.focus();
                }
              }}
              className={`btn-press shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[34px] rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                active
                  ? "bg-ink text-white border-ink"
                  : "bg-subtle text-ink border-line hover:border-ink"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id="list-src-tabpanel"
        aria-labelledby={`list-src-tab-${sourceTab}`}
      >
      {/* Tab 1: Pick from Atlas */}
      {sourceTab === "atlas" && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-ink">
                Atlas spots ({pickedIds.length} picked)
              </span>
              {savedDiningIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => addQuickAtlasSet(savedDiningIds, "Saved")}
                  className="btn-press min-h-[44px] sm:min-h-[32px] rounded-full border border-line bg-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink hover:border-ink"
                >
                  + Saved ({savedDiningIds.length})
                </button>
              )}
              {triedDiningIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => addQuickAtlasSet(triedDiningIds, "Tried")}
                  className="btn-press min-h-[44px] sm:min-h-[32px] rounded-full border border-matcha-border bg-matcha-soft px-2.5 py-0.5 text-[11px] font-semibold text-matcha-ink hover:border-matcha"
                >
                  + Tried ({triedDiningIds.length})
                </button>
              )}
            </div>
            <input
              type="search"
              aria-label="Filter Atlas venues"
              value={pickSearch}
              onChange={(e) => setPickSearch(e.target.value)}
              placeholder="Filter venues, suburb, cuisine..."
              className="rounded-lg border border-line-strong bg-subtle px-2.5 py-1 text-base sm:text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto p-1">
            {searchableVenues.map((v) => {
              const picked = pickedIds.includes(v.id);
              return (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={picked}
                  onClick={() => togglePick(v.id)}
                  className={`btn-press min-h-[44px] sm:min-h-[32px] rounded-full px-3 py-1 text-xs font-medium border ${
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
      )}

      {/* Tab 2: Add New Custom Place */}
      {sourceTab === "manual" && (
        <div className="rounded-xl border border-line bg-subtle/60 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              aria-label="Custom place name"
              maxLength={100}
              value={manualName}
              onChange={(e) => {
                setManualName(e.target.value);
                setManualLat(undefined);
                setManualLng(undefined);
              }}
              placeholder="Place name * (e.g. Ragazzi Wine and Pasta)"
              className="rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
            <input
              type="text"
              aria-label="Custom place neighborhood"
              maxLength={60}
              value={manualNeighborhood}
              onChange={(e) => setManualNeighborhood(e.target.value)}
              placeholder="Neighborhood (e.g. Surry Hills)"
              className="rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
            <select
              aria-label="Custom place cuisine"
              value={manualCuisine}
              onChange={(e) => setManualCuisine(e.target.value)}
              className="rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            >
              {LIST_CUISINE_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {manualAtlasMatch && (
            <div className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-matcha-ink">
              <span>
                Already in {cityLabel} Atlas:{" "}
                <strong>{manualAtlasMatch.venue.name}</strong> (
                {manualAtlasMatch.venue.neighborhood})
              </span>
              <button
                type="button"
                onClick={() => {
                  if (!pickedIds.includes(manualAtlasMatch.venue.id)) {
                    setPickedIds((prev) => [...prev, manualAtlasMatch.venue.id]);
                  }
                  setManualName("");
                  setManualAddress("");
                  setManualLat(undefined);
                  setManualLng(undefined);
                  setManualStatus(
                    `Picked "${manualAtlasMatch.venue.name}" from ${cityLabel} Atlas.`
                  );
                }}
                className="btn-press min-h-[44px] sm:min-h-[32px] rounded-lg bg-ink px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                Pick from Atlas instead
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              aria-label="Custom place street address"
              maxLength={160}
              value={manualAddress}
              onChange={(e) => {
                setManualAddress(e.target.value);
                setManualLat(undefined);
                setManualLng(undefined);
              }}
              placeholder={
                effectiveCity === "melbourne"
                  ? "Street address (optional, e.g. 119 Rose St, Fitzroy)"
                  : "Street address (optional, e.g. 2-6 Angel Pl, Sydney)"
              }
              className="flex-1 min-w-[200px] rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
            <button
              type="button"
              onClick={handleManualAutoPin}
              disabled={manualPinBusy || manualName.trim().length < 2}
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
            >
              {manualPinBusy ? "Pinning..." : "Auto-Pin Map"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              aria-label="Custom place note"
              maxLength={280}
              value={manualNote}
              onChange={(e) => setManualNote(e.target.value)}
              placeholder="Note / what to order (optional)"
              className="rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
            <input
              type="url"
              aria-label="Custom place source URL"
              maxLength={350}
              value={manualSourceUrl}
              onChange={(e) => setManualSourceUrl(e.target.value)}
              placeholder="Google Maps / Instagram / TikTok URL (optional)"
              className="rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted">
              {manualLat !== undefined && manualLng !== undefined
                ? `Pinned: ${manualLat.toFixed(4)}, ${manualLng.toFixed(4)}`
                : "New places are added to this list even if not in the main Atlas yet."}
            </span>
            <button
              type="button"
              onClick={handleAddManualPlace}
              disabled={manualAddBusy || manualName.trim().length < 2}
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
            >
              {manualAddBusy ? "Adding..." : "+ Add Place to List"}
            </button>
          </div>

          {manualStatus && (
            <p
              role="status"
              aria-live="polite"
              className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 text-xs font-semibold text-matcha-ink"
            >
              {manualStatus}
            </p>
          )}
        </div>
      )}

      {/* Tab 3: Google Maps */}
      {sourceTab === "google_maps" && (
        <div className="rounded-xl border border-line bg-subtle/60 p-4 space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="list-gmaps-input" className="block text-xs font-semibold text-ink">
              Paste Google Maps List, My Maps, or Place URLs (one per line)
            </label>
            <textarea
              id="list-gmaps-input"
              rows={3}
              value={gmapsInput}
              onChange={(e) => setGmapsInput(e.target.value)}
              placeholder={
                "https://www.google.com/maps/d/edit?mid=...\nhttps://maps.app.goo.gl/...\nhttps://www.google.com/maps/place/Single+O/@-33.88118,151.209681"
              }
              className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGoogleMapsLinkImport}
              disabled={importBusy || !gmapsInput.trim()}
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
            >
              {importBusy ? "Importing..." : "Import Google Maps Links"}
            </button>
            <label className="btn-press cursor-pointer focus-within:outline-none focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink">
              Upload Takeout CSV / JSON / KML
              <input
                type="file"
                multiple
                accept=".csv,.json,.geojson,.kml,.txt"
                onChange={(e) => {
                  const fl = e.target.files;
                  if (fl && fl.length > 0) void handleMultiFileUpload(fl, "google_maps");
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>
          </div>

          <p className="text-[11px] text-muted leading-relaxed">
            Google Takeout tip: export saved lists at{" "}
            <code className="font-mono">takeout.google.com</code> →{" "}
            <strong>Saved</strong> → drop your Saved CSV,{" "}
            <code className="font-mono">Saved Places.json</code>, or My Maps{" "}
            <code className="font-mono">.kml</code> file here.
          </p>
        </div>
      )}

      {/* Tab 4: TikTok */}
      {sourceTab === "tiktok" && (
        <div className="rounded-xl border border-line bg-subtle/60 p-4 space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="list-tiktok-input" className="block text-xs font-semibold text-ink">
              Paste TikTok Collection URL or Video Links (optional{" "}
              <code className="font-mono"> - Place Name</code> hint per line)
            </label>
            <textarea
              id="list-tiktok-input"
              rows={3}
              value={tiktokInput}
              onChange={(e) => setTiktokInput(e.target.value)}
              placeholder={
                "https://www.tiktok.com/@creator/video/7456123456789012345 - Ho Jiak Haymarket\nhttps://www.tiktok.com/@user/collection/sydney-food-7400000000000000000"
              }
              className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTikTokLinkImport}
              disabled={importBusy || !tiktokInput.trim()}
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
            >
              {importBusy ? "Resolving TikTok..." : "Import from TikTok"}
            </button>
            <label className="btn-press cursor-pointer focus-within:outline-none focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink">
              Upload TikTok Export (JSON / TXT)
              <input
                type="file"
                accept=".json,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileUpload(f, "tiktok");
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>
          </div>

          <p className="text-[11px] text-muted leading-relaxed">
            Video captions &amp; roundup posts are matched against the {cityLabel} Atlas automatically, or upload{" "}
            <code className="font-mono">user_data_tiktok.json</code> /{" "}
            <code className="font-mono">Favorite Videos.txt</code> from TikTok Settings → Download your data.
          </p>
        </div>
      )}

      {/* Tab 5: Instagram */}
      {sourceTab === "instagram" && (
        <div className="rounded-xl border border-line bg-subtle/60 p-4 space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="list-ig-input" className="block text-xs font-semibold text-ink">
              Paste Instagram Reel / Post URLs or @handles (optional{" "}
              <code className="font-mono"> - Place Name</code>)
            </label>
            <textarea
              id="list-ig-input"
              rows={3}
              value={igInput}
              onChange={(e) => setIgInput(e.target.value)}
              placeholder={
                "https://www.instagram.com/reel/C5YyXcuxKHM/ - Bistecca\n@ragazziwineandpasta - Ragazzi Wine and Pasta"
              }
              className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleInstagramLinkImport}
              disabled={importBusy || !igInput.trim()}
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
            >
              {importBusy ? "Matching..." : "Import Instagram Saves"}
            </button>
            <label className="btn-press cursor-pointer focus-within:outline-none focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink">
              Upload IG Saved Export (JSON / HTML)
              <input
                type="file"
                accept=".json,.html,.htm,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileUpload(f, "instagram");
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>
          </div>

          <p className="text-[11px] text-muted leading-relaxed">
            Meta Export: Instagram → Accounts Center → Your information → Download (JSON or HTML) → drop{" "}
            <code className="font-mono">saved_collections.json</code> or{" "}
            <code className="font-mono">saved_posts.json</code> to filter by collection.
          </p>
        </div>
      )}

      {/* Tab 6: YouTube Shorts */}
      {sourceTab === "youtube" && (
        <div className="rounded-xl border border-line bg-subtle/60 p-4 space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="list-yt-input" className="block text-xs font-semibold text-ink">
              Paste YouTube Shorts or Video URLs (optional{" "}
              <code className="font-mono"> - Place Name</code> hint per line)
            </label>
            <textarea
              id="list-yt-input"
              rows={3}
              value={youtubeInput}
              onChange={(e) => setYoutubeInput(e.target.value)}
              placeholder={
                "https://www.youtube.com/shorts/05VSumFQxIY - Bistecca\nhttps://www.youtube.com/shorts/WEHBtGwPzIs"
              }
              className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleYouTubeLinkImport}
              disabled={importBusy || !youtubeInput.trim()}
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
            >
              {importBusy ? "Resolving YouTube..." : "Import from YouTube Shorts"}
            </button>
          </div>

          <p className="text-[11px] text-muted leading-relaxed">
            Shorts &amp; video titles are verified via official YouTube oEmbed, matched against the {cityLabel} Atlas automatically, and preserved in Watch Mode in vertical 9:16 framing.
          </p>
        </div>
      )}

      {/* Tab 7: CSV / Mass Import */}
      {sourceTab === "csv" && (
        <div className="rounded-xl border border-line bg-subtle/60 p-4 space-y-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFileUpload(f, "csv");
            }}
            className={`rounded-xl border-2 border-dashed p-4 text-center transition ${
              dragActive
                ? "border-accent bg-accent-soft"
                : "border-line bg-surface"
            }`}
          >
            <p className="text-xs font-semibold text-ink">
              Drop a CSV, TSV, KML, GeoJSON, JSON, or TXT file here (max 5 MB)
            </p>
            <p className="text-[11px] text-muted mt-0.5">
              Supports Google Takeout, My Maps KML, spreadsheet exports, and plain lists (up to {MAX_IMPORT_ITEMS} spots).
            </p>
            <div className="mt-2.5 flex flex-wrap justify-center gap-2">
              <label className="btn-press cursor-pointer focus-within:outline-none focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center rounded-xl bg-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ink-2">
                Choose File
                <input
                  type="file"
                  accept=".csv,.tsv,.kml,.geojson,.json,.txt"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFileUpload(f, "csv");
                    e.target.value = "";
                  }}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-subtle px-3.5 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                Download Sample CSV
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="list-csv-input" className="block text-xs font-semibold text-ink">
              Or paste CSV rows / place names directly
            </label>
            <textarea
              id="list-csv-input"
              rows={3}
              value={csvPasteInput}
              onChange={(e) => setCsvPasteInput(e.target.value)}
              placeholder={
                effectiveCity === "melbourne"
                  ? "Name,Neighborhood,Cuisine,Note\nLune Croissanterie,Fitzroy,Bakery & Croissants,Twice-baked almond croissant\nSoi 38,Melbourne CBD,Malaysian & SE Asian,Boat noodles & moo ping"
                  : "Name,Neighborhood,Cuisine,Note\nSingle O,Surry Hills,Coffee & Brunch,Banana bread espresso\nRagazzi Wine and Pasta,Sydney CBD,French & Italian,Cacio e pepe"
              }
              className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink font-mono"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCsvTextParse}
                disabled={importBusy || !csvPasteInput.trim()}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
              >
                Parse &amp; Preview
              </button>
            </div>
          </div>
        </div>
      )}
      </div>

      {importFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-accent/25 bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-ink"
        >
          {importFeedback}
        </div>
      )}

      {/* Import Preview / Review Panel */}
      {stagedImport && (
        <div className="rounded-2xl border border-line-strong bg-surface p-4 space-y-3 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase text-accent">
                Import Preview · {stagedImport.detectedFormat.replace(/_/g, " ")}
              </span>
              <div className="text-xs font-bold text-ink mt-0.5">
                {stagedImport.items.filter((i) => i.matchedVenueId).length} matched to {cityLabel} Atlas ·{" "}
                {stagedImport.items.filter((i) => !i.matchedVenueId).length} new custom places
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setStagedImport((prev) =>
                    prev
                      ? {
                          ...prev,
                          selectedIds: new Set(
                            visibleStagedItems.map((i) => i.tempId)
                          )
                        }
                      : null
                  )
                }
                className="min-h-[44px] sm:min-h-[32px] rounded-lg border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() =>
                  setStagedImport((prev) =>
                    prev ? { ...prev, selectedIds: new Set() } : null
                  )
                }
                className="min-h-[44px] sm:min-h-[32px] rounded-lg border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink"
              >
                Deselect All
              </button>
              {unpinnedVisibleCount > 0 && (
                <button
                  type="button"
                  onClick={handleAutoPinStaged}
                  disabled={batchPinBusy}
                  className="btn-press min-h-[44px] sm:min-h-[32px] rounded-lg border border-matcha-border bg-matcha-soft px-2.5 py-1 text-[11px] font-semibold text-matcha-ink hover:border-matcha disabled:opacity-50"
                >
                  {batchPinBusy
                    ? "Pinning..."
                    : `Auto-Pin Unpinned (${unpinnedVisibleCount})`}
                </button>
              )}
              <button
                type="button"
                onClick={() => setStagedImport(null)}
                className="min-h-[44px] sm:min-h-[32px] rounded-lg border border-line px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink"
              >
                Discard
              </button>
            </div>
          </div>

          {stagedImport.collections.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-muted">
                Collection:
              </span>
              {["All", ...stagedImport.collections].map((col) => {
                const active = stagedImport.activeCollection === col;
                return (
                  <button
                    key={col}
                    type="button"
                    onClick={() =>
                      setStagedImport((prev) => {
                        if (!prev) return null;
                        const matching =
                          col === "All"
                            ? prev.items
                            : prev.items.filter((i) => i.collectionName === col);
                        return {
                          ...prev,
                          activeCollection: col,
                          selectedIds: new Set(matching.map((m) => m.tempId))
                        };
                      })
                    }
                    className={`min-h-[44px] sm:min-h-[32px] rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                      active
                        ? "bg-ink text-white border-ink"
                        : "bg-subtle text-ink border-line hover:border-ink"
                    }`}
                  >
                    {col}
                  </button>
                );
              })}
            </div>
          )}

          {stagedImport.warnings.length > 0 && (
            <div className="rounded-xl border border-honey-border bg-honey-soft px-3 py-2 space-y-1 text-[11px] text-honey-ink">
              {stagedImport.warnings.map((w, idx) => (
                <p key={idx}>{w}</p>
              ))}
            </div>
          )}

          {visibleStagedItems.length > 0 && (
            <div className="max-h-64 overflow-y-auto divide-y divide-subtle rounded-xl border border-line">
              {visibleStagedItems.map((item) => {
                const checked = stagedImport.selectedIds.has(item.tempId);
                const isPinned =
                  item.lat !== undefined && item.lng !== undefined;
                return (
                  <div
                    key={item.tempId}
                    className="flex items-start gap-2.5 p-2.5 text-xs bg-surface hover:bg-subtle/40"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setStagedImport((prev) => {
                          if (!prev) return null;
                          const next = new Set(prev.selectedIds);
                          if (next.has(item.tempId)) next.delete(item.tempId);
                          else next.add(item.tempId);
                          return { ...prev, selectedIds: next };
                        })
                      }
                      aria-label={`Include ${item.name}`}
                      className="mt-1 h-3.5 w-3.5 accent-ink cursor-pointer"
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.matchedVenueId ? (
                          <>
                            <span className="font-bold text-ink">
                              {item.matchedVenueName}
                            </span>
                            <span className="rounded-full border border-matcha-border bg-matcha-soft px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
                              Atlas Match · {item.matchReason || "Matched"}
                            </span>
                          </>
                        ) : (
                          <>
                            <input
                              type="text"
                              value={item.name}
                              maxLength={100}
                              aria-label="Edit custom place name"
                              onChange={(e) => {
                                const val = e.target.value;
                                setStagedImport((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        items: prev.items.map((x) =>
                                          x.tempId === item.tempId
                                            ? { ...x, name: val }
                                            : x
                                        )
                                      }
                                    : null
                                );
                              }}
                              className="min-w-[160px] flex-1 rounded-lg border border-line-strong bg-subtle px-2 py-0.5 text-base sm:text-xs font-semibold text-ink"
                            />
                            <span className="rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent-ink">
                              New Spot · {PLATFORM_BADGE[item.sourcePlatform]}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                                isPinned
                                  ? "border-matcha-border bg-matcha-soft text-matcha-ink"
                                  : "border-line bg-subtle text-muted"
                              }`}
                            >
                              {isPinned ? "Pinned" : "No pin"}
                            </span>
                          </>
                        )}
                      </div>
                      {(item.neighborhood ||
                        item.collectionName ||
                        item.note ||
                        item.address) && (
                        <div className="text-[11px] text-muted truncate">
                          {[
                            item.neighborhood,
                            item.collectionName,
                            item.address,
                            item.note
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {onBulkSyncSavedVenues ? (
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncMatchedToSaved}
                  onChange={(e) => setSyncMatchedToSaved(e.target.checked)}
                  className="rounded border-line text-accent focus:ring-accent"
                />
                <span>Also sync matched spots to My Saved Places</span>
              </label>
            ) : (
              <span />
            )}
            <button
              type="button"
              disabled={stagedImport.selectedIds.size === 0}
              onClick={handleApplyStagedImport}
              className="btn-press min-h-[44px] sm:min-h-[32px] rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              Add Selected ({stagedImport.selectedIds.size}) to List
            </button>
          </div>
        </div>
      )}

      {/* Selected Places Staging Tray */}
      <div className="rounded-xl border border-line bg-subtle/50 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">
              Selected Spots ({totalSpotsCount})
            </span>
            {attachedVideos.length > 0 && (
              <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-accent-ink">
                ▶ {attachedVideos.length} video
                {attachedVideos.length === 1 ? "" : "s"} preserved
              </span>
            )}
          </div>
          {(totalSpotsCount > 0 || attachedVideos.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setPickedIds([]);
                setCustomPlaces([]);
                setAttachedVideos([]);
              }}
              className="inline-flex min-h-[44px] sm:min-h-[32px] items-center text-[11px] font-semibold text-muted underline hover:text-ink"
            >
              Clear all
            </button>
          )}
        </div>
        {totalSpotsCount === 0 ? (
          <p className="text-[11px] text-muted">
            No spots selected yet. Pick from the {cityLabel} Atlas, add a new place, or import from Google Maps / TikTok / Instagram / CSV above.
          </p>
        ) : (
          <div
            data-modal-scroll="true"
            className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto overscroll-contain touch-pan-y"
          >
            {pickedIds.map((vid) => {
              const v = venueMap.get(vid);
              if (!v) return null;
              return (
                <button
                  key={`atlas-${vid}`}
                  type="button"
                  onClick={() => togglePick(vid)}
                  title="Remove from list"
                  aria-label={`Remove ${v.name} from list`}
                  className="btn-press inline-flex min-h-[44px] sm:min-h-[30px] items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  <span>{v.name}</span>
                  <span aria-hidden="true">×</span>
                </button>
              );
            })}
            {customPlaces.map((place) => {
              const pinned =
                typeof place.lat === "number" && typeof place.lng === "number";
              return (
                <button
                  key={`custom-${place.id}`}
                  type="button"
                  onClick={() =>
                    setCustomPlaces((prev) =>
                      prev.filter((p) => p.id !== place.id)
                    )
                  }
                  title="Remove custom place"
                  aria-label={`Remove ${place.name} from list`}
                  className="btn-press inline-flex min-h-[44px] sm:min-h-[30px] items-center gap-1.5 rounded-full border border-ink/25 bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      pinned ? "bg-matcha" : "bg-muted"
                    }`}
                  />
                  <span>{place.name}</span>
                  <span className="font-mono text-[9.5px] uppercase text-muted">
                    {PLATFORM_BADGE[place.sourcePlatform ?? "manual"]}
                  </span>
                  <span aria-hidden="true">×</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {formErr && (
        <p
          role="alert"
          className="rounded-xl bg-accent-soft border border-accent/25 px-3 py-2 text-xs font-semibold text-accent-ink"
        >
          {formErr}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] sm:min-h-[36px] rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted hover:text-ink"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={publishing}
          className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {publishing
            ? "Saving..."
            : mode === "edit"
              ? "Save List Changes"
              : mode === "fork"
                ? isPublic
                  ? "Publish Remixed List"
                  : "Save Remixed List"
                : isPublic
                  ? "Publish Public List"
                  : !isAuthenticated && !collaborative
                    ? "Save Local List (No Sign-In)"
                    : "Save Private List"}
        </button>
      </div>
    </form>
  );
}
