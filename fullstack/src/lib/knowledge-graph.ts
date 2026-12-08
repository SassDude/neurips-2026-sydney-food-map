import type { CitySlug } from "./cities";
import type { TasteProfile, TasteRecommendation } from "./taste";
import type {
  CommunityGraphVisit,
  TriedEntry,
  Venue
} from "./types";

export type GraphNodeType =
  | "person"
  | "creator"
  | "list"
  | "venue"
  | "place_type"
  | "neighborhood";

export type GraphEdgeType =
  | "visited"
  | "saved"
  | "recommended"
  | "curated_list"
  | "in_list"
  | "dined_with"
  | "has_type"
  | "in_neighborhood";

export type GraphLensPreset =
  | "full"
  | "my_web"
  | "people_lists"
  | "place_types"
  | "taste_twins";

export interface GraphListInput {
  id: string;
  city?: CitySlug;
  title: string;
  description?: string;
  authorName: string;
  authorHandle: string;
  venueIds: string[];
  isPublic?: boolean;
  isOwner?: boolean;
  canEdit?: boolean;
  isCollaborator?: boolean;
  upvotes?: number;
}

export interface KnowledgeGraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
  subtitle?: string;
  handle?: string;
  venueId?: string;
  listId?: string;
  placeType?: string;
  neighborhood?: string;
  rating?: number;
  weight: number;
  degree: number;
  tags: string[];
  isViewer?: boolean;
}

export interface KnowledgeGraphEdge {
  id: string;
  source: string;
  target: string;
  type: GraphEdgeType;
  label: string;
  weight: number;
  rating?: number;
  wouldReturn?: string;
}

export interface TasteTwinMatch {
  nodeId: string;
  nodeType: "person" | "creator";
  label: string;
  handle?: string;
  overlapPercent: number;
  sharedVenueIds: string[];
  sharedVenueNames: string[];
  uniqueRecommendedIds: string[];
}

export interface GraphRecommendation {
  venueId: string;
  venueName: string;
  neighborhood: string;
  placeType: string;
  score: number;
  pathLabel: string;
  viaNodeIds: string[];
  viaLabels: string[];
}

export interface PlaceTypeSummary {
  placeType: string;
  nodeId: string;
  venueCount: number;
  visitorCount: number;
  creatorCount: number;
  listCount: number;
  sampleVenues: Array<{ id: string; name: string; neighborhood: string }>;
  topCurators: string[];
}

export interface PersonGraphSummary {
  nodeId: string;
  nodeType: "person" | "creator";
  label: string;
  handle?: string;
  isViewer: boolean;
  visitedCount: number;
  savedCount: number;
  listsCount: number;
  recommendedCount: number;
  topPlaceTypes: string[];
  sampleVenues: Array<{ id: string; name: string }>;
}

export interface DiningKnowledgeGraph {
  city: CitySlug;
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
  nodeById: Record<string, KnowledgeGraphNode>;
  placeTypes: PlaceTypeSummary[];
  peopleSummaries: PersonGraphSummary[];
  tasteTwins: TasteTwinMatch[];
  graphRecommendations: GraphRecommendation[];
  stats: {
    peopleCount: number;
    creatorCount: number;
    listCount: number;
    venueCount: number;
    placeTypeCount: number;
    neighborhoodCount: number;
    edgeCount: number;
  };
}

export interface GraphQueryOptions {
  preset?: GraphLensPreset;
  q?: string;
  nodeTypes?: GraphNodeType[];
  edgeTypes?: GraphEdgeType[];
  focusNodeId?: string;
  hops?: 1 | 2;
  placeType?: string;
  personId?: string;
  maxNodes?: number;
  maxEdges?: number;
}

export interface GraphQueryResult {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
  totalMatchingNodes: number;
  truncated: boolean;
}

export interface PositionedGraphNode {
  node: KnowledgeGraphNode;
  x: number;
  y: number;
  radius: number;
}

export interface BuildKnowledgeGraphInput {
  city: CitySlug;
  venues: Venue[];
  lists: GraphListInput[];
  communityVisits?: CommunityGraphVisit[];
  viewer?: {
    name?: string;
    handle?: string;
    triedMap?: Record<string, TriedEntry>;
    savedIds?: Iterable<string>;
    tasteProfile?: TasteProfile;
    recommendations?: TasteRecommendation[];
  };
}

