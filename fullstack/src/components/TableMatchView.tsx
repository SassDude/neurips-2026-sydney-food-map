"use client";

import React, { useEffect, useMemo, useState } from "react";
import type {
  MatchedTable,
  MeetupItem,
  SocialLinks,
  TableMatchProfile,
  TableMatchState,
  TableMessage,
  TriedEntry,
  Venue
} from "@/lib/types";
import type { CalendarBusyEvent } from "@/lib/ics";
import type { CitySlug } from "@/lib/cities";
import { computeBench } from "@/lib/bench";
import { getCityClock, getCityOpenStatus } from "@/lib/hours";
import { getDealReferralUrl } from "@/lib/referrals";
import { hasAnySocials, normalizeSocialLinks } from "@/lib/socials";
import {
  recommendForGroup,
  tableDropToGroupMember,
  type GroupMemberPreference,
  type TasteProfile
} from "@/lib/taste";
import {
  AREA_META,
  DROP_WINDOWS,
  LOOKING_FOR_OPTIONS,
  NEURIPS_RESEARCH_TRACKS,
  SYDNEY_AREAS,
  buildMeetupFromTable,
  formMatchedTables,
  generateTableIcs,
  scorePairCompatibility
} from "@/lib/matching";
import {
  MATCH_SCENARIO_PRESETS,
  createCompatibleSandboxDiner
} from "@/lib/matching-scenarios";
import {
  formatGroupRequestTweet,
  getConferenceOption,
  getConferenceOptionsForCity,
  normalizeGroupXHandle,
  validateConferenceId,
  type ConferenceId
} from "@/lib/group-tweets";
import { CuisineIcon } from "./CuisineIcon";
import { SocialLinksBadges } from "./SocialLinksBadges";
import {
  buildMeetupShortUrl,
  buildTableMatchXPostDraft
} from "@/lib/x-post-intent";

export interface TableMatchViewProps {
  city?: CitySlug;
  matches: TableMatchProfile[];
  venues?: Venue[];
  cuisines: string[];
  matchStates?: Record<string, TableMatchState>;
  calendarEvents?: CalendarBusyEvent[];
  referralOverrides?: { ft: string; ec: string };
  userDisplayName: string;
  userHandle?: string;
  userSocials?: SocialLinks;
  userSavedVenueIds?: string[];
  userTriedVenueIds?: string[];
  onSaveUserSocials?: (socials: SocialLinks) => void;
  onOpenProfile?: () => void;
  onJoinMatch: (m: TableMatchProfile) => Promise<boolean | void> | boolean | void;
  onLeaveMatch?: (profileId: string) => Promise<void> | void;
  onUpdateMatchState?: (next: TableMatchState) => Promise<void> | void;
  onOpenVenue?: (venue: Venue) => void;
  onPublishToMeetups?: (meetup: MeetupItem) => Promise<string | void> | string | void;
  tasteProfile?: TasteProfile;
  triedMap?: Record<string, TriedEntry>;
  dislikedIds?: Set<string>;
  onHostMeetupAtVenue?: (venue: Venue) => void;
}

const STATUS_BADGE_STYLES: Record<MatchedTable["status"], string> = {
  forming: "bg-amber-50 text-amber-900 border-amber-200",
  ready: "bg-sky-50 text-sky-900 border-sky-200",
  full: "bg-emerald-50 text-emerald-900 border-emerald-200",
  confirmed: "bg-emerald-100 text-emerald-950 border-emerald-300",
  booked: "bg-ink text-white border-ink"
};

const STATUS_LABELS: Record<MatchedTable["status"], string> = {
  forming: "Forming",
  ready: "Ready",
  full: "Full Table",
  confirmed: "Seats Confirmed",
  booked: "Table Booked"
};

function createBaseState(table: MatchedTable): TableMatchState {
  const confirmations: Record<string, "pending" | "confirmed" | "declined"> = {};
  for (const m of table.members) {
    confirmations[m.profile.id] = m.rsvpStatus;
  }
  return {
    matchKey: table.matchKey,
    timeWindow: table.timeWindow,
    venueId: table.selectedVenue?.venue.id,
    captainHandle: table.captainHandle,
    bookingStatus: table.bookingStatus,
    bookingNote: table.bookingNote,
    revealedEarly: table.revealReason === "early_preview",
    confirmations,
    messages: [...table.messages],
    updatedAt: Date.now()
  };
}

