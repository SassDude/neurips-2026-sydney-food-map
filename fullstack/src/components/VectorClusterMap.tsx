"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import type { ExpressionSpecification } from "@maplibre/maplibre-gl-style-spec";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Venue, VenueReviewStats } from "@/lib/types";
import { computeBench } from "@/lib/bench";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { getCityClock } from "@/lib/hours";
import type { ResolvedTheme } from "@/lib/theme";
import { hasOpenModal } from "./ModalShell";

export type MapStyleId = "positron" | "liberty" | "dark";

export interface MapViewport {
  center: [number, number];
  zoom: number;
}

export interface MapBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

const STYLE_URLS: Record<MapStyleId, string> = {
  positron: "https://tiles.openfreemap.org/styles/positron",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark"
};

const MAP_PALETTE = {
  tonightHaloStroke: "#0F9D58",
  hqFill: "#1D4ED8",
  savedFill: "#63233D",
  beenFill: "#0F766E",
  aTierStroke: "#63233D",
  aTierText: "#181614",
  light: {
    aTierFill: "#FFDFB9",
    clusterSmallFill: "#181614",
    clusterMediumFill: "#24201E",
    clusterLargeFill: "#332D29",
    clusterStroke: "#FFFFFF",
    clusterText: "#FFFFFF",
    clusterRing: "rgba(24, 22, 20, 0.14)",
    sTierFill: "#0D7A43",
    dotFill: "#5C544E",
    dotStroke: "#FFFFFF",
    closedFill: "#57514C",
    closedStroke: "#D6D3D1",
    pinStroke: "#FFFFFF",
    selectedRing: "#141B17",
    selectedHaloFill: "#63233D",
    selectedHaloStroke: "#63233D",
    gpsFill: "#63233D",
    gpsStroke: "#63233D",
    nameText: "#141B17",
    nameHalo: "#FFFFFF"
  },
  dark: {
    aTierFill: "#D6CFC5",
    clusterSmallFill: "#5C4D43",
    clusterMediumFill: "#735F52",
    clusterLargeFill: "#8C6F5C",
    clusterStroke: "#D8CFC4",
    clusterText: "#FFFFFF",
    clusterRing: "rgba(247, 244, 239, 0.28)",
    sTierFill: "#198754",
    dotFill: "#9C8D7E",
    dotStroke: "#1A1714",
    closedFill: "#6E655E",
    closedStroke: "#78716C",
    pinStroke: "#F7F4EF",
    selectedRing: "#FDE047",
    selectedHaloFill: "#EE6286",
    selectedHaloStroke: "#FF9BB5",
    gpsFill: "#C22758",
    gpsStroke: "#E0557A",
    nameText: "#F5F8F6",
    nameHalo: "#070B09"
  }
} as const;

export interface UncoveredMapNotice {
  areaLabel: string;
  status: "metro_edge" | "uncovered";
  nearestDistKm: number;
  nearestCityName: string;
  onRequestArea: () => void;
  onJumpToCity: () => void;
}

interface VectorClusterMapProps {
  city?: CitySlug;
  venues: Venue[];
  selectedVenueId: string | null;
  onSelectVenue: (venue: Venue) => void;
  userLocation: { lat: number; lng: number } | null;
  maxDistanceKm: number | null;
  fullHeight?: boolean;
  heightClass?: string;
  tonightAvailableIds?: Set<string>;
  tablesTonightActive?: boolean;
  tablesTonightDayLabel?: string;
  resolvedTheme?: ResolvedTheme;
  locationFocusSeq?: number;
  liveAreaLabel?: string | null;
  manualArea?: boolean;
  locating?: boolean;
  onLocateMe?: () => void;
  onExpandMap?: () => void;
  reviewStatsByVenue?: Record<string, VenueReviewStats>;
  savedIds?: Set<string>;
  triedIds?: Set<string>;
  uncoveredNotice?: UncoveredMapNotice | null;
  nowDate?: Date;
  styleMode?: MapStyleId;
  onStyleModeChange?: (mode: MapStyleId) => void;
  initialViewport?: MapViewport | null;
  onViewportChange?: (vp: MapViewport) => void;
  onSearchArea?: (bounds: MapBounds) => void;
  areaFilterActive?: boolean;
  onClearAreaFilter?: () => void;
}

function createCircleGeoJson(
  lat: number,
  lng: number,
  radiusKm: number
): GeoJSON.FeatureCollection {
  const points = 64;
  const coords: [number, number][] = [];
  const dLat = radiusKm / 111.32;
  const dLng = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= points; i++) {
    const theta = (i / points) * Math.PI * 2;
    coords.push([lng + dLng * Math.cos(theta), lat + dLat * Math.sin(theta)]);
  }
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: [coords] }
      }
    ]
  };
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getMotionDuration(ms: number): number {
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    return 0;
  }
  return ms;
}

