#!/usr/bin/env python3
"""Sanctioned Social Ingestion & Multi-City Discovery for wheresgood.food
(Sydney & Melbourne).

Supports four clean, sanctioned modes (never bypasses anti-bot/CAPTCHA/login walls):
  1. Official Data Exports & Curated Link Ingestion:
     `python scripts/sync_from_social.py --ingest saved_links.txt`
     `python scripts/sync_from_social.py --ingest saved_posts.json` (Instagram saved/collections/likes export)
     `python scripts/sync_from_social.py --ingest user_data_tiktok.json` (TikTok Videos, Collections & Likes export)
     Accepts TikTok URLs (including vt.tiktok.com / vm.tiktok.com resolved safely to oEmbed
     and detects TikTok collection links), Instagram Reel/Post URLs, X URLs, or JSON arrays.
  2. Zero-Key Public Discovery RSS:
     `python scripts/sync_from_social.py --discover --city all`
     Indexes public Google News AU, Concrete Playground, Sitchu, Good Food & Secret City RSS feeds.
  3. Zero-Key Creator YouTube Channel Feed:
     `python scripts/sync_from_social.py --youtube-channel UC... --city all`
  4. Optional Apify Dataset Hook (user-supplied API token):
     `APIFY_TOKEN=... APIFY_DATASET_ID=... python scripts/sync_from_social.py --apify`
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
sys.path.insert(0, str(ROOT / "scripts"))

import enrich_social_and_geo as geo_mod  # noqa: E402

TIKTOK_HOSTS = {"tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"}
INSTAGRAM_HOSTS = {"instagram.com", "www.instagram.com", "instagr.am"}
X_HOSTS = {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}

MAX_WORK_QUEUE = 1000
MAX_COLLECTIONS = 10


def _is_safe_social_https_url(url: str) -> bool:
    clean = (url or "").strip()
    if not clean or clean.startswith("-"):
        return False
    try:
        parsed = urllib.parse.urlparse(clean)
    except Exception:
        return False
    return (
        parsed.scheme.lower() == "https"
        and bool(parsed.hostname)
        and not parsed.username
        and not parsed.password
    )


def detect_platform(url: str) -> str:
    if not _is_safe_social_https_url(url):
        return "unknown"
    try:
        host = (urllib.parse.urlparse(url.strip()).hostname or "").lower()
    except Exception:
        return "unknown"
    if host in TIKTOK_HOSTS:
        return "tiktok"
    if host in INSTAGRAM_HOSTS:
        return "instagram"
    if host in X_HOSTS:
        return "x"
    return "unknown"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def resolve_tiktok_short_url(url: str) -> str:
    clean = (url or "").strip()
    if not _is_safe_social_https_url(clean):
        return ""
    parsed = urllib.parse.urlparse(clean)
    host = (parsed.hostname or "").lower()
    if host not in {"vm.tiktok.com", "vt.tiktok.com"}:
        return clean
    opener = urllib.request.build_opener(_NoRedirect())
    req = urllib.request.Request(clean, method="GET", headers={"User-Agent": geo_mod.UA})
    try:
        opener.open(req, timeout=6)
    except urllib.error.HTTPError as exc:
        loc = exc.headers.get("Location")
        if loc and _is_safe_social_https_url(loc):
            loc_host = (urllib.parse.urlparse(loc.strip()).hostname or "").lower()
            if loc_host in TIKTOK_HOSTS:
                return loc.strip().split("?")[0]
    except Exception:
        pass
    return clean


def parse_tiktok_collection_url(url: str) -> dict[str, str] | None:
    if not _is_safe_social_https_url(url):
        return None
    m = re.search(r"/@([^/]+)/collection/([^/?#]+)", url, re.I)
    if not m:
        return None
    owner = f"@{m.group(1).lstrip('@')}"
    slug = re.sub(r"-\d+$", "", urllib.parse.unquote(m.group(2))).replace("-", " ").strip()
    return {"owner": owner, "collection": slug or m.group(2)}


def fetch_tiktok_oembed(url: str) -> tuple[str, dict[str, str] | None]:
    canonical = resolve_tiktok_short_url(url)
    if parse_tiktok_collection_url(canonical):
        return canonical, None
    res = geo_mod.verify_tiktok_oembed(canonical)
    if res:
        res["sourceUrl"] = canonical
    return canonical, res


def extract_instagram_shortcode(url: str) -> str | None:
    m = re.search(r"/(?:reel|p|tv)/([A-Za-z0-9_-]{5,20})", url)
    return m.group(1) if m else None


def load_city_datasets() -> dict[str, dict[str, Any]]:
    datasets: dict[str, dict[str, Any]] = {}
    for city, spec in geo_mod.CITY_SPEC.items():
        mpath = DATA_DIR / spec["master"]
        epath = DATA_DIR / spec["enriched"]
        master = json.loads(mpath.read_text(encoding="utf-8"))
        enriched = json.loads(epath.read_text(encoding="utf-8")) if epath.exists() else {"venues": {}}
        datasets[city] = {
            "master_path": mpath,
            "enriched_path": epath,
            "master": master,
            "enriched": enriched,
        }
    return datasets


def _norm_text(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")
    s = s.replace("’", "'").replace("‘", "'").replace("&", " and ")
    return re.sub(r"\s+", " ", s).strip().lower()


def fetch_public_tiktok_collection(url: str) -> list[dict[str, str]]:
    """Fetch public TikTok collection entries via yt-dlp flat-playlist extractor."""
    clean = (url or "").strip()
    if not _is_safe_social_https_url(clean):
        return []
    host = (urllib.parse.urlparse(clean).hostname or "").lower()
    if host not in TIKTOK_HOSTS or not parse_tiktok_collection_url(clean):
        return []

    ytdlp_exe = shutil.which("yt-dlp")
    uvx_exe = shutil.which("uvx")
    if ytdlp_exe:
        cmd = [ytdlp_exe, "--flat-playlist", "--dump-single-json", "--no-warnings", "--", clean]
    elif uvx_exe and not os.environ.get("CI"):
        cmd = [uvx_exe, "yt-dlp", "--flat-playlist", "--dump-single-json", "--no-warnings", "--", clean]
    else:
        return []
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
        if proc.returncode != 0 or not proc.stdout.strip():
            return []
        data = json.loads(proc.stdout)
        out: list[dict[str, str]] = []
        for entry in data.get("entries") or []:
            vid = str(entry.get("id") or "").strip()
            vurl = str(entry.get("url") or "").strip()
            if not vurl and vid:
                uploader = str(entry.get("uploader") or "creator").lstrip("@")
                vurl = f"https://www.tiktok.com/@{uploader}/video/{vid}"
            if not vurl:
                continue
            desc = str(entry.get("description") or entry.get("title") or "").strip()
            out.append({
                "url": vurl,
                "note": desc,
                "handle": str(entry.get("uploader") or "").strip(),
                "video_id": vid,
            })
        return out
    except Exception:
        return []


def match_venue_in_datasets(
    text: str,
    datasets: dict[str, dict[str, Any]],
    preferred_city: str | None = None,
) -> tuple[str, dict[str, Any]] | None:
    low = _norm_text(text)
    cities = list(datasets.keys())
    if preferred_city in datasets:
        cities = [preferred_city] + [c for c in cities if c != preferred_city]

    for city in cities:
        for v in datasets[city]["master"].get("venues", []):
            if v.get("tier") in ("hq", "precinct"):
                continue
            ig = _norm_text((v.get("instagram_handle") or "").lstrip("@"))
            if ig and len(ig) >= 4 and re.search(r"(?<![a-z0-9_])" + re.escape(ig) + r"(?![a-z0-9_])", low):
                return city, v
            terms = v.get("match_terms") or [v.get("canonical_name", ""), v.get("name", "")]
            for term in terms:
                clean = _norm_text(term.split("(")[0])
                if len(clean) < 4:
                    continue
                if re.search(r"(?<![a-z0-9])" + re.escape(clean) + r"(?![a-z0-9])", low):
                    return city, v
    return None


def _extract_instagram_export_entries(data: dict[str, Any]) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    # Instagram saved_posts.json
    for item in data.get("saved_saved_media") or []:
        smap = item.get("string_map_data") or {}
        href = (smap.get("Saved on") or {}).get("href") or ""
        title = item.get("title") or ""
        if href:
            out.append({"url": str(href), "note": str(title)})

    # Instagram saved_collections.json (preserves collection label in note)
    current_collection = ""
    for item in data.get("saved_saved_collections") or []:
        if not isinstance(item, dict):
            continue
        smap = item.get("string_map_data") or {}
        if item.get("title") == "Collection" and (smap.get("Name") or {}).get("value"):
            current_collection = str(smap["Name"]["value"]).strip()
            continue
        col_title = str((smap.get("Name") or {}).get("value") or current_collection or "").strip()
        href = (smap.get("Added Time") or smap.get("Saved on") or {}).get("href") or ""
        if not href:
            for v in smap.values():
                if isinstance(v, dict) and str(v.get("href") or "").startswith("http"):
                    href = str(v["href"])
                    break
        if href:
            note_bits = [x for x in (item.get("title") or "", col_title) if x and x != "Collection"]
            out.append({"url": href, "note": " · ".join(dict.fromkeys(note_bits))})

    # Instagram liked_posts.json
    for item in data.get("likes_media_likes") or []:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "")
        for sitem in item.get("string_list_data") or []:
            href = (sitem or {}).get("href") or ""
            if href:
                out.append({"url": str(href), "note": title})
    return out


def _walk_tiktok_links(node: Any, note_hint: str, out: list[dict[str, str]]) -> None:
    if isinstance(node, list):
        for el in node:
            _walk_tiktok_links(el, note_hint, out)
    elif isinstance(node, dict):
        local_note = str(
            node.get("CollectionName")
            or node.get("collectionName")
            or node.get("Name")
            or node.get("name")
            or note_hint
            or ""
        ).strip()
        link = node.get("Link") or node.get("link") or node.get("URL") or node.get("url")
        if isinstance(link, str) and link.startswith("http"):
            out.append({"url": link.strip(), "note": local_note})
        for k, v in node.items():
            if k not in {"Link", "link", "URL", "url"} and isinstance(v, (dict, list)):
                key_hint = k if ("collection" in k.lower() and not isinstance(v, dict)) else local_note
                _walk_tiktok_links(v, key_hint, out)


def _extract_tiktok_export_entries(data: dict[str, Any]) -> list[dict[str, str]]:
    activity = data.get("Activity") or data.get("Your Activity")
    if not isinstance(activity, dict):
        return []
    out: list[dict[str, str]] = []
    seen_urls: set[str] = set()

    def _add(entries: list[dict[str, str]]) -> None:
        for ent in entries:
            u = ent["url"]
            if u not in seen_urls or ent.get("note"):
                seen_urls.add(u)
                out.append(ent)

    # 1. Favorite Collections (holds named collections such as "melb-ideas")
    for key, val in activity.items():
        if "collection" in key.lower():
            tmp: list[dict[str, str]] = []
            _walk_tiktok_links(val, "", tmp)
            _add(tmp)

    # 2. Favorite Videos
    favs = activity.get("Favorite Videos") or {}
    vlist = favs.get("FavoriteVideoList") or favs.get("FavoriteVideos") or []
    _add([
        {"url": str(x.get("Link") or x.get("link") or ""), "note": str(x.get("Note") or "")}
        for x in vlist
        if isinstance(x, dict) and (x.get("Link") or x.get("link"))
    ])

    # 3. Liked Videos
    likes = activity.get("Like List") or {}
    llist = likes.get("ItemFavoriteList") or []
    _add([
        {"url": str(x.get("Link") or x.get("link") or ""), "note": ""}
        for x in llist
        if isinstance(x, dict) and (x.get("Link") or x.get("link"))
    ])
    return out


def parse_ingest_file(path: pathlib.Path) -> list[dict[str, str]]:
    raw = path.read_text(encoding="utf-8").strip()
    if not raw:
        return []
    if path.suffix.lower() != ".json" and not raw.startswith("{") and not raw.startswith("["):
        items: list[dict[str, str]] = []
        for line in raw.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "|" in line:
                url_part, note_part = line.split("|", 1)
                items.append({"url": url_part.strip(), "note": note_part.strip()})
            else:
                items.append({"url": line})
        return items

    data = json.loads(raw)
    if isinstance(data, dict):
        if any(k in data for k in ("saved_saved_media", "saved_saved_collections", "likes_media_likes")):
            return _extract_instagram_export_entries(data)
        if "Activity" in data or "Your Activity" in data:
            return _extract_tiktok_export_entries(data)

    if isinstance(data, list):
        out = []
        for item in data:
            if isinstance(item, str):
                out.append({"url": item, "note": ""})
            elif isinstance(item, dict) and item.get("url"):
                out.append({
                    "url": str(item["url"]),
                    "note": str(item.get("note") or item.get("caption") or ""),
                    "city": str(item.get("city") or ""),
                    "handle": str(item.get("handle") or ""),
                })
        return out
    return []


def ingest_items(items: list[dict[str, str]], dry_run: bool = False) -> dict[str, Any]:
    datasets = load_city_datasets()
    pending_path = DATA_DIR / "pending_social_review.json"
    pending = json.loads(pending_path.read_text(encoding="utf-8")) if pending_path.exists() else []
    pending_urls = {p.get("url") for p in pending}

    matched_count = 0
    embedded_tiktok = 0
    embedded_ig = 0
    queued_count = 0
    geo_lookups = 0
    collection_urls: list[dict[str, str]] = []
    collections_expanded: list[dict[str, Any]] = []

    work_queue: list[dict[str, str]] = list(items[:MAX_WORK_QUEUE])
    seen_collections: set[str] = set()
    idx = 0
    while idx < len(work_queue) and idx < MAX_WORK_QUEUE:
        item = work_queue[idx]
        idx += 1
        url = (item.get("url") or "").strip()
        note = (item.get("note") or "").strip()
        preferred_city = (item.get("city") or "").strip().lower() or None
        pre_video_id = (item.get("video_id") or "").strip()
        platform = detect_platform(url)
        if platform == "unknown":
            continue

        caption = note
        author = (item.get("handle") or "").strip()
        canonical_url = url
        tt_meta: dict[str, str] | None = None
        ig_shortcode: str | None = None

        if platform == "tiktok":
            canonical_url = resolve_tiktok_short_url(url)
            if not canonical_url:
                continue
            col = parse_tiktok_collection_url(canonical_url)
            if col:
                col_key = canonical_url.split("?")[0].rstrip("/").lower()
                if col_key in seen_collections or len(seen_collections) >= MAX_COLLECTIONS:
                    continue
                seen_collections.add(col_key)
                expanded = fetch_public_tiktok_collection(canonical_url)
                if expanded:
                    collections_expanded.append({
                        "url": canonical_url,
                        "owner": col["owner"],
                        "collection": col["collection"],
                        "videos_found": len(expanded),
                    })
                    for ent in expanded:
                        if len(work_queue) >= MAX_WORK_QUEUE:
                            break
                        if preferred_city and not ent.get("city"):
                            ent["city"] = preferred_city
                        work_queue.append(ent)
                else:
                    collection_urls.append({
                        "short_url": url,
                        "resolved_url": canonical_url,
                        "owner": col["owner"],
                        "collection": col["collection"],
                        "action": "Collection returned 0 public entries. Make the TikTok collection public or export user_data_tiktok.json (Activity -> Favorite Collection) and pass it to --ingest.",
                    })
                continue
            if re.fullmatch(r"\d{10,24}", pre_video_id):
                tt_meta = {
                    "videoId": pre_video_id,
                    "sourceUrl": canonical_url,
                    "embedUrl": f"https://www.tiktok.com/embed/v2/{pre_video_id}",
                    "author": author or "TikTok Creator",
                    "caption": note,
                    "thumbnailUrl": "",
                }
            else:
                canonical_url, tt_meta = fetch_tiktok_oembed(canonical_url)
                if tt_meta:
                    caption = f"{tt_meta.get('caption', '')} {note}".strip()
                    author = author or tt_meta.get("author") or "TikTok Creator"
        elif platform == "instagram":
            ig_shortcode = extract_instagram_shortcode(url)

        hit = match_venue_in_datasets(f"{caption} {canonical_url}", datasets, preferred_city=preferred_city)
        if hit:
            city, venue = hit
            matched_count += 1
            extra = datasets[city]["enriched"].setdefault("venues", {}).setdefault(venue["id"], {})
            extra["hot_30d"] = True
            extra["recent_30d_mentions"] = int(extra.get("recent_30d_mentions") or venue.get("citations") or 1) + 1
            venue["hot_30d"] = True

            sources = set(venue.get("sources") or [])
            sources.add(platform)
            venue["sources"] = sorted(sources)

            if author:
                handle = author if author.startswith("@") else f"@{author}"
                creators = venue.setdefault("creators", [])
                if not any(c.get("handle", "").lower() == handle.lower() for c in creators):
                    creators.append({"handle": handle, "platform": platform, "url": canonical_url})

            if tt_meta:
                vids = extra.setdefault("tiktok_videos", [])
                if not any(v.get("videoId") == tt_meta["videoId"] for v in vids):
                    vids.insert(0, {
                        "videoId": tt_meta["videoId"],
                        "url": tt_meta.get("sourceUrl") or canonical_url,
                        "embedUrl": tt_meta["embedUrl"],
                        "author": tt_meta["author"],
                        "caption": tt_meta["caption"] or f"{venue['name']} on TikTok",
                        "thumbnailUrl": tt_meta.get("thumbnailUrl") or "",
                    })
                    embedded_tiktok += 1
            elif ig_shortcode:
                reels = extra.setdefault("instagram_reels", [])
                if not any(r.get("shortcode") == ig_shortcode for r in reels):
                    reels.insert(0, {
                        "shortcode": ig_shortcode,
                        "url": canonical_url,
                        "embedUrl": f"https://www.instagram.com/reel/{ig_shortcode}/embed/",
                        "author": author or (f"@{venue.get('instagram_handle')}" if venue.get("instagram_handle") else "Instagram Reel"),
                        "caption": caption or f"{venue['name']} on Instagram",
                    })
                    embedded_ig += 1
        else:
            if canonical_url not in pending_urls:
                cand_city = preferred_city or ("melbourne" if any(w in f"{caption}".lower() for w in ("melbourne", "fitzroy", "carlton", "collingwood", "richmond", "south yarra", "prahran")) else "sydney")
                geo_hit = None
                if not dry_run and geo_lookups < 20:
                    pin_m = re.search(r"📍\s*([^\n\r#@|—]{3,45})", caption)
                    place_hint = pin_m.group(1).strip() if pin_m else (note if (note and 3 <= len(note) <= 45 and "#" not in note) else "")
                    if place_hint:
                        geo_hit = geo_mod.geocode_photon(place_hint, "", cand_city)
                        geo_lookups += 1
                pending.append({
                    "url": canonical_url,
                    "platform": platform,
                    "city_guess": cand_city,
                    "author": author,
                    "caption": caption[:280],
                    "geocoded_coords": geo_hit,
                    "discovered_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
                })
                pending_urls.add(canonical_url)
                queued_count += 1

    if not dry_run and (matched_count > 0 or queued_count > 0):
        for city, bundle in datasets.items():
            bundle["master_path"].write_text(json.dumps(bundle["master"], indent=2, ensure_ascii=False), encoding="utf-8")
            bundle["enriched_path"].write_text(json.dumps(bundle["enriched"], indent=2, ensure_ascii=False), encoding="utf-8")
        if queued_count > 0 or pending_path.exists():
            pending_path.write_text(json.dumps(pending[-150:], indent=2, ensure_ascii=False), encoding="utf-8")
        import build_site
        build_site.build()

    return {
        "input_items": len(items),
        "processed_items": len(work_queue),
        "matched_venues": matched_count,
        "embedded_tiktok": embedded_tiktok,
        "embedded_instagram": embedded_ig,
        "collections_expanded": collections_expanded,
        "collection_urls_detected": collection_urls,
        "queued_for_review": queued_count,
        "dry_run": dry_run,
    }


def _decode_xml(raw: str) -> str:
    txt = re.sub(r"<!\[CDATA\[([\s\S]*?)\]\]>", r"\1", raw)
    txt = re.sub(r"<[^>]+>", " ", txt)
    return re.sub(r"\s+", " ", html.unescape(txt)).strip()


def discover_public_social_news(city: str = "all", dry_run: bool = False) -> dict[str, Any]:
    datasets = load_city_datasets()
    target_cities = ["sydney", "melbourne"] if city == "all" else [city]
    feeds_by_city = {
        "sydney": [
            ("GNews Sydney TikTok/IG", "https://news.google.com/rss/search?q=Sydney+(restaurant+OR+cafe+OR+bakery+OR+matcha+OR+bar+OR+burger)+(TikTok+OR+Instagram+OR+viral)&hl=en-AU&gl=AU&ceid=AU:en"),
            ("GNews Sydney AU Food Guides", "https://news.google.com/rss/search?q=Sydney+(new+restaurant+OR+best+cafe+OR+viral+bakery+OR+best+burger)+site:broadsheet.com.au+OR+site:theurbanlist.com+OR+site:sitchu.com.au+OR+site:concreteplayground.com+OR+site:gourmettraveller.com.au+OR+site:timeout.com&hl=en-AU&gl=AU&ceid=AU:en"),
            ("Concrete Playground Sydney", "https://concreteplayground.com/sydney/feed"),
            ("SMH Good Food", "https://www.smh.com.au/rss/goodfood.xml"),
            ("Sitchu Australia", "https://sitchu.com.au/feed/"),
            ("Secret Sydney", "https://secretsydney.com/feed/"),
        ],
        "melbourne": [
            ("GNews Melbourne TikTok/IG", "https://news.google.com/rss/search?q=Melbourne+(restaurant+OR+cafe+OR+bakery+OR+matcha+OR+bar+OR+burger)+(TikTok+OR+Instagram+OR+viral)&hl=en-AU&gl=AU&ceid=AU:en"),
            ("GNews Melbourne AU Food Guides", "https://news.google.com/rss/search?q=Melbourne+(new+restaurant+OR+best+cafe+OR+viral+bakery+OR+best+burger)+site:broadsheet.com.au+OR+site:theurbanlist.com+OR+site:sitchu.com.au+OR+site:concreteplayground.com+OR+site:gourmettraveller.com.au+OR+site:timeout.com&hl=en-AU&gl=AU&ceid=AU:en"),
            ("Concrete Playground Melbourne", "https://concreteplayground.com/melbourne/feed"),
            ("The Age Good Food", "https://www.theage.com.au/rss/goodfood.xml"),
            ("Sitchu Australia", "https://sitchu.com.au/feed/"),
            ("Secret Melbourne", "https://secretmelbourne.com/feed/"),
        ],
    }

    pending_path = DATA_DIR / "pending_social_review.json"
    pending = json.loads(pending_path.read_text(encoding="utf-8")) if pending_path.exists() else []
    pending_urls = {p.get("url") for p in pending}

    matched_hits: list[str] = []
    discovered_stories = 0
    queued = 0
    buzz_added = 0
    seen_feed_urls: set[str] = set()

    for c in target_cities:
        for feed_label, feed_url in feeds_by_city[c]:
            req = urllib.request.Request(feed_url, headers={"User-Agent": "wheresgood-food-atlas/1.0"})
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    xml = resp.read().decode("utf-8", "ignore")
            except Exception as exc:
                print(f"[warn] RSS fetch failed ({feed_label}): {exc}", file=sys.stderr)
                continue

            for item_xml in re.findall(r"<item>[\s\S]*?</item>", xml)[:15]:
                t_m = re.search(r"<title>([\s\S]*?)</title>", item_xml)
                l_m = re.search(r"<link>([\s\S]*?)</link>", item_xml)
                s_m = re.search(r"<source[^>]*>([\s\S]*?)</source>", item_xml)
                title = _decode_xml(t_m.group(1)) if t_m else ""
                url = _decode_xml(l_m.group(1)) if l_m else ""
                src = (_decode_xml(s_m.group(1)) if s_m else feed_label)[:80]
                if not title or not _is_safe_social_https_url(url) or len(url) > 500:
                    continue
                if url in seen_feed_urls:
                    continue
                seen_feed_urls.add(url)

                low_t = title.lower()
                other_city = "melbourne" if c == "sydney" else "sydney"
                if "sitchu" in feed_label.lower() and other_city in low_t and c not in low_t:
                    continue

                discovered_stories += 1
                hit = match_venue_in_datasets(title, datasets, preferred_city=c)
                if hit:
                    h_city, v = hit
                    matched_hits.append(f"{h_city}:{v['id']}")
                    extra = datasets[h_city]["enriched"].setdefault("venues", {}).setdefault(v["id"], {})
                    reviews = extra.setdefault("featured_reviews", [])
                    already = any(
                        r.get("url") == url or r.get("snippet", "")[:70] == title[:70]
                        for r in reviews
                    )
                    if not already:
                        extra["hot_30d"] = True
                        v["hot_30d"] = True
                        extra["recent_30d_mentions"] = int(extra.get("recent_30d_mentions") or v.get("citations") or 1) + 1
                        src_low = f"{src} {url} {feed_label}".lower()
                        rev_source = (
                            "tiktok" if "tiktok" in low_t
                            else "instagram" if ("instagram" in low_t or "reel" in low_t)
                            else "broadsheet" if "broadsheet" in src_low
                            else "goodfood" if ("goodfood" in src_low or "good food" in src_low or "smh.com.au" in src_low or "theage.com.au" in src_low)
                            else "timeout" if ("timeout" in src_low or "time out" in src_low)
                            else "concrete_playground" if "concrete" in src_low
                            else "urban_list" if "urban" in src_low
                            else "sitchu" if "sitchu" in src_low
                            else "gourmet_traveller" if "gourmet" in src_low
                            else "editorial"
                        )
                        reviews.append({
                            "source": rev_source,
                            "author": src,
                            "rating": 5,
                            "snippet": title[:220],
                            "url": url,
                            "dateLabel": "Live Feed Dec 2026",
                        })
                        buzz_added += 1
                elif url not in pending_urls:
                    is_food_story = any(
                        w in low_t for w in (
                            "restaurant", "cafe", "coffee", "bakery", "croissant", "bar", "ramen",
                            "matcha", "eat", "food", "brunch", "gelato", "dining", "chef", "bistro", "dumpling",
                            "burger", "burgers",
                        )
                    )
                    if not is_food_story:
                        continue
                    pending.append({
                        "url": url,
                        "platform": "instagram" if "instagram" in low_t else "tiktok" if "tiktok" in low_t else "press",
                        "city_guess": "melbourne" if ("melbourne" in low_t and "sydney" not in low_t) else ("sydney" if ("sydney" in low_t and "melbourne" not in low_t) else c),
                        "author": src,
                        "caption": title[:260],
                        "discovered_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
                    })
                    pending_urls.add(url)
                    queued += 1

    if not dry_run:
        if buzz_added > 0:
            for bundle in datasets.values():
                bundle["master_path"].write_text(json.dumps(bundle["master"], indent=2, ensure_ascii=False), encoding="utf-8")
                bundle["enriched_path"].write_text(json.dumps(bundle["enriched"], indent=2, ensure_ascii=False), encoding="utf-8")
        if queued > 0:
            pending_path.write_text(json.dumps(pending[-200:], indent=2, ensure_ascii=False), encoding="utf-8")

    return {
        "cities": target_cities,
        "stories_scanned": discovered_stories,
        "matched_existing_venues": sorted(set(matched_hits)),
        "buzz_updates": buzz_added,
        "queued_leads": queued,
        "dry_run": dry_run,
    }


def sync_youtube_channel_feed(channel_id: str, city: str = "all", dry_run: bool = False) -> dict[str, Any]:
    """Pull latest public videos from a YouTube food creator's Atom feed (zero API key)."""
    datasets = load_city_datasets()
    preferred = None if city == "all" else city
    feed_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={urllib.parse.quote(channel_id.strip())}"
    req = urllib.request.Request(feed_url, headers={"User-Agent": "wheresgood-food-atlas/1.0"})
    with urllib.request.urlopen(req, timeout=12) as resp:
        xml = resp.read().decode("utf-8", "ignore")

    matched = 0
    added_videos = 0
    scanned = 0
    for entry_xml in re.findall(r"<entry>[\s\S]*?</entry>", xml)[:20]:
        vid_m = re.search(r"<yt:videoId>([A-Za-z0-9_-]{11})</yt:videoId>", entry_xml)
        title_m = re.search(r"<title>([\s\S]*?)</title>", entry_xml)
        author_m = re.search(r"<author>[\s\S]*?<name>([\s\S]*?)</name>", entry_xml)
        if not vid_m or not title_m:
            continue
        scanned += 1
        video_id = vid_m.group(1)
        title = _decode_xml(title_m.group(1))
        author = _decode_xml(author_m.group(1)) if author_m else "YouTube Creator"
        hit = match_venue_in_datasets(title, datasets, preferred_city=preferred)
        if not hit:
            continue
        h_city, venue = hit
        matched += 1
        extra = datasets[h_city]["enriched"].setdefault("venues", {}).setdefault(venue["id"], {})
        vids = extra.setdefault("youtube_videos", [])
        if not any(v.get("videoId") == video_id for v in vids):
            vids.insert(0, {
                "videoId": video_id,
                "title": title[:140],
                "author": author,
                "url": f"https://www.youtube.com/watch?v={video_id}",
                "embedUrl": f"https://www.youtube-nocookie.com/embed/{video_id}",
                "thumbnailUrl": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
            })
            added_videos += 1

    if not dry_run and added_videos > 0:
        for bundle in datasets.values():
            bundle["enriched_path"].write_text(json.dumps(bundle["enriched"], indent=2, ensure_ascii=False), encoding="utf-8")

    return {
        "channel_id": channel_id,
        "entries_scanned": scanned,
        "matched_venues": matched,
        "videos_added": added_videos,
        "dry_run": dry_run,
    }


