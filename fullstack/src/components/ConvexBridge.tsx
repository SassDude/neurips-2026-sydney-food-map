"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useConvex, useConvexAuth, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { CitySlug } from "@/lib/cities";
import {
  detachBrowserPushSubscription,
  performConvexSignOut
} from "@/lib/convex-signout";
import {
  getInitialSnapshots,
  getInitialTableMatches,
  loadMultiCityAtlasData,
  type CityAtlasBundle
} from "@/lib/venues-data";
import type {
  BusinessStatus,
  CommunityGraphVisit,
  ListAttachedVideo,
  ListCustomPlace,
  ListExportFormat,
  ListExportStat,
  LiveWaitSummary,
  MeetupItem,
  SavedBookingItem,
  OfferLoyaltyProgress,
  OfferQualifierType,
  OfferRewardType,
  OfferSpendMode,
  OfferSubscriptionPrefs,
  OwnerClaimSummary,
  OwnerVenueUpdate,
  SeatRsvpStatus,
  SnapshotItem,
  SocialLinks,
  SpotVoteChoice,
  TableMatchProfile,
  TableMatchState,
  TriedEntry,
  UserListItem,
  UserProfile,
  UserVenueReview,
  VenueInstagramReel,
  VenueIntentItem,
  VenueIntentType,
  VenueMediaAttachPayload,
  VenueOwnerOffer,
  VenueReviewSnippet,
  VenueReviewStats,
  VenueTikTokVideo,
  VenueYouTubeVideo,
  VisitSource,
  WaitTier,
  WouldReturnChoice,
  ConvexVenueMediaRecord
} from "@/lib/types";
import { isConvexConfigured } from "./ConvexClientProvider";
import { formatCommunityVenueError } from "@/lib/convex-errors";
import type { InteractionEventType } from "@/lib/telemetry";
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
  liveVenueMedia: ConvexVenueMediaRecord[];
  liveCommunityVisits: CommunityGraphVisit[];
  liveReviewStats: Record<string, VenueReviewStats>;
  liveVenueReviews: { venueId: string | null; items: UserVenueReview[] };
  liveIntents: VenueIntentItem[];
  liveBookings: SavedBookingItem[];
  bookingsLoaded: boolean;
  liveWaitByVenue: Record<string, LiveWaitSummary>;
  onSaveBooking: (booking: SavedBookingItem) => Promise<void>;
  onRemoveBooking: (bookingId: string) => Promise<void>;
  liveOffersByCity: Record<CitySlug, VenueOwnerOffer[]>;
  liveOwnerUpdatesByCity: Record<CitySlug, Record<string, OwnerVenueUpdate>>;
  myClaimsAndOffers: { claims: OwnerClaimSummary[]; offers: VenueOwnerOffer[] };
  myOfferSubscription: OfferSubscriptionPrefs | null;
  myOfferLoyaltyProgress: Record<string, OfferLoyaltyProgress>;
  onSelectActiveVenue: (venueId: string | null) => void;
  onGenerateReviewPhotoUploadUrl: () => Promise<string>;
  onReportVenueWait: (venueId: string, waitTier: WaitTier) => Promise<void>;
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
  onToggleSave: (
    venueId: string,
    meta?: { folder?: string; note?: string; sourceLink?: string }
  ) => Promise<void>;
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
    city?: CitySlug;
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
    city?: CitySlug;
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
    collaboratorId?: string;
    handle?: string;
  }) => Promise<{ removed: boolean }>;
  onAddSpotToList: (args: {
    listId: string;
    venueId?: string;
    customPlace?: ListCustomPlace;
    attachedVideo?: ListAttachedVideo;
  }) => Promise<{ added: boolean; spotCount: number }>;
  onVoteListSpot: (args: {
    listId: string;
    spotKey: string;
    vote: SpotVoteChoice | null;
    note?: string;
  }) => Promise<{ removed?: boolean; saved?: boolean; vote?: SpotVoteChoice }>;
  onUpvoteList: (listId: string) => Promise<void>;
  onCreateMeetup: (item: MeetupItem) => Promise<string | void>;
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
    payload:
      | VenueMediaAttachPayload
      | {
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
    rewardType?: OfferRewardType;
    discountPercent?: number;
    discountAmountAud?: number;
    freeItemName?: string;
    qualifierType?: OfferQualifierType;
    requiredMeals?: number;
    requiredSpendAud?: number;
    spendMode?: OfferSpendMode;
    venueNotes?: string;
    hoursOverride?: string;
    bookingUrlOverride?: string;
    instagramOverride?: string;
    offerRadiusKm?: number;
  }) => Promise<void>;
  onUpdateOwnerVenueDetails: (args: {
    claimId: string;
    venueNotes?: string;
    hoursOverride?: string;
    bookingUrlOverride?: string;
    instagramOverride?: string;
  }) => Promise<void>;
  onUpsertVenueOffer: (args: {
    claimId: string;
    offerId?: string;
    title: string;
    description?: string;
    couponCode: string;
    badgeLabel?: string;
    rewardType?: OfferRewardType;
    discountPercent?: number;
    discountAmountAud?: number;
    freeItemName?: string;
    qualifierType?: OfferQualifierType;
    requiredMeals?: number;
    requiredSpendAud?: number;
    spendMode?: OfferSpendMode;
    staffPinCode?: string;
    clearStaffPin?: boolean;
    radiusKm: number;
    targetMode: "nearby" | "all";
    active?: boolean;
    expiresInDays?: number;
  }) => Promise<{ offerId: string }>;
  onToggleVenueOfferActive: (args: {
    offerId: string;
    active: boolean;
  }) => Promise<void>;
  onDeleteVenueOffer: (offerId: string) => Promise<void>;
  onEstimateOfferReach: (args: {
    claimId: string;
    radiusKm: number;
    targetMode: "nearby" | "all";
  }) => Promise<{
    label: string;
    exactCount: number | null;
    hasPush: boolean;
    hasEmail: boolean;
  }>;
  onBroadcastVenueOffer: (offerId: string) => Promise<{
    scheduled: boolean;
    logId: string;
  }>;
  onRecordOfferClick: (offerId: string) => Promise<void>;
  onLogOfferProgress: (args: {
    offerId: string;
    mealsDelta?: number;
    spendAmountAud?: number;
    note?: string;
    staffPin?: string;
  }) => Promise<OfferLoyaltyProgress & { newlyUnlockedCount: number }>;
  onRedeemOfferReward: (args: {
    offerId: string;
    staffPin?: string;
  }) => Promise<{
    redeemed: boolean;
    redemptionPassCode: string;
    unlockedRewards: number;
    redeemedCount: number;
    redeemedAt: number;
  }>;
  onUpsertOfferSubscription: (args: {
    city: CitySlug;
    enabled: boolean;
    notifyMode: "nearby_only" | "all_city";
    radiusKm: number;
    channelPush: boolean;
    channelEmail: boolean;
    areaLabel?: string;
    coarseLat?: number;
    coarseLng?: number;
    clearLocation?: boolean;
  }) => Promise<void>;
  onPasswordAuth: (args: PasswordAuthArgs) => Promise<{ signingIn: boolean }>;
  onUpdateProfile: (updates: {
    displayName?: string;
    socials: SocialLinks;
  }) => Promise<void>;
  vapidPublicKey: string | null;
  pushEnabled: boolean;
  onSavePushSubscription: (sub: {
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string;
    userAgentLabel?: string;
  }) => Promise<void>;
  onRemovePushSubscription: (endpoint?: string) => Promise<void>;
  onLogInteraction?: (args: {
    eventType: InteractionEventType;
    targetId: string;
    label: string;
    city?: CitySlug;
  }) => Promise<void>;
  onSignOut: () => Promise<boolean>;
}

