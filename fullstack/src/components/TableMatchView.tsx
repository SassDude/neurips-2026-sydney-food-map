"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  MatchedTable,
  MeetupItem,
  SocialLinks,
  TableMatchProfile,
  TableMatchState,
  TableMessage,
  TriedEntry,
  Venue,
  VenueReviewStats
} from "@/lib/types";
import type { CalendarBusyEvent } from "@/lib/ics";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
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
  LOOKING_FOR_OPTIONS,
  NEURIPS_RESEARCH_TRACKS,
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
  reviewStatsByVenue?: Record<string, VenueReviewStats>;
  onHostMeetupAtVenue?: (venue: Venue) => void;
  nowDate?: Date;
}

const STATUS_BADGE_STYLES: Record<MatchedTable["status"], string> = {
  forming: "bg-honey-soft text-honey-ink border-honey-border",
  ready: "bg-subtle text-ink border-line-strong",
  full: "bg-matcha-soft text-matcha-ink border-matcha-border",
  confirmed: "bg-matcha-soft text-matcha-ink border-matcha",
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
  reviewStatsByVenue,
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
  onHostMeetupAtVenue,
  nowDate
}: TableMatchViewProps) {
  const [fallbackClock] = useState<Date>(() => new Date());
  const effectiveNow = nowDate ?? fallbackClock;
  const cfg = CITY_CONFIGS[city];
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
          label:
            city === "melbourne"
              ? `${cfg.hubShort} Crew ($–$$)`
              : `${cfg.hubShort} Poster Crew ($–$$)`,
          cuisines: ["Malaysian & SE Asian", "Vietnamese", "Japanese"],
          neighborhoods:
            city === "melbourne"
              ? ["Melbourne CBD", "Fitzroy"]
              : ["Haymarket", "Darling Harbour"],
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
  }, [tasteProfile, matches, city, cfg.hubShort]);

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
    const clk = getCityClock(city, effectiveNow);
    return recommendForGroup({
      venues,
      baseProfile: tasteProfile,
      groupMembers: activeGroupMembers,
      triedMap,
      dislikedIds,
      benchScoreFn: (v) => computeBench(v, reviewStatsByVenue?.[v.id]).score,
      isOpenNowFn: (v) => getCityOpenStatus(v, effectiveNow).isOpenNow,
      sydneyHour: clk.hourFloat,
      limit: 4
    });
  }, [
    city,
    venues,
    tasteProfile,
    activeGroupMembers,
    triedMap,
    dislikedIds,
    reviewStatsByVenue,
    effectiveNow
  ]);

  // Join form state
  const cityAreas = cfg.areas;
  const cityDropWindows = cfg.dropWindows;
  const [customName, setCustomName] = useState("");
  const [area, setArea] = useState<string>(cityAreas[0] ?? "CBD");
  const [lookingFor, setLookingFor] = useState<string>(LOOKING_FOR_OPTIONS[0]);
  const [researchTrack, setResearchTrack] = useState<string>(
    userSocials?.researchTrack || NEURIPS_RESEARCH_TRACKS[0]
  );
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([
    "Coffee & Brunch",
    "Malaysian & SE Asian"
  ]);
  const [timeWindow, setTimeWindow] = useState<string>(
    cityDropWindows[3] ?? cityDropWindows[0] ?? ""
  );

  useEffect(() => {
    setArea((prev) => (cityAreas.includes(prev) ? prev : cityAreas[0] ?? "CBD"));
    setTimeWindow((prev) =>
      cityDropWindows.includes(prev)
        ? prev
        : cityDropWindows[3] ?? cityDropWindows[0] ?? ""
    );
  }, [cityAreas, cityDropWindows]);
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
  const [leaveErrorMsg, setLeaveErrorMsg] = useState<string | null>(null);
  const [myJoinedIds, setMyJoinedIds] = useState<string[]>([]);
  const dirtyDraftRef = useRef(false);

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
    if (dirtyDraftRef.current) return;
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
        nowMs:
          sandboxActive && simulatedNowMs !== null
            ? simulatedNowMs
            : effectiveNow.getTime(),
        persistedStates: activeStates,
        calendarEvents,
        viewerProfileId: activeViewerProfileId
      }),
    [
      activeProfiles,
      venues,
      sandboxActive,
      simulatedNowMs,
      effectiveNow,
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

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const committingMatchKeysRef = useRef<Set<string>>(new Set());
  const joiningRef = useRef(false);
  const [joining, setJoining] = useState(false);
  const removingProfileRef = useRef<Set<string>>(new Set());
  const sendingChatKeysRef = useRef<Set<string>>(new Set());
  const publishingKeysRef = useRef<Set<string>>(new Set());

  const commitState = async (next: TableMatchState): Promise<boolean> => {
    if (sandboxActive) {
      setSandboxStates((prev) => ({ ...prev, [next.matchKey]: next }));
      return true;
    }
    if (committingMatchKeysRef.current.has(next.matchKey)) return false;
    committingMatchKeysRef.current.add(next.matchKey);
    try {
      await onUpdateMatchState?.(next);
      return true;
    } catch {
      return false;
    } finally {
      committingMatchKeysRef.current.delete(next.matchKey);
    }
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
    if (selectedCuisines.length === 0 || joiningRef.current) return;
    joiningRef.current = true;
    setJoining(true);
    try {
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
          (city === "melbourne"
            ? `In ${cfg.name} and down for great food.`
            : `In ${cfg.name} for NeurIPS week and down for great food.`),
        neuripsTrack: sandboxActive
          ? "Sandbox Test"
          : city === "melbourne"
            ? `${cfg.name} Table Drop`
            : "NeurIPS Week Drop",
        researchTrack: selectedTrack,
        savedVenueIds:
          userSavedVenueIds.length > 0 ? userSavedVenueIds : undefined,
        triedVenueIds:
          userTriedVenueIds.length > 0 ? userTriedVenueIds : undefined,
        createdAt: Date.now(),
        socials: formSocials
      };

      if (sandboxActive) {
        if (!mountedRef.current) return;
        setMyJoinedIds((prev) => [...prev, newId]);
        setSandboxProfiles((prev) => [...prev, item]);
        setJoinedNotice(
          "Added to Sandbox Test Pool (live pool untouched). Check Matched Tables or Waiting Pool below!"
        );
      } else {
        if (formSocials && onSaveUserSocials) {
          onSaveUserSocials(formSocials);
        }
        const ok = await onJoinMatch(item);
        if (!mountedRef.current || ok === false) {
          return;
        }
        setMyJoinedIds((prev) => [...prev, newId]);
        const dropLabel =
          city === "melbourne" ? `${cfg.name} Table Drop` : "NeurIPS Week Drop";
        setJoinedNotice(
          effectiveTweetOptIn && normalizedXHandle
            ? `Added to the ${dropLabel} pool! Live matches & table updates sync automatically — @wheresgoodfood shoutout queued for ${normalizedXHandle}.`
            : `Added to the ${dropLabel} pool! Live matches & table updates sync automatically.`
        );
      }
      if (!mountedRef.current) return;
      setLeaveErrorMsg(null);
      setVibeNote("");
    } catch {
      // Keep form state intact so user can retry
    } finally {
      joiningRef.current = false;
      if (mountedRef.current) {
        setJoining(false);
      }
    }
  };

  const handleRemoveProfile = async (profileId: string) => {
    if (sandboxActive) {
      if (mountedRef.current) {
        setLeaveErrorMsg(null);
        setSandboxProfiles((prev) => prev.filter((p) => p.id !== profileId));
      }
      return;
    }
    if (removingProfileRef.current.has(profileId)) return;
    removingProfileRef.current.add(profileId);
    if (mountedRef.current) {
      setLeaveErrorMsg(null);
    }
    try {
      await onLeaveMatch?.(profileId);
    } catch (err) {
      if (mountedRef.current) {
        setLeaveErrorMsg(
          err instanceof Error && err.message
            ? err.message
            : "Could not leave the waiting pool right now. Please try again."
        );
      }
    } finally {
      removingProfileRef.current.delete(profileId);
    }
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
    const ok = await commitState({
      ...base,
      captainHandle: base.captainHandle || effectiveHandle,
      bookingStatus: "booked",
      bookingNote:
        note ||
        `Table booked for ${table.members.length} guests (${table.slot.timeLabel})`,
      updatedAt: Date.now()
    });
    if (ok) {
      setBookingFormOpen((prev) => ({ ...prev, [table.matchKey]: false }));
    }
  };

  const handleSendChat = async (table: MatchedTable, textOverride?: string) => {
    const text = (textOverride ?? chatInputs[table.matchKey] ?? "").trim();
    if (!text || sendingChatKeysRef.current.has(table.matchKey)) return;
    sendingChatKeysRef.current.add(table.matchKey);
    try {
      const base = activeStates[table.matchKey] || createBaseState(table);
      const msg: TableMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        authorName: userDisplayName || "You",
        authorHandle: effectiveHandle,
        text,
        createdAt: Date.now()
      };
      const ok = await commitState({
        ...base,
        messages: [...base.messages, msg].slice(-50),
        updatedAt: Date.now()
      });
      if (ok && !textOverride) {
        setChatInputs((prev) => ({ ...prev, [table.matchKey]: "" }));
      }
    } catch {
      // Preserve draft text so user can retry
    } finally {
      sendingChatKeysRef.current.delete(table.matchKey);
    }
  };

  const icsTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (icsTimerRef.current !== null) window.clearTimeout(icsTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const handleDownloadIcs = (table: MatchedTable) => {
    const ics = generateTableIcs(table);
    try {
      const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${city === "melbourne" ? "melbourne" : "neurips"}-table-${table.slot.dateGroup.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      // Safe fallback for non-browser test environments
    }
    setIcsKey(table.matchKey);
    if (icsTimerRef.current !== null) window.clearTimeout(icsTimerRef.current);
    icsTimerRef.current = window.setTimeout(() => {
      icsTimerRef.current = null;
      setIcsKey(null);
    }, 2200);
  };

  const handleCopySummary = (table: MatchedTable) => {
    navigator.clipboard?.writeText(table.shareSummary).catch(() => {});
    setCopiedKey(table.matchKey);
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      setCopiedKey(null);
    }, 2200);
  };

  const handlePublishMeetup = async (table: MatchedTable) => {
    if (!onPublishToMeetups || publishingKeysRef.current.has(table.matchKey)) {
      return;
    }
    publishingKeysRef.current.add(table.matchKey);
    try {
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
    } catch {
      // Leave publish state unset so user can retry
    } finally {
      publishingKeysRef.current.delete(table.matchKey);
    }
  };

  const firstTableClockAnchor =
    matchingResult.tables[0]?.slot.startsAtMs ||
    Date.parse("2026-12-08T19:00:00+11:00");

  return (
    <div className="space-y-5">
      {venues.length > 0 && tasteProfile && (
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card space-y-3.5">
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
                  aria-pressed={groupBudgetCap === tier}
                  onClick={() =>
                    setGroupBudgetCap((prev) => (prev === tier ? "" : tier))
                  }
                  className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-full border px-2.5 py-1 font-semibold ${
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
                  aria-pressed={groupDietaryFilter === d.id}
                  onClick={() =>
                    setGroupDietaryFilter((prev) => (prev === d.id ? "" : d.id))
                  }
                  className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-full border px-2.5 py-1 font-semibold ${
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
                  aria-pressed={selected}
                  onClick={() => toggleGroupMember(opt.id)}
                  className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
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
                      className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      Inspect
                    </button>
                  )}
                  {onHostMeetupAtVenue && (
                    <button
                      type="button"
                      onClick={() => onHostMeetupAtVenue(rec.venue)}
                      className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2"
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
      <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-accent-ink">
              <span>
                {city === "melbourne"
                  ? `${cfg.name} Social Dining Drops`
                  : "Timeleft-style Conference Drops"}
              </span>
              <span className="text-muted">·</span>
              <span className="text-muted">Mon Dec 7 - Sat Dec 12</span>
              <span className="text-muted">·</span>
              <span className="text-muted">Secret table revealed 2h prior</span>
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink">
              {city === "melbourne"
                ? `${cfg.name} Table Drops`
                : "NeurIPS Week Table Drops"}
            </h2>
            <p className="mt-1 text-xs text-muted max-w-2xl leading-relaxed">
              Drops run 3 times daily (Coffee, Lunch, Dinner). Join a slot with your area, cuisines, budget, and dietary needs — compatible attendees group into tables automatically, unlock a matched open {cfg.name} restaurant 2h prior, and coordinate seats, First Table bookings, and check-ins in one place.
            </p>
          </div>

          <button
            type="button"
            aria-expanded={labOpen}
            onClick={() => setLabOpen((v) => !v)}
            className={`shrink-0 min-h-[44px] sm:min-h-[36px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              sandboxActive
                ? "border-accent bg-accent-soft text-accent-ink"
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
          <div className="mt-4 rounded-2xl border border-honey-border bg-honey-soft/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center rounded-full bg-honey-soft border border-honey-border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-honey-ink">
                  Sandbox Mode — Local simulation only (live pool untouched)
                </span>
                <p className="mt-1 text-xs text-honey-ink/90">
                  Load realistic {city === "melbourne" ? cfg.name : "NeurIPS"} diner groups to test compatibility grouping, real {venues.length || 101}-venue {cfg.name} picks, 2h secret reveals, dropouts &amp; waitlist backfill, and booking handoffs.
                </p>
              </div>
              {sandboxActive && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleInjectCompatibleDiner}
                    className="min-h-[44px] sm:min-h-[36px] rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2"
                  >
                    + Simulate Compatible Diner
                  </button>
                  <button
                    type="button"
                    onClick={handleExitSandbox}
                    className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-honey-border bg-surface px-3 py-1.5 text-[11px] font-semibold text-honey-ink hover:border-ink"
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
                    aria-pressed={isSelected}
                    onClick={() => handleLoadScenario(preset.id)}
                    className={`text-left rounded-xl border p-2.5 transition ${
                      isSelected
                        ? "border-ink bg-ink text-white"
                        : "border-honey-border bg-surface text-ink hover:border-ink/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : "bg-paper text-accent-ink border border-line"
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
                        isSelected ? "text-ink-fg/80" : "text-muted"
                      }`}
                    >
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>

            {sandboxActive && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-honey-border/80 text-[11px]">
                <span className="font-semibold text-honey-ink">
                  Simulated {cfg.name} Clock (for 2h Secret Reveal):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={
                      simulatedNowMs !== null &&
                      simulatedNowMs < firstTableClockAnchor - 2 * 3600 * 1000
                    }
                    onClick={() =>
                      setSimulatedNowMs(firstTableClockAnchor - 4 * 3600 * 1000)
                    }
                    className={`min-h-[44px] sm:min-h-[36px] rounded-full px-2.5 py-1 font-semibold border ${
                      simulatedNowMs !== null &&
                      simulatedNowMs < firstTableClockAnchor - 2 * 3600 * 1000
                        ? "bg-ink text-white border-ink"
                        : "bg-surface text-ink border-honey-border"
                    }`}
                  >
                    T-4h Sealed
                  </button>
                  <button
                    type="button"
                    aria-pressed={
                      simulatedNowMs !== null &&
                      simulatedNowMs >= firstTableClockAnchor - 2 * 3600 * 1000 &&
                      simulatedNowMs < firstTableClockAnchor
                    }
                    onClick={() =>
                      setSimulatedNowMs(firstTableClockAnchor - 1 * 3600 * 1000)
                    }
                    className={`min-h-[44px] sm:min-h-[36px] rounded-full px-2.5 py-1 font-semibold border ${
                      simulatedNowMs !== null &&
                      simulatedNowMs >= firstTableClockAnchor - 2 * 3600 * 1000 &&
                      simulatedNowMs < firstTableClockAnchor
                        ? "bg-matcha text-white border-matcha"
                        : "bg-surface text-ink border-honey-border"
                    }`}
                  >
                    T-1h Auto-Revealed
                  </button>
                  <button
                    type="button"
                    aria-pressed={simulatedNowMs === firstTableClockAnchor}
                    onClick={() => setSimulatedNowMs(firstTableClockAnchor)}
                    className={`min-h-[44px] sm:min-h-[36px] rounded-full px-2.5 py-1 font-semibold border ${
                      simulatedNowMs === firstTableClockAnchor
                        ? "bg-accent text-white border-accent"
                        : "bg-surface text-ink border-honey-border"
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
                className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2.5 text-base sm:text-xs font-medium text-ink"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Where are you staying / dining area?
              </span>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2.5 text-base sm:text-xs font-medium"
              >
                {cityAreas.map((a) => (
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
                className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2.5 text-base sm:text-xs font-medium"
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
                {city === "melbourne" ? "Interest / Topic" : "NeurIPS Research Track"}
              </span>
              <select
                value={researchTrack}
                onChange={(e) => {
                  dirtyDraftRef.current = true;
                  setResearchTrack(e.target.value);
                }}
                className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2.5 text-base sm:text-xs font-medium"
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
                className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2.5 text-base sm:text-xs font-medium"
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
                    aria-pressed={active}
                    onClick={() => toggleCuisine(c)}
                    className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-full px-3 py-1.5 text-xs font-medium border transition ${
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
                className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2.5 text-base sm:text-xs"
              >
                {cityDropWindows.map((w) => (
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
                className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2.5 text-base sm:text-xs"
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
                className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2.5 text-base sm:text-xs"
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
                className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2.5 text-base sm:text-xs"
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
                className="rounded border-line accent-matcha h-4 w-4"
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
                  <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
                    Links Attached
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {onOpenProfile && (
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="inline-flex min-h-[44px] sm:min-h-[34px] items-center text-[11px] font-semibold text-muted hover:text-ink underline"
                  >
                    Edit Saved Profile
                  </button>
                )}
                <button
                  type="button"
                  aria-expanded={showDropSocials}
                  onClick={() => setShowDropSocials((v) => !v)}
                  className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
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
                    onChange={(e) => {
                      dirtyDraftRef.current = true;
                      setAffiliation(e.target.value);
                    }}
                    placeholder="e.g. Stanford AI Lab, Mila"
                    className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">
                    Research Scholar Page
                  </span>
                  <input
                    type="text"
                    value={scholarUrl}
                    onChange={(e) => {
                      dirtyDraftRef.current = true;
                      setScholarUrl(e.target.value);
                    }}
                    placeholder="scholar.google.com/citations?user=..."
                    className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">X / Twitter Handle</span>
                  <input
                    type="text"
                    value={xHandle}
                    onChange={(e) => {
                      dirtyDraftRef.current = true;
                      setXHandle(e.target.value);
                    }}
                    placeholder="@handle"
                    className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">GitHub</span>
                  <input
                    type="text"
                    value={githubUrl}
                    onChange={(e) => {
                      dirtyDraftRef.current = true;
                      setGithubUrl(e.target.value);
                    }}
                    placeholder="github.com/handle"
                    className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">LinkedIn</span>
                  <input
                    type="text"
                    value={linkedinUrl}
                    onChange={(e) => {
                      dirtyDraftRef.current = true;
                      setLinkedinUrl(e.target.value);
                    }}
                    placeholder="linkedin.com/in/handle"
                    className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">
                    Website / Hugging Face / Bluesky
                  </span>
                  <input
                    type="text"
                    value={websiteUrl}
                    onChange={(e) => {
                      dirtyDraftRef.current = true;
                      setWebsiteUrl(e.target.value);
                    }}
                    placeholder="https://yourlab.org"
                    className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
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
                onChange={(e) => {
                  dirtyDraftRef.current = true;
                  setXHandle(e.target.value);
                }}
                placeholder="@yourhandle (for @wheresgoodfood tag)"
                className="w-full sm:w-64 rounded-xl border border-line-strong bg-surface px-3 py-1.5 text-base sm:text-xs text-ink"
              />
            </div>

            {sandboxActive ? (
              <p className="text-[11px] text-honey-ink">
                Sandbox mode: live @wheresgoodfood tweets are disabled.
              </p>
            ) : !normalizedXHandle ? (
              <p className="text-[11px] text-muted">
                Add your X @handle to let @wheresgoodfood tag you and your conference group search.
              </p>
            ) : liveTweetPreview ? (
              <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[11px] text-ink">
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
              aria-label="Short intro for your table drop"
              value={vibeNote}
              onChange={(e) => setVibeNote(e.target.value)}
              placeholder={
                city === "melbourne"
                  ? `Short intro (e.g. Visiting ${cfg.name} for coffee & wine bars)`
                  : `Short intro (e.g. PhD student in RL visiting from Toronto, first time in ${cfg.name})`
              }
              className="flex-1 rounded-xl border border-line-strong bg-paper px-3.5 py-2.5 text-base sm:text-xs text-ink"
            />
            <button
              type="submit"
              disabled={joining}
              className="min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-5 py-3 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
            >
              {joining
                ? "Joining..."
                : sandboxActive
                  ? "Add to Sandbox Pool"
                  : "Join This Drop"}
            </button>
          </div>

          {joinedNotice && (
            <p
              role="status"
              aria-live="polite"
              className="text-xs font-semibold text-matcha-ink"
            >
              {joinedNotice}
            </p>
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
              <span className="rounded-full bg-honey-soft border border-honey-border px-3 py-1 text-[11px] font-bold text-honey-ink">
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
                  className="rounded-2xl border border-line bg-surface p-5 shadow-card space-y-4"
                >
                  {/* Top Bar: Time Slot, Status, Avg Match %, Calendar Badge */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-mono font-bold text-accent-ink">
                          {table.timeWindow}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-bold ${STATUS_BADGE_STYLES[table.status]}`}
                        >
                          {STATUS_LABELS[table.status]} · {table.members.length}/
                          {table.targetSeats} seats
                        </span>
                        <span className="rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-0.5 font-bold text-matcha-ink">
                          {table.avgCompatibility}% group match
                        </span>
                        {calendarEvents.length > 0 && (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-semibold ${
                              table.calendarCheck.free
                                ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                                : "bg-honey-soft border-honey-border text-honey-ink"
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
                            <span className="font-semibold text-matcha-ink">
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
                      <span className="rounded-xl border border-dashed border-accent/30 bg-accent-soft/60 px-3 py-1.5 text-[11px] font-semibold text-accent-ink">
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
                            ? "border-matcha-border bg-matcha-soft text-matcha-ink"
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
                                aria-pressed={myMember.rsvpStatus === "confirmed"}
                                onClick={() =>
                                  handleSeatRsvp(
                                    table,
                                    myMember.profile.id,
                                    myMember.rsvpStatus === "confirmed"
                                      ? "pending"
                                      : "confirmed"
                                  )
                                }
                                className={`min-h-[44px] sm:min-h-[36px] rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                                  myMember.rsvpStatus === "confirmed"
                                    ? "bg-matcha text-white border-matcha"
                                    : "bg-ink text-white border-ink hover:bg-ink-2"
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
                                className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink hover:border-ink"
                              >
                                Leave / Re-match
                              </button>
                            </>
                          )}
                          {sandboxActive && !table.allConfirmed && (
                            <button
                              type="button"
                              onClick={() => handleConfirmAllSandboxSeats(table)}
                              className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-matcha-border bg-matcha-soft px-2 py-1 text-[10px] font-semibold text-matcha-ink hover:border-matcha"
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
                            className="rounded-xl border border-line bg-surface px-3 py-2.5 space-y-1"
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
                                      ? "bg-matcha-soft border border-matcha-border text-matcha-ink"
                                      : "bg-subtle text-muted"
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
                                  className="min-h-[44px] sm:min-h-[36px] rounded-md border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold text-ink hover:border-ink"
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
                                  className="min-h-[44px] sm:min-h-[36px] rounded-md border border-accent/25 bg-accent-soft/60 px-2 py-0.5 text-[10px] font-semibold text-accent-ink hover:border-accent"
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
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 text-[11px] font-bold text-accent-ink">
                              Secret Restaurant Sealed
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-ink">
                              {table.countdownLabel}
                            </span>
                          </div>

                          <div className="rounded-xl border border-dashed border-ink/25 bg-surface p-4 space-y-2.5">
                            <div className="text-sm font-bold text-ink">
                              Matched {cfg.name} Spot Locked in {areaShort}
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
                                  <span className="text-muted">Walk from {cfg.hubShort}: </span>
                                  <strong className="text-ink">
                                    {table.selectedVenue.venue.walk_min} min
                                  </strong>
                                </div>
                                <div className="rounded-lg bg-paper border border-line px-2.5 py-1.5">
                                  <span className="text-muted">Status: </span>
                                  <strong className="text-matcha-ink">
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
                            className="min-h-[44px] sm:min-h-[36px] w-full rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95"
                          >
                            Reveal Secret Table Now
                          </button>
                        </div>
                      ) : table.selectedVenue ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-0.5 text-[11px] font-bold text-matcha-ink">
                              {table.countdownLabel}
                            </span>
                            <span className="text-[11px] font-bold text-ink">
                              Bench {table.selectedVenue.benchScore}/100 ·{" "}
                              {table.selectedVenue.fitScore} fit
                            </span>
                          </div>

                          <div className="rounded-xl border border-line bg-surface p-3.5 flex gap-3">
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
                                  className="text-left text-base font-bold text-ink hover:text-accent-ink"
                                >
                                  {table.selectedVenue.venue.name}
                                </button>
                                {table.selectedVenue.venue.deal && (
                                  <span className="shrink-0 rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
                                    {table.selectedVenue.venue.deal.badge}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted">
                                {table.selectedVenue.venue.cuisine} ·{" "}
                                {table.selectedVenue.venue.neighborhood} ·{" "}
                                {table.selectedVenue.venue.walk_min}m from {cfg.hubShort}
                              </div>
                              <div className="text-[11px] text-ink">
                                {table.selectedVenue.venue.address}
                              </div>
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    table.selectedVenue.openAtSlot
                                      ? "bg-matcha-soft text-matcha-ink"
                                      : "bg-honey-soft text-honey-ink"
                                  }`}
                                >
                                  {table.selectedVenue.openLabel}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    table.selectedVenue.dietarySafe
                                      ? "bg-paper border border-line text-ink"
                                      : "bg-honey-soft text-honey-ink"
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
                                Ranked {cfg.name} Venue Options (switch anytime if full):
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                                {table.venuePicks.map((vp, idx) => {
                                  const isPicked =
                                    vp.venue.id === table.selectedVenue?.venue.id;
                                  return (
                                    <button
                                      key={vp.venue.id}
                                      type="button"
                                      aria-pressed={isPicked}
                                      onClick={() =>
                                        handleSwitchVenue(table, vp.venue.id)
                                      }
                                      className={`min-h-[44px] sm:min-h-[36px] text-left rounded-lg border px-2.5 py-2 transition ${
                                        isPicked
                                          ? "border-ink bg-ink text-white"
                                          : "border-line bg-surface text-ink hover:border-ink/50"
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
                                          isPicked ? "text-ink-fg/80" : "text-muted"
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
                        <div className="rounded-xl border border-line bg-surface p-4 text-xs text-muted">
                          No matching {cfg.name} venues loaded in this view.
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
                          aria-pressed={Boolean(table.captainHandle)}
                          onClick={() =>
                            handleToggleCaptain(
                              table,
                              myMember?.profile.handle || effectiveHandle
                            )
                          }
                          className={`min-h-[44px] sm:min-h-[36px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                            table.captainHandle
                              ? "border-ink bg-ink text-white"
                              : "border-line bg-surface text-ink hover:border-ink"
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
                          className="inline-flex items-center min-h-[44px] sm:min-h-[36px] rounded-xl bg-matcha hover:bg-matcha-hover px-3.5 py-2 text-xs font-semibold text-white"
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
                            aria-expanded={Boolean(bookingFormOpen[table.matchKey])}
                            onClick={() =>
                              setBookingFormOpen((prev) => ({
                                ...prev,
                                [table.matchKey]: !prev[table.matchKey]
                              }))
                            }
                            className="min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                          >
                            Mark Table Booked
                          </button>
                        ) : (
                          <span className="rounded-xl bg-matcha-soft border border-matcha-border px-3 py-2 text-xs font-bold text-matcha-ink">
                            ✓ Booked{table.bookingNote ? `: ${table.bookingNote}` : ""}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!sandboxActive && (() => {
                          const publishedId = publishedMeetupIds[table.matchKey];
                          const citySuffix =
                            city && city !== "sydney" ? `&city=${city}` : "";
                          const relativeInvitePath = publishedId
                            ? `/?tab=meetups&table=${encodeURIComponent(publishedId)}${citySuffix}`
                            : `/?tab=match${citySuffix}`;
                          const xInviteUrl = publishedId
                            ? buildMeetupShortUrl({
                                meetupId: publishedId,
                                city
                              })
                            : `https://wheresgood.food${relativeInvitePath}`;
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
                                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-xl border border-ink bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-ink-2"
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
                                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                              >
                                <span>Bluesky</span>
                              </a>
                            </>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => handleDownloadIcs(table)}
                          className="min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                        >
                          {icsKey === table.matchKey
                            ? "Downloaded .ics!"
                            : "Download .ics Invite"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopySummary(table)}
                          className="min-h-[44px] sm:min-h-[36px] rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                        >
                          {copiedKey === table.matchKey
                            ? "Copied!"
                            : "Copy Invite Summary"}
                        </button>
                        {onPublishToMeetups && (
                          <button
                            type="button"
                            onClick={() => handlePublishMeetup(table)}
                            className="min-h-[44px] sm:min-h-[36px] rounded-xl border border-accent/25 bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-ink hover:border-accent"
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
                          aria-label="Booking confirmation note"
                          value={bookingNotes[table.matchKey] ?? ""}
                          onChange={(e) =>
                            setBookingNotes((prev) => ({
                              ...prev,
                              [table.matchKey]: e.target.value
                            }))
                          }
                          placeholder="Confirmation note (e.g. First Table booked for 7:00 PM under Priya)"
                          className="flex-1 rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
                        />
                        <button
                          type="button"
                          onClick={() => handleMarkBooked(table)}
                          className="min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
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
                            city === "melbourne"
                              ? `Meet at ${cfg.hubShort}`
                              : `Meet at ${cfg.hubShort} Light Rail`,
                            "Table booked"
                          ].map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => handleSendChat(table, chip)}
                              className="min-h-[44px] sm:min-h-[36px] rounded-full border border-line bg-surface px-2.5 py-0.5 text-[10px] font-semibold text-ink hover:border-ink"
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
                              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px]"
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
                          aria-label="Table check-in chat message"
                          value={chatInputs[table.matchKey] ?? ""}
                          onChange={(e) =>
                            setChatInputs((prev) => ({
                              ...prev,
                              [table.matchKey]: e.target.value
                            }))
                          }
                          placeholder="Drop a quick check-in note for your table..."
                          className="flex-1 rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
                        />
                        <button
                          type="submit"
                          className="min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink-2"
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

        {leaveErrorMsg && (
          <p
            role="alert"
            className="rounded-xl border border-closed-border bg-closed-soft px-3.5 py-2.5 text-xs font-semibold text-closed-ink"
          >
            {leaveErrorMsg}
          </p>
        )}

        {activeProfiles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface/60 p-8 text-center text-xs text-muted space-y-2">
            <p>
              Zero fake profiles are seeded here. Join a{" "}
              {city === "melbourne" ? `${cfg.name} Table Drop` : "NeurIPS Week Drop"}{" "}
              above to open the first {cfg.name} table group, or open{" "}
              <button
                type="button"
                onClick={() => setLabOpen(true)}
                className="inline-flex min-h-[44px] sm:min-h-[32px] items-center font-bold text-accent-ink underline"
              >
                Launch Match Simulator
              </button>{" "}
              to simulate real multi-person dinner matches.
            </p>
          </div>
        ) : matchingResult.waitingPool.length === 0 ? (
          <div className="rounded-2xl border border-matcha-border bg-matcha-soft p-4 text-xs font-semibold text-matcha-ink">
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
                  className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-2"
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
                            ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                            : "bg-subtle border-line text-muted"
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
                    <span className="font-mono text-[11px] font-semibold text-accent-ink">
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
                    <span className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-semibold">
                      {m.groupSize} seats · {m.budgetTier} · {m.dietary}
                    </span>
                    {m.firstTableOptIn && (
                      <span className="rounded-full bg-matcha-soft text-matcha-ink px-2 py-0.5 text-[11px] font-semibold">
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

                  <div className="rounded-xl border border-honey-border bg-honey-soft/70 px-3 py-2 text-[11px] text-honey-ink flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold">Wait status:</span>{" "}
                      {entry.waitReason}
                    </div>
                    {isOwn && (onLeaveMatch || sandboxActive) && (
                      <button
                        type="button"
                        onClick={() => handleRemoveProfile(m.id)}
                        className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-honey-border bg-surface px-2 py-0.5 text-[10px] font-semibold text-honey-ink hover:border-ink"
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