const CANONICAL_PLACE_TYPE_RULES: Array<[RegExp, string]> = [
  [/\b(?:ramen|udon|soba|tsukemen|noodle)\b/i, "Ramen & Noodles"],
  [/\b(?:bakery|bak|croissant|pastry|pastries|patisserie|bread|bagel|donut|doughnut)\b/i, "Bakery & Pastry"],
  [/\b(?:coffee|espresso|roaster|cafe|brunch|breakfast|matcha|tea house)\b/i, "Coffee & Brunch"],
  [/\b(?:izakaya|sushi|omakase|yakitori|katsu|sashimi|japanese)\b/i, "Japanese & Izakaya"],
  [/\b(?:pasta|trattoria|osteria|pizzeria|pizza|italian|gelato)\b/i, "Italian & Pasta"],
  [/\b(?:thai|malay|malaysian|indonesian|laksa|se asian|southeast asian|singaporean)\b/i, "Thai & SE Asian"],
  [/\b(?:dim sum|yum cha|dumpling|cantonese|sichuan|szechuan|chinese|hot pot|hotpot|congee)\b/i, "Chinese & Dumplings"],
  [/\b(?:wine bar|natural wine|bistro|french|brasserie|creperie|cocktail|aperitivo)\b/i, "Wine Bar & Bistro"],
  [/\b(?:fine dining|tasting menu|degustation|hatted)\b/i, "Fine Dining"],
  [/\b(?:steak|steakhouse|grill|churrasco|barbecue|bbq|smokehouse)\b/i, "Steakhouse & Grill"],
  [/\b(?:seafood|oyster|fish)\b/i, "Seafood"],
  [/\b(?:bar|pub|tavern|brewery|taproom|listening bar|speakeasy)\b/i, "Bars & Pubs"],
  [/\b(?:burger|sandwich|sando|deli|taco|mexican|cantina|fried chicken|fast casual)\b/i, "Burgers, Sandos & Casual"],
  [/\b(?:middle eastern|lebanese|turkish|persian|greek|mediterranean|falafel|shawarma)\b/i, "Middle Eastern & Med"],
  [/\b(?:korean|kbbq|pocha|bibimbap)\b/i, "Korean"],
  [/\b(?:vietnamese|pho|banh mi)\b/i, "Vietnamese"],
  [/\b(?:indian|sri lankan|nepalese|pakistani|south asian|curry|biryani)\b/i, "Indian & South Asian"],
  [/\b(?:gelato|ice cream|dessert|cake|sweet|bingsu)\b/i, "Dessert & Gelato"],
  [/\b(?:modern australian|mod oz|australian)\b/i, "Modern Australian"]
];

export function normalizePlaceType(cuisine: string): string {
  const clean = (cuisine || "").trim();
  if (!clean) return "Neighborhood Spot";
  for (const [pattern, label] of CANONICAL_PLACE_TYPE_RULES) {
    if (pattern.test(clean)) return label;
  }
  const primary = clean.split(/[·,/|]+/)[0]?.trim() || clean;
  return primary.slice(0, 42);
}

function slugifyId(raw: string): string {
  const s = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "item";
}

function normalizeHandleKey(raw: string | undefined, fallbackName: string): string {
  const handle = (raw || "").trim().replace(/^@+/, "").toLowerCase();
  if (handle && handle !== "member" && handle !== "guest" && handle !== "you") {
    return handle.replace(/[^a-z0-9._-]/g, "");
  }
  return `name-${slugifyId(fallbackName)}`;
}

function sanitizeLabel(raw: string | undefined, fallback: string, maxLen = 64): string {
  const cleaned = String(raw ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || fallback).slice(0, maxLen);
}

