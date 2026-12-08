import { z } from "zod";
import { getLiveAtlasSnapshot, jsonApiResponse, optionsApiResponse } from "@/lib/agent-live";
import {
  buildDiningKnowledgeGraph,
  queryKnowledgeGraph,
  type GraphNodeType
} from "@/lib/knowledge-graph";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_NODE_TYPES = new Set<GraphNodeType>([
  "person",
  "creator",
  "list",
  "venue",
  "place_type",
  "neighborhood"
]);

const GraphQuerySchema = z.object({
  city: z.enum(["sydney", "melbourne"]).default("sydney"),
  q: z.string().trim().max(120).optional(),
  preset: z
    .enum(["full", "my_web", "people_lists", "place_types", "taste_twins"])
    .default("full"),
  nodeType: z.string().trim().max(120).optional(),
  focus: z.string().trim().max(140).optional(),
  placeType: z.string().trim().max(80).optional(),
  person: z.string().trim().max(100).optional(),
  hops: z.coerce.number().int().min(1).max(2).default(1),
  limit: z.coerce.number().int().min(5).max(200).default(85)
});

export async function OPTIONS() {
  return optionsApiResponse();
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rl = checkRateLimit(`api-v1-graph:${clientIp}`, 120, 60_000);
  if (!rl.allowed) {
    return jsonApiResponse(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = GraphQuerySchema.safeParse(
    Object.fromEntries(searchParams.entries())
  );
  if (!parsed.success) {
    return jsonApiResponse(
      {
        error: "Invalid graph query parameters.",
        details: parsed.error.issues.map((i) => i.message)
      },
      { status: 400 }
    );
  }

  const params = parsed.data;
  const nodeTypes = params.nodeType
    ? params.nodeType
        .split(",")
        .map((s) => s.trim())
        .filter((s): s is GraphNodeType => VALID_NODE_TYPES.has(s as GraphNodeType))
    : undefined;

  const snapshot = await getLiveAtlasSnapshot();
  const cityVenues =
    params.city === "melbourne" ? snapshot.melbourneVenues : snapshot.venues;

  // Strictly public graph: no private viewer personal state
  const graph = buildDiningKnowledgeGraph({
    city: params.city,
    venues: cityVenues,
    lists: snapshot.publicLists,
    communityVisits: snapshot.communityVisits
  });

  const result = queryKnowledgeGraph(graph, {
    preset: params.preset,
    q: params.q,
    nodeTypes,
    focusNodeId: params.focus,
    placeType: params.placeType,
    personId: params.person,
    hops: params.hops === 2 ? 2 : 1,
    maxNodes: params.limit,
    maxEdges: Math.min(600, params.limit * 3)
  });

  return jsonApiResponse({
    meta: {
      city: params.city,
      preset: params.preset,
      lastSyncedLabel: snapshot.lastSyncedLabel,
      liveOverlay: snapshot.liveOverlay,
      totalMatchingNodes: result.totalMatchingNodes,
      returnedNodes: result.nodes.length,
      returnedEdges: result.edges.length,
      truncated: result.truncated
    },
    stats: graph.stats,
    placeTypes: graph.placeTypes,
    peopleSummaries: graph.peopleSummaries.slice(0, 40),
    nodes: result.nodes,
    edges: result.edges
  });
}