export interface ShellProps {
  datasetsByCity: Record<CitySlug, CityAtlasBundle>;
  initialCity?: CitySlug;
  initialNowMs?: number;
  initialSnapshotsByCity: Record<CitySlug, SnapshotItem[]>;
  initialMatches: TableMatchProfile[];
  lastSyncedLabel: string;
}

export interface SydneyTableShellProps {
  initialCity?: CitySlug;
  initialNowMs?: number;
  datasetsByCity?: Record<CitySlug, CityAtlasBundle>;
  initialSnapshotsByCity?: Record<CitySlug, SnapshotItem[]>;
  initialMatches?: TableMatchProfile[];
  lastSyncedLabel?: string;
}

export const DEFAULT_PROBE_RETRY_DELAYS_MS = [5_000, 15_000, 45_000] as const;
export const DEFAULT_PROBE_HEALTHY_RESET_MS = 30_000;

export interface QueryErrorBoundaryProps {
  label: string;
  onErrorReset?: () => void;
  retryDelaysMs?: readonly number[];
  healthyResetMs?: number;
  children: React.ReactNode;
}

interface QueryErrorBoundaryState {
  hasError: boolean;
  retryAttempt: number;
  mountKey: number;
}

export class QueryErrorBoundary extends React.Component<
  QueryErrorBoundaryProps,
  QueryErrorBoundaryState
