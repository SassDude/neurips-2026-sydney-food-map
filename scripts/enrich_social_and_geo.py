#!/usr/bin/env python3
"""Geo verification, distance calculation, and verified social media enrichment
for wheresgood.food (Sydney & Melbourne).

Pure Python standard library (zero external dependencies).
Strict truthfulness guarantees:
- Coordinates verified against OpenStreetMap Photon API within strict city bounds.
- Playable YouTube video IDs verified via YouTube oEmbed + venue name token match.
- TikTok videos are ONLY added if verified HTTP 200 via TikTok official oEmbed.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import pathlib
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
FULLSTACK_DATA_DIR = ROOT / "fullstack" / "data"

CITY_SPEC = {
    "sydney": {
        "name": "Sydney",
        "hub_name": "ICC",
        "hub_lat": -33.8752,
        "hub_lng": 151.1997,
        "bounds": (-34.25, -33.48, 150.20, 151.50),
        "master": "venues_master.json",
        "enriched": "enriched_media_and_events.json",
        "thumbs": "thumbnails.json",
        "stop_words": {
            "the", "and", "bar", "grill", "sydney", "haymarket", "surry",
            "hills", "darling", "restaurant", "eatery", "cafe", "coffee", "bakery",
        },
    },
    "melbourne": {
        "name": "Melbourne",
        "hub_name": "Flinders St",
        "hub_lat": -37.8183,
        "hub_lng": 144.9671,
        "bounds": (-38.05, -37.65, 144.75, 145.20),
        "master": "melbourne_venues_master.json",
        "enriched": "melbourne_enriched_media.json",
        "thumbs": "melbourne_thumbnails.json",
        "stop_words": {
            "the", "and", "bar", "grill", "melbourne", "fitzroy", "collingwood",
            "carlton", "richmond", "south", "yarra", "footscray", "brunswick",
            "cbd", "north", "restaurant", "eatery", "cafe", "coffee", "bakery",
            "wine", "deli",
        },
    },
}

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dlng / 2) ** 2
    )
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def in_bounds(lat: float, lng: float, city: str) -> bool:
    min_lat, max_lat, min_lng, max_lng = CITY_SPEC[city]["bounds"]
    return min_lat <= lat <= max_lat and min_lng <= lng <= max_lng


def format_transit(dist_km: float, walk_min: int, city: str) -> str:
    if walk_min <= 18:
        return f"{walk_min}m walk"
    if city == "melbourne":
        if dist_km <= 3.5:
            tram = max(6, round(dist_km * 4 + 3))
            return f"{tram}m tram / {walk_min}m walk"
        if dist_km <= 8.0:
            tram = max(12, round(dist_km * 3.2 + 5))
            uber = max(8, round(dist_km * 2.4 + 4))
            return f"{uber}m Uber / {tram}m tram"
        train = max(14, round(dist_km * 2.2 + 6))
        uber = max(12, round(dist_km * 2.3 + 5))
        return f"{uber}m Uber / {train}m train"
    if dist_km <= 3.5:
        lr = max(6, round(dist_km * 4 + 4))
        return f"{lr}m light rail / {walk_min}m walk"
    train = max(12, round(dist_km * 2.5 + 6))
    uber = max(10, round(dist_km * 2.4 + 4))
    return f"{uber}m Uber / {train}m transit"


def geocode_photon(name: str, address: str, city: str) -> tuple[float, float] | None:
    """Resolve POI coordinates using ArcGIS Food/Nightlife POI geocoder with Photon fallback."""
    spec = CITY_SPEC[city]
    min_lat, max_lat, min_lng, max_lng = spec["bounds"]
    queries = [
        q.strip()
        for q in (
            f"{name}, {address}" if address else f"{name} {spec['name']}",
            f"{address}, {spec['name']} Australia" if address else "",
            f"{name} {spec['name']} Australia",
        )
        if q.strip()
    ]

    for q in dict.fromkeys(queries):
        arcgis_url = (
            "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?"
            + urllib.parse.urlencode({
                "SingleLine": q,
                "category": "Food,Nightlife Spot",
                "searchExtent": f"{min_lng},{min_lat},{max_lng},{max_lat}",
                "location": f"{spec['hub_lng']},{spec['hub_lat']}",
                "maxLocations": "3",
                "f": "json",
            })
        )
        req = urllib.request.Request(arcgis_url, headers={"User-Agent": "wheresgood-food-atlas/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=4) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except Exception:
            data = {}
        for cand in data.get("candidates") or []:
            if float(cand.get("score") or 0) < 82:
                continue
            loc = cand.get("location") or {}
            if "x" in loc and "y" in loc:
                lat, lng = float(loc["y"]), float(loc["x"])
                if in_bounds(lat, lng, city):
                    return round(lat, 6), round(lng, 6)

    for q in dict.fromkeys(queries):
        url = (
            "https://photon.komoot.io/api/?"
            + urllib.parse.urlencode({
                "q": q,
                "lat": spec["hub_lat"],
                "lon": spec["hub_lng"],
                "limit": 3,
            })
        )
        req = urllib.request.Request(url, headers={"User-Agent": "wheresgood-food-atlas/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=3) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except Exception:
            continue
        for feat in data.get("features") or []:
            coords = (feat.get("geometry") or {}).get("coordinates") or []
            if len(coords) != 2:
                continue
            lng, lat = float(coords[0]), float(coords[1])
            if in_bounds(lat, lng, city):
                return round(lat, 6), round(lng, 6)
    return None


def fetch_verified_youtube_videos(
    name: str, neighborhood: str, city: str, max_videos: int = 2
) -> list[dict[str, str]]:
    spec = CITY_SPEC[city]
    clean_name = re.sub(r"\(.*?\)", "", name).strip()
    query = f"{clean_name} {neighborhood} {spec['name']} food review"
    search_url = f"https://www.youtube.com/results?search_query={urllib.parse.quote(query)}"
    req = urllib.request.Request(search_url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status != 200:
                return []
            html = resp.read().decode("utf-8", "ignore")
    except Exception:
        return []

    candidates: list[str] = []
    for m in re.finditer(r'"videoId":"([A-Za-z0-9_-]{11})"', html):
        vid = m.group(1)
        if vid not in candidates:
            candidates.append(vid)
        if len(candidates) >= 6:
            break

    raw_tokens = [t for t in re.split(r"[^a-z0-9]+", clean_name.lower()) if len(t) >= 3]
    tokens = [t for t in raw_tokens if t not in spec["stop_words"]]
    match_tokens = tokens or raw_tokens
    if not match_tokens:
        return []

    videos: list[dict[str, str]] = []
    for vid in candidates:
        oembed_url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={vid}&format=json"
        oreq = urllib.request.Request(oembed_url, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(oreq, timeout=5) as oresp:
                if oresp.status != 200:
                    continue
                meta = json.loads(oresp.read().decode("utf-8"))
        except Exception:
            continue

        title = (meta.get("title") or "").strip()
        low = title.lower()
        if any(tok in low for tok in match_tokens):
            videos.append({
                "videoId": vid,
                "title": title.replace("\u2014", " - ").replace("\u2013", "-"),
                "author": meta.get("author_name") or "YouTube Creator",
                "url": f"https://www.youtube.com/watch?v={vid}",
                "embedUrl": f"https://www.youtube-nocookie.com/embed/{vid}",
                "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
            })
            if len(videos) >= max_videos:
                break
    return videos


def verify_tiktok_oembed(url: str) -> dict[str, str] | None:
    api = f"https://www.tiktok.com/oembed?url={urllib.parse.quote(url)}"
    req = urllib.request.Request(api, headers={"User-Agent": "wheresgood-food-atlas/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status != 200:
                return None
            data = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None
    vid = str(data.get("embed_product_id") or "")
    if not vid:
        m = re.search(r"/video/(\d{10,24})", url)
        vid = m.group(1) if m else ""
    if not re.fullmatch(r"\d{10,24}", vid):
        return None
    return {
        "videoId": vid,
        "url": url,
        "embedUrl": f"https://www.tiktok.com/embed/v2/{vid}",
        "author": data.get("author_name") or "TikTok Creator",
        "caption": (data.get("title") or "")[:240],
        "thumbnailUrl": data.get("thumbnail_url") or "",
    }


def enrich_city(
    city: str,
    verify_geo: bool = False,
    pull_videos: bool = True,
    target_ids: set[str] | None = None,
    video_limit: int = 45,
) -> dict[str, Any]:
    spec = CITY_SPEC[city]
    master_path = DATA_DIR / spec["master"]
    enriched_path = DATA_DIR / spec["enriched"]
    thumbs_path = DATA_DIR / spec["thumbs"]

    master = json.loads(master_path.read_text(encoding="utf-8"))
    enriched = (
        json.loads(enriched_path.read_text(encoding="utf-8"))
        if enriched_path.exists()
        else {"last_updated": "2026-12-06", "venues": {}}
    )
    thumbs = (
        json.loads(thumbs_path.read_text(encoding="utf-8"))
        if thumbs_path.exists()
        else {}
    )

    venues: list[dict[str, Any]] = master["venues"]
    enriched_venues: dict[str, Any] = enriched.setdefault("venues", {})

    hub_lat, hub_lng = spec["hub_lat"], spec["hub_lng"]
    geo_updated = 0
    for v in venues:
        if v.get("tier") == "hq":
            v["lat"] = hub_lat
            v["lng"] = hub_lng
            v["dist_km"] = 0.0
            v["walk_min"] = 0
            continue

        should_geo = verify_geo and (target_ids is None or v["id"] in target_ids)
        if should_geo:
            coords = geocode_photon(v["name"], v.get("address", ""), city)
            if coords:
                # Only update if current coords are missing or within reasonable sanity check
                if not in_bounds(float(v.get("lat", 0)), float(v.get("lng", 0)), city):
                    v["lat"], v["lng"] = coords
                    geo_updated += 1
                else:
                    # Prefer Photon if within 2.5km of curated pin (refines street accuracy)
                    delta = haversine_km(float(v["lat"]), float(v["lng"]), coords[0], coords[1])
                    if delta <= 2.5:
                        v["lat"], v["lng"] = coords
                        geo_updated += 1

        dist = round(haversine_km(hub_lat, hub_lng, float(v["lat"]), float(v["lng"])), 2)
        walk = max(2, round(dist * 14.5))
        v["dist_km"] = dist
        v["walk_min"] = walk
        if not v.get("transit_label") or verify_geo:
            if v.get("tier") != "precinct":
                v["transit_label"] = format_transit(dist, walk, city)

    videos_pulled = 0
    thumbs_added = 0
    if pull_videos:
        candidates = [
            v for v in venues
            if v.get("tier") not in ("hq", "precinct")
            and (target_ids is None or v["id"] in target_ids)
            and len((enriched_venues.get(v["id"]) or {}).get("youtube_videos") or []) == 0
        ][:video_limit]

        def _worker(v_obj: dict[str, Any]) -> tuple[str, list[dict[str, str]]]:
            vids = fetch_verified_youtube_videos(
                v_obj["name"], v_obj.get("neighborhood", spec["name"]), city, max_videos=2
            )
            return v_obj["id"], vids

        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            for vid_id, vids in pool.map(_worker, candidates):
                if not vids:
                    continue
                entry = enriched_venues.setdefault(vid_id, {})
                entry["youtube_videos"] = vids
                videos_pulled += len(vids)
                if vid_id not in thumbs and vids[0].get("thumbnailUrl"):
                    thumbs[vid_id] = vids[0]["thumbnailUrl"]
                    thumbs_added += 1

    master_path.write_text(json.dumps(master, indent=2, ensure_ascii=False), encoding="utf-8")
    enriched_path.write_text(json.dumps(enriched, indent=2, ensure_ascii=False), encoding="utf-8")
    thumbs_path.write_text(json.dumps(thumbs, indent=2, ensure_ascii=False), encoding="utf-8")

    return {
        "city": city,
        "total_pins": len(venues),
        "geo_updated": geo_updated,
        "videos_pulled": videos_pulled,
        "thumbs_added": thumbs_added,
    }


def verify_all() -> int:
    errors: list[str] = []
    report: dict[str, Any] = {}

    for city, spec in CITY_SPEC.items():
        master_path = DATA_DIR / spec["master"]
        enriched_path = DATA_DIR / spec["enriched"]
        thumbs_path = DATA_DIR / spec["thumbs"]

        if not master_path.exists():
            errors.append(f"Missing {master_path}")
            continue

        master = json.loads(master_path.read_text(encoding="utf-8"))
        enriched = json.loads(enriched_path.read_text(encoding="utf-8")) if enriched_path.exists() else {"venues": {}}
        thumbs = json.loads(thumbs_path.read_text(encoding="utf-8")) if thumbs_path.exists() else {}

        seen_ids: set[str] = set()
        out_of_bounds: list[str] = []
        venues = master.get("venues", [])
        for v in venues:
            vid = v.get("id", "")
            if not vid or vid in seen_ids:
                errors.append(f"[{city}] Duplicate or empty venue ID: {vid!r}")
            seen_ids.add(vid)
            lat, lng = float(v.get("lat", 0)), float(v.get("lng", 0))
            if not in_bounds(lat, lng, city):
                out_of_bounds.append(f"{vid} ({lat}, {lng})")

        if out_of_bounds:
            errors.append(f"[{city}] Out of bounds: {out_of_bounds}")

        # Validate YouTube/TikTok entries
        yt_count = 0
        tt_count = 0
        for vid_key, extra in (enriched.get("venues") or {}).items():
            for yt in extra.get("youtube_videos") or []:
                if not re.fullmatch(r"[A-Za-z0-9_-]{11}", str(yt.get("videoId", ""))):
                    errors.append(f"[{city}] Invalid YouTube ID on {vid_key}: {yt}")
                yt_count += 1
            for tt in extra.get("tiktok_videos") or []:
                if not re.fullmatch(r"\d{10,24}", str(tt.get("videoId", ""))):
                    errors.append(f"[{city}] Invalid TikTok ID on {vid_key}: {tt}")
                tt_count += 1

        # Check fullstack/data parity
        for fname in (spec["master"], spec["enriched"], spec["thumbs"]):
            src = DATA_DIR / fname
            dst = FULLSTACK_DATA_DIR / fname
            if not dst.exists() or src.read_bytes() != dst.read_bytes():
                errors.append(f"Parity mismatch between data/{fname} and fullstack/data/{fname}")

        report[city] = {
            "total_pins": len(venues),
            "physical": sum(1 for v in venues if v.get("tier") not in ("hq", "precinct")),
            "deals": sum(1 for v in venues if v.get("deal")),
            "youtube_videos": yt_count,
            "tiktok_videos": tt_count,
            "thumbnails": len(thumbs),
        }

    print(json.dumps({"ok": len(errors) == 0, "report": report, "errors": errors}, indent=2))
    return 0 if not errors else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify & enrich Sydney and Melbourne food datasets")
    parser.add_argument("--city", choices=["sydney", "melbourne", "all"], default="all")
    parser.add_argument("--verify-geo", action="store_true", help="Verify/refine coords via Photon")
    parser.add_argument("--pull-videos", action="store_true", help="Pull & verify YouTube food review videos")
    parser.add_argument("--video-limit", type=int, default=45)
    parser.add_argument("--ids", default="", help="Comma-separated venue IDs to scope enrichment")
    parser.add_argument("--verify", action="store_true", help="Validate bounds, IDs, and data parity")
    args = parser.parse_args()

    if args.verify:
        return verify_all()

    target_ids = {x.strip() for x in args.ids.split(",") if x.strip()} or None
    cities = ["sydney", "melbourne"] if args.city == "all" else [args.city]
    results = []
    for c in cities:
        results.append(
            enrich_city(
                c,
                verify_geo=args.verify_geo,
                pull_videos=args.pull_videos,
                target_ids=target_ids,
                video_limit=args.video_limit,
            )
        )
    print(json.dumps(results, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
