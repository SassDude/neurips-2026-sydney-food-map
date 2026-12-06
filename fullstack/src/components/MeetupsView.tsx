"use client";

import React, { useState } from "react";
import type { MeetupItem, Venue } from "@/lib/types";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import { checkCalendarConflict, type CalendarBusyEvent } from "@/lib/ics";

interface MeetupsViewProps {
  meetups: MeetupItem[];
  venues: Venue[];
  rsvpState: Record<string, "going" | "interested">;
  calendarEvents?: CalendarBusyEvent[];
  referralOverrides?: { ft: string; ec: string };
  onToggleRsvp: (meetupId: string, status: "going" | "interested") => void;
  onCreateMeetup: (item: MeetupItem) => Promise<boolean> | boolean | void;
  onOpenCalendarSync?: () => void;
  onOpenGroupMatch?: () => void;
  defaultVenue?: Venue | null;
  userDisplayName: string;
}

export function MeetupsView({
  meetups,
  venues,
  rsvpState,
  calendarEvents = [],
  referralOverrides = { ft: "", ec: "" },
  onToggleRsvp,
  onCreateMeetup,
  onOpenCalendarSync,
  onOpenGroupMatch,
  defaultVenue,
  userDisplayName
}: MeetupsViewProps) {
  const [filterKind, setFilterKind] = useState<"all" | "official" | "tables">("all");
  const [showComposer, setShowComposer] = useState(Boolean(defaultVenue));
  const [title, setTitle] = useState(
    defaultVenue ? `NeurIPS Dinner Table at ${defaultVenue.name}` : ""
  );
  const [venueId, setVenueId] = useState(defaultVenue?.id || "ho-jiak-haymarket");
  const [dateTime, setDateTime] = useState("2026-12-08T18:00");
  const [seats, setSeats] = useState(4);
  const [bookingMode, setBookingMode] = useState<
    "standard" | "host_first_table" | "host_eatclub"
  >("host_first_table");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const visibleMeetups = meetups.filter((m) => {
    if (filterKind === "official") return m.isOfficialSideEvent;
    if (filterKind === "tables") return !m.isOfficialSideEvent;
    return true;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenVenue = venues.find((v) => v.id === venueId);
    const venueName = chosenVenue?.name || "Sydney CBD";
    const dt = new Date(dateTime);
    const newItem: MeetupItem = {
      id: `table-${Date.now()}`,
      title: title.trim() || `Table at ${venueName}`,
      venueId: chosenVenue?.id,
      venueName,
      neighborhood: chosenVenue?.neighborhood || "Sydney",
      startsAtIso: dt.toISOString(),
      dateGroup: dt.toLocaleDateString("en-AU", {
        weekday: "short",
        month: "short",
        day: "numeric"
      }),
      timeLabel: dt.toLocaleTimeString("en-AU", {
        hour: "numeric",
        minute: "2-digit"
      }),
      hostName: userDisplayName || "Community Host",
      seatsTotal: seats,
      rsvpCount: 1,
      interestedCount: 0,
      bookingMode,
      dealNote:
        bookingMode === "host_first_table"
          ? "Host booked a First Table (50% off food for up to 4 guests; host attends the table)."
          : bookingMode === "host_eatclub"
            ? "Host unlocked an EatClub off-peak discount table; join via host booking."
            : undefined,
      sourceLabel:
        bookingMode === "host_first_table"
          ? "Host First Table · 50% Off"
          : bookingMode === "host_eatclub"
            ? "Host EatClub Table"
            : "Community Table",
      description:
        description.trim() ||
        "Open NeurIPS 2026 dinner table. RSVP so we can confirm final headcount.",
      isOfficialSideEvent: false,
      attendeeHandles: []
    };

    setSaving(true);
    try {
      const ok = await onCreateMeetup(newItem);
      if (ok === false) {
        return;
      }
      setShowComposer(false);
      setTitle("");
      setDescription("");
    } finally {
      setSaving(false);
    }
  };

  const ftRef = getDealReferralUrl(
    "first_table",
    undefined,
    undefined,
    referralOverrides.ft
  );

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
            Live Multi-User Meetups &amp; Real Side-Events
          </span>
          <h2 className="font-display mt-1 text-xl font-bold text-ink">
            NeurIPS 2026 Sydney Tables &amp; Verified Luma Side-Events
          </h2>
          <p className="mt-1 text-xs text-muted max-w-2xl">
            Every official side-event links directly to its real Luma RSVP page. Host a 50% First Table or EatClub group table below so attendees can join.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenGroupMatch && (
            <button
              type="button"
              onClick={onOpenGroupMatch}
              className="btn-press rounded-xl border border-accent/35 bg-accent-soft px-3.5 py-2 text-xs font-semibold text-accent-ink hover:border-accent"
            >
              Group Taste Match →
            </button>
          )}
          {onOpenCalendarSync && (
            <button
              type="button"
              onClick={onOpenCalendarSync}
              className={`btn-press rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                calendarEvents.length > 0
                  ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                  : "bg-subtle border-line text-ink hover:border-ink"
              }`}
            >
              {calendarEvents.length > 0
                ? `Calendar Synced (${calendarEvents.length})`
                : "Sync .ics Calendar"}
            </button>
          )}
          <a
            href={ftRef.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-press rounded-xl border-[1.5px] border-matcha bg-matcha-soft px-3.5 py-2 text-xs font-semibold text-matcha-ink hover:bg-matcha hover:text-white transition"
          >
            {ftRef.isReferralActive
              ? `First Table · ${HOST_REFERRAL_LABEL}`
              : "First Table Sydney"}
          </a>
          <button
            type="button"
            onClick={() => setShowComposer((v) => !v)}
            className="btn-press rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
          >
            {showComposer ? "Close Composer" : "+ Host a Group Table"}
          </button>
        </div>
      </div>

      {showComposer && (
        <form
          onSubmit={handleSubmit}
          className="anim-arc-in rounded-2xl border border-line-strong bg-surface p-5 shadow-card space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-ink">
              Host a Group Table (Standard, First Table 50% Off, or EatClub)
            </h3>
            <span className="text-[11px] text-muted">
              Note: First Table requires the booking holder to dine at the table.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-muted mr-1">
              Quick-fill starter:
            </span>
            {[
              {
                label: "50% First Table · Lotus Barangaroo",
                title: "NeurIPS Early-Bird 50% First Table at Lotus Barangaroo",
                venueId: "lotus-barangaroo",
                mode: "host_first_table" as const,
                seats: 4,
                notes:
                  "Splitting dumplings, roast duck & wok dishes on First Table 50% off food. Host holds the booking and dines at the table."
              },
              {
                label: "EatClub Deal · Chat Thai Haymarket",
                title: "Post-Poster EatClub Table at Chat Thai Haymarket",
                venueId: "chat-thai-haymarket",
                mode: "host_eatclub" as const,
                seats: 6,
                notes:
                  "Casual late dinner 10 min walk from ICC using an EatClub off-peak discount."
              },
              {
                label: "Morning Coffee · Single O Surry Hills",
                title: "Pre-Keynote Espresso Walk to Single O",
                venueId: "single-o",
                mode: "standard" as const,
                seats: 5,
                notes:
                  "Quick batch brew & jaffle run before morning sessions."
              }
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setTitle(preset.title);
                  if (venues.some((v) => v.id === preset.venueId)) {
                    setVenueId(preset.venueId);
                  }
                  setBookingMode(preset.mode);
                  setSeats(preset.seats);
                  setDescription(preset.notes);
                }}
                className="rounded-full border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink transition"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Table Title</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. RL & Agents Early First Table at Lotus Barangaroo"
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Sydney Venue</span>
              <select
                value={venueId}
                onChange={(e) => setVenueId(e.target.value)}
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
              >
                {venues
                  .filter((v) => v.tier !== "hq" && v.tier !== "precinct")
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.neighborhood}){v.deal ? ` · ${v.deal.badge}` : ""}
                    </option>
                  ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Date &amp; Time (AEDT)</span>
              <input
                type="datetime-local"
                required
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Seats (2–12)</span>
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={seats}
                  onChange={(e) => setSeats(Number(e.target.value))}
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Booking Type</span>
                <select
                  value={bookingMode}
                  onChange={(e) =>
                    setBookingMode(
                      e.target.value as
                        | "standard"
                        | "host_first_table"
                        | "host_eatclub"
                    )
                  }
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
                >
                  <option value="host_first_table">Host First Table (50% off)</option>
                  <option value="host_eatclub">Host EatClub Deal</option>
                  <option value="standard">Standard Walk-in / Booking</option>
                </select>
              </label>
            </div>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">Table Vibe / Notes</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Splitting Peking duck and dumplings before the evening poster session."
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-press rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              {saving ? "Publishing..." : "Publish Live Table"}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", `All (${meetups.length})`],
            [
              "official",
              `Verified NeurIPS Side-Events (${meetups.filter((m) => m.isOfficialSideEvent).length})`
            ],
            [
              "tables",
              `Community Group Tables (${meetups.filter((m) => !m.isOfficialSideEvent).length})`
            ]
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterKind(key)}
            className={`btn-press rounded-full px-3.5 py-1.5 text-xs font-semibold border ${
              filterKind === key
                ? "bg-ink text-white border-ink"
                : "bg-surface text-ink border-line hover:border-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {visibleMeetups.map((m) => {
          const myStatus = rsvpState[m.id];
          const goingCount = m.rsvpCount + (myStatus === "going" ? 1 : 0);
          const interestedCount =
            m.interestedCount + (myStatus === "interested" ? 1 : 0);
          return (
            <article
              key={m.id}
              className="rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-bold text-accent">
                    {m.dateGroup} · {m.timeLabel}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold border ${
                      m.isOfficialSideEvent
                        ? "bg-subtle border-line text-ink"
                        : "bg-accent-soft border-accent/25 text-accent-ink"
                    }`}
                  >
                    {m.sourceLabel}
                  </span>
                  {calendarEvents.length > 0 && (() => {
                    const ms = Date.parse(m.startsAtIso);
                    if (!Number.isFinite(ms)) return null;
                    const chk = checkCalendarConflict(calendarEvents, ms, 120);
                    return (
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold border ${
                          chk.free
                            ? "bg-matcha-soft text-matcha-ink border-matcha-border"
                            : "bg-rush-soft text-rush-ink border-rush-border"
                        }`}
                      >
                        {chk.free ? "You're Free" : `Busy: ${chk.conflictTitle}`}
                      </span>
                    );
                  })()}
                </div>
                <h3 className="font-display text-base font-bold text-ink">
                  {m.title}
                </h3>
                <p className="text-xs text-muted">
                  <strong className="text-ink">{m.venueName}</strong> ({m.neighborhood}) · Hosted by{" "}
                  <span className="font-medium text-ink">{m.hostName}</span>
                </p>
                <p className="text-xs text-muted leading-relaxed">{m.description}</p>
                {m.dealNote && (
                  <p className="text-[11px] font-semibold text-matcha-ink bg-matcha-soft border border-matcha-border rounded-lg px-2.5 py-1 inline-block">
                    {m.dealNote}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap sm:flex-col items-stretch sm:items-end gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleRsvp(m.id, "going")}
                    className={`btn-press rounded-xl px-3.5 py-2 text-xs font-semibold border ${
                      myStatus === "going"
                        ? "bg-ink text-white border-ink"
                        : "bg-subtle text-ink border-line hover:border-ink"
                    }`}
                  >
                    {myStatus === "going" ? "Going" : "Join Table"} ({goingCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleRsvp(m.id, "interested")}
                    className={`btn-press rounded-xl px-3 py-2 text-xs font-semibold border ${
                      myStatus === "interested"
                        ? "bg-accent text-white border-accent"
                        : "bg-surface text-muted border-line hover:text-ink"
                    }`}
                  >
                    Interested ({interestedCount})
                  </button>
                </div>
                {m.externalUrl && (
                  <a
                    href={m.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-center rounded-xl border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                  >
                    Official Luma RSVP
                  </a>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