> {
  state: QueryErrorBoundaryState = {
    hasError: false,
    retryAttempt: 0,
    mountKey: 0
  };
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private healthyTimer: ReturnType<typeof setTimeout> | null = null;
  private onlineHandler: (() => void) | null = null;

  static getDerivedStateFromError(): Partial<QueryErrorBoundaryState> {
    return { hasError: true };
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private clearHealthyTimer(): void {
    if (this.healthyTimer !== null) {
      clearTimeout(this.healthyTimer);
      this.healthyTimer = null;
    }
  }

  private detachOnlineListener(): void {
    if (typeof window !== "undefined" && this.onlineHandler !== null) {
      window.removeEventListener("online", this.onlineHandler);
      this.onlineHandler = null;
    }
  }

  private ensureOnlineListener(): void {
    if (typeof window !== "undefined" && this.onlineHandler === null) {
      this.onlineHandler = () => {
        if (!this.state.hasError) return;
        this.clearRetryTimer();
        this.detachOnlineListener();
        this.setState((prev) => ({
          hasError: false,
          retryAttempt: 0,
          mountKey: prev.mountKey + 1
        }));
      };
      window.addEventListener("online", this.onlineHandler);
    }
  }

  componentDidCatch(error: Error): void {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        `[wheresgood.food] Optional Convex query "${this.props.label}" unavailable; degrading gracefully:`,
        error?.message || error
      );
    }
    this.props.onErrorReset?.();
    const delays = this.props.retryDelaysMs ?? DEFAULT_PROBE_RETRY_DELAYS_MS;
    this.clearRetryTimer();
    this.clearHealthyTimer();
    this.ensureOnlineListener();
    const attempt = this.state.retryAttempt;
    if (attempt < delays.length) {
      const delayMs = delays[attempt];
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        this.detachOnlineListener();
        this.setState((prev) => ({
          hasError: false,
          retryAttempt: prev.retryAttempt + 1,
          mountKey: prev.mountKey + 1
        }));
      }, delayMs);
    }
  }

  componentDidUpdate(
    _prevProps: QueryErrorBoundaryProps,
    prevState: QueryErrorBoundaryState
  ): void {
    if (
      prevState.hasError &&
      !this.state.hasError &&
      this.state.retryAttempt > 0
    ) {
      this.clearHealthyTimer();
      const resetMs =
        this.props.healthyResetMs ?? DEFAULT_PROBE_HEALTHY_RESET_MS;
      this.healthyTimer = setTimeout(() => {
        this.healthyTimer = null;
        this.setState((prev) =>
          prev.hasError || prev.retryAttempt === 0
            ? null
            : { retryAttempt: 0 }
        );
      }, resetMs);
    }
  }

  componentWillUnmount(): void {
    this.clearRetryTimer();
    this.clearHealthyTimer();
    this.detachOnlineListener();
  }

  render() {
    if (this.state.hasError) return null;
    return (
      <React.Fragment key={this.state.mountKey}>
        {this.props.children}
      </React.Fragment>
    );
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

function CommunityGraphVisitsProbe({
  onChange
}: {
  onChange: (visits: CommunityGraphVisit[]) => void;
}) {
  const data = useQuery(api.social.listCommunityGraphVisits);
  useEffect(() => {
    if (data !== undefined) {
      onChange(data as CommunityGraphVisit[]);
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
  authenticated,
  onChange
}: {
  authenticated: boolean;
  onChange: (items: VenueIntentItem[]) => void;
}) {
  const data = useQuery(
    api.social.listMyIntents,
    authenticated ? {} : "skip"
  );
  useEffect(() => {
    if (!authenticated) {
      onChange([]);
      return;
    }
    if (data !== undefined) {
      onChange(data as VenueIntentItem[]);
    }
  }, [authenticated, data, onChange]);
  return null;
}

function MyBookingsProbe({
  authenticated,
  onChange
}: {
  authenticated: boolean;
  onChange: (items: SavedBookingItem[] | null) => void;
}) {
  const data = useQuery(
    api.saved.listMyBookings,
    authenticated ? {} : "skip"
  );
  useEffect(() => {
    if (!authenticated) {
      onChange(null);
      return;
    }
    if (data !== undefined) {
      onChange(data as SavedBookingItem[]);
    }
  }, [authenticated, data, onChange]);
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

function VenueMediaProbe({
  onChange
}: {
  onChange: (rows: ConvexVenueMediaRecord[]) => void;
}) {
  const data = useQuery(api.social.listAllVenueMedia);
  useEffect(() => {
    if (Array.isArray(data)) {
      onChange(data as ConvexVenueMediaRecord[]);
    }
  }, [data, onChange]);
  return null;
}

function PushConfigProbe({
  authenticated,
  onVapidChange,
  onStatusChange
}: {
  authenticated: boolean;
  onVapidChange: (key: string | null) => void;
  onStatusChange: (enabled: boolean) => void;
}) {
  const vapid = useQuery(api.push.vapidPublicKey);
  const status = useQuery(
    api.push.myPushStatus,
    authenticated ? {} : "skip"
  );
  useEffect(() => {
    if (vapid !== undefined) {
      onVapidChange(vapid.configured ? vapid.publicKey : null);
    }
  }, [vapid, onVapidChange]);
  useEffect(() => {
    if (!authenticated) {
      onStatusChange(false);
      return;
    }
    if (status !== undefined) {
      onStatusChange(Boolean(status.enabled));
    }
  }, [authenticated, status, onStatusChange]);
  return null;
}

function ActiveOffersProbe({
  city,
  onChange
}: {
  city: CitySlug;
  onChange: (payload: {
    offers: VenueOwnerOffer[];
    ownerVenueUpdates: Record<string, OwnerVenueUpdate>;
  }) => void;
}) {
  const data = useQuery(api.offers.listActiveOffersAndUpdates, { city });
  useEffect(() => {
    if (data !== undefined) {
      onChange(
        data as {
          offers: VenueOwnerOffer[];
          ownerVenueUpdates: Record<string, OwnerVenueUpdate>;
        }
      );
    }
  }, [data, onChange]);
  return null;
}

function MyClaimsAndOffersProbe({
  authenticated,
  onChange
}: {
  authenticated: boolean;
  onChange: (payload: {
    claims: OwnerClaimSummary[];
    offers: VenueOwnerOffer[];
  }) => void;
}) {
  const data = useQuery(
    api.offers.myClaimsAndOffers,
    authenticated ? {} : "skip"
  );
  useEffect(() => {
    if (!authenticated) {
      onChange({ claims: [], offers: [] });
      return;
    }
    if (data !== undefined) {
      onChange(
        data as {
          claims: OwnerClaimSummary[];
          offers: VenueOwnerOffer[];
        }
      );
    }
  }, [authenticated, data, onChange]);
  return null;
}

function MyOfferSubscriptionProbe({
  authenticated,
  onChange
}: {
  authenticated: boolean;
  onChange: (prefs: OfferSubscriptionPrefs | null) => void;
}) {
  const data = useQuery(
    api.offers.myOfferSubscription,
    authenticated ? {} : "skip"
  );
  useEffect(() => {
    if (!authenticated) {
      onChange(null);
      return;
    }
    if (data !== undefined) {
      onChange((data as OfferSubscriptionPrefs | null) ?? null);
    }
  }, [authenticated, data, onChange]);
  return null;
}

function MyOfferLoyaltyProbe({
  authenticated,
  onChange
}: {
  authenticated: boolean;
  onChange: (progress: Record<string, OfferLoyaltyProgress>) => void;
}) {
  const data = useQuery(
    api.offers.myOfferLoyaltyProgress,
    authenticated ? {} : "skip"
  );
  useEffect(() => {
    if (!authenticated) {
      onChange({});
      return;
    }
    if (data !== undefined) {
      onChange((data as Record<string, OfferLoyaltyProgress>) ?? {});
    }
  }, [authenticated, data, onChange]);
  return null;
}

function unwrapOfferError(err: unknown, fallback: string): Error {
  const parsed = formatCommunityVenueError(err);
  if (
    parsed.startsWith("Community spot submission is temporarily unavailable")
  ) {
    return new Error(
      "Shop offer features are temporarily syncing on the backend. Please try again shortly."
    );
  }
  return new Error(parsed || fallback);
}

function ConvexConnectedShell(props: ShellProps) {
  const convexClient = useConvex();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const { signIn, signOut } = useAuthActions();
  const [signingOut, setSigningOut] = useState(false);
  const [locallySignedOut, setLocallySignedOut] = useState(false);
  const signOutInFlightRef = useRef<Promise<boolean> | null>(null);
  const authEpochRef = useRef(0);
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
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
  const [liveVenueMedia, setLiveVenueMedia] = useState<ConvexVenueMediaRecord[]>(
    []
  );
  const [liveCommunityVisits, setLiveCommunityVisits] = useState<
    CommunityGraphVisit[]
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
  const [liveBookings, setLiveBookings] = useState<SavedBookingItem[] | null>(
    null
  );
  const [liveWaitByVenue, setLiveWaitByVenue] = useState<
    Record<string, LiveWaitSummary>
  >({});
  const [liveSydneyOffersBundle, setLiveSydneyOffersBundle] = useState<{
    offers: VenueOwnerOffer[];
    ownerVenueUpdates: Record<string, OwnerVenueUpdate>;
  }>({ offers: [], ownerVenueUpdates: {} });
  const [liveMelbourneOffersBundle, setLiveMelbourneOffersBundle] = useState<{
    offers: VenueOwnerOffer[];
    ownerVenueUpdates: Record<string, OwnerVenueUpdate>;
  }>({ offers: [], ownerVenueUpdates: {} });
  const [myClaimsAndOffers, setMyClaimsAndOffers] = useState<{
    claims: OwnerClaimSummary[];
    offers: VenueOwnerOffer[];
  }>({ claims: [], offers: [] });
  const [myOfferSubscription, setMyOfferSubscription] =
    useState<OfferSubscriptionPrefs | null>(null);
  const [myOfferLoyaltyProgress, setMyOfferLoyaltyProgress] = useState<
    Record<string, OfferLoyaltyProgress>
  >({});

  const handleSharedListResolved = useCallback((item: UserListItem | null) => {
    setResolvedSharedList(item);
  }, []);

  const handleSelectActiveVenue = useCallback((venueId: string | null) => {
    setActiveVenueId(venueId);
  }, []);

  const resetAuthProviders = useCallback(() => {
    setGoogleAuthEnabled(false);
  }, []);
  const resetSydneyCommunityVenues = useCallback(() => {
    setLiveSydneyCommunityVenues([]);
  }, []);
  const resetMelbourneCommunityVenues = useCallback(() => {
    setLiveMelbourneCommunityVenues([]);
  }, []);
  const resetLiveVenueStatuses = useCallback(() => {
    setLiveVenueStatuses([]);
  }, []);
  const resetLiveVenueIntegrations = useCallback(() => {
    setLiveVenueIntegrations({ integrations: [], reviews: [] });
  }, []);
  const resetLiveVenueMedia = useCallback(() => {
    setLiveVenueMedia([]);
  }, []);
  const resetCommunityGraphVisits = useCallback(() => {
    setLiveCommunityVisits([]);
  }, []);
  const resetPushConfig = useCallback(() => {
    setVapidPublicKey(null);
    setPushEnabled(false);
  }, []);
  const resetLiveReviewStats = useCallback(() => {
    setLiveReviewStats({});
  }, []);
  const resetLiveVenueReviews = useCallback(() => {
    setLiveVenueReviews({ venueId: null, items: [] });
  }, []);
  const resetLiveIntents = useCallback(() => {
    setLiveIntents([]);
  }, []);
  const resetLiveBookings = useCallback(() => {
    setLiveBookings(null);
  }, []);
  const resetLiveWaitByVenue = useCallback(() => {
    setLiveWaitByVenue({});
  }, []);
  const resetSydneyOffers = useCallback(() => {
    setLiveSydneyOffersBundle({ offers: [], ownerVenueUpdates: {} });
  }, []);
  const resetMelbourneOffers = useCallback(() => {
    setLiveMelbourneOffersBundle({ offers: [], ownerVenueUpdates: {} });
  }, []);
  const resetMyClaimsAndOffers = useCallback(() => {
    setMyClaimsAndOffers({ claims: [], offers: [] });
  }, []);
  const resetMyOfferSubscription = useCallback(() => {
    setMyOfferSubscription(null);
  }, []);
  const resetMyOfferLoyalty = useCallback(() => {
    setMyOfferLoyaltyProgress({});
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setLocallySignedOut(false);
    }
  }, [isAuthenticated]);

  const effectiveAuthenticated =
    isAuthenticated && !signingOut && !locallySignedOut;

  const currentUser = useQuery(
    api.social.currentUser,
    effectiveAuthenticated ? {} : "skip"
  );
  const mySaved = useQuery(
    api.saved.listMine,
    effectiveAuthenticated ? {} : "skip"
  );
  const myTried = useQuery(
    api.social.listMyTried,
    effectiveAuthenticated ? {} : "skip"
  );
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
  const upsertBookingMut = useMutation(api.saved.upsertMyBooking);
  const removeBookingMut = useMutation(api.saved.removeMyBooking);
  const upsertTriedMut = useMutation(api.social.upsertTried);
  const reportVenueWaitMut = useMutation(api.social.reportVenueWait);
  const generateUploadUrlMut = useMutation(
    api.social.generateReviewPhotoUploadUrl
  );
  const recordVenueIntentMut = useMutation(api.social.recordVenueIntent);
  const createListMut = useMutation(api.social.createUserList);
  const updateListMut = useMutation(api.social.updateUserList);
  const deleteListMut = useMutation(api.social.deleteUserList);
  const manageListCollabMut = useMutation(api.social.manageListCollaboration);
  const joinCollabListMut = useMutation(api.social.joinCollaborativeList);
  const removeListCollabMut = useMutation(api.social.removeListCollaborator);
  const addSpotToListMut = useMutation(api.social.addSpotToCollaborativeList);
  const voteListSpotMut = useMutation(api.social.voteListSpot);
  const toggleVenueInListMut = useMutation(api.social.toggleVenueInList);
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
  const updateOwnerVenueDetailsMut = useMutation(
    api.offers.updateOwnerVenueDetails
  );
  const upsertVenueOfferMut = useMutation(api.offers.upsertVenueOffer);
  const toggleVenueOfferActiveMut = useMutation(
    api.offers.toggleVenueOfferActive
  );
  const deleteVenueOfferMut = useMutation(api.offers.deleteVenueOffer);
  const broadcastVenueOfferMut = useMutation(api.offers.broadcastVenueOffer);
  const recordOfferClickMut = useMutation(api.offers.recordOfferClick);
  const upsertOfferSubscriptionMut = useMutation(
    api.offers.upsertOfferSubscription
  );
  const logOfferProgressMut = useMutation(api.offers.logOfferProgress);
  const redeemOfferRewardMut = useMutation(api.offers.redeemVenueOfferReward);
  const voteNextCityMut = useMutation(api.venues.voteNextCity);
  const submitCommunityVenueMut = useMutation(api.venues.submitCommunityVenue);
  const recordListExportMut = useMutation(api.social.recordListExport);
  const revokeSessionMut = useMutation(api.social.revokeCurrentSession);
  const savePushSubMut = useMutation(api.push.saveSubscription);
  const removePushSubMut = useMutation(api.push.removeSubscription);
  const logInteractionMut = useMutation(api.venues.logInteractionEvent);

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

  const sanitizedLiveLists: UserListItem[] = effectiveAuthenticated
    ? ((liveLists as UserListItem[] | undefined) ?? [])
    : ((liveLists as UserListItem[] | undefined) ?? [])
        .filter((l) => l.isPublic)
        .map((l) => ({ ...l, upvotedByMe: false }));

  const sanitizedLiveMeetups: MeetupItem[] = effectiveAuthenticated
    ? ((liveMeetupData?.meetups as MeetupItem[] | undefined) ?? [])
    : ((liveMeetupData?.meetups as MeetupItem[] | undefined) ?? []).map((m) => ({
        ...m,
        isHost: false,
        guestNote: undefined
      }));

  const sanitizedLiveDrops: TableMatchProfile[] = effectiveAuthenticated
    ? ((liveDrops as TableMatchProfile[] | undefined) ?? [])
    : ((liveDrops as TableMatchProfile[] | undefined) ?? []).map((d) => ({
        ...d,
        isMine: false
      }));

  const bridge: ConvexRuntimeBridge = {
    isLive: true,
    authResolved:
      !authLoading && (!effectiveAuthenticated || currentUser !== undefined),
    savedLoaded:
      !authLoading && (!effectiveAuthenticated || mySaved !== undefined),
    user: effectiveAuthenticated ? (currentUser ?? null) : null,
    googleAuthEnabled,
    savedIds: effectiveAuthenticated ? (mySaved ?? []) : [],
    triedEntries: effectiveAuthenticated
      ? ((myTried as TriedEntry[] | undefined) ?? [])
      : [],
    liveLists: sanitizedLiveLists,
    liveMeetups: sanitizedLiveMeetups,
    liveRsvpState: effectiveAuthenticated
      ? (liveMeetupData?.myRsvps ?? {})
      : {},
    liveRsvpCounts: liveMeetupData?.countsByKey ?? {},
    liveRsvpPendingKeys: liveMeetupData?.pendingKeys ?? [],
    liveSnapshots: (liveSnapshots as SnapshotItem[] | undefined) ?? [],
    liveTableDrops: sanitizedLiveDrops,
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
    liveVenueMedia,
    liveCommunityVisits,
    liveReviewStats,
    liveVenueReviews,
    liveIntents: effectiveAuthenticated ? liveIntents : [],
    liveBookings: effectiveAuthenticated ? (liveBookings ?? []) : [],
    bookingsLoaded:
      !authLoading && (!effectiveAuthenticated || liveBookings !== null),
    liveWaitByVenue,
    onSaveBooking: async (booking) => {
      try {
        await upsertBookingMut({
          bookingKey: booking.id,
          venueId: booking.venueId,
          venueName: booking.venueName,
          city: booking.city === "melbourne" ? "melbourne" : "sydney",
          neighborhood: booking.neighborhood || "Sydney",
          dateTimeLocal: booking.dateTimeLocal,
          guests: booking.guests,
          ...(booking.provider ? { provider: booking.provider } : {}),
          ...(booking.bookingUrl ? { bookingUrl: booking.bookingUrl } : {}),
          ...(booking.notes ? { notes: booking.notes } : {})
        });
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
    onRemoveBooking: async (bookingId) => {
      try {
        await removeBookingMut({ bookingKey: bookingId });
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
    liveOffersByCity: {
      sydney: liveSydneyOffersBundle.offers,
      melbourne: liveMelbourneOffersBundle.offers
    },
    liveOwnerUpdatesByCity: {
      sydney: liveSydneyOffersBundle.ownerVenueUpdates,
      melbourne: liveMelbourneOffersBundle.ownerVenueUpdates
    },
    myClaimsAndOffers: effectiveAuthenticated
      ? myClaimsAndOffers
      : { claims: [], offers: [] },
    myOfferSubscription: effectiveAuthenticated ? myOfferSubscription : null,
    myOfferLoyaltyProgress: effectiveAuthenticated
      ? myOfferLoyaltyProgress
      : {},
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
        throw new Error(formatCommunityVenueError(err));
      }
    },
    onGoogleSignIn: async () => {
      authEpochRef.current += 1;
      signOutInFlightRef.current = null;
      setSigningOut(false);
      const res = await signIn("google");
      if (res?.signingIn) {
        setLocallySignedOut(false);
      }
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
    onRemoveListCollaborator: async ({ listId, collaboratorId, handle }) => {
      return await removeListCollabMut({
        listId: listId as Id<"userLists">,
        ...(collaboratorId
          ? { collaboratorId: collaboratorId as Id<"listCollaborators"> }
          : {}),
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
    onVoteListSpot: async ({ listId, spotKey, vote, note }) => {
      return await voteListSpotMut({
        listId: listId as Id<"userLists">,
        spotKey,
        vote,
        ...(note ? { note } : {})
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
      const createdId = await createMeetupMut({
        city: item.city,
        conference: item.conference,
        hostXHandle: item.hostXHandle,
        tweetOptIn: item.tweetOptIn,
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
      return String(createdId);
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
        city: m.city,
        conference: m.conference,
        tweetOptIn: m.tweetOptIn,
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
      const tiktokItems: VenueTikTokVideo[] = [];
      if ("tiktok" in payload && payload.tiktok) {
        tiktokItems.push(payload.tiktok);
      }
      if ("tiktoks" in payload && Array.isArray(payload.tiktoks)) {
        tiktokItems.push(...payload.tiktoks);
      }
      for (const tt of tiktokItems) {
        try {
          await attachMediaMut({
            venueId,
            mediaType: "tiktok_video",
            externalId: tt.videoId,
            url: tt.url,
            embedUrl: tt.embedUrl,
            author: tt.author,
            caption: tt.caption,
            thumbnailUrl: tt.thumbnailUrl
          });
        } catch {
          // Non-fatal per-item media attach error
        }
      }

      const reelItems: VenueInstagramReel[] = [];
      if ("reel" in payload && payload.reel) {
        reelItems.push(payload.reel);
      }
      if ("reels" in payload && Array.isArray(payload.reels)) {
        reelItems.push(...payload.reels);
      }
      for (const r of reelItems) {
        try {
          await attachMediaMut({
            venueId,
            mediaType: r.kind === "post" ? "instagram_post" : "instagram_reel",
            externalId: r.shortcode,
            url: r.url,
            embedUrl: r.embedUrl,
            author: r.author,
            caption: r.caption
          });
        } catch {
          // Non-fatal per-item media attach error
        }
      }

      const ytItems: VenueYouTubeVideo[] = Array.isArray(payload.youtube)
        ? payload.youtube
        : payload.youtube
          ? [payload.youtube]
          : [];
      for (const yt of ytItems) {
        try {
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
        } catch {
          // Non-fatal per-item media attach error
        }
      }
    },
    onSubmitClaim: async (claim) => {
      try {
        await submitClaimMut(claim);
      } catch (err) {
        throw unwrapOfferError(err, "Could not submit claim right now.");
      }
    },
    onUpdateOwnerVenueDetails: async (args) => {
      try {
        await updateOwnerVenueDetailsMut({
          claimId: args.claimId as Id<"restaurantClaims">,
          venueNotes: args.venueNotes,
          hoursOverride: args.hoursOverride,
          bookingUrlOverride: args.bookingUrlOverride,
          instagramOverride: args.instagramOverride
        });
      } catch (err) {
        throw unwrapOfferError(err, "Could not update venue details.");
      }
    },
    onUpsertVenueOffer: async (args) => {
      try {
        return await upsertVenueOfferMut({
          claimId: args.claimId as Id<"restaurantClaims">,
          ...(args.offerId
            ? { offerId: args.offerId as Id<"venueOffers"> }
            : {}),
          title: args.title,
          description: args.description,
          couponCode: args.couponCode,
          badgeLabel: args.badgeLabel,
          rewardType: args.rewardType,
          discountPercent: args.discountPercent,
          discountAmountAud: args.discountAmountAud,
          freeItemName: args.freeItemName,
          qualifierType: args.qualifierType,
          requiredMeals: args.requiredMeals,
          requiredSpendAud: args.requiredSpendAud,
          spendMode: args.spendMode,
          staffPinCode: args.staffPinCode,
          clearStaffPin: args.clearStaffPin,
          radiusKm: args.radiusKm,
          targetMode: args.targetMode,
          active: args.active,
          expiresInDays: args.expiresInDays
        });
      } catch (err) {
        throw unwrapOfferError(err, "Could not save shop offer.");
      }
    },
    onToggleVenueOfferActive: async (args) => {
      try {
        await toggleVenueOfferActiveMut({
          offerId: args.offerId as Id<"venueOffers">,
          active: args.active
        });
      } catch (err) {
        throw unwrapOfferError(err, "Could not toggle offer status.");
      }
    },
    onDeleteVenueOffer: async (offerId) => {
      try {
        await deleteVenueOfferMut({ offerId: offerId as Id<"venueOffers"> });
      } catch (err) {
        throw unwrapOfferError(err, "Could not delete offer.");
      }
    },
    onEstimateOfferReach: async (args) => {
      try {
        return await convexClient.query(api.offers.estimateOfferReach, {
          claimId: args.claimId as Id<"restaurantClaims">,
          radiusKm: args.radiusKm,
          targetMode: args.targetMode
        });
      } catch {
        return {
          label: "Reach estimate unavailable while syncing",
          exactCount: null,
          hasPush: false,
          hasEmail: false
        };
      }
    },
    onBroadcastVenueOffer: async (offerId) => {
      try {
        const res = await broadcastVenueOfferMut({
          offerId: offerId as Id<"venueOffers">
        });
        return { scheduled: res.scheduled, logId: String(res.logId) };
      } catch (err) {
        throw unwrapOfferError(err, "Could not send offer alert right now.");
      }
    },
    onRecordOfferClick: async (offerId) => {
      try {
        await recordOfferClickMut({ offerId: offerId as Id<"venueOffers"> });
      } catch {
        // Non-fatal click metric
      }
    },
    onLogOfferProgress: async (args) => {
      try {
        return (await logOfferProgressMut({
          offerId: args.offerId as Id<"venueOffers">,
          mealsDelta: args.mealsDelta,
          spendAmountAud: args.spendAmountAud,
          note: args.note,
          staffPin: args.staffPin
        })) as OfferLoyaltyProgress & { newlyUnlockedCount: number };
      } catch (err) {
        throw unwrapOfferError(err, "Could not log visit toward offer.");
      }
    },
    onRedeemOfferReward: async (args) => {
      try {
        return await redeemOfferRewardMut({
          offerId: args.offerId as Id<"venueOffers">,
          staffPin: args.staffPin
        });
      } catch (err) {
        throw unwrapOfferError(err, "Could not redeem reward.");
      }
    },
    onUpsertOfferSubscription: async (args) => {
      try {
        await upsertOfferSubscriptionMut(args);
      } catch (err) {
        throw unwrapOfferError(err, "Could not save offer alert preferences.");
      }
    },
    onPasswordAuth: async (args) => {
      authEpochRef.current += 1;
      signOutInFlightRef.current = null;
      setSigningOut(false);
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
      const signingIn = Boolean(res?.signingIn);
      if (signingIn) {
        setLocallySignedOut(false);
      }
      return { signingIn };
    },
    onUpdateProfile: async ({ displayName, socials }) => {
      await updateProfileMut({
        displayName,
        socials
      });
    },
    vapidPublicKey,
    pushEnabled: effectiveAuthenticated ? pushEnabled : false,
    onSavePushSubscription: async (sub) => {
      const userAgent = sub.userAgent ?? sub.userAgentLabel;
      await savePushSubMut({
        endpoint: sub.endpoint,
        p256dh: sub.p256dh,
        auth: sub.auth,
        ...(userAgent ? { userAgent } : {})
      });
    },
    onRemovePushSubscription: async (endpoint) => {
      await removePushSubMut({ endpoint });
    },
    onLogInteraction: async ({ eventType, targetId, label, city }) => {
      try {
        await logInteractionMut({
          eventType,
          targetId,
          label,
          ...(city ? { city } : {})
        });
      } catch {
        // Non-fatal first-party telemetry failure
      }
    },
    onSignOut: async () => {
      if (signOutInFlightRef.current) {
        return await signOutInFlightRef.current;
      }
      const signOutEpoch = ++authEpochRef.current;
      setSigningOut(true);
      let task!: Promise<boolean>;
      task = (async () => {
        try {
          const result = await performConvexSignOut({
            beforeRevoke: () =>
              detachBrowserPushSubscription({
                removeServerSubscription: (endpoint) =>
                  removePushSubMut({ endpoint })
              }),
            revokeServerSession: () => revokeSessionMut({}),
            clientSignOut: () => signOut(),
            clearClientAuth: () => convexClient.clearAuth(),
            storageNamespace: convexClient.url,
            shouldSkipLocalCleanup: () => authEpochRef.current !== signOutEpoch
          });
          if (
            !result.localSignOutCompleted &&
            authEpochRef.current === signOutEpoch
          ) {
            setLocallySignedOut(true);
          }
          return result.revokedServer;
        } finally {
          if (authEpochRef.current === signOutEpoch) {
            setSigningOut(false);
          }
          if (signOutInFlightRef.current === task) {
            signOutInFlightRef.current = null;
          }
        }
      })();
      signOutInFlightRef.current = task;
      return await task;
    }
  };

  return (
    <>
      <QueryErrorBoundary
        label="social:authProviders"
        onErrorReset={resetAuthProviders}
      >
        <AuthProvidersProbe onChange={setGoogleAuthEnabled} />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="venues:listCommunityVenues:sydney"
        onErrorReset={resetSydneyCommunityVenues}
      >
        <CommunityVenuesProbe
          city="sydney"
          onChange={setLiveSydneyCommunityVenues}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="venues:listCommunityVenues:melbourne"
        onErrorReset={resetMelbourneCommunityVenues}
      >
        <CommunityVenuesProbe
          city="melbourne"
          onChange={setLiveMelbourneCommunityVenues}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="venues:listLiveStatuses"
        onErrorReset={resetLiveVenueStatuses}
      >
        <VenueStatusesProbe onChange={setLiveVenueStatuses} />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="venues:listVenueIntegrations"
        onErrorReset={resetLiveVenueIntegrations}
      >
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
      <QueryErrorBoundary
        label="social:listAllVenueMedia"
        onErrorReset={resetLiveVenueMedia}
      >
        <VenueMediaProbe onChange={setLiveVenueMedia} />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="social:listCommunityGraphVisits"
        onErrorReset={resetCommunityGraphVisits}
      >
        <CommunityGraphVisitsProbe onChange={setLiveCommunityVisits} />
      </QueryErrorBoundary>
      <QueryErrorBoundary label="push:config" onErrorReset={resetPushConfig}>
        <PushConfigProbe
          authenticated={effectiveAuthenticated}
          onVapidChange={setVapidPublicKey}
          onStatusChange={setPushEnabled}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="social:listVenueReviewStats"
        onErrorReset={resetLiveReviewStats}
      >
        <VenueReviewStatsProbe onChange={setLiveReviewStats} />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="social:listVenueReviews"
        onErrorReset={resetLiveVenueReviews}
      >
        <VenueReviewsProbe
          venueId={activeVenueId}
          onChange={setLiveVenueReviews}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="social:listMyIntents"
        onErrorReset={resetLiveIntents}
      >
        <VenueIntentsProbe
          authenticated={effectiveAuthenticated}
          onChange={setLiveIntents}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="saved:listMyBookings"
        onErrorReset={resetLiveBookings}
      >
        <MyBookingsProbe
          authenticated={effectiveAuthenticated}
          onChange={setLiveBookings}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="social:listLiveVenueWaits"
        onErrorReset={resetLiveWaitByVenue}
      >
        <VenueWaitReportsProbe onChange={setLiveWaitByVenue} />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="offers:listActiveOffersAndUpdates:sydney"
        onErrorReset={resetSydneyOffers}
      >
        <ActiveOffersProbe
          city="sydney"
          onChange={setLiveSydneyOffersBundle}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="offers:listActiveOffersAndUpdates:melbourne"
        onErrorReset={resetMelbourneOffers}
      >
        <ActiveOffersProbe
          city="melbourne"
          onChange={setLiveMelbourneOffersBundle}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="offers:myClaimsAndOffers"
        onErrorReset={resetMyClaimsAndOffers}
      >
        <MyClaimsAndOffersProbe
          authenticated={effectiveAuthenticated}
          onChange={setMyClaimsAndOffers}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="offers:myOfferSubscription"
        onErrorReset={resetMyOfferSubscription}
      >
        <MyOfferSubscriptionProbe
          authenticated={effectiveAuthenticated}
          onChange={setMyOfferSubscription}
        />
      </QueryErrorBoundary>
      <QueryErrorBoundary
        label="offers:myOfferLoyaltyProgress"
        onErrorReset={resetMyOfferLoyalty}
      >
        <MyOfferLoyaltyProbe
          authenticated={effectiveAuthenticated}
          onChange={setMyOfferLoyaltyProgress}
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
            <div className="bg-honey-soft border-b border-honey-border px-4 py-2 text-xs text-honey-ink flex items-center justify-between gap-3">
              <span>
                Live cloud sync hit an interruption — showing cached offline Food Atlas mode.
              </span>
              <button
                type="button"
                onClick={() => this.setState({ bannerDismissed: true })}
                className="min-h-[44px] sm:min-h-[32px] px-2 font-semibold underline shrink-0"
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

export function SydneyTableShell(props: SydneyTableShellProps) {
  const initialCity: CitySlug = props.initialCity ?? "sydney";
  const resolvedDatasets =
    props.datasetsByCity ?? loadMultiCityAtlasData().byCity;
  const resolvedProps: ShellProps = {
    initialCity,
    initialNowMs: props.initialNowMs,
    datasetsByCity: resolvedDatasets,
    initialSnapshotsByCity: props.initialSnapshotsByCity ?? {
      sydney: getInitialSnapshots(resolvedDatasets.sydney.venues, "sydney"),
      melbourne: getInitialSnapshots(
        resolvedDatasets.melbourne.venues,
        "melbourne"
      )
    },
    initialMatches: props.initialMatches ?? getInitialTableMatches(),
    lastSyncedLabel:
      props.lastSyncedLabel ?? resolvedDatasets[initialCity].lastSyncedLabel
  };

  if (isConvexConfigured()) {
    return (
      <ConvexErrorBoundary fallbackProps={resolvedProps}>
        <ConvexConnectedShell {...resolvedProps} />
      </ConvexErrorBoundary>
    );
  }
  return <SydneyTableApp {...resolvedProps} />;
}
