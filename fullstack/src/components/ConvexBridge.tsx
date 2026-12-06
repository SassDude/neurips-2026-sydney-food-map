"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type {
  MeetupItem,
  SeatRsvpStatus,
  SnapshotItem,
  SocialLinks,
  TableMatchProfile,
  TableMatchState,
  TriedEntry,
  UserListItem,
  UserProfile,
  Venue,
  VenueInstagramReel,
  VenueTikTokVideo
} from "@/lib/types";
import { isConvexConfigured } from "./ConvexClientProvider";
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

export interface ConvexRuntimeBridge {
  isLive: boolean;
  authResolved: boolean;
  user: UserProfile | null;
  googleAuthEnabled: boolean;
  savedIds: string[];
  triedEntries: TriedEntry[];
  liveLists: UserListItem[];
  liveMeetups: MeetupItem[];
  liveRsvpState: Record<string, "going" | "interested">;
  liveRsvpCounts: Record<string, { going: number; interested: number }>;
  liveSnapshots: SnapshotItem[];
  liveTableDrops: TableMatchProfile[];
  liveTableMatchStates: Record<string, TableMatchState>;
  liveTrends: TrendingDiscoveryItem[];
  liveCronRuns: CronRunSummary[];
  liveCityVotes: CityVoteSummary;
  liveCommunityVenues: CommunityVenueRow[];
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
  onToggleSave: (venueId: string) => Promise<void>;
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
    isPublic: boolean;
  }) => Promise<void>;
  onUpvoteList: (listId: string) => Promise<void>;
  onCreateMeetup: (item: MeetupItem) => Promise<void>;
  onToggleRsvp: (
    meetupId: string,
    status: "going" | "interested"
  ) => Promise<void>;
  onAddSnapshot: (s: SnapshotItem) => Promise<void>;
  onJoinTableDrop: (m: TableMatchProfile) => Promise<void>;
  onLeaveTableDrop: (dropId: string) => Promise<void>;
  onUpsertTableMatchState: (state: TableMatchState) => Promise<void>;
  onAttachMedia: (
    venueId: string,
    payload: { tiktok?: VenueTikTokVideo; reel?: VenueInstagramReel }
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
  onChange
}: {
  onChange: (rows: CommunityVenueRow[]) => void;
}) {
  const data = useQuery(api.venues.listCommunityVenues, { city: "sydney" });
  useEffect(() => {
    if (data !== undefined) {
      onChange(data as CommunityVenueRow[]);
    }
  }, [data, onChange]);
  return null;
}