export function buildDiningKnowledgeGraph(
  input: BuildKnowledgeGraphInput
): DiningKnowledgeGraph {
  const { city, venues, lists, communityVisits = [], viewer } = input;
  const nodeMap = new Map<string, KnowledgeGraphNode>();
  const edgeMap = new Map<string, KnowledgeGraphEdge>();

  const physicalVenues = venues.filter(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  );
  const venueById = new Map<string, Venue>(
    physicalVenues.map((v) => [v.id, v])
  );

  const upsertNode = (
    node: Omit<KnowledgeGraphNode, "degree"> & { degree?: number }
  ): KnowledgeGraphNode => {
    const existing = nodeMap.get(node.id);
    if (!existing) {
      const created: KnowledgeGraphNode = {
        ...node,
        degree: node.degree ?? 0
      };
      nodeMap.set(node.id, created);
      return created;
    }
    existing.weight = Math.max(existing.weight, node.weight);
    if (!existing.subtitle && node.subtitle) existing.subtitle = node.subtitle;
    if (!existing.handle && node.handle) existing.handle = node.handle;
    if (!existing.placeType && node.placeType) existing.placeType = node.placeType;
    if (!existing.neighborhood && node.neighborhood) existing.neighborhood = node.neighborhood;
    if (node.rating !== undefined) {
      existing.rating = Math.max(existing.rating ?? 0, node.rating);
    }
    if (node.isViewer) existing.isViewer = true;
    const tagSet = new Set(existing.tags);
    for (const t of node.tags) tagSet.add(t);
    existing.tags = Array.from(tagSet).slice(0, 12);
    return existing;
  };

  const addEdge = (
    source: string,
    target: string,
    type: GraphEdgeType,
    label: string,
    weight = 1,
    extra?: { rating?: number; wouldReturn?: string }
  ) => {
    if (source === target) return;
    if (!nodeMap.has(source) || !nodeMap.has(target)) return;
    const key = `${source}|${type}|${target}`;
    const existing = edgeMap.get(key);
    if (!existing) {
      edgeMap.set(key, {
        id: key,
        source,
        target,
        type,
        label,
        weight,
        ...(extra?.rating !== undefined ? { rating: extra.rating } : {}),
        ...(extra?.wouldReturn ? { wouldReturn: extra.wouldReturn } : {})
      });
    } else {
      existing.weight = Math.max(existing.weight, weight);
      if (extra?.rating !== undefined) {
        existing.rating = Math.max(existing.rating ?? 0, extra.rating);
      }
      if (extra?.wouldReturn) existing.wouldReturn = extra.wouldReturn;
    }
  };

  // 1. Add all venues + place types + neighborhoods + creators + editorial guides
  for (const v of physicalVenues) {
    const placeType = normalizePlaceType(v.cuisine);
    const placeTypeId = `place_type:${slugifyId(placeType)}`;
    const neighborhoodLabel = sanitizeLabel(v.neighborhood, "CBD", 48);
    const neighborhoodId = `neighborhood:${slugifyId(neighborhoodLabel)}`;
    const venueNodeId = `venue:${v.id}`;

    upsertNode({
      id: venueNodeId,
      type: "venue",
      label: sanitizeLabel(v.name, v.id, 60),
      subtitle: `${placeType} · ${neighborhoodLabel}${v.price ? ` · ${v.price}` : ""}`,
      venueId: v.id,
      placeType,
      neighborhood: neighborhoodLabel,
      rating: v.google_rating,
      weight: Math.max(1, (v.citations || 1) + (v.hot_30d ? 2 : 0)),
      tags: [placeType, neighborhoodLabel, v.cuisine, v.tier, ...(v.dietary_tags || []).slice(0, 3)].filter(Boolean)
    });

    upsertNode({
      id: placeTypeId,
      type: "place_type",
      label: placeType,
      subtitle: "Place Type",
      placeType,
      weight: 2,
      tags: [placeType]
    });
    addEdge(venueNodeId, placeTypeId, "has_type", "is type", 1);

    upsertNode({
      id: neighborhoodId,
      type: "neighborhood",
      label: neighborhoodLabel,
      subtitle: "Suburb / Precinct",
      neighborhood: neighborhoodLabel,
      weight: 1.5,
      tags: [neighborhoodLabel]
    });
    addEdge(venueNodeId, neighborhoodId, "in_neighborhood", "located in", 0.8);

    for (const c of v.creators || []) {
      const handleRaw = (c.handle || "").trim();
      const handleClean = handleRaw.startsWith("@") ? handleRaw : `@${handleRaw}`;
      const creatorId = `creator:${slugifyId(handleRaw)}`;
      upsertNode({
        id: creatorId,
        type: "creator",
        label: handleClean,
        subtitle: `${c.platform === "tiktok" ? "TikTok" : c.platform === "instagram" ? "Instagram" : "X"} Creator`,
        handle: handleClean,
        weight: 2,
        tags: [c.platform, handleClean]
      });
      addEdge(creatorId, venueNodeId, "recommended", `picked (${c.platform})`, 1.4);
    }

    for (const ref of v.editorial_refs || []) {
      const outletLabel = sanitizeLabel(ref.outlet, ref.slug, 40);
      const outletId = `creator:editorial-${slugifyId(ref.slug || outletLabel)}`;
      upsertNode({
        id: outletId,
        type: "creator",
        label: outletLabel,
        subtitle: "Editorial Guide",
        handle: outletLabel,
        weight: 2.2,
        tags: ["editorial", outletLabel, ref.kind]
      });
      addEdge(outletId, venueNodeId, "recommended", ref.badge || "featured", 1.5);
    }
  }

  // 2. Viewer node ("person:you"), personal visits, saved list, companions & recs
  const viewerHandleNorm = viewer?.handle
    ? normalizeHandleKey(viewer.handle, viewer.name || "you")
    : "";
  const viewerNodeId = viewer ? "person:you" : "";

  if (viewer) {
    upsertNode({
      id: viewerNodeId,
      type: "person",
      label: sanitizeLabel(viewer.name, "You", 48),
      subtitle: "Your Dining Graph",
      handle: viewer.handle ? (viewer.handle.startsWith("@") ? viewer.handle : `@${viewer.handle}`) : "@you",
      weight: 5,
      isViewer: true,
      tags: ["you", ...(viewer.tasteProfile?.topCuisines ?? []).slice(0, 4)]
    });

    const savedList = Array.from(new Set(Array.from(viewer.savedIds ?? []))).filter(
      (id) => venueById.has(id)
    );
    if (savedList.length > 0) {
      const savedListId = "list:saved-places";
      upsertNode({
        id: savedListId,
        type: "list",
        label: "My Saved Places",
        subtitle: `${savedList.length} saved spots`,
        listId: "saved-want-to-try",
        weight: 3,
        isViewer: true,
        tags: ["saved", "personal list"]
      });
      addEdge(viewerNodeId, savedListId, "curated_list", "curates", 2);
      for (const vid of savedList) {
        addEdge(viewerNodeId, `venue:${vid}`, "saved", "saved", 1.2);
        addEdge(`venue:${vid}`, savedListId, "in_list", "saved in", 1);
      }
    }

    for (const [vid, entry] of Object.entries(viewer.triedMap ?? {})) {
      if (!venueById.has(vid)) continue;
      addEdge(
        viewerNodeId,
        `venue:${vid}`,
        "visited",
        `rated ${entry.rating}★${entry.visitSource === "google_import" ? " · Google" : ""}`,
        entry.rating >= 4 ? 2.5 : entry.rating <= 2 ? 0.8 : 1.5,
        { rating: entry.rating, wouldReturn: entry.wouldReturn }
      );
      for (const comp of entry.companions ?? []) {
        const cleanComp = sanitizeLabel(comp, "", 40);
        if (!cleanComp) continue;
        const crewId = `person:crew-${slugifyId(cleanComp)}`;
        upsertNode({
          id: crewId,
          type: "person",
          label: cleanComp,
          subtitle: "Dining Companion",
          weight: 1.8,
          tags: ["crew", "companion"]
        });
        addEdge(viewerNodeId, crewId, "dined_with", "dined with", 1.5);
        addEdge(crewId, `venue:${vid}`, "visited", `ate together (${entry.rating}★)`, 1.2, {
          rating: entry.rating
        });
      }
    }

    for (const rec of (viewer.recommendations ?? []).slice(0, 12)) {
      if (!venueById.has(rec.venue.id)) continue;
      addEdge(
        viewerNodeId,
        `venue:${rec.venue.id}`,
        "recommended",
        `For You ${rec.matchPercent}%`,
        1.6
      );
    }
  }

  // 3. Lists & List Curators
  for (const list of lists) {
    if (list.city && list.city !== city) continue;
    const validVenueIds = Array.from(new Set(list.venueIds)).filter((id) =>
      venueById.has(id)
    );
    if (validVenueIds.length === 0) continue;

    const listNodeId = `list:${list.id}`;
    const listTitle = sanitizeLabel(list.title, "Dining List", 64);
    const authorNorm = normalizeHandleKey(list.authorHandle, list.authorName);
    const isViewerCurated = Boolean(
      viewer &&
        (list.isOwner ||
          list.isCollaborator ||
          (viewerHandleNorm && authorNorm === viewerHandleNorm))
    );

    upsertNode({
      id: listNodeId,
      type: "list",
      label: listTitle,
      subtitle: `${validVenueIds.length} spots · by ${sanitizeLabel(list.authorHandle || list.authorName, "curator", 32)}`,
      listId: list.id,
      weight: 2 + Math.min(3, (list.upvotes ?? 0) * 0.25),
      isViewer: isViewerCurated,
      tags: ["list", list.isPublic === false ? "private" : "public"]
    });

    const curatorId = isViewerCurated ? viewerNodeId : `person:${authorNorm}`;
    if (!isViewerCurated) {
      upsertNode({
        id: curatorId,
        type: "person",
        label: sanitizeLabel(list.authorName, list.authorHandle || "Curator", 48),
        subtitle: "List Curator",
        handle: list.authorHandle ? (list.authorHandle.startsWith("@") ? list.authorHandle : `@${list.authorHandle}`) : undefined,
        weight: 2.2,
        tags: ["curator", "list creator"]
      });
    }
    addEdge(curatorId, listNodeId, "curated_list", "curated list", 1.8);

    for (const vid of validVenueIds) {
      addEdge(`venue:${vid}`, listNodeId, "in_list", "listed in", 1.1);
    }
  }

  // 4. Community public diner visits
  for (const visit of communityVisits) {
    if (!venueById.has(visit.venueId)) continue;
    const handleNorm = normalizeHandleKey(visit.authorHandle, visit.authorName);
    const isViewerVisit = Boolean(
      viewer && (visit.isMine || (viewerHandleNorm && handleNorm === viewerHandleNorm))
    );
    const personId = isViewerVisit ? viewerNodeId : `person:${handleNorm}`;

    if (!isViewerVisit) {
      const displayHandle = visit.authorHandle
        ? visit.authorHandle.startsWith("@")
          ? visit.authorHandle
          : `@${visit.authorHandle}`
        : undefined;
      upsertNode({
        id: personId,
        type: "person",
        label: sanitizeLabel(visit.authorName, displayHandle || "Diner", 48),
        subtitle: "Community Diner",
        handle: displayHandle,
        weight: 2.4,
        tags: ["community", ...(visit.dishes ?? []).slice(0, 3)]
      });
    }

    addEdge(
      personId,
      `venue:${visit.venueId}`,
      "visited",
      `visited · ${visit.rating}★`,
      visit.rating >= 4 ? 2.2 : 1.0,
      { rating: visit.rating, wouldReturn: visit.wouldReturn }
    );
  }

  // 5. Compute degree on every node
  const edges = Array.from(edgeMap.values());
  const degreeCounts = new Map<string, number>();
  for (const e of edges) {
    degreeCounts.set(e.source, (degreeCounts.get(e.source) ?? 0) + 1);
    degreeCounts.set(e.target, (degreeCounts.get(e.target) ?? 0) + 1);
  }
  const nodes = Array.from(nodeMap.values()).map((n) => ({
    ...n,
    degree: degreeCounts.get(n.id) ?? 0
  }));
  const nodeById: Record<string, KnowledgeGraphNode> = {};
  for (const n of nodes) nodeById[n.id] = n;

  // 6. Compute Place Types taxonomy summary
  const placeTypes = computePlaceTypeSummaries(nodes, edges, nodeById, venueById);

  // 7. Compute People & Curators summary
  const peopleSummaries = computePeopleSummaries(nodes, edges, nodeById, venueById);

  // 8. Compute Taste Twins & Graph-derived Recommendations (when viewer exists)
  const { tasteTwins, graphRecommendations } = computeTasteTwinsAndRecs(
    nodes,
    edges,
    nodeById,
    venueById,
    viewerNodeId
  );

  const stats = {
    peopleCount: nodes.filter((n) => n.type === "person").length,
    creatorCount: nodes.filter((n) => n.type === "creator").length,
    listCount: nodes.filter((n) => n.type === "list").length,
    venueCount: nodes.filter((n) => n.type === "venue").length,
    placeTypeCount: nodes.filter((n) => n.type === "place_type").length,
    neighborhoodCount: nodes.filter((n) => n.type === "neighborhood").length,
    edgeCount: edges.length
  };

  return {
    city,
    nodes,
    edges,
    nodeById,
    placeTypes,
    peopleSummaries,
    tasteTwins,
    graphRecommendations,
    stats
  };
}