export function VectorClusterMap({
  city = "sydney",
  venues,
  selectedVenueId,
  onSelectVenue,
  userLocation,
  maxDistanceKm,
  fullHeight = false,
  heightClass,
  tonightAvailableIds,
  tablesTonightActive = false,
  tablesTonightDayLabel = "Tonight",
  resolvedTheme = "light",
  locationFocusSeq = 0,
  liveAreaLabel = null,
  manualArea = false,
  locating = false,
  onLocateMe,
  onExpandMap,
  reviewStatsByVenue,
  savedIds,
  triedIds,
  uncoveredNotice = null,
  nowDate,
  styleMode: controlledStyleMode,
  onStyleModeChange,
  initialViewport = null,
  onViewportChange,
  onSearchArea,
  areaFilterActive = false,
  onClearAreaFilter
}: VectorClusterMapProps) {
  const cfg = CITY_CONFIGS[city];
  const helpId = React.useId();
  const legendId = React.useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const lastFocusedSeqRef = useRef<number>(0);
  const lastCityRef = useRef<CitySlug>(city);
  const cityRef = useRef<CitySlug>(city);
  const lastThemeRef = useRef<ResolvedTheme>(resolvedTheme);
  const manualStyleOverrideRef = useRef(false);
  const clusterClickSeqRef = useRef(0);
  const lastSelectedVenueIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const fullHeightRef = useRef(fullHeight);
  const isCompactMap = Boolean(heightClass);
  const isCompactMapRef = useRef(isCompactMap);
  const [uncontrolledStyleMode, setUncontrolledStyleMode] = useState<MapStyleId>(() =>
    resolvedTheme === "dark" ? "dark" : "positron"
  );
  const styleMode = controlledStyleMode ?? uncontrolledStyleMode;
  const onStyleModeChangeRef = useRef(onStyleModeChange);
  const setStyleMode = (nextMode: MapStyleId) => {
    if (controlledStyleMode === undefined) {
      setUncontrolledStyleMode(nextMode);
    }
    onStyleModeChangeRef.current?.(nextMode);
  };
  const handleUserStyleSelect = (nextMode: MapStyleId) => {
    manualStyleOverrideRef.current = true;
    setStyleMode(nextMode);
  };
  const [legendOpen, setLegendOpen] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [styleSeq, setStyleSeq] = useState(0);
  const [areaDirty, setAreaDirty] = useState(false);
  const clearAreaRef = useRef<HTMLButtonElement>(null);
  const legendRef = useRef<HTMLDivElement | null>(null);
  const legendBtnRef = useRef<HTMLButtonElement | null>(null);
  const styleModeRef = useRef<MapStyleId>(styleMode);
  const appliedStyleRef = useRef<MapStyleId | null>(styleMode);
  const onViewportChangeRef = useRef(onViewportChange);
  const onSearchAreaRef = useRef(onSearchArea);

  useEffect(() => {
    cityRef.current = city;
    fullHeightRef.current = fullHeight;
    isCompactMapRef.current = isCompactMap;
    styleModeRef.current = styleMode;
    onViewportChangeRef.current = onViewportChange;
    onSearchAreaRef.current = onSearchArea;
    onStyleModeChangeRef.current = onStyleModeChange;
  }, [city, fullHeight, isCompactMap, styleMode, onViewportChange, onSearchArea, onStyleModeChange]);

  useEffect(() => {
    clusterClickSeqRef.current += 1;
  }, [city, styleMode]);

  useEffect(() => {
    if (!legendOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (legendRef.current && !legendRef.current.contains(e.target as Node)) {
        setLegendOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (hasOpenModal()) return;
        e.preventDefault();
        e.stopPropagation();
        setLegendOpen(false);
        legendBtnRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [legendOpen]);

  useEffect(() => {
    if (controlledStyleMode !== undefined) return;
    if (lastThemeRef.current !== resolvedTheme) {
      lastThemeRef.current = resolvedTheme;
      manualStyleOverrideRef.current = false;
      setStyleMode(resolvedTheme === "dark" ? "dark" : "positron");
    }
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
      return;
    }
    const syncFromDom = () => {
      if (manualStyleOverrideRef.current) return;
      const isDomDark = document.documentElement.classList.contains("dark");
      setUncontrolledStyleMode((prev) => {
        if (isDomDark && prev !== "dark") return "dark";
        if (!isDomDark && prev === "dark") return "positron";
        return prev;
      });
    };
    syncFromDom();
    const observer = new MutationObserver(syncFromDom);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"]
    });
    return () => observer.disconnect();
  }, [resolvedTheme, controlledStyleMode]);

  const venuesById = useMemo(() => {
    const map = new Map<string, Venue>();
    venues.forEach((v) => map.set(v.id, v));
    return map;
  }, [venues]);
  const venuesByIdRef = useRef(venuesById);
  const onSelectVenueRef = useRef(onSelectVenue);

  useEffect(() => {
    venuesByIdRef.current = venuesById;
    onSelectVenueRef.current = onSelectVenue;
  }, [venuesById, onSelectVenue]);

  const scores = useMemo(
    () => venues.map((v) => computeBench(v, reviewStatsByVenue?.[v.id]).score),
    [venues, reviewStatsByVenue]
  );
  const geojson = useMemo<GeoJSON.FeatureCollection>(() => {
    return {
      type: "FeatureCollection",
      features: venues.map((v, index) => {
        const score = scores[index];
        const isHq = v.tier === "hq";
        const isClosed = v.business_status === "CLOSED_PERMANENTLY";
        const isSaved = Boolean(savedIds?.has(v.id));
        const isVisited = Boolean(triedIds?.has(v.id));
        const isSTier = !isHq && !isClosed && score >= 82;
        const isATier = !isHq && !isClosed && score >= 70 && score < 82;
        const pinLabel = isClosed
          ? "✕"
          : isHq
            ? "★"
            : isVisited
              ? "✓"
              : isSaved
                ? "♥"
                : isSTier || isATier
                  ? String(score)
                  : "";
        return {
          type: "Feature",
          properties: {
            id: v.id,
            name: v.name,
            is_hq: isHq ? 1 : 0,
            is_closed: isClosed ? 1 : 0,
            has_tonight_table: tonightAvailableIds?.has(v.id) ? 1 : 0,
            is_s_tier: isSTier ? 1 : 0,
            is_a_tier: isATier ? 1 : 0,
            is_saved: isSaved ? 1 : 0,
            is_visited: isVisited ? 1 : 0,
            label: pinLabel
          },
          geometry: {
            type: "Point",
            coordinates: [v.lng, v.lat]
          }
        };
      })
    };
  }, [venues, scores, tonightAvailableIds, savedIds, triedIds]);
  const geojsonRef = useRef(geojson);
  const uploadedDataRef = useRef<GeoJSON.FeatureCollection | null>(null);

  useEffect(() => {
    geojsonRef.current = geojson;
  }, [geojson]);

  const addDataLayers = (map: maplibregl.Map, styleId: MapStyleId) => {
    if (map.getSource("venues")) return;
    const isDarkMap = styleId === "dark";
    const palette = isDarkMap ? MAP_PALETTE.dark : MAP_PALETTE.light;

    if (isDarkMap) {
      try {
        const styleLayers = map.getStyle()?.layers || [];
        for (const layer of styleLayers) {
          if (
            "source" in layer &&
            (layer.source === "venues" ||
              layer.source === "gps-radius" ||
              layer.source === "selected-venue")
          ) {
            continue;
          }
          const lid = layer.id.toLowerCase();
          if (layer.type === "fill" && lid.includes("water")) {
            try {
              map.setPaintProperty(layer.id, "fill-color", "#132334");
            } catch {
              // Ignore basemap paint mismatch
            }
          } else if (
            layer.type === "line" &&
            (lid.includes("road") ||
              lid.includes("highway") ||
              lid.includes("street") ||
              lid.includes("motorway") ||
              lid.includes("trunk") ||
              lid.includes("primary"))
          ) {
            try {
              map.setPaintProperty(layer.id, "line-opacity", 0.85);
            } catch {
              // Ignore basemap paint mismatch
            }
          } else if (
            layer.type === "symbol" &&
            layer.layout &&
            "text-field" in layer.layout
          ) {
            try {
              map.setPaintProperty(layer.id, "text-color", "#D5DFD8");
              map.setPaintProperty(layer.id, "text-halo-color", "#090D0B");
              map.setPaintProperty(layer.id, "text-halo-width", 1.5);
            } catch {
              // Ignore basemap paint mismatch
            }
          }
        }
      } catch {
        // Ignore style inspection errors
      }
    }

    map.addSource("venues", {
      type: "geojson",
      data: geojsonRef.current,
      cluster: true,
      clusterMaxZoom: 15,
      clusterRadius: 48,
      clusterProperties: {
        tonight_count: ["+", ["get", "has_tonight_table"]]
      }
    });

    uploadedDataRef.current = geojsonRef.current;

    map.addSource("gps-radius", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] }
    });

    map.addSource("selected-venue", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] }
    });

    map.addLayer({
      id: "gps-radius-fill",
      type: "fill",
      source: "gps-radius",
      paint: {
        "fill-color": palette.gpsFill,
        "fill-opacity": isDarkMap ? 0.14 : 0.08
      }
    });
    map.addLayer({
      id: "gps-radius-stroke",
      type: "line",
      source: "gps-radius",
      paint: {
        "line-color": palette.gpsStroke,
        "line-width": 1.6,
        "line-dasharray": [3, 3]
      }
    });

    map.addLayer({
      id: "selected-venue-halo",
      type: "circle",
      source: "selected-venue",
      minzoom: 14,
      paint: {
        "circle-radius": 20,
        "circle-color": palette.selectedHaloFill,
        "circle-opacity": isDarkMap ? 0.28 : 0.22,
        "circle-stroke-width": 2.5,
        "circle-stroke-color": palette.selectedHaloStroke
      }
    });

    // Leave room for the availability star without enlarging ordinary pins.
    const compactRadius = (base: number): ExpressionSpecification => [
      "+",
      ["step", ["get", "point_count"], base, 10, base + 3, 30, base + 6],
      ["case", [">", ["get", "tonight_count"], 0], 3, 0]
    ];
    map.addLayer({
      id: "clusters-ring",
      type: "circle",
      source: "venues",
      filter: ["has", "point_count"],
      paint: {
        "circle-radius": isCompactMapRef.current
          ? compactRadius(15)
          : ["step", ["get", "point_count"], 20, 10, 24, 30, 28],
        "circle-color": palette.clusterRing
      }
    });

    map.addLayer({
      id: "clusters",
      type: "circle",
      source: "venues",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": [
          "case",
          [">", ["get", "tonight_count"], 0],
          palette.sTierFill,
          [
            "step",
            ["get", "point_count"],
            palette.clusterSmallFill,
            10,
            palette.clusterMediumFill,
            30,
            palette.clusterLargeFill
          ]
        ],
        "circle-opacity": 0.96,
        "circle-radius": isCompactMapRef.current
          ? compactRadius(11)
          : ["step", ["get", "point_count"], 16, 10, 20, 30, 24],
        "circle-stroke-width": isDarkMap ? 2 : 2.5,
        "circle-stroke-opacity": 0.96,
        "circle-stroke-color": [
          "case",
          [">", ["get", "tonight_count"], 0],
          MAP_PALETTE.tonightHaloStroke,
          palette.clusterStroke
        ]
      }
    });

    map.addLayer({
      id: "cluster-count",
      type: "symbol",
      source: "venues",
      filter: ["has", "point_count"],
      layout: {
        "text-field": [
          "format",
          ["case", [">", ["get", "tonight_count"], 0], "★", ""],
          { "font-scale": 0.7 },
          ["to-string", ["get", "point_count_abbreviated"]],
          {}
        ],
        "text-font": ["Noto Sans Bold"],
        "text-size": isCompactMapRef.current ? 13 : 14,
        "text-allow-overlap": true
      },
      paint: {
        "text-color": palette.clusterText,
        "text-halo-color": "#181614",
        "text-halo-width": 1
      }
    });

    map.addLayer({
      id: "unclustered-halo",
      type: "circle",
      source: "venues",
      filter: [
        "all",
        ["!", ["has", "point_count"]],
        ["!=", ["get", "is_closed"], 1],
        ["==", ["get", "has_tonight_table"], 1]
      ],
      paint: {
        "circle-radius": 14.5,
        "circle-color": isDarkMap ? "rgba(15, 157, 88, 0.24)" : "rgba(15, 157, 88, 0.16)",
        "circle-stroke-width": 2,
        "circle-stroke-color": MAP_PALETTE.tonightHaloStroke
      }
    });

    map.addLayer({
      id: "unclustered-point",
      type: "circle",
      source: "venues",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": [
          "case",
          ["==", ["get", "is_closed"], 1],
          palette.closedFill,
          ["==", ["get", "is_hq"], 1],
          MAP_PALETTE.hqFill,
          ["==", ["get", "is_visited"], 1],
          MAP_PALETTE.beenFill,
          ["==", ["get", "is_saved"], 1],
          MAP_PALETTE.savedFill,
          ["==", ["get", "is_s_tier"], 1],
          palette.sTierFill,
          ["==", ["get", "is_a_tier"], 1],
          palette.aTierFill,
          palette.dotFill
        ],
        "circle-opacity": [
          "case",
          ["==", ["get", "is_closed"], 1],
          0.9,
          1
        ],
        "circle-radius": [
          "case",
          ["==", ["get", "is_closed"], 1],
          8,
          ["==", ["get", "is_hq"], 1],
          12,
          ["==", ["get", "is_visited"], 1],
          11.5,
          ["==", ["get", "is_saved"], 1],
          11.5,
          ["==", ["get", "is_s_tier"], 1],
          11.5,
          ["==", ["get", "is_a_tier"], 1],
          11,
          7
        ],
        "circle-stroke-width": [
          "case",
          ["==", ["get", "is_closed"], 1],
          1.5,
          [
            "any",
            ["==", ["get", "is_hq"], 1],
            ["==", ["get", "is_saved"], 1],
            ["==", ["get", "is_visited"], 1],
            ["==", ["get", "is_s_tier"], 1],
            ["==", ["get", "is_a_tier"], 1]
          ],
          2,
          1.5
        ],
        "circle-stroke-opacity": [
          "case",
          ["==", ["get", "is_closed"], 1],
          0.9,
          1
        ],
        "circle-stroke-color": [
          "case",
          ["==", ["get", "is_closed"], 1],
          palette.closedStroke,
          [
            "any",
            ["==", ["get", "is_hq"], 1],
            ["==", ["get", "is_saved"], 1],
            ["==", ["get", "is_visited"], 1],
            ["==", ["get", "is_s_tier"], 1]
          ],
          palette.pinStroke,
          ["==", ["get", "is_a_tier"], 1],
          MAP_PALETTE.aTierStroke,
          palette.dotStroke
        ]
      }
    });

    map.addLayer({
      id: "selected-venue-ring",
      type: "circle",
      source: "selected-venue",
      minzoom: 14,
      paint: {
        "circle-radius": 15,
        "circle-color": "rgba(0, 0, 0, 0)",
        "circle-stroke-width": 2.5,
        "circle-stroke-color": palette.selectedRing
      }
    });

    map.addLayer({
      id: "unclustered-badge",
      type: "symbol",
      source: "venues",
      filter: ["!", ["has", "point_count"]],
      layout: {
        "text-field": ["get", "label"],
        "text-font": ["Noto Sans Bold"],
        "text-size": [
          "case",
          ["==", ["get", "is_closed"], 1],
          9,
          ["==", ["get", "is_hq"], 1],
          11,
          9.5
        ],
        "text-allow-overlap": true
      },
      paint: {
        "text-color": [
          "case",
          [
            "any",
            ["==", ["get", "is_closed"], 1],
            ["==", ["get", "is_hq"], 1],
            ["==", ["get", "is_saved"], 1],
            ["==", ["get", "is_visited"], 1],
            ["==", ["get", "is_s_tier"], 1]
          ],
          "#FFFFFF",
          MAP_PALETTE.aTierText
        ],
        "text-opacity": 1
      }
    });

    map.addLayer({
      id: "unclustered-name",
      type: "symbol",
      source: "venues",
      minzoom: 13.4,
      filter: ["!", ["has", "point_count"]],
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 13,
        "text-offset": [0, 1.65],
        "text-anchor": "top",
        "text-max-width": 12
      },
      paint: {
        "text-color": palette.nameText,
        "text-halo-color": palette.nameHalo,
        "text-halo-width": isDarkMap ? 2.2 : 1.8
      }
    });
  };

  useEffect(() => {
    mountedRef.current = true;
    const container = containerRef.current;
    if (!container) return;

    const initialCenter: [number, number] = initialViewport
      ? initialViewport.center
      : userLocation
        ? [userLocation.lng, userLocation.lat]
        : fullHeight
          ? [cfg.mapCenter[0], cfg.mapCenter[1] - 0.006]
          : cfg.mapCenter;
    const initialZoom = initialViewport
      ? initialViewport.zoom
      : userLocation
        ? uncoveredNotice
          ? 12.2
          : maxDistanceKm === 5
            ? 12.5
            : 13.7
        : isCompactMap
          ? Math.max(10.2, cfg.mapZoom - 1.05)
          : !fullHeight
            ? Math.max(10.5, cfg.mapZoom - 0.35)
            : cfg.mapZoom - 0.25;

    const map = new maplibregl.Map({
      container,
      style: STYLE_URLS[styleModeRef.current],
      center: initialCenter,
      zoom: initialZoom,
      attributionControl: false
    });
    const mapPadding = isCompactMap
      ? { top: 44, bottom: 32, left: 28, right: 44 }
      : { top: 52, bottom: fullHeightRef.current ? 112 : 60, left: 16, right: 16 };
    map.setPadding(mapPadding);

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "bottom-right"
    );
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right"
    );

    const collapseAttribution = () => {
      for (const el of container.querySelectorAll(".maplibregl-ctrl-attrib.maplibregl-compact-show")) {
        el.classList.remove("maplibregl-compact-show");
        if (el instanceof HTMLDetailsElement) {
          el.open = false;
        }
      }
    };

    const mountLayers = () => {
      if (!mountedRef.current || mapRef.current !== map) return;
      addDataLayers(map, styleModeRef.current);
      collapseAttribution();
      setMapReady(true);
      setStyleSeq((n) => n + 1);
    };
    map.on("style.load", mountLayers);
    map.once("load", () => {
      collapseAttribution();
      map.setPadding(mapPadding);
    });

    let userInteracting = false;
    const markUserInteraction = (e: { originalEvent?: unknown }) => {
      if (e?.originalEvent) userInteracting = true;
    };
    map.on("dragstart", markUserInteraction);
    map.on("zoomstart", markUserInteraction);
    map.on("dragend", (e) => {
      if (e?.originalEvent) userInteracting = true;
    });
    map.on("zoomend", (e) => {
      if (e?.originalEvent) userInteracting = true;
    });
    map.on("moveend", (e) => {
      const c = map.getCenter();
      onViewportChangeRef.current?.({
        center: [c.lng, c.lat],
        zoom: map.getZoom()
      });
      if (userInteracting || e?.originalEvent) {
        userInteracting = false;
        if (fullHeightRef.current && onSearchAreaRef.current) {
          setAreaDirty(true);
        }
      }
    });

    const getClickPad = () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(pointer: coarse)")?.matches
        ? 16
        : 6;

    map.on("click", async (e) => {
      const pad = getClickPad();
      const bbox: [maplibregl.PointLike, maplibregl.PointLike] = [
        [e.point.x - pad, e.point.y - pad],
        [e.point.x + pad, e.point.y + pad]
      ];
      if (map.getLayer("clusters")) {
        const clusterFeatures = map.queryRenderedFeatures(bbox, {
          layers: ["clusters"]
        });
        const firstCluster = clusterFeatures[0];
        const clusterId = firstCluster?.properties?.cluster_id;
        if (clusterId !== undefined) {
          const source = map.getSource("venues") as
            | maplibregl.GeoJSONSource
            | undefined;
          if (!source) return;
          const clickSeq = ++clusterClickSeqRef.current;
          const clickCity = cityRef.current;
          const clickStyle = styleModeRef.current;
          try {
            const zoom = await source.getClusterExpansionZoom(Number(clusterId));
            if (
              !mountedRef.current ||
              mapRef.current !== map ||
              clusterClickSeqRef.current !== clickSeq ||
              cityRef.current !== clickCity ||
              styleModeRef.current !== clickStyle
            ) {
              return;
            }
            const geom = firstCluster.geometry as GeoJSON.Point;
            map.easeTo({
              center: geom.coordinates as [number, number],
              zoom: Math.min(zoom + 0.6, 17),
              duration: getMotionDuration(420)
            });
          } catch {
            // Ignore transient cluster query error
          }
          return;
        }
      }
      const clickableLayers = [
        "unclustered-point",
        "unclustered-halo",
        "unclustered-name"
      ].filter((id) => Boolean(map.getLayer(id)));
      if (clickableLayers.length === 0) return;
      const features = map.queryRenderedFeatures(bbox, {
        layers: clickableLayers
      });
      const feat = features[0];
      const id = feat?.properties?.id as string | undefined;
      if (!id) return;
      const venue = venuesByIdRef.current.get(id);
      if (venue) onSelectVenueRef.current(venue);
    });

    // MapLibre hit-tests once per delegated listener on each mouse move.
    const hoverLayers = [
      "clusters",
      "unclustered-point",
      "unclustered-halo",
      "unclustered-name"
    ];
    map.on("mouseenter", hoverLayers, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", hoverLayers, () => {
      map.getCanvas().style.cursor = "";
    });

    let resizeRafId: number | null = null;
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            if (resizeRafId !== null) cancelAnimationFrame(resizeRafId);
            resizeRafId = requestAnimationFrame(() => {
              resizeRafId = null;
              if (!mountedRef.current || mapRef.current !== map) return;
              map.resize();
            });
          })
        : null;
    resizeObserver?.observe(container);

    mapRef.current = map;
    return () => {
      mountedRef.current = false;
      if (resizeRafId !== null) {
        cancelAnimationFrame(resizeRafId);
        resizeRafId = null;
      }
      resizeObserver?.disconnect();
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      appliedStyleRef.current = styleModeRef.current;
      lastCityRef.current = cityRef.current;
      lastSelectedVenueIdRef.current = null;
      lastFocusedSeqRef.current = 0;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas();
    canvas?.setAttribute("aria-label", `${cfg.name} dining map`);
    canvas?.setAttribute("aria-describedby", helpId);
  }, [cfg.name, helpId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || appliedStyleRef.current === styleMode) return;
    appliedStyleRef.current = styleMode;
    setMapReady(false);
    let settled = false;
    const recover = () => {
      if (settled || !mountedRef.current || mapRef.current !== map) return;
      settled = true;
      try {
        if (!map.getSource("venues")) {
          addDataLayers(map, styleModeRef.current);
        }
      } catch {
        // Style still loading or unavailable; unblock mapReady
      }
      setMapReady(true);
      setStyleSeq((n) => n + 1);
    };
    const onStyleLoad = () => {
      settled = true;
      map.off("error", onError);
      clearTimeout(timer);
    };
    const onError = () => {
      if (map.isStyleLoaded()) {
        recover();
      }
    };
    map.once("style.load", onStyleLoad);
    map.on("error", onError);
    const timer = setTimeout(recover, 6000);
    try {
      map.setStyle(STYLE_URLS[styleMode]);
    } catch {
      appliedStyleRef.current = null;
      map.off("style.load", onStyleLoad);
      map.off("error", onError);
      clearTimeout(timer);
      recover();
    }
    return () => {
      map.off("style.load", onStyleLoad);
      map.off("error", onError);
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    // addSource already sent the initial collection to the clustering worker.
    if (uploadedDataRef.current === geojson) return;
    const src = map.getSource<maplibregl.GeoJSONSource>("venues");
    if (!src) return;
    src.setData(geojson);
    uploadedDataRef.current = geojson;
  }, [geojson, mapReady, styleSeq]);

  useEffect(() => {
    setAreaDirty(false);
  }, [city]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (lastCityRef.current === city) return;
    lastCityRef.current = city;
    setAreaDirty(false);
    const [cLng, cLat] = cfg.mapCenter;
    const nearNewCity = Boolean(
      userLocation &&
        haversineKm(userLocation.lat, userLocation.lng, cLat, cLng) <= 80
    );
    map.easeTo({
      center:
        nearNewCity && userLocation
          ? [userLocation.lng, userLocation.lat]
          : fullHeight
            ? [cLng, cLat - 0.006]
            : cfg.mapCenter,
      zoom: nearNewCity
        ? maxDistanceKm === 5
          ? 12.5
          : 13.7
        : isCompactMap
          ? Math.max(10.2, cfg.mapZoom - 1.05)
          : !fullHeight
            ? Math.max(10.5, cfg.mapZoom - 0.35)
            : cfg.mapZoom - 0.25,
      duration: getMotionDuration(500)
    });
  }, [
    city,
    cfg.mapCenter,
    cfg.mapZoom,
    mapReady,
    userLocation,
    maxDistanceKm,
    isCompactMap,
    fullHeight
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!selectedVenueId) {
      lastSelectedVenueIdRef.current = null;
      return;
    }
    if (lastSelectedVenueIdRef.current === selectedVenueId) return;
    const v = venuesByIdRef.current.get(selectedVenueId);
    if (v) {
      lastSelectedVenueIdRef.current = selectedVenueId;
      map.easeTo({
        center: [v.lng, v.lat],
        zoom: Math.max(map.getZoom(), 15.5),
        duration: getMotionDuration(450)
      });
    }
  }, [selectedVenueId, venuesById, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("selected-venue") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;
    const v = selectedVenueId ? venuesById.get(selectedVenueId) : undefined;
    if (!v) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    src.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { id: v.id },
          geometry: { type: "Point", coordinates: [v.lng, v.lat] }
        }
      ]
    });
  }, [selectedVenueId, venuesById, mapReady, styleSeq]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const radiusSrc = map.getSource("gps-radius") as
      | maplibregl.GeoJSONSource
      | undefined;

    if (userLocation) {
      const nextTitle = liveAreaLabel
        ? `${manualArea ? "Search area" : "Your location"} (${liveAreaLabel})`
        : "Your live location";
      if (userMarkerRef.current) {
        userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat]);
        const el = userMarkerRef.current.getElement();
        el.title = nextTitle;
        el.setAttribute("aria-label", nextTitle);
      } else {
        const el = document.createElement("div");
        el.className =
          "w-4 h-4 rounded-full bg-accent border-2 border-white shadow-md ring-4 ring-accent/35";
        el.setAttribute("role", "img");
        el.title = nextTitle;
        el.setAttribute("aria-label", nextTitle);
        userMarkerRef.current = new maplibregl.Marker({ element: el })
          .setLngLat([userLocation.lng, userLocation.lat])
          .addTo(map);
      }

      const circleKm = maxDistanceKm ?? (uncoveredNotice ? 5 : null);
      if (radiusSrc && circleKm) {
        radiusSrc.setData(
          createCircleGeoJson(userLocation.lat, userLocation.lng, circleKm)
        );
      } else if (radiusSrc) {
        radiusSrc.setData({ type: "FeatureCollection", features: [] });
      }
    } else {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      if (radiusSrc) {
        radiusSrc.setData({ type: "FeatureCollection", features: [] });
      }
    }
  }, [userLocation, maxDistanceKm, mapReady, styleSeq, liveAreaLabel, uncoveredNotice, manualArea]);

  useEffect(() => {
    return () => {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (locationFocusSeq <= 0 || locationFocusSeq === lastFocusedSeqRef.current) {
      return;
    }
    lastFocusedSeqRef.current = locationFocusSeq;
    if (!userLocation) {
      map.flyTo({ center: cfg.mapCenter, zoom: cfg.mapZoom, duration: getMotionDuration(500) });
      return;
    }
    const targetZoom = uncoveredNotice
      ? 12.2
      : maxDistanceKm === 5
        ? 12.5
        : maxDistanceKm === 3
          ? 13.1
          : 13.8;
    map.flyTo({
      center: [userLocation.lng, userLocation.lat],
      zoom: targetZoom,
      duration: getMotionDuration(650)
    });
  }, [locationFocusSeq, userLocation, mapReady, maxDistanceKm, uncoveredNotice]);

  const legendPalette = styleMode === "dark" ? MAP_PALETTE.dark : MAP_PALETTE.light;
  const hasHqVenue = useMemo(
    () => venues.some((v) => v.tier === "hq"),
    [venues]
  );
  const handleSearchAreaClick = () => {
    const map = mapRef.current;
    if (!map || !onSearchArea) return;
    const b = map.getBounds();
    onSearchArea({
      north: b.getNorth(),
      south: b.getSouth(),
      east: b.getEast(),
      west: b.getWest()
    });
    setAreaDirty(false);
    requestAnimationFrame(() => {
      if (mapRef.current === map) (clearAreaRef.current ?? map.getCanvas()).focus({ preventScroll: true });
    });
  };

  const legendEntries = (
    <>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[8px] font-bold leading-none shrink-0"
          style={{
            backgroundColor: legendPalette.clusterSmallFill,
            color: legendPalette.clusterText,
            border: `2px solid ${legendPalette.clusterStroke}`
          }}
        >
          12
        </span>
        Cluster
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[7.5px] font-bold text-white leading-none shrink-0"
          style={{
            backgroundColor: legendPalette.sTierFill,
            border: `1.5px solid ${legendPalette.pinStroke}`
          }}
        >
          88
        </span>
        S-Tier 82+
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[7.5px] font-bold leading-none shrink-0"
          style={{
            backgroundColor: legendPalette.aTierFill,
            color: MAP_PALETTE.aTierText,
            border: `2px solid ${MAP_PALETTE.aTierStroke}`
          }}
        >
          79
        </span>
        A-Tier 70+
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
          style={{
            backgroundColor: legendPalette.dotFill,
            border: `1.5px solid ${legendPalette.dotStroke}`
          }}
        />
        Spot Dot
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[7px] font-bold text-white leading-none shrink-0"
          style={{
            backgroundColor: MAP_PALETTE.savedFill,
            border: `1.5px solid ${legendPalette.pinStroke}`
          }}
        >
          ♥
        </span>
        Want to Go ♥
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[7px] font-bold text-white leading-none shrink-0"
          style={{
            backgroundColor: MAP_PALETTE.beenFill,
            border: `1.5px solid ${legendPalette.pinStroke}`
          }}
        >
          ✓
        </span>
        Been ✓
      </span>
      {hasHqVenue && (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span
            className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[8px] font-bold text-white leading-none shrink-0"
            style={{
              backgroundColor: MAP_PALETTE.hqFill,
              border: `1.5px solid ${legendPalette.pinStroke}`
            }}
          >
            ★
          </span>
          HQ ★ ({cfg.hubName})
        </span>
      )}
      {tablesTonightActive && (
        <span className="inline-flex items-center gap-1.5 text-matcha-ink font-bold whitespace-nowrap">
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center w-4 h-4 rounded-full shrink-0 border-2 border-[#0F9D58]"
            style={{
              backgroundColor:
                styleMode === "dark"
                  ? "rgba(15, 157, 88, 0.24)"
                  : "rgba(15, 157, 88, 0.16)"
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: legendPalette.sTierFill }}
            />
          </span>
          Open {tablesTonightDayLabel}
        </span>
      )}
    </>
  );

  return (
    <div
      data-map-style={styleMode === "dark" ? "dark" : "light"}
      className={`relative w-full overflow-hidden rounded-2xl border border-line bg-muted-soft shadow-card ${
        heightClass ||
        (fullHeight
          ? "h-[calc(100dvh-285px-env(safe-area-inset-bottom))] min-h-[260px] max-h-[560px] [@media(max-height:500px)]:min-h-0 [@media(max-height:500px)]:h-[280px] [@media(min-height:501px)]:sm:h-[540px] lg:h-[calc(100dvh-235px)] lg:min-h-[460px] lg:max-h-[620px]"
          : "h-[clamp(280px,52dvh,460px)] sm:h-[540px] lg:h-[620px]")
      }`}
    >
      <div
        ref={containerRef}
        role="region"
        aria-label={`Interactive map of ${cfg.name} dining spots`}
        className="w-full h-full"
      />
      {!mapReady && (
        <div role="status" className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="rounded-full bg-surface px-4 py-2 text-sm text-ink shadow-card">Loading map…</span>
        </div>
      )}
      <span className="sr-only" role="status">{areaFilterActive ? `${venues.length} results in this area` : ""}</span>
      <p id={helpId} className="sr-only">
        {venues.length} {venues.length === 1 ? "spot" : "spots"}. Use arrow keys to pan,
        plus and minus to zoom. Browse and sort spots by keyboard in the Spot List.
      </p>

      {/* Top HUD Bar */}
      <div className="absolute left-2.5 right-2.5 top-2.5 z-30 flex items-start justify-between gap-2 pointer-events-none">
        <div ref={legendRef} className="pointer-events-auto relative min-w-0">
          <button
            ref={legendBtnRef}
            type="button"
            onClick={() => setLegendOpen((v) => !v)}
            aria-expanded={legendOpen}
            aria-controls={legendOpen ? legendId : undefined}
            aria-label="Toggle map legend"
            className="btn-press inline-flex items-center gap-1.5 rounded-full bg-surface/95 sm:backdrop-blur-md px-2.5 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] py-1 shadow-pill border border-line-strong text-[11px] font-semibold text-ink hover:border-ink whitespace-nowrap"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-subtle border border-line font-mono text-[10px] font-bold text-ink"
            >
              ?
            </span>
            <span>Legend</span>
          </button>
          {legendOpen && (
            <div
              id={legendId}
              role="region"
              aria-label="Map legend"
              className="relative z-30 mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-2xl border border-line-strong bg-surface/95 sm:backdrop-blur-md px-3 py-2.5 shadow-float text-[10.5px] font-semibold text-ink w-[min(275px,calc(100vw-40px))]"
            >
              {legendEntries}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0">
          {(userLocation || !isCompactMap) && (
            <div
              suppressHydrationWarning
              className="pointer-events-auto rounded-full bg-surface/95 sm:backdrop-blur-md px-2.5 py-1 min-h-[30px] inline-flex items-center border border-line-strong font-mono text-[10px] font-semibold text-muted tabular whitespace-nowrap max-w-[130px] sm:max-w-[210px] truncate"
            >
              {userLocation
                ? `📍 ${manualArea ? "Search" : "Live"} · ${liveAreaLabel || `${Math.abs(userLocation.lat).toFixed(2)}°, ${userLocation.lng.toFixed(2)}°`}`
                : getCityClock(city, nowDate).formattedTime}
            </div>
          )}

          {onExpandMap && !fullHeight && (
            <button
              type="button"
              onClick={onExpandMap}
              aria-label="Expand map to full view"
              title="Expand map to full view"
              className="btn-press pointer-events-auto inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface/95 sm:backdrop-blur-md px-2.5 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] py-1 shadow-pill text-[11px] font-semibold text-ink hover:border-accent whitespace-nowrap shrink-0"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="w-3.5 h-3.5 shrink-0"
                aria-hidden="true"
              >
                <path
                  d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Expand map</span>
            </button>
          )}
        </div>
      </div>

      {/* Floating Search this area pill */}
      {fullHeight && onSearchArea && !uncoveredNotice && (areaDirty || areaFilterActive) && (
        <div className="absolute left-1/2 top-14 -translate-x-1/2 z-10 flex items-center gap-1.5 pointer-events-none">
          {areaDirty && (
            <button
              type="button"
              onClick={handleSearchAreaClick}
              className="btn-press pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-line bg-ink px-3.5 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] text-[11px] font-bold text-ink-fg shadow-float hover:opacity-90 whitespace-nowrap"
            >
              Search this area
            </button>
          )}
          {areaFilterActive && onClearAreaFilter && (
            <button
              ref={clearAreaRef}
              type="button"
              onClick={() => {
                onClearAreaFilter();
                setAreaDirty(false);
                mapRef.current?.getCanvas().focus({ preventScroll: true });
              }}
              className="btn-press pointer-events-auto inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface/95 sm:backdrop-blur-md px-3 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] text-[11px] font-semibold text-ink shadow-pill hover:border-ink whitespace-nowrap"
            >
              Clear area
            </button>
          )}
        </div>
      )}

      {/* Uncovered / Missing Area Floating Overlay */}
      {uncoveredNotice && (
        <div className="anim-arc-in absolute left-2.5 right-2.5 top-14 z-20 rounded-2xl border border-accent/35 bg-surface/95 sm:backdrop-blur-md p-3 shadow-float flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-accent-ink">
                Area Not Mapped Yet
              </span>
              <span className="text-[11px] font-mono text-muted tabular">
                {uncoveredNotice.nearestDistKm} km from {uncoveredNotice.nearestCityName}
              </span>
            </div>
            <p className="text-xs font-semibold text-ink">
              We don&apos;t have spots mapped around{" "}
              <span className="text-accent font-bold">{uncoveredNotice.areaLabel}</span>{" "}
              yet. Request this area or jump to our nearest live city.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={uncoveredNotice.onRequestArea}
              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full bg-accent px-3 py-1.5 text-[11px] font-bold text-white hover:bg-accent-hover"
            >
              Request {uncoveredNotice.areaLabel}
            </button>
            <button
              type="button"
              onClick={uncoveredNotice.onJumpToCity}
              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border border-line-strong bg-subtle px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
            >
              Jump to {uncoveredNotice.nearestCityName}
            </button>
          </div>
        </div>
      )}

      {/* Style Switcher + Locate Me Bar */}
      <div className="absolute left-2 right-14 sm:left-2.5 sm:right-16 bottom-2.5 [@media(max-height:500px)]:bottom-1.5 z-10 flex flex-wrap items-center gap-1 min-[380px]:gap-1.5 pointer-events-none">
        {!isCompactMap && (
          <div
            role="group"
            aria-label="Map style"
            className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-line-strong bg-track p-0.5 shadow-pill text-[11px] font-semibold"
          >
            {(["positron", "liberty", "dark"] as MapStyleId[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={styleMode === s}
                onClick={() => handleUserStyleSelect(s)}
                className={`min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] px-2 min-[380px]:px-2.5 sm:px-3 py-1 rounded-full border transition ${
                  styleMode === s
                    ? "bg-segment-active text-ink shadow-sm border-line-strong"
                    : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {s === "positron" ? "Light" : s === "liberty" ? "Color" : "Dark"}
              </button>
            ))}
          </div>
        )}

        {onLocateMe && (
          <button
            type="button"
            onClick={onLocateMe}
            disabled={locating}
            aria-label={
              locating
                ? "Locating your position"
                : userLocation
                  ? "My Location — recenter map"
                  : "Locate Me — center map on my location"
            }
            title="Locate Me"
            className={`btn-press pointer-events-auto inline-flex items-center justify-center rounded-full border border-line-strong bg-surface/95 sm:backdrop-blur-md text-[11px] font-bold text-ink shadow-pill hover:border-accent disabled:opacity-60 ${
              isCompactMap
                ? "h-11 w-11 [@media(pointer:fine)]:sm:h-9 [@media(pointer:fine)]:sm:w-9"
                : "h-11 w-11 [@media(pointer:fine)]:sm:h-[36px] sm:w-auto sm:px-3 sm:gap-1.5"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${userLocation ? "text-accent" : "text-ink"} ${locating ? "animate-pulse" : ""}`}
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="4" />
              <path
                d="M12 2v3M12 19v3M2 12h3M19 12h3"
                strokeLinecap="round"
              />
            </svg>
            {!isCompactMap && (
              <span className="hidden sm:inline">
                {locating ? "Locating…" : userLocation ? "My Location" : "Locate Me"}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
