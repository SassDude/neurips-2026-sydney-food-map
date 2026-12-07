"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Venue } from "@/lib/types";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { getCityClock } from "@/lib/hours";

type MapStyleId = "positron" | "liberty" | "dark";

const STYLE_URLS: Record<MapStyleId, string> = {
  positron: "https://tiles.openfreemap.org/styles/positron",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark"
};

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
  tablesTonightDayLabel = "Tonight"
}: VectorClusterMapProps) {
  const cfg = CITY_CONFIGS[city];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [mapStyle, setMapStyle] = useState<MapStyleId>("positron");
  const [mapReady, setMapReady] = useState(false);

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

  const addDataLayers = (map: maplibregl.Map) => {
    if (map.getSource("venues")) return;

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
        "fill-color": "#C8286B",
        "fill-opacity": 0.08
      }
    });
    map.addLayer({
      id: "gps-radius-stroke",
      type: "line",
      source: "gps-radius",
      paint: {
        "line-color": "#C8286B",
        "line-width": 1.5,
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
          "#141B17",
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
        "circle-stroke-color": "#FFFFFF"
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
          "#FFFFFF"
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
        "text-color": "#141B17",
        "text-halo-color": "#FFFFFF",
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

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE_URLS[mapStyle],
      center: cfg.mapCenter,
      zoom: cfg.mapZoom,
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
      addDataLayers(map);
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
    if (!map || !mapReady) return;
    map.easeTo({
      center: cfg.mapCenter,
      zoom: cfg.mapZoom,
      duration: 500
    });
  }, [city, cfg.mapCenter, cfg.mapZoom, mapReady]);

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
        "w-4 h-4 rounded-full bg-accent border-2 border-white shadow-md ring-4 ring-accent/30";
      userMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([userLocation.lng, userLocation.lat])
        .addTo(map);

      if (radiusSrc && maxDistanceKm) {
        radiusSrc.setData(
          createCircleGeoJson(userLocation.lat, userLocation.lng, maxDistanceKm)
        );
      } else if (radiusSrc) {
        radiusSrc.setData({ type: "FeatureCollection", features: [] });
      }
    } else if (radiusSrc) {
      radiusSrc.setData({ type: "FeatureCollection", features: [] });
    }
  }, [userLocation, maxDistanceKm, mapReady]);

  const clk = getCityClock(city);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-line bg-[#E3EAE5] shadow-card ${
        fullHeight
          ? "h-[520px] sm:h-[660px]"
          : "h-[300px] sm:h-full sm:min-h-[410px]"
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Top tDR HUD Bar */}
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
            <span className="w-2 h-2 rounded-full bg-[#33433B] inline-block" />
            Curated
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-ink inline-block" />
            Cluster
          </span>
        </div>

        <div className="pointer-events-auto rounded-full bg-surface/90 backdrop-blur-md px-2.5 py-1 shadow-pill border border-line font-mono text-[10px] font-semibold text-muted tabular">
          {Math.abs(cfg.center.lat).toFixed(4)}°S {cfg.center.lng.toFixed(4)}°E · {clk.formattedTime}
        </div>
      </div>

      {/* Style Switcher */}
      <div className="absolute left-2.5 bottom-11 sm:bottom-8 z-10 flex items-center gap-1 rounded-full bg-surface/92 backdrop-blur-md px-1.5 py-1 shadow-pill border border-line text-[11px] font-semibold">
        {(["positron", "liberty", "dark"] as MapStyleId[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setMapStyle(s)}
            className={`px-2.5 py-1 rounded-full transition ${
              mapStyle === s
                ? "bg-ink text-white"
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
