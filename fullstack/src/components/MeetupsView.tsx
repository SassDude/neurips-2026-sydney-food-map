"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import type {
  MeetupAttendeeRow,
  MeetupItem,
  UserListItem,
  Venue
} from "@/lib/types";
import { computeBench } from "@/lib/bench";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import { checkCalendarConflict, type CalendarBusyEvent } from "@/lib/ics";
import { isSafeHttpUrl } from "@/lib/url-safety";

interface MeetupsViewProps {
  city?: CitySlug;
  meetups: MeetupItem[];
  venues: Venue[];
  rsvpState: Record<string, "going" | "interested">;
  rsvpsIncludedInCounts?: boolean;
  savedIds?: Set<string>;
  lists?: UserListItem[];
  isConvexLive?: boolean;
  calendarEvents?: CalendarBusyEvent[];
  referralOverrides?: { ft: string; ec: string };
  onToggleRsvp: (meetupId: string, status: "going" | "interested") => void;
  onCreateMeetup: (item: MeetupItem) => Promise<boolean> | boolean | void;
  onCancelMeetup?: (meetupId: string) => Promise<void> | void;
  onMarkAttendance?: (args: {
    meetupId: string;
    attendeeUserId: string;
    attendance: "attended" | "no_show" | "excused";
  }) => Promise<void> | void;
  onOpenCalendarSync?: () => void;
  defaultVenue?: Venue | null;
  userDisplayName: string;
}

type VenuePoolMode = "all" | "saved" | "bench" | "deals" | "list";

