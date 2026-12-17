"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CitySlug } from "@/lib/cities";
import type { CalendarBusyEvent } from "@/lib/ics";
import type {
  ListExportFormat,
  ListExportLogEntry,
  UserListItem,
  Venue
} from "@/lib/types";
import {
  buildGoogleMapsLinksText,
  buildGoogleMapsRouteUrl,
  buildListCsv,
  buildListKml,
  resolveListExportPlaces,
  sanitizeExportFilename
} from "@/lib/list-export";
import {
  DAY_PART_LABEL,
  itineraryStarts,
  itineraryDistanceLabel,
  itineraryRouteParts,
  buildDayByDayItinerary,
  buildItineraryKml,
  buildItineraryMarkdown
} from "@/lib/itinerary";
import { useBottomSheetDrag } from "@/hooks/useBottomSheetDrag";
import { ModalShell } from "./ModalShell";

const FORMAT_LABELS: Record<ListExportFormat, string> = {
  kml: "KML",
  csv: "CSV",
  google_maps_route: "ROUTE",
  google_maps_links: "LINKS"
};

function triggerTextDownload(
  content: string,
  filename: string,
  mimeType: string
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ListExportModal({
  list,
  city = "sydney",
  venues,
  exportHistory,
  calendarEvents = [],
  onOpenCalendarSync,
  initialTab = "export",
  onClose,
  onExportTracked
}: {
  list: UserListItem | null;
  city?: CitySlug;
  venues: Venue[];
  exportHistory: ListExportLogEntry[];
  calendarEvents?: CalendarBusyEvent[];
  onOpenCalendarSync?: () => void;
  initialTab?: "export" | "itinerary";
  onClose: () => void;
  onExportTracked: (
    list: UserListItem,
    format: ListExportFormat,
    spotCount: number
  ) => Promise<void> | void;
}) {
  const [activeTab, setActiveTab] = useState<"export" | "itinerary">(initialTab);
  const [startArea, setStartArea] = useState("");
  const hotelRef = useRef<HTMLInputElement>(null);
  const [maxDays, setMaxDays] = useState(3);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedLinks, setCopiedLinks] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const [sheetEl, setSheetEl] = useState<HTMLDivElement | null>(null);
  const [grabberEl, setGrabberEl] = useState<HTMLDivElement | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useBottomSheetDrag({
    enabled: Boolean(list) && isMobileViewport,
    sheetRef,
    sheetEl,
    scrollRef,
    dragEls: [grabberEl],
    onDismiss: onClose
  });

  const venueMap = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues]
  );

  const venueMetaMap = useMemo(() => {
    const m = new Map<
      string,
      { cuisine?: string; walk_min?: number; hours_summary?: string }
    >();
    for (const v of venues) {
      m.set(v.id, {
        cuisine: v.cuisine,
        walk_min: v.walk_min,
        hours_summary: v.hours_summary
      });
    }
    return m;
  }, [venues]);

  const exportBundle = useMemo(() => {
    if (!list) return { places: [], pinnedCount: 0, unpinnedCount: 0 };
    return resolveListExportPlaces(list.venueIds, list.customPlaces, venueMap);
  }, [list, venueMap]);

  useEffect(() => {
    setStatusMsg(null);
    setCopiedLinks(false);
    setActiveTab(initialTab);
    setStartArea("");
    if (exportBundle.places.length > 0) {
      setMaxDays(
        Math.min(4, Math.max(1, Math.ceil(exportBundle.places.length / 4)))
      );
    }
  }, [list?.id, initialTab, exportBundle.places.length]);

  const effectiveCity: CitySlug = list?.city ?? city;

  const itineraryDays = useMemo(() => {
    if (exportBundle.places.length === 0) return [];
    return buildDayByDayItinerary(exportBundle.places, venueMetaMap, {
      city: effectiveCity,
      maxDays,
      maxStopsPerDay: 5,
      startArea,
      calendarEvents
    });
  }, [exportBundle.places, venueMetaMap, effectiveCity, maxDays, calendarEvents, startArea]);

  const routeInfo = useMemo(
    () => buildGoogleMapsRouteUrl(exportBundle.places),
    [exportBundle.places]
  );

  const recentForList = useMemo(() => {
    if (!list) return [];
    return exportHistory.filter((e) => e.listId === list.id).slice(0, 5);
  }, [exportHistory, list]);

  if (!list) return null;

  const { places, pinnedCount, unpinnedCount } = exportBundle;
  const exportCount = list.exportCount ?? 0;

  const handleDownloadKml = () => {
    if (places.length === 0) return;
    const kml = buildListKml(
      list.title,
      list.description,
      list.authorHandle,
      places
    );
    const filename = sanitizeExportFilename(list.title, "kml");
    triggerTextDownload(
      kml,
      filename,
      "application/vnd.google-earth.kml+xml;charset=utf-8;"
    );
    setStatusMsg(`Downloaded ${filename} for Google My Maps.`);
    void onExportTracked(list, "kml", places.length);
  };

  const handleDownloadCsv = () => {
    if (places.length === 0) return;
    const csv = buildListCsv(places);
    const filename = sanitizeExportFilename(list.title, "csv");
    triggerTextDownload(csv, filename, "text/csv;charset=utf-8;");
    setStatusMsg(`Downloaded ${filename} (Google My Maps / Sheets CSV).`);
    void onExportTracked(list, "csv", places.length);
  };

  const handleCopyLinks = async () => {
    if (places.length === 0) return;
    const text = buildGoogleMapsLinksText(
      list.title,
      list.authorHandle,
      places
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLinks(true);
      setStatusMsg(
        `Copied ${places.length} Google Maps link${places.length === 1 ? "" : "s"} to clipboard.`
      );
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedLinks(false);
      }, 2500);
    } catch {
      setStatusMsg("Clipboard permission denied — try KML or CSV download.");
    }
    void onExportTracked(list, "google_maps_links", places.length);
  };

  const handleDownloadItineraryKml = () => {
    if (places.length === 0 || itineraryDays.length === 0) return;
    const kml = buildItineraryKml(
      list.title,
      list.authorHandle,
      itineraryDays,
      effectiveCity
    );
    const base = sanitizeExportFilename(list.title, "kml").replace(/\.kml$/, "");
    const filename = `${base}-itinerary.kml`;
    triggerTextDownload(
      kml,
      filename,
      "application/vnd.google-earth.kml+xml;charset=utf-8;"
    );
    setStatusMsg(
      `Downloaded ${filename} (${itineraryDays.length} Day layer${itineraryDays.length === 1 ? "" : "s"} for Google My Maps).`
    );
    void onExportTracked(list, "kml", places.length);
  };

  const handleCopyItineraryText = async () => {
    if (places.length === 0 || itineraryDays.length === 0) return;
    const md = buildItineraryMarkdown(list.title, itineraryDays, effectiveCity);
    try {
      await navigator.clipboard.writeText(md);
      setStatusMsg(
        `Copied ${itineraryDays.length}-day itinerary (${places.length} spots) to clipboard.`
      );
    } catch {
      setStatusMsg("Clipboard permission denied — download the layered .kml instead.");
    }
    void onExportTracked(list, "google_maps_links", places.length);
  };

  return (
    <ModalShell
      open={Boolean(list)}
      onClose={onClose}
      ariaLabel={`Export ${list.title} to Google Maps`}
      layer="modal"
      placement="bottom-sheet"
      backdropClassName="bg-ink/55 dark:bg-black/70 sm:bg-ink/45 sm:dark:bg-black/70 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          ref={(el) => {
            sheetRef.current = el;
            setSheetEl(el);
          }}
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className="anim-modal-fade relative z-10 flex w-full sm:max-w-lg max-h-[90dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-line bg-surface shadow-float"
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
                {activeTab === "itinerary"
                  ? "Day-by-Day Proximity Itinerary"
                  : "Export to Google Maps"}
              </span>
              <h2 className="font-display text-lg font-bold text-ink mt-0.5 truncate">
                {list.title}
              </h2>
              <p className="text-xs text-muted mt-0.5">
                by {list.authorHandle} · {places.length} spots · {pinnedCount} pinned on map
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="h-11 w-11 sm:h-10 sm:w-10 shrink-0 inline-flex items-center justify-center rounded-full border border-line bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95"
            >
              ×
            </button>
          </div>

          <div
            ref={scrollRef}
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6 space-y-4 [-webkit-overflow-scrolling:touch]"
          >

        <div className="inline-flex flex-wrap gap-1 rounded-xl bg-subtle p-1 border border-line text-xs font-semibold">
          <button
            type="button"
            aria-pressed={activeTab === "export"}
            onClick={() => setActiveTab("export")}
            className={`min-h-[44px] sm:min-h-[36px] rounded-lg px-2.5 sm:px-3 py-1.5 transition ${
              activeTab === "export"
                ? "bg-ink text-white"
                : "text-muted hover:text-ink"
            }`}
          >
            Export Map
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "itinerary"}
            onClick={() => setActiveTab("itinerary")}
            className={`min-h-[44px] sm:min-h-[36px] rounded-lg px-2.5 sm:px-3 py-1.5 transition ${
              activeTab === "itinerary"
                ? "bg-ink text-white"
                : "text-muted hover:text-ink"
            }`}
          >
            Itinerary ({itineraryDays.length}d)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-matcha-border bg-matcha-soft px-3 py-1 text-[11px] font-bold text-matcha-ink tabular">
            ↗ {exportCount} Google Maps {exportCount === 1 ? "export" : "exports"} tracked
          </span>
          {list.lastExportedLabel && (
            <span className="text-[11px] text-muted">
              Last exported {list.lastExportedLabel}
            </span>
          )}
        </div>

        {unpinnedCount > 0 && (
          <div className="rounded-xl border border-honey-border bg-honey-soft px-3 py-2 text-[11px] text-honey-ink">
            {unpinnedCount} custom spot{unpinnedCount === 1 ? "" : "s"} without GPS coordinates will use address/name search in Google My Maps.
          </div>
        )}

        {places.length === 0 ? (
          <div className="rounded-xl border border-line bg-subtle p-4 text-xs text-muted">
            No exportable places found in this list yet.
          </div>
        ) : activeTab === "itinerary" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-subtle/60 px-3 py-2 text-xs">
              <span className="font-semibold text-ink">Trip days</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={maxDays === d}
                    onClick={() => setMaxDays(d)}
                    className={`min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      maxDays === d
                        ? "bg-accent text-white"
                        : "bg-surface border border-line text-ink hover:border-ink"
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-line bg-subtle/60 p-3 text-xs">
              <label className="block font-semibold text-ink">
                Hotel or landmark area for each day
                <select
                  className="mt-1 block min-h-[44px] w-full rounded-lg border border-line bg-surface px-2 text-base"
                  value={startArea}
                  onChange={(event) => setStartArea(event.target.value)}
                >
                  <option value="">First stop</option>
                  {itineraryStarts(effectiveCity).map(({ name }) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </label>
              {startArea && (
                <>
                  <label className="block font-semibold text-ink">
                    Exact hotel or landmark (optional)
                    <input
                      key={list.id + startArea}
                      ref={hotelRef}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={180}
                      aria-describedby="hotel-privacy"
                      className="mt-1 block min-h-[44px] w-full rounded-lg border border-line bg-surface px-2 text-base"
                    />
                  </label>
                  <p id="hotel-privacy" className="text-muted">
                    Planning and exports use the area centre. We never save your exact start.
                    Opening the first route sends it to Google Maps, which may keep a history.
                  </p>
                </>
              )}
            </div>

            {calendarEvents.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-matcha-border bg-matcha-soft/60 px-3 py-2 text-[11px] text-matcha-ink">
                <span>
                  ✓ Matched against <strong>{calendarEvents.length}</strong> synced calendar event{calendarEvents.length === 1 ? "" : "s"}
                </span>
                {onOpenCalendarSync && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCalendarSync();
                    }}
                    className="inline-flex min-h-[44px] sm:min-h-[34px] items-center font-semibold underline hover:text-ink"
                  >
                    Update .ics
                  </button>
                )}
              </div>
            ) : onOpenCalendarSync ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-subtle/40 px-3 py-2 text-[11px] text-muted">
                <span>See free vs busy dinner/lunch slots on each stop.</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCalendarSync();
                  }}
                  className="inline-flex min-h-[44px] sm:min-h-[34px] items-center font-semibold text-accent-ink underline"
                >
                  Sync .ics Calendar →
                </button>
              </div>
            ) : null}

            <div
              data-modal-scroll="true"
              className="space-y-2.5 sm:max-h-72 sm:overflow-y-auto overscroll-contain touch-pan-y pr-0.5 [-webkit-overflow-scrolling:touch]"
            >
              {itineraryDays.map((day) => (
                <div
                  key={day.dayNumber}
                  className="rounded-xl border border-line bg-subtle/50 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-ink">
                        {day.title}
                        {day.dateLabel ? (
                          <span className="ml-1.5 font-normal text-muted">
                            · {day.dateLabel}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-muted">
                        {day.stops.length} stop{day.stops.length === 1 ? "" : "s"} · {itineraryDistanceLabel(day)}
                      </div>
                    </div>
                    {day.routeParts?.map((url, index, parts) => {
                      const label = `Open Day ${day.dayNumber} Route${parts.length > 1 ? ` (${index + 1}/${parts.length})` : ""} ↗`;
                      const className = "btn-press inline-flex min-h-[44px] sm:min-h-[34px] items-center rounded-lg bg-ink px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-ink-2 shrink-0";
                      const track = () => void onExportTracked(list, "google_maps_route", day.stops.length);
                      if (day.startArea && index === 0) {
                        return (
                          <button
                            key={index}
                            type="button"
                            className={className}
                            onClick={() => {
                              const hotel = hotelRef.current?.value.trim();
                              const target = hotel
                                ? itineraryRouteParts(day.stops, effectiveCity, hotel)[0]
                                : url;
                              window.open(target, "_blank", "noopener,noreferrer");
                              track();
                            }}
                          >
                            {label}
                          </button>
                        );
                      }
                      return (
                        <a key={index} href={url} target="_blank" rel="noopener noreferrer" onClick={track} className={className}>
                          {label}
                        </a>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {day.stops.map((stop, sIdx) => (
                      <span
                        key={stop.place.id}
                        className="inline-flex flex-wrap items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] text-ink"
                      >
                        <span className="font-mono text-[9.5px] font-bold uppercase text-accent">
                          {DAY_PART_LABEL[stop.dayPart]}
                        </span>
                        <span className="font-semibold">
                          {sIdx + 1}. {stop.place.name}
                          {day.startArea && stop.walkFromPrevKm !== undefined && (
                            <span className="ml-1 font-normal text-muted">
                              {stop.walkFromPrevKm} km from {sIdx ? "previous stop" : "start"}
                            </span>
                          )}
                        </span>
                        {stop.calendarFit && (
                          <span
                            title={stop.calendarFit.conflictTitle || stop.calendarFit.windowLabel}
                            className={`rounded-full px-1.5 py-0.2 font-mono text-[9.5px] font-bold ${
                              stop.calendarFit.status === "free"
                                ? "bg-matcha-soft text-matcha-ink border border-matcha-border"
                                : "bg-honey-soft text-honey-ink border border-honey-border"
                            }`}
                          >
                            {stop.calendarFit.status === "free"
                              ? `✓ Free ${stop.calendarFit.windowLabel}`
                              : `⚠ Busy: ${(stop.calendarFit.conflictTitle || stop.calendarFit.windowLabel).slice(0, 22)}`}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadItineraryKml}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-accent px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover"
              >
                Download Layered Day-by-Day .kml
              </button>
              <button
                type="button"
                onClick={handleCopyItineraryText}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink"
              >
                Copy Text Itinerary
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-line-strong bg-subtle/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-ink">
                    1. Google My Maps Layer (.kml) — Recommended
                  </div>
                  <div className="text-[11px] text-muted">
                    Imports all {places.length} pins, notes, and walking links in one upload.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadKml}
                  className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover shrink-0"
                >
                  Download .kml
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line/70 text-[11px] text-muted">
                <span>
                  Create a New Map → <strong>Import</strong> → upload `.kml` → open in Google Maps app (Saved → Maps).
                </span>
                <a
                  href="https://www.google.com/maps/d/u/0/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] sm:min-h-[34px] items-center font-semibold text-ink underline shrink-0"
                >
                  Open Google My Maps ↗
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-surface p-3 text-left hover:border-ink transition"
              >
                <div className="text-xs font-bold text-ink">
                  2. Download .csv
                </div>
                <div className="text-[11px] text-muted mt-0.5">
                  Formula-safe spreadsheet for Google My Maps or Sheets.
                </div>
              </button>

              {routeInfo.url ? (
                <a
                  href={routeInfo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    void onExportTracked(
                      list,
                      "google_maps_route",
                      routeInfo.includedCount
                    )
                  }
                  className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-surface p-3 text-left hover:border-ink transition block"
                >
                  <div className="text-xs font-bold text-ink">
                    3. Open Route in Google Maps ↗
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">
                    {places.length > 11
                      ? `Multi-stop walking route (first 11 of ${places.length} spots).`
                      : `Instant ${places.length === 1 ? "pin" : `${routeInfo.includedCount}-stop walking route`} in Google Maps.`}
                  </div>
                </a>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleCopyLinks}
              className="btn-press min-h-[44px] sm:min-h-[36px] w-full rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink flex items-center justify-between"
            >
              <span>4. Copy All {places.length} Google Maps Links</span>
              <span className="font-mono text-[10.5px] text-accent-ink">
                {copiedLinks ? "COPIED" : "COPY TEXT"}
              </span>
            </button>
          </div>
        )}

        {statusMsg && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 text-xs font-semibold text-matcha-ink"
          >
            {statusMsg}
          </div>
        )}

        {recentForList.length > 0 && (
          <div className="space-y-1.5 pt-1 border-t border-line">
            <div className="font-mono text-[10px] font-bold uppercase text-muted">
              Recent Exports Tracked on This Device ({recentForList.length})
            </div>
            <div className="space-y-1">
              {recentForList.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between text-[11px] text-muted bg-subtle/70 rounded-lg px-2.5 py-1.5"
                >
                  <span className="inline-flex items-center gap-1.5 text-ink font-medium">
                    <span className="rounded bg-surface border border-line px-1.5 py-0.5 font-mono text-[9.5px] font-bold">
                      {FORMAT_LABELS[entry.format]}
                    </span>
                    {entry.spotCount} spots exported
                  </span>
                  <span className="tabular">{entry.exportedAtLabel}</span>
                </div>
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
