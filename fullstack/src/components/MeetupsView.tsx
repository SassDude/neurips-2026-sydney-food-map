"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import {
  getUpcomingCityBookingIso,
  parseZonedDateTimeToMs
} from "@/lib/bookings";
import type {
  BookingTimeSlot,
  MeetupAttendeeRow,
  MeetupChatMessage,
  MeetupItem,
  SocialLinks,
  UserListItem,
  Venue,
  VenueReviewStats
} from "@/lib/types";
import { computeBench } from "@/lib/bench";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import {
  buildGoogleCalendarUrl,
  buildLumaCopyPayload,
  buildMeetupIcsFileContent,
  checkCalendarConflict,
  type CalendarBusyEvent
} from "@/lib/ics";
import { isSafeHttpUrl } from "@/lib/url-safety";
import {
  buildBlueskyPostIntentUrl,
  buildMeetupShortUrl,
  buildMeetupXPostDraft,
  buildXPostIntentUrl,
  estimateXPostLength,
  X_DEFAULT_VIA_HANDLE,
  X_MAX_TEXT_WITH_URL_CHARS
} from "@/lib/x-post-intent";
import {
  formatGroupRequestTweet,
  getConferenceOption,
  getConferenceOptionsForCity,
  normalizeGroupXHandle,
  validateConferenceId,
  type ConferenceId
} from "@/lib/group-tweets";
import { SocialLinksBadges } from "./SocialLinksBadges";