function HostAttendancePanel({
  meetupId,
  onMarkAttendance
}: {
  meetupId: string;
  onMarkAttendance?: (args: {
    meetupId: string;
    attendeeUserId: string;
    attendance: "attended" | "no_show" | "excused";
  }) => Promise<void> | void;
}) {
  const attendees = useQuery(api.meetups.listHostAttendees, {
    meetupId: meetupId as Id<"meetups">
  }) as MeetupAttendeeRow[] | undefined;
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  if (attendees === undefined) {
    return (
      <div className="mt-3 rounded-xl border border-line bg-subtle p-3 text-xs text-muted">
        Loading guest list...
      </div>
    );
  }

  const guests = attendees.filter((a) => !a.isHost);

  return (
    <div className="mt-3 rounded-xl border border-line bg-subtle p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-ink">
          Host Attendance ({attendees.length} going)
        </span>
        <span className="text-[11px] text-muted">
          Mark who arrived after your table starts.
        </span>
      </div>

      {guests.length === 0 ? (
        <p className="text-xs text-muted">
          No other guests have joined this table yet. Once attendees RSVP, you can check them in here.
        </p>
      ) : (
        <div className="space-y-2">
          {guests.map((guest) => {
            const busy = busyUserId === guest.userId;
            return (
              <div
                key={guest.userId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink truncate">
                    {guest.displayName}
                  </div>
                  <div className="text-[11px] text-muted truncate">
                    {guest.handle}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ["attended", "Showed Up"],
                      ["no_show", "No-Show"],
                      ["excused", "Excused"]
                    ] as const
                  ).map(([code, label]) => {
                    const active = guest.attendance === code;
                    const activeCls =
                      code === "attended"
                        ? "bg-matcha text-white border-matcha"
                        : code === "no_show"
                          ? "bg-closed text-white border-closed"
                          : "bg-ink text-white border-ink";
                    return (
                      <button
                        key={code}
                        type="button"
                        disabled={busy || !onMarkAttendance}
                        onClick={async () => {
                          if (!onMarkAttendance) return;
                          setBusyUserId(guest.userId);
                          try {
                            await onMarkAttendance({
                              meetupId,
                              attendeeUserId: guest.userId,
                              attendance: code
                            });
                          } finally {
                            setBusyUserId(null);
                          }
                        }}
                        className={`btn-press rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                          active
                            ? activeCls
                            : "bg-subtle border-line text-ink hover:border-ink"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function MeetupsView({
  city = "sydney",
  meetups,
  venues,
  rsvpState,
  rsvpsIncludedInCounts = false,
  savedIds = new Set(),
  lists = [],
  isConvexLive = false,
  calendarEvents = [],
  referralOverrides = { ft: "", ec: "" },
  onToggleRsvp,
  onCreateMeetup,
  onCancelMeetup,
  onMarkAttendance,
  onOpenCalendarSync,
  defaultVenue,
  userDisplayName
}: MeetupsViewProps) {
  const cfg = CITY_CONFIGS[city];
  const defaultPhysical = venues.find(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  );
  const [filterKind, setFilterKind] = useState<"all" | "official" | "tables">(
    "all"
  );
  const [showComposer, setShowComposer] = useState(Boolean(defaultVenue));
  const [title, setTitle] = useState(
    defaultVenue
      ? `${city === "melbourne" ? "Melbourne" : "NeurIPS"} Table at ${defaultVenue.name}`
      : ""
  );
  const [venueId, setVenueId] = useState(
    defaultVenue?.id || defaultPhysical?.id || "ho-jiak-haymarket"
  );
  const [venuePool, setVenuePool] = useState<VenuePoolMode>("all");
  const [selectedListId, setSelectedListId] = useState<string>(
    lists[0]?.id || ""
  );
  const [cuisineFilter, setCuisineFilter] = useState<string>("All");
  const [dateTime, setDateTime] = useState("2026-12-08T18:00");
  const [seats, setSeats] = useState(4);
  const [bookingMode, setBookingMode] = useState<
    "standard" | "host_first_table" | "host_eatclub"
  >("host_first_table");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const [expandedAttendanceId, setExpandedAttendanceId] = useState<
    string | null
  >(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    if (!defaultVenue) return;
    setShowComposer(true);
    setVenuePool("all");
    setCuisineFilter("All");
    setVenueId(defaultVenue.id);
    setTitle(
      `${city === "melbourne" ? "Melbourne" : "NeurIPS"} Table at ${defaultVenue.name}`
    );
    if (defaultVenue.deal?.platforms.includes("first_table")) {
      setBookingMode("host_first_table");
    } else if (defaultVenue.deal?.platforms.includes("eatclub")) {
      setBookingMode("host_eatclub");
    } else {
      setBookingMode("standard");
    }
  }, [defaultVenue, city]);

  const diningVenues = useMemo(
    () =>
      venues.filter(
        (v) =>
          v.tier !== "hq" &&
          v.tier !== "precinct" &&
          v.business_status !== "CLOSED_PERMANENTLY"
      ),
    [venues]
  );

  const poolVenues = useMemo(() => {
    if (venuePool === "saved") {
      return diningVenues.filter((v) => savedIds.has(v.id));
    }
    if (venuePool === "bench") {
      return [...diningVenues]
        .filter((v) => {
          const g = computeBench(v).grade;
          return g === "S" || g === "A";
        })
        .sort((a, b) => computeBench(b).score - computeBench(a).score);
    }
    if (venuePool === "deals") {
      return diningVenues.filter((v) => Boolean(v.deal));
    }
    if (venuePool === "list") {
      const activeList =
        lists.find((l) => l.id === selectedListId) || lists[0];
      if (!activeList) return [];
      const idSet = new Set(activeList.venueIds);
      return diningVenues.filter((v) => idSet.has(v.id));
    }
    return diningVenues;
  }, [diningVenues, venuePool, savedIds, lists, selectedListId]);

  const poolCuisines = useMemo(() => {
    const set = new Set<string>();
    poolVenues.forEach((v) => {
      if (v.cuisine) set.add(v.cuisine);
    });
    return Array.from(set).sort();
  }, [poolVenues]);

  const filteredPickerVenues = useMemo(() => {
    if (cuisineFilter === "All") return poolVenues;
    return poolVenues.filter((v) => v.cuisine === cuisineFilter);
  }, [poolVenues, cuisineFilter]);

  useEffect(() => {
    if (cuisineFilter !== "All" && !poolCuisines.includes(cuisineFilter)) {
      setCuisineFilter("All");
    }
  }, [poolCuisines, cuisineFilter]);

  useEffect(() => {
    if (
      filteredPickerVenues.length > 0 &&
      !filteredPickerVenues.some((v) => v.id === venueId)
    ) {
      setVenueId(filteredPickerVenues[0].id);
    }
  }, [filteredPickerVenues, venueId]);

  const selectedVenueObj = useMemo(
    () => diningVenues.find((v) => v.id === venueId) || null,
    [diningVenues, venueId]
  );

  const visibleMeetups = meetups.filter((m) => {
    if (filterKind === "official") return m.isOfficialSideEvent;
    if (filterKind === "tables") return !m.isOfficialSideEvent;
    return true;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenVenue = venues.find((v) => v.id === venueId);
    const venueName = chosenVenue?.name || cfg.defaultNeighborhood;
    const dt = new Date(dateTime);
    const newItem: MeetupItem = {
      id: `table-${Date.now()}`,
      title: title.trim() || `Table at ${venueName}`,
      venueId: chosenVenue?.id,
      venueName,
      neighborhood: chosenVenue?.neighborhood || cfg.name,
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
      isHost: true,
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
    referralOverrides.ft,
    city
  );
  const safeFtHref = isSafeHttpUrl(ftRef.url) ? ftRef.url : undefined;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
            Live Multi-User Meetups &amp; Real Side-Events
          </span>
          <h2 className="font-display mt-1 text-xl font-bold text-ink">
            {city === "melbourne"
              ? "Melbourne Community Tables & Group Dining"
              : "NeurIPS 2026 Sydney Tables & Verified Luma Side-Events"}
          </h2>
          <p className="mt-1 text-xs text-muted max-w-2xl">
            Host a 50% First Table or EatClub group table below so local diners and attendees can join
            {city === "sydney" ? ", or RSVP to official Luma side-events" : ""}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
          {safeFtHref && (
            <a
              href={safeFtHref}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press rounded-xl border-[1.5px] border-matcha bg-matcha-soft px-3.5 py-2 text-xs font-semibold text-matcha-ink hover:bg-matcha hover:text-white transition"
            >
              {ftRef.isReferralActive
                ? `First Table · ${HOST_REFERRAL_LABEL}`
                : `First Table ${cfg.name}`}
            </a>
          )}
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
            {cfg.quickHostPresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setVenuePool("all");
                  setCuisineFilter("All");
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

          {/* Uncluttered Venue Picker Filter Strip */}
          <div className="rounded-xl border border-line bg-subtle/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-muted mr-0.5">
                  Pick from:
                </span>
                {(
                  [
                    ["all", "All Spots"],
                    ["saved", `Saved (${savedIds.size})`],
                    ["bench", "Bench S/A"],
                    ["deals", "50% Deals"],
                    ["list", "From List"]
                  ] as Array<[VenuePoolMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setVenuePool(mode)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition ${
                      venuePool === mode
                        ? "bg-ink text-white border-ink"
                        : "bg-surface text-ink border-line hover:border-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter venues by cuisine"
                value={cuisineFilter}
                onChange={(e) => setCuisineFilter(e.target.value)}
                className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink"
              >
                <option value="All">All Cuisines</option>
                {poolCuisines.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {venuePool === "list" && lists.length > 0 && (
              <select
                aria-label="Choose a curated or personal list"
                value={selectedListId || lists[0]?.id || ""}
                onChange={(e) => setSelectedListId(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
              >
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title} ({l.authorHandle} · {l.venueIds.length} spots)
                  </option>
                ))}
              </select>
            )}

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                {cfg.name} Venue ({filteredPickerVenues.length})
              </span>
              {filteredPickerVenues.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-surface px-3 py-2 text-xs text-muted">
                  {venuePool === "saved"
                    ? "No saved spots yet. Tap the heart on any spot or switch to All Spots."
                    : "No venues match that filter. Try All Cuisines or All Spots."}
                </div>
              ) : (
                <select
                  value={venueId}
                  onChange={(e) => setVenueId(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink"
                >
                  {filteredPickerVenues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · {v.cuisine} · {v.neighborhood}
                      {v.deal ? ` · ${v.deal.badge}` : ""}
                    </option>
                  ))}
                </select>
              )}
            </label>

            {selectedVenueObj && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                <span className="font-semibold text-ink">
                  {selectedVenueObj.cuisine}
                </span>
                <span>·</span>
                <span>{selectedVenueObj.neighborhood}</span>
                <span>·</span>
                <span className="font-mono font-semibold text-ink">
                  Bench {computeBench(selectedVenueObj).score} (
                  {computeBench(selectedVenueObj).grade})
                </span>
                {selectedVenueObj.deal && (
                  <>
                    <span>·</span>
                    <span className="font-semibold text-matcha-ink">
                      {selectedVenueObj.deal.badge}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Table Title</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  city === "melbourne"
                    ? "e.g. Friday Dinner Table at Cumulus Inc."
                    : "e.g. RL & Agents Early First Table at Lotus Barangaroo"
                }
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Date &amp; Time (AEDT)
              </span>
              <input
                type="datetime-local"
                required
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
              />
            </label>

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
                <option value="host_first_table">
                  Host First Table (50% off)
                </option>
                <option value="host_eatclub">Host EatClub Deal</option>
                <option value="standard">Standard Walk-in / Booking</option>
              </select>
            </label>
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
              disabled={saving || filteredPickerVenues.length === 0}
              className="btn-press rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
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
          const goingCount =
            m.rsvpCount +
            (!rsvpsIncludedInCounts && myStatus === "going" ? 1 : 0);
          const interestedCount =
            m.interestedCount +
            (!rsvpsIncludedInCounts && myStatus === "interested" ? 1 : 0);
          const canManageHost = Boolean(m.isHost && !m.isOfficialSideEvent);
          const isAttendanceOpen = expandedAttendanceId === m.id;
          const isConfirmingCancel = confirmCancelId === m.id;

          return (
            <article
              key={m.id}
              className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-2"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                    {canManageHost && (
                      <span className="rounded-full bg-ink text-white px-2 py-0.5 font-semibold">
                        You&apos;re Hosting
                      </span>
                    )}
                    {calendarEvents.length > 0 &&
                      (() => {
                        const ms = Date.parse(m.startsAtIso);
                        if (!Number.isFinite(ms)) return null;
                        const chk = checkCalendarConflict(
                          calendarEvents,
                          ms,
                          120
                        );
                        return (
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold border ${
                              chk.free
                                ? "bg-matcha-soft text-matcha-ink border-matcha-border"
                                : "bg-rush-soft text-rush-ink border-rush-border"
                            }`}
                          >
                            {chk.free
                              ? "You're Free"
                              : `Busy: ${chk.conflictTitle}`}
                          </span>
                        );
                      })()}
                  </div>
                  <h3 className="font-display text-base font-bold text-ink">
                    {m.title}
                  </h3>
                  <p className="text-xs text-muted">
                    <strong className="text-ink">{m.venueName}</strong> (
                    {m.neighborhood}) · Hosted by{" "}
                    <span className="font-medium text-ink">{m.hostName}</span> ·{" "}
                    <span>{m.seatsTotal} seats</span>
                  </p>
                  <p className="text-xs text-muted leading-relaxed">
                    {m.description}
                  </p>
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
                      {myStatus === "going" ? "Going" : "Join Table"} (
                      {m.countsPending ? "Syncing..." : goingCount})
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
                      Interested (
                      {m.countsPending ? "Syncing..." : interestedCount})
                    </button>
                  </div>

                  {canManageHost && (
                    <div className="flex items-center gap-1.5 justify-end">
                      {isConvexLive && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAttendanceId((cur) =>
                              cur === m.id ? null : m.id
                            )
                          }
                          className={`btn-press rounded-xl border px-3 py-1.5 text-[11px] font-semibold ${
                            isAttendanceOpen
                              ? "bg-ink text-white border-ink"
                              : "bg-surface text-ink border-line hover:border-ink"
                          }`}
                        >
                          {isAttendanceOpen ? "Hide Attendance" : "Attendance"}
                        </button>
                      )}
                      {onCancelMeetup &&
                        (isConfirmingCancel ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={cancellingId === m.id}
                              onClick={async () => {
                                setCancellingId(m.id);
                                try {
                                  await onCancelMeetup(m.id);
                                  setConfirmCancelId(null);
                                  if (expandedAttendanceId === m.id) {
                                    setExpandedAttendanceId(null);
                                  }
                                } finally {
                                  setCancellingId(null);
                                }
                              }}
                              className="btn-press rounded-xl bg-closed px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
                            >
                              {cancellingId === m.id
                                ? "Cancelling..."
                                : "Confirm Cancel?"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              className="rounded-xl border border-line bg-surface px-2 py-1.5 text-[11px] font-semibold text-muted"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(m.id)}
                            className="btn-press rounded-xl border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-closed hover:border-closed"
                          >
                            Cancel Table
                          </button>
                        ))}
                    </div>
                  )}

                  {isSafeHttpUrl(m.externalUrl) && m.externalUrl && (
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
              </div>

              {canManageHost && isConvexLive && isAttendanceOpen && (
                <HostAttendancePanel
                  meetupId={m.id}
                  onMarkAttendance={onMarkAttendance}
                />
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
