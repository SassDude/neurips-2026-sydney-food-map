import type { CitySlug } from "./cities";
import { getSeedPublicList } from "./seed-lists";
import { readStreamTextBounded } from "./ssrf";
import type {
  ListAttachedVideo,
  ListCollaborator,
  ListCustomPlace,
  SpotVoteSummary
} from "./types";
import { normalizeConvexUrl } from "./url-safety";

export interface SharedPublicListSummary {
  id: string;
  city?: CitySlug;
  title: string;
  description: string;
  authorName: string;
  authorHandle: string;
  venueIds: string[];
  customPlaces: ListCustomPlace[];
  attachedVideos: ListAttachedVideo[];
  collaborative?: boolean;
  collaborators?: ListCollaborator[];
  spotVotes?: Record<string, SpotVoteSummary>;
  lastEditedByHandle?: string;
  lastEditedAtLabel?: string;
  exportCount: number;
  lastExportedAt?: number;
}

export async function resolvePublicListForShare(
  rawListId: string | undefined | null
): Promise<SharedPublicListSummary | null> {
  const clean = (rawListId || "").trim();
  if (!clean) return null;

  const seed = getSeedPublicList(clean);
  if (seed) {
    return {
      id: seed.id,
      city: seed.city,
      title: seed.title,
      description: seed.description,
      authorName: seed.authorName,
      authorHandle: seed.authorHandle,
      venueIds: [...seed.venueIds],
      customPlaces: [],
      attachedVideos: [],
      exportCount: 0
    };
  }

  if (!/^[a-z0-9]{10,48}$/i.test(clean)) {
    return null;
  }

  const convexUrl = normalizeConvexUrl(
    process.env.NEXT_PUBLIC_CONVEX_URL,
    process.env.NODE_ENV !== "production"
  );
  if (!convexUrl) return null;

  try {
    const resp = await fetch(`${convexUrl}/api/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: "social:getPublicListById",
        args: { listId: clean },
        format: "json"
      }),
      signal: AbortSignal.timeout(3000)
    });
    if (!resp.ok) return null;
    const text = await readStreamTextBounded(resp, 128_000);
    const json = JSON.parse(text) as {
      status?: string;
      value?: SharedPublicListSummary | null;
    };
    if (json.status === "success" && json.value && json.value.id) {
      return json.value;
    }
    return null;
  } catch {
    return null;
  }
}
