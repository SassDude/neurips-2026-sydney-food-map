#!/usr/bin/env python3
"""
Multi-Platform Review, Open-Status & Metadata Indexer for Sydney Table (NeurIPS 2026)

What this daily job does:
1. Iterates through curated Sydney venues (from venues_master.json).
2. Runs enabled connectors:
   - OpenStreetMap Overpass (zero-key): opening hours, website, phone, wheelchair, outdoor seating, delivery/takeaway, wifi, dietary flags.
   - Google Places API (New) (GOOGLE_PLACES_API_KEY): operational status, rating, review count, top 3 reviews.
   - Yelp Fusion API v3 (YELP_API_KEY): rating, review count, price, is_closed, yelp alias/url, top 3 review excerpts.
   - Foursquare Places API 2025-06-17 (FSQ_API_KEY): score (/10), total ratings, price, tastes, top 3 local tips.
   - TripAdvisor Content/Terra API (TRIPADVISOR_API_KEY): rating, review count, web_url, top 3 reviews.
   - Zomato Partner Bridge (ZOMATO_API_URL + ZOMATO_API_KEY): rating, votes, url when configured.
3. Updates venues_master.json + enriched_media_and_events.json (mirroring data/ <-> fullstack/data/), and optionally upserts into Supabase.

Usage:
  python fullstack/scripts/daily_review_indexer.py --master data/venues_master.json --dry-run --limit 5
  YELP_API_KEY=... FSQ_API_KEY=... GOOGLE_PLACES_API_KEY=... \
    python fullstack/scripts/daily_review_indexer.py --master data/venues_master.json --providers all --limit 25
"""

from __future__ import annotations

import argparse
import datetime as dt
import ipaddress
import json
import math
import os
import re
import sys
import tempfile
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

PLACES_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
PLACES_FIELD_MASK = ",".join([
    "places.id",
    "places.displayName",
    "places.businessStatus",
    "places.rating",
    "places.userRatingCount",
    "places.googleMapsUri",
    "places.reviews",
    "places.photos",
])
MAX_RESPONSE_BYTES = 5 * 1024 * 1024  # 5 MB cap
ALLOWED_BUSINESS_STATUSES = {"OPERATIONAL", "CLOSED_TEMPORARILY", "CLOSED_PERMANENTLY"}
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
ALL_PROVIDERS = ("google", "osm", "yelp", "foursquare", "tripadvisor", "zomato")
STOPWORDS = {
    "the", "and", "of", "at", "in", "on", "by", "sydney", "nsw", "australia",
    "restaurant", "bar", "cafe", "coffee", "kitchen", "bistro", "dining",
    "eatery", "grill", "house", "hotel", "pub", "lounge", "shop", "store", "cbd",
}
SUBURB_TOKENS = {
    "haymarket", "surry", "hills", "barangaroo", "darling", "harbour",
    "square", "quarter", "potts", "point", "newtown", "pyrmont", "circular",
    "quay", "bondi", "waterloo", "marrickville", "alexandria", "world",
    "paddington", "chippendale", "chatswood", "manly", "town", "hall", "rocks",
    "cbd", "sydney",
}
BRANCH_QUALIFIERS = (
    "haymarket", "town hall", "surry hills", "darling square", "darling harbour",
    "darling quarter", "barangaroo", "potts point", "newtown", "pyrmont",
    "circular quay", "bondi", "waterloo", "marrickville", "alexandria",
    "world square", "paddington", "chippendale", "chatswood", "manly", "the rocks",
)


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Reject all 3xx redirects so API keys and service-role secrets never leak."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(
            req.full_url,
            code,
            f"HTTP redirect blocked ({code})",
            headers,
            fp,
        )


NO_REDIRECT_OPENER = urllib.request.build_opener(NoRedirectHandler())


