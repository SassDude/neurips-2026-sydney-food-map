"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type {
  LiveWaitSummary,
  MeetupItem,
  SnapshotItem,
  TableMatchProfile,
  TriedEntry,
  UserListItem,
  UserProfile,
  UserVenueReview,
  Venue,
  VenueInstagramReel,
  VenueIntentItem,
  VenueIntentType,
  VenueReviewStats,
  VenueTikTokVideo,
  VisitSource,
  WaitTier,
  WouldReturnChoice
} from "@/lib/types";
import { isConvexConfigured } from "./ConvexClientProvider";
import { SydneyTableApp } from "./SydneyTableApp";
import type {
  CityVoteSummary,
  CronRunSummary,
  TrendingDiscoveryItem
} from "./CityAndTrends";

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
  liveTrends: TrendingDiscoveryItem[];
  liveCronRuns: CronRunSummary[];
  liveCityVotes: CityVoteSummary;
  liveCommunityVenues: CommunityVenueRow[];
  liveReviewStats: Record<string, VenueReviewStats>;
  liveVenueReviews: { venueId: string | null; items: UserVenueReview[] };
  liveIntents: VenueIntentItem[];
  liveWaitByVenue: Record<string, LiveWaitSummary>;
  onSelectActiveVenue: (venueId: string | null) => void;
  onGenerateReviewPhotoUploadUrl: () => Promise<string>;
  onReportVenueWait: (venueId: string, waitTier: WaitTier) => Promise<void>;
  onSavePushSubscription: (sub: {
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgentLabel?: string;
  }) => Promise<void>;
  onRemovePushSubscription: (endpoint?: string) => Promise<void>;
  onRecordVenueIntent: (
    venueId: string,
    intentType: VenueIntentType
  ) => Promise<void>;
  onToggleVenueInList: (
    listId: string,
    venueId: string
  ) => Promise<{ added: boolean; venueIds: string[] }>;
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
    photoStorageId?: string;
    clearPhoto?: boolean;
    wouldReturn?: WouldReturnChoice;
    companions?: string[];
    dishes?: string[];
    waitTier?: WaitTier;
    logNewVisit?: boolean;
    visitSource?: VisitSource;
    gpsVerified?: boolean;
    distanceMeters?: number;
    convertedFromIntent?: VenueIntentType;
    switchedFromVenueId?: string;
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
  onPasswordAuth: (args: {
    email: string;
    password: string;
    displayName?: string;
    flow: "signIn" | "signUp";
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

function VenueReviewStatsProbe({
  onChange
}: {
  onChange: (stats: Record<string, VenueReviewStats>) => void;
}) {
  const data = useQuery(api.social.listVenueReviewStats);
  useEffect(() => {
    if (data !== undefined) {
      const map: Record<string, VenueReviewStats> = {};
      for (const row of data) {
        map[row.venueId] = {
          count: row.count,
          avgRating: row.avgRating,
          positiveCount: row.positiveCount,
          negativeCount: row.negativeCount,
          photoCount: row.photoCount,
          commentCount: row.commentCount
        };
      }
      onChange(map);
    }
  }, [data, onChange]);
  return null;
}

function VenueReviewsProbe({
  venueId,
  onChange
}: {
  venueId: string | null;
  onChange: (payload: {
    venueId: string | null;
    items: UserVenueReview[];
  }) => void;
}) {
  const data = useQuery(
    api.social.listVenueReviews,
    venueId ? { venueId } : "skip"
  );
  useEffect(() => {
    if (!venueId) {
      onChange({ venueId: null, items: [] });
      return;
    }
    if (data !== undefined) {
      onChange({
        venueId,
        items: data as UserVenueReview[]
      });
    }
  }, [venueId, data, onChange]);
  return null;
}

function VenueIntentsProbe({
  onChange
}: {
  onChange: (items: VenueIntentItem[]) => void;
}) {
  const data = useQuery(api.social.listMyIntents);
  useEffect(() => {
    if (data !== undefined) {
      onChange(data as VenueIntentItem[]);
    }
  }, [data, onChange]);
  return null;
}

function VenueWaitReportsProbe({
  onChange
}: {
  onChange: (byVenue: Record<string, LiveWaitSummary>) => void;
}) {
  const data = useQuery(api.social.listLiveVenueWaits);
  useEffect(() => {
    if (data !== undefined) {
      const map: Record<string, LiveWaitSummary> = {};
      for (const row of data) {
        map[row.venueId] = row as LiveWaitSummary;
      }
      onChange(map);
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
  const [activeVenueId, setActiveVenueId] = useState<string | null>(null);
  const [liveReviewStats, setLiveReviewStats] = useState<
    Record<string, VenueReviewStats>
  >({});
  const [liveVenueReviews, setLiveVenueReviews] = useState<{
    venueId: string | null;
    items: UserVenueReview[];
  }>({ venueId: null, items: [] });
  const [liveIntents, setLiveIntents] = useState<VenueIntentItem[]>([]);
  const [liveWaitByVenue, setLiveWaitByVenue] = useState<
    Record<string, LiveWaitSummary>
  >({});

  const handleSelectActiveVenue = useCallback((venueId: string | null) => {
    setActiveVenueId(venueId);
  }, []);

  const currentUser = useQuery(api.social.currentUser);
  const mySaved = useQuery(api.saved.listMine);
  const myTried = useQuery(api.social.listMyTried);
  const liveLists = useQuery(api.social.listCustomLists);
  const liveMeetupData = useQuery(api.meetups.listLive);
  const liveSnapshots = useQuery(api.social.listSnapshots);
  const liveDrops = useQuery(api.social.listTableDrops);
  const liveTrends = useQuery(api.venues.listTrendingDiscoveries, {
    city: "sydney"
  });
  const liveCronRuns = useQuery(api.venues.latestCronRuns);
  const liveCityVotes = useQuery(api.venues.listCityVotes);

  const toggleSaveMut = useMutation(api.saved.toggle);
  const upsertTriedMut = useMutation(api.social.upsertTried);
  const reportVenueWaitMut = useMutation(api.social.reportVenueWait);
  const savePushSubscriptionMut = useMutation(api.social.savePushSubscription);
  const removePushSubscriptionMut = useMutation(
    api.social.removePushSubscription
  );
  const generateUploadUrlMut = useMutation(
    api.social.generateReviewPhotoUploadUrl
  );
  const recordVenueIntentMut = useMutation(api.social.recordVenueIntent);
  const createListMut = useMutation(api.social.createUserList);
  const toggleVenueInListMut = useMutation(api.social.toggleVenueInList);
  const upvoteListMut = useMutation(api.social.toggleListUpvote);
  const createMeetupMut = useMutation(api.meetups.create);
  const toggleRsvpMut = useMutation(api.meetups.toggleRsvp);
  const addSnapshotMut = useMutation(api.social.addSnapshot);
  const joinDropMut = useMutation(api.social.joinTableDrop);
  const attachMediaMut = useMutation(api.social.attachVenueMedia);
  const submitClaimMut = useMutation(api.social.submitClaim);
  const voteNextCityMut = useMutation(api.venues.voteNextCity);
  const submitCommunityVenueMut = useMutation(api.venues.submitCommunityVenue);
  const revokeSessionMut = useMutation(api.social.revokeCurrentSession);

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
    liveTrends: (liveTrends as TrendingDiscoveryItem[] | undefined) ?? [],
    liveCronRuns: (liveCronRuns as CronRunSummary[] | undefined) ?? [],
    liveCityVotes: (liveCityVotes as CityVoteSummary | undefined) ?? {
      counts: {},
      nominations: {}
    },
    liveCommunityVenues,
    liveReviewStats,
    liveVenueReviews,
    liveIntents,
    liveWaitByVenue,
    onSelectActiveVenue: handleSelectActiveVenue,
    onReportVenueWait: async (venueId, waitTier) => {
      try {
        await reportVenueWaitMut({ venueId, waitTier });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("Server Error") ||
          msg.includes("Could not find public function")
        ) {
          return;
        }
        throw err;
      }
    },
    onSavePushSubscription: async (sub) => {
      try {
        await savePushSubscriptionMut(sub);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("Server Error") ||
          msg.includes("Could not find public function")
        ) {
          return;
        }
        throw err;
      }
    },
    onRemovePushSubscription: async (endpoint) => {
      try {
        await removePushSubscriptionMut({ endpoint });
      } catch {
        // Ignore missing mutation during staged backend rollouts
      }
    },
    onGenerateReviewPhotoUploadUrl: async () => {
      try {
        return await generateUploadUrlMut({});
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("Server Error") ||
          msg.includes("Could not find public function")
        ) {
          throw new Error(
            "Photo upload is temporarily unavailable while the backend syncs. Please try again in a few minutes."
          );
        }
        throw err;
      }
    },
    onRecordVenueIntent: async (venueId, intentType) => {
      try {
        await recordVenueIntentMut({ venueId, intentType });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("Server Error") ||
          msg.includes("Could not find public function")
        ) {
          return;
        }
        throw err;
      }
    },
    onToggleVenueInList: async (listId, venueId) => {
      try {
        return await toggleVenueInListMut({
          listId: listId as Id<"userLists">,
          venueId
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("Server Error") ||
          msg.includes("Could not find public function")
        ) {
          throw new Error(
            "List updates are temporarily unavailable while the backend syncs. Please try again in a few minutes."
          );
        }
        throw err;
      }
    },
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
      try {
        await upsertTriedMut({
          venueId: entry.venueId,
          rating: entry.rating,
          note: entry.note,
          ...(entry.photoStorageId
            ? { photoStorageId: entry.photoStorageId as Id<"_storage"> }
            : {}),
          ...(entry.clearPhoto ? { clearPhoto: true } : {}),
          ...(entry.wouldReturn !== undefined
            ? { wouldReturn: entry.wouldReturn }
            : {}),
          ...(entry.companions !== undefined
            ? { companions: entry.companions }
            : {}),
          ...(entry.dishes !== undefined ? { dishes: entry.dishes } : {}),
          ...(entry.waitTier !== undefined ? { waitTier: entry.waitTier } : {}),
          ...(entry.logNewVisit ? { logNewVisit: true } : {}),
          ...(entry.visitSource !== undefined
            ? { visitSource: entry.visitSource }
            : {}),
          ...(entry.gpsVerified !== undefined
            ? { gpsVerified: entry.gpsVerified }
            : {}),
          ...(entry.distanceMeters !== undefined
            ? { distanceMeters: entry.distanceMeters }
            : {}),
          ...(entry.convertedFromIntent !== undefined
            ? { convertedFromIntent: entry.convertedFromIntent }
            : {}),
          ...(entry.switchedFromVenueId !== undefined
            ? { switchedFromVenueId: entry.switchedFromVenueId }
            : {}),
          ...(entry.remove ? { remove: true } : {})
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("Server Error") ||
          msg.includes("Could not find public function")
        ) {
          throw new Error(
            "Review sync is temporarily unavailable while the backend syncs. Please try again in a few minutes."
          );
        }
        throw err;
      }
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
        vibeNote: m.vibeNote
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
    onPasswordAuth: async ({ email, password, displayName, flow }) => {
      await signIn("password", {
        email,
        password,
        name: displayName || "",
        flow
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
      <QueryErrorBoundary label="social:listVenueReviewStats">
        <VenueReviewStatsProbe onChange={setLiveReviewStats} />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="social:listVenueReviews">
        <VenueReviewsProbe
          venueId={activeVenueId}
          onChange={setLiveVenueReviews}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="social:listMyIntents">
        <VenueIntentsProbe onChange={setLiveIntents} />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="social:listLiveVenueWaits">
        <VenueWaitReportsProbe onChange={setLiveWaitByVenue} />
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
