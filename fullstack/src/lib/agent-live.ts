import { ConvexHttpClient } from "convex/browser";
import { NextResponse } from "next/server";
import { api } from "../../convex/_generated/api";
import {
  mergeLiveOverlay,
  type LiveCommunityVenueRow,
  type LiveMeetupsPayload,
  type LiveVenueStatusRow,
  type PlaceRequestSummary,
  type PublicListInput,
  type TableDropSummary
} from "./agent-query";
import { SEED_PUBLIC_LISTS } from "./seed-lists";
import type { CommunityGraphVisit, MeetupItem, Venue } from "./types";
import { normalizeConvexUrl } from "./url-safety";
import { loadAtlasData } from "./venues-data";

export const AGENT_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id",
  "X-Content-Type-Options": "nosniff"
};

export interface LiveAtlasSnapshot {
  venues: Venue[];
  melbourneVenues: Venue[];
  meetups: MeetupItem[];
  publicLists: PublicListInput[];
  communityVisits: CommunityGraphVisit[];
  tableDrops: TableDropSummary[];
  placeRequests: PlaceRequestSummary[];
  lastSyncedLabel: string;
  liveOverlay: boolean;
}

const LIVE_CACHE_TTL_MS = 60_000;
const CONVEX_QUERY_TIMEOUT_MS = 2500;
export const PUBLIC_MEETUP_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const TABLE_MISS_REFRESH_COOLDOWN_MS = 5_000;

let cachedSnapshot: { value: LiveAtlasSnapshot; expiresAt: number } | null =
  null;
let inflightSnapshot: Promise<LiveAtlasSnapshot> | null = null;
let lastTableMissRefreshAt = 0;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  promise.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("Convex live overlay timed out"));
      }, timeoutMs);
    })
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