function computePlaceTypeSummaries(
  nodes: KnowledgeGraphNode[],
  edges: KnowledgeGraphEdge[],
  nodeById: Record<string, KnowledgeGraphNode>,
  venueById: Map<string, Venue>
): PlaceTypeSummary[] {
  const venuesByType = new Map<string, Set<string>>();
  for (const e of edges) {
    if (e.type === "has_type" && e.source.startsWith("venue:")) {
      const vid = e.source.slice("venue:".length);
      const set = venuesByType.get(e.target) ?? new Set<string>();
      set.add(vid);
      venuesByType.set(e.target, set);
    }
  }

  const summaries: PlaceTypeSummary[] = [];
  for (const n of nodes) {
    if (n.type !== "place_type") continue;
    const vidSet = venuesByType.get(n.id) ?? new Set<string>();
    const visitors = new Set<string>();
    const creators = new Set<string>();
    const lists = new Set<string>();
    const curatorCounts = new Map<string, number>();

    for (const e of edges) {
      if (e.target.startsWith("venue:")) {
        const vid = e.target.slice("venue:".length);
        if (!vidSet.has(vid)) continue;
        const src = nodeById[e.source];
        if (!src) continue;
        if (src.type === "person" && e.type === "visited") visitors.add(src.id);
        if (src.type === "creator") {
          creators.add(src.id);
          curatorCounts.set(src.label, (curatorCounts.get(src.label) ?? 0) + 1);
        }
      } else if (e.type === "in_list" && e.source.startsWith("venue:")) {
        const vid = e.source.slice("venue:".length);
        if (vidSet.has(vid)) lists.add(e.target);
      }
    }

    const sortedVenues = Array.from(vidSet)
      .map((vid) => venueById.get(vid))
      .filter((v): v is Venue => Boolean(v))
      .sort((a, b) => (b.citations || 0) - (a.citations || 0))
      .slice(0, 6)
      .map((v) => ({ id: v.id, name: v.name, neighborhood: v.neighborhood }));

    const topCurators = Array.from(curatorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([lbl]) => lbl);

    summaries.push({
      placeType: n.label,
      nodeId: n.id,
      venueCount: vidSet.size,
      visitorCount: visitors.size,
      creatorCount: creators.size,
      listCount: lists.size,
      sampleVenues: sortedVenues,
      topCurators
    });
  }

  summaries.sort((a, b) => b.venueCount - a.venueCount || a.placeType.localeCompare(b.placeType));
  return summaries;
}