export function TableMatchView({
  city = "sydney",
  matches,
  venues = [],
  cuisines,
  matchStates = {},
  calendarEvents = [],
  referralOverrides = { ft: "", ec: "" },
  userDisplayName,
  userHandle,
  userSocials,
  userSavedVenueIds = [],
  userTriedVenueIds = [],
  onSaveUserSocials,
  onOpenProfile,
  onJoinMatch,
  onLeaveMatch,
  onUpdateMatchState,
  onOpenVenue,
  onPublishToMeetups,
  tasteProfile,
  triedMap = {},
  dislikedIds,
  onHostMeetupAtVenue
}: TableMatchViewProps) {
  const diningCuisines = useMemo(
    () =>
      cuisines.filter(
        (c) =>
          c !== "Beaches & Ocean Pools" &&
          c !== "Walks & Sights" &&
          c !== "Food Precincts"
      ),
    [cuisines]
  );

  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [groupDietaryFilter, setGroupDietaryFilter] = useState<string>("");
  const [groupBudgetCap, setGroupBudgetCap] = useState<string>("");

  const toggleGroupMember = (id: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= 4
          ? [...prev.slice(1), id]
          : [...prev, id]
    );
  };

  const groupCandidateOptions = useMemo<GroupMemberPreference[]>(() => {
    const opts: GroupMemberPreference[] = [];
    if (tasteProfile) {
      for (const crew of Object.values(tasteProfile.crewProfiles)) {
        if (crew.key === "__solo__") continue;
        opts.push({
          id: `crew:${crew.key}`,
          label: `@${crew.name}`,
          crewKey: crew.key,
          cuisines: crew.topCuisines,
          neighborhoods: crew.topNeighborhoods
        });
      }
    }
    for (const drop of matches.slice(0, 8)) {
      opts.push(tableDropToGroupMember(drop));
    }
    if (opts.length === 0) {
      opts.push(
        {
          id: "preset:icc-quick",
          label: "ICC Poster Crew ($–$$)",
          cuisines: ["Malaysian & SE Asian", "Vietnamese", "Japanese"],
          neighborhoods: ["Haymarket", "Darling Harbour"],
          budgetTier: "$$"
        },
        {
          id: "preset:veg-friend",
          label: "Vegetarian Friend",
          dietary: "Vegetarian",
          budgetTier: "$$"
        }
      );
    }
    return opts;
  }, [tasteProfile, matches]);

  const activeGroupMembers = useMemo<GroupMemberPreference[]>(() => {
    const picked = groupCandidateOptions.filter((o) =>
      selectedGroupIds.includes(o.id)
    );
    const base =
      picked.length > 0 ? picked : groupCandidateOptions.slice(0, 1);
    if (!groupDietaryFilter && !groupBudgetCap) return base;
    return [
      ...base,
      {
        id: "group-constraint",
        label: "Group Rule",
        ...(groupDietaryFilter ? { dietary: groupDietaryFilter } : {}),
        ...(groupBudgetCap ? { budgetTier: groupBudgetCap } : {})
      }
    ];
  }, [
    groupCandidateOptions,
    selectedGroupIds,
    groupDietaryFilter,
    groupBudgetCap
  ]);

  const groupRecommendations = useMemo(() => {
    if (!venues.length || !tasteProfile) return [];
    const clk = getCityClock(city);
    return recommendForGroup({
      venues,
      baseProfile: tasteProfile,
      groupMembers: activeGroupMembers,
      triedMap,
      dislikedIds,
      benchScoreFn: (v) => computeBench(v).score,
      isOpenNowFn: (v) => getCityOpenStatus(v).isOpenNow,
      sydneyHour: clk.hourFloat,
      limit: 4
    });
  }, [city, venues, tasteProfile, activeGroupMembers, triedMap, dislikedIds]);

  // Join form state
  const [customName, setCustomName] = useState("");
  const [area, setArea] = useState<string>(SYDNEY_AREAS[0]);
  const [lookingFor, setLookingFor] = useState<string>(LOOKING_FOR_OPTIONS[0]);
  const [researchTrack, setResearchTrack] = useState<string>(
    userSocials?.researchTrack || NEURIPS_RESEARCH_TRACKS[0]
  );
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([
    "Coffee & Brunch",
    "Malaysian & SE Asian"
  ]);
  const [timeWindow, setTimeWindow] = useState<string>(DROP_WINDOWS[3]);
  const [groupSize, setGroupSize] = useState(4);
  const [budgetTier, setBudgetTier] = useState<"$" | "$$" | "$$$">("$$");
  const [dietary, setDietary] = useState("No restrictions");
  const [firstTableOptIn, setFirstTableOptIn] = useState(true);
  const [vibeNote, setVibeNote] = useState("");
  const [showDropSocials, setShowDropSocials] = useState(false);
  const [affiliation, setAffiliation] = useState(userSocials?.affiliation || "");
  const [xHandle, setXHandle] = useState(userSocials?.xHandle || "");
  const [scholarUrl, setScholarUrl] = useState(userSocials?.scholarUrl || "");
  const [githubUrl, setGithubUrl] = useState(userSocials?.githubUrl || "");
  const [linkedinUrl, setLinkedinUrl] = useState(userSocials?.linkedinUrl || "");
  const [websiteUrl, setWebsiteUrl] = useState(userSocials?.websiteUrl || "");
  const [conference, setConference] = useState<ConferenceId>(() =>
    validateConferenceId(undefined, city)
  );
  const [tweetOptIn, setTweetOptIn] = useState<boolean>(() =>
    Boolean(normalizeGroupXHandle(userSocials?.xHandle))
  );
  const [tweetOptInTouched, setTweetOptInTouched] = useState(false);
  const [joinedNotice, setJoinedNotice] = useState<string | null>(null);
  const [myJoinedIds, setMyJoinedIds] = useState<string[]>([]);

  const conferenceOptions = useMemo(
    () => getConferenceOptionsForCity(city),
    [city]
  );
  const normalizedXHandle = useMemo(
    () => normalizeGroupXHandle(xHandle),
    [xHandle]
  );

  useEffect(() => {
    setConference(validateConferenceId(undefined, city));
  }, [city]);

  useEffect(() => {
    setAffiliation(userSocials?.affiliation || "");
    setResearchTrack(userSocials?.researchTrack || NEURIPS_RESEARCH_TRACKS[0]);
    setXHandle(userSocials?.xHandle || "");
    setScholarUrl(userSocials?.scholarUrl || "");
    setGithubUrl(userSocials?.githubUrl || "");
    setLinkedinUrl(userSocials?.linkedinUrl || "");
    setWebsiteUrl(userSocials?.websiteUrl || "");
  }, [userSocials]);

  useEffect(() => {
    if (normalizedXHandle && !tweetOptInTouched) {
      setTweetOptIn(true);
    }
  }, [normalizedXHandle, tweetOptInTouched]);

  // Test Matching Lab (isolated Sandbox Mode)
  const [labOpen, setLabOpen] = useState(false);
  const [sandboxActive, setSandboxActive] = useState(false);
  const [sandboxScenarioId, setSandboxScenarioId] = useState<string | null>(null);
  const [sandboxProfiles, setSandboxProfiles] = useState<TableMatchProfile[]>([]);
  const [sandboxStates, setSandboxStates] = useState<Record<string, TableMatchState>>({});
  const [sandboxQueue, setSandboxQueue] = useState<TableMatchProfile[]>([]);
  const [simulatedNowMs, setSimulatedNowMs] = useState<number | null>(null);

  // Per-table transient UI state
  const [chatInputs, setChatInputs] = useState<Record<string, string>>({});
  const [bookingNotes, setBookingNotes] = useState<Record<string, string>>({});
  const [bookingFormOpen, setBookingFormOpen] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [icsKey, setIcsKey] = useState<string | null>(null);
  const [publishedKeys, setPublishedKeys] = useState<Record<string, boolean>>({});
  const [publishedMeetupIds, setPublishedMeetupIds] = useState<
    Record<string, string>
  >({});

  const effectiveHandle =
    userHandle ||
    `@${(userDisplayName || "researcher").toLowerCase().replace(/[^a-z0-9]/g, "") || "researcher"}`;

  const activeProfiles = sandboxActive ? sandboxProfiles : matches;
  const activeStates = sandboxActive ? sandboxStates : matchStates;

  const activeViewerProfileId = useMemo(() => {
    const owned = activeProfiles.find(
      (p) =>
        myJoinedIds.includes(p.id) ||
        p.handle === effectiveHandle ||
        (sandboxActive && p.displayName.startsWith("You"))
    );
    return owned?.id;
  }, [activeProfiles, myJoinedIds, effectiveHandle, sandboxActive]);

  const matchingResult = useMemo(
    () =>
      formMatchedTables(activeProfiles, venues, {
        nowMs: sandboxActive && simulatedNowMs !== null ? simulatedNowMs : undefined,
        persistedStates: activeStates,
        calendarEvents,
        viewerProfileId: activeViewerProfileId
      }),
    [
      activeProfiles,
      venues,
      sandboxActive,
      simulatedNowMs,
      activeStates,
      calendarEvents,
      activeViewerProfileId
    ]
  );

  // Live pre-submit compatibility hint
  const draftCompatibilityCount = useMemo(() => {
    const draft: TableMatchProfile = {
      id: "__draft__",
      displayName: customName.trim() || userDisplayName || "You",
      handle: effectiveHandle,
      area,
      lookingFor,
      preferredCuisines: selectedCuisines,
      timeWindow,
      groupSize,
      budgetTier,
      dietary,
      firstTableOptIn,
      researchTrack: researchTrack !== "Any / Open" ? researchTrack : undefined,
      vibeNote: ""
    } as TableMatchProfile;
    return activeProfiles.filter(
      (p) => scorePairCompatibility(draft, p).compatible
    ).length;
  }, [
    activeProfiles,
    area,
    budgetTier,
    customName,
    dietary,
    effectiveHandle,
    firstTableOptIn,
    groupSize,
    lookingFor,
    researchTrack,
    selectedCuisines,
    timeWindow,
    userDisplayName
  ]);

  const toggleCuisine = (c: string) => {
    setSelectedCuisines((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev.slice(0, 2), c]
    );
  };

  const commitState = async (next: TableMatchState) => {
    if (sandboxActive) {
      setSandboxStates((prev) => ({ ...prev, [next.matchKey]: next }));
      return;
    }
    await onUpdateMatchState?.(next);
  };

  const handleLoadScenario = (scenarioId: string) => {
    const preset = MATCH_SCENARIO_PRESETS.find((s) => s.id === scenarioId);
    if (!preset) return;
    setSandboxActive(true);
    setSandboxScenarioId(preset.id);
    setSandboxProfiles(preset.profiles.map((p) => ({ ...p })));
    setSandboxStates({});
    setSandboxQueue((preset.extraCompatibleQueue || []).map((p) => ({ ...p })));
    setSimulatedNowMs(preset.defaultNowMs);
    setLabOpen(true);
    setJoinedNotice(null);
  };

  const handleExitSandbox = () => {
    setSandboxActive(false);
    setSandboxScenarioId(null);
    setSandboxProfiles([]);
    setSandboxStates({});
    setSandboxQueue([]);
    setSimulatedNowMs(null);
    setPublishedKeys({});
  };

  const handleInjectCompatibleDiner = () => {
    if (!sandboxActive) return;
    if (sandboxQueue.length > 0) {
      const [next, ...rest] = sandboxQueue;
      setSandboxProfiles((prev) => [...prev, next]);
      setSandboxQueue(rest);
      return;
    }
    const seed =
      matchingResult.tables[0]?.members[0]?.profile || sandboxProfiles[0];
    const extra = createCompatibleSandboxDiner(seed, seed?.timeWindow || timeWindow);
    setSandboxProfiles((prev) => [...prev, extra]);
  };

  const formSocials = useMemo(
    () =>
      normalizeSocialLinks({
        affiliation,
        researchTrack: researchTrack !== "Any / Open" ? researchTrack : undefined,
        xHandle,
        scholarUrl,
        githubUrl,
        linkedinUrl,
        websiteUrl
      }),
    [affiliation, researchTrack, xHandle, scholarUrl, githubUrl, linkedinUrl, websiteUrl]
  );

  const effectiveTweetOptIn = Boolean(
    !sandboxActive && tweetOptIn && normalizedXHandle
  );

  const liveTweetPreview = useMemo(() => {
    if (!effectiveTweetOptIn || !normalizedXHandle) return null;
    try {
      return formatGroupRequestTweet({
        sourceType: "table_drop",
        city,
        conference,
        requesterXHandle: normalizedXHandle,
        area,
        lookingFor,
        preferredCuisines:
          selectedCuisines.length > 0 ? selectedCuisines : ["Coffee & Brunch"],
        timeWindow,
        groupSize,
        budgetTier,
        dietary,
        firstTableOptIn,
        vibeNote,
        researchTrack:
          researchTrack !== "Any / Open" ? researchTrack : undefined
      });
    } catch {
      return null;
    }
  }, [
    area,
    budgetTier,
    city,
    conference,
    dietary,
    effectiveTweetOptIn,
    firstTableOptIn,
    groupSize,
    lookingFor,
    normalizedXHandle,
    researchTrack,
    selectedCuisines,
    timeWindow,
    vibeNote
  ]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCuisines.length === 0) return;
    const displayName = customName.trim() || userDisplayName || "You";
    const handle = `@${displayName.toLowerCase().replace(/[^a-z0-9]/g, "") || "researcher"}`;
    const newId = `${sandboxActive ? "sim" : "match"}-${Date.now()}`;
    const selectedTrack =
      researchTrack !== "Any / Open" ? researchTrack : undefined;
    const item: TableMatchProfile = {
      id: newId,
      city,
      conference,
      tweetOptIn: effectiveTweetOptIn,
      displayName,
      handle,
      area,
      lookingFor,
      preferredCuisines: selectedCuisines,
      timeWindow,
      groupSize,
      budgetTier,
      dietary,
      firstTableOptIn,
      vibeNote:
        vibeNote.trim() ||
        "In Sydney for NeurIPS week and down for great food.",
      neuripsTrack: sandboxActive ? "Sandbox Test" : "NeurIPS Week Drop",
      researchTrack: selectedTrack,
      savedVenueIds:
        userSavedVenueIds.length > 0 ? userSavedVenueIds : undefined,
      triedVenueIds:
        userTriedVenueIds.length > 0 ? userTriedVenueIds : undefined,
      createdAt: Date.now(),
      socials: formSocials
    };

    setMyJoinedIds((prev) => [...prev, newId]);
    if (sandboxActive) {
      setSandboxProfiles((prev) => [...prev, item]);
      setJoinedNotice(
        "Added to Sandbox Test Pool (live pool untouched). Check Matched Tables or Waiting Pool below!"
      );
    } else {
      if (formSocials && onSaveUserSocials) {
        onSaveUserSocials(formSocials);
      }
      const ok = await onJoinMatch(item);
      if (ok === false) {
        return;
      }
      setJoinedNotice(
        effectiveTweetOptIn && normalizedXHandle
          ? `Added to the NeurIPS Week Drop pool! Live matches & table updates sync automatically — @wheresgoodfood shoutout queued for ${normalizedXHandle}.`
          : "Added to the NeurIPS Week Drop pool! Live matches & table updates sync automatically."
      );
    }
    setVibeNote("");
  };

  const handleRemoveProfile = async (profileId: string) => {
    if (sandboxActive) {
      setSandboxProfiles((prev) => prev.filter((p) => p.id !== profileId));
      return;
    }
    await onLeaveMatch?.(profileId);
  };

  const handleSeatRsvp = async (
    table: MatchedTable,
    profileId: string,
    nextStatus: "confirmed" | "pending" | "declined"
  ) => {
    const base = activeStates[table.matchKey] || createBaseState(table);
    const next: TableMatchState = {
      ...base,
      confirmations: {
        ...base.confirmations,
        [profileId]: nextStatus
      },
      updatedAt: Date.now()
    };
    await commitState(next);
  };

  const handleConfirmAllSandboxSeats = async (table: MatchedTable) => {
    const base = activeStates[table.matchKey] || createBaseState(table);
    const confirmations = { ...base.confirmations };
    for (const m of table.members) {
      confirmations[m.profile.id] = "confirmed";
    }
    await commitState({
      ...base,
      confirmations,
      updatedAt: Date.now()
    });
  };

  const handleRevealEarly = async (table: MatchedTable) => {
    const base = activeStates[table.matchKey] || createBaseState(table);
    await commitState({
      ...base,
      revealedEarly: true,
      updatedAt: Date.now()
    });
  };

  const handleSwitchVenue = async (table: MatchedTable, venueId: string) => {
    const base = activeStates[table.matchKey] || createBaseState(table);
    await commitState({
      ...base,
      venueId,
      updatedAt: Date.now()
    });
  };

  const handleToggleCaptain = async (table: MatchedTable, handle: string) => {
    const base = activeStates[table.matchKey] || createBaseState(table);
    await commitState({
      ...base,
      captainHandle: base.captainHandle === handle ? undefined : handle,
      updatedAt: Date.now()
    });
  };

  const handleMarkBooked = async (table: MatchedTable) => {
    const base = activeStates[table.matchKey] || createBaseState(table);
    const note = (bookingNotes[table.matchKey] ?? base.bookingNote ?? "").trim();
    await commitState({
      ...base,
      captainHandle: base.captainHandle || effectiveHandle,
      bookingStatus: "booked",
      bookingNote:
        note ||
        `Table booked for ${table.members.length} guests (${table.slot.timeLabel})`,
      updatedAt: Date.now()
    });
    setBookingFormOpen((prev) => ({ ...prev, [table.matchKey]: false }));
  };

  const handleSendChat = async (table: MatchedTable, textOverride?: string) => {
    const text = (textOverride ?? chatInputs[table.matchKey] ?? "").trim();
    if (!text) return;
    const base = activeStates[table.matchKey] || createBaseState(table);
    const msg: TableMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorName: userDisplayName || "You",
      authorHandle: effectiveHandle,
      text,
      createdAt: Date.now()
    };
    await commitState({
      ...base,
      messages: [...base.messages, msg].slice(-50),
      updatedAt: Date.now()
    });
    if (!textOverride) {
      setChatInputs((prev) => ({ ...prev, [table.matchKey]: "" }));
    }
  };

  const handleDownloadIcs = (table: MatchedTable) => {
    const ics = generateTableIcs(table);
    try {
      const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `neurips-table-${table.slot.dateGroup.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Safe fallback for non-browser test environments
    }
    setIcsKey(table.matchKey);
    setTimeout(() => setIcsKey(null), 2200);
  };

  const handleCopySummary = (table: MatchedTable) => {
    navigator.clipboard?.writeText(table.shareSummary).catch(() => {});
    setCopiedKey(table.matchKey);
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handlePublishMeetup = async (table: MatchedTable) => {
    if (!onPublishToMeetups) return;
    const meetup = buildMeetupFromTable(table);
    const createdId = await onPublishToMeetups(meetup);
    const resolvedId =
      typeof createdId === "string" && createdId.trim()
        ? createdId.trim()
        : meetup.id;
    setPublishedKeys((prev) => ({ ...prev, [table.matchKey]: true }));
    setPublishedMeetupIds((prev) => ({
      ...prev,
      [table.matchKey]: resolvedId
    }));
  };

  const firstTableClockAnchor =
    matchingResult.tables[0]?.slot.startsAtMs ||
    Date.parse("2026-12-08T19:00:00+11:00");

  return (
    <div className="space-y-5">
      {venues.length > 0 && tasteProfile && (
        <div className="rounded-2xl border border-line bg-white p-5 shadow-card space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-mono text-[10.5px] font-bold uppercase text-matcha">
                Group Taste Match
              </div>
              <h2 className="font-display text-xl font-bold text-ink">
                Where Should Our Group Eat?
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Blends your Taste Profile with your dining companions or live Table Drop buddies and filters by group dietary/budget rules.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(["$", "$$", "$$$"] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() =>
                    setGroupBudgetCap((prev) => (prev === tier ? "" : tier))
                  }
                  className={`btn-press rounded-full border px-2.5 py-1 font-semibold ${
                    groupBudgetCap === tier
                      ? "bg-ink text-white border-ink"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  ≤ {tier}
                </button>
              ))}
              {(
                [
                  { id: "vegetarian", label: "Veg" },
                  { id: "halal_friendly", label: "Halal" },
                  { id: "gluten_free", label: "GF" }
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() =>
                    setGroupDietaryFilter((prev) => (prev === d.id ? "" : d.id))
                  }
                  className={`btn-press rounded-full border px-2.5 py-1 font-semibold ${
                    groupDietaryFilter === d.id
                      ? "bg-matcha text-white border-matcha"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] font-bold uppercase text-muted mr-1">
              Dining with:
            </span>
            {groupCandidateOptions.map((opt) => {
              const selected = selectedGroupIds.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleGroupMember(opt.id)}
                  className={`btn-press rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    selected
                      ? "bg-accent text-white border-accent"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  {selected ? "✓ " : "+ "}
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {groupRecommendations.map((rec) => (
              <div
                key={rec.venue.id}
                className="rounded-xl border border-line bg-subtle p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-ink truncate">
                      {rec.venue.name}
                    </span>
                    <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10.5px] font-bold text-matcha-ink shrink-0 tabular">
                      {rec.matchPercent}% · {rec.satisfiesCount}/{rec.totalMembers} match
                    </span>
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">
                    {rec.venue.cuisine} · {rec.venue.neighborhood}
                    {rec.venue.price ? ` · ${rec.venue.price}` : ""} ·{" "}
                    {rec.venue.walk_min}m walk
                  </div>
                  <p className="text-[11px] font-medium text-matcha-ink mt-1">
                    {rec.reasons.join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {onOpenVenue && (
                    <button
                      type="button"
                      onClick={() => onOpenVenue(rec.venue)}
                      className="btn-press rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      Inspect
                    </button>
                  )}
                  {onHostMeetupAtVenue && (
                    <button
                      type="button"
                      onClick={() => onHostMeetupAtVenue(rec.venue)}
                      className="btn-press rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2"
                    >
                      Host Table Here
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Header + Test Matching Lab Toggle */}
      <div className="rounded-2xl border border-line bg-white p-5 sm:p-6 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-rose-maple">
              <span>Timeleft-style Conference Drops</span>
              <span className="text-muted">·</span>
              <span className="text-muted">Mon Dec 7 - Sat Dec 12</span>
              <span className="text-muted">·</span>
              <span className="text-muted">Secret table revealed 2h prior</span>
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink">
              NeurIPS Week Table Drops
            </h2>
            <p className="mt-1 text-xs text-muted max-w-2xl leading-relaxed">
              Drops run 3 times daily (Coffee, Lunch, Dinner). Join a slot with your area, cuisines, budget, and dietary needs — compatible attendees group into tables automatically, unlock a matched open Sydney restaurant 2h prior, and coordinate seats, First Table bookings, and check-ins in one place.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setLabOpen((v) => !v)}
            className={`shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              sandboxActive
                ? "border-rose-maple bg-rose-soft text-rose-950"
                : "border-line bg-paper text-ink hover:border-ink"
            }`}
          >
            {sandboxActive
              ? "Match Test Lab (Sandbox Active)"
              : labOpen
                ? "Close Test Matching Lab"
                : "Test Matching Lab"}
          </button>
        </div>

        {/* Isolated Match Test Lab Drawer */}
        {labOpen && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-950">
                  Sandbox Mode — Local simulation only (live pool untouched)
                </span>
                <p className="mt-1 text-xs text-amber-950/90">
                  Load realistic NeurIPS diner groups to test compatibility grouping, real 101-venue Sydney picks, 2h secret reveals, dropouts &amp; waitlist backfill, and booking handoffs.
                </p>
              </div>
              {sandboxActive && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleInjectCompatibleDiner}
                    className="rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-black"
                  >
                    + Simulate Compatible Diner
                  </button>
                  <button
                    type="button"
                    onClick={handleExitSandbox}
                    className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-950 hover:border-ink"
                  >
                    Exit Sandbox
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {MATCH_SCENARIO_PRESETS.map((preset) => {
                const isSelected = sandboxActive && sandboxScenarioId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleLoadScenario(preset.id)}
                    className={`text-left rounded-xl border p-2.5 transition ${
                      isSelected
                        ? "border-ink bg-ink text-white"
                        : "border-amber-200 bg-white text-ink hover:border-ink/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : "bg-paper text-rose-maple border border-line"
                        }`}
                      >
                        {preset.badge}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs font-bold leading-snug">
                      {preset.label}
                    </div>
                    <div
                      className={`mt-1 text-[10px] leading-snug line-clamp-3 ${
                        isSelected ? "text-white/80" : "text-muted"
                      }`}
                    >
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>

            {sandboxActive && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/80 text-[11px]">
                <span className="font-semibold text-amber-950">
                  Simulated Sydney Clock (for 2h Secret Reveal):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setSimulatedNowMs(firstTableClockAnchor - 4 * 3600 * 1000)
                    }
                    className={`rounded-full px-2.5 py-1 font-semibold border ${
                      simulatedNowMs !== null &&
                      simulatedNowMs < firstTableClockAnchor - 2 * 3600 * 1000
                        ? "bg-ink text-white border-ink"
                        : "bg-white text-ink border-amber-300"
                    }`}
                  >
                    T-4h Sealed
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSimulatedNowMs(firstTableClockAnchor - 1 * 3600 * 1000)
                    }
                    className={`rounded-full px-2.5 py-1 font-semibold border ${
                      simulatedNowMs !== null &&
                      simulatedNowMs >= firstTableClockAnchor - 2 * 3600 * 1000 &&
                      simulatedNowMs < firstTableClockAnchor
                        ? "bg-sage text-white border-sage"
                        : "bg-white text-ink border-amber-300"
                    }`}
                  >
                    T-1h Auto-Revealed
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimulatedNowMs(firstTableClockAnchor)}
                    className={`rounded-full px-2.5 py-1 font-semibold border ${
                      simulatedNowMs === firstTableClockAnchor
                        ? "bg-rose-maple text-white border-rose-maple"
                        : "bg-white text-ink border-amber-300"
                    }`}
                  >
                    Drop Time
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Join Drop Form */}
        <form onSubmit={handleJoin} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Your name (optional)
              </span>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={userDisplayName || "Your name or @handle"}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-medium text-ink"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Where are you staying / dining area?
              </span>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-medium"
              >
                {SYDNEY_AREAS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                What are you looking for?
              </span>
              <select
                value={lookingFor}
                onChange={(e) => setLookingFor(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-medium"
              >
                {LOOKING_FOR_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                NeurIPS Research Track
              </span>
              <select
                value={researchTrack}
                onChange={(e) => setResearchTrack(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-medium"
              >
                {NEURIPS_RESEARCH_TRACKS.map((track) => (
                  <option key={track} value={track}>
                    {track}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs sm:col-span-2 lg:col-span-1">
              <span className="font-semibold text-ink">
                Conference / Event
              </span>
              <select
                aria-label="Conference or event"
                value={conference}
                onChange={(e) =>
                  setConference(validateConferenceId(e.target.value, city))
                }
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-medium"
              >
                {conferenceOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <span className="block text-xs font-semibold text-ink mb-2">
              Pick up to 3 cuisines
            </span>
            <div className="flex flex-wrap gap-1.5">
              {diningCuisines.slice(0, 12).map((c) => {
                const active = selectedCuisines.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleCuisine(c)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                      active
                        ? "bg-ink text-white border-ink"
                        : "bg-paper text-ink border-line hover:border-ink/40"
                    }`}
                  >
                    <CuisineIcon cuisine={c} className="w-3.5 h-3.5" />
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Conference Drop Slot</span>
              <select
                value={timeWindow}
                onChange={(e) => setTimeWindow(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
              >
                {DROP_WINDOWS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Table Size</span>
              <select
                value={groupSize}
                onChange={(e) => setGroupSize(Number(e.target.value))}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
              >
                <option value={2}>2 people (1-on-1)</option>
                <option value={4}>4 people (Ideal First Table)</option>
                <option value={6}>6 people (Timeleft style)</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Budget (AUD)</span>
              <select
                value={budgetTier}
                onChange={(e) =>
                  setBudgetTier(e.target.value as "$" | "$$" | "$$$")
                }
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
              >
                <option value="$">$ Casual ($15-30)</option>
                <option value="$$">$$ Mid-range ($35-70)</option>
                <option value="$$$">$$$ Splurge / Steak ($80+)</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Dietary</span>
              <select
                value={dietary}
                onChange={(e) => setDietary(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
              >
                <option>No restrictions</option>
                <option>Vegetarian</option>
                <option>Vegan</option>
                <option>Halal-friendly</option>
                <option>Gluten-free</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={firstTableOptIn}
                onChange={(e) => setFirstTableOptIn(e.target.checked)}
                className="rounded border-line accent-sage h-4 w-4"
              />
              <span>
                Prefer a 50% off First Table / EatClub group booking when available
              </span>
            </label>

            <span className="text-[11px] font-semibold text-muted">
              {draftCompatibilityCount > 0
                ? `${draftCompatibilityCount} compatible attendee${draftCompatibilityCount > 1 ? "s" : ""} ready in ${timeWindow}`
                : `Open slot — you will seed ${timeWindow}`}
            </span>
          </div>

          {/* Optional Socials & Research Scholar Page */}
          <div className="rounded-xl border border-line bg-paper/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">
                  Socials &amp; Research Scholar Page (optional · shared with your matched table)
                </span>
                {hasAnySocials(formSocials) && (
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                    Links Attached
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {onOpenProfile && (
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="text-[11px] font-semibold text-muted hover:text-ink underline"
                  >
                    Edit Saved Profile
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowDropSocials((v) => !v)}
                  className="rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                >
                  {showDropSocials ? "Hide Socials" : "Add Socials / Scholar Page"}
                </button>
              </div>
            </div>

            {hasAnySocials(formSocials) && !showDropSocials && (
              <SocialLinksBadges socials={formSocials} showAffiliation />
            )}

            {showDropSocials && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">Affiliation / Lab</span>
                  <input
                    type="text"
                    value={affiliation}
                    onChange={(e) => setAffiliation(e.target.value)}
                    placeholder="e.g. Stanford AI Lab, Mila"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">
                    Research Scholar Page
                  </span>
                  <input
                    type="text"
                    value={scholarUrl}
                    onChange={(e) => setScholarUrl(e.target.value)}
                    placeholder="scholar.google.com/citations?user=..."
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">X / Twitter Handle</span>
                  <input
                    type="text"
                    value={xHandle}
                    onChange={(e) => setXHandle(e.target.value)}
                    placeholder="@handle"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">GitHub</span>
                  <input
                    type="text"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="github.com/handle"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">LinkedIn</span>
                  <input
                    type="text"
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="linkedin.com/in/handle"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">
                    Website / Hugging Face / Bluesky
                  </span>
                  <input
                    type="text"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://yourlab.org"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-line bg-paper/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(!sandboxActive && normalizedXHandle && tweetOptIn)}
                  disabled={sandboxActive || !normalizedXHandle}
                  onChange={(e) => {
                    setTweetOptInTouched(true);
                    setTweetOptIn(e.target.checked);
                  }}
                  className="rounded border-line accent-ink h-4 w-4 disabled:opacity-50"
                />
                <span>
                  Shout out my group search on @wheresgoodfood (X)
                </span>
              </label>

              <input
                type="text"
                aria-label="X handle for @wheresgoodfood shoutout"
                value={xHandle}
                onChange={(e) => setXHandle(e.target.value)}
                placeholder="@yourhandle (for @wheresgoodfood tag)"
                className="w-full sm:w-64 rounded-xl border border-line bg-white px-3 py-1.5 text-xs text-ink"
              />
            </div>

            {sandboxActive ? (
              <p className="text-[11px] text-amber-900">
                Sandbox mode: live @wheresgoodfood tweets are disabled.
              </p>
            ) : !normalizedXHandle ? (
              <p className="text-[11px] text-muted">
                Add your X @handle to let @wheresgoodfood tag you and your conference group search.
              </p>
            ) : liveTweetPreview ? (
              <div className="rounded-lg border border-line bg-white px-3 py-2 text-[11px] text-ink">
                <div className="font-mono text-[10px] font-bold uppercase text-muted mb-0.5">
                  @wheresgoodfood X Preview
                </div>
                <p className="leading-relaxed break-words">{liveTweetPreview}</p>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={vibeNote}
              onChange={(e) => setVibeNote(e.target.value)}
              placeholder="Short intro (e.g. PhD student in RL visiting from Toronto, first time in Sydney)"
              className="flex-1 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-xs text-ink"
            />
            <button
              type="submit"
              className="rounded-xl bg-ink px-5 py-3 text-xs font-semibold text-white hover:bg-black"
            >
              {sandboxActive ? "Add to Sandbox Pool" : "Join This Drop"}
            </button>
          </div>

          {joinedNotice && (
            <p className="text-xs font-semibold text-sage">{joinedNotice}</p>
          )}
        </form>
      </div>

      {/* SECTION 1: MATCHED TABLES (POST-MATCH LIFECYCLE) */}
      {matchingResult.tables.length > 0 && (
        <section aria-label="Matched tables" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-ink">
                Matched Dinner &amp; Coffee Tables ({matchingResult.tables.length})
              </h3>
              <p className="text-xs text-muted">
                Once matched, confirm your seat, unlock the secret restaurant 2h prior, pick a Table Captain for First Table / booking, and check in with your group.
              </p>
            </div>
            {sandboxActive && (
              <span className="rounded-full bg-amber-100 border border-amber-300 px-3 py-1 text-[11px] font-bold text-amber-950">
                Sandbox Simulation
              </span>
            )}
          </div>

          <div className="space-y-4">
            {matchingResult.tables.map((table) => {
              const myMember = table.members.find(
                (m) =>
                  m.profile.id === activeViewerProfileId ||
                  m.profile.handle === effectiveHandle ||
                  (sandboxActive && m.profile.displayName.startsWith("You"))
              );
              const targetVenue = table.selectedVenue?.venue;
              const areaShort =
                AREA_META[table.consensusArea]?.shortLabel ||
                table.consensusArea;

              const dealPlatform = targetVenue?.deal?.platforms.includes("first_table")
                ? "first_table"
                : targetVenue?.deal?.platforms.includes("eatclub")
                  ? "eatclub"
                  : table.firstTableApplied
                    ? "first_table"
                    : null;

              const bookingHref = (() => {
                if (table.isRevealed && targetVenue) {
                  if (dealPlatform) {
                    return getDealReferralUrl(
                      dealPlatform,
                      targetVenue.name,
                      targetVenue.deal?.url,
                      dealPlatform === "first_table"
                        ? referralOverrides.ft
                        : referralOverrides.ec
                    ).url;
                  }
                  return (
                    targetVenue.booking_url || targetVenue.urls.google_maps_exact
                  );
                }
                return getDealReferralUrl(
                  "first_table",
                  undefined,
                  undefined,
                  referralOverrides.ft
                ).url;
              })();

              const step2Done = table.confirmedCount >= 2 || table.allConfirmed;
              const step3Done = table.isRevealed;
              const step4Done = table.bookingStatus === "booked";

              return (
                <article
                  key={table.matchKey}
                  data-testid={`matched-table-${table.matchKey}`}
                  className="rounded-2xl border border-line bg-white p-5 shadow-card space-y-4"
                >
                  {/* Top Bar: Time Slot, Status, Avg Match %, Calendar Badge */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-mono font-bold text-rose-maple">
                          {table.timeWindow}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-bold ${STATUS_BADGE_STYLES[table.status]}`}
                        >
                          {STATUS_LABELS[table.status]} · {table.members.length}/
                          {table.targetSeats} seats
                        </span>
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-bold text-emerald-900">
                          {table.avgCompatibility}% group match
                        </span>
                        {calendarEvents.length > 0 && (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-semibold ${
                              table.calendarCheck.free
                                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                : "bg-amber-50 border-amber-200 text-amber-950"
                            }`}
                          >
                            {table.calendarCheck.free
                              ? "Calendar Free"
                              : `Conflict: ${table.calendarCheck.conflictTitle}`}
                          </span>
                        )}
                      </div>

                      <h4 className="text-lg font-bold text-ink">
                        {table.targetSeats === 2
                          ? `1-on-1 ${areaShort} Coffee / Bite`
                          : `${areaShort} Table for ${table.targetSeats}`}
                        {table.firstTableApplied && " · 50% First Table Eligible"}
                      </h4>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                        <span>
                          Budget <strong className="text-ink">{table.budgetLabel}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          Cravings:{" "}
                          <strong className="text-ink">
                            {table.sharedCuisines.slice(0, 3).join(", ")}
                          </strong>
                        </span>
                        {table.dietarySummary.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-sage">
                              Dietary: {table.dietarySummary.join(", ")}
                            </span>
                          </>
                        )}
                        {table.firstTableCapped && (
                          <>
                            <span>·</span>
                            <span>Capped at 4 guests for 50% First Table rules</span>
                          </>
                        )}
                      </div>

                      {table.sharedSavedVenues.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                          <span className="font-semibold text-accent-ink">
                            Shared Wishlist:
                          </span>
                          {table.sharedSavedVenues.map((sv) => (
                            <span
                              key={sv.venueId}
                              className="rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 font-semibold text-accent-ink"
                            >
                              {sv.venueName} ({sv.savedByNames.join(", ")})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {table.openSeats > 0 && (
                      <span className="rounded-xl border border-dashed border-rose-300 bg-rose-soft/60 px-3 py-1.5 text-[11px] font-semibold text-rose-950">
                        {table.openSeats} open seat
                        {table.openSeats > 1 ? "s" : ""} left
                      </span>
                    )}
                  </div>

                  {/* 4-Step Post-Match Progress Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    {[
                      { label: "1. Matched", done: true, sub: `${table.members.length}/${table.targetSeats} seated` },
                      {
                        label: "2. Seats Confirmed",
                        done: step2Done,
                        sub: `${table.confirmedCount}/${table.members.length} confirmed`
                      },
                      {
                        label: "3. Venue Revealed",
                        done: step3Done,
                        sub: step3Done ? "Spot unlocked" : "2h prior lock"
                      },
                      {
                        label: "4. Table Booked",
                        done: step4Done,
                        sub: step4Done
                          ? `Captain ${table.captainHandle || ""}`
                          : "Needs captain"
                      }
                    ].map((st) => (
                      <div
                        key={st.label}
                        className={`rounded-xl border px-3 py-2 ${
                          st.done
                            ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                            : "border-line bg-paper text-muted"
                        }`}
                      >
                        <div className="font-bold">
                          {st.done ? "✓ " : ""}
                          {st.label}
                        </div>
                        <div className="text-[10px] opacity-85">{st.sub}</div>
                      </div>
                    ))}
                  </div>

                  {/* Two-Column Core: Seated Attendees + Secret Venue Card */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {/* Left: Seated Roster & Confirmations */}
                    <div className="lg:col-span-6 rounded-xl border border-line bg-paper/60 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">
                          Seated Attendees ({table.members.length}/
                          {table.targetSeats})
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {myMember && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSeatRsvp(
                                    table,
                                    myMember.profile.id,
                                    myMember.rsvpStatus === "confirmed"
                                      ? "pending"
                                      : "confirmed"
                                  )
                                }
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                                  myMember.rsvpStatus === "confirmed"
                                    ? "bg-sage text-white border-sage"
                                    : "bg-ink text-white border-ink hover:bg-black"
                                }`}
                              >
                                {myMember.rsvpStatus === "confirmed"
                                  ? "Seat Confirmed"
                                  : "Confirm My Seat"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSeatRsvp(
                                    table,
                                    myMember.profile.id,
                                    "declined"
                                  )
                                }
                                className="rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink hover:border-ink"
                              >
                                Leave / Re-match
                              </button>
                            </>
                          )}
                          {sandboxActive && !table.allConfirmed && (
                            <button
                              type="button"
                              onClick={() => handleConfirmAllSandboxSeats(table)}
                              className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100"
                            >
                              Confirm All
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        {table.members.map((m) => (
                          <div
                            key={m.profile.id}
                            className="rounded-xl border border-line bg-white px-3 py-2.5 space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-paper border border-line text-[10px] font-bold text-ink">
                                  {m.seatNumber}
                                </span>
                                <span className="text-xs font-bold text-ink truncate">
                                  {m.profile.displayName}
                                </span>
                                <span className="text-[11px] text-muted">
                                  {m.profile.handle}
                                </span>
                                {table.captainHandle === m.profile.handle && (
                                  <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold text-white">
                                    Captain
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-semibold text-muted">
                                  {m.avgCompatibility}% fit
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    m.rsvpStatus === "confirmed"
                                      ? "bg-emerald-100 text-emerald-900"
                                      : "bg-stone-100 text-muted"
                                  }`}
                                >
                                  {m.rsvpStatus === "confirmed"
                                    ? "Confirmed"
                                    : "Pending"}
                                </span>
                              </div>
                            </div>

                            <div className="text-[11px] text-muted">
                              {AREA_META[m.profile.area]?.shortLabel || m.profile.area} ·{" "}
                              {m.profile.dietary} · {m.profile.budgetTier} —{" "}
                              {m.profile.vibeNote}
                            </div>

                            <SocialLinksBadges
                              socials={m.profile.socials}
                              researchTrack={m.profile.researchTrack}
                              showAffiliation
                            />

                            {sandboxActive && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSeatRsvp(
                                      table,
                                      m.profile.id,
                                      m.rsvpStatus === "confirmed"
                                        ? "pending"
                                        : "confirmed"
                                    )
                                  }
                                  className="rounded-md border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold text-ink hover:border-ink"
                                >
                                  {m.rsvpStatus === "confirmed"
                                    ? "Set Pending"
                                    : `Confirm ${m.profile.displayName.split(" ")[0]}`}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSeatRsvp(table, m.profile.id, "declined")
                                  }
                                  className="rounded-md border border-rose-200 bg-rose-soft/60 px-2 py-0.5 text-[10px] font-semibold text-rose-900 hover:border-rose-400"
                                >
                                  Simulate Dropout ({m.profile.displayName.split(" ")[0]})
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Right: Secret Restaurant Reveal + Backup Venue Switcher */}
                    <div className="lg:col-span-6 rounded-xl border border-line bg-paper/60 p-3.5 space-y-3 flex flex-col justify-between">
                      {!table.isRevealed ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-soft border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-950">
                              Secret Restaurant Sealed
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-ink">
                              {table.countdownLabel}
                            </span>
                          </div>

                          <div className="rounded-xl border border-dashed border-ink/25 bg-white p-4 space-y-2.5">
                            <div className="text-sm font-bold text-ink">
                              Matched Sydney Spot Locked in {areaShort}
                            </div>
                            <p className="text-xs text-muted leading-relaxed">
                              Just like Timeleft, the exact restaurant unlocks 2 hours before the drop (or as soon as all seated attendees confirm) so everyone shows up together.
                            </p>
                            {table.selectedVenue && (
                              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                                <div className="rounded-lg bg-paper border border-line px-2.5 py-1.5">
                                  <span className="text-muted">Cuisine: </span>
                                  <strong className="text-ink">
                                    {table.selectedVenue.venue.cuisine}
                                  </strong>
                                </div>
                                <div className="rounded-lg bg-paper border border-line px-2.5 py-1.5">
                                  <span className="text-muted">Price &amp; Bench: </span>
                                  <strong className="text-ink">
                                    {table.selectedVenue.venue.price ||
                                      table.budgetLabel}{" "}
                                    · {table.selectedVenue.benchScore}/100
                                  </strong>
                                </div>
                                <div className="rounded-lg bg-paper border border-line px-2.5 py-1.5">
                                  <span className="text-muted">Walk from ICC: </span>
                                  <strong className="text-ink">
                                    {table.selectedVenue.venue.walk_min} min
                                  </strong>
                                </div>
                                <div className="rounded-lg bg-paper border border-line px-2.5 py-1.5">
                                  <span className="text-muted">Status: </span>
                                  <strong className="text-sage">
                                    {table.selectedVenue.openAtSlot
                                      ? `Open at ${table.slot.timeLabel}`
                                      : "Check hours"}
                                  </strong>
                                </div>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRevealEarly(table)}
                            className="w-full rounded-xl bg-rose-maple px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95"
                          >
                            Reveal Secret Table Now
                          </button>
                        </div>
                      ) : table.selectedVenue ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-950">
                              {table.countdownLabel}
                            </span>
                            <span className="text-[11px] font-bold text-ink">
                              Bench {table.selectedVenue.benchScore}/100 ·{" "}
                              {table.selectedVenue.fitScore} fit
                            </span>
                          </div>

                          <div className="rounded-xl border border-line bg-white p-3.5 flex gap-3">
                            {table.selectedVenue.venue.thumbnail && (
                              <img
                                src={table.selectedVenue.venue.thumbnail}
                                alt={table.selectedVenue.venue.name}
                                className="h-20 w-20 shrink-0 rounded-lg object-cover border border-line"
                              />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenVenue?.(table.selectedVenue!.venue)
                                  }
                                  className="text-left text-base font-bold text-ink hover:text-rose-maple"
                                >
                                  {table.selectedVenue.venue.name}
                                </button>
                                {table.selectedVenue.venue.deal && (
                                  <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                                    {table.selectedVenue.venue.deal.badge}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted">
                                {table.selectedVenue.venue.cuisine} ·{" "}
                                {table.selectedVenue.venue.neighborhood} ·{" "}
                                {table.selectedVenue.venue.walk_min}m from ICC
                              </div>
                              <div className="text-[11px] text-ink">
                                {table.selectedVenue.venue.address}
                              </div>
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    table.selectedVenue.openAtSlot
                                      ? "bg-emerald-50 text-emerald-900"
                                      : "bg-amber-50 text-amber-900"
                                  }`}
                                >
                                  {table.selectedVenue.openLabel}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    table.selectedVenue.dietarySafe
                                      ? "bg-paper border border-line text-ink"
                                      : "bg-amber-50 text-amber-900"
                                  }`}
                                >
                                  {table.selectedVenue.dietarySafe
                                    ? "Dietary Safe"
                                    : "Check Dietary Notes"}
                                </span>
                                {table.selectedVenue.reasons.slice(0, 2).map((r) => (
                                  <span
                                    key={r}
                                    className="rounded-full bg-paper border border-line px-2 py-0.5 text-[10px] text-muted"
                                  >
                                    {r}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Backup Venue Switcher */}
                          {table.venuePicks.length > 1 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-muted">
                                Ranked Sydney Venue Options (switch anytime if full):
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                                {table.venuePicks.map((vp, idx) => {
                                  const isPicked =
                                    vp.venue.id === table.selectedVenue?.venue.id;
                                  return (
                                    <button
                                      key={vp.venue.id}
                                      type="button"
                                      onClick={() =>
                                        handleSwitchVenue(table, vp.venue.id)
                                      }
                                      className={`text-left rounded-lg border px-2.5 py-2 transition ${
                                        isPicked
                                          ? "border-ink bg-ink text-white"
                                          : "border-line bg-white text-ink hover:border-ink/50"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                                        <span>#{idx + 1}</span>
                                        <span>{vp.fitScore} fit</span>
                                      </div>
                                      <div className="text-[11px] font-bold truncate mt-0.5">
                                        {vp.venue.name}
                                      </div>
                                      <div
                                        className={`text-[10px] truncate ${
                                          isPicked ? "text-white/80" : "text-muted"
                                        }`}
                                      >
                                        {vp.venue.deal?.badge || vp.venue.neighborhood}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-line bg-white p-4 text-xs text-muted">
                          No matching Sydney venues loaded in this view.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action & Booking Strip */}
                  <div className="rounded-xl border border-line bg-paper/50 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleCaptain(
                              table,
                              myMember?.profile.handle || effectiveHandle
                            )
                          }
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                            table.captainHandle
                              ? "border-ink bg-ink text-white"
                              : "border-line bg-white text-ink hover:border-ink"
                          }`}
                        >
                          {table.captainHandle
                            ? `Table Captain: ${table.captainHandle}`
                            : "Volunteer as Table Captain"}
                        </button>

                        <a
                          href={bookingHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl bg-sage px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95"
                        >
                          {table.firstTableApplied
                            ? "Book 50% First Table"
                            : targetVenue?.booking_provider
                              ? `Reserve via ${targetVenue.booking_provider}`
                              : "Book / Check Venue"}
                        </a>

                        {table.bookingStatus !== "booked" ? (
                          <button
                            type="button"
                            onClick={() =>
                              setBookingFormOpen((prev) => ({
                                ...prev,
                                [table.matchKey]: !prev[table.matchKey]
                              }))
                            }
                            className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                          >
                            Mark Table Booked
                          </button>
                        ) : (
                          <span className="rounded-xl bg-emerald-100 border border-emerald-300 px-3 py-2 text-xs font-bold text-emerald-950">
                            ✓ Booked{table.bookingNote ? `: ${table.bookingNote}` : ""}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!sandboxActive && (() => {
                          const origin =
                            typeof window !== "undefined"
                              ? window.location.origin
                              : "https://wheresgood.food";
                          const publishedId = publishedMeetupIds[table.matchKey];
                          const xInviteUrl = publishedId
                            ? buildMeetupShortUrl({
                                meetupId: publishedId,
                                city,
                                origin
                              })
                            : `${origin}/?tab=match${city && city !== "sydney" ? `&city=${city}` : ""}`;
                          const xDraft = buildTableMatchXPostDraft({
                            timeWindow: table.timeWindow,
                            area: table.consensusArea,
                            openSeats: table.openSeats,
                            targetSeats: table.targetSeats,
                            cuisines: table.sharedCuisines,
                            revealedVenueName: table.isRevealed
                              ? table.selectedVenue?.venue.name
                              : undefined,
                            firstTableEligible: table.firstTableApplied,
                            city,
                            inviteUrl: xInviteUrl
                          });
                          return (
                            <>
                              <a
                                href={xDraft.intentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-ink bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-black"
                              >
                                <svg
                                  aria-hidden="true"
                                  viewBox="0 0 24 24"
                                  className="h-3 w-3 fill-current shrink-0"
                                >
                                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                                </svg>
                                <span>
                                  {table.openSeats > 0
                                    ? "Find Diners on X"
                                    : "Post on X"}
                                </span>
                              </a>
                              <a
                                href={xDraft.blueskyIntentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 hover:border-sky-500"
                              >
                                <span>Bluesky</span>
                              </a>
                            </>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => handleDownloadIcs(table)}
                          className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                        >
                          {icsKey === table.matchKey
                            ? "Downloaded .ics!"
                            : "Download .ics Invite"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopySummary(table)}
                          className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                        >
                          {copiedKey === table.matchKey
                            ? "Copied!"
                            : "Copy Invite Summary"}
                        </button>
                        {onPublishToMeetups && (
                          <button
                            type="button"
                            onClick={() => handlePublishMeetup(table)}
                            className="rounded-xl border border-rose-200 bg-rose-soft px-3 py-2 text-xs font-semibold text-rose-950 hover:border-rose-400"
                          >
                            {publishedKeys[table.matchKey]
                              ? "Published to Meetups!"
                              : "Publish to Meetups"}
                          </button>
                        )}
                      </div>
                    </div>

                    {bookingFormOpen[table.matchKey] && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={bookingNotes[table.matchKey] ?? ""}
                          onChange={(e) =>
                            setBookingNotes((prev) => ({
                              ...prev,
                              [table.matchKey]: e.target.value
                            }))
                          }
                          placeholder="Confirmation note (e.g. First Table booked for 7:00 PM under Priya)"
                          className="flex-1 rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                        />
                        <button
                          type="button"
                          onClick={() => handleMarkBooked(table)}
                          className="rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-black"
                        >
                          Confirm Booking
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Icebreakers & Table Check-In Chat */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-5 rounded-xl border border-line bg-paper/50 p-3.5 space-y-2">
                      <div className="text-xs font-bold text-ink">
                        Table Icebreakers
                      </div>
                      <ul className="space-y-1.5 text-[11px] text-muted list-disc pl-4">
                        {table.icebreakers.map((prompt) => (
                          <li key={prompt}>{prompt}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="lg:col-span-7 rounded-xl border border-line bg-paper/50 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">
                          Table Check-In Chat ({table.messages.length})
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {[
                            "On my way!",
                            "Meet at ICC Light Rail",
                            "Table booked"
                          ].map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => handleSendChat(table, chip)}
                              className="rounded-full border border-line bg-white px-2.5 py-0.5 text-[10px] font-semibold text-ink hover:border-ink"
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      </div>

                      {table.messages.length > 0 && (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {table.messages.map((msg) => (
                            <div
                              key={msg.id}
                              className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px]"
                            >
                              <span className="font-bold text-ink">
                                {msg.authorName}
                              </span>{" "}
                              <span className="text-muted">
                                ({msg.authorHandle}):
                              </span>{" "}
                              <span className="text-ink">{msg.text}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSendChat(table);
                        }}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={chatInputs[table.matchKey] ?? ""}
                          onChange={(e) =>
                            setChatInputs((prev) => ({
                              ...prev,
                              [table.matchKey]: e.target.value
                            }))
                          }
                          placeholder="Drop a quick check-in note for your table..."
                          className="flex-1 rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                        />
                        <button
                          type="submit"
                          className="rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-black"
                        >
                          Send
                        </button>
                      </form>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 2: WAITING POOL & COMPATIBILITY DIAGNOSTICS */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">
            Waiting Pool &amp; Open Drop Requests (
            {matchingResult.waitingPool.length})
          </h3>
          {activeProfiles.length > 0 && (
            <span className="text-[11px] text-muted">
              Total active profiles: {activeProfiles.length}
            </span>
          )}
        </div>

        {activeProfiles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-white/60 p-8 text-center text-xs text-muted space-y-2">
            <p>
              Zero fake profiles are seeded here. Join a NeurIPS Week Drop above to open the first Sydney table group, or open{" "}
              <button
                type="button"
                onClick={() => setLabOpen(true)}
                className="font-bold text-rose-maple underline"
              >
                Launch Match Simulator
              </button>{" "}
              to simulate real multi-person dinner matches.
            </p>
          </div>
        ) : matchingResult.waitingPool.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs font-semibold text-emerald-950">
            Everyone in this pool is currently seated at a matched table!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {matchingResult.waitingPool.map((entry) => {
              const m = entry.profile;
              const isOwn =
                sandboxActive ||
                myJoinedIds.includes(m.id) ||
                m.handle === effectiveHandle;
              return (
                <div
                  key={m.id}
                  className="rounded-2xl border border-line bg-white p-4 shadow-card space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-bold text-ink truncate">
                        {m.displayName}
                      </span>
                      <span className="text-[11px] text-muted">
                        {m.handle}
                      </span>
                    </div>
                    {entry.compatibilityWithViewer && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                          entry.compatibilityWithViewer.compatible
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : "bg-stone-100 border-line text-muted"
                        }`}
                      >
                        {entry.compatibilityWithViewer.compatible
                          ? `${entry.compatibilityWithViewer.score}% match with you`
                          : entry.compatibilityWithViewer.hardBlocker ||
                            `${entry.compatibilityWithViewer.score}% fit`}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-rose-maple">
                      {m.timeWindow}
                    </span>
                    {m.conference && (
                      <span className="rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold text-ink">
                        {getConferenceOption(m.conference, m.city ?? city).shortName}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-ink">
                    <span className="font-semibold">Area:</span> {m.area} ·{" "}
                    <span className="font-semibold">Vibe:</span> {m.lookingFor}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {m.preferredCuisines.map((c) => (
                      <span
                        key={c}
                        className="rounded-full bg-paper border border-line px-2 py-0.5 text-[11px]"
                      >
                        {c}
                      </span>
                    ))}
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold">
                      {m.groupSize} seats · {m.budgetTier} · {m.dietary}
                    </span>
                    {m.firstTableOptIn && (
                      <span className="rounded-full bg-emerald-50 text-emerald-900 px-2 py-0.5 text-[11px] font-semibold">
                        50% First Table OK
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-muted">{m.vibeNote}</p>

                  <SocialLinksBadges
                    socials={m.socials}
                    researchTrack={m.researchTrack}
                    showAffiliation
                  />

                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold">Wait status:</span>{" "}
                      {entry.waitReason}
                    </div>
                    {isOwn && (onLeaveMatch || sandboxActive) && (
                      <button
                        type="button"
                        onClick={() => handleRemoveProfile(m.id)}
                        className="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:border-ink"
                      >
                        {sandboxActive ? "Remove" : "Leave Pool"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
