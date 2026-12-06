"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { CitySlug } from "@/lib/cities";
import type { CityAtlasBundle } from "@/lib/venues-data";
import type {
  BusinessStatus,
  ListAttachedVideo,
  ListCustomPlace,
  ListExportFormat,
  ListExportStat,
  MeetupItem,
  SeatRsvpStatus,
  SnapshotItem,
  SocialLinks,
  TableMatchProfile,
  TableMatchState,
  TriedEntry,
  UserListItem,
  UserProfile,
  VenueInstagramReel,
  VenueReviewSnippet,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "@/lib/types";
import { isConvexConfigured } from "./ConvexClientProvider";
import { formatCommunityVenueError } from "@/lib/convex-errors";
import { SydneyTableApp } from "./SydneyTableApp";
import type {
  CityVoteSummary,
  CronRunSummary,
  TrendingDiscoveryItem
} from "./CityAndTrends";

export type PasswordAuthArgs =
  | { flow: "signIn"; email: string; password: string }
  | { flow: "signUp"; email: string; password: string; displayName?: string }
  | { flow: "email-verification"; email: string; code?: string }
  | { flow: "reset"; email: string }
  | {
      flow: "reset-verification";
      email: string;
      code: string;
      newPassword: string;
    };

export interface CommunityVenueRow {
  id: string;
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
  submittedByName: string;
  createdAt: number;
}

export interface LiveVenueStatusRow {
  venueId: string;
  businessStatus: BusinessStatus;
  googleRating?: number;
  googleReviews?: number;
  sentimentScore?: number;
  hoursSummary?: string;
}

export interface LiveVenueIntegrationRow {
  venueId: string;
  provider: "yelp" | "zomato" | "opentable" | "foursquare" | "tripadvisor" | "osm";
  externalId?: string;
  rating?: number;
  maxRating?: number;
  reviewCount?: number;
  price?: string;
  url: string;
  isClosed?: boolean;
  statusNote?: string;
  metadataJson?: string;
  syncedAt: number;
}

export interface LiveVenueIntegrationsBundle {
  integrations: LiveVenueIntegrationRow[];
  reviews: Array<{
    venueId: string;
    source: VenueReviewSnippet["source"];
    author: string;
    rating?: number;
    snippet: string;
    sourceUrl?: string;
    publishedAt: string;
  }>;
}

export interface ConvexRuntimeBridge {
  isLive: boolean;
  authResolved: boolean;
  savedLoaded: boolean;
  user: UserProfile | null;
  googleAuthEnabled: boolean;
  savedIds: string[];
  triedEntries: TriedEntry[];
  liveLists: UserListItem[];
  liveMeetups: MeetupItem[];
  liveRsvpState: Record<string, "going" | "interested">;
  liveRsvpCounts: Record<string, { going: number; interested: number; exact?: boolean }>;
  liveRsvpPendingKeys: string[];
  liveSnapshots: SnapshotItem[];
  liveTableDrops: TableMatchProfile[];
  liveTableMatchStates: Record<string, TableMatchState>;
  liveTrendsByCity: Record<CitySlug, TrendingDiscoveryItem[]>;
  liveCronRuns: CronRunSummary[];
  liveCityVotes: CityVoteSummary;
  liveCommunityVenuesByCity: Record<CitySlug, CommunityVenueRow[]>;
  liveVenueStatuses: LiveVenueStatusRow[];
  liveVenueIntegrations: LiveVenueIntegrationsBundle;
  liveListExportStats: Record<string, ListExportStat>;
  resolvedSharedList: UserListItem | null;
  onSharedListIdChange: (listId: string | null) => void;
  onRecordListExport: (args: {
    listKey: string;
    format: ListExportFormat;
    clientSessionKey?: string;
  }) => Promise<{
    tracked: boolean;
    throttled: boolean;
    exportCount: number;
    lastExportedAt?: number;
  }>;
  onVoteNextCity: (args: {
    citySlug: string;
    clientVoterId?: string;
    spotSuggestion?: string;
    socialUrl?: string;
  }) => Promise<void>;
  onSubmitCommunityVenue: (spot: {
    city?: string;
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
  onToggleSave: (
    venueId: string,
    meta?: { folder?: string; note?: string; sourceLink?: string }
  ) => Promise<void>;
  onUpsertTried: (entry: {
    venueId: string;
    rating: number;
    note: string;
    remove?: boolean;
  }) => Promise<void>;
  onCreateList: (list: {
    title: string;
    description: string;
    authorName: string;
    authorHandle: string;
    venueIds: string[];
    customPlaces?: ListCustomPlace[];
    attachedVideos?: ListAttachedVideo[];
    isPublic: boolean;
    collaborative?: boolean;
  }) => Promise<void>;
  onUpdateList: (list: {
    listId: string;
    title: string;
    description: string;
    venueIds: string[];
    customPlaces?: ListCustomPlace[];
    attachedVideos?: ListAttachedVideo[];
    isPublic: boolean;
    collaborative?: boolean;
  }) => Promise<void>;
  onDeleteList: (listId: string) => Promise<void>;
  onManageListCollab: (args: {
    listId: string;
    action: "enable" | "disable" | "rotate_invite";
  }) => Promise<{ collaborative: boolean; inviteCode?: string }>;
  onJoinCollaborativeList: (args: {
    listId: string;
    inviteCode: string;
  }) => Promise<{
    joined: boolean;
    alreadyOwner?: boolean;
    alreadyMember?: boolean;
    listTitle?: string;
  }>;
  onRemoveListCollaborator: (args: {
    listId: string;
    handle?: string;
  }) => Promise<{ removed: boolean }>;
  onAddSpotToList: (args: {
    listId: string;
    venueId?: string;
    customPlace?: ListCustomPlace;
    attachedVideo?: ListAttachedVideo;
  }) => Promise<{ added: boolean; spotCount: number }>;
  onUpvoteList: (listId: string) => Promise<void>;
  onCreateMeetup: (item: MeetupItem) => Promise<void>;
  onUpdateMeetup: (args: {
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
  }) => Promise<void>;
  onCancelMeetup: (meetupId: string) => Promise<void>;
  onPostTableMessage: (meetupId: string, body: string) => Promise<void>;
  onMarkAttendance: (args: {
    meetupId: string;
    attendeeUserId: string;
    attendance: "attended" | "no_show" | "excused";
  }) => Promise<void>;
  onToggleRsvp: (
    meetupId: string,
    status: "going" | "interested"
  ) => Promise<{ status: "going" | "interested" | null; syncing?: boolean } | void>;
  onAddSnapshot: (s: SnapshotItem) => Promise<void>;
  onJoinTableDrop: (m: TableMatchProfile) => Promise<void>;
  onLeaveTableDrop: (dropId: string) => Promise<void>;
  onUpsertTableMatchState: (state: TableMatchState) => Promise<void>;
  onCancelTableDrop: (dropId: string) => Promise<void>;
  onAttachMedia: (
    venueId: string,
    payload: {
      tiktok?: VenueTikTokVideo;
      reel?: VenueInstagramReel;
      youtube?: VenueYouTubeVideo | VenueYouTubeVideo[];
    }
  ) => Promise<void>;
  onSubmitClaim: (claim: {
    venueId: string;
    ownerEmail: string;
    contactName: string;
    couponTitle: string;
    couponCode: string;
  }) => Promise<void>;
  onPasswordAuth: (args: PasswordAuthArgs) => Promise<{ signingIn: boolean }>;
  onUpdateProfile: (updates: {
    displayName?: string;
    socials: SocialLinks;
  }) => Promise<void>;
  onSignOut: () => Promise<boolean>;
}

export interface ShellProps {
  datasetsByCity: Record<CitySlug, CityAtlasBundle>;
  initialCity?: CitySlug;
  initialSnapshotsByCity: Record<CitySlug, SnapshotItem[]>;
  initialMatches: TableMatchProfile[];
  lastSyncedLabel: string;
}

class QueryErrorBoundary extends React.Component<
  { label: string; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        `[wheresgood.food] Optional Convex query "${this.props.label}" unavailable; degrading gracefully:`,
        error?.message || error
      );
    }
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function AuthProvidersProbe({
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

function CommunityVenuesProbe({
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

function ListExportStatsProbe({
  onChange
}: {
  onChange: (stats: Record<string, ListExportStat>) => void;
}) {
  const data = useQuery(api.social.listExportStats);
  useEffect(() => {
    if (data !== undefined) {
      onChange(data as Record<string, ListExportStat>);
    }
  }, [data, onChange]);
  return null;
}

function SharedPublicListProbe({
  listId,
  alreadyLoaded,
  onResolved
}: {
  listId: string | null;
  alreadyLoaded: boolean;
  onResolved: (list: UserListItem | null) => void;
}) {
  const shouldFetch = Boolean(
    listId &&
      !listId.startsWith("seed-") &&
      !listId.startsWith("local-") &&
      !listId.startsWith("list-") &&
      !alreadyLoaded
  );
  const data = useQuery(
    api.social.getPublicListById,
    shouldFetch && listId ? { listId } : "skip"
  );
  useEffect(() => {
    if (!shouldFetch) {
      onResolved(null);
      return;
    }
    if (data !== undefined) {
      onResolved((data as UserListItem | null) ?? null);
    }
  }, [shouldFetch, data, onResolved]);
  return null;
}

function VenueStatusesProbe({
  onChange
}: {
  onChange: (rows: LiveVenueStatusRow[]) => void;
}) {
  const data = useQuery(api.venues.listLiveStatuses);
  useEffect(() => {
    if (data !== undefined) {
      onChange(data as LiveVenueStatusRow[]);
    }
  }, [data, onChange]);
  return null;
}

function VenueIntegrationsProbe({
  onChange
}: {
  onChange: (bundle: LiveVenueIntegrationsBundle) => void;
}) {
  const data = useQuery(api.venues.listVenueIntegrations);
  useEffect(() => {
    if (data !== undefined) {
      onChange(data as LiveVenueIntegrationsBundle);
    }
  }, [data, onChange]);
  return null;
}

function ConvexConnectedShell(props: ShellProps) {
  const { signIn, signOut } = useAuthActions();
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(false);
  const [liveSydneyCommunityVenues, setLiveSydneyCommunityVenues] = useState<
    CommunityVenueRow[]
  >([]);
  const [liveListExportStats, setLiveListExportStats] = useState<
    Record<string, ListExportStat>
  >({});
  const [sharedListId, setSharedListId] = useState<string | null>(null);
  const [resolvedSharedList, setResolvedSharedList] =
    useState<UserListItem | null>(null);
  const [liveMelbourneCommunityVenues, setLiveMelbourneCommunityVenues] =
    useState<CommunityVenueRow[]>([]);
  const [liveVenueStatuses, setLiveVenueStatuses] = useState<
    LiveVenueStatusRow[]
  >([]);
  const [liveVenueIntegrations, setLiveVenueIntegrations] =
    useState<LiveVenueIntegrationsBundle>({
      integrations: [],
      reviews: []
    });

  const handleSharedListResolved = useCallback((item: UserListItem | null) => {
    setResolvedSharedList(item);
  }, []);

  const currentUser = useQuery(api.social.currentUser);
  const mySaved = useQuery(api.saved.listMine);
  const myTried = useQuery(api.social.listMyTried);
  const liveLists = useQuery(api.social.listCustomLists);
  const liveMeetupData = useQuery(api.meetups.listLive);
  const liveSnapshots = useQuery(api.social.listSnapshots);
  const liveDrops = useQuery(api.social.listTableDrops);
  const liveMatchStatesRaw = useQuery(api.social.listTableMatchStates);
  const liveSydneyTrends = useQuery(api.venues.listTrendingDiscoveries, {
    city: "sydney"
  });
  const liveMelbourneTrends = useQuery(api.venues.listTrendingDiscoveries, {
    city: "melbourne"
  });
  const liveCronRuns = useQuery(api.venues.latestCronRuns);
  const liveCityVotes = useQuery(api.venues.listCityVotes);

  const toggleSaveMut = useMutation(api.saved.toggle);
  const upsertTriedMut = useMutation(api.social.upsertTried);
  const createListMut = useMutation(api.social.createUserList);
  const updateListMut = useMutation(api.social.updateUserList);
  const deleteListMut = useMutation(api.social.deleteUserList);
  const manageListCollabMut = useMutation(api.social.manageListCollaboration);
  const joinCollabListMut = useMutation(api.social.joinCollaborativeList);
  const removeListCollabMut = useMutation(api.social.removeListCollaborator);
  const addSpotToListMut = useMutation(api.social.addSpotToCollaborativeList);
  const upvoteListMut = useMutation(api.social.toggleListUpvote);
  const createMeetupMut = useMutation(api.meetups.create);
  const updateMeetupMut = useMutation(api.meetups.updateMeetup);
  const cancelMeetupMut = useMutation(api.meetups.cancelMeetup);
  const postTableMessageMut = useMutation(api.meetups.postTableMessage);
  const markAttendanceMut = useMutation(api.meetups.markAttendance);
  const toggleRsvpMut = useMutation(api.meetups.toggleRsvp);
  const addSnapshotMut = useMutation(api.social.addSnapshot);
  const joinDropMut = useMutation(api.social.joinTableDrop);
  const leaveDropMut = useMutation(api.social.leaveTableDrop);
  const upsertMatchStateMut = useMutation(api.social.upsertTableMatchState);
  const updateProfileMut = useMutation(api.social.updateMyProfile);
  const cancelDropMut = useMutation(api.social.cancelTableDrop);
  const attachMediaMut = useMutation(api.social.attachVenueMedia);
  const submitClaimMut = useMutation(api.social.submitClaim);
  const voteNextCityMut = useMutation(api.venues.voteNextCity);
  const submitCommunityVenueMut = useMutation(api.venues.submitCommunityVenue);
  const recordListExportMut = useMutation(api.social.recordListExport);
  const revokeSessionMut = useMutation(api.social.revokeCurrentSession);

  const liveTableMatchStates: Record<string, TableMatchState> = {};
  if (Array.isArray(liveMatchStatesRaw)) {
    for (const row of liveMatchStatesRaw) {
      const confirmations: Record<string, SeatRsvpStatus> = {};
      for (const item of row.confirmations || []) {
        confirmations[item.profileId] = item.status;
      }
      liveTableMatchStates[row.matchKey] = {
        matchKey: row.matchKey,
        timeWindow: row.timeWindow,
        venueId: row.venueId,
        captainHandle: row.captainHandle,
        bookingStatus: row.bookingStatus,
        bookingNote: row.bookingNote,
        revealedEarly: row.revealedEarly,
        confirmations,
        messages: row.messages || [],
        updatedAt: row.updatedAt
      };
    }
  }

  const bridge: ConvexRuntimeBridge = {
    isLive: true,
    authResolved: currentUser !== undefined,
    savedLoaded: mySaved !== undefined,
    user: currentUser ?? null,
    googleAuthEnabled,
    savedIds: mySaved ?? [],
    triedEntries: (myTried as TriedEntry[] | undefined) ?? [],
    liveLists: (liveLists as UserListItem[] | undefined) ?? [],
    liveMeetups: (liveMeetupData?.meetups as MeetupItem[] | undefined) ?? [],
    liveRsvpState: liveMeetupData?.myRsvps ?? {},
    liveRsvpCounts: liveMeetupData?.countsByKey ?? {},
    liveRsvpPendingKeys: liveMeetupData?.pendingKeys ?? [],
    liveSnapshots: (liveSnapshots as SnapshotItem[] | undefined) ?? [],
    liveTableDrops: (liveDrops as TableMatchProfile[] | undefined) ?? [],
    liveTableMatchStates,
    liveTrendsByCity: {
      sydney: (liveSydneyTrends as TrendingDiscoveryItem[] | undefined) ?? [],
      melbourne:
        (liveMelbourneTrends as TrendingDiscoveryItem[] | undefined) ?? []
    },
    liveCronRuns: (liveCronRuns as CronRunSummary[] | undefined) ?? [],
    liveCityVotes: (liveCityVotes as CityVoteSummary | undefined) ?? {
      counts: {},
      nominations: {}
    },
    liveCommunityVenuesByCity: {
      sydney: liveSydneyCommunityVenues,
      melbourne: liveMelbourneCommunityVenues
    },
    liveVenueStatuses,
    liveVenueIntegrations,
    liveListExportStats,
    resolvedSharedList,
    onSharedListIdChange: setSharedListId,
    onRecordListExport: async (args) => {
      try {
        return await recordListExportMut(args);
      } catch {
        return {
          tracked: false,
          throttled: false,
          exportCount: 0
        };
      }
    },
    onVoteNextCity: async (args) => {
      await voteNextCityMut(args);
    },
    onSubmitCommunityVenue: async (spot) => {
      try {
        await submitCommunityVenueMut(spot);
      } catch (err) {
        throw new Error(formatCommunityVenueError(err));
      }
    },
    onGoogleSignIn: async () => {
      await signIn("google");
    },
    onToggleSave: async (venueId, meta) => {
      await toggleSaveMut({
        venueId,
        ...(meta?.folder ? { folder: meta.folder } : {}),
        ...(meta?.note ? { note: meta.note } : {}),
        ...(meta?.sourceLink ? { sourceLink: meta.sourceLink } : {})
      });
    },
    onUpsertTried: async (entry) => {
      await upsertTriedMut(entry);
    },
    onCreateList: async (list) => {
      await createListMut(list);
    },
    onUpdateList: async (list) => {
      await updateListMut({
        ...list,
        listId: list.listId as Id<"userLists">
      });
    },
    onDeleteList: async (listId) => {
      await deleteListMut({ listId: listId as Id<"userLists"> });
    },
    onManageListCollab: async ({ listId, action }) => {
      return await manageListCollabMut({
        listId: listId as Id<"userLists">,
        action
      });
    },
    onJoinCollaborativeList: async ({ listId, inviteCode }) => {
      return await joinCollabListMut({
        listId: listId as Id<"userLists">,
        inviteCode
      });
    },
    onRemoveListCollaborator: async ({ listId, handle }) => {
      return await removeListCollabMut({
        listId: listId as Id<"userLists">,
        ...(handle ? { handle } : {})
      });
    },
    onAddSpotToList: async ({ listId, venueId, customPlace, attachedVideo }) => {
      return await addSpotToListMut({
        listId: listId as Id<"userLists">,
        ...(venueId ? { venueId } : {}),
        ...(customPlace ? { customPlace } : {}),
        ...(attachedVideo ? { attachedVideo } : {})
      });
    },
    onUpvoteList: async (listId) => {
      await upvoteListMut({ listId: listId as Id<"userLists"> });
    },
    onCreateMeetup: async (item) => {
      const mode =
        item.bookingMode === "official_side_event"
          ? "standard"
          : item.bookingMode;
      await createMeetupMut({
        title: item.title,
        venueId: item.venueId,
        venueName: item.venueName,
        neighborhood: item.neighborhood,
        startsAtIso: item.startsAtIso,
        dateGroup: item.dateGroup,
        timeLabel: item.timeLabel,
        seatsTotal: item.seatsTotal,
        bookingMode: mode,
        dealNote: item.dealNote,
        lumaUrl: item.lumaUrl,
        guestNote: item.guestNote,
        description: item.description,
        hostName: item.hostName
      });
    },
    onUpdateMeetup: async (args) => {
      await updateMeetupMut({
        meetupId: args.meetupId as Id<"meetups">,
        title: args.title,
        startsAtIso: args.startsAtIso,
        dateGroup: args.dateGroup,
        timeLabel: args.timeLabel,
        seatsTotal: args.seatsTotal,
        bookingMode: args.bookingMode,
        description: args.description,
        lumaUrl: args.lumaUrl,
        guestNote: args.guestNote
      });
    },
    onToggleRsvp: async (meetupId, status) => {
      return await toggleRsvpMut({ meetupKey: meetupId, status });
    },
    onCancelMeetup: async (meetupId) => {
      await cancelMeetupMut({ meetupId: meetupId as Id<"meetups"> });
    },
    onPostTableMessage: async (meetupId, body) => {
      await postTableMessageMut({
        meetupId: meetupId as Id<"meetups">,
        body
      });
    },
    onMarkAttendance: async ({ meetupId, attendeeUserId, attendance }) => {
      await markAttendanceMut({
        meetupId: meetupId as Id<"meetups">,
        attendeeUserId: attendeeUserId as Id<"users">,
        attendance
      });
    },
    onAddSnapshot: async (s) => {
      await addSnapshotMut({
        venueId: s.venueId,
        venueName: s.venueName,
        neighborhood: s.neighborhood,
        imageUrl: s.imageUrl,
        caption: s.caption,
        vibeTag: s.vibeTag,
        authorName: s.authorName,
        authorHandle: s.authorHandle
      });
    },
    onJoinTableDrop: async (m) => {
      const budget =
        m.budgetTier === "$" || m.budgetTier === "$$$" ? m.budgetTier : "$$";
      await joinDropMut({
        displayName: m.displayName,
        handle: m.handle,
        area: m.area,
        lookingFor: m.lookingFor,
        preferredCuisines: m.preferredCuisines,
        timeWindow: m.timeWindow,
        groupSize: m.groupSize,
        budgetTier: budget,
        dietary: m.dietary,
        firstTableOptIn: m.firstTableOptIn,
        vibeNote: m.vibeNote,
        researchTrack: m.researchTrack,
        socials: m.socials
      });
    },
    onLeaveTableDrop: async (dropId) => {
      await leaveDropMut({ dropId: dropId as Id<"tableDrops"> });
    },
    onUpsertTableMatchState: async (state) => {
      await upsertMatchStateMut({
        matchKey: state.matchKey,
        timeWindow: state.timeWindow,
        venueId: state.venueId,
        captainHandle: state.captainHandle,
        bookingStatus: state.bookingStatus,
        bookingNote: state.bookingNote,
        revealedEarly: Boolean(state.revealedEarly),
        confirmations: Object.entries(state.confirmations).map(
          ([profileId, status]) => ({
            profileId,
            status,
            updatedAt: state.updatedAt
          })
        ),
        messages: state.messages.slice(-50)
      });
    },
    onCancelTableDrop: async (dropId) => {
      await cancelDropMut({ dropId: dropId as Id<"tableDrops"> });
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
        const ytItems = Array.isArray(payload.youtube)
          ? payload.youtube
          : [payload.youtube];
        for (const yt of ytItems) {
          await attachMediaMut({
            venueId,
            mediaType: "youtube_video",
            externalId: yt.videoId,
            url: yt.url,
            embedUrl: yt.embedUrl,
            author: yt.author,
            caption: yt.title,
            thumbnailUrl: yt.thumbnailUrl
          });
        }
      }
    },
    onSubmitClaim: async (claim) => {
      await submitClaimMut(claim);
    },
    onPasswordAuth: async (args) => {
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
      return { signingIn: Boolean(res?.signingIn) };
    },
    onUpdateProfile: async ({ displayName, socials }) => {
      await updateProfileMut({
        displayName,
        socials
      });
    },
    onSignOut: async () => {
      let revokedServer = false;
      try {
        const res = await revokeSessionMut({});
        revokedServer = Boolean(res?.revoked);
      } catch {
        revokedServer = false;
      }
      try {
        await signOut();
      } catch {
        // React client still clears localStorage tokens even if server call fails
      }
      return revokedServer;
    }
  };

  return (
    <>
      <QueryErrorBoundary label="social:authProviders">
        <AuthProvidersProbe onChange={setGoogleAuthEnabled} />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="venues:listCommunityVenues:sydney">
        <CommunityVenuesProbe
          city="sydney"
          onChange={setLiveSydneyCommunityVenues}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="venues:listCommunityVenues:melbourne">
        <CommunityVenuesProbe
          city="melbourne"
          onChange={setLiveMelbourneCommunityVenues}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="venues:listLiveStatuses">
        <VenueStatusesProbe onChange={setLiveVenueStatuses} />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="venues:listVenueIntegrations">
        <VenueIntegrationsProbe onChange={setLiveVenueIntegrations} />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="social:listExportStats">
        <ListExportStatsProbe onChange={setLiveListExportStats} />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="social:getPublicListById">
        <SharedPublicListProbe
          listId={sharedListId}
          alreadyLoaded={Boolean(
            sharedListId &&
              Array.isArray(liveLists) &&
              liveLists.some((l) => l.id === sharedListId)
          )}
          onResolved={handleSharedListResolved}
        />
      </QueryErrorBoundary>
      <SydneyTableApp {...props} convex={bridge} />
    </>
  );
}

interface ConvexErrorBoundaryProps {
  fallbackProps: ShellProps;
  children: React.ReactNode;
}

interface ConvexErrorBoundaryState {
  hasError: boolean;
  bannerDismissed: boolean;
}

class ConvexErrorBoundary extends React.Component<
  ConvexErrorBoundaryProps,
  ConvexErrorBoundaryState
> {
  constructor(props: ConvexErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, bannerDismissed: false };
  }

  static getDerivedStateFromError(): Partial<ConvexErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    if (process.env.NODE_ENV !== "production") {
      console.error("[wheresgood.food] Convex live sync fallback:", error.message);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <>
          {!this.state.bannerDismissed && (
            <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-950 flex items-center justify-between gap-3">
              <span>
                Live cloud sync hit an interruption — showing cached offline Food Atlas mode.
              </span>
              <button
                type="button"
                onClick={() => this.setState({ bannerDismissed: true })}
                className="font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          <SydneyTableApp {...this.props.fallbackProps} />
        </>
      );
    }
    return this.props.children;
  }
}

export function SydneyTableShell(props: ShellProps) {
  if (isConvexConfigured()) {
    return (
      <ConvexErrorBoundary fallbackProps={props}>
        <ConvexConnectedShell {...props} />
      </ConvexErrorBoundary>
    );
  }
  return <SydneyTableApp {...props} />;
}