function computePeopleSummaries(
  nodes: KnowledgeGraphNode[],
  edges: KnowledgeGraphEdge[],
  nodeById: Record<string, KnowledgeGraphNode>,
  venueById: Map<string, Venue>
): PersonGraphSummary[] {
  const summaries: PersonGraphSummary[] = [];

  for (const n of nodes) {
    if (n.type !== "person" && n.type !== "creator") continue;
    const visitedVids = new Set<string>();
    const savedVids = new Set<string>();
    const listIds = new Set<string>();
    const recVids = new Set<string>();
    const typeCounts = new Map<string, number>();

    const recordVenueType = (vid: string) => {
      const v = venueById.get(vid);
      if (!v) return;
      const pt = normalizePlaceType(v.cuisine);
      typeCounts.set(pt, (typeCounts.get(pt) ?? 0) + 1);
    };

    for (const e of edges) {
      if (e.source !== n.id) continue;
      if (e.target.startsWith("venue:")) {
        const vid = e.target.slice("venue:".length);
        if (e.type === "visited") visitedVids.add(vid);
        else if (e.type === "saved") savedVids.add(vid);
        else if (e.type === "recommended") recVids.add(vid);
        recordVenueType(vid);
      } else if (e.type === "curated_list" && e.target.startsWith("list:")) {
        listIds.add(e.target);
      }
    }

    // Venues inside lists curated by this person also shape their taste profile
    for (const e of edges) {
      if (e.type === "in_list" && listIds.has(e.target) && e.source.startsWith("venue:")) {
        recordVenueType(e.source.slice("venue:".length));
      }
    }

    const combinedVids = Array.from(new Set([...visitedVids, ...savedVids, ...recVids]));
    const sampleVenues = combinedVids
      .map((vid) => nodeById[`venue:${vid}`])
      .filter((vn): vn is KnowledgeGraphNode => Boolean(vn))
      .slice(0, 5)
      .map((vn) => ({ id: vn.venueId || vn.id, name: vn.label }));

    const topPlaceTypes = Array.from(typeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([pt]) => pt);

    summaries.push({
      nodeId: n.id,
      nodeType: n.type,
      label: n.label,
      handle: n.handle,
      isViewer: Boolean(n.isViewer),
      visitedCount: visitedVids.size,
      savedCount: savedVids.size,
      listsCount: listIds.size,
      recommendedCount: recVids.size,
      topPlaceTypes,
      sampleVenues
    });
  }

  summaries.sort((a, b) => {
    if (a.isViewer !== b.isViewer) return a.isViewer ? -1 : 1;
    const scoreA = a.visitedCount * 3 + a.listsCount * 3 + a.recommendedCount * 2 + a.savedCount;
    const scoreB = b.visitedCount * 3 + b.listsCount * 3 + b.recommendedCount * 2 + b.savedCount;
    return scoreB - scoreA || a.label.localeCompare(b.label);
  });

  return summaries;
}

