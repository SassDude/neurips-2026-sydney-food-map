"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CitySlug } from "@/lib/cities";
import { useTheme } from "./ThemeProvider";
import type { TasteProfile, TasteRecommendation } from "@/lib/taste";
import type {
  CommunityGraphVisit,
  TriedEntry,
  UserListItem,
  Venue
} from "@/lib/types";
import {
  buildDiningKnowledgeGraph,
  computeGraphLayout,
  queryKnowledgeGraph,
  type GraphLensPreset,
  type GraphNodeType,
  type KnowledgeGraphEdge,
  type KnowledgeGraphNode
} from "@/lib/knowledge-graph";

const ALL_NODE_TYPES: Array<{
  type: GraphNodeType;
  label: string;
  dot: string;
  fill: string;
  stroke: string;
  darkDot: string;
  darkFill: string;
  darkStroke: string;
}> = [
  {
    type: "person",
    label: "People",
    dot: "#2563eb",
    fill: "#dbeafe",
    stroke: "#1d4ed8",
    darkDot: "#60a5fa",
    darkFill: "#172554",
    darkStroke: "#60a5fa"
  },
  {
    type: "creator",
    label: "Creators",
    dot: "#d97706",
    fill: "#fef3c7",
    stroke: "#b45309",
    darkDot: "#fbbf24",
    darkFill: "#451a03",
    darkStroke: "#fbbf24"
  },
  {
    type: "list",
    label: "Lists",
    dot: "#7c3aed",
    fill: "#ede9fe",
    stroke: "#6d28d9",
    darkDot: "#c084fc",
    darkFill: "#3b0764",
    darkStroke: "#c084fc"
  },
  {
    type: "venue",
    label: "Places",
    dot: "#e11d48",
    fill: "#ffe4e6",
    stroke: "#be123c",
    darkDot: "#fb7185",
    darkFill: "#4c0519",
    darkStroke: "#fb7185"
  },
  {
    type: "place_type",
    label: "Place Types",
    dot: "#0d9488",
    fill: "#ccfbf1",
    stroke: "#0f766e",
    darkDot: "#2dd4bf",
    darkFill: "#042f2e",
    darkStroke: "#2dd4bf"
  },
  {
    type: "neighborhood",
    label: "Suburbs",
    dot: "#475569",
    fill: "#e2e8f0",
    stroke: "#334155",
    darkDot: "#94a3b8",
    darkFill: "#1e293b",
    darkStroke: "#94a3b8"
  }
];

function renderNodeTypeIcon(
  type: GraphNodeType,
  stroke: string,
  fill: string
) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="-7 -7 14 14"
      aria-hidden="true"
      className="shrink-0"
    >
      {renderGraphNodeShape(type, 4.5, fill, stroke, 1.4)}
    </svg>
  );
}

const STYLE_BY_TYPE = Object.fromEntries(
  ALL_NODE_TYPES.map((t) => [t.type, t])
) as Record<GraphNodeType, (typeof ALL_NODE_TYPES)[number]>;

const PRESETS: Array<{ id: GraphLensPreset; label: string; hint: string }> = [
  {
    id: "full",
    label: "🕸 Full Web",
    hint: "People, creators, lists, places & place types"
  },
  {
    id: "my_web",
    label: "👤 My Web",
    hint: "Your visits, saved spots, lists & crew"
  },
  {
    id: "people_lists",
    label: "📋 People & Lists",
    hint: "Who curated which lists & spots"
  },
  {
    id: "place_types",
    label: "🍜 Place Types",
    hint: "Every style of dining & spot"
  },
  {
    id: "taste_twins",
    label: "👯 Taste Twins & Recs",
    hint: "Shared taste paths to new spots"
  }
];

const SVG_WIDTH = 880;
const SVG_HEIGHT = 520;
const MOBILE_VB_WIDTH = 520;
const MOBILE_VB_HEIGHT = 340;

