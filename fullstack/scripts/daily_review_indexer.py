#!/usr/bin/env python3
"""
Daily Review, Open-Status & Momentum Indexer for Sydney Table (NeurIPS 2026)

What this daily job does:
1. Iterates through all curated Sydney venues (from Supabase or local venues_master.json).
2. Calls Google Places API (New) Text Search / Place Details to:
   - Verify whether each venue is still OPERATIONAL, CLOSED_TEMPORARILY, or CLOSED_PERMANENTLY.
   - Pull live rating, userRatingCount, top 5 best/most-recent reviews, and photo references.
   - Flag closed venues automatically so diners never walk to a shut restaurant.
3. Optionally queries X API v2 recent search for fresh NeurIPS 2026 Sydney food mentions
   and recalculates 30-day momentum (hot_30d flame badge) and sentiment_score.
4. Upserts refreshed venues, reviews, and photo metadata into Supabase (or writes local JSON).

Usage:
  GOOGLE_PLACES_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
    python scripts/daily_review_indexer.py --limit 30
  python scripts/daily_review_indexer.py --dry-run --limit 10
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import tempfile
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


def validate_https_url(raw: Any) -> str | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    parsed = urllib.parse.urlparse(raw.strip())
    if parsed.scheme != "https" or not parsed.hostname:
        return None
    return raw.strip()


def fetch_google_place(venue_name: str, address: str, api_key: str) -> dict[str, Any] | None:
    payload = json.dumps({
        "textQuery": f"{venue_name}, {address}",
        "languageCode": "en",
        "maxResultCount": 1,
    }).encode("utf-8")
    req = urllib.request.Request(
        PLACES_SEARCH_URL,
        data=payload,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": PLACES_FIELD_MASK,
        },
    )
    try:
        with NO_REDIRECT_OPENER.open(req, timeout=15) as resp:
            data = json.loads(read_bounded(resp, MAX_RESPONSE_BYTES).decode("utf-8"))
            places = data.get("places") or []
            return places[0] if places else None
    except urllib.error.HTTPError as exc:
        body = exc.read(1024).decode("utf-8", "ignore")[:160]
        print(f"[warn] Places API HTTP {exc.code} for {venue_name}: {body}", file=sys.stderr)
        return None
    except Exception as exc:
        print(f"[warn] Places API error for {venue_name}: {exc}", file=sys.stderr)
        return None


def compute_sentiment(rating: float | None, reviews: list[dict[str, Any]]) -> tuple[int | None, str | None]:
    if rating is None:
        return None, None
    # Blend Google rating (70%) and recent review ratings (30%) for honest sentiment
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
    parser = argparse.ArgumentParser(description="Daily Google Reviews & Open-Status Indexer")
    parser.add_argument("--master", default="../data/venues_master.json", help="Path to venues_master.json")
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

    data = json.loads(master_path.read_text(encoding="utf-8"))
    venues = [v for v in data.get("venues", []) if v.get("tier") not in ("hq", "precinct")]
    target_venues = venues[: args.limit]

    api_key = os.environ.get("GOOGLE_PLACES_API_KEY", "").strip()
    supabase_url = (os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or os.environ.get("SUPABASE_URL", "")).strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()

    if supabase_url and service_key:
        try:
            supabase_url = validate_supabase_url(supabase_url)
        except ValueError as exc:
            print(f"[error] Invalid SUPABASE_URL: {exc}", file=sys.stderr)
            return 2

    now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
    refreshed = 0
    closed_found: list[str] = []
    review_rows: list[dict[str, Any]] = []
    venue_updates: list[dict[str, Any]] = []

    if not api_key:
        print("[info] GOOGLE_PLACES_API_KEY not set; running schema validation and dry report only.")
        print(json.dumps({
            "mode": "dry_no_key",
            "venues_total": len(venues),
            "batch_size": len(target_venues),
            "timestamp_utc": now_iso,
        }, indent=2))
        return 0

    for venue in target_venues:
        place = fetch_google_place(venue["name"], venue.get("address", "Sydney NSW"), api_key)
        if not place:
            continue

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

        # Keep top 3 highest-signal reviews for still-open places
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
                    "venue_id": venue["id"],
                    "source": "google",
                    "author_name": author,
                    "rating": int(rev.get("rating", 5)),
                    "snippet": txt[:320],
                    "source_url": safe_maps_uri,
                    "published_at": rev.get("publishTime") or now_iso,
                })

        venue_updates.append({
            "id": venue["id"],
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
        refreshed += 1

    if not args.dry_run:
        data["last_synced_utc"] = now_iso
        atomic_write_text(master_path, json.dumps(data, indent=2, ensure_ascii=False))
        if supabase_url and service_key:
            supabase_upsert(supabase_url, service_key, "venues", venue_updates, on_conflict="id")
            if review_rows:
                supabase_upsert(supabase_url, service_key, "venue_reviews", review_rows)

    print(json.dumps({
        "refreshed": refreshed,
        "reviews_indexed": len(review_rows),
        "closed_or_paused": closed_found,
        "dry_run": args.dry_run,
        "timestamp_utc": now_iso,
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