function computeTasteTwinsAndRecs(
  nodes: KnowledgeGraphNode[],
  edges: KnowledgeGraphEdge[],
  nodeById: Record<string, KnowledgeGraphNode>,
  venueById: Map<string, Venue>,
  viewerNodeId: string
): {
  tasteTwins: TasteTwinMatch[];
  graphRecommendations: GraphRecommendation[];
} {
  if (!viewerNodeId || !nodeById[viewerNodeId]) {
    return { tasteTwins: [], graphRecommendations: [] };
  }

  // Gather viewer's positive/visited/saved venue set + negative exclusion set
  const viewerPositive = new Set<string>();
  const viewerAllTouched = new Set<string>();
  for (const e of edges) {
    if (e.source === viewerNodeId && e.target.startsWith("venue:")) {
      const vid = e.target.slice("venue:".length);
      if (e.type === "visited" || e.type === "saved") {
        viewerAllTouched.add(vid);
        if (e.type === "saved" || (e.rating ?? 4) >= 3) {
          viewerPositive.add(vid);
        }
      }
    }
  }

  // Also map each list's venues to list curator
  const listVenues = new Map<string, Set<string>>();
  const curatorLists = new Map<string, Set<string>>();
  for (const e of edges) {
    if (e.type === "in_list" && e.source.startsWith("venue:")) {
      const s = listVenues.get(e.target) ?? new Set<string>();
      s.add(e.source.slice("venue:".length));
      listVenues.set(e.target, s);
    }
    if (e.type === "curated_list") {
      const s = curatorLists.get(e.source) ?? new Set<string>();
      s.add(e.target);
      curatorLists.set(e.source, s);
    }
  }

  const personPositive = new Map<string, Set<string>>();
  for (const n of nodes) {
    if ((n.type !== "person" && n.type !== "creator") || n.id === viewerNodeId) continue;
    const set = new Set<string>();
    for (const e of edges) {
      if (e.source === n.id && e.target.startsWith("venue:")) {
        if (e.type === "visited" || e.type === "recommended" || e.type === "saved") {
          if (e.rating === undefined || e.rating >= 3) {
            set.add(e.target.slice("venue:".length));
          }
        }
      }
    }
    for (const lid of curatorLists.get(n.id) ?? []) {
      for (const vid of listVenues.get(lid) ?? []) {
        set.add(vid);
      }
    }
    if (set.size > 0) personPositive.set(n.id, set);
  }

  const tasteTwins: TasteTwinMatch[] = [];
  if (viewerPositive.size > 0) {
    for (const [peerId, peerSet] of personPositive.entries()) {
      const shared: string[] = [];
      const uniqueRecs: string[] = [];
      for (const vid of peerSet) {
        if (viewerPositive.has(vid)) shared.push(vid);
        else if (!viewerAllTouched.has(vid)) uniqueRecs.push(vid);
      }
      if (shared.length === 0) continue;
      const unionSize = viewerPositive.size + peerSet.size - shared.length;
      const jaccard = unionSize > 0 ? shared.length / unionSize : 0;
      const coverage = shared.length / Math.min(viewerPositive.size, Math.max(1, peerSet.size));
      const overlapPercent = Math.min(99, Math.max(12, Math.round((jaccard * 0.55 + coverage * 0.45) * 100)));
      const peerNode = nodeById[peerId];
      if (!peerNode) continue;

      tasteTwins.push({
        nodeId: peerId,
        nodeType: peerNode.type === "creator" ? "creator" : "person",
        label: peerNode.label,
        handle: peerNode.handle,
        overlapPercent,
        sharedVenueIds: shared.slice(0, 6),
        sharedVenueNames: shared
          .slice(0, 6)
          .map((vid) => venueById.get(vid)?.name || vid),
        uniqueRecommendedIds: uniqueRecs.slice(0, 8)
      });
    }
  }

  tasteTwins.sort(
    (a, b) =>
      b.overlapPercent - a.overlapPercent ||
      b.sharedVenueIds.length - a.sharedVenueIds.length
  );

  // Build explainable graph recommendations from Taste Twins
  const recAccumulator = new Map<
    string,
    {
      score: number;
      viaNodeIds: string[];
      viaLabels: string[];
      bestTwinLabel: string;
      sharedAnchorName: string;
    }
  >();

  for (const twin of tasteTwins.slice(0, 12)) {
    const anchor = twin.sharedVenueNames[0] || "";
    for (const candVid of twin.uniqueRecommendedIds) {
      const prev = recAccumulator.get(candVid) ?? {
        score: 0,
        viaNodeIds: [],
        viaLabels: [],
        bestTwinLabel: twin.label,
        sharedAnchorName: anchor
      };
      prev.score += twin.overlapPercent;
      if (!prev.viaNodeIds.includes(twin.nodeId)) {
        prev.viaNodeIds.push(twin.nodeId);
        prev.viaLabels.push(twin.label);
      }
      recAccumulator.set(candVid, prev);
    }
  }

  const graphRecommendations: GraphRecommendation[] = [];
  for (const [vid, info] of recAccumulator.entries()) {
    const v = venueById.get(vid);
    if (!v) continue;
    const placeType = normalizePlaceType(v.cuisine);
    const pathLabel = info.sharedAnchorName
      ? `You → ${info.sharedAnchorName} ← ${info.bestTwinLabel} → ${v.name}`
      : `${info.bestTwinLabel} → ${v.name}`;
    graphRecommendations.push({
      venueId: vid,
      venueName: v.name,
      neighborhood: v.neighborhood,
      placeType,
      score: Math.round(info.score),
      pathLabel,
      viaNodeIds: info.viaNodeIds.slice(0, 3),
      viaLabels: info.viaLabels.slice(0, 3)
    });
  }

  graphRecommendations.sort((a, b) => b.score - a.score || a.venueName.localeCompare(b.venueName));
  return {
    tasteTwins: tasteTwins.slice(0, 12),
    graphRecommendations: graphRecommendations.slice(0, 15)
  };
}