function XBrandIcon({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`${className} fill-current shrink-0`}
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export interface HostTablePreset {
  venue: Venue;
  title: string;
  seats: number;
  bookingMode: "standard" | "host_first_table" | "host_eatclub";
  description: string;
  dateTime?: string;
}

interface MeetupsViewProps {
  city?: CitySlug;
  meetups: MeetupItem[];
  venues: Venue[];
  rsvpState: Record<string, "going" | "interested">;
  rsvpsIncludedInCounts?: boolean;
  savedIds?: Set<string>;
  lists?: UserListItem[];
  isConvexLive?: boolean;
  highlightedMeetupId?: string | null;
  calendarEvents?: CalendarBusyEvent[];
  referralOverrides?: { ft: string; ec: string };
  onToggleRsvp: (meetupId: string, status: "going" | "interested") => void;
  onCreateMeetup: (
    item: MeetupItem
  ) => Promise<string | boolean | void> | string | boolean | void;
  onUpdateMeetup?: (args: {
    meetupId: string;
    title: string;
    startsAtIso: string;
    dateGroup: string;
    timeLabel: string;
    seatsTotal: number;
    bookingMode: "standard" | "host_first_table" | "host_eatclub";
    description: string;
    lumaUrl?: string;
    guestNote?: string;
  }) => Promise<boolean> | boolean | void;
  onCancelMeetup?: (meetupId: string) => Promise<void> | void;
  onMarkAttendance?: (args: {
    meetupId: string;
    attendeeUserId: string;
    attendance: "attended" | "no_show" | "excused";
  }) => Promise<void> | void;
  onPostTableMessage?: (
    meetupId: string,
    body: string
  ) => Promise<void> | void;
  pushEnabled?: boolean;
  pushAvailable?: boolean;
  onTogglePushAlerts?: () => Promise<void> | void;
  onOpenCalendarSync?: () => void;
  onOpenGroupMatch?: () => void;
  defaultVenue?: Venue | null;
  defaultPreset?: HostTablePreset | null;
  userDisplayName: string;
  userSocials?: SocialLinks;
  userXHandle?: string;
  reviewStatsByVenue?: Record<string, VenueReviewStats>;
  nowDate?: Date;
}

type VenuePoolMode = "all" | "saved" | "bench" | "deals" | "list";

function toLocalDateTimeInput(iso: string, city?: CitySlug): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return getUpcomingCityBookingIso(new Date(), city);
  const tz = CITY_CONFIGS[city ?? "sydney"].timezone;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

function downloadIcsFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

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
  const [busyUserIds, setBusyUserIds] = useState<Set<string>>(() => new Set());
  const busyUserIdsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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
            const busy = busyUserIds.has(guest.userId);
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
                        aria-pressed={active}
                        disabled={busy || !onMarkAttendance}
                        onClick={async () => {
                          if (!onMarkAttendance || busyUserIdsRef.current.has(guest.userId)) return;
                          busyUserIdsRef.current.add(guest.userId);
                          if (mountedRef.current) {
                            setBusyUserIds((prev) => {
                              const next = new Set(prev);
                              next.add(guest.userId);
                              return next;
                            });
                          }
                          try {
                            await onMarkAttendance({
                              meetupId,
                              attendeeUserId: guest.userId,
                              attendance: code
                            });
                          } catch {
                            // Allow row to unlock cleanly in finally
                          } finally {
                            busyUserIdsRef.current.delete(guest.userId);
                            if (mountedRef.current) {
                              setBusyUserIds((prev) => {
                                const next = new Set(prev);
                                next.delete(guest.userId);
                                return next;
                              });
                            }
                          }
                        }}
                        className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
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

function TableChatPanel({
  meetupId,
  city,
  guestNote,
  onPostTableMessage
}: {
  meetupId: string;
  city?: CitySlug;
  guestNote?: string;
  onPostTableMessage?: (
    meetupId: string,
    body: string
  ) => Promise<void> | void;
}) {
  const data = useQuery(api.meetups.listTableMessages, {
    meetupId: meetupId as Id<"meetups">
  }) as { authorized: boolean; messages: MeetupChatMessage[] } | undefined;
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !onPostTableMessage || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      await onPostTableMessage(meetupId, draft.trim());
      if (mountedRef.current) {
        setDraft("");
      }
    } catch {
      // Keep draft intact so guest or host can retry
    } finally {
      sendingRef.current = false;
      if (mountedRef.current) {
        setSending(false);
      }
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-line bg-subtle p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-ink">
          Confirmed-Guest Table Coordination
        </span>
        <span className="text-[11px] text-muted">
          Visible only to the host &amp; confirmed Going guests.
        </span>
      </div>

      {guestNote && (
        <div className="rounded-lg border border-matcha-border bg-matcha-soft px-3 py-2 text-xs text-matcha-ink">
          <span className="font-bold">Host arrival note:</span> {guestNote}
        </div>
      )}

      {data === undefined ? (
        <p className="text-xs text-muted">Loading table messages...</p>
      ) : !data.authorized ? (
        <p className="text-xs text-muted">
          Sign in and RSVP Going to view and send coordination messages for this table.
        </p>
      ) : (
        <>
          {data.messages.length === 0 ? (
            <p className="text-xs text-muted">
              No messages yet. Drop a quick note when you arrive or share where the table is seated.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {data.messages.map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-lg border border-line bg-surface px-3 py-2 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-ink">
                      {msg.authorName}{" "}
                      {msg.isHost && (
                        <span className="ml-1 rounded bg-ink px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                          Host
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-[10px] text-muted">
                      {new Date(msg.createdAt).toLocaleTimeString("en-AU", {
                        hour: "numeric",
                        minute: "2-digit",
                        timeZone: CITY_CONFIGS[city ?? "sydney"].timezone
                      })}
                    </span>
                  </div>
                  <p className="text-ink leading-relaxed">{msg.body}</p>
                </div>
              ))}
            </div>
          )}

          {onPostTableMessage && (
            <form onSubmit={handleSend} className="flex gap-2">
              <input
                type="text"
                aria-label="Table chat message"
                maxLength={280}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="e.g. Just arrived, table under Pat near the front window"
                className="flex-1 min-w-0 rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {sending ? "..." : "Send"}
              </button>
            </form>
          )}
        </>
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
  highlightedMeetupId = null,
  calendarEvents = [],
  referralOverrides = { ft: "", ec: "" },
  onToggleRsvp,
  onCreateMeetup,
  onUpdateMeetup,
  onCancelMeetup,
  onMarkAttendance,
  onPostTableMessage,
  pushEnabled = false,
  pushAvailable = false,
  onTogglePushAlerts,
  onOpenCalendarSync,
  onOpenGroupMatch,
  defaultVenue,
  defaultPreset,
  userDisplayName,
  userSocials,
  userXHandle,
  reviewStatsByVenue,
  nowDate
}: MeetupsViewProps) {
  const cfg = CITY_CONFIGS[city];
  const tzLabel = useMemo(() => {
    try {
      return (
        new Intl.DateTimeFormat("en-AU", {
          timeZone: cfg.timezone,
          timeZoneName: "short"
        })
          .formatToParts(nowDate ?? new Date())
          .find((p) => p.type === "timeZoneName")?.value || "AEST"
      );
    } catch {
      return "AEST";
    }
  }, [cfg.timezone, nowDate]);
  const defaultPhysical = venues.find(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  );
  const [filterKind, setFilterKind] = useState<"all" | "official" | "tables">(
    "all"
  );
  const [showComposer, setShowComposer] = useState(
    Boolean(defaultVenue || defaultPreset)
  );
  const [title, setTitle] = useState(
    defaultPreset?.title ||
      (defaultVenue
        ? `${city === "melbourne" ? "Melbourne" : "NeurIPS"} Table at ${defaultVenue.name}`
        : "")
  );
  const [venueId, setVenueId] = useState(
    defaultPreset?.venue.id ||
      defaultVenue?.id ||
      defaultPhysical?.id ||
      cfg.quickHostPresets[0]?.venueId ||
      ""
  );
  const [venuePool, setVenuePool] = useState<VenuePoolMode>("all");
  const [selectedListId, setSelectedListId] = useState<string>(
    lists[0]?.id || ""
  );
  const [cuisineFilter, setCuisineFilter] = useState<string>("All");
  const [dateTime, setDateTime] = useState(
    () =>
      defaultPreset?.dateTime ||
      getUpcomingCityBookingIso(nowDate ?? new Date(), city)
  );
  const [seats, setSeats] = useState(defaultPreset?.seats || 4);
  const [bookingMode, setBookingMode] = useState<
    "standard" | "host_first_table" | "host_eatclub"
  >(defaultPreset?.bookingMode || "host_first_table");
  const [description, setDescription] = useState(
    defaultPreset?.description || ""
  );
  const [guestNote, setGuestNote] = useState("");
  const [lumaUrl, setLumaUrl] = useState("");
  const [conference, setConference] = useState<ConferenceId>(() =>
    validateConferenceId(undefined, city)
  );
  const resolvedDefaultXHandle = userXHandle || userSocials?.xHandle || "";
  const [hostXHandle, setHostXHandle] = useState(resolvedDefaultXHandle);
  const hasPrefilledHandleRef = useRef(Boolean(resolvedDefaultXHandle));
  const copiedTimerRef = useRef<number | null>(null);
  const copiedLumaTimerRef = useRef<number | null>(null);
  const copiedPostTimerRef = useRef<number | null>(null);
  const copiedBannerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      if (copiedLumaTimerRef.current !== null) {
        window.clearTimeout(copiedLumaTimerRef.current);
        copiedLumaTimerRef.current = null;
      }
      if (copiedPostTimerRef.current !== null) {
        window.clearTimeout(copiedPostTimerRef.current);
        copiedPostTimerRef.current = null;
      }
      if (copiedBannerTimerRef.current !== null) {
        window.clearTimeout(copiedBannerTimerRef.current);
        copiedBannerTimerRef.current = null;
      }
    };
  }, []);
  const [tweetOptIn, setTweetOptIn] = useState<boolean>(() =>
    Boolean(normalizeGroupXHandle(resolvedDefaultXHandle))
  );
  const [tweetOptInTouched, setTweetOptInTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const conferenceOptions = useMemo(
    () => getConferenceOptionsForCity(city),
    [city]
  );
  const normalizedHostXHandle = useMemo(
    () => normalizeGroupXHandle(hostXHandle),
    [hostXHandle]
  );

  useEffect(() => {
    setConference(validateConferenceId(undefined, city));
  }, [city]);

  useEffect(() => {
    if (resolvedDefaultXHandle && !hasPrefilledHandleRef.current) {
      hasPrefilledHandleRef.current = true;
      setHostXHandle(resolvedDefaultXHandle);
    }
  }, [resolvedDefaultXHandle]);

  useEffect(() => {
    if (normalizedHostXHandle && !tweetOptInTouched) {
      setTweetOptIn(true);
    }
  }, [normalizedHostXHandle, tweetOptInTouched]);

  const [expandedAttendanceId, setExpandedAttendanceId] = useState<
    string | null
  >(null);
  const [expandedChatId, setExpandedChatId] = useState<string | null>(null);
  const [editingMeetupId, setEditingMeetupId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDateTime, setEditDateTime] = useState(() =>
    getUpcomingCityBookingIso(nowDate ?? new Date(), city)
  );
  const [editSeats, setEditSeats] = useState(4);
  const [editBookingMode, setEditBookingMode] = useState<
    "standard" | "host_first_table" | "host_eatclub"
  >("standard");
  const [editDescription, setEditDescription] = useState("");
  const [editGuestNote, setEditGuestNote] = useState("");
  const [editLumaUrl, setEditLumaUrl] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const savingEditRef = useRef(false);

  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const cancellingIdsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedLumaId, setCopiedLumaId] = useState<string | null>(null);
  const [publishedBanner, setPublishedBanner] = useState<{
    id: string;
    title: string;
    inviteUrl: string;
    draftText: string;
    seatsLeft: number;
  } | null>(null);
  const [copiedPostText, setCopiedPostText] = useState(false);
  const [copiedBannerLink, setCopiedBannerLink] = useState(false);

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

  useEffect(() => {
    if (!defaultPreset) return;
    setShowComposer(true);
    setVenuePool("all");
    setCuisineFilter("All");
    setVenueId(defaultPreset.venue.id);
    setTitle(defaultPreset.title);
    setSeats(defaultPreset.seats);
    setBookingMode(defaultPreset.bookingMode);
    setDescription(defaultPreset.description);
    if (defaultPreset.dateTime) {
      setDateTime(defaultPreset.dateTime);
    }
  }, [defaultPreset]);

  useEffect(() => {
    if (!highlightedMeetupId) return;
    const el = document.getElementById(`meetup-card-${highlightedMeetupId}`);
    if (el) {
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: "center"
      });
    }
  }, [highlightedMeetupId, meetups.length]);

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

  const venueById = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues]
  );

  const poolVenues = useMemo(() => {
    if (venuePool === "saved") {
      return diningVenues.filter((v) => savedIds.has(v.id));
    }
    if (venuePool === "bench") {
      return [...diningVenues]
        .filter((v) => {
          const g = computeBench(v, reviewStatsByVenue?.[v.id]).grade;
          return g === "S" || g === "A";
        })
        .sort(
          (a, b) =>
            computeBench(b, reviewStatsByVenue?.[b.id]).score -
            computeBench(a, reviewStatsByVenue?.[a.id]).score
        );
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
  }, [diningVenues, venuePool, savedIds, lists, selectedListId, reviewStatsByVenue]);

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

  const [composerSlots, setComposerSlots] = useState<{
    status: "idle" | "loading" | "ready" | "error";
    slots: BookingTimeSlot[];
    date: string;
    guests: number;
  }>({ status: "idle", slots: [], date: "2026-12-08", guests: 4 });

  const [rawComposerDate = "", rawComposerTime = ""] = dateTime.split("T");
  const composerDate = /^\d{4}-\d{2}-\d{2}$/.test(rawComposerDate)
    ? rawComposerDate
    : "2026-12-08";
  const composerTime = /^\d{2}:\d{2}/.test(rawComposerTime)
    ? rawComposerTime.slice(0, 5)
    : "19:00";
  const composerGuests = Math.max(
    1,
    Math.min(12, Number.isFinite(seats) ? Math.round(seats) : 4)
  );
  const supportsLiveSevenRooms = Boolean(
    selectedVenueObj &&
      selectedVenueObj.booking_mode === "embedded" &&
      selectedVenueObj.booking_embed_type === "sevenrooms"
  );

  useEffect(() => {
    if (!showComposer || !selectedVenueObj || !supportsLiveSevenRooms) {
      setComposerSlots((prev) =>
        prev.status === "idle" && prev.slots.length === 0
          ? prev
          : { status: "idle", slots: [], date: composerDate, guests: composerGuests }
      );
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setComposerSlots((prev) => ({
        ...prev,
        status: "loading",
        date: composerDate,
        guests: composerGuests
      }));
      fetch(
        `/api/booking-slots?venueId=${encodeURIComponent(selectedVenueObj.id)}&date=${encodeURIComponent(composerDate)}&time=${encodeURIComponent(composerTime)}&guests=${composerGuests}`,
        { signal: controller.signal }
      )
        .then((res) =>
          res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))
        )
        .then((data: { slots?: BookingTimeSlot[]; date?: string; guests?: number }) => {
          if (controller.signal.aborted) return;
          setComposerSlots({
            status: "ready",
            slots: Array.isArray(data?.slots) ? data.slots : [],
            date: typeof data?.date === "string" ? data.date : composerDate,
            guests:
              typeof data?.guests === "number" ? data.guests : composerGuests
          });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setComposerSlots({
            status: "error",
            slots: [],
            date: composerDate,
            guests: composerGuests
          });
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    showComposer,
    selectedVenueObj,
    supportsLiveSevenRooms,
    composerDate,
    composerTime,
    composerGuests
  ]);

  const visibleMeetups = meetups.filter((m) => {
    if (filterKind === "official") return m.isOfficialSideEvent;
    if (filterKind === "tables") return !m.isOfficialSideEvent;
    return true;
  });

  const buildInviteUrl = (m: MeetupItem): string =>
    buildMeetupShortUrl({
      meetupId: m.id,
      city,
      origin:
        typeof window !== "undefined"
          ? window.location.origin
          : "https://wheresgood.food"
    });

  const handleShareInvite = async (m: MeetupItem) => {
    const inviteUrl = buildInviteUrl(m);
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({
          title: `${m.title} | wheresgood.food`,
          text: `Join our table at ${m.venueName} (${m.dateGroup} at ${m.timeLabel})`,
          url: inviteUrl
        });
      } else {
        await navigator.clipboard.writeText(inviteUrl);
      }
      if (!mountedRef.current) return;
      setCopiedId(m.id);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        if (!mountedRef.current) return;
        setCopiedId((cur) => (cur === m.id ? null : cur));
      }, 2400);
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        "name" in err &&
        (err as { name?: string }).name === "AbortError"
      ) {
        return;
      }
      try {
        await navigator.clipboard.writeText(inviteUrl);
        if (!mountedRef.current) return;
        setCopiedId(m.id);
        if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = window.setTimeout(() => {
          copiedTimerRef.current = null;
          if (!mountedRef.current) return;
          setCopiedId((cur) => (cur === m.id ? null : cur));
        }, 2400);
      } catch {
        // Ignore clipboard errors
      }
    }
  };

  const handleCopyForLuma = async (m: MeetupItem) => {
    const inviteUrl = buildInviteUrl(m);
    const vObj = m.venueId ? venueById.get(m.venueId) : undefined;
    const payload = buildLumaCopyPayload({
      title: m.title,
      venueName: m.venueName,
      neighborhood: m.neighborhood,
      address: vObj?.address,
      dateGroup: m.dateGroup,
      timeLabel: m.timeLabel,
      seatsTotal: m.seatsTotal,
      description: m.description,
      dealNote: m.dealNote,
      inviteUrl
    });
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      // Ignore clipboard errors
    }
    if (!mountedRef.current) return;
    setCopiedLumaId(m.id);
    if (copiedLumaTimerRef.current !== null) window.clearTimeout(copiedLumaTimerRef.current);
    copiedLumaTimerRef.current = window.setTimeout(() => {
      copiedLumaTimerRef.current = null;
      if (!mountedRef.current) return;
      setCopiedLumaId((cur) => (cur === m.id ? null : cur));
    }, 3500);
    window.open("https://lu.ma/create", "_blank", "noopener,noreferrer");
  };

  const startEditing = (m: MeetupItem) => {
    setEditingMeetupId(m.id);
    setEditTitle(m.title);
    setEditDateTime(toLocalDateTimeInput(m.startsAtIso, m.city ?? city));
    setEditSeats(m.seatsTotal);
    setEditBookingMode(
      m.bookingMode === "official_side_event" ? "standard" : m.bookingMode
    );
    setEditDescription(m.description);
    setEditGuestNote(m.guestNote || "");
    setEditLumaUrl(m.lumaUrl || "");
  };

  const handleSaveEdit = async (e: React.FormEvent, meetupId: string) => {
    e.preventDefault();
    if (!onUpdateMeetup || savingEditRef.current) return;
    const targetMeetup = meetups.find((item) => item.id === meetupId);
    const targetTimeZone = CITY_CONFIGS[targetMeetup?.city ?? city].timezone;
    const ms = parseZonedDateTimeToMs(editDateTime, targetTimeZone);
    if (!Number.isFinite(ms)) return;
    const dt = new Date(ms);
    savingEditRef.current = true;
    setSavingEdit(true);
    try {
      const ok = await onUpdateMeetup({
        meetupId,
        title: editTitle.trim(),
        startsAtIso: dt.toISOString(),
        dateGroup: new Intl.DateTimeFormat("en-AU", {
          weekday: "short",
          month: "short",
          day: "numeric",
          timeZone: targetTimeZone
        }).format(dt),
        timeLabel: new Intl.DateTimeFormat("en-AU", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: targetTimeZone
        }).format(dt),
        seatsTotal: editSeats,
        bookingMode: editBookingMode,
        description: editDescription.trim(),
        guestNote: editGuestNote.trim() || undefined,
        lumaUrl: editLumaUrl.trim() || undefined
      });
      if (ok !== false && mountedRef.current) {
        setEditingMeetupId(null);
      }
    } catch {
      // Keep editor open so host can retry
    } finally {
      savingEditRef.current = false;
      if (mountedRef.current) {
        setSavingEdit(false);
      }
    }
  };

  const effectiveMeetupTweetOptIn = Boolean(
    tweetOptIn && normalizedHostXHandle
  );

  const liveMeetupTweetPreview = useMemo(() => {
    if (!effectiveMeetupTweetOptIn || !normalizedHostXHandle) return null;
    const chosenVenue = venues.find((v) => v.id === venueId);
    const venueName = chosenVenue?.name || cfg.defaultNeighborhood;
    const neighborhood = chosenVenue?.neighborhood || cfg.name;
    const parsedMs = parseZonedDateTimeToMs(dateTime, cfg.timezone);
    const fallbackMs = parseZonedDateTimeToMs(
      getUpcomingCityBookingIso(nowDate ?? new Date(), city),
      cfg.timezone
    );
    const validMs = Number.isFinite(parsedMs)
      ? parsedMs
      : Number.isFinite(fallbackMs)
        ? fallbackMs
        : (nowDate ?? new Date()).getTime();
    const validDt = new Date(validMs);
    try {
      return formatGroupRequestTweet({
        sourceType: "meetup",
        city,
        conference,
        requesterXHandle: normalizedHostXHandle,
        title: title.trim() || `Table at ${venueName}`,
        venueName,
        neighborhood,
        dateGroup: new Intl.DateTimeFormat("en-AU", {
          weekday: "short",
          month: "short",
          day: "numeric",
          timeZone: cfg.timezone
        }).format(validDt),
        timeLabel: new Intl.DateTimeFormat("en-AU", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: cfg.timezone
        }).format(validDt),
        seatsTotal: seats,
        bookingMode,
        description:
          description.trim() ||
          `Open ${city === "melbourne" ? cfg.name : "NeurIPS 2026"} dinner table. RSVP so we can confirm final headcount.`
      });
    } catch {
      return null;
    }
  }, [
    bookingMode,
    cfg.defaultNeighborhood,
    cfg.name,
    cfg.timezone,
    city,
    conference,
    dateTime,
    description,
    effectiveMeetupTweetOptIn,
    normalizedHostXHandle,
    nowDate,
    seats,
    title,
    venueId,
    venues
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const chosenVenue = venues.find((v) => v.id === venueId);
      const venueName = chosenVenue?.name || cfg.defaultNeighborhood;
      const parsedMs = parseZonedDateTimeToMs(dateTime, cfg.timezone);
      const fallbackMs = parseZonedDateTimeToMs(
        getUpcomingCityBookingIso(nowDate ?? new Date(), city),
        cfg.timezone
      );
      const validMs = Number.isFinite(parsedMs)
        ? parsedMs
        : Number.isFinite(fallbackMs)
          ? fallbackMs
          : (nowDate ?? new Date()).getTime();
      const dt = new Date(validMs);
      const newItem: MeetupItem = {
        id: `table-${Date.now()}`,
        city,
        conference,
        hostXHandle: normalizedHostXHandle,
        tweetOptIn: effectiveMeetupTweetOptIn,
        title: title.trim() || `Table at ${venueName}`,
        venueId: chosenVenue?.id,
        venueName,
        neighborhood: chosenVenue?.neighborhood || cfg.name,
        startsAtIso: dt.toISOString(),
        dateGroup: new Intl.DateTimeFormat("en-AU", {
          weekday: "short",
          month: "short",
          day: "numeric",
          timeZone: cfg.timezone
        }).format(dt),
        timeLabel: new Intl.DateTimeFormat("en-AU", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: cfg.timezone
        }).format(dt),
        hostName: userDisplayName || "Community Host",
        hostHandle: userSocials?.xHandle,
        hostSocials: userSocials,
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
        lumaUrl: lumaUrl.trim() || undefined,
        guestNote: guestNote.trim() || undefined,
        sourceLabel:
          bookingMode === "host_first_table"
            ? "Host First Table · 50% Off"
            : bookingMode === "host_eatclub"
              ? "Host EatClub Table"
              : "Community Table",
        description:
          description.trim() ||
          `Open ${city === "melbourne" ? cfg.name : "NeurIPS 2026"} dinner table. RSVP so we can confirm final headcount.`,
        isOfficialSideEvent: false,
        isHost: true,
        attendeeHandles: []
      };

      const result = await onCreateMeetup(newItem);
      if (result === false || !mountedRef.current) {
        return;
      }
      const createdId =
        typeof result === "string" && result.trim()
          ? result.trim()
          : newItem.id;
      const inviteUrl = buildMeetupShortUrl({
        meetupId: createdId,
        city,
        origin:
          typeof window !== "undefined"
            ? window.location.origin
            : "https://wheresgood.food"
      });
      const draft = buildMeetupXPostDraft({
        title: newItem.title,
        venueName: newItem.venueName,
        neighborhood: newItem.neighborhood,
        dateGroup: newItem.dateGroup,
        timeLabel: newItem.timeLabel,
        seatsTotal: newItem.seatsTotal,
        goingCount: 1,
        bookingMode: newItem.bookingMode,
        isOfficialSideEvent: false,
        city,
        inviteUrl
      });
      setPublishedBanner({
        id: createdId,
        title: newItem.title,
        inviteUrl: draft.url,
        draftText: draft.text,
        seatsLeft: draft.seatsLeft
      });
      setCopiedPostText(false);
      setCopiedBannerLink(false);
      setShowComposer(false);
      setTitle("");
      setDescription("");
      setGuestNote("");
      setLumaUrl("");
    } catch {
      // Keep composer open so host can retry
    } finally {
      savingRef.current = false;
      if (mountedRef.current) {
        setSaving(false);
      }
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
            {city === "sydney" ? ", or RSVP to official Luma side-events" : ""}. Every table includes a shareable invite link, calendar export, email reminders, and confirmed-guest coordination chat.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenGroupMatch && (
            <button
              type="button"
              onClick={onOpenGroupMatch}
              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border border-accent/75 bg-accent-soft px-3.5 py-2 text-xs font-semibold text-accent-ink hover:border-accent"
            >
              Group Taste Match →
            </button>
          )}
          {pushAvailable && onTogglePushAlerts && (
            <button
              type="button"
              aria-pressed={pushEnabled}
              onClick={() => onTogglePushAlerts()}
              className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                pushEnabled
                  ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                  : "bg-subtle border-line-strong text-ink hover:border-ink"
              }`}
            >
              {pushEnabled ? "Table Alerts On" : "Enable Table Alerts"}
            </button>
          )}
          {onOpenCalendarSync && (
            <button
              type="button"
              onClick={onOpenCalendarSync}
              className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border px-3.5 py-2 text-xs font-semibold ${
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
              className="btn-press inline-flex items-center min-h-[44px] sm:min-h-[36px] rounded-xl border-[1.5px] border-matcha bg-matcha-soft px-3.5 py-2 text-xs font-semibold text-matcha-ink hover:bg-matcha hover:text-white transition"
            >
              {ftRef.isReferralActive
                ? `First Table · ${HOST_REFERRAL_LABEL}`
                : `First Table ${cfg.name}`}
            </a>
          )}
          <button
            type="button"
            aria-expanded={showComposer}
            onClick={() => setShowComposer((v) => !v)}
            className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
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
                className="min-h-[44px] sm:min-h-[36px] rounded-full border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink transition"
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
                    aria-pressed={venuePool === mode}
                    onClick={() => setVenuePool(mode)}
                    className={`min-h-[44px] sm:min-h-[36px] rounded-full px-2.5 py-1 text-[11px] font-semibold border transition ${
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
                className="rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-[11px] font-medium text-ink"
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
                className="w-full rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-xs text-ink"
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
                  className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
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
                  Bench {computeBench(selectedVenueObj, reviewStatsByVenue?.[selectedVenueObj.id]).score} (
                  {computeBench(selectedVenueObj, reviewStatsByVenue?.[selectedVenueObj.id]).grade})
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
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Date &amp; Time ({tzLabel})
              </span>
              <input
                type="datetime-local"
                required
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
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
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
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
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
              >
                <option value="host_first_table">
                  Host First Table (50% off)
                </option>
                <option value="host_eatclub">Host EatClub Deal</option>
                <option value="standard">Standard Walk-in / Booking</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs sm:col-span-2">
              <span className="font-semibold text-ink">Conference / Event</span>
              <select
                aria-label="Conference or event"
                value={conference}
                onChange={(e) =>
                  setConference(validateConferenceId(e.target.value, city))
                }
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
              >
                {conferenceOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {supportsLiveSevenRooms && selectedVenueObj && (
            <div className="rounded-xl border border-matcha-border bg-matcha-soft/55 px-3 py-2.5 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase text-matcha-ink">
                  {composerSlots.status === "loading"
                    ? `Checking live ${composerGuests}p tables at ${selectedVenueObj.name}...`
                    : `Live ${composerGuests}p SevenRooms slots (${composerSlots.date})`}
                </span>
                <span className="text-[11px] text-muted">
                  Tap a verified time to snap your table schedule
                </span>
              </div>
              {composerSlots.status === "ready" && composerSlots.slots.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {composerSlots.slots.slice(0, 6).map((slot) => {
                    const targetDt = `${composerSlots.date}T${slot.time24}`;
                    const selected = dateTime === targetDt;
                    return (
                      <button
                        key={slot.time24}
                        type="button"
                        onClick={() => setDateTime(targetDt)}
                        aria-pressed={selected}
                        className={`btn-press min-h-[44px] sm:min-h-[34px] rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold tabular transition ${
                          selected
                            ? "bg-matcha text-white border-matcha"
                            : "bg-surface text-matcha-ink border-matcha-border hover:bg-matcha hover:text-white"
                        }`}
                      >
                        {slot.label}
                      </button>
                    );
                  })}
                </div>
              )}
              {composerSlots.status === "ready" && composerSlots.slots.length === 0 && (
                <p className="text-[11px] text-muted">
                  No open {composerGuests}p tables near {composerTime} on{" "}
                  {composerSlots.date} — try adjusting seat count or time.
                </p>
              )}
              {composerSlots.status === "error" && (
                <p className="text-[11px] text-muted">
                  Live SevenRooms check unavailable right now — you can still pick any time above.
                </p>
              )}
            </div>
          )}

          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">Table Vibe / Notes</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Splitting Peking duck and dumplings before the evening poster session."
              className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Confirmed-Guest Arrival Note{" "}
                <span className="font-normal text-muted">(private to Going)</span>
              </span>
              <input
                type="text"
                maxLength={240}
                value={guestNote}
                onChange={(e) => setGuestNote(e.target.value)}
                placeholder="e.g. Booking under Pat, grey hoodie, or WhatsApp link"
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Luma Event Link{" "}
                <span className="font-normal text-muted">(optional cross-post)</span>
              </span>
              <input
                type="url"
                value={lumaUrl}
                onChange={(e) => setLumaUrl(e.target.value)}
                placeholder="https://lu.ma/your-event"
                className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
              />
            </label>
          </div>

          <div className="rounded-xl border border-line bg-subtle/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(normalizedHostXHandle && tweetOptIn)}
                  disabled={!normalizedHostXHandle}
                  onChange={(e) => {
                    setTweetOptInTouched(true);
                    setTweetOptIn(e.target.checked);
                  }}
                  className="rounded border-line accent-ink h-4 w-4 disabled:opacity-50"
                />
                <span>
                  Tweet this open table from @wheresgoodfood tagging me
                </span>
              </label>

              <input
                type="text"
                aria-label="X handle for @wheresgoodfood shoutout"
                value={hostXHandle}
                onChange={(e) => setHostXHandle(e.target.value)}
                placeholder="@yourhandle (for @wheresgoodfood tag)"
                className="w-full sm:w-64 rounded-xl border border-line-strong bg-surface px-3 py-1.5 text-base sm:text-xs text-ink"
              />
            </div>

            {!normalizedHostXHandle ? (
              <p className="text-[11px] text-muted">
                Add your X @handle to let @wheresgoodfood tag you and your conference group table.
              </p>
            ) : liveMeetupTweetPreview ? (
              <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[11px] text-ink">
                <div className="font-mono text-[10px] font-bold uppercase text-muted mb-0.5">
                  @wheresgoodfood X Preview
                </div>
                <p className="leading-relaxed break-words">
                  {liveMeetupTweetPreview}
                </p>
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="min-h-[44px] sm:min-h-[36px] rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || filteredPickerVenues.length === 0}
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {saving ? "Publishing..." : "Publish Live Table"}
            </button>
          </div>
        </form>
      )}

      {publishedBanner && (
        <section
          aria-label="Share published table on X"
          className="anim-arc-in rounded-2xl border border-ink/20 bg-surface p-4 sm:p-5 shadow-card space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
                Table Live · Ready to Fill Seats
              </span>
              <h3 className="font-display text-sm sm:text-base font-bold text-ink mt-0.5">
                Table is live! Need diners? Post on X
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Edit your message or @-mention conference friends, then open X with your invite link &amp; live seat card attached.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPublishedBanner(null)}
              aria-label="Dismiss X share prompt"
              className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center shrink-0 rounded-full border border-line text-muted hover:text-ink hover:border-ink"
            >
              ×
            </button>
          </div>

          <textarea
            aria-label="Edit X post draft"
            rows={3}
            maxLength={
              X_MAX_TEXT_WITH_URL_CHARS - (X_DEFAULT_VIA_HANDLE.length + 6)
            }
            value={publishedBanner.draftText}
            onChange={(e) =>
              setPublishedBanner((prev) =>
                prev ? { ...prev, draftText: e.target.value } : null
              )
            }
            className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
            <span className="truncate max-w-full sm:max-w-md font-mono">
              Attached invite link: {publishedBanner.inviteUrl}
            </span>
            <span className="font-mono font-semibold text-ink tabular">
              {estimateXPostLength(
                publishedBanner.draftText,
                publishedBanner.inviteUrl,
                X_DEFAULT_VIA_HANDLE
              )}{" "}
              / 280 chars (incl. link &amp; @{X_DEFAULT_VIA_HANDLE})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildXPostIntentUrl(
                publishedBanner.draftText,
                publishedBanner.inviteUrl,
                { via: X_DEFAULT_VIA_HANDLE }
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
            >
              <XBrandIcon className="h-3.5 w-3.5" />
              <span>Post on X</span>
            </a>
            <a
              href={buildBlueskyPostIntentUrl(
                publishedBanner.draftText,
                publishedBanner.inviteUrl
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border border-line-strong bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
            >
              <span>Bluesky</span>
            </a>
            <button
              type="button"
              onClick={async () => {
                const fullText = `${publishedBanner.draftText.trim()}\n${publishedBanner.inviteUrl}`;
                try {
                  await navigator.clipboard.writeText(fullText);
                  if (!mountedRef.current) return;
                  setCopiedPostText(true);
                  if (copiedPostTimerRef.current !== null) window.clearTimeout(copiedPostTimerRef.current);
                  copiedPostTimerRef.current = window.setTimeout(() => {
                    copiedPostTimerRef.current = null;
                    if (!mountedRef.current) return;
                    setCopiedPostText(false);
                  }, 2400);
                } catch {
                  // Ignore clipboard errors
                }
              }}
              className="btn-press min-h-[44px] sm:min-h-[34px] rounded-xl border border-line bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
            >
              {copiedPostText ? "Copied Post!" : "Copy Post"}
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    publishedBanner.inviteUrl
                  );
                  if (!mountedRef.current) return;
                  setCopiedBannerLink(true);
                  if (copiedBannerTimerRef.current !== null) window.clearTimeout(copiedBannerTimerRef.current);
                  copiedBannerTimerRef.current = window.setTimeout(() => {
                    copiedBannerTimerRef.current = null;
                    if (!mountedRef.current) return;
                    setCopiedBannerLink(false);
                  }, 2400);
                } catch {
                  // Ignore clipboard errors
                }
              }}
              className="btn-press min-h-[44px] sm:min-h-[34px] rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
            >
              {copiedBannerLink ? "Invite Link Copied" : "Copy Invite Link"}
            </button>
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", `All (${meetups.length})`],
            [
              "official",
              `Verified ${city === "melbourne" ? cfg.name : "NeurIPS"} Side-Events (${meetups.filter((m) => m.isOfficialSideEvent).length})`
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
            aria-pressed={filterKind === key}
            onClick={() => setFilterKind(key)}
            className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold border ${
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
          const seatsLeft = Math.max(0, m.seatsTotal - goingCount);
          const isFull = !m.isOfficialSideEvent && seatsLeft === 0;
          const canManageHost = Boolean(m.isHost && !m.isOfficialSideEvent);
          const canAccessChat = Boolean(
            !m.isOfficialSideEvent && (canManageHost || myStatus === "going")
          );
          const isAttendanceOpen = expandedAttendanceId === m.id;
          const isChatOpen = expandedChatId === m.id;
          const isEditing = editingMeetupId === m.id;
          const isConfirmingCancel = confirmCancelId === m.id;
          const isHighlighted = highlightedMeetupId === m.id;
          const vObj = m.venueId ? venueById.get(m.venueId) : undefined;
          const inviteUrl = buildInviteUrl(m);
          const calEvent = {
            id: m.id,
            title: m.title,
            venueName: m.venueName,
            neighborhood: m.neighborhood,
            address: vObj?.address,
            startsAtIso: m.startsAtIso,
            description: m.description,
            inviteUrl
          };
          const googleCalUrl = buildGoogleCalendarUrl(calEvent);
          const confOpt = getConferenceOption(m.conference, m.city ?? city);
          const safeLumaHref =
            m.lumaUrl && isSafeHttpUrl(m.lumaUrl) ? m.lumaUrl : undefined;
          const xDraft = buildMeetupXPostDraft({
            title: m.title,
            venueName: m.venueName,
            neighborhood: m.neighborhood,
            dateGroup: m.dateGroup,
            timeLabel: m.timeLabel,
            seatsTotal: m.seatsTotal,
            goingCount,
            bookingMode: m.bookingMode,
            isOfficialSideEvent: m.isOfficialSideEvent,
            city,
            inviteUrl
          });

          return (
            <article
              id={`meetup-card-${m.id}`}
              key={m.id}
              className={`rounded-2xl border bg-surface p-4 shadow-card space-y-2.5 transition ${
                isHighlighted
                  ? "border-accent ring-2 ring-accent/25"
                  : "border-line"
              }`}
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
                    {m.conference && (
                      <span className="rounded-full px-2 py-0.5 font-semibold border border-line bg-subtle text-ink">
                        {confOpt.shortName}
                      </span>
                    )}
                    {!m.isOfficialSideEvent && (
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold border tabular ${
                          isFull
                            ? "bg-closed-soft border-closed-border text-closed-ink"
                            : "bg-matcha-soft border-matcha-border text-matcha-ink"
                        }`}
                      >
                        {isFull
                          ? "Table Full"
                          : `${seatsLeft} of ${m.seatsTotal} seat${seatsLeft === 1 ? "" : "s"} left`}
                      </span>
                    )}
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
                    <span className="font-medium text-ink">{m.hostName}</span>
                  </p>
                  {m.hostSocials && (
                    <SocialLinksBadges socials={m.hostSocials} showAffiliation />
                  )}
                  <p className="text-xs text-muted leading-relaxed">
                    {m.description}
                  </p>
                  {m.dealNote && (
                    <p className="text-[11px] font-semibold text-matcha-ink bg-matcha-soft border border-matcha-border rounded-lg px-2.5 py-1 inline-block">
                      {m.dealNote}
                    </p>
                  )}

                  {/* Quick Share + Calendar + Luma Action Strip */}
                  <div className="pt-1 flex flex-wrap items-center gap-1.5">
                    <a
                      href={xDraft.intentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Post ${m.title} on X`}
                      className="btn-press inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg border border-ink bg-ink px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-ink-2"
                    >
                      <XBrandIcon className="h-3 w-3" />
                      <span>Post on X</span>
                    </a>
                    <a
                      href={xDraft.blueskyIntentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Post ${m.title} on Bluesky`}
                      className="btn-press inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] rounded-lg border border-line-strong bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      <span>Bluesky</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleShareInvite(m)}
                      className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      {copiedId === m.id ? "Invite Link Copied" : "Share Invite"}
                    </button>
                    <a
                      href={googleCalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-press inline-flex items-center min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      + Google Cal
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        downloadIcsFile(
                          `${m.venueName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`,
                          buildMeetupIcsFileContent(calEvent)
                        )
                      }
                      className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      .ics File
                    </button>
                    {canManageHost && (
                      <button
                        type="button"
                        onClick={() => handleCopyForLuma(m)}
                        className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border border-accent/30 bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-ink hover:border-accent"
                      >
                        {copiedLumaId === m.id
                          ? "Copied! Paste in Luma"
                          : "Copy for Luma"}
                      </button>
                    )}
                    {safeLumaHref && (
                      <a
                        href={safeLumaHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-press inline-flex items-center min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                      >
                        Luma Page
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap sm:flex-col items-stretch sm:items-end gap-2 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-pressed={myStatus === "going"}
                      disabled={isFull && myStatus !== "going"}
                      onClick={() => onToggleRsvp(m.id, "going")}
                      className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-xl px-3.5 py-2 text-xs font-semibold border disabled:opacity-50 ${
                        myStatus === "going"
                          ? "bg-ink text-white border-ink"
                          : "bg-subtle text-ink border-line hover:border-ink"
                      }`}
                    >
                      {myStatus === "going"
                        ? "Going"
                        : isFull
                          ? "Full"
                          : "Join Table"}{" "}
                      ({m.countsPending ? "Syncing..." : goingCount})
                    </button>
                    <button
                      type="button"
                      aria-pressed={myStatus === "interested"}
                      onClick={() => onToggleRsvp(m.id, "interested")}
                      title={
                        isFull && !m.isOfficialSideEvent && myStatus !== "going"
                          ? "We'll email you if a seat opens"
                          : undefined
                      }
                      className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-xl px-3 py-2 text-xs font-semibold border ${
                        myStatus === "interested"
                          ? "bg-accent text-white border-accent"
                          : "bg-surface text-muted border-line hover:text-ink"
                      }`}
                    >
                      {isFull && !m.isOfficialSideEvent && myStatus !== "going"
                        ? myStatus === "interested"
                          ? "On Waitlist"
                          : "Join Waitlist"
                        : "Interested"}{" "}
                      ({m.countsPending ? "Syncing..." : interestedCount})
                    </button>
                  </div>

                  {canAccessChat && isConvexLive && (
                    <button
                      type="button"
                      aria-expanded={isChatOpen}
                      onClick={() =>
                        setExpandedChatId((cur) => (cur === m.id ? null : m.id))
                      }
                      className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border px-3 py-1.5 text-[11px] font-semibold ${
                        isChatOpen
                          ? "bg-matcha text-white border-matcha"
                          : "bg-matcha-soft text-matcha-ink border-matcha-border hover:border-matcha"
                      }`}
                    >
                      {isChatOpen ? "Hide Table Chat" : "Table Chat & Arrival"}
                    </button>
                  )}

                  {canManageHost && (
                    <div className="flex flex-wrap items-center gap-1.5 justify-end">
                      {onUpdateMeetup && (
                        <button
                          type="button"
                          aria-expanded={isEditing}
                          onClick={() =>
                            isEditing
                              ? setEditingMeetupId(null)
                              : startEditing(m)
                          }
                          className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border px-3 py-1.5 text-[11px] font-semibold ${
                            isEditing
                              ? "bg-ink text-white border-ink"
                              : "bg-surface text-ink border-line hover:border-ink"
                          }`}
                        >
                          {isEditing ? "Close Edit" : "Edit"}
                        </button>
                      )}
                      {isConvexLive && (
                        <button
                          type="button"
                          aria-expanded={isAttendanceOpen}
                          onClick={() =>
                            setExpandedAttendanceId((cur) =>
                              cur === m.id ? null : m.id
                            )
                          }
                          className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border px-3 py-1.5 text-[11px] font-semibold ${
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
                                if (cancellingIdsRef.current.has(m.id)) return;
                                cancellingIdsRef.current.add(m.id);
                                setCancellingId(m.id);
                                try {
                                  await onCancelMeetup(m.id);
                                  if (!mountedRef.current) return;
                                  setConfirmCancelId(null);
                                  if (expandedAttendanceId === m.id) {
                                    setExpandedAttendanceId(null);
                                  }
                                  if (expandedChatId === m.id) {
                                    setExpandedChatId(null);
                                  }
                                } catch {
                                  // Keep confirmation visible so host can retry
                                } finally {
                                  cancellingIdsRef.current.delete(m.id);
                                  if (mountedRef.current) {
                                    setCancellingId((curr) =>
                                      curr === m.id ? null : curr
                                    );
                                  }
                                }
                              }}
                              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-closed px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
                            >
                              {cancellingId === m.id
                                ? "Cancelling..."
                                : "Confirm Cancel?"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              className="min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-surface px-2 py-1.5 text-[11px] font-semibold text-muted"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(m.id)}
                            className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-closed-ink hover:border-closed"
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
                      className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] text-center rounded-xl border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      Official Luma RSVP
                    </a>
                  )}
                </div>
              </div>

              {canManageHost && isEditing && (
                <form
                  onSubmit={(e) => handleSaveEdit(e, m.id)}
                  className="mt-3 rounded-xl border border-line-strong bg-subtle p-3.5 space-y-3"
                >
                  <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-ink">
                    Edit Table Details (No Need to Cancel)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ink">Title</span>
                      <input
                        type="text"
                        required
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-xs text-ink"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ink">
                        Date &amp; Time
                      </span>
                      <input
                        type="datetime-local"
                        required
                        value={editDateTime}
                        onChange={(e) => setEditDateTime(e.target.value)}
                        className="w-full rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-xs text-ink"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ink">
                        Seats ({Math.max(2, goingCount)}–12)
                      </span>
                      <input
                        type="number"
                        min={Math.max(2, goingCount)}
                        max={12}
                        value={editSeats}
                        onChange={(e) => setEditSeats(Number(e.target.value))}
                        className="w-full rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-xs text-ink"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ink">
                        Booking Type
                      </span>
                      <select
                        value={editBookingMode}
                        onChange={(e) =>
                          setEditBookingMode(
                            e.target.value as
                              | "standard"
                              | "host_first_table"
                              | "host_eatclub"
                          )
                        }
                        className="w-full rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-xs text-ink"
                      >
                        <option value="host_first_table">
                          Host First Table (50% off)
                        </option>
                        <option value="host_eatclub">Host EatClub Deal</option>
                        <option value="standard">
                          Standard Walk-in / Booking
                        </option>
                      </select>
                    </label>
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-ink">Notes</span>
                    <textarea
                      rows={2}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      className="w-full rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-xs text-ink"
                    />
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ink">
                        Confirmed-Guest Arrival Note
                      </span>
                      <input
                        type="text"
                        maxLength={240}
                        value={editGuestNote}
                        onChange={(e) => setEditGuestNote(e.target.value)}
                        placeholder="Only shown to Going guests"
                        className="w-full rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-xs text-ink"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-ink">
                        Luma Event URL (optional)
                      </span>
                      <input
                        type="url"
                        value={editLumaUrl}
                        onChange={(e) => setEditLumaUrl(e.target.value)}
                        placeholder="https://lu.ma/..."
                        className="w-full rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-base sm:text-xs text-ink"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingMeetupId(null)}
                      className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg bg-ink px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {savingEdit ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </form>
              )}

              {canAccessChat && isConvexLive && isChatOpen && (
                <TableChatPanel
                  meetupId={m.id}
                  city={m.city ?? city}
                  guestNote={m.guestNote}
                  onPostTableMessage={onPostTableMessage}
                />
              )}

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