def sync_apify_dataset(dry_run: bool = False) -> dict[str, Any]:
    token = os.environ.get("APIFY_TOKEN", "").strip()
    dataset_id = os.environ.get("APIFY_DATASET_ID", "").strip()
    if not token or not dataset_id:
        return {
            "status": "skipped",
            "reason": "APIFY_TOKEN or APIFY_DATASET_ID not set. Export both to ingest a sanctioned Apify Instagram/TikTok dataset.",
        }
    api_url = f"https://api.apify.com/v2/datasets/{urllib.parse.quote(dataset_id)}/items?clean=true&format=json"
    req = urllib.request.Request(
        api_url,
        headers={
            "Authorization": f"Bearer {token}",
            "User-Agent": "wheresgood-food-atlas/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw_items = json.loads(resp.read().decode("utf-8"))

    normalized: list[dict[str, str]] = []
    for row in raw_items if isinstance(raw_items, list) else []:
        url = row.get("webVideoUrl") or row.get("url") or (
            f"https://www.instagram.com/reel/{row['shortCode']}/" if row.get("shortCode") else ""
        )
        if not url:
            continue
        author = row.get("ownerUsername") or (row.get("authorMeta") or {}).get("name") or ""
        caption = row.get("text") or row.get("caption") or ""
        normalized.append({"url": url, "note": caption, "handle": author})
    return ingest_items(normalized, dry_run=dry_run)


def main() -> int:
    parser = argparse.ArgumentParser(description="Sanctioned TikTok & Instagram food recommendation ingestion")
    parser.add_argument("--ingest", type=pathlib.Path, help="JSON, TXT URLs, Instagram saved_posts.json, or TikTok export JSON")
    parser.add_argument("--collection", default="", help="Ingest a public TikTok collection URL (e.g. vt.tiktok.com or /@user/collection/...)")
    parser.add_argument("--discover", action="store_true", help="Scan public AU food & TikTok/IG RSS feeds")
    parser.add_argument("--youtube-channel", default="", help="Sync matched food reviews from a YouTube channel_id RSS feed")
    parser.add_argument("--city", choices=["sydney", "melbourne", "all"], default="all")
    parser.add_argument("--apify", action="store_true", help="Ingest from user-configured APIFY_TOKEN + APIFY_DATASET_ID")
    parser.add_argument("--dry-run", action="store_true", help="Preview matches without writing files")
    args = parser.parse_args()

    if args.collection:
        city_hint = "" if args.city == "all" else args.city
        print(json.dumps(ingest_items([{"url": args.collection, "city": city_hint}], dry_run=args.dry_run), indent=2))
        return 0
    if args.ingest:
        items = parse_ingest_file(args.ingest)
        print(json.dumps(ingest_items(items, dry_run=args.dry_run), indent=2))
        return 0
    if args.discover:
        print(json.dumps(discover_public_social_news(city=args.city, dry_run=args.dry_run), indent=2))
        return 0
    if args.youtube_channel:
        print(json.dumps(sync_youtube_channel_feed(args.youtube_channel, city=args.city, dry_run=args.dry_run), indent=2))
        return 0
    if args.apify:
        print(json.dumps(sync_apify_dataset(dry_run=args.dry_run), indent=2))
        return 0

    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