export function queryKnowledgeGraph(
  graph: DiningKnowledgeGraph,
  opts: GraphQueryOptions = {}
): GraphQueryResult {
  const maxNodes = Math.max(5, Math.min(250, opts.maxNodes ?? 85));
  const maxEdges = Math.max(5, Math.min(650, opts.maxEdges ?? 240));
  const preset: GraphLensPreset = opts.preset ?? "full";
  const hops: 1 | 2 = opts.hops === 2 ? 2 : 1;

  const allowedNodeTypes = new Set<GraphNodeType>(
    opts.nodeTypes && opts.nodeTypes.length > 0
      ? opts.nodeTypes
      : preset === "people_lists"
        ? ["person", "creator", "list", "venue"]
        : preset === "place_types"
          ? ["place_type", "venue", "creator", "person", "neighborhood"]
          : preset === "taste_twins"
            ? ["person", "creator", "venue", "place_type"]
            : ["person", "creator", "list", "venue", "place_type", "neighborhood"]
  );

  const allowedEdgeTypes = opts.edgeTypes ? new Set<GraphEdgeType>(opts.edgeTypes) : null;

  const usableEdges = graph.edges.filter((e) => {
    if (allowedEdgeTypes && !allowedEdgeTypes.has(e.type)) return false;
    const s = graph.nodeById[e.source];
    const t = graph.nodeById[e.target];
    return Boolean(s && t && allowedNodeTypes.has(s.type) && allowedNodeTypes.has(t.type));
  });

  // Build adjacency map on allowed subgraph
  const adj = new Map<string, Set<string>>();
  for (const e of usableEdges) {
    const as = adj.get(e.source) ?? new Set<string>();
    as.add(e.target);
    adj.set(e.source, as);
    const at = adj.get(e.target) ?? new Set<string>();
    at.add(e.source);
    adj.set(e.target, at);
  }

  let candidateIds = new Set<string>();

  const seedFromCenter = (seeds: string[], numHops: 1 | 2) => {
    const frontier = new Set<string>(seeds.filter((id) => graph.nodeById[id]));
    const visited = new Set<string>(frontier);
    let current = frontier;
    for (let step = 0; step < numHops; step += 1) {
      const next = new Set<string>();
      for (const nid of current) {
        for (const nbr of adj.get(nid) ?? []) {
          if (!visited.has(nbr)) {
            visited.add(nbr);
            next.add(nbr);
          }
        }
      }
      current = next;
    }
    return visited;
  };

  if (opts.focusNodeId && graph.nodeById[opts.focusNodeId]) {
    candidateIds = seedFromCenter([opts.focusNodeId], hops);
  } else if (opts.personId && graph.nodeById[opts.personId]) {
    candidateIds = seedFromCenter([opts.personId], hops);
  } else if (opts.placeType) {
    const ptNode = graph.nodes.find(
      (n) =>
        n.type === "place_type" &&
        (n.id === opts.placeType ||
          n.label.toLowerCase() === opts.placeType?.trim().toLowerCase())
    );
    candidateIds = ptNode ? seedFromCenter([ptNode.id], 2) : new Set();
  } else if (preset === "my_web" && graph.nodeById["person:you"]) {
    const myWeb = seedFromCenter(["person:you"], 2);
    candidateIds = myWeb.size > 1 ? myWeb : new Set(graph.nodes.filter((n) => allowedNodeTypes.has(n.type)).map((n) => n.id));
  } else if (preset === "taste_twins" && graph.nodeById["person:you"]) {
    const seeds = new Set<string>(["person:you"]);
    for (const twin of graph.tasteTwins.slice(0, 6)) {
      seeds.add(twin.nodeId);
      for (const vid of twin.sharedVenueIds) seeds.add(`venue:${vid}`);
    }
    for (const rec of graph.graphRecommendations.slice(0, 8)) {
      seeds.add(`venue:${rec.venueId}`);
    }
    if (seeds.size <= 1) {
      // No taste overlap yet — surface top people/creators & top venues
      for (const p of graph.peopleSummaries.slice(0, 6)) seeds.add(p.nodeId);
      for (const n of graph.nodes.filter((x) => x.type === "venue").slice(0, 12)) seeds.add(n.id);
    }
    candidateIds = seeds;
  } else {
    for (const n of graph.nodes) {
      if (allowedNodeTypes.has(n.type)) candidateIds.add(n.id);
    }
  }

  // Apply search query tokens across candidate subgraph (and retain 1-hop context neighbors)
  const queryTokens = (opts.q || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (queryTokens.length > 0) {
    const matchedSeeds: string[] = [];
    for (const nid of candidateIds) {
      const n = graph.nodeById[nid];
      if (!n) continue;
      const hay = [n.label, n.subtitle ?? "", n.handle ?? "", n.placeType ?? "", n.neighborhood ?? "", ...n.tags]
        .join(" ")
        .toLowerCase();
      if (queryTokens.every((tok) => hay.includes(tok))) {
        matchedSeeds.push(nid);
      }
    }
    candidateIds =
      matchedSeeds.length > 0
        ? seedFromCenter(matchedSeeds, 1)
        : new Set<string>();
  }

  // Rank candidates deterministically so viewer/focus/people/lists/place_types stay visible under node cap
  const rankedNodes = Array.from(candidateIds)
    .map((id) => graph.nodeById[id])
    .filter((n): n is KnowledgeGraphNode => Boolean(n && allowedNodeTypes.has(n.type)))
    .sort((a, b) => {
      if (opts.focusNodeId) {
        if (a.id === opts.focusNodeId) return -1;
        if (b.id === opts.focusNodeId) return 1;
      }
      if (Boolean(a.isViewer) !== Boolean(b.isViewer)) return a.isViewer ? -1 : 1;
      const typeBoost = (t: GraphNodeType) =>
        t === "person"
          ? 25
          : t === "list"
            ? 20
            : t === "creator"
              ? 16
              : t === "place_type"
                ? 12
                : t === "venue"
                  ? 8
                  : 4;
      const scoreA = typeBoost(a.type) + Math.min(20, a.degree) + a.weight;
      const scoreB = typeBoost(b.type) + Math.min(20, b.degree) + b.weight;
      return scoreB - scoreA || a.label.localeCompare(b.label);
    });

  const selectedNodes = rankedNodes.slice(0, maxNodes);
  const selectedIds = new Set(selectedNodes.map((n) => n.id));
  const selectedEdges = usableEdges
    .filter((e) => selectedIds.has(e.source) && selectedIds.has(e.target))
    .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
    .slice(0, maxEdges);

  return {
    nodes: selectedNodes,
    edges: selectedEdges,
    totalMatchingNodes: rankedNodes.length,
    truncated: rankedNodes.length > selectedNodes.length
  };
}

export function computeGraphLayout(
  nodes: KnowledgeGraphNode[],
  edges: KnowledgeGraphEdge[],
  width = 880,
  height = 540,
  focusNodeId?: string
): PositionedGraphNode[] {
  if (nodes.length === 0) return [];
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.min(width, height) * 0.43;

  // Deterministic ring assignment by entity type
  const byRing = new Map<number, KnowledgeGraphNode[]>();
  const assignRing = (n: KnowledgeGraphNode): number => {
    if (focusNodeId && n.id === focusNodeId) return 0;
    if (n.id === "person:you") return 0;
    if (n.type === "person" || n.type === "creator") return 1;
    if (n.type === "list") return 2;
    if (n.type === "venue") return 3;
    return 4; // place_type & neighborhood outer orbit
  };

  for (const n of nodes) {
    const r = assignRing(n);
    const list = byRing.get(r) ?? [];
    list.push(n);
    byRing.set(r, list);
  }

  const ringRadius: Record<number, number> = {
    0: 0,
    1: maxR * 0.34,
    2: maxR * 0.54,
    3: maxR * 0.78,
    4: maxR * 0.98
  };

  const pos = new Map<string, { x: number; y: number; pinned: boolean }>();
  for (const [ring, group] of byRing.entries()) {
    const radius = ringRadius[ring] ?? maxR * 0.75;
    if (ring === 0 && group.length === 1) {
      pos.set(group[0].id, { x: cx, y: cy, pinned: true });
      continue;
    }
    const sorted = [...group].sort((a, b) => a.id.localeCompare(b.id));
    sorted.forEach((n, idx) => {
      const angle = (idx / Math.max(1, sorted.length)) * Math.PI * 2 + ring * 0.37;
      pos.set(n.id, {
        x: cx + Math.cos(angle) * radius * 1.16,
        y: cy + Math.sin(angle) * radius * 0.9,
        pinned: ring === 0
      });
    });
  }

  // Deterministic bounded spring-repulsion relaxation (20 passes)
  const ids = nodes.map((n) => n.id);
  const padding = 34;
  for (let iter = 0; iter < 20; iter += 1) {
    const disp = new Map<string, { dx: number; dy: number }>();
    for (const id of ids) disp.set(id, { dx: 0, dy: 0 });

    // Pairwise repulsion between nearby nodes
    for (let i = 0; i < ids.length; i += 1) {
      const idA = ids[i];
      const pA = pos.get(idA)!;
      for (let j = i + 1; j < ids.length; j += 1) {
        const idB = ids[j];
        const pB = pos.get(idB)!;
        const vx = pA.x - pB.x;
        const vy = pA.y - pB.y;
        const distSq = vx * vx + vy * vy + 1;
        if (distSq > 95 * 95) continue;
        const dist = Math.sqrt(distSq);
        const force = Math.min(26, 1900 / distSq);
        const fx = (vx / dist) * force;
        const fy = (vy / dist) * force;
        const dA = disp.get(idA)!;
        const dB = disp.get(idB)!;
        dA.dx += fx;
        dA.dy += fy;
        dB.dx -= fx;
        dB.dy -= fy;
      }
    }

    // Gentle attraction along connected edges
    for (const e of edges) {
      const pS = pos.get(e.source);
      const pT = pos.get(e.target);
      if (!pS || !pT) continue;
      const vx = pT.x - pS.x;
      const vy = pT.y - pS.y;
      const dist = Math.sqrt(vx * vx + vy * vy) || 1;
      const ideal = 82;
      if (dist > ideal) {
        const pull = Math.min(10, (dist - ideal) * 0.045);
        const dS = disp.get(e.source)!;
        const dT = disp.get(e.target)!;
        dS.dx += (vx / dist) * pull;
        dS.dy += (vy / dist) * pull;
        dT.dx -= (vx / dist) * pull;
        dT.dy -= (vy / dist) * pull;
      }
    }

    for (const id of ids) {
      const cur = pos.get(id)!;
      if (cur.pinned) continue;
      const d = disp.get(id)!;
      cur.x = Math.max(padding, Math.min(width - padding, cur.x + Math.max(-14, Math.min(14, d.dx))));
      cur.y = Math.max(padding, Math.min(height - padding, cur.y + Math.max(-14, Math.min(14, d.dy))));
    }
  }

  return nodes.map((node) => {
    const p = pos.get(node.id) ?? { x: cx, y: cy };
    const radius =
      node.isViewer || (focusNodeId && node.id === focusNodeId)
        ? 18
        : node.type === "person" || node.type === "creator"
          ? 12 + Math.min(6, node.degree * 0.4)
          : node.type === "list" || node.type === "place_type"
            ? 11 + Math.min(5, node.degree * 0.25)
            : 8 + Math.min(4, node.degree * 0.2);
    return {
      node,
      x: Number(p.x.toFixed(1)),
      y: Number(p.y.toFixed(1)),
      radius: Number(radius.toFixed(1))
    };
  });
}
