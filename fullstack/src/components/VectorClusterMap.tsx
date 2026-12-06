"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Venue } from "@/lib/types";
import { FlameIcon } from "./CuisineIcon";

type MapStyleId = "positron" | "liberty" | "dark";

const STYLE_URLS: Record<MapStyleId, string> = {
  positron: "https://tiles.openfreemap.org/styles/positron",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark"
};

interface VectorClusterMapProps {
  venues: Venue[];
  selectedVenueId: string | null;
  onSelectVenue: (venue: Venue) => void;
  userLocation: { lat: number; lng: number } | null;
  maxDistanceKm: number | null;
  fullHeight?: boolean;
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
  venues,
  selectedVenueId,
  onSelectVenue,
  userLocation,
  maxDistanceKm,
  fullHeight = false
}: VectorClusterMapProps) {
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
          citations: v.citations,
          hot_30d: v.hot_30d ? 1 : 0,
          is_hq: v.tier === "hq" ? 1 : 0,
          is_closed: v.business_status === "CLOSED_PERMANENTLY" ? 1 : 0,
          has_deal: v.deal ? 1 : 0,
          rating: v.google_rating ?? 0,
          label:
            v.tier === "hq"
              ? "ICC HQ"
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
  }, [venues]);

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
        hot_count: ["+", ["get", "hot_30d"]]
      }
    });

    // Optional GPS radius ring source
    map.addSource("gps-radius", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] }
    });

    map.addLayer({
      id: "gps-radius-fill",
      type: "fill",
      source: "gps-radius",
      paint: {
        "fill-color": "#E84B8A",
        "fill-opacity": 0.08
      }
    });
    map.addLayer({
      id: "gps-radius-stroke",
      type: "line",
      source: "gps-radius",
      paint: {
        "line-color": "#E84B8A",
        "line-width": 1.5,
        "line-dasharray": [3, 3]
      }
    });

    // Cluster bubbles: unmistakably show "14 spots" so users know multiple places sit inside
    map.addLayer({
      id: "clusters",
      type: "circle",
      source: "venues",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": [
          "case",
          [">", ["get", "hot_count"], 0],
          "#151412",
          "#3B3732"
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

    // Individual venue pins
    map.addLayer({
      id: "unclustered-point",
      type: "circle",
      source: "venues",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": [
          "case",
          ["==", ["get", "is_hq"], 1],
          "#151412",
          ["==", ["get", "is_closed"], 1],
          "#9CA3AF",
          ["==", ["get", "hot_30d"], 1],
          "#EA580C",
          ["==", ["get", "has_deal"], 1],
          "#166534",
          "#E84B8A"
        ],
        "circle-radius": [
          "case",
          ["==", ["get", "is_hq"], 1],
          15,
          [">=", ["get", "citations"], 3],
          14,
          12
        ],
        "circle-stroke-width": 2.5,
        "circle-stroke-color": "#FFFFFF"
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
        "text-color": "#151412",
        "text-halo-color": "#FFFFFF",
        "text-halo-width": 1.8
      }
    });

    // Click cluster -> smooth zoom into it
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
      center: [151.204, -33.8752],
      zoom: 13.1,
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

    map.on("load", () => {
      addDataLayers(map);
      setMapReady(true);
    });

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

  // Keep GeoJSON synced with active filters
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("venues") as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(geojson);
    }
  }, [geojson, mapReady]);

  // Fly to selected venue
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

  // Sync user GPS pin & radius circle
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
        "w-4 h-4 rounded-full bg-sky-500 border-2 border-white shadow-md ring-4 ring-sky-400/30";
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

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-line bg-[#EFECE6] ${
        fullHeight ? "h-[calc(100vh-14.5rem)] min-h-[520px]" : "h-[420px]"
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Clean Map Style Switcher (Bottom-Left above attribution) */}
      <div className="absolute left-3 bottom-9 z-10 flex items-center gap-1 rounded-full bg-white/95 backdrop-blur px-1.5 py-1 shadow-pill border border-line text-[11px] font-medium">
        {(["positron", "liberty", "dark"] as MapStyleId[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setMapStyle(s)}
            className={`px-2.5 py-1 rounded-full capitalize transition ${
              mapStyle === s
                ? "bg-ink text-white"
                : "text-muted hover:text-ink"
            }`}
          >
            {s === "positron" ? "Minimal" : s === "liberty" ? "Street" : "Dark"}
          </button>
        ))}
      </div>

      {/* Compact Legend Pill (Top-Left over harbour water, keeping CBD clusters unobstructed) */}
      <div className="absolute left-3 top-3 z-10 hidden sm:flex items-center gap-2.5 rounded-full bg-white/92 backdrop-blur px-3 py-1 shadow-pill border border-line text-[10.5px] font-medium text-ink">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-flame inline-block" />
          <FlameIcon className="w-3 h-3 text-flame" />
          Hot 30d
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-maple inline-block" />
          Recommended
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-sage inline-block" />
          Deal
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-ink inline-block" />
          Multi-spot cluster
        </span>
      </div>
    </div>
  );
}
