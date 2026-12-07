"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Venue } from "@/lib/types";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { getCityClock } from "@/lib/hours";
import type { ResolvedTheme } from "@/lib/theme";

type MapStyleId = "positron" | "liberty" | "dark";

const STYLE_URLS: Record<MapStyleId, string> = {
  positron: "https://tiles.openfreemap.org/styles/positron",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark"
};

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
  tonightAvailableIds?: Set<string>;
  tablesTonightActive?: boolean;
  tablesTonightDayLabel?: string;
  resolvedTheme?: ResolvedTheme;
  locationFocusSeq?: number;
  liveAreaLabel?: string | null;
  locating?: boolean;
  onLocateMe?: () => void;
  uncoveredNotice?: UncoveredMapNotice | null;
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

export function VectorClusterMap({
  city = "sydney",
  venues,
  selectedVenueId,
  onSelectVenue,
  userLocation,
  maxDistanceKm,
  fullHeight = false,
  tonightAvailableIds,
  tablesTonightActive = false,
  tablesTonightDayLabel = "Tonight",
  resolvedTheme = "light",
  locationFocusSeq = 0,
  liveAreaLabel = null,
  locating = false,
  onLocateMe,
  uncoveredNotice = null
}: VectorClusterMapProps) {
  const cfg = CITY_CONFIGS[city];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const lastFocusedSeqRef = useRef<number>(0);
  const lastThemeRef = useRef<ResolvedTheme>(resolvedTheme);
  const [mapStyle, setMapStyle] = useState<MapStyleId>(
    resolvedTheme === "dark" ? "dark" : "positron"
  );
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    if (lastThemeRef.current !== resolvedTheme) {
      lastThemeRef.current = resolvedTheme;
      setMapStyle(resolvedTheme === "dark" ? "dark" : "positron");
    }
  }, [resolvedTheme]);

  const venuesById = useMemo(() => {
    const map = new Map<string, Venue>();
    venues.forEach((v) => map.set(v.id, v));
    return map;
  }, [venues]);

  const geojson = useMemo<GeoJSON.FeatureCollection>(() => {
    return {
      type: "FeatureCollection",
      features: venues.map((v) => ({
        type: "Feature",
        properties: {
          id: v.id,
          name: v.name,
          citations: v.citations || 0,
          hot_30d: v.hot_30d ? 1 : 0,
          is_hq: v.tier === "hq" ? 1 : 0,
          is_closed: v.business_status === "CLOSED_PERMANENTLY" ? 1 : 0,
          has_deal: v.deal ? 1 : 0,
          has_tonight_table: tonightAvailableIds?.has(v.id) ? 1 : 0,
          has_owner_offer:
            v.ownerOffers && v.ownerOffers.length > 0 ? 1 : 0,
          rating: v.google_rating ?? 0,
          label:
            v.tier === "hq"
              ? cfg.hubShort
              : v.citations > 0
                ? `${v.citations}x`
                : v.google_rating
                  ? `${v.google_rating.toFixed(1)}`
                  : "1"
        },
        geometry: {
          type: "Point",
          coordinates: [v.lng, v.lat]
        }
      }))
    };
  }, [venues, cfg.hubShort, tonightAvailableIds]);

  const addDataLayers = (map: maplibregl.Map, styleId: MapStyleId) => {
    if (map.getSource("venues")) return;
    const isDarkMap = styleId === "dark";
    const strokeCol = isDarkMap ? "#141C18" : "#FFFFFF";

    map.addSource("venues", {
      type: "geojson",
      data: geojson,
      cluster: true,
      clusterMaxZoom: 15,
      clusterRadius: 46,
      clusterProperties: {
        total_recs: ["+", ["get", "citations"]],
        hot_count: ["+", ["get", "hot_30d"]],
        tonight_count: ["+", ["get", "has_tonight_table"]]
      }
    });

    map.addSource("gps-radius", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] }
    });

    map.addLayer({
      id: "gps-radius-fill",
      type: "fill",
      source: "gps-radius",
      paint: {
        "fill-color": isDarkMap ? "#E84B8A" : "#C8286B",
        "fill-opacity": isDarkMap ? 0.12 : 0.08
      }
    });
    map.addLayer({
      id: "gps-radius-stroke",
      type: "line",
      source: "gps-radius",
      paint: {
        "line-color": isDarkMap ? "#E84B8A" : "#C8286B",
        "line-width": 1.6,
        "line-dasharray": [3, 3]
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
          "#0F9D58",
          [">", ["get", "hot_count"], 0],
          isDarkMap ? "#E84B8A" : "#141B17",
          "#33433B"
        ],
        "circle-radius": [
          "step",
          ["get", "point_count"],
          21,
          5,
          25,
          15,
          30
        ],
        "circle-stroke-width": 3,
        "circle-stroke-color": strokeCol
      }
    });

    map.addLayer({
      id: "cluster-count",
      type: "symbol",
      source: "venues",
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["concat", ["get", "point_count_abbreviated"], " spots"],
        "text-font": ["Noto Sans Bold"],
        "text-size": 11,
        "text-allow-overlap": true
      },
      paint: {
        "text-color": "#FFFFFF"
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
          ["==", ["get", "is_hq"], 1],
          "#141B17",
          ["==", ["get", "is_closed"], 1],
          "#B91C1C",
          ["==", ["get", "has_tonight_table"], 1],
          "#0F9D58",
          ["==", ["get", "hot_30d"], 1],
          "#C8286B",
          ["==", ["get", "has_owner_offer"], 1],
          "#D97706",
          ["==", ["get", "has_deal"], 1],
          "#157347",
          "#33433B"
        ],
        "circle-radius": [
          "case",
          ["==", ["get", "is_hq"], 1],
          15,
          ["==", ["get", "has_tonight_table"], 1],
          14,
          [">=", ["get", "citations"], 3],
          14,
          12
        ],
        "circle-stroke-width": 2.5,
        "circle-stroke-color": [
          "case",
          ["==", ["get", "has_tonight_table"], 1],
          "#D1FAE5",
          strokeCol
        ]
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
        "text-size": 10,
        "text-allow-overlap": true
      },
      paint: {
        "text-color": "#FFFFFF"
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
        "text-size": 11,
        "text-offset": [0, 1.85],
        "text-anchor": "top",
        "text-max-width": 12
      },
      paint: {
        "text-color": isDarkMap ? "#ECF3EE" : "#141B17",
        "text-halo-color": isDarkMap ? "#0C110E" : "#FFFFFF",
        "text-halo-width": 1.8
      }
    });

    map.on("click", "clusters", async (e) => {
      const features = map.queryRenderedFeatures(e.point, {
        layers: ["clusters"]
      });
      const clusterId = features[0]?.properties?.cluster_id;
      const source = map.getSource("venues") as maplibregl.GeoJSONSource | undefined;
      if (!source || clusterId === undefined) return;
      try {
        const zoom = await source.getClusterExpansionZoom(Number(clusterId));
        const geom = features[0].geometry as GeoJSON.Point;
        map.easeTo({
          center: geom.coordinates as [number, number],
          zoom: Math.min(zoom + 0.6, 17),
          duration: 420
        });
      } catch {
        // Ignore transient cluster query error
      }
    });

    map.on("click", "unclustered-point", (e) => {
      const feat = e.features?.[0];
      const id = feat?.properties?.id as string | undefined;
      if (!id) return;
      const venue = venuesById.get(id);
      if (venue) onSelectVenue(venue);
    });

    for (const layer of ["clusters", "unclustered-point"]) {
      map.on("mouseenter", layer, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", layer, () => {
        map.getCanvas().style.cursor = "";
      });
    }
  };

  useEffect(() => {
    if (!containerRef.current) return;

    const initialCenter: [number, number] = userLocation
      ? [userLocation.lng, userLocation.lat]
      : cfg.mapCenter;
    const initialZoom = userLocation
      ? uncoveredNotice
        ? 12.2
        : maxDistanceKm === 5
          ? 12.5
          : 13.7
      : cfg.mapZoom;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE_URLS[mapStyle],
      center: initialCenter,
      zoom: initialZoom,
      attributionControl: false
    });

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "bottom-right"
    );
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-left"
    );

    const mountLayers = () => {
      addDataLayers(map, mapStyle);
      setMapReady(true);
    };
    map.on("style.load", mountLayers);
    map.on("load", mountLayers);

    mapRef.current = map;
    return () => {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapStyle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("venues") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(geojson);
  }, [geojson, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || userLocation) return;
    map.easeTo({
      center: cfg.mapCenter,
      zoom: cfg.mapZoom,
      duration: 500
    });
  }, [city, cfg.mapCenter, cfg.mapZoom, mapReady, userLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !selectedVenueId) return;
    const v = venuesById.get(selectedVenueId);
    if (v) {
      map.easeTo({
        center: [v.lng, v.lat],
        zoom: Math.max(map.getZoom(), 15),
        duration: 450
      });
    }
  }, [selectedVenueId, venuesById, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    userMarkerRef.current?.remove();
    userMarkerRef.current = null;

    const radiusSrc = map.getSource("gps-radius") as
      | maplibregl.GeoJSONSource
      | undefined;

    if (userLocation) {
      const el = document.createElement("div");
      el.className =
        "w-4 h-4 rounded-full bg-accent border-2 border-white shadow-md ring-4 ring-accent/35";
      el.title = liveAreaLabel ? `Your location (${liveAreaLabel})` : "Your live location";
      userMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([userLocation.lng, userLocation.lat])
        .addTo(map);

      const circleKm = maxDistanceKm ?? (uncoveredNotice ? 5 : null);
      if (radiusSrc && circleKm) {
        radiusSrc.setData(
          createCircleGeoJson(userLocation.lat, userLocation.lng, circleKm)
        );
      } else if (radiusSrc) {
        radiusSrc.setData({ type: "FeatureCollection", features: [] });
      }
    } else if (radiusSrc) {
      radiusSrc.setData({ type: "FeatureCollection", features: [] });
    }
  }, [userLocation, maxDistanceKm, mapReady, liveAreaLabel, uncoveredNotice]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !userLocation) return;
    if (locationFocusSeq <= 0 || locationFocusSeq === lastFocusedSeqRef.current) {
      return;
    }
    lastFocusedSeqRef.current = locationFocusSeq;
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
      duration: 650
    });
  }, [locationFocusSeq, userLocation, mapReady, maxDistanceKm, uncoveredNotice]);

  const clk = getCityClock(city);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-line bg-muted-soft shadow-card ${
        fullHeight
          ? "h-[520px] sm:h-[660px]"
          : "h-[300px] sm:h-full sm:min-h-[410px]"
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Top HUD Bar */}
      <div className="absolute left-2.5 right-2.5 top-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto hidden sm:inline-flex items-center gap-2.5 rounded-full bg-surface/90 backdrop-blur-md px-3 py-1 shadow-pill border border-line text-[10.5px] font-semibold text-ink">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-accent inline-block" />
            Hot 30d
          </span>
          {tablesTonightActive && (
            <span className="inline-flex items-center gap-1.5 text-[#0F9D58] font-bold">
              <span className="w-2 h-2 rounded-full bg-[#0F9D58] inline-block" />
              Open {tablesTonightDayLabel}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-matcha inline-block" />
            Deal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-honey inline-block" />
            Offer
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#33433B] inline-block" />
            Curated
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-ink inline-block" />
            Cluster
          </span>
        </div>

        <div className="pointer-events-auto rounded-full bg-surface/90 backdrop-blur-md px-2.5 py-1 shadow-pill border border-line font-mono text-[10px] font-semibold text-muted tabular truncate max-w-[260px] sm:max-w-none">
          {userLocation
            ? `📍 Live · ${liveAreaLabel || `${Math.abs(userLocation.lat).toFixed(3)}°, ${userLocation.lng.toFixed(3)}°`}`
            : `${Math.abs(cfg.center.lat).toFixed(4)}°S ${cfg.center.lng.toFixed(4)}°E · ${clk.formattedTime}`}
        </div>
      </div>

      {/* Uncovered / Missing Area Floating Overlay */}
      {uncoveredNotice && (
        <div className="anim-arc-in absolute left-2.5 right-2.5 top-12 z-20 rounded-2xl border border-accent/35 bg-surface/95 backdrop-blur-md p-3 shadow-float flex flex-wrap items-center justify-between gap-2.5">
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
              className="btn-press rounded-full bg-accent px-3 py-1.5 text-[11px] font-bold text-white hover:bg-accent-hover"
            >
              Request {uncoveredNotice.areaLabel}
            </button>
            <button
              type="button"
              onClick={uncoveredNotice.onJumpToCity}
              className="btn-press rounded-full border border-line bg-subtle px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
            >
              Jump to {uncoveredNotice.nearestCityName}
            </button>
          </div>
        </div>
      )}

      {/* Floating Locate Me Button */}
      {onLocateMe && (
        <button
          type="button"
          onClick={onLocateMe}
          disabled={locating}
          aria-label="Center map on my live location"
          title="Center map on my live location"
          className="btn-press absolute right-2.5 bottom-24 sm:bottom-24 z-10 inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface/92 backdrop-blur-md px-3 text-[11px] font-bold text-ink shadow-pill hover:border-accent disabled:opacity-60"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className={`w-3.5 h-3.5 ${userLocation ? "text-accent" : "text-ink"} ${locating ? "animate-pulse" : ""}`}
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="4" />
            <path
              d="M12 2v3M12 19v3M2 12h3M19 12h3"
              strokeLinecap="round"
            />
          </svg>
          <span>{locating ? "Locating…" : userLocation ? "My Location" : "Locate Me"}</span>
        </button>
      )}

      {/* Style Switcher */}
      <div className="absolute left-2.5 bottom-11 sm:bottom-8 z-10 flex items-center gap-1 rounded-full bg-surface/92 backdrop-blur-md px-1.5 py-1 shadow-pill border border-line text-[11px] font-semibold">
        {(["positron", "liberty", "dark"] as MapStyleId[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setMapStyle(s)}
            className={`px-2.5 py-1 rounded-full transition ${
              mapStyle === s
                ? "bg-ink text-white dark:text-[#0D1310]"
                : "text-muted hover:text-ink"
            }`}
          >
            {s === "positron" ? "Minimal" : s === "liberty" ? "Street" : "Dark"}
          </button>
        ))}
      </div>
    </div>
  );
}