function renderGraphNodeShape(
  type: GraphNodeType,
  radius: number,
  fill: string,
  stroke: string,
  strokeWidth: number
) {
  switch (type) {
    case "creator": {
      const r = radius * 1.1;
      return (
        <polygon
          points={`0,${(-r).toFixed(2)} ${r.toFixed(2)},0 0,${r.toFixed(2)} ${(-r).toFixed(2)},0`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
    }
    case "list": {
      const r = radius * 0.95;
      return (
        <rect
          x={-r}
          y={-r}
          width={r * 2}
          height={r * 2}
          rx={Math.max(3, r * 0.35)}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
    }
    case "place_type": {
      const r = radius * 1.05;
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        return `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`;
      }).join(" ");
      return (
        <polygon
          points={pts}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
    }
    case "person":
      return (
        <>
          <circle
            r={radius + 2.5}
            fill="none"
            stroke={stroke}
            strokeWidth={1}
            strokeOpacity={0.65}
          />
          <circle
            r={radius}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
        </>
      );
    case "neighborhood":
      return (
        <circle
          r={radius}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray="3 2"
        />
      );
    case "venue":
    default:
      return (
        <circle
          r={radius}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
  }
}

export function KnowledgeGraphView({
  city,
  venues,
  lists,
  triedMap,
  savedIds,
  communityVisits = [],
  viewerName = "You",
  viewerHandle = "@you",
  tasteProfile,
  forYouRecommendations = [],
  onSelectVenue,
  onJumpToLists
}: {
  city: CitySlug;
  venues: Venue[];
  lists: UserListItem[];
  triedMap: Record<string, TriedEntry>;
  savedIds: Set<string>;
  communityVisits?: CommunityGraphVisit[];
  viewerName?: string;
  viewerHandle?: string;
  tasteProfile?: TasteProfile;
  forYouRecommendations?: TasteRecommendation[];
  onSelectVenue: (venueId: string) => void;
  onJumpToLists?: () => void;
}) {
  const [preset, setPreset] = useState<GraphLensPreset>("full");
  const [searchQuery, setSearchQuery] = useState("");
  const [enabledTypes, setEnabledTypes] = useState<Set<GraphNodeType>>(
    () => new Set(["person", "creator", "list", "venue", "place_type"])
  );
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [hops, setHops] = useState<1 | 2>(1);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("person:you");
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [mobilePanActive, setMobilePanActive] = useState(false);
  const [hasManualTransform, setHasManualTransform] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);
  const firstPointerIdRef = useRef<number | null>(null);
  const nodeRefs = useRef<Map<string, SVGGElement>>(new Map());
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map()
  );
  const pinchRef = useRef<{
    active: boolean;
    initialDist: number;
    initialZoom: number;
    initialMidX: number;
    initialMidY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0 });

  const graph = useMemo(
    () =>
      buildDiningKnowledgeGraph({
        city,
        venues,
        lists,
        communityVisits,
        viewer: {
          name: viewerName,
          handle: viewerHandle,
          triedMap,
          savedIds,
          tasteProfile,
          recommendations: forYouRecommendations
        }
      }),
    [
      city,
      venues,
      lists,
      communityVisits,
      viewerName,
      viewerHandle,
      triedMap,
      savedIds,
      tasteProfile,
      forYouRecommendations
    ]
  );

  const visibleSubgraph = useMemo(
    () =>
      queryKnowledgeGraph(graph, {
        preset,
        q: searchQuery,
        nodeTypes: Array.from(enabledTypes),
        focusNodeId: focusNodeId ?? undefined,
        hops,
        maxNodes: 85,
        maxEdges: 240
      }),
    [graph, preset, searchQuery, enabledTypes, focusNodeId, hops]
  );

  const positioned = useMemo(
    () =>
      computeGraphLayout(
        visibleSubgraph.nodes,
        visibleSubgraph.edges,
        SVG_WIDTH,
        SVG_HEIGHT,
        focusNodeId ?? undefined
      ),
    [visibleSubgraph.nodes, visibleSubgraph.edges, focusNodeId]
  );

  const posById = useMemo(
    () => new Map(positioned.map((p) => [p.node.id, p])),
    [positioned]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(max-width: 639px)")
        : null;
    const syncViewport = () => {
      const nextMobile = mql ? mql.matches : window.innerWidth < 640;
      setIsMobileViewport(nextMobile);
      if (!nextMobile) {
        setMobilePanActive(false);
      }
    };
    syncViewport();
    if (mql) {
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", syncViewport);
        return () => mql.removeEventListener("change", syncViewport);
      }
      if (typeof mql.addListener === "function") {
        mql.addListener(syncViewport);
        return () => mql.removeListener(syncViewport);
      }
    }
    window.addEventListener("resize", syncViewport);
    return () => window.removeEventListener("resize", syncViewport);
  }, []);

  const rovingNodeId = useMemo(() => {
    if (focusedNodeId && posById.has(focusedNodeId)) return focusedNodeId;
    if (selectedNodeId && posById.has(selectedNodeId)) return selectedNodeId;
    return positioned[0]?.node.id ?? null;
  }, [focusedNodeId, selectedNodeId, posById, positioned]);

  const activeNode = useMemo(() => {
    const id = selectedNodeId || focusNodeId || "person:you";
    return graph.nodeById[id] ?? visibleSubgraph.nodes[0] ?? null;
  }, [graph.nodeById, selectedNodeId, focusNodeId, visibleSubgraph.nodes]);

  const activeConnections = useMemo(() => {
    if (!activeNode) {
      return {
        neighborIds: new Set<string>(),
        visited: [] as Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }>,
        saved: [] as Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }>,
        recommended: [] as Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }>,
        lists: [] as Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }>,
        visitors: [] as Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }>,
        placeTypes: [] as KnowledgeGraphNode[],
        other: [] as Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }>
      };
    }

    const neighborIds = new Set<string>([activeNode.id]);
    const visited: Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }> = [];
    const saved: Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }> = [];
    const recommended: Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }> = [];
    const connectedLists: Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }> = [];
    const visitors: Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }> = [];
    const placeTypes: KnowledgeGraphNode[] = [];
    const other: Array<{ node: KnowledgeGraphNode; edge: KnowledgeGraphEdge }> = [];

    for (const e of graph.edges) {
      if (e.source !== activeNode.id && e.target !== activeNode.id) continue;
      const otherId = e.source === activeNode.id ? e.target : e.source;
      const otherNode = graph.nodeById[otherId];
      if (!otherNode) continue;
      neighborIds.add(otherId);

      if (e.type === "has_type" && otherNode.type === "place_type") {
        placeTypes.push(otherNode);
      } else if (e.type === "curated_list" || e.type === "in_list" || otherNode.type === "list") {
        connectedLists.push({ node: otherNode, edge: e });
      } else if (e.type === "visited") {
        if (e.source === activeNode.id) visited.push({ node: otherNode, edge: e });
        else visitors.push({ node: otherNode, edge: e });
      } else if (e.type === "saved") {
        if (e.source === activeNode.id) saved.push({ node: otherNode, edge: e });
        else visitors.push({ node: otherNode, edge: e });
      } else if (e.type === "recommended") {
        recommended.push({ node: otherNode, edge: e });
      } else {
        other.push({ node: otherNode, edge: e });
      }
    }

    return {
      neighborIds,
      visited,
      saved,
      recommended,
      lists: connectedLists,
      visitors,
      placeTypes,
      other
    };
  }, [activeNode, graph.edges, graph.nodeById]);

  const highlightCenterId = hoveredNodeId || activeNode?.id || null;
  const highlightedIds = useMemo(() => {
    if (!highlightCenterId) return null;
    const set = new Set<string>([highlightCenterId]);
    for (const e of visibleSubgraph.edges) {
      if (e.source === highlightCenterId) set.add(e.target);
      else if (e.target === highlightCenterId) set.add(e.source);
    }
    return set;
  }, [highlightCenterId, visibleSubgraph.edges]);

  const handleToggleType = (nodeType: GraphNodeType) => {
    setEnabledTypes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeType)) {
        if (next.size > 1) next.delete(nodeType);
      } else {
        next.add(nodeType);
      }
      return next;
    });
  };

  const handleSelectPreset = (nextPreset: GraphLensPreset) => {
    setPreset(nextPreset);
    setFocusNodeId(null);
    setPan({ x: 0, y: 0 });
    setHasManualTransform(false);
    if (nextPreset === "people_lists") {
      setEnabledTypes(new Set(["person", "creator", "list", "venue"]));
    } else if (nextPreset === "place_types") {
      setEnabledTypes(
        new Set(["place_type", "venue", "creator", "person", "neighborhood"])
      );
    } else if (nextPreset === "taste_twins") {
      setEnabledTypes(new Set(["person", "creator", "venue", "place_type"]));
    } else {
      setEnabledTypes(new Set(["person", "creator", "list", "venue", "place_type"]));
    }
  };

  const handleFocusNode = (nodeId: string, nextHops: 1 | 2 = hops) => {
    setFocusNodeId(nodeId);
    setSelectedNodeId(nodeId);
    setHops(nextHops);
    setPan({ x: 0, y: 0 });
    setHasManualTransform(false);
    const target = graph.nodeById[nodeId];
    if (target) {
      setEnabledTypes((prev) => {
        if (prev.has(target.type)) return prev;
        const next = new Set(prev);
        next.add(target.type);
        return next;
      });
    }
  };

  const handleExportGraphJson = () => {
    try {
      const payload = {
        city,
        exportedAt: new Date().toISOString(),
        stats: graph.stats,
        placeTypes: graph.placeTypes,
        peopleSummaries: graph.peopleSummaries,
        tasteTwins: graph.tasteTwins,
        graphRecommendations: graph.graphRecommendations,
        nodes: visibleSubgraph.nodes,
        edges: visibleSubgraph.edges
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `wheresgood-${city}-knowledge-graph.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Ignore browser download cancel
    }
  };

  const baseViewBox = useMemo(() => {
    if (!isMobileViewport) {
      return {
        baseW: SVG_WIDTH,
        baseH: SVG_HEIGHT,
        centerX: SVG_WIDTH / 2,
        centerY: SVG_HEIGHT / 2
      };
    }
    const anchorPos =
      (focusNodeId ? posById.get(focusNodeId) : undefined) ??
      posById.get("person:you");
    if (anchorPos) {
      return {
        baseW: MOBILE_VB_WIDTH,
        baseH: MOBILE_VB_HEIGHT,
        centerX: anchorPos.x,
        centerY: anchorPos.y
      };
    }
    if (positioned.length > 0) {
      let sumX = 0;
      let sumY = 0;
      for (const p of positioned) {
        sumX += p.x;
        sumY += p.y;
      }
      return {
        baseW: MOBILE_VB_WIDTH,
        baseH: MOBILE_VB_HEIGHT,
        centerX: sumX / positioned.length,
        centerY: sumY / positioned.length
      };
    }
    return {
      baseW: MOBILE_VB_WIDTH,
      baseH: MOBILE_VB_HEIGHT,
      centerX: SVG_WIDTH / 2,
      centerY: SVG_HEIGHT / 2
    };
  }, [isMobileViewport, focusNodeId, posById, positioned]);

  const viewBox = useMemo(() => {
    const w = baseViewBox.baseW / zoom;
    const h = baseViewBox.baseH / zoom;
    const x = baseViewBox.centerX - w / 2 - pan.x;
    const y = baseViewBox.centerY - h / 2 - pan.y;
    return `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  }, [baseViewBox, zoom, pan]);

  const touchCaptureActive = mobilePanActive || zoom > 1;
  const showPanArrows = isMobileViewport
    ? mobilePanActive || zoom > 1 || hasManualTransform
    : zoom > 1 || pan.x !== 0 || pan.y !== 0 || hasManualTransform;

  return (
    <div className="space-y-4">
      {/* Header & Summary KPIs */}
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-ink">
                🕸 Dining Knowledge Graph
              </h2>
              <span className="rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 text-[11px] font-bold text-accent-ink">
                {city === "melbourne" ? "Melbourne" : "Sydney"} Web
              </span>
            </div>
            <p className="text-xs text-muted mt-0.5">
              Connects people, creators, lists, where everyone has been, taste-twin recommendations, all places, and every style of dining.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onJumpToLists && (
              <button
                type="button"
                onClick={onJumpToLists}
                className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:border-accent"
              >
                ← Back to Lists
              </button>
            )}
            <button
              type="button"
              onClick={handleExportGraphJson}
              className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:border-accent"
            >
              ⬇ Export Graph JSON
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
          <div className="rounded-xl border border-line bg-surface p-2">
            <p className="font-display text-base font-bold text-ink">
              {graph.stats.peopleCount}
            </p>
            <p className="text-[10.5px] font-medium text-muted">People</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-2">
            <p className="font-display text-base font-bold text-ink">
              {graph.stats.creatorCount}
            </p>
            <p className="text-[10.5px] font-medium text-muted">Creators & Guides</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-2">
            <p className="font-display text-base font-bold text-ink">
              {graph.stats.listCount}
            </p>
            <p className="text-[10.5px] font-medium text-muted">Lists</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-2">
            <p className="font-display text-base font-bold text-ink">
              {graph.stats.venueCount}
            </p>
            <p className="text-[10.5px] font-medium text-muted">Places</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-2">
            <p className="font-display text-base font-bold text-ink">
              {graph.stats.placeTypeCount}
            </p>
            <p className="text-[10.5px] font-medium text-muted">Place Types</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-2">
            <p className="font-display text-base font-bold text-ink">
              {graph.stats.edgeCount}
            </p>
            <p className="text-[10.5px] font-medium text-muted">Connections</p>
          </div>
        </div>
      </div>

      {/* Lens Presets, Search & Layer Controls */}
      <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-sm space-y-2.5">
        <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar">
          {PRESETS.map((p) => {
            const active = preset === p.id && !focusNodeId;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                title={p.hint}
                onClick={() => handleSelectPreset(p.id)}
                className={`inline-flex shrink-0 whitespace-nowrap items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl px-2.5 py-1.5 text-xs font-semibold transition border ${
                  active
                    ? "bg-accent text-white border-accent shadow-xs"
                    : "bg-surface text-ink border-line hover:border-accent"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search person, @creator, list, restaurant, ramen, Surry Hills..."
              aria-label="Search knowledge graph"
              className="min-h-[44px] sm:min-h-[36px] w-full rounded-xl border border-line-strong bg-surface px-3 py-1.5 text-base sm:text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <div className="flex flex-nowrap sm:flex-wrap items-center gap-1 overflow-x-auto no-scrollbar w-full sm:w-auto">
            {ALL_NODE_TYPES.map((nt) => {
              const on = enabledTypes.has(nt.type);
              return (
                <button
                  key={nt.type}
                  type="button"
                  aria-pressed={on}
                  onClick={() => handleToggleType(nt.type)}
                  className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    on
                      ? "bg-surface text-ink border-ink/25 shadow-2xs"
                      : "bg-subtle text-muted border-line hover:text-ink hover:border-line-strong"
                  }`}
                >
                  {renderNodeTypeIcon(
                    nt.type,
                    isDark ? nt.darkStroke : nt.stroke,
                    isDark ? nt.darkFill : nt.fill
                  )}
                  {nt.label}
                </button>
              );
            })}
          </div>
        </div>

        {focusNodeId && graph.nodeById[focusNodeId] && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent-soft px-3 py-1.5 text-xs">
            <span className="font-semibold text-ink">
              Focused subgraph:{" "}
              <span className="text-accent">{graph.nodeById[focusNodeId].label}</span>{" "}
              ({visibleSubgraph.nodes.length} nodes · {visibleSubgraph.edges.length} links)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-pressed={hops === 1}
                onClick={() => setHops(1)}
                className={`inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg px-2 py-0.5 text-[11px] font-semibold border ${
                  hops === 1
                    ? "bg-accent text-white border-accent"
                    : "bg-surface text-ink border-line"
                }`}
              >
                1-hop
              </button>
              <button
                type="button"
                aria-pressed={hops === 2}
                onClick={() => setHops(2)}
                className={`inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg px-2 py-0.5 text-[11px] font-semibold border ${
                  hops === 2
                    ? "bg-accent text-white border-accent"
                    : "bg-surface text-ink border-line"
                }`}
              >
                2-hop
              </button>
              <button
                type="button"
                onClick={() => {
                  setFocusNodeId(null);
                  setPan({ x: 0, y: 0 });
                  setHasManualTransform(false);
                }}
                className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 text-[11px] font-semibold text-muted hover:text-ink"
              >
                Clear focus
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Graph Canvas + Inline Node Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2 rounded-2xl border border-line bg-surface overflow-hidden shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle/60 px-3 py-2 text-[11px]">
            <span aria-live="polite" className="font-medium text-muted">
              Showing {visibleSubgraph.nodes.length} of{" "}
              {visibleSubgraph.totalMatchingNodes} nodes ·{" "}
              {visibleSubgraph.edges.length} connections{" "}
              {visibleSubgraph.truncated ? "(top ranked)" : ""}
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                aria-pressed={mobilePanActive}
                onClick={() => setMobilePanActive((v) => !v)}
                className={`sm:hidden inline-flex items-center justify-center min-h-[44px] rounded-lg border px-2.5 py-0.5 font-semibold transition ${
                  mobilePanActive
                    ? "bg-accent text-white border-accent"
                    : "border-line-strong bg-surface text-ink hover:border-accent"
                }`}
              >
                Pan &amp; Pinch
              </button>
              {showPanArrows && (
                <>
                  <button
                    type="button"
                    aria-label="Pan graph left"
                    onClick={() => {
                      setHasManualTransform(true);
                      setPan((p) => ({ ...p, x: p.x + 60 }));
                    }}
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] rounded-lg border border-line bg-surface px-1.5 py-0.5 font-bold text-ink hover:border-accent"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    aria-label="Pan graph up"
                    onClick={() => {
                      setHasManualTransform(true);
                      setPan((p) => ({ ...p, y: p.y + 60 }));
                    }}
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] rounded-lg border border-line bg-surface px-1.5 py-0.5 font-bold text-ink hover:border-accent"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label="Pan graph down"
                    onClick={() => {
                      setHasManualTransform(true);
                      setPan((p) => ({ ...p, y: p.y - 60 }));
                    }}
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] rounded-lg border border-line bg-surface px-1.5 py-0.5 font-bold text-ink hover:border-accent"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    aria-label="Pan graph right"
                    onClick={() => {
                      setHasManualTransform(true);
                      setPan((p) => ({ ...p, x: p.x - 60 }));
                    }}
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] rounded-lg border border-line bg-surface px-1.5 py-0.5 font-bold text-ink hover:border-accent"
                  >
                    →
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label="Zoom out graph"
                onClick={() => {
                  setHasManualTransform(true);
                  setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))));
                }}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 font-bold text-ink hover:border-accent"
              >
                −
              </button>
              <button
                type="button"
                aria-label="Zoom in graph"
                onClick={() => {
                  setHasManualTransform(true);
                  if (isMobileViewport) {
                    setMobilePanActive(true);
                  }
                  setZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(2))));
                }}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 font-bold text-ink hover:border-accent"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                  setHasManualTransform(false);
                  setMobilePanActive(false);
                }}
                className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 font-semibold text-muted hover:text-ink"
              >
                Reset
              </button>
            </div>
          </div>

          <div
            className={`relative h-[340px] sm:h-[460px] bg-surface/65 select-none ${
              touchCaptureActive ? "touch-none" : "touch-pan-y"
            }`}
            onKeyDown={(e) => {
              if (!e.shiftKey) return;
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                setHasManualTransform(true);
                setPan((p) => ({ ...p, x: p.x + 60 }));
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                setHasManualTransform(true);
                setPan((p) => ({ ...p, x: p.x - 60 }));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHasManualTransform(true);
                setPan((p) => ({ ...p, y: p.y + 60 }));
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setHasManualTransform(true);
                setPan((p) => ({ ...p, y: p.y - 60 }));
              }
            }}
            onPointerDown={(e) => {
              if (
                e.pointerType === "touch" &&
                isMobileViewport &&
                !touchCaptureActive
              ) {
                return;
              }
              activePointersRef.current.set(e.pointerId, {
                x: e.clientX,
                y: e.clientY
              });
              if (activePointersRef.current.size === 1) {
                firstPointerIdRef.current = e.pointerId;
              }
              if (activePointersRef.current.size === 2) {
                const pts = Array.from(activePointersRef.current.values());
                const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                if (dist > 0) {
                  dragRef.current.active = false;
                  pinchRef.current = {
                    active: true,
                    initialDist: dist,
                    initialZoom: zoom,
                    initialMidX: (pts[0].x + pts[1].x) / 2,
                    initialMidY: (pts[0].y + pts[1].y) / 2,
                    origPanX: pan.x,
                    origPanY: pan.y
                  };
                  for (const pid of activePointersRef.current.keys()) {
                    try {
                      e.currentTarget.setPointerCapture(pid);
                    } catch {
                      // Ignore if pointer capture is unsupported
                    }
                  }
                }
                return;
              }
              if ((e.target as HTMLElement).closest("[data-graph-node]")) return;
              if (e.pointerType === "touch" && !touchCaptureActive) return;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore if pointer capture is unsupported
              }
              dragRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                origPanX: pan.x,
                origPanY: pan.y
              };
            }}
            onPointerMove={(e) => {
              if (activePointersRef.current.has(e.pointerId)) {
                activePointersRef.current.set(e.pointerId, {
                  x: e.clientX,
                  y: e.clientY
                });
              }
              if (pinchRef.current?.active && activePointersRef.current.size >= 2) {
                const pts = Array.from(activePointersRef.current.values());
                const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                if (dist > 0 && pinchRef.current.initialDist > 0) {
                  const nextZoom = Math.max(
                    0.6,
                    Math.min(
                      2.6,
                      Number(
                        (
                          pinchRef.current.initialZoom *
                          (dist / pinchRef.current.initialDist)
                        ).toFixed(2)
                      )
                    )
                  );
                  const midX = (pts[0].x + pts[1].x) / 2;
                  const midY = (pts[0].y + pts[1].y) / 2;
                  const rect = svgRef.current?.getBoundingClientRect();
                  const initVbW = baseViewBox.baseW / pinchRef.current.initialZoom;
                  const initVbH = baseViewBox.baseH / pinchRef.current.initialZoom;
                  const nextVbW = baseViewBox.baseW / nextZoom;
                  const nextVbH = baseViewBox.baseH / nextZoom;
                  const initialScale =
                    rect && rect.width > 0 && rect.height > 0
                      ? Math.max(initVbW / rect.width, initVbH / rect.height)
                      : 1;
                  const nextScale =
                    rect && rect.width > 0 && rect.height > 0
                      ? Math.max(nextVbW / rect.width, nextVbH / rect.height)
                      : 1;
                  const centerClientX = rect
                    ? rect.left + rect.width / 2
                    : pinchRef.current.initialMidX;
                  const centerClientY = rect
                    ? rect.top + rect.height / 2
                    : pinchRef.current.initialMidY;
                  const initialOffsetX =
                    pinchRef.current.initialMidX - centerClientX;
                  const initialOffsetY =
                    pinchRef.current.initialMidY - centerClientY;
                  const curOffsetX = midX - centerClientX;
                  const curOffsetY = midY - centerClientY;
                  setHasManualTransform(true);
                  setZoom(nextZoom);
                  setPan({
                    x:
                      pinchRef.current.origPanX +
                      curOffsetX * nextScale -
                      initialOffsetX * initialScale,
                    y:
                      pinchRef.current.origPanY +
                      curOffsetY * nextScale -
                      initialOffsetY * initialScale
                  });
                }
                return;
              }
              if (!dragRef.current.active) return;
              const rect = svgRef.current?.getBoundingClientRect();
              const vbW = baseViewBox.baseW / zoom;
              const vbH = baseViewBox.baseH / zoom;
              const scale =
                rect && rect.width > 0 && rect.height > 0
                  ? Math.max(vbW / rect.width, vbH / rect.height)
                  : 1;
              const dx = (e.clientX - dragRef.current.startX) * scale;
              const dy = (e.clientY - dragRef.current.startY) * scale;
              if (dx !== 0 || dy !== 0) {
                setHasManualTransform(true);
              }
              setPan({
                x: dragRef.current.origPanX + dx,
                y: dragRef.current.origPanY + dy
              });
            }}
            onPointerUp={(e) => {
              activePointersRef.current.delete(e.pointerId);
              if (firstPointerIdRef.current === e.pointerId) {
                firstPointerIdRef.current = null;
              }
              if (activePointersRef.current.size < 2) {
                pinchRef.current = null;
              }
              dragRef.current.active = false;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // Ignore
              }
            }}
            onPointerCancel={(e) => {
              activePointersRef.current.delete(e.pointerId);
              if (firstPointerIdRef.current === e.pointerId) {
                firstPointerIdRef.current = null;
              }
              if (activePointersRef.current.size < 2) {
                pinchRef.current = null;
              }
              dragRef.current.active = false;
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") {
                activePointersRef.current.delete(e.pointerId);
                if (firstPointerIdRef.current === e.pointerId) {
                  firstPointerIdRef.current = null;
                }
                if (activePointersRef.current.size < 2) {
                  pinchRef.current = null;
                }
                dragRef.current.active = false;
              }
            }}
          >
            {positioned.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-muted">
                <p>No graph entities match your current search/filters.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setFocusNodeId(null);
                    setEnabledTypes(
                      new Set(["person", "creator", "list", "venue", "place_type"])
                    );
                  }}
                  className="mt-2 inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] font-semibold text-accent underline"
                >
                  Reset graph filters
                </button>
              </div>
            ) : (
              <>
                <a
                  href="#graph-node-inspector"
                  onClick={(e) => {
                    e.preventDefault();
                    inspectorRef.current?.focus();
                  }}
                  className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-20 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink focus:shadow-card focus:ring-2 focus:ring-accent"
                >
                  Skip graph to inspector
                </a>
                <svg
                  ref={svgRef}
                  viewBox={viewBox}
                  preserveAspectRatio="xMidYMid meet"
                  className={`h-full w-full cursor-grab active:cursor-grabbing ${
                    touchCaptureActive ? "touch-none" : "touch-pan-y"
                  }`}
                  role="group"
                  aria-label="Interactive dining knowledge graph"
                >
                  {/* Edges */}
                  <g>
                    {visibleSubgraph.edges.map((e) => {
                      const pS = posById.get(e.source);
                      const pT = posById.get(e.target);
                      if (!pS || !pT) return null;
                      const isHighlighted =
                        !highlightedIds ||
                        (highlightedIds.has(e.source) &&
                          highlightedIds.has(e.target) &&
                          (e.source === highlightCenterId ||
                            e.target === highlightCenterId));
                      const edgeColor =
                        e.type === "visited"
                          ? isDark
                            ? "#4ade80"
                            : "#16a34a"
                          : e.type === "recommended"
                            ? isDark
                              ? "#fbbf24"
                              : "#d97706"
                            : e.type === "saved" ||
                                e.type === "in_list" ||
                                e.type === "curated_list"
                              ? isDark
                                ? "#c084fc"
                                : "#7c3aed"
                              : e.type === "has_type"
                                ? isDark
                                  ? "#2dd4bf"
                                  : "#0d9488"
                                : isDark
                                  ? "#94a3b8"
                                  : "#64748b";
                      const edgeDash =
                        e.type === "visited"
                          ? undefined
                          : e.type === "recommended"
                            ? "4 2"
                            : e.type === "saved" || e.type === "in_list" || e.type === "curated_list"
                              ? "2 2"
                              : e.type === "has_type"
                                ? "6 3"
                                : "1 3";
                      return (
                        <line
                          key={e.id}
                          x1={pS.x}
                          y1={pS.y}
                          x2={pT.x}
                          y2={pT.y}
                          stroke={edgeColor}
                          strokeDasharray={edgeDash}
                          strokeOpacity={isHighlighted ? 0.72 : 0.14}
                          strokeWidth={isHighlighted ? 1.8 : 0.9}
                        />
                      );
                    })}
                  </g>

                  {/* Nodes */}
                  <g>
                    {positioned.map(({ node, x, y, radius }, idx) => {
                      const st = STYLE_BY_TYPE[node.type];
                      const isSelected = activeNode?.id === node.id;
                      const isHighlighted =
                        !highlightedIds || highlightedIds.has(node.id);
                      const showLabel =
                        isSelected ||
                        hoveredNodeId === node.id ||
                        Boolean(node.isViewer) ||
                        node.type === "person" ||
                        node.type === "list" ||
                        node.type === "place_type" ||
                        positioned.length <= 36;
                      const moveRovingFocus = (nextIdx: number) => {
                        const target = positioned[nextIdx];
                        if (!target) return;
                        setFocusedNodeId(target.node.id);
                        nodeRefs.current.get(target.node.id)?.focus();
                      };
                      return (
                        <g
                          key={node.id}
                          ref={(el) => {
                            if (el) nodeRefs.current.set(node.id, el);
                            else nodeRefs.current.delete(node.id);
                          }}
                          data-graph-node="true"
                          role="button"
                          tabIndex={node.id === rovingNodeId ? 0 : -1}
                          aria-label={`${node.label}, ${st.label}`}
                          aria-pressed={isSelected}
                          transform={`translate(${x}, ${y})`}
                          className="cursor-pointer focus:outline-none"
                          opacity={isHighlighted ? 1 : focusedNodeId === node.id ? 0.75 : 0.25}
                          onMouseEnter={() => setHoveredNodeId(node.id)}
                          onMouseLeave={() =>
                            setHoveredNodeId((prev) => (prev === node.id ? null : prev))
                          }
                          onFocus={() => setFocusedNodeId(node.id)}
                          onBlur={() =>
                            setFocusedNodeId((prev) => (prev === node.id ? null : prev))
                          }
                          onClick={() => setSelectedNodeId(node.id)}
                          onDoubleClick={() => handleFocusNode(node.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedNodeId(node.id);
                            } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                              e.preventDefault();
                              moveRovingFocus((idx + 1) % positioned.length);
                            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                              e.preventDefault();
                              moveRovingFocus(
                                (idx - 1 + positioned.length) % positioned.length
                              );
                            } else if (e.key === "Home") {
                              e.preventDefault();
                              moveRovingFocus(0);
                            } else if (e.key === "End") {
                              e.preventDefault();
                              moveRovingFocus(positioned.length - 1);
                            }
                          }}
                        >
                          <circle
                            r={Math.max(radius, isMobileViewport ? 32 : 28)}
                            fill="transparent"
                          />
                          {focusedNodeId === node.id && (
                            <circle
                              r={radius + 5}
                              fill="none"
                              stroke="rgb(var(--wg-accent))"
                              strokeWidth={2.5}
                              vectorEffect="non-scaling-stroke"
                            />
                          )}
                          {renderGraphNodeShape(
                            node.type,
                            radius,
                            node.isViewer
                              ? isDark
                                ? "#1d4ed8"
                                : "#2563eb"
                              : isDark
                                ? st.darkFill
                                : st.fill,
                            isSelected
                              ? isDark
                                ? "#FFDFB9"
                                : "rgb(var(--wg-ink))"
                              : isDark
                                ? st.darkStroke
                                : st.stroke,
                            isSelected ? 3 : 1.75
                          )}
                          {showLabel && (
                            <text
                              y={radius + (isMobileViewport ? 15 : 12)}
                              textAnchor="middle"
                              fontSize={
                                isSelected || node.isViewer
                                  ? isMobileViewport
                                    ? 15
                                    : 10.5
                                  : isMobileViewport
                                    ? 14
                                    : 9
                              }
                              fontWeight={isSelected || node.isViewer ? 700 : 600}
                              fill={isDark ? "#FFDFB9" : "rgb(var(--wg-ink))"}
                              stroke={isDark ? "#26221E" : "rgb(var(--wg-surface))"}
                              strokeWidth={2.5}
                              paintOrder="stroke"
                              className="pointer-events-none"
                            >
                              {node.label.length > 22
                                ? `${node.label.slice(0, 21)}…`
                                : node.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                </svg>
              </>
            )}
          </div>
          <div className="border-t border-line bg-subtle/40 px-3 py-1.5 text-[10.5px] text-muted flex flex-wrap items-center justify-between gap-2">
            <span className="sm:hidden">Tap any node to inspect · Tap Pan &amp; Pinch or + to drag/zoom</span>
            <span className="hidden sm:inline">Tip: Click any node to inspect · Double-click (or tap Focus) to isolate its web · Drag background or Shift+Arrow to pan</span>
            <span className="inline-flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1">
                <svg width="16" height="6" aria-hidden="true">
                  <line x1="0" y1="3" x2="16" y2="3" stroke={isDark ? "#4ade80" : "#16a34a"} strokeWidth="2" />
                </svg>
                Solid = visited
              </span>
              <span className="inline-flex items-center gap-1">
                <svg width="16" height="6" aria-hidden="true">
                  <line x1="0" y1="3" x2="16" y2="3" stroke={isDark ? "#fbbf24" : "#d97706"} strokeWidth="2" strokeDasharray="4 2" />
                </svg>
                Dashed = recommended
              </span>
              <span className="inline-flex items-center gap-1">
                <svg width="16" height="6" aria-hidden="true">
                  <line x1="0" y1="3" x2="16" y2="3" stroke={isDark ? "#c084fc" : "#7c3aed"} strokeWidth="2" strokeDasharray="2 2" />
                </svg>
                Dotted = list/saved
              </span>
              <span className="inline-flex items-center gap-1">
                <svg width="16" height="6" aria-hidden="true">
                  <line x1="0" y1="3" x2="16" y2="3" stroke={isDark ? "#2dd4bf" : "#0d9488"} strokeWidth="2" strokeDasharray="6 3" />
                </svg>
                Long-dash = place type
              </span>
            </span>
          </div>
        </div>

        {/* Inline Node Inspector */}
        <div
          ref={inspectorRef}
          id="graph-node-inspector"
          tabIndex={-1}
          className="rounded-2xl border border-line bg-surface p-4 shadow-sm space-y-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {!activeNode ? (
            <p className="text-xs text-muted">Select any node to inspect connections.</p>
          ) : (
            <>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-subtle px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-ink">
                    {renderNodeTypeIcon(
                      activeNode.type,
                      isDark
                        ? STYLE_BY_TYPE[activeNode.type].darkStroke
                        : STYLE_BY_TYPE[activeNode.type].stroke,
                      isDark
                        ? STYLE_BY_TYPE[activeNode.type].darkFill
                        : STYLE_BY_TYPE[activeNode.type].fill
                    )}
                    {STYLE_BY_TYPE[activeNode.type].label}
                  </span>
                  <span className="text-[11px] font-semibold text-muted">
                    {activeNode.degree} connections
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-ink">
                  {activeNode.label}
                </h3>
                {activeNode.subtitle && (
                  <p className="text-xs text-muted">{activeNode.subtitle}</p>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleFocusNode(activeNode.id, 1)}
                  className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                >
                  🔍 Focus Subgraph
                </button>
                {activeNode.venueId && (
                  <button
                    type="button"
                    onClick={() => onSelectVenue(activeNode.venueId!)}
                    className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:border-accent"
                  >
                    Open Venue →
                  </button>
                )}
              </div>

              {activeConnections.placeTypes.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-ink">Place Type</p>
                  <div className="flex flex-wrap gap-1">
                    {activeConnections.placeTypes.map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => handleFocusNode(pt.id, 2)}
                        className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border border-line bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink hover:border-accent"
                      >
                        🍜 {pt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeConnections.visited.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-ink">
                    Where They&apos;ve Been ({activeConnections.visited.length})
                  </p>
                  <div className="sm:max-h-36 sm:overflow-y-auto flex flex-wrap gap-1">
                    {activeConnections.visited.slice(0, 14).map(({ node, edge }) => (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 text-[11px] text-ink hover:border-accent text-left"
                      >
                        {node.label}
                        {edge.rating ? ` (${edge.rating}★)` : ""}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeConnections.lists.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-ink">
                    Connected Lists ({activeConnections.lists.length})
                  </p>
                  <div className="sm:max-h-36 sm:overflow-y-auto flex flex-wrap gap-1">
                    {activeConnections.lists.slice(0, 12).map(({ node, edge }) => (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 text-[11px] text-ink hover:border-accent"
                      >
                        📋 {node.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeConnections.recommended.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-ink">
                    Recommendations ({activeConnections.recommended.length})
                  </p>
                  <div className="sm:max-h-36 sm:overflow-y-auto flex flex-wrap gap-1">
                    {activeConnections.recommended.slice(0, 12).map(({ node, edge }) => (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 text-[11px] text-ink hover:border-accent"
                      >
                        ✨ {node.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeConnections.visitors.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-ink">
                    Who&apos;s Been / Saved ({activeConnections.visitors.length})
                  </p>
                  <div className="sm:max-h-36 sm:overflow-y-auto flex flex-wrap gap-1">
                    {activeConnections.visitors.slice(0, 12).map(({ node, edge }) => (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 text-[11px] text-ink hover:border-accent"
                      >
                        👤 {node.label} ({edge.label})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeConnections.saved.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-ink">
                    Saved Spots ({activeConnections.saved.length})
                  </p>
                  <div className="sm:max-h-36 sm:overflow-y-auto flex flex-wrap gap-1">
                    {activeConnections.saved.slice(0, 12).map(({ node, edge }) => (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 text-[11px] text-ink hover:border-accent"
                      >
                        📌 {node.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeConnections.other.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-ink">
                    Other Connections ({activeConnections.other.length})
                  </p>
                  <div className="sm:max-h-36 sm:overflow-y-auto flex flex-wrap gap-1">
                    {activeConnections.other.slice(0, 12).map(({ node, edge }) => (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line bg-surface px-2 py-0.5 text-[11px] text-ink hover:border-accent"
                      >
                        {node.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Directories: Place Types, People/Creators & Taste-Twin Paths */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-ink">
              🍜 Types of Places We Have ({graph.placeTypes.length})
            </h3>
            <span className="text-[11px] text-muted">Click any type to focus</span>
          </div>
          <div className="sm:max-h-64 sm:overflow-y-auto space-y-1.5 pr-1">
            {graph.placeTypes.map((pt) => (
              <button
                key={pt.nodeId}
                type="button"
                onClick={() => handleFocusNode(pt.nodeId, 2)}
                className="w-full min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl border border-line bg-surface px-3 py-2 text-left hover:border-accent transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">{pt.placeType}</span>
                  <span className="text-[11px] font-semibold text-accent">
                    {pt.venueCount} spots · {pt.visitorCount} visitors · {pt.creatorCount} guides
                  </span>
                </div>
                {pt.sampleVenues.length > 0 && (
                  <p className="text-[11px] text-muted truncate mt-0.5">
                    {pt.sampleVenues.map((v) => v.name).join(" · ")}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-ink">
                👥 People, Creators &amp; Taste Twins
              </h3>
              <span className="text-[11px] text-muted">Click to inspect subgraph</span>
            </div>
            <div className="mt-2 sm:max-h-36 sm:overflow-y-auto flex flex-wrap gap-1.5">
              {graph.peopleSummaries.slice(0, 30).map((p) => (
                <button
                  key={p.nodeId}
                  type="button"
                  onClick={() => handleFocusNode(p.nodeId, 1)}
                  className={`inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] transition ${
                    p.isViewer
                      ? "bg-accent-soft border-accent/75 text-ink font-bold"
                      : "bg-surface border-line-strong text-ink hover:border-accent"
                  }`}
                >
                  <span>{p.label}</span>
                  <span className="ml-1.5 text-muted">
                    ({p.visitedCount} visited · {p.listsCount} lists · {p.recommendedCount} recs)
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-line/70 pt-2.5 space-y-1.5">
            <h4 className="text-xs font-bold text-ink">
              ✨ Graph Recommendation Paths (Taste Twins)
            </h4>
            {graph.graphRecommendations.length === 0 ? (
              <p className="text-[11px] text-muted">
                Rate or sync a few visited spots to unlock Taste-Twin recommendation paths across lists &amp; creators.
              </p>
            ) : (
              <div className="sm:max-h-32 sm:overflow-y-auto space-y-1.5">
                {graph.graphRecommendations.slice(0, 6).map((rec) => (
                  <div
                    key={rec.venueId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-ink truncate">
                        {rec.venueName}{" "}
                        <span className="font-normal text-muted">
                          ({rec.neighborhood} · {rec.placeType})
                        </span>
                      </p>
                      <p className="text-[10.5px] text-muted truncate">
                        Path: {rec.pathLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectVenue(rec.venueId)}
                      className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] shrink-0 rounded-lg bg-accent px-2.5 py-1 text-[10.5px] font-semibold text-white"
                    >
                      Open
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
