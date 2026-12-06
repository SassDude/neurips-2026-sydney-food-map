"use client";

import React from "react";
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

export interface ConvexRuntimeBridge {
  isLive: boolean;
  user: UserProfile | null;
  savedIds: string[];
  triedEntries: TriedEntry[];
  liveLists: UserListItem[];
  liveMeetups: MeetupItem[];
  liveRsvpState: Record<string, "going" | "interested">;
  liveRsvpCounts: Record<string, { going: number; interested: number }>;
  liveSnapshots: SnapshotItem[];
  liveTableDrops: TableMatchProfile[];
  liveTableMatchStates: Record<string, TableMatchState>;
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
  onPasswordAuth: (args: {
    email: string;
    password: string;
    displayName?: string;
    flow: "signIn" | "signUp";
  }) => Promise<void>;
  onUpdateProfile: (updates: {
    displayName?: string;
    socials: SocialLinks;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
}

function ConvexConnectedShell(props: {
  initialVenues: Venue[];
  initialMeetups: MeetupItem[];
  initialSnapshots: SnapshotItem[];
  initialMatches: TableMatchProfile[];
  lastSyncedLabel: string;
}) {
  const { signIn, signOut } = useAuthActions();

  const currentUser = useQuery(api.social.currentUser);
  const mySaved = useQuery(api.saved.listMine);
  const myTried = useQuery(api.social.listMyTried);
  const liveLists = useQuery(api.social.listCustomLists);
  const liveMeetupData = useQuery(api.meetups.listLive);
  const liveSnapshots = useQuery(api.social.listSnapshots);
  const liveDrops = useQuery(api.social.listTableDrops);
  const liveMatchStatesRaw = useQuery(api.social.listTableMatchStates);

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
    user: currentUser ?? null,
    savedIds: mySaved ?? [],
    triedEntries: (myTried as TriedEntry[] | undefined) ?? [],
    liveLists: (liveLists as UserListItem[] | undefined) ?? [],
    liveMeetups: (liveMeetupData?.meetups as MeetupItem[] | undefined) ?? [],
    liveRsvpState: liveMeetupData?.myRsvps ?? {},
    liveRsvpCounts: liveMeetupData?.countsByKey ?? {},
    liveSnapshots: (liveSnapshots as SnapshotItem[] | undefined) ?? [],
    liveTableDrops: (liveDrops as TableMatchProfile[] | undefined) ?? [],
    liveTableMatchStates,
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
    onPasswordAuth: async ({ email, password, displayName, flow }) => {
      await signIn("password", {
        email,
        password,
        name: displayName || "",
        flow
      });
    },
    onUpdateProfile: async ({ displayName, socials }) => {
      await updateProfileMut({
        displayName,
        socials
      });
    },
    onSignOut: async () => {
      await signOut();
    }
  };

  return <SydneyTableApp {...props} convex={bridge} />;
}

export function SydneyTableShell(props: {
  initialVenues: Venue[];
  initialMeetups: MeetupItem[];
  initialSnapshots: SnapshotItem[];
  initialMatches: TableMatchProfile[];
  lastSyncedLabel: string;
}) {
  if (isConvexConfigured()) {
    return <ConvexConnectedShell {...props} />;
  }
  return <SydneyTableApp {...props} />;
}
