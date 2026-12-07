#!/usr/bin/env python3
"""
Hardened social media curation & verification pipeline for wheresgood.food.

Supports:
  --verify                         Validate data/ & fullstack/data/ enriched JSON parity and embed safety.
  --ingest <file.json>             Ingest curated TikTok, Instagram Reel/Post, or YouTube URLs safely.
  --discover [--limit N --dry-run] Best-effort Serper/Brave discovery for curated Sydney venues.

Zero-dependency pure Python stdlib implementation with SSRF/redirect hardening.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
FULLSTACK_DATA_DIR = ROOT / "fullstack" / "data"
ENRICHED_PATH = DATA_DIR / "enriched_media_and_events.json"
FULLSTACK_ENRICHED_PATH = FULLSTACK_DATA_DIR / "enriched_media_and_events.json"
VENUES_MASTER_PATH = DATA_DIR / "venues_master.json"
BUILD_SCRIPT_PATH = ROOT / "scripts" / "build_site.py"

MAX_RESP_BYTES = 512 * 1024
MAX_INGEST_BYTES = 2 * 1024 * 1024
MAX_MEDIA_PER_TYPE = 8
MAX_URL_LENGTH = 1500

TIKTOK_ID_RE = re.compile(r"^\d{10,24}$", re.ASCII)
IG_SHORTCODE_RE = re.compile(r"^[A-Za-z0-9_-]{5,20}$", re.ASCII)
YT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$", re.ASCII)

TIKTOK_PATH_RE = re.compile(
    r"/(?:video|photo)/(\d{10,24})|/embed/v2/(\d{10,24})|/player/v1/(\d{10,24})",
    re.ASCII,
)
TIKTOK_CANONICAL_USER_PATH_RE = re.compile(
    r"^/(@[A-Za-z0-9._-]+)/(?:video|photo)/(\d{10,24})(?:/|$)",
    re.ASCII,
)
IG_PATH_RE = re.compile(r"^/(reels?|p)/([A-Za-z0-9_-]{5,20})(?:/|$)", re.ASCII)
YT_SHORT_RE = re.compile(r"^/([A-Za-z0-9_-]{11})(?:/|$)", re.ASCII)
YT_PATH_RE = re.compile(r"^/(?:shorts|embed)/([A-Za-z0-9_-]{11})(?:/|$)", re.ASCII)

TIKTOK_SOURCE_HOSTS = {
    "www.tiktok.com",
    "tiktok.com",
    "m.tiktok.com",
    "vm.tiktok.com",
    "vt.tiktok.com",
}
IG_SOURCE_HOSTS = {"www.instagram.com", "instagram.com", "m.instagram.com"}
YT_SOURCE_HOSTS = {"www.youtube.com", "youtube.com", "m.youtube.com", "youtu.be"}

TIKTOK_OEMBED_HOSTS = {"www.tiktok.com"}
YOUTUBE_OEMBED_HOSTS = {"www.youtube.com"}
SERPER_HOSTS = {"google.serper.dev"}
BRAVE_HOSTS = {"api.search.brave.com"}

TIKTOK_THUMB_HOST_SUFFIXES = (
    "tiktokcdn.com",
    "tiktokcdn-us.com",
    "tiktokcdn-eu.com",
    "tiktokcdn-in.com",
    "tiktokv.com",
    "byteoversea.com",
    "ibytedtos.com",
    "muscdn.com",
)

TOKEN_STOPWORDS = {
    "the",
    "and",
    "bar",
    "cafe",
    "kitchen",
    "restaurant",
    "sydney",
    "cbd",
    "house",
    "bistro",
    "hotel",
    "group",
    "co",
    "pty",
    "ltd",
}


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Fail closed on HTTP redirects to prevent SSRF via redirect chains."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(
            req.full_url,
            code,
            f"HTTP redirect blocked for security ({code})",
            headers,
            fp,
        )


NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirectHandler)


def _clean_text(value: object, max_len: int) -> str:
    if not isinstance(value, str):
        return ""
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", value).strip()
    return cleaned[:max_len]


MAX_THUMB_URL_LENGTH = 500
ASCII_HOST_RE = re.compile(
    r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$",
    re.ASCII,
)


def _has_unsafe_raw_chars(raw: str) -> bool:
    return "\\" in raw or any(ord(c) <= 32 or ord(c) == 127 for c in raw)


def validate_pinned_url(url: str, allowed_hosts: set[str]) -> str:
    """Validate that url is strictly HTTPS without creds/fragments and matches allowed_hosts."""
    if not isinstance(url, str):
        raise ValueError("URL must be a string")
    raw = url.strip()
    if not raw or len(raw) > MAX_URL_LENGTH or _has_unsafe_raw_chars(raw):
        raise ValueError("URL missing, unsafe, or exceeds maximum length")
    try:
        parsed = urllib.parse.urlsplit(raw)
        port = parsed.port
    except ValueError as exc:
        raise ValueError(f"Malformed URL: {raw}") from exc
    if (
        parsed.scheme != "https"
        or parsed.username
        or parsed.password
        or parsed.fragment
        or port is not None
        or not parsed.hostname
    ):
        raise ValueError(f"Unsafe or non-HTTPS URL: {raw}")
    host = parsed.hostname.lower()
    if host not in allowed_hosts:
        raise ValueError(f"Host not allowlisted: {host}")
    return raw


def read_bounded(resp, max_bytes: int = MAX_RESP_BYTES) -> bytes:
    """Read HTTP response body strictly capped at max_bytes."""
    data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError(f"Response exceeded {max_bytes} byte limit")
    return data


def _http_json(
    url: str,
    allowed_hosts: set[str],
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: bytes | None = None,
    timeout: int = 10,
) -> dict:
    target = validate_pinned_url(url, allowed_hosts)
    req_headers = {"User-Agent": "wheresgood-food-media-sync/1.0"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(target, data=body, headers=req_headers, method=method)
    with NO_REDIRECT_OPENER.open(req, timeout=timeout) as resp:
        raw = read_bounded(resp, MAX_RESP_BYTES)
    payload = json.loads(raw.decode("utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("Expected JSON object response")
    return payload


def sanitize_tiktok_thumbnail(raw_url: object) -> str | None:
    """Allow only clean HTTPS TikTok CDN thumbnail URLs without creds, ports, queries, or fragments."""
    if not isinstance(raw_url, str):
        return None
    s = raw_url.strip()
    if not s or len(s) > MAX_THUMB_URL_LENGTH or _has_unsafe_raw_chars(s):
        return None
    try:
        u = urllib.parse.urlsplit(s)
        port = u.port
    except ValueError:
        return None
    host = (u.hostname or "").lower()
    if (
        u.scheme != "https"
        or u.username
        or u.password
        or port is not None
        or u.query
        or u.fragment
        or "@" in (u.netloc or "")
        or not ASCII_HOST_RE.fullmatch(host)
        or not u.path.startswith("/")
        or len(u.path) <= 1
    ):
        return None
    if any(host == suf or host.endswith(f".{suf}") for suf in TIKTOK_THUMB_HOST_SUFFIXES):
        return urllib.parse.urlunsplit(("https", host, u.path, "", ""))
    return None


def parse_social_url(raw_url: object) -> dict | None:
    """Parse HTTPS TikTok, Instagram (/reel/ or /p/), or YouTube URLs strictly."""
    if not isinstance(raw_url, str):
        return None
    s = raw_url.strip()
    if not s or len(s) > MAX_URL_LENGTH or _has_unsafe_raw_chars(s):
        return None
    try:
        u = urllib.parse.urlsplit(s)
        port = u.port
    except ValueError:
        return None
    if (
        u.scheme != "https"
        or u.username
        or u.password
        or u.fragment
        or port is not None
        or not u.hostname
    ):
        return None
    host = u.hostname.lower()

    if host in TIKTOK_SOURCE_HOSTS:
        m = TIKTOK_PATH_RE.search(u.path)
        if not m:
            return None
        vid = m.group(1) or m.group(2) or m.group(3)
        if not vid or not TIKTOK_ID_RE.match(vid):
            return None
        user_match = TIKTOK_CANONICAL_USER_PATH_RE.match(u.path)
        canonical_url = (
            f"https://www.tiktok.com/{user_match.group(1)}/video/{vid}"
            if user_match
            else f"https://www.tiktok.com/video/{vid}"
        )
        return {
            "platform": "tiktok",
            "videoId": vid,
            "url": canonical_url,
            "embedUrl": f"https://www.tiktok.com/player/v1/{vid}?description=1&music_info=1",
        }

    if host in IG_SOURCE_HOSTS:
        m = IG_PATH_RE.match(u.path)
        if not m:
            return None
        kind = "post" if m.group(1) == "p" else "reel"
        sc = m.group(2)
        if not IG_SHORTCODE_RE.match(sc):
            return None
        seg = "p" if kind == "post" else "reel"
        return {
            "platform": "instagram",
            "shortcode": sc,
            "kind": kind,
            "url": f"https://www.instagram.com/{seg}/{sc}/",
            "embedUrl": f"https://www.instagram.com/{seg}/{sc}/embed/",
        }

    if host == "youtu.be":
        m = YT_SHORT_RE.match(u.path)
        if not m or not YT_ID_RE.match(m.group(1)):
            return None
        vid = m.group(1)
        return {
            "platform": "youtube",
            "videoId": vid,
            "url": f"https://www.youtube.com/watch?v={vid}",
            "embedUrl": f"https://www.youtube-nocookie.com/embed/{vid}",
        }

    if host in YT_SOURCE_HOSTS:
        vid = None
        if u.path == "/watch":
            qs = urllib.parse.parse_qs(u.query, keep_blank_values=False)
            cand = (qs.get("v") or [""])[0]
            if YT_ID_RE.match(cand):
                vid = cand
        else:
            m = YT_PATH_RE.match(u.path)
            if m and YT_ID_RE.match(m.group(1)):
                vid = m.group(1)
        if not vid:
            return None
        return {
            "platform": "youtube",
            "videoId": vid,
            "url": f"https://www.youtube.com/watch?v={vid}",
            "embedUrl": f"https://www.youtube-nocookie.com/embed/{vid}",
        }

    return None


def fetch_tiktok_oembed(video_url: str) -> dict | None:
    encoded = urllib.parse.urlencode({"url": video_url})
    oembed_url = f"https://www.tiktok.com/oembed?{encoded}"
    try:
        data = _http_json(oembed_url, TIKTOK_OEMBED_HOSTS, timeout=8)
    except Exception:
        return None
    thumb = sanitize_tiktok_thumbnail(data.get("thumbnail_url"))
    author = _clean_text(data.get("author_name") or data.get("author_unique_id"), 80)
    title = _clean_text(data.get("title"), 240)
    return {
        "author": author or "TikTok Creator",
        "caption": title,
        "thumbnailUrl": thumb,
    }


def fetch_youtube_oembed(video_url: str) -> dict | None:
    encoded = urllib.parse.urlencode({"url": video_url, "format": "json"})
    oembed_url = f"https://www.youtube.com/oembed?{encoded}"
    try:
        data = _http_json(oembed_url, YOUTUBE_OEMBED_HOSTS, timeout=8)
    except Exception:
        return None
    title = _clean_text(data.get("title"), 160)
    author = _clean_text(data.get("author_name"), 80)
    return {
        "title": title or "YouTube Food Review",
        "author": author or "YouTube",
    }


def build_venue_match_tokens(venue_name: str) -> list[str]:
    clean = re.sub(r"\([^)]*\)", " ", venue_name.lower())
    clean = re.sub(r"[^a-z0-9\s]", " ", clean)
    return [tok for tok in clean.split() if len(tok) >= 3 and tok not in TOKEN_STOPWORDS]


def load_valid_venue_ids() -> set[str]:
    if not VENUES_MASTER_PATH.exists():
        return set()
    master = json.loads(VENUES_MASTER_PATH.read_text(encoding="utf-8"))
    venues = master.get("venues") if isinstance(master, dict) else []
    if not isinstance(venues, list):
        return set()
    return {
        str(v["id"])
        for v in venues
        if isinstance(v, dict) and isinstance(v.get("id"), str)
    }


def load_venues_list() -> list[dict]:
    if not VENUES_MASTER_PATH.exists():
        return []
    master = json.loads(VENUES_MASTER_PATH.read_text(encoding="utf-8"))
    venues = master.get("venues") if isinstance(master, dict) else []
    return [v for v in venues if isinstance(v, dict)] if isinstance(venues, list) else []


def validate_enriched_media(data: object, valid_venue_ids: set[str] | None = None) -> list[str]:
    """Validate structure and URL/embed safety of enriched_media_and_events.json."""
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["Top-level enriched JSON must be an object"]
    venues = data.get("venues")
    if not isinstance(venues, dict):
        return ["'venues' field must be an object"]

    for venue_id, entry in venues.items():
        if valid_venue_ids is not None and venue_id not in valid_venue_ids:
            errors.append(f"Unknown venue ID in enriched media: {venue_id}")
        if not isinstance(entry, dict):
            errors.append(f"Venue '{venue_id}' entry must be an object")
            continue

        for idx, tt in enumerate(entry.get("tiktok_videos") or []):
            if not isinstance(tt, dict):
                errors.append(f"{venue_id}.tiktok_videos[{idx}] must be an object")
                continue
            vid = str(tt.get("videoId") or "")
            if not TIKTOK_ID_RE.match(vid):
                errors.append(f"{venue_id}.tiktok_videos[{idx}] invalid videoId: {vid!r}")
                continue
            parsed = parse_social_url(tt.get("url"))
            if not parsed or parsed["platform"] != "tiktok" or parsed["videoId"] != vid:
                errors.append(f"{venue_id}.tiktok_videos[{idx}] unsafe or mismatched url: {tt.get('url')!r}")
            allowed_embeds = {
                f"https://www.tiktok.com/player/v1/{vid}?description=1&music_info=1",
                f"https://www.tiktok.com/embed/v2/{vid}",
            }
            if tt.get("embedUrl") not in allowed_embeds:
                errors.append(
                    f"{venue_id}.tiktok_videos[{idx}] non-canonical embedUrl: {tt.get('embedUrl')!r}"
                )
            if tt.get("thumbnailUrl") is not None and not sanitize_tiktok_thumbnail(tt.get("thumbnailUrl")):
                errors.append(
                    f"{venue_id}.tiktok_videos[{idx}] unsafe thumbnailUrl: {tt.get('thumbnailUrl')!r}"
                )

        for idx, ig in enumerate(entry.get("instagram_reels") or []):
            if not isinstance(ig, dict):
                errors.append(f"{venue_id}.instagram_reels[{idx}] must be an object")
                continue
            sc = str(ig.get("shortcode") or "")
            if not IG_SHORTCODE_RE.match(sc):
                errors.append(f"{venue_id}.instagram_reels[{idx}] invalid shortcode: {sc!r}")
                continue
            kind = ig.get("kind") or "reel"
            if kind not in ("reel", "post"):
                errors.append(f"{venue_id}.instagram_reels[{idx}] invalid kind: {kind!r}")
                continue
            parsed = parse_social_url(ig.get("url"))
            if not parsed or parsed["platform"] != "instagram" or parsed["shortcode"] != sc:
                errors.append(f"{venue_id}.instagram_reels[{idx}] unsafe or mismatched url: {ig.get('url')!r}")
            seg = "p" if kind == "post" else "reel"
            expected_embed = f"https://www.instagram.com/{seg}/{sc}/embed/"
            if ig.get("embedUrl") != expected_embed:
                errors.append(
                    f"{venue_id}.instagram_reels[{idx}] non-canonical embedUrl: {ig.get('embedUrl')!r}"
                )

        for idx, yt in enumerate(entry.get("youtube_videos") or []):
            if not isinstance(yt, dict):
                errors.append(f"{venue_id}.youtube_videos[{idx}] must be an object")
                continue
            vid = str(yt.get("videoId") or "")
            if not YT_ID_RE.match(vid):
                errors.append(f"{venue_id}.youtube_videos[{idx}] invalid videoId: {vid!r}")
                continue
            parsed = parse_social_url(yt.get("url"))
            if not parsed or parsed["platform"] != "youtube" or parsed["videoId"] != vid:
                errors.append(f"{venue_id}.youtube_videos[{idx}] unsafe or mismatched url: {yt.get('url')!r}")
            expected_embed = f"https://www.youtube-nocookie.com/embed/{vid}"
            if yt.get("embedUrl") != expected_embed:
                errors.append(
                    f"{venue_id}.youtube_videos[{idx}] non-canonical embedUrl: {yt.get('embedUrl')!r}"
                )

    return errors


def load_ingest_file(path: pathlib.Path) -> list[dict]:
    """Read and flatten curated ingest JSON strictly under MAX_INGEST_BYTES."""
    if not path.exists() or not path.is_file():
        raise FileNotFoundError(f"Ingest file not found: {path}")
    with path.open("rb") as fh:
        raw_bytes = fh.read(MAX_INGEST_BYTES + 1)
    if len(raw_bytes) > MAX_INGEST_BYTES:
        raise ValueError(
            f"Ingest file exceeds {MAX_INGEST_BYTES} byte cap (>{MAX_INGEST_BYTES} bytes)"
        )
    raw = json.loads(raw_bytes.decode("utf-8"))

    items: list[dict] = []
    if isinstance(raw, list):
        items = [x for x in raw if isinstance(x, dict)]
    elif isinstance(raw, dict):
        if isinstance(raw.get("items"), list):
            items = [x for x in raw["items"] if isinstance(x, dict)]
        elif isinstance(raw.get("venues"), dict):
            for vid, entry in raw["venues"].items():
                if not isinstance(entry, dict):
                    continue
                for tt in entry.get("tiktok_videos") or []:
                    if isinstance(tt, dict):
                        items.append({"venueId": vid, "url": tt.get("url"), **tt})
                for ig in entry.get("instagram_reels") or []:
                    if isinstance(ig, dict):
                        items.append({"venueId": vid, "url": ig.get("url"), **ig})
                for yt in entry.get("youtube_videos") or []:
                    if isinstance(yt, dict):
                        items.append({"venueId": vid, "url": yt.get("url"), **yt})
        else:
            raise ValueError("Ingest object must contain 'items' list or 'venues' mapping")
    else:
        raise ValueError("Ingest JSON must be an array or object")
    return items


def merge_ingest_items(
    enriched: dict,
    items: list[dict],
    valid_venue_ids: set[str],
    *,
    use_oembed: bool = True,
) -> dict[str, int]:
    venues_map = enriched.setdefault("venues", {})
    counts = {"added_tiktok": 0, "added_instagram": 0, "added_youtube": 0, "skipped": 0}

    for item in items:
        vid = _clean_text(item.get("venueId") or item.get("venue_id"), 120)
        if not vid or (valid_venue_ids and vid not in valid_venue_ids):
            counts["skipped"] += 1
            continue
        parsed = parse_social_url(item.get("url"))
        if not parsed:
            counts["skipped"] += 1
            continue

        target = venues_map.setdefault(vid, {})
        platform = parsed["platform"]

        if platform == "tiktok":
            tt_list = target.setdefault("tiktok_videos", [])
            if any(x.get("videoId") == parsed["videoId"] for x in tt_list if isinstance(x, dict)):
                counts["skipped"] += 1
                continue
            if len(tt_list) >= MAX_MEDIA_PER_TYPE:
                counts["skipped"] += 1
                continue
            meta = fetch_tiktok_oembed(parsed["url"]) if use_oembed else None
            author = _clean_text(item.get("author"), 80) or (meta or {}).get("author") or "TikTok Creator"
            caption = _clean_text(item.get("caption"), 240) or (meta or {}).get("caption") or f"{vid} on TikTok"
            thumb = sanitize_tiktok_thumbnail(item.get("thumbnailUrl")) or (meta or {}).get("thumbnailUrl")
            record = {
                "videoId": parsed["videoId"],
                "url": parsed["url"],
                "embedUrl": parsed["embedUrl"],
                "author": author,
                "caption": caption,
            }
            if thumb:
                record["thumbnailUrl"] = thumb
            tt_list.insert(0, record)
            counts["added_tiktok"] += 1

        elif platform == "instagram":
            ig_list = target.setdefault("instagram_reels", [])
            if any(x.get("shortcode") == parsed["shortcode"] for x in ig_list if isinstance(x, dict)):
                counts["skipped"] += 1
                continue
            if len(ig_list) >= MAX_MEDIA_PER_TYPE:
                counts["skipped"] += 1
                continue
            kind = "post" if (item.get("kind") == "post" or parsed["kind"] == "post") else "reel"
            seg = "p" if kind == "post" else "reel"
            ig_list.insert(
                0,
                {
                    "shortcode": parsed["shortcode"],
                    "kind": kind,
                    "url": f"https://www.instagram.com/{seg}/{parsed['shortcode']}/",
                    "embedUrl": f"https://www.instagram.com/{seg}/{parsed['shortcode']}/embed/",
                    "author": _clean_text(item.get("author"), 80)
                    or ("Instagram Post" if kind == "post" else "Instagram Reel"),
                    "caption": _clean_text(item.get("caption"), 240)
                    or ("Instagram Post" if kind == "post" else "Instagram Reel"),
                },
            )
            counts["added_instagram"] += 1

        elif platform == "youtube":
            yt_list = target.setdefault("youtube_videos", [])
            if any(x.get("videoId") == parsed["videoId"] for x in yt_list if isinstance(x, dict)):
                counts["skipped"] += 1
                continue
            if len(yt_list) >= MAX_MEDIA_PER_TYPE:
                counts["skipped"] += 1
                continue
            meta = fetch_youtube_oembed(parsed["url"]) if use_oembed else None
            yt_list.append(
                {
                    "videoId": parsed["videoId"],
                    "title": _clean_text(item.get("title") or item.get("caption"), 160)
                    or (meta or {}).get("title")
                    or "YouTube Food Review",
                    "author": _clean_text(item.get("author"), 80)
                    or (meta or {}).get("author")
                    or "YouTube",
                    "url": parsed["url"],
                    "embedUrl": parsed["embedUrl"],
                    "thumbnailUrl": f"https://i.ytimg.com/vi/{parsed['videoId']}/hqdefault.jpg",
                }
            )
            counts["added_youtube"] += 1

    return counts


def discover_for_venue(
    venue: dict,
    *,
    serper_key: str,
    brave_key: str,
) -> list[dict]:
    """Query Serper or Brave for curated TikTok / Instagram URLs matching this venue."""
    name = str(venue.get("name") or "").strip()
    neighborhood = str(venue.get("neighborhood") or "Sydney").strip()
    if not name:
        return []
    tokens = build_venue_match_tokens(name)
    query = f'"{name}" "{neighborhood}" Sydney (site:tiktok.com OR site:instagram.com/reel OR site:instagram.com/p)'
    candidate_urls: list[str] = []

    if serper_key:
        try:
            payload = json.dumps({"q": query, "num": 6, "gl": "au", "hl": "en"}).encode("utf-8")
            data = _http_json(
                "https://google.serper.dev/search",
                SERPER_HOSTS,
                method="POST",
                headers={"X-API-KEY": serper_key, "Content-Type": "application/json"},
                body=payload,
                timeout=8,
            )
            for row in data.get("organic") or []:
                if isinstance(row, dict) and isinstance(row.get("link"), str):
                    candidate_urls.append(row["link"])
        except Exception:
            pass
    elif brave_key:
        try:
            qs = urllib.parse.urlencode({"q": query, "count": 6, "country": "au"})
            data = _http_json(
                f"https://api.search.brave.com/res/v1/web/search?{qs}",
                BRAVE_HOSTS,
                headers={"X-Subscription-Token": brave_key, "Accept": "application/json"},
                timeout=8,
            )
            results = (data.get("web") or {}).get("results") or []
            for row in results:
                if isinstance(row, dict) and isinstance(row.get("url"), str):
                    candidate_urls.append(row["url"])
        except Exception:
            pass

    found: list[dict] = []
    seen_urls: set[str] = set()
    for raw_u in candidate_urls:
        parsed = parse_social_url(raw_u)
        if not parsed or parsed["url"] in seen_urls:
            continue
        seen_urls.add(parsed["url"])
        if parsed["platform"] == "tiktok":
            meta = fetch_tiktok_oembed(parsed["url"])
            if not meta:
                continue
            hay = f"{meta.get('caption', '')} {meta.get('author', '')}".lower()
            if tokens and not any(tok in hay for tok in tokens):
                continue
            found.append(
                {
                    "venueId": venue["id"],
                    "url": parsed["url"],
                    "author": meta["author"],
                    "caption": meta["caption"],
                    "thumbnailUrl": meta.get("thumbnailUrl"),
                }
            )
        elif parsed["platform"] == "instagram":
            found.append(
                {
                    "venueId": venue["id"],
                    "url": parsed["url"],
                    "kind": parsed["kind"],
                    "caption": f"{name} on Instagram",
                }
            )
    return found


def write_synced_enriched(data: dict) -> None:
    data["last_updated"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    serialized = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    ENRICHED_PATH.parent.mkdir(parents=True, exist_ok=True)
    FULLSTACK_ENRICHED_PATH.parent.mkdir(parents=True, exist_ok=True)
    with ENRICHED_PATH.open("w", encoding="utf-8", newline="\n") as f:
        f.write(serialized)
    with FULLSTACK_ENRICHED_PATH.open("w", encoding="utf-8", newline="\n") as f:
        f.write(serialized)


def run_build_site() -> int:
    proc = subprocess.run(
        [sys.executable, str(BUILD_SCRIPT_PATH)],
        cwd=str(ROOT),
        check=False,
    )
    return proc.returncode


def cmd_verify() -> int:
    if not ENRICHED_PATH.exists():
        print(f"ERROR: Missing {ENRICHED_PATH}", file=sys.stderr)
        return 1
    if not FULLSTACK_ENRICHED_PATH.exists():
        print(f"ERROR: Missing {FULLSTACK_ENRICHED_PATH}", file=sys.stderr)
        return 1

    root_data = json.loads(ENRICHED_PATH.read_text(encoding="utf-8"))
    fs_data = json.loads(FULLSTACK_ENRICHED_PATH.read_text(encoding="utf-8"))
    if root_data != fs_data:
        print(
            "ERROR: data/enriched_media_and_events.json and fullstack/data/enriched_media_and_events.json differ",
            file=sys.stderr,
        )
        return 1

    valid_ids = load_valid_venue_ids()
    errors = validate_enriched_media(root_data, valid_ids if valid_ids else None)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    venues_obj = root_data.get("venues") or {}
    tt_total = sum(len((v or {}).get("tiktok_videos") or []) for v in venues_obj.values())
    ig_total = sum(len((v or {}).get("instagram_reels") or []) for v in venues_obj.values())
    yt_total = sum(len((v or {}).get("youtube_videos") or []) for v in venues_obj.values())
    print(
        f"Verified enriched media parity ({len(venues_obj)} venues): {tt_total} TikToks, {ig_total} IG posts/reels, {yt_total} YouTube videos."
    )
    return 0


def cmd_ingest(ingest_file: pathlib.Path, *, use_oembed: bool, rebuild: bool) -> int:
    valid_ids = load_valid_venue_ids()
    enriched = json.loads(ENRICHED_PATH.read_text(encoding="utf-8"))
    items = load_ingest_file(ingest_file)
    counts = merge_ingest_items(enriched, items, valid_ids, use_oembed=use_oembed)
    errors = validate_enriched_media(enriched, valid_ids if valid_ids else None)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1
    if counts["added_tiktok"] or counts["added_instagram"] or counts["added_youtube"]:
        write_synced_enriched(enriched)
        if rebuild:
            rc = run_build_site()
            if rc != 0:
                return rc
    print(
        "Ingest complete: "
        f"+{counts['added_tiktok']} TikToks, "
        f"+{counts['added_instagram']} Instagram, "
        f"+{counts['added_youtube']} YouTube "
        f"(skipped {counts['skipped']})."
    )
    return 0


def cmd_discover(*, limit: int, dry_run: bool, venue_filter: str | None, rebuild: bool) -> int:
    serper_key = os.environ.get("SERPER_API_KEY", "").strip()
    brave_key = os.environ.get("BRAVE_SEARCH_API_KEY", "").strip()
    venues = [v for v in load_venues_list() if v.get("tier") != "hq"]
    if venue_filter:
        venues = [v for v in venues if v.get("id") == venue_filter]
    targets = venues[: max(0, limit)]

    if dry_run or (not serper_key and not brave_key):
        mode = "dry-run" if dry_run else "no SERPER_API_KEY or BRAVE_SEARCH_API_KEY configured"
        print(f"Discover ({mode}): checked {len(targets)} target venues; 0 writes performed.")
        return 0

    enriched = json.loads(ENRICHED_PATH.read_text(encoding="utf-8"))
    venues_map = enriched.get("venues") or {}
    discovered_items: list[dict] = []
    for venue in targets:
        vid = str(venue.get("id") or "")
        existing = venues_map.get(vid) or {}
        if (existing.get("tiktok_videos") or []) and (existing.get("instagram_reels") or []):
            continue
        discovered_items.extend(
            discover_for_venue(venue, serper_key=serper_key, brave_key=brave_key)
        )

    valid_ids = load_valid_venue_ids()
    counts = merge_ingest_items(enriched, discovered_items, valid_ids, use_oembed=False)
    errors = validate_enriched_media(enriched, valid_ids if valid_ids else None)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1
    if counts["added_tiktok"] or counts["added_instagram"] or counts["added_youtube"]:
        write_synced_enriched(enriched)
        if rebuild:
            rc = run_build_site()
            if rc != 0:
                return rc
    print(
        f"Discover complete across {len(targets)} venues: "
        f"+{counts['added_tiktok']} TikToks, +{counts['added_instagram']} Instagram."
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Curate and verify social media embeds for wheresgood.food")
    parser.add_argument("--verify", action="store_true", help="Verify enriched JSON parity and embed safety")
    parser.add_argument("--ingest", type=pathlib.Path, help="Ingest curated TikTok/Instagram/YouTube JSON file")
    parser.add_argument("--discover", action="store_true", help="Best-effort discovery via SERPER_API_KEY or BRAVE_SEARCH_API_KEY")
    parser.add_argument("--limit", type=int, default=20, help="Max venues to check during --discover")
    parser.add_argument("--venue", type=str, default=None, help="Specific venue ID to target during --discover")
    parser.add_argument("--dry-run", action="store_true", help="Preview --discover without network calls or writes")
    parser.add_argument("--no-oembed", action="store_true", help="Skip network oEmbed enrichment during --ingest")
    parser.add_argument("--no-build", action="store_true", help="Skip running scripts/build_site.py after writes")
    args = parser.parse_args(argv)

    if args.verify:
        return cmd_verify()
    if args.ingest is not None:
        return cmd_ingest(args.ingest, use_oembed=not args.no_oembed, rebuild=not args.no_build)
    if args.discover:
        return cmd_discover(
            limit=args.limit,
            dry_run=args.dry_run,
            venue_filter=args.venue,
            rebuild=not args.no_build,
        )

    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