def atomic_write_text(path: Path, content: str, encoding: str = "utf-8") -> None:
    """Write text atomically via a temporary file in the same directory + os.replace."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding=encoding,
            newline="\n",
            dir=path.parent,
            prefix=f".{path.name}.",
            suffix=".tmp",
            delete=False,
        ) as f:
            tmp_path = f.name
            f.write(content)
        os.replace(tmp_path, path)
    except Exception:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
        raise


def read_bounded(resp, max_bytes: int = MAX_RESPONSE_BYTES) -> bytes:
    data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError(f"HTTP response exceeded {max_bytes} byte limit")
    return data


def validate_supabase_url(raw_url: str) -> str:
    parsed = urllib.parse.urlparse(raw_url.strip())
    if parsed.scheme != "https":
        raise ValueError("SUPABASE_URL must use https://")
    if not parsed.hostname or parsed.username is not None or parsed.password is not None:
        raise ValueError("SUPABASE_URL must include a valid hostname and no embedded credentials")
    if any(ch.isspace() for ch in parsed.hostname):
        raise ValueError("SUPABASE_URL hostname contains invalid whitespace")
    return raw_url.strip().rstrip("/")


def validate_https_url(raw: Any, max_len: int = 500) -> str | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    trimmed = raw.strip()
    if (
        len(trimmed) > max_len
        or "\\" in trimmed
        or any(ord(ch) <= 0x20 or ord(ch) == 0x7F for ch in trimmed)
    ):
        return None
    try:
        parsed = urllib.parse.urlparse(trimmed)
    except ValueError:
        return None
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
    ):
        return None
    return parsed.geturl()


def clean_phone_number(raw: Any) -> str | None:
    if not isinstance(raw, str):
        return None
    trimmed = raw.strip()
    if not re.match(r"^\+?[0-9(][0-9 ().-]{5,24}$", trimmed):
        return None
    digits = re.sub(r"[^0-9]", "", trimmed)
    if len(digits) < 6 or len(digits) > 20:
        return None
    return trimmed


def sanitize_path_segment_id(raw: Any, pattern: str = r"^[A-Za-z0-9_-]{1,128}$") -> str | None:
    if raw is None or isinstance(raw, bool):
        return None
    s = str(raw).strip()
    if not s or s in (".", "..") or not re.match(pattern, s):
        return None
    return s


def _safe_float(val: Any) -> float | None:
    if isinstance(val, bool) or val is None:
        return None
    try:
        num = float(val)
        return num if math.isfinite(num) else None
    except (TypeError, ValueError):
        return None


def _safe_int(val: Any) -> int | None:
    if isinstance(val, bool) or val is None:
        return None
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


def is_safe_env_https_base(raw: str) -> str | None:
    if not isinstance(raw, str):
        return None
    raw = raw.strip()
    if not raw or "\\" in raw or any(ord(ch) <= 0x20 or ord(ch) == 0x7F for ch in raw):
        return None
    try:
        parsed = urllib.parse.urlparse(raw)
        host = (parsed.hostname or "").strip().rstrip(".").lower()
        if (
            parsed.scheme != "https"
            or parsed.username
            or parsed.password
            or parsed.query
            or parsed.fragment
            or not host
        ):
            return None
        if host == "localhost" or host.endswith((".localhost", ".local", ".internal", ".arpa")):
            return None
        try:
            ip = ipaddress.ip_address(host.strip("[]"))
            if isinstance(ip, ipaddress.IPv6Address):
                if ip.ipv4_mapped:
                    ip = ip.ipv4_mapped
                elif ip.sixtofour:
                    ip = ip.sixtofour
                elif ip.teredo:
                    return None
            if (
                ip.is_private
                or ip.is_loopback
                or ip.is_link_local
                or ip.is_reserved
                or ip.is_multicast
                or ip.is_unspecified
            ):
                return None
            if isinstance(ip, ipaddress.IPv4Address) and ip in ipaddress.IPv4Network("100.64.0.0/10"):
                return None
            if isinstance(ip, ipaddress.IPv6Address) and ip in ipaddress.IPv6Network("64:ff9b::/96"):
                return None
        except ValueError:
            labels = host.split(".")
            if labels and all(re.match(r"^(?:0[xX][0-9a-fA-F]+|[0-9]+)$", lbl) for lbl in labels):
                return None
        base = urllib.parse.urlunparse((parsed.scheme, parsed.netloc, parsed.path, "", "", ""))
        return base.rstrip("/")
    except Exception:
        return None


def safe_provider_url(raw: str | None, allowed_hosts: tuple[str, ...], fallback: str) -> str:
    if not isinstance(raw, str) or not raw.strip():
        return fallback
    trimmed = raw.strip()
    if (
        len(trimmed) > 600
        or "\\" in trimmed
        or any(ord(ch) <= 0x20 or ord(ch) == 0x7F for ch in trimmed)
    ):
        return fallback
    try:
        p = urllib.parse.urlparse(trimmed)
        host = (p.hostname or "").lower()
        if (
            p.scheme == "https"
            and not p.username
            and not p.password
            and any(host == h or host.endswith(f".{h}") for h in allowed_hosts)
        ):
            return p.geturl()
    except ValueError:
        pass
    return fallback


def _normalize_venue_text(raw: str) -> str:
    nfkd = unicodedata.normalize("NFKD", raw.lower())
    no_marks = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    no_possessive = re.sub(r"['’]s\b", "", no_marks).replace("&", " and ")
    cleaned = re.sub(r"[^a-z0-9\s]", " ", no_possessive)
    return re.sub(r"\s+", " ", cleaned).strip()


def score_venue_name_match(target_name: str, candidate_name: str) -> int:
    if not target_name or not candidate_name:
        return 0
    clean_a = _normalize_venue_text(target_name.split("(")[0])
    clean_b = _normalize_venue_text(candidate_name.split("(")[0])
    if len(clean_a) < 3 or len(clean_b) < 3:
        return 0

    t_quals = [q for q in BRANCH_QUALIFIERS if q in clean_a]
    c_quals = [q for q in BRANCH_QUALIFIERS if q in clean_b]
    if t_quals and c_quals and not any(q in c_quals for q in t_quals):
        return 0

    if clean_a == clean_b:
        return 240

    raw_a = [t for t in clean_a.split(" ") if len(t) >= 2]
    raw_b = [t for t in clean_b.split(" ") if len(t) >= 2]
    if not raw_a or not raw_b:
        return 0

    meaningful_a = [t for t in raw_a if t not in STOPWORDS]
    meaningful_b = [t for t in raw_b if t not in STOPWORDS]
    raw_b_set = set(raw_b)
    if not meaningful_b:
        return 140 if (not meaningful_a and all(t in raw_b_set for t in raw_a)) else 0

    brand_a = [t for t in meaningful_a if t not in SUBURB_TOKENS]
    required_a = brand_a if brand_a else raw_a
    meaningful_b_set = set(meaningful_b)
    overlap = sum(1 for t in required_a if t in meaningful_b_set)
    if overlap == 0:
        return 0

    union_size = len(set(meaningful_a) | meaningful_b_set) or 1
    if len(required_a) == 1:
        if len(required_a[0]) < 4 and any(t not in raw_b_set for t in raw_a):
            return 0
        return round(120 + (overlap / union_size) * 80)

    ratio = overlap / len(required_a)
    if ratio < 0.6:
        return 0
    jaccard = sum(1 for t in meaningful_a if t in meaningful_b_set) / union_size
    return round(120 + ratio * 60 + jaccard * 50)


def is_likely_venue_match(target_name: str, candidate_name: str) -> bool:
    return score_venue_name_match(target_name, candidate_name) > 0


def http_json(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    data: bytes | None = None,
    timeout: int = 12,
    max_bytes: int = MAX_RESPONSE_BYTES,
) -> Any | None:
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with NO_REDIRECT_OPENER.open(req, timeout=timeout) as resp:
            raw = read_bounded(resp, min(max_bytes, MAX_RESPONSE_BYTES))
            return json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read(1024).decode("utf-8", "ignore")[:160]
        print(f"[warn] HTTP {exc.code} for {url.split('?')[0]}: {body}", file=sys.stderr)
        return None
    except Exception as exc:
        print(f"[warn] Request error for {url.split('?')[0]}: {exc}", file=sys.stderr)
        return None


def fetch_google_place(venue_name: str, address: str, api_key: str) -> dict[str, Any] | None:
    payload = json.dumps({
        "textQuery": f"{venue_name}, {address}",
        "languageCode": "en",
        "maxResultCount": 1,
    }).encode("utf-8")
    data = http_json(
        PLACES_SEARCH_URL,
        method="POST",
        data=payload,
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": PLACES_FIELD_MASK,
        },
        timeout=15,
    )
    places = (data or {}).get("places") or []
    return places[0] if places else None


def parse_osm_elements(
    elements: list[dict[str, Any]],
    venue_name: str,
    lat: float,
    lng: float,
) -> dict[str, Any] | None:
    best_el: dict[str, Any] | None = None
    best_score = -1.0
    for el in elements or []:
        if not isinstance(el, dict):
            continue
        el_id = el.get("id")
        if isinstance(el_id, bool) or not isinstance(el_id, int) or el_id <= 0:
            continue
        tags = el.get("tags") or {}
        if not isinstance(tags, dict) or not isinstance(tags.get("name"), str):
            continue
        name_score = score_venue_name_match(venue_name, tags["name"])
        if name_score <= 0:
            continue
        raw_center = el.get("center")
        center = raw_center if isinstance(raw_center, dict) else {}
        e_lat = _safe_float(el.get("lat") if el.get("lat") is not None else center.get("lat"))
        e_lng = _safe_float(el.get("lon") if el.get("lon") is not None else center.get("lon"))
        if e_lat is not None and e_lng is not None:
            dist = math.hypot((e_lat - lat) * 111_320, (e_lng - lng) * 92_400)
        else:
            dist = 50.0
        richness = 0
        if tags.get("opening_hours"):
            richness += 8
        if tags.get("website") or tags.get("contact:website"):
            richness += 6
        if tags.get("phone") or tags.get("contact:phone"):
            richness += 4
        if tags.get("wheelchair"):
            richness += 3
        if tags.get("outdoor_seating"):
            richness += 3
        total_score = name_score + (100.0 - min(90.0, dist)) + min(30, richness)
        if best_el is None or total_score > best_score:
            best_el = el
            best_score = total_score

    if not best_el:
        return None
    tags = best_el.get("tags") or {}
    osm_type = best_el.get("type") if best_el.get("type") in ("node", "way", "relation") else "node"
    osm_id = f"{osm_type}/{best_el['id']}"
    opening_raw = tags.get("opening_hours")
    opening_clean = str(opening_raw).strip()[:140] if isinstance(opening_raw, str) and opening_raw.strip() else None
    safe_site = validate_https_url(tags.get("website") or tags.get("contact:website"), max_len=300)
    safe_phone = clean_phone_number(tags.get("phone") or tags.get("contact:phone"))
    return {
        "osmId": osm_id,
        "osmUrl": f"https://www.openstreetmap.org/{osm_id}",
        "openingHours": opening_clean,
        "website": safe_site,
        "phone": safe_phone,
        "wheelchair": str(tags["wheelchair"])[:32] if tags.get("wheelchair") else None,
        "outdoorSeating": str(tags["outdoor_seating"])[:32] if tags.get("outdoor_seating") else None,
        "takeaway": str(tags["takeaway"])[:32] if tags.get("takeaway") else None,
        "delivery": str(tags["delivery"])[:32] if tags.get("delivery") else None,
        "wifi": str(tags.get("internet_access") or tags.get("wifi"))[:32]
        if (tags.get("internet_access") or tags.get("wifi"))
        else None,
        "lastFetchedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
    }


def fetch_osm_overpass(venue_name: str, lat: float, lng: float) -> dict[str, Any] | None:
    query = (
        f"[out:json][timeout:5];"
        f'(node["name"](around:85,{lat:.6f},{lng:.6f});way["name"](around:85,{lat:.6f},{lng:.6f}););'
        f"out center tags 10;"
    )
    data = http_json(
        OVERPASS_URL,
        method="POST",
        data=f"data={urllib.parse.quote(query)}".encode("utf-8"),
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "wheresgood-food-atlas/1.0 (+https://wheresgood.food)",
        },
        timeout=10,
    )
    return parse_osm_elements((data or {}).get("elements") or [], venue_name, lat, lng)


def fetch_yelp(venue_name: str, lat: float, lng: float, api_key: str) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
    clean_name = venue_name.split("(")[0].strip()
    url = (
        f"https://api.yelp.com/v3/businesses/search?term={urllib.parse.quote(clean_name)}"
        f"&latitude={lat:.6f}&longitude={lng:.6f}&radius=400&limit=3"
    )
    headers = {"Authorization": f"Bearer {api_key}", "Accept": "application/json"}
    data = http_json(url, headers=headers)
    match = next(
        (b for b in ((data or {}).get("businesses") or []) if b.get("name") and is_likely_venue_match(clean_name, b["name"])),
        None,
    )
    yelp_id = sanitize_path_segment_id((match or {}).get("id"))
    if not match or not yelp_id:
        return None, []
    fallback_url = f"https://www.yelp.com.au/search?find_desc={urllib.parse.quote(clean_name)}&find_loc=Sydney+NSW"
    biz_url = safe_provider_url(match.get("url"), ("yelp.com", "yelp.com.au"), fallback_url)
    summary = {
        "provider": "yelp",
        "rating": _safe_float(match.get("rating")),
        "maxRating": 5,
        "reviewCount": _safe_int(match.get("review_count")),
        "price": match.get("price"),
        "url": biz_url,
        "status": "cached",
        "statusNote": "Yelp Fusion",
        "isClosed": bool(match.get("is_closed")),
        "lastFetchedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
    }
    rev_data = http_json(
        f"https://api.yelp.com/v3/businesses/{urllib.parse.quote(yelp_id, safe='')}/reviews?limit=3&sort_by=yelp_sort",
        headers=headers,
    )
    reviews = []
    for r in (rev_data or {}).get("reviews") or []:
        txt = (r.get("text") or "").strip()
        if not txt:
            continue
        reviews.append({
            "source": "yelp",
            "author": ((r.get("user") or {}).get("name") or "Yelp Diner")[:80],
            "rating": _safe_float(r.get("rating")),
            "snippet": txt[:280],
            "dateLabel": (r.get("time_created") or "")[:10] or "Yelp",
            "url": safe_provider_url(r.get("url"), ("yelp.com", "yelp.com.au"), biz_url),
        })
    return summary, reviews


def fetch_foursquare(venue_name: str, lat: float, lng: float, api_key: str) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
    clean_name = venue_name.split("(")[0].strip()
    headers = {
        "Authorization": f"Bearer {api_key}",
        "X-Places-Api-Version": "2025-06-17",
        "Accept": "application/json",
    }
    url = (
        f"https://places-api.foursquare.com/places/search?query={urllib.parse.quote(clean_name)}"
        f"&ll={lat:.6f},{lng:.6f}&radius=400&limit=3"
    )
    data = http_json(url, headers=headers)
    match = next(
        (p for p in ((data or {}).get("results") or []) if p.get("name") and is_likely_venue_match(clean_name, p["name"])),
        None,
    )
    fsq_id = sanitize_path_segment_id((match or {}).get("fsq_place_id") or (match or {}).get("fsq_id"))
    if not match or not fsq_id:
        return None, []
    fsq_url = f"https://foursquare.com/v/{urllib.parse.quote(fsq_id, safe='')}"
    price_num = _safe_int(match.get("price"))
    summary = {
        "provider": "foursquare",
        "rating": _safe_float(match.get("rating")),
        "maxRating": 10,
        "reviewCount": _safe_int((match.get("stats") or {}).get("total_ratings")),
        "price": "$" * price_num if price_num is not None and 1 <= price_num <= 4 else None,
        "url": fsq_url,
        "status": "cached",
        "statusNote": "Foursquare Places",
        "tastes": (match.get("tastes") or [])[:4],
        "lastFetchedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
    }
    tips_resp = http_json(f"https://places-api.foursquare.com/places/{urllib.parse.quote(fsq_id, safe='')}/tips?limit=3", headers=headers)
    tips_list = tips_resp if isinstance(tips_resp, list) else ((tips_resp or {}).get("results") or [])
    reviews = []
    for tip in tips_list:
        txt = (tip.get("text") or "").strip()
        if not txt:
            continue
        reviews.append({
            "source": "foursquare",
            "author": "Foursquare Local Tip",
            "snippet": txt[:260],
            "dateLabel": (tip.get("created_at") or "")[:10] or "Foursquare",
            "url": fsq_url,
        })
    return summary, reviews


def fetch_tripadvisor(venue_name: str, lat: float, lng: float, api_key: str, base_url: str) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
    clean_name = venue_name.split("(")[0].strip()
    search_url = (
        f"{base_url}/location/search?key={urllib.parse.quote(api_key, safe='')}"
        f"&searchQuery={urllib.parse.quote(clean_name)}&latLong={lat:.5f},{lng:.5f}&category=restaurants&language=en"
    )
    data = http_json(search_url, headers={"Accept": "application/json"})
    match = next(
        (d for d in ((data or {}).get("data") or []) if d.get("name") and d.get("location_id") and is_likely_venue_match(clean_name, d["name"])),
        None,
    )
    if not match:
        return None, []
    loc_id = sanitize_path_segment_id(match.get("location_id"), r"^\d{1,16}$")
    if not loc_id:
        return None, []
    details = http_json(f"{base_url}/location/{urllib.parse.quote(loc_id, safe='')}/details?key={urllib.parse.quote(api_key, safe='')}&language=en", headers={"Accept": "application/json"}) or {}
    fallback_url = f"https://www.tripadvisor.com.au/Search?q={urllib.parse.quote(clean_name + ' Sydney')}"
    ta_url = safe_provider_url(details.get("web_url"), ("tripadvisor.com", "tripadvisor.com.au"), fallback_url)
    summary = {
        "provider": "tripadvisor",
        "rating": _safe_float(details.get("rating")),
        "maxRating": 5,
        "reviewCount": _safe_int(details.get("num_reviews")),
        "url": ta_url,
        "status": "cached",
        "statusNote": "TripAdvisor",
        "lastFetchedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
    }
    return summary, []


def fetch_zomato(venue_name: str, lat: float, lng: float, api_url: str, api_key: str) -> dict[str, Any] | None:
    clean_name = venue_name.split("(")[0].strip()
    data = http_json(
        f"{api_url}/search?q={urllib.parse.quote(clean_name)}&lat={lat:.6f}&lon={lng:.6f}&count=2",
        headers={"user-key": api_key, "Authorization": f"Bearer {api_key}", "Accept": "application/json"},
    )
    for item in (data or {}).get("restaurants") or []:
        r = item.get("restaurant") or {}
        if r.get("name") and is_likely_venue_match(clean_name, r["name"]):
            ur = r.get("user_rating") or {}
            rating_val = _safe_float(ur.get("aggregate_rating"))
            votes_val = _safe_int(ur.get("votes"))
            return {
                "provider": "zomato",
                "rating": rating_val if rating_val and rating_val > 0 else None,
                "maxRating": 5,
                "reviewCount": votes_val,
                "url": safe_provider_url(r.get("url"), ("zomato.com",), f"https://www.zomato.com/sydney/restaurants?q={urllib.parse.quote(clean_name)}"),
                "status": "cached",
                "statusNote": "Zomato Partner",
                "lastFetchedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
            }
    return None


def compute_sentiment(rating: float | None, reviews: list[dict[str, Any]]) -> tuple[int | None, str | None]:
    if rating is None:
        return None, None
    recent_ratings = [r.get("rating") for r in reviews if isinstance(r.get("rating"), (int, float))]
    avg_recent = sum(recent_ratings) / len(recent_ratings) if recent_ratings else rating
    blended = (rating * 0.7) + (avg_recent * 0.3)
    score = max(35, min(98, round((blended / 5.0) * 100)))
    if score >= 92:
        label = "Cult Favorite"
    elif score >= 86:
        label = "Highly Rated"
    elif score >= 78:
        label = "Solid Pick"
    else:
        label = "Mixed Buzz"
    return score, label


def supabase_upsert(supabase_url: str, service_key: str, table: str, rows: list[dict[str, Any]], on_conflict: str | None = None) -> None:
    if not rows:
        return
    base_url = validate_supabase_url(supabase_url)
    url = f"{base_url}/rest/v1/{urllib.parse.quote(table, safe='')}"
    if on_conflict:
        url += f"?on_conflict={urllib.parse.quote(on_conflict)}"
    req = urllib.request.Request(
        url,
        data=json.dumps(rows).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        },
    )
    with NO_REDIRECT_OPENER.open(req, timeout=20) as resp:
        read_bounded(resp, MAX_RESPONSE_BYTES)
        if resp.status not in (200, 201, 204):
            raise RuntimeError(f"Supabase upsert to {table} returned {resp.status}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Multi-Platform Review, Open-Status & Metadata Indexer")
    parser.add_argument("--master", default="../data/venues_master.json", help="Path to venues_master.json")
    parser.add_argument("--enriched", default="../data/enriched_media_and_events.json", help="Path to enriched_media_and_events.json")
    parser.add_argument("--providers", default="all", help="Comma-separated providers: all or google,osm,yelp,foursquare,tripadvisor,zomato")
    parser.add_argument("--limit", type=int, default=40, help="Max venues to refresh per run")
    parser.add_argument("--dry-run", action="store_true", help="Print plan without writing")
    args = parser.parse_args()

    if args.limit <= 0:
        print("[error] --limit must be greater than 0", file=sys.stderr)
        return 2

    master_path = Path(args.master).resolve()
    if not master_path.exists():
        print(f"[error] Master file not found: {master_path}", file=sys.stderr)
        return 1

    enriched_path = Path(args.enriched).resolve()
    raw_providers = [p.strip().lower() for p in args.providers.split(",") if p.strip()]
    enabled_providers = set(ALL_PROVIDERS) if "all" in raw_providers else set(raw_providers) & set(ALL_PROVIDERS)

    data = json.loads(master_path.read_text(encoding="utf-8"))
    venues = [v for v in data.get("venues", []) if v.get("tier") not in ("hq", "precinct")]
    target_venues = venues[: args.limit]

    google_key = os.environ.get("GOOGLE_PLACES_API_KEY", "").strip()
    yelp_key = os.environ.get("YELP_API_KEY", "").strip()
    fsq_key = os.environ.get("FSQ_API_KEY", "").strip()
    ta_key = os.environ.get("TRIPADVISOR_API_KEY", "").strip()
    ta_base = is_safe_env_https_base(os.environ.get("TRIPADVISOR_API_BASE", "")) or "https://api.content.tripadvisor.com/api/v1"
    zomato_url = is_safe_env_https_base(os.environ.get("ZOMATO_API_URL", ""))
    zomato_key = os.environ.get("ZOMATO_API_KEY", "").strip()
    supabase_url = (os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or os.environ.get("SUPABASE_URL", "")).strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()

    if supabase_url and service_key:
        try:
            supabase_url = validate_supabase_url(supabase_url)
        except ValueError as exc:
            print(f"[error] Invalid SUPABASE_URL: {exc}", file=sys.stderr)
            return 2

    now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
    provider_status = {
        "google": bool(google_key and "google" in enabled_providers),
        "osm": "osm" in enabled_providers,
        "yelp": bool(yelp_key and "yelp" in enabled_providers),
        "foursquare": bool(fsq_key and "foursquare" in enabled_providers),
        "tripadvisor": bool(ta_key and "tripadvisor" in enabled_providers),
        "zomato": bool(zomato_url and zomato_key and "zomato" in enabled_providers),
    }

    if args.dry_run:
        print(json.dumps({
            "mode": "dry_run",
            "venues_total": len(venues),
            "batch_size": len(target_venues),
            "active_providers": provider_status,
            "timestamp_utc": now_iso,
        }, indent=2))
        return 0

    enriched_data = (
        json.loads(enriched_path.read_text(encoding="utf-8"))
        if enriched_path.exists()
        else {"last_updated": now_iso[:10], "venues": {}, "real_neurips_events": []}
    )
    enriched_venues = enriched_data.setdefault("venues", {})

    refreshed = 0
    platform_updates = 0
    closed_found: list[str] = []
    review_rows: list[dict[str, Any]] = []
    venue_updates: list[dict[str, Any]] = []

    for venue in target_venues:
        vid = venue["id"]
        extra = enriched_venues.setdefault(vid, {})
        integ = extra.setdefault("integrations", {})

        if provider_status["google"]:
            place = fetch_google_place(venue["name"], venue.get("address", "Sydney NSW"), google_key)
            if place:
                raw_status = place.get("businessStatus")
                status = raw_status if raw_status in ALLOWED_BUSINESS_STATUSES else "OPERATIONAL"
                rating = place.get("rating")
                count = place.get("userRatingCount")
                reviews = place.get("reviews") or []
                score, label = compute_sentiment(rating, reviews)
                safe_maps_uri = validate_https_url(place.get("googleMapsUri"))
                venue["google_place_id"] = place.get("id")
                venue["business_status"] = status
                venue["last_verified_at"] = now_iso
                if rating is not None:
                    venue["google_rating"] = round(float(rating), 1)
                if count is not None:
                    venue["google_reviews"] = int(count)
                    venue["google_reviews_label"] = f"{count/1000:.1f}k" if count >= 1000 else str(count)
                if score is not None:
                    venue["sentiment_score"] = score
                    venue["sentiment_label"] = label
                if status != "OPERATIONAL":
                    closed_found.append(f"{venue['name']} ({status})")
                if status == "OPERATIONAL":
                    sorted_reviews = sorted(
                        reviews,
                        key=lambda r: (r.get("rating", 0), len((r.get("text") or {}).get("text", ""))),
                        reverse=True,
                    )[:3]
                    for rev in sorted_reviews:
                        txt = ((rev.get("text") or {}).get("text") or "").strip()
                        if not txt:
                            continue
                        author = ((rev.get("authorAttribution") or {}).get("displayName")) or "Google Local Guide"
                        review_rows.append({
                            "venue_id": vid,
                            "source": "google",
                            "author_name": author,
                            "rating": int(rev.get("rating", 5)),
                            "snippet": txt[:320],
                            "source_url": safe_maps_uri,
                            "published_at": rev.get("publishTime") or now_iso,
                        })
                venue_updates.append({
                    "id": vid,
                    "canonical_name": venue.get("canonical_name", venue["name"]),
                    "name": venue["name"],
                    "tier": venue.get("tier", "curated"),
                    "cuisine": venue.get("cuisine", "Dining"),
                    "category": venue.get("category", "Dining"),
                    "neighborhood": venue.get("neighborhood", "Sydney"),
                    "address": venue.get("address", "Sydney NSW"),
                    "lat": venue["lat"],
                    "lng": venue["lng"],
                    "google_place_id": venue.get("google_place_id"),
                    "business_status": status,
                    "google_rating": venue.get("google_rating"),
                    "google_reviews": venue.get("google_reviews"),
                    "google_reviews_label": venue.get("google_reviews_label"),
                    "sentiment_score": venue.get("sentiment_score"),
                    "sentiment_label": venue.get("sentiment_label"),
                    "last_verified_at": now_iso,
                })

        if provider_status["osm"]:
            osm_info = fetch_osm_overpass(venue["name"], venue["lat"], venue["lng"])
            if osm_info:
                integ["osm"] = {k: val for k, val in osm_info.items() if val is not None}
                platform_updates += 1

        if provider_status["yelp"]:
            yelp_sum, yelp_revs = fetch_yelp(venue["name"], venue["lat"], venue["lng"], yelp_key)
            if yelp_sum:
                integ["yelp"] = {k: val for k, val in yelp_sum.items() if val is not None}
                platform_updates += 1
            for yr in yelp_revs:
                existing_revs = extra.setdefault("featured_reviews", [])
                if not any(er.get("source") == "yelp" and er.get("author") == yr["author"] for er in existing_revs):
                    existing_revs.append(yr)

        if provider_status["foursquare"]:
            fsq_sum, fsq_revs = fetch_foursquare(venue["name"], venue["lat"], venue["lng"], fsq_key)
            if fsq_sum:
                integ["foursquare"] = {k: val for k, val in fsq_sum.items() if val is not None}
                platform_updates += 1
            for fr in fsq_revs:
                existing_revs = extra.setdefault("featured_reviews", [])
                if not any(er.get("source") == "foursquare" and er.get("snippet") == fr["snippet"] for er in existing_revs):
                    existing_revs.append(fr)

        if provider_status["tripadvisor"]:
            ta_sum, _ = fetch_tripadvisor(venue["name"], venue["lat"], venue["lng"], ta_key, ta_base)
            if ta_sum:
                integ["tripadvisor"] = {k: val for k, val in ta_sum.items() if val is not None}
                platform_updates += 1

        if provider_status["zomato"] and zomato_url:
            zom_sum = fetch_zomato(venue["name"], venue["lat"], venue["lng"], zomato_url, zomato_key)
            if zom_sum:
                integ["zomato"] = {k: val for k, val in zom_sum.items() if val is not None}
                platform_updates += 1

        refreshed += 1

    if not args.dry_run:
        data["last_synced_utc"] = now_iso
        master_text = json.dumps(data, indent=2, ensure_ascii=False)
        atomic_write_text(master_path, master_text)
        fs_master = master_path.parent.parent / "fullstack" / "data" / "venues_master.json"
        if fs_master.parent.is_dir():
            atomic_write_text(fs_master, master_text)

        enriched_data["last_updated"] = now_iso[:10]
        enriched_text = json.dumps(enriched_data, indent=2, ensure_ascii=False)
        atomic_write_text(enriched_path, enriched_text)
        fs_enriched = enriched_path.parent.parent / "fullstack" / "data" / "enriched_media_and_events.json"
        if fs_enriched.parent.is_dir():
            atomic_write_text(fs_enriched, enriched_text)

        if supabase_url and service_key and venue_updates:
            supabase_upsert(supabase_url, service_key, "venues", venue_updates, on_conflict="id")
            if review_rows:
                supabase_upsert(supabase_url, service_key, "venue_reviews", review_rows)

    print(json.dumps({
        "refreshed": refreshed,
        "platform_updates": platform_updates,
        "reviews_indexed": len(review_rows),
        "closed_or_paused": closed_found,
        "active_providers": provider_status,
        "timestamp_utc": now_iso,
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