function mergePublicLists(liveLists: PublicListInput[] | undefined): PublicListInput[] {
  const seen = new Set<string>();
  const merged: PublicListInput[] = [];
  for (const item of [...(liveLists ?? []), ...SEED_PUBLIC_LISTS]) {
    if (!item || item.isPublic !== true || !item.id || seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
}

async function fetchLiveSnapshot(): Promise<LiveAtlasSnapshot> {
  const base = loadAtlasData("sydney");
  const melbBase = loadAtlasData("melbourne");
  const fallbackLists = mergePublicLists(undefined);
  const convexUrl = normalizeConvexUrl(
    process.env.NEXT_PUBLIC_CONVEX_URL,
    process.env.NODE_ENV !== "production"
  );

  if (!convexUrl) {
    return {
      venues: base.venues,
      melbourneVenues: melbBase.venues,
      meetups: base.realEvents,
      publicLists: fallbackLists,
      communityVisits: [],
      tableDrops: [],
      placeRequests: [],
      lastSyncedLabel: base.lastSyncedLabel,
      liveOverlay: false
    };
  }

  try {
    const client = new ConvexHttpClient(convexUrl);
    const results = await withTimeout(
      Promise.allSettled([
        client.query(api.venues.listLiveStatuses, {}),
        client.query(api.venues.listCommunityVenues, { city: "sydney" }),
        client.query(api.meetups.listLive, {}),
        client.query(api.social.listPublicLists, { limit: 80 }),
        client.query(api.venues.listCommunityVenues, { city: "melbourne" }),
        client.query(api.social.listTableDrops, {}),
        client.query(api.xBot.listPlaceRequestsPublic, {}),
        client.query(api.social.listCommunityGraphVisits, {})
      ]),
      CONVEX_QUERY_TIMEOUT_MS
    );

    const statusesRes = results[0];
    const communityRes = results[1];
    const meetupsRes = results[2];
    const publicListsRes = results[3];
    const melbCommunityRes = results[4];
    const tableDropsRes = results[5];
    const placeRequestsRes = results[6];
    const communityVisitsRes = results[7];

    const anySucceeded =
      statusesRes.status === "fulfilled" ||
      communityRes.status === "fulfilled" ||
      meetupsRes.status === "fulfilled" ||
      publicListsRes.status === "fulfilled" ||
      tableDropsRes.status === "fulfilled" ||
      placeRequestsRes.status === "fulfilled" ||
      communityVisitsRes.status === "fulfilled";

    if (!anySucceeded) {
      return {
        venues: base.venues,
        melbourneVenues: melbBase.venues,
        meetups: base.realEvents,
        publicLists: fallbackLists,
        communityVisits: [],
        tableDrops: [],
        placeRequests: [],
        lastSyncedLabel: base.lastSyncedLabel,
        liveOverlay: false
      };
    }

    const merged = mergeLiveOverlay(base, {
      statuses:
        statusesRes.status === "fulfilled"
          ? (statusesRes.value as LiveVenueStatusRow[])
          : undefined,
      communityVenues:
        communityRes.status === "fulfilled"
          ? (communityRes.value as LiveCommunityVenueRow[])
          : undefined,
      liveMeetups:
        meetupsRes.status === "fulfilled"
          ? (meetupsRes.value as unknown as LiveMeetupsPayload)
          : undefined
    });

    const melbMerged = mergeLiveOverlay(melbBase, {
      statuses:
        statusesRes.status === "fulfilled"
          ? (statusesRes.value as LiveVenueStatusRow[])
          : undefined,
      communityVenues:
        melbCommunityRes.status === "fulfilled"
          ? (melbCommunityRes.value as LiveCommunityVenueRow[])
          : undefined
    });

    const tableDrops: TableDropSummary[] =
      tableDropsRes.status === "fulfilled" && Array.isArray(tableDropsRes.value)
        ? (tableDropsRes.value as Array<Record<string, unknown>>).map((row) => ({
            id: String(row.id ?? ""),
            displayName: String(row.displayName ?? "Attendee"),
            handle: String(row.handle ?? "@member"),
            area: String(row.area ?? "Darling Harbour / ICC Sydney"),
            lookingFor: String(row.lookingFor ?? "Casual research chat"),
            preferredCuisines: Array.isArray(row.preferredCuisines)
              ? row.preferredCuisines.map((c) => String(c))
              : [],
            timeWindow: String(row.timeWindow ?? ""),
            groupSize: Number(row.groupSize ?? 4),
            budgetTier:
              row.budgetTier === "$" || row.budgetTier === "$$$"
                ? row.budgetTier
                : "$$",
            dietary: String(row.dietary ?? "None"),
            firstTableOptIn: Boolean(row.firstTableOptIn),
            vibeNote: String(row.vibeNote ?? ""),
            ...(typeof row.researchTrack === "string" && row.researchTrack
              ? { researchTrack: row.researchTrack }
              : {}),
            createdAt: Number(row.createdAt ?? 0)
          }))
        : [];

    const placeRequests: PlaceRequestSummary[] =
      placeRequestsRes.status === "fulfilled" &&
      Array.isArray(placeRequestsRes.value)
        ? (placeRequestsRes.value as PlaceRequestSummary[])
        : [];

    const communityVisits: CommunityGraphVisit[] =
      communityVisitsRes.status === "fulfilled" &&
      Array.isArray(communityVisitsRes.value)
        ? (communityVisitsRes.value as CommunityGraphVisit[])
        : [];

    return {
      venues: merged.venues,
      melbourneVenues: melbMerged.venues,
      meetups: merged.meetups,
      publicLists: mergePublicLists(
        publicListsRes.status === "fulfilled"
          ? (publicListsRes.value as PublicListInput[])
          : undefined
      ),
      communityVisits,
      tableDrops,
      placeRequests,
      lastSyncedLabel: base.lastSyncedLabel,
      liveOverlay: true
    };
  } catch {
    return {
      venues: base.venues,
      melbourneVenues: melbBase.venues,
      meetups: base.realEvents,
      publicLists: fallbackLists,
      communityVisits: [],
      tableDrops: [],
      placeRequests: [],
      lastSyncedLabel: base.lastSyncedLabel,
      liveOverlay: false
    };
  }
}

export async function getLiveAtlasSnapshot(): Promise<LiveAtlasSnapshot> {
  const now = Date.now();
  if (cachedSnapshot && now < cachedSnapshot.expiresAt) {
    return cachedSnapshot.value;
  }

  if (!inflightSnapshot) {
    inflightSnapshot = fetchLiveSnapshot()
      .then((snap) => {
        cachedSnapshot = {
          value: snap,
          expiresAt: Date.now() + LIVE_CACHE_TTL_MS
        };
        return snap;
      })
      .finally(() => {
        inflightSnapshot = null;
      });
  }

  return inflightSnapshot;
}

export async function resolvePublicMeetupById(
  rawTableId: string | null | undefined
): Promise<MeetupItem | null> {
  const id = typeof rawTableId === "string" ? rawTableId.trim() : "";
  if (!id || !PUBLIC_MEETUP_ID_RE.test(id)) {
    return null;
  }

  const now = Date.now();
  const hadWarmCache = Boolean(cachedSnapshot && now < cachedSnapshot.expiresAt);
  if (hadWarmCache && cachedSnapshot) {
    const cachedHit = cachedSnapshot.value.meetups.find((m) => m.id === id);
    if (cachedHit) {
      return cachedHit;
    }
  }

  const staticHit = loadAtlasData().realEvents.find((m) => m.id === id);
  if (staticHit) {
    return staticHit;
  }

  const snap = await getLiveAtlasSnapshot();
  const snapHit = snap.meetups.find((m) => m.id === id);
  if (snapHit) {
    return snapHit;
  }

  if (!hadWarmCache) {
    lastTableMissRefreshAt = Date.now();
    return null;
  }

  const convexUrl = normalizeConvexUrl(
    process.env.NEXT_PUBLIC_CONVEX_URL,
    process.env.NODE_ENV !== "production"
  );
  if (!convexUrl) {
    return null;
  }

  const refreshNow = Date.now();
  if (refreshNow - lastTableMissRefreshAt < TABLE_MISS_REFRESH_COOLDOWN_MS) {
    return null;
  }
  lastTableMissRefreshAt = refreshNow;

  const refreshed = await (inflightSnapshot ??
    (inflightSnapshot = fetchLiveSnapshot()
      .then((nextSnap) => {
        cachedSnapshot = {
          value: nextSnap,
          expiresAt: Date.now() + LIVE_CACHE_TTL_MS
        };
        return nextSnap;
      })
      .finally(() => {
        inflightSnapshot = null;
      })));

  return refreshed.meetups.find((m) => m.id === id) ?? null;
}

export function jsonApiResponse(
  body: unknown,
  init?: {
    status?: number;
    cacheControl?: string;
    headers?: Record<string, string>;
  }
): NextResponse {
  const status = init?.status ?? 200;
  const cacheControl =
    init?.cacheControl ??
    (status < 400
      ? "public, s-maxage=60, stale-while-revalidate=300"
      : "no-store");

  return NextResponse.json(body, {
    status,
    headers: {
      ...AGENT_CORS_HEADERS,
      "Cache-Control": cacheControl,
      ...(init?.headers ?? {})
    }
  });
}

export function optionsApiResponse(): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...AGENT_CORS_HEADERS,
      "Cache-Control": "no-store"
    }
  });
}
