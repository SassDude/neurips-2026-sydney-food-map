"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { SavedBookingItem, Venue } from "@/lib/types";
import {
  downloadBookingIcs,
  isSafeBookingEmbedUrl,
  normalizeBookingDateTime,
  resolveVenueBooking
} from "@/lib/bookings";
import { checkCalendarConflict, type CalendarBusyEvent } from "@/lib/ics";
import { isSafeHttpUrl } from "@/lib/url-safety";
import type { HostTablePreset } from "./MeetupsView";
import { ModalShell } from "./ModalShell";

interface BookingModalProps {
  venue: Venue | null;
  initialDateTime?: string;
  initialGuests?: number;
  calendarEvents: CalendarBusyEvent[];
  savedBookings?: SavedBookingItem[];
  onClose: () => void;
  onSaveBooking?: (item: SavedBookingItem) => void;
  onShareAsGroupTable?: (preset: HostTablePreset) => void;
  onOpenCalendarSync?: () => void;
  onTrackBooking?: (provider: string, venue: Venue) => void;
}

export function BookingModal({
  venue,
  initialDateTime = "2026-12-08T19:00",
  initialGuests = 2,
  calendarEvents,
  savedBookings = [],
  onClose,
  onSaveBooking,
  onShareAsGroupTable,
  onOpenCalendarSync,
  onTrackBooking
}: BookingModalProps) {
  const [dateTimeLocal, setDateTimeLocal] = useState(
    normalizeBookingDateTime(initialDateTime).iso
  );
  const [guests, setGuests] = useState(
    Math.max(1, Math.min(20, Math.round(initialGuests || 2)))
  );
  const [iframeLoaded, setIframeLoaded] = useState(false);

  useEffect(() => {
    if (!venue) return;
    setDateTimeLocal(normalizeBookingDateTime(initialDateTime).iso);
    setGuests(Math.max(1, Math.min(20, Math.round(initialGuests || 2))));
    setIframeLoaded(false);
  }, [venue, initialDateTime, initialGuests]);

  const normalized = useMemo(
    () => normalizeBookingDateTime(dateTimeLocal),
    [dateTimeLocal]
  );

  const resolved = useMemo(() => {
    if (!venue) return null;
    return resolveVenueBooking(venue, {
      dateTimeLocal: normalized.iso,
      guests
    });
  }, [venue, normalized.iso, guests]);

  if (!venue || !resolved) return null;

  const safeEmbed =
    resolved.embedUrl && isSafeBookingEmbedUrl(resolved.embedUrl)
      ? resolved.embedUrl
      : null;
  const safeExternalUrl = isSafeHttpUrl(resolved.externalUrl)
    ? resolved.externalUrl!
    : venue.urls.google_maps_exact;

  const bookingId = `${venue.id}::${normalized.iso}::${guests}`;
  const isSaved = savedBookings.some((b) => b.id === bookingId);

  const slotMs = Date.parse(`${normalized.iso}:00+11:00`);
  const calCheck = Number.isFinite(slotMs)
    ? checkCalendarConflict(calendarEvents, slotMs, 90)
    : { free: true };

  const handleSave = () => {
    if (!onSaveBooking) return;
    onSaveBooking({
      id: bookingId,
      venueId: venue.id,
      venueName: venue.name,
      city: venue.city,
      neighborhood: venue.neighborhood,
      dateTimeLocal: normalized.iso,
      guests,
      provider: resolved.provider || "Direct Booking",
      bookingUrl: safeExternalUrl,
      createdAt: Date.now()
    });
    onTrackBooking?.("save_booking", venue);
  };

  const handleShareGroup = (closeModal: () => void) => {
    if (!onShareAsGroupTable) return;
    const seatCount = Math.max(2, Math.min(10, guests >= 2 ? guests : 4));
    const bookingMode: HostTablePreset["bookingMode"] =
      venue.deal?.platforms.includes("first_table")
        ? "host_first_table"
        : venue.deal?.platforms.includes("eatclub")
          ? "host_eatclub"
          : "standard";
    onShareAsGroupTable({
      venue,
      title: `Table at ${venue.name} (${seatCount} seats)`,
      seats: seatCount,
      bookingMode,
      dateTime: normalized.iso,
      description: `Booked ${seatCount} seats at ${venue.name} (${venue.neighborhood}) via ${resolved.provider || "Direct Booking"}. Reply to claim a seat!`
    });
    closeModal();
  };

  return (
    <ModalShell
      open
      onClose={onClose}
      ariaLabel={`Book table at ${venue.name}`}
      layer="modal"
      placement="center"
      backdropClassName="bg-ink/55 dark:bg-black/70 sm:bg-ink/50 sm:dark:bg-black/70 sm:backdrop-blur-xs"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className="anim-modal-fade relative z-10 flex w-full max-w-3xl max-h-[92dvh] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sheet"
        >
          {/* Header */}
          <div className="shrink-0 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-matcha-ink">
                  {resolved.provider || "Direct Reservation"}
                </span>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
                  On-Platform Booking
                </span>
              </div>
              <h2 className="font-display mt-0.5 truncate text-lg font-bold text-ink">
                Book {venue.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close booking dialog"
              className="btn-press inline-flex h-10 w-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-xl border border-line bg-subtle text-base font-bold text-ink hover:border-ink"
            >
              ×
            </button>
          </div>

          {/* Date, Time, Party Size & Calendar Bar */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="datetime-local"
                value={normalized.iso}
                aria-label="Reservation date and time"
                onChange={(e) => {
                  setIframeLoaded(false);
                  setDateTimeLocal(e.target.value);
                }}
                className="rounded-xl border border-line bg-surface px-2.5 py-1.5 text-base sm:text-xs font-medium text-ink"
              />
              <select
                value={guests}
                aria-label="Number of guests"
                onChange={(e) => {
                  setIframeLoaded(false);
                  setGuests(Number(e.target.value));
                }}
                className="rounded-xl border border-line bg-surface px-2.5 py-1.5 text-base sm:text-xs font-semibold text-ink"
              >
                {[1, 2, 3, 4, 5, 6, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "guest" : "guests"}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {calendarEvents.length > 0 ? (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    calCheck.free
                      ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                      : "bg-rush-soft border-rush-border text-rush-ink"
                  }`}
                >
                  {calCheck.free
                    ? "Calendar Free"
                    : `Conflict: ${calCheck.conflictTitle}`}
                </span>
              ) : (
                onOpenCalendarSync && (
                  <button
                    type="button"
                    onClick={onOpenCalendarSync}
                    className="text-[11px] font-semibold text-accent underline"
                  >
                    Sync .ics calendar
                  </button>
                )
              )}
            </div>
          </div>

          <div
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch]"
          >
            {resolved.note && (
              <div className="border-b border-honey-border bg-honey-soft px-4 py-2 text-xs text-honey-ink">
                <strong>Note:</strong> {resolved.note}
              </div>
            )}

            {/* Embedded Booking Iframe */}
            <div className="relative min-h-[450px] bg-white overflow-hidden">
              {safeEmbed ? (
                <>
                  {!iframeLoaded && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-subtle px-6 text-center text-xs text-muted">
                      <div className="h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                      <strong className="text-ink">
                        Loading {resolved.provider} reservation widget...
                      </strong>
                      <span>
                        If the widget takes too long or blocks inside your browser, use{" "}
                        <strong>Open in new tab ↗</strong> below.
                      </span>
                    </div>
                  )}
                  <iframe
                    key={safeEmbed}
                    src={safeEmbed}
                    title={`${venue.name} ${resolved.provider || "booking"} widget`}
                    onLoad={() => setIframeLoaded(true)}
                    className="relative z-20 h-[500px] w-full border-0 bg-transparent"
                    sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </>
              ) : (
                <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-3 p-6 text-center">
                  <p className="max-w-md text-xs text-muted">
                    This venue handles reservations directly on{" "}
                    <strong className="text-ink">
                      {resolved.provider || venue.name}
                    </strong>
                    . Open their official booking page below, then save it to My Bookings
                    or export a calendar invite.
                  </p>
                  <a
                    href={safeExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackBooking?.("booking_modal_external", venue)}
                    className="btn-press rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover"
                  >
                    Open {resolved.provider || "Booking Page"} ↗
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {onSaveBooking && (
                <button
                  type="button"
                  onClick={handleSave}
                  className={`btn-press rounded-xl px-3.5 py-2 text-xs font-bold border ${
                    isSaved
                      ? "bg-matcha text-white border-matcha"
                      : "bg-matcha-soft text-matcha-ink border-matcha-border hover:bg-matcha hover:text-white"
                  }`}
                >
                  {isSaved ? "✓ Saved in My Bookings" : "+ Save to My Bookings"}
                </button>
              )}
              {onShareAsGroupTable && (
                <button
                  type="button"
                  onClick={() => handleShareGroup(handleClose)}
                  className="btn-press rounded-xl border border-line bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
                >
                  Share as Group Table
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadBookingIcs(venue, normalized.iso, guests)}
                className="btn-press rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                + .ics
              </button>
            </div>

            <a
              href={safeExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onTrackBooking?.("booking_modal_newtab", venue)}
              className="btn-press rounded-xl bg-ink px-3.5 py-2 text-xs font-bold text-white hover:bg-ink-2"
            >
              Open in new tab ↗
            </a>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