function ConvexConnectedShell(props: {
  initialVenues: Venue[];
  initialMeetups: MeetupItem[];
  initialSnapshots: SnapshotItem[];
  initialMatches: TableMatchProfile[];
  lastSyncedLabel: string;
}) {
  const { signIn, signOut } = useAuthActions();
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(false);
  const [liveCommunityVenues, setLiveCommunityVenues] = useState<
    CommunityVenueRow[]
  >([]);

  const currentUser = useQuery(api.social.currentUser);
  const mySaved = useQuery(api.saved.listMine);
  const myTried = useQuery(api.social.listMyTried);
  const liveLists = useQuery(api.social.listCustomLists);
  const liveMeetupData = useQuery(api.meetups.listLive);
  const liveSnapshots = useQuery(api.social.listSnapshots);
  const liveDrops = useQuery(api.social.listTableDrops);
  const liveMatchStatesRaw = useQuery(api.social.listTableMatchStates);
  const liveTrends = useQuery(api.venues.listTrendingDiscoveries, {
    city: "sydney"
  });
  const liveCronRuns = useQuery(api.venues.latestCronRuns);
  const liveCityVotes = useQuery(api.venues.listCityVotes);

  const toggleSaveMut = useMutation(api.saved.toggle);
  const upsertTriedMut = useMutation(api.social.upsertTried);
  const createListMut = useMutation(api.social.createUserList);
  const upvoteListMut = useMutation(api.social.toggleListUpvote);
  const createMeetupMut = useMutation(api.meetups.create);
  const toggleRsvpMut = useMutation(api.meetups.toggleRsvp);
  const addSnapshotMut = useMutation(api.social.addSnapshot);
  const joinDropMut = useMutation(api.social.joinTableDrop);
  const leaveDropMut = useMutation(api.social.leaveTableDrop);
  const upsertMatchStateMut = useMutation(api.social.upsertTableMatchState);
  const updateProfileMut = useMutation(api.social.updateMyProfile);
  const attachMediaMut = useMutation(api.social.attachVenueMedia);
  const submitClaimMut = useMutation(api.social.submitClaim);
  const voteNextCityMut = useMutation(api.venues.voteNextCity);
  const submitCommunityVenueMut = useMutation(api.venues.submitCommunityVenue);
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
    user: currentUser ?? null,
    googleAuthEnabled,
    savedIds: mySaved ?? [],
    triedEntries: (myTried as TriedEntry[] | undefined) ?? [],
    liveLists: (liveLists as UserListItem[] | undefined) ?? [],
    liveMeetups: (liveMeetupData?.meetups as MeetupItem[] | undefined) ?? [],
    liveRsvpState: liveMeetupData?.myRsvps ?? {},
    liveRsvpCounts: liveMeetupData?.countsByKey ?? {},
    liveSnapshots: (liveSnapshots as SnapshotItem[] | undefined) ?? [],
    liveTableDrops: (liveDrops as TableMatchProfile[] | undefined) ?? [],
    liveTableMatchStates,
    liveTrends: (liveTrends as TrendingDiscoveryItem[] | undefined) ?? [],
    liveCronRuns: (liveCronRuns as CronRunSummary[] | undefined) ?? [],
    liveCityVotes: (liveCityVotes as CityVoteSummary | undefined) ?? {
      counts: {},
      nominations: {}
    },
    liveCommunityVenues,
    onVoteNextCity: async (args) => {
      await voteNextCityMut(args);
    },
    onSubmitCommunityVenue: async (spot) => {
      try {
        await submitCommunityVenueMut(spot);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("Server Error") ||
          msg.includes("Could not find public function")
        ) {
          throw new Error(
            "Community spot submission is temporarily unavailable while the backend syncs. Please try again in a few minutes."
          );
        }
        throw err;
      }
    },
    onGoogleSignIn: async () => {
      await signIn("google");
    },
    onToggleSave: async (venueId) => {
      await toggleSaveMut({ venueId });
    },
    onUpsertTried: async (entry) => {
      await upsertTriedMut(entry);
    },
    onCreateList: async (list) => {
      await createListMut(list);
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
        description: item.description,
        hostName: item.hostName
      });
    },
    onToggleRsvp: async (meetupId, status) => {
      await toggleRsvpMut({ meetupKey: meetupId, status });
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
      <QueryErrorBoundary label="venues:listCommunityVenues">
        <CommunityVenuesProbe onChange={setLiveCommunityVenues} />
      </QueryErrorBoundary>
      <SydneyTableApp {...props} convex={bridge} />
    </>
  );
}

interface ConvexErrorBoundaryProps {
  fallbackProps: {
    initialVenues: Venue[];
    initialMeetups: MeetupItem[];
    initialSnapshots: SnapshotItem[];
    initialMatches: TableMatchProfile[];
    lastSyncedLabel: string;
  };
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
                Live cloud sync hit an interruption — showing cached offline Sydney Food Atlas mode.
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

export function SydneyTableShell(props: {
  initialVenues: Venue[];
  initialMeetups: MeetupItem[];
  initialSnapshots: SnapshotItem[];
  initialMatches: TableMatchProfile[];
  lastSyncedLabel: string;
}) {
  if (isConvexConfigured()) {
    return (
      <ConvexErrorBoundary fallbackProps={props}>
        <ConvexConnectedShell {...props} />
      </ConvexErrorBoundary>
    );
  }
  return <SydneyTableApp {...props} />;
}
