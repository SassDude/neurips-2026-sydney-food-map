import { ConvexHttpClient } from "convex/browser";
import { NextResponse } from "next/server";
import { api } from "../../convex/_generated/api";
import {
  mergeLiveOverlay,
  type LiveCommunityVenueRow,
  type LiveMeetupsPayload,
  type LiveVenueStatusRow
} from "./agent-query";
import type { MeetupItem, Venue } from "./types";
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
  meetups: MeetupItem[];
  lastSyncedLabel: string;
  liveOverlay: boolean;
}

const LIVE_CACHE_TTL_MS = 60_000;
const CONVEX_QUERY_TIMEOUT_MS = 2500;

let cachedSnapshot: { value: LiveAtlasSnapshot; expiresAt: number } | null =
  null;
let inflightSnapshot: Promise<LiveAtlasSnapshot> | null = null;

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

async function fetchLiveSnapshot(): Promise<LiveAtlasSnapshot> {
  const base = loadAtlasData();
  const convexUrl = normalizeConvexUrl(
    process.env.NEXT_PUBLIC_CONVEX_URL,
    process.env.NODE_ENV !== "production"
  );

  if (!convexUrl) {
    return {
      venues: base.venues,
      meetups: base.realEvents,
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
        client.query(api.meetups.listLive, {})
      ]),
      CONVEX_QUERY_TIMEOUT_MS
    );

    const statusesRes = results[0];
    const communityRes = results[1];
    const meetupsRes = results[2];

    const anySucceeded =
      statusesRes.status === "fulfilled" ||
      communityRes.status === "fulfilled" ||
      meetupsRes.status === "fulfilled";

    if (!anySucceeded) {
      return {
        venues: base.venues,
        meetups: base.realEvents,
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

    return {
      venues: merged.venues,
      meetups: merged.meetups,
      lastSyncedLabel: base.lastSyncedLabel,
      liveOverlay: true
    };
  } catch {
    return {
      venues: base.venues,
      meetups: base.realEvents,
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
