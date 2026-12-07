"""Hybrid X (@wheresgoodfood) autopost pipeline for newly added food recommenders.

Strategy:
  - Per-person full-map spotlight (1200x675 PNG + quote/mention + deep-link reply)
    when a verified X handle has >= 3 spots (or adds >= 3 new spots since last post).
  - Batch roundup (<= 4 X handles per tweet + full-map PNG) for 1-2 spot additions.
  - Strictly excludes non-X handles (TikTok/Instagram-only creators), @wheresgoodfood,
    conference HQ/precincts, and permanently closed venues.
  - Drip-paced via rolling 24h limits and per-creator cooldowns in data/autopost_state.json,
    with crash-safe per-tweet atomic state persistence.
"""
from __future__ import annotations

import argparse
import base64
import datetime
import hashlib
import hmac
import json
import os
import pathlib
import re
import secrets
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
DEFAULT_STATE_PATH = DATA_DIR / "autopost_state.json"

sys.path.insert(0, str(ROOT / "scripts"))
try:
    import render_creator_map
except ModuleNotFoundError as exc:
    if exc.name == "PIL":
        render_creator_map = None
    else:
        raise

DEFAULT_X_API_BASE = "https://api.x.com/2"
MAX_API_RESPONSE_BYTES = 1 * 1024 * 1024
MAX_MEDIA_PNG_BYTES = 5 * 1024 * 1024
TCO_URL_LENGTH = 23
MAX_TWEET_WEIGHTED_CHARS = 280

VALID_X_USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{1,15}$", re.ASCII)
VALID_TWEET_ID_RE = re.compile(r"^[0-9]{1,20}$", re.ASCII)
URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
X_STATUS_PATH_RE = re.compile(r"^/([A-Za-z0-9_]{1,15})/status/([0-9]{1,20})(?:/.*)?$", re.ASCII)

ALLOWED_X_HOSTS = frozenset({
    "x.com",
    "www.x.com",
    "mobile.x.com",
    "twitter.com",
    "www.twitter.com",
    "mobile.twitter.com",
})

EXCLUDED_HANDLES = frozenset({"wheresgoodfood", "unknown"})
STATUS_PRECEDENCE = {"baseline": 1, "roundup": 2, "spotlight": 3}


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Refuse HTTP redirects so OAuth credentials are never forwarded off-origin."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(
            req.full_url,
            code,
            f"Redirects are blocked for X API requests ({code})",
            headers,
            fp,
        )


NO_REDIRECT_OPENER = urllib.request.build_opener(NoRedirectHandler)


def utc_now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc)


def utc_now_iso(now: datetime.datetime | None = None) -> str:
    dt = now or utc_now()
    return dt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_utc_iso(raw: str | None) -> datetime.datetime | None:
    if not raw or not isinstance(raw, str):
        return None
    s = raw.strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)


def _atomic_write_text(path: pathlib.Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), prefix=f".{path.name}.", suffix=".tmp")
    tmp_path = pathlib.Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(content)
        os.replace(tmp_path, path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)


def _normalize_handle(raw: str | None) -> tuple[str, str] | None:
    """Validate and return (lowercase_key '@user', clean_username 'User') or None."""
    if not isinstance(raw, str):
        return None
    uname = raw.strip().lstrip("@")
    if not VALID_X_USERNAME_RE.fullmatch(uname):
        return None
    if uname.lower() in EXCLUDED_HANDLES:
        return None
    return f"@{uname.lower()}", uname


def _extract_matching_tweet_id(raw_url: str | None, expected_uname_lower: str) -> str | None:
    """Extract numeric X status ID only if URL belongs to x.com/twitter.com for expected user."""
    if not isinstance(raw_url, str) or not raw_url.strip():
        return None
    try:
        parsed = urllib.parse.urlsplit(raw_url.strip())
    except ValueError:
        return None
    if parsed.scheme.lower() not in ("http", "https"):
        return None
    if (parsed.hostname or "").lower() not in ALLOWED_X_HOSTS:
        return None
    m = X_STATUS_PATH_RE.fullmatch(parsed.path or "")
    if not m:
        return None
    path_user, tid = m.group(1), m.group(2)
    if path_user.lower() != expected_uname_lower:
        return None
    if not VALID_TWEET_ID_RE.fullmatch(tid):
        return None
    return tid


def _sort_venues(venues: list[dict]) -> list[dict]:
    def _key(v: dict):
        rank = v.get("rank")
        rank_val = float(rank) if isinstance(rank, (int, float)) else 999999.0
        return (-int(v.get("citations") or 0), rank_val, str(v.get("name") or "").lower())

    return sorted(venues, key=_key)


def extract_x_creators(master_data: dict | list, city: str) -> dict[str, dict]:
    """Extract verified platform=='x' recommenders and their active physical venues."""
    venues = master_data if isinstance(master_data, list) else master_data.get("venues", [])
    by_key: dict[str, dict] = {}

    for v in venues:
        if not isinstance(v, dict):
            continue
        if v.get("tier") in ("hq", "precinct") or v.get("business_status") == "CLOSED_PERMANENTLY":
            continue
        vid = str(v.get("id") or "").strip()
        if not vid:
            continue

        for c in v.get("creators") or []:
            if not isinstance(c, dict):
                continue
            if str(c.get("platform") or "").strip().lower() != "x":
                continue
            norm = _normalize_handle(c.get("handle"))
            if not norm:
                continue
            handle_key, clean_uname = norm
            entry = by_key.setdefault(
                handle_key,
                {
                    "city": city,
                    "handle_key": handle_key,
                    "handle": f"@{clean_uname}",
                    "venues_by_id": {},
                    "source_tweet_ids": set(),
                },
            )
            entry["venues_by_id"][vid] = v
            tid = _extract_matching_tweet_id(c.get("url"), clean_uname.lower())
            if tid:
                entry["source_tweet_ids"].add(tid)

    result: dict[str, dict] = {}
    for handle_key, raw_entry in sorted(by_key.items()):
        sorted_venues = _sort_venues(list(raw_entry["venues_by_id"].values()))
        sorted_tids = sorted(raw_entry["source_tweet_ids"], key=lambda x: int(x))
        result[handle_key] = {
            "city": raw_entry["city"],
            "handle_key": handle_key,
            "handle": raw_entry["handle"],
            "venue_ids": sorted(raw_entry["venues_by_id"].keys()),
            "venues": sorted_venues,
            "source_tweet_ids": sorted_tids,
        }
    return result


def load_creators_for_cities(
    data_dir: pathlib.Path | None = None,
    cities: tuple[str, ...] = ("sydney", "melbourne"),
) -> dict[str, dict[str, dict]]:
    """Load extracted X creators per city from master datasets."""
    target_dir = data_dir or DATA_DIR
    out: dict[str, dict[str, dict]] = {}
    for city in cities:
        fname = "melbourne_venues_master.json" if city == "melbourne" else "venues_master.json"
        path = target_dir / fname
        if not path.exists():
            out[city] = {}
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        out[city] = extract_x_creators(data, city)
    return out


def empty_autopost_state() -> dict:
    return {
        "version": 1,
        "updated_utc": utc_now_iso(),
        "creators": {},
        "post_history": [],
    }


def load_autopost_state(path: pathlib.Path) -> dict:
    if not path.exists():
        return empty_autopost_state()
    loaded = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(loaded, dict):
        return empty_autopost_state()
    creators = loaded.get("creators")
    history = loaded.get("post_history")
    return {
        "version": int(loaded.get("version") or 1),
        "updated_utc": str(loaded.get("updated_utc") or utc_now_iso()),
        "creators": dict(creators) if isinstance(creators, dict) else {},
        "post_history": list(history) if isinstance(history, list) else [],
    }


def save_autopost_state(path: pathlib.Path, state: dict, *, now: datetime.datetime | None = None) -> None:
    state_copy = {
        "version": int(state.get("version") or 1),
        "updated_utc": utc_now_iso(now),
        "creators": dict(sorted((state.get("creators") or {}).items())),
        "post_history": list(state.get("post_history") or []),
    }
    _atomic_write_text(path, json.dumps(state_copy, indent=2, ensure_ascii=False) + "\n")


def merge_autopost_states(local_state: dict, remote_state: dict) -> dict:
    """Merge two autopost states, preserving higher status precedence and unioning venue IDs."""
    merged_creators: dict[str, dict] = {}
    all_keys = sorted(set((local_state.get("creators") or {}).keys()) | set((remote_state.get("creators") or {}).keys()))

    for key in all_keys:
        a = (local_state.get("creators") or {}).get(key)
        b = (remote_state.get("creators") or {}).get(key)
        if a and not b:
            merged_creators[key] = dict(a)
            continue
        if b and not a:
            merged_creators[key] = dict(b)
            continue
        assert a is not None and b is not None

        rank_a = STATUS_PRECEDENCE.get(str(a.get("status") or "baseline"), 0)
        rank_b = STATUS_PRECEDENCE.get(str(b.get("status") or "baseline"), 0)
        best_status = a.get("status") if rank_a >= rank_b else b.get("status")

        dt_a = _parse_utc_iso(a.get("last_announced_utc"))
        dt_b = _parse_utc_iso(b.get("last_announced_utc"))
        if dt_a and dt_b:
            newer = a if dt_a >= dt_b else b
        elif dt_b:
            newer = b
        else:
            newer = a

        union_ids = sorted(set(a.get("announced_venue_ids") or []) | set(b.get("announced_venue_ids") or []))
        merged_creators[key] = {
            "city": newer.get("city") or a.get("city") or b.get("city"),
            "handle": newer.get("handle") or a.get("handle") or b.get("handle"),
            "status": best_status or "baseline",
            "announced_venue_ids": union_ids,
            "last_announced_utc": newer.get("last_announced_utc") or a.get("last_announced_utc") or b.get("last_announced_utc"),
            "last_tweet_id": newer.get("last_tweet_id") or a.get("last_tweet_id") or b.get("last_tweet_id"),
            "last_reply_tweet_id": newer.get("last_reply_tweet_id") or a.get("last_reply_tweet_id") or b.get("last_reply_tweet_id"),
        }

    history_map: dict[tuple[str, str, str], dict] = {}
    for item in list(local_state.get("post_history") or []) + list(remote_state.get("post_history") or []):
        if not isinstance(item, dict):
            continue
        sig = (
            str(item.get("tweet_id") or ""),
            str(item.get("posted_utc") or ""),
            str(item.get("kind") or ""),
        )
        existing = history_map.get(sig)
        if not existing:
            history_map[sig] = dict(item)
        else:
            if not existing.get("reply_tweet_id") and item.get("reply_tweet_id"):
                existing["reply_tweet_id"] = item["reply_tweet_id"]

    deduped_history = sorted(
        history_map.values(),
        key=lambda x: (str(x.get("posted_utc") or ""), str(x.get("tweet_id") or "")),
    )

    return {
        "version": max(int(local_state.get("version") or 1), int(remote_state.get("version") or 1)),
        "updated_utc": utc_now_iso(),
        "creators": merged_creators,
        "post_history": deduped_history,
    }


def seed_baseline_state(
    data_dir: pathlib.Path,
    state_path: pathlib.Path,
    cities: tuple[str, ...] = ("sydney", "melbourne"),
) -> dict:
    """Seed baseline entries for all current X creators without downgrading spotlight/roundup records."""
    state = load_autopost_state(state_path)
    creators_by_city = load_creators_for_cities(data_dir, cities=cities)
    creators_state = dict(state.get("creators") or {})

    for city, cmap in creators_by_city.items():
        for handle_key, info in cmap.items():
            skey = f"{city}:{handle_key}"
            existing = creators_state.get(skey)
            if existing:
                existing_status = str(existing.get("status") or "baseline")
                merged_ids = sorted(set(existing.get("announced_venue_ids") or []) | set(info["venue_ids"]))
                creators_state[skey] = {
                    "city": city,
                    "handle": info["handle"],
                    "status": existing_status,
                    "announced_venue_ids": merged_ids,
                    "last_announced_utc": existing.get("last_announced_utc"),
                    "last_tweet_id": existing.get("last_tweet_id"),
                    "last_reply_tweet_id": existing.get("last_reply_tweet_id"),
                }
            else:
                creators_state[skey] = {
                    "city": city,
                    "handle": info["handle"],
                    "status": "baseline",
                    "announced_venue_ids": list(info["venue_ids"]),
                    "last_announced_utc": None,
                    "last_tweet_id": None,
                    "last_reply_tweet_id": None,
                }

    state["creators"] = creators_state
    save_autopost_state(state_path, state)
    return state


def plan_posts(
    creators_by_city: dict[str, dict[str, dict]],
    state: dict,
    *,
    now_utc: datetime.datetime | None = None,
    spotlight_min_spots: int = 3,
    update_min_new_spots: int = 3,
    max_spotlights_per_run: int = 2,
    max_spotlights_per_24h: int = 4,
    max_roundups_per_run: int = 1,
    max_roundups_per_24h: int = 1,
    roundup_max_handles: int = 4,
    cooldown_hours: int = 72,
    target_handle: str | None = None,
    target_city: str | None = None,
    force: bool = False,
) -> dict:
    """Plan hybrid spotlight & roundup posts respecting thresholds, 24h limits, and cooldowns."""
    now = now_utc or utc_now()
    history = state.get("post_history") or []
    recent_spotlights_24h = 0
    recent_roundups_24h = 0

    for item in history:
        if not isinstance(item, dict):
            continue
        dt = _parse_utc_iso(item.get("posted_utc"))
        if not dt:
            continue
        age_s = (now - dt).total_seconds()
        if 0 <= age_s < 86400:
            kind = str(item.get("kind") or "")
            if kind == "spotlight":
                recent_spotlights_24h += 1
            elif kind == "roundup":
                recent_roundups_24h += 1

    remaining_spotlights = min(
        max(0, int(max_spotlights_per_run)),
        max(0, int(max_spotlights_per_24h) - recent_spotlights_24h),
    )
    remaining_roundups = min(
        max(0, int(max_roundups_per_run)),
        max(0, int(max_roundups_per_24h) - recent_roundups_24h),
    )

    creators_state = state.get("creators") or {}

    if target_handle:
        norm = _normalize_handle(target_handle)
        if not norm:
            raise ValueError(f"Invalid or excluded X handle: {target_handle!r}")
        target_key = norm[0]
        matches: list[dict] = []
        for city, cmap in creators_by_city.items():
            if target_city and city != target_city:
                continue
            if target_key in cmap and cmap[target_key]["venue_ids"]:
                matches.append(cmap[target_key])

        if not matches:
            return {
                "spotlights": [],
                "roundups": [],
                "deferred_spotlights": [],
                "deferred_roundups": [],
                "pending_threshold": [],
                "budget": {
                    "recent_spotlights_24h": recent_spotlights_24h,
                    "recent_roundups_24h": recent_roundups_24h,
                    "remaining_spotlights": remaining_spotlights,
                    "remaining_roundups": remaining_roundups,
                },
                "manual_not_found": f"{target_key} ({target_city or 'all'})",
            }

        matches.sort(key=lambda c: (-len(c["venue_ids"]), c["city"]))
        chosen = matches[0]
        city = chosen["city"]
        skey = f"{city}:{target_key}"
        prev = creators_state.get(skey)
        prev_ids = set(prev.get("announced_venue_ids") or []) if prev else set()
        current_ids = set(chosen["venue_ids"])
        delta_ids = sorted(current_ids - prev_ids)

        last_dt = _parse_utc_iso(prev.get("last_announced_utc")) if prev else None
        in_cooldown = bool(last_dt and (now - last_dt).total_seconds() < cooldown_hours * 3600)

        is_update = bool(
            prev
            and prev.get("last_announced_utc")
            and prev.get("status") in ("baseline", "spotlight")
            and delta_ids
        )
        action = {
            "kind": "spotlight",
            "city": city,
            "handle": chosen["handle"],
            "handle_key": target_key,
            "state_key": skey,
            "venues": list(chosen["venues"]),
            "venue_ids": list(chosen["venue_ids"]),
            "new_venue_ids": delta_ids if is_update else list(chosen["venue_ids"]),
            "delta_venue_ids": delta_ids,
            "is_update": is_update,
            "source_tweet_ids": list(chosen["source_tweet_ids"]),
            "quote_tweet_id": chosen["source_tweet_ids"][-1] if chosen["source_tweet_ids"] else None,
        }

        if not force:
            if in_cooldown:
                action["defer_reason"] = "cooldown"
                return {
                    "spotlights": [],
                    "roundups": [],
                    "deferred_spotlights": [action],
                    "deferred_roundups": [],
                    "pending_threshold": [],
                    "budget": {
                        "recent_spotlights_24h": recent_spotlights_24h,
                        "recent_roundups_24h": recent_roundups_24h,
                        "remaining_spotlights": remaining_spotlights,
                        "remaining_roundups": remaining_roundups,
                    },
                }
            if remaining_spotlights <= 0:
                action["defer_reason"] = "rate_limit_24h"
                return {
                    "spotlights": [],
                    "roundups": [],
                    "deferred_spotlights": [action],
                    "deferred_roundups": [],
                    "pending_threshold": [],
                    "budget": {
                        "recent_spotlights_24h": recent_spotlights_24h,
                        "recent_roundups_24h": recent_roundups_24h,
                        "remaining_spotlights": remaining_spotlights,
                        "remaining_roundups": remaining_roundups,
                    },
                }

        return {
            "spotlights": [action],
            "roundups": [],
            "deferred_spotlights": [],
            "deferred_roundups": [],
            "pending_threshold": [],
            "budget": {
                "recent_spotlights_24h": recent_spotlights_24h,
                "recent_roundups_24h": recent_roundups_24h,
                "remaining_spotlights": remaining_spotlights,
                "remaining_roundups": remaining_roundups,
            },
        }

    spotlight_candidates: list[dict] = []
    roundup_by_city: dict[str, list[dict]] = {}
    deferred_spotlights: list[dict] = []
    deferred_roundups: list[dict] = []
    pending_threshold: list[dict] = []

    for city, cmap in creators_by_city.items():
        if target_city and city != target_city:
            continue
        for handle_key, info in cmap.items():
            skey = f"{city}:{handle_key}"
            prev = creators_state.get(skey)
            prev_ids = set(prev.get("announced_venue_ids") or []) if prev else set()
            current_ids = set(info["venue_ids"])
            new_ids = sorted(current_ids - prev_ids)
            if not new_ids:
                continue

            last_dt = _parse_utc_iso(prev.get("last_announced_utc")) if prev else None
            in_cooldown = bool(last_dt and (now - last_dt).total_seconds() < cooldown_hours * 3600)

            prev_status = str(prev.get("status") or "baseline") if prev else None
            total_spots = len(current_ids)

            if prev is None or prev_status == "roundup":
                if total_spots >= spotlight_min_spots:
                    cand = {
                        "kind": "spotlight",
                        "city": city,
                        "handle": info["handle"],
                        "handle_key": handle_key,
                        "state_key": skey,
                        "venues": list(info["venues"]),
                        "venue_ids": list(info["venue_ids"]),
                        "new_venue_ids": new_ids,
                        "delta_venue_ids": [],
                        "is_update": False,
                        "source_tweet_ids": list(info["source_tweet_ids"]),
                        "quote_tweet_id": info["source_tweet_ids"][-1] if info["source_tweet_ids"] else None,
                    }
                    if in_cooldown:
                        cand["defer_reason"] = "cooldown"
                        deferred_spotlights.append(cand)
                    else:
                        spotlight_candidates.append(cand)
                else:
                    new_id_set = set(new_ids)
                    new_venues = [v for v in info["venues"] if v["id"] in new_id_set]
                    rcand = {
                        "city": city,
                        "handle": info["handle"],
                        "handle_key": handle_key,
                        "state_key": skey,
                        "new_venue_ids": new_ids,
                        "new_venues": new_venues,
                        "all_venue_ids": list(info["venue_ids"]),
                    }
                    if in_cooldown:
                        rcand["defer_reason"] = "cooldown"
                        deferred_roundups.append(rcand)
                    else:
                        roundup_by_city.setdefault(city, []).append(rcand)
            else:
                # Existing baseline or spotlight creator: only trigger update spotlight once delta >= update_min_new_spots
                if len(new_ids) >= update_min_new_spots:
                    cand = {
                        "kind": "spotlight",
                        "city": city,
                        "handle": info["handle"],
                        "handle_key": handle_key,
                        "state_key": skey,
                        "venues": list(info["venues"]),
                        "venue_ids": list(info["venue_ids"]),
                        "new_venue_ids": new_ids,
                        "delta_venue_ids": new_ids,
                        "is_update": True,
                        "source_tweet_ids": list(info["source_tweet_ids"]),
                        "quote_tweet_id": info["source_tweet_ids"][-1] if info["source_tweet_ids"] else None,
                    }
                    if in_cooldown:
                        cand["defer_reason"] = "cooldown"
                        deferred_spotlights.append(cand)
                    else:
                        spotlight_candidates.append(cand)
                else:
                    pending_threshold.append({
                        "city": city,
                        "handle": info["handle"],
                        "new_count": len(new_ids),
                        "needed": update_min_new_spots,
                    })

    spotlight_candidates.sort(
        key=lambda c: (-len(c["venue_ids"]), -len(c["new_venue_ids"]), c["handle"].lower(), c["city"])
    )
    selected_spotlights = spotlight_candidates[:remaining_spotlights]
    for item in spotlight_candidates[remaining_spotlights:]:
        item["defer_reason"] = "cap"
        deferred_spotlights.append(item)

    roundup_chunks: list[dict] = []
    chunk_size = max(1, int(roundup_max_handles))
    for city in sorted(roundup_by_city.keys()):
        items = sorted(
            roundup_by_city[city],
            key=lambda c: (-len(c["new_venue_ids"]), c["handle"].lower()),
        )
        for i in range(0, len(items), chunk_size):
            chunk = items[i : i + chunk_size]
            seen_vids: set[str] = set()
            merged_venues: list[dict] = []
            for entry in chunk:
                for v in entry["new_venues"]:
                    vid = v["id"]
                    if vid not in seen_vids:
                        seen_vids.add(vid)
                        v_copy = dict(v)
                        v_copy["_rec_handle"] = entry["handle"]
                        merged_venues.append(v_copy)
            merged_venues = _sort_venues(merged_venues)
            roundup_chunks.append({
                "kind": "roundup",
                "city": city,
                "handles": [e["handle"] for e in chunk],
                "contributors": chunk,
                "venues": merged_venues,
                "venue_ids": sorted(seen_vids),
            })

    selected_roundups = roundup_chunks[:remaining_roundups]
    for rchunk in roundup_chunks[remaining_roundups:]:
        rchunk["defer_reason"] = "cap"
        deferred_roundups.append(rchunk)

    return {
        "spotlights": selected_spotlights,
        "roundups": selected_roundups,
        "deferred_spotlights": deferred_spotlights,
        "deferred_roundups": deferred_roundups,
        "pending_threshold": pending_threshold,
        "budget": {
            "recent_spotlights_24h": recent_spotlights_24h,
            "recent_roundups_24h": recent_roundups_24h,
            "remaining_spotlights": remaining_spotlights,
            "remaining_roundups": remaining_roundups,
        },
    }


def weighted_tweet_len(text: str) -> int:
    """Compute X weighted tweet length counting each https:// URL as 23 t.co characters."""
    normalized = URL_RE.sub("x" * TCO_URL_LENGTH, text or "")
    return len(normalized)


def build_creator_deep_link(handle: str, city: str) -> str:
    """Build deep-link without leading '@' so X reliably linkifies the full URL."""
    clean = urllib.parse.quote(handle.strip().lstrip("@"), safe="")
    if city.lower().strip() == "melbourne":
        return f"https://wheresgood.food/melbourne?creator={clean}&tab=map"
    return f"https://wheresgood.food/?creator={clean}&tab=map"


def build_city_map_link(city: str) -> str:
    if city.lower().strip() == "melbourne":
        return "https://wheresgood.food/melbourne?tab=map"
    return "https://wheresgood.food/?tab=map"


def _fit_tweet_text(
    build_fn,
    max_len: int = MAX_TWEET_WEIGHTED_CHARS,
) -> str:
    """Iteratively reduce pick count or venue name length until tweet <= max_len."""
    for max_picks in (3, 2, 1, 0):
        for name_cap in (36, 24, 16):
            candidate = build_fn(max_picks, name_cap)
            if weighted_tweet_len(candidate) <= max_len:
                return candidate
    fallback = build_fn(0, 12)
    return fallback[:max_len]


def _format_handle_list(handles: list[str]) -> str:
    if not handles:
        return "the community"
    if len(handles) == 1:
        return handles[0]
    if len(handles) == 2:
        return f"{handles[0]} & {handles[1]}"
    return ", ".join(handles[:-1]) + f" & {handles[-1]}"


def _shorten(text: str, max_chars: int) -> str:
    s = " ".join((text or "").split()).strip()
    if len(s) <= max_chars:
        return s
    return s[: max(1, max_chars - 1)].rstrip() + "…"


def compose_spotlight_tweets(action: dict) -> dict:
    """Compose main spotlight tweet, deep-link self-reply, and accessible PNG alt text."""
    city = action["city"]
    city_name = "Melbourne" if city == "melbourne" else "Sydney"
    handle = action["handle"]
    venues = _sort_venues(action["venues"])
    total = len(venues)
    suburbs = sorted({str(v.get("neighborhood") or "").strip() for v in venues if str(v.get("neighborhood") or "").strip()})
    suburb_count = max(1, len(suburbs)) if venues else 0
    suburb_word = "suburb" if suburb_count == 1 else "suburbs"
    is_update = bool(action.get("is_update"))
    delta_count = len(action.get("delta_venue_ids") or [])

    if is_update and delta_count > 0:
        header = f"{handle} added +{delta_count} new {city_name} spots ({total} total across {suburb_count} {suburb_word}):"
    else:
        spot_word = "spot" if total == 1 else "spots"
        header = f"{handle}'s {city_name} food map — {total} verified {spot_word} across {suburb_count} {suburb_word}:"

    # Prefer newly added spots first on updates, otherwise top-ranked overall spots
    delta_set = set(action.get("delta_venue_ids") or [])
    if is_update and delta_set:
        prioritized = [v for v in venues if v["id"] in delta_set] + [v for v in venues if v["id"] not in delta_set]
    else:
        prioritized = venues

    footer = "Interactive map + Google Maps export in the reply"

    def _build_main(max_picks: int, name_cap: int) -> str:
        lines = [header]
        shown = prioritized[:max_picks]
        if shown:
            lines.append("")
            for v in shown:
                vname = _shorten(str(v.get("name") or ""), name_cap)
                sub = _shorten(str(v.get("neighborhood") or city_name), 22)
                lines.append(f"• {vname} ({sub})")
            rem = total - len(shown)
            if rem > 0:
                lines.append(f"+{rem} more on the map")
        lines.append("")
        lines.append(footer)
        return "\n".join(lines)

    main_text = _fit_tweet_text(_build_main)

    deep_link = build_creator_deep_link(handle, city)
    reply_candidates = [
        f"Explore all {total} of {handle}'s {city_name} picks, live open-now status, and 1-click Google Maps export: {deep_link}",
        f"Explore {handle}'s {city_name} picks & export to Google Maps: {deep_link}",
        f"{handle}'s {city_name} map: {deep_link}",
        deep_link,
    ]
    reply_text = next((c for c in reply_candidates if weighted_tweet_len(c) <= MAX_TWEET_WEIGHTED_CHARS), deep_link)

    top_names = ", ".join(f"{v.get('name')} ({v.get('neighborhood')})" for v in venues[:6])
    alt_text = _shorten(
        f"{handle}'s {city_name} Food Map on wheresgood.food: {total} verified spots across {suburb_count} {suburb_word}. Featured pins: {top_names}.",
        950,
    )

    return {
        "main_text": main_text,
        "reply_text": reply_text,
        "alt_text": alt_text,
        "quote_tweet_id": action.get("quote_tweet_id"),
    }


def compose_roundup_tweets(action: dict) -> dict:
    """Compose batch roundup tweet (<= 4 X handles), self-reply map link, and PNG alt text."""
    city = action["city"]
    city_name = "Melbourne" if city == "melbourne" else "Sydney"
    handles = list(action.get("handles") or [])
    venues = _sort_venues(action.get("venues") or [])
    total = len(venues)
    suburbs = sorted({str(v.get("neighborhood") or "").strip() for v in venues if str(v.get("neighborhood") or "").strip()})
    spot_word = "spot" if total == 1 else "spots"
    mentions = _format_handle_list(handles)

    if suburbs:
        sub_label = ", ".join(suburbs[:3])
        if len(suburbs) > 3:
            sub_label += f" +{len(suburbs) - 3} more"
        header = f"Fresh {city_name} food recs added from {mentions} — {total} new {spot_word} across {sub_label}:"
    else:
        header = f"Fresh {city_name} food recs added from {mentions} — {total} new {spot_word} mapped:"

    footer = "Interactive map in the reply"

    def _build_main(max_picks: int, name_cap: int) -> str:
        lines = [header]
        shown = venues[:max_picks]
        if shown:
            lines.append("")
            for v in shown:
                vname = _shorten(str(v.get("name") or ""), name_cap)
                sub = _shorten(str(v.get("neighborhood") or city_name), 20)
                rec = str(v.get("_rec_handle") or "").strip()
                suffix = f" via {rec}" if rec else ""
                lines.append(f"• {vname} ({sub}){suffix}")
            rem = total - len(shown)
            if rem > 0:
                lines.append(f"+{rem} more on the map")
        lines.append("")
        lines.append(footer)
        return "\n".join(lines)

    main_text = _fit_tweet_text(_build_main)

    map_link = build_city_map_link(city)
    reply_candidates = [
        f"Browse all new {city_name} picks and filter by open now: {map_link}",
        f"Explore the {city_name} food map: {map_link}",
        map_link,
    ]
    reply_text = next((c for c in reply_candidates if weighted_tweet_len(c) <= MAX_TWEET_WEIGHTED_CHARS), map_link)

    top_names = ", ".join(f"{v.get('name')} ({v.get('neighborhood')})" for v in venues[:6])
    alt_text = _shorten(
        f"{city_name} community food roundup on wheresgood.food featuring {mentions}: {total} new {spot_word} mapped ({top_names}).",
        950,
    )

    return {
        "main_text": main_text,
        "reply_text": reply_text,
        "alt_text": alt_text,
        "quote_tweet_id": None,
    }


def _percent_encode(val: str) -> str:
    return urllib.parse.quote(str(val), safe="-._~")


def build_oauth1_header(
    method: str,
    url: str,
    consumer_key: str,
    consumer_secret: str,
    token: str,
    token_secret: str,
    *,
    nonce: str | None = None,
    timestamp: str | None = None,
) -> str:
    """Construct an RFC 5849 OAuth 1.0a HMAC-SHA1 Authorization header.

    JSON and multipart/form-data request bodies are excluded per RFC 5849 section 3.4.1.3.1.
    """
    parsed = urllib.parse.urlsplit(url)
    scheme = parsed.scheme.lower()
    netloc = parsed.netloc.lower()
    base_url = f"{scheme}://{netloc}{parsed.path}"

    oauth_params: list[tuple[str, str]] = [
        ("oauth_consumer_key", consumer_key),
        ("oauth_nonce", nonce or secrets.token_hex(16)),
        ("oauth_signature_method", "HMAC-SHA1"),
        ("oauth_timestamp", timestamp or str(int(time.time()))),
        ("oauth_token", token),
        ("oauth_version", "1.0"),
    ]
    query_params = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
    all_params = sorted((_percent_encode(k), _percent_encode(v)) for k, v in (query_params + oauth_params))
    param_str = "&".join(f"{k}={v}" for k, v in all_params)
    base_string = "&".join([
        _percent_encode(method.upper()),
        _percent_encode(base_url),
        _percent_encode(param_str),
    ])
    signing_key = f"{_percent_encode(consumer_secret)}&{_percent_encode(token_secret)}"
    digest = hmac.new(signing_key.encode("utf-8"), base_string.encode("utf-8"), hashlib.sha1).digest()
    signature = base64.b64encode(digest).decode("ascii")

    header_params = sorted(oauth_params + [("oauth_signature", signature)], key=lambda kv: kv[0])
    formatted = ", ".join(f'{_percent_encode(k)}="{_percent_encode(v)}"' for k, v in header_params)
    return f"OAuth {formatted}"


def _encode_multipart_formdata(
    fields: dict[str, str],
    file_field: str,
    filename: str,
    file_bytes: bytes,
    content_type: str,
) -> tuple[bytes, str]:
    """Build a strict RFC 7578 multipart/form-data body without extra dependencies."""
    boundary = f"wgfBoundary{uuid.uuid4().hex}"
    chunks: list[bytes] = []
    for k, v in fields.items():
        chunks.append(
            (
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="{k}"\r\n\r\n'
                f"{v}\r\n"
            ).encode("utf-8")
        )
    chunks.append(
        (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n"
        ).encode("utf-8")
    )
    chunks.append(file_bytes)
    chunks.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


def _validate_api_base(api_base: str, allow_loopback_http: bool = False) -> str:
    clean = (api_base or "").strip().rstrip("/")
    parsed = urllib.parse.urlsplit(clean)
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("Invalid X API base URL")
    host = (parsed.hostname or "").lower()
    if parsed.scheme.lower() == "https" and host == "api.x.com" and parsed.path in ("/2", ""):
        return clean if parsed.path == "/2" else f"{clean}/2"
    if allow_loopback_http and parsed.scheme.lower() == "http" and host in ("127.0.0.1", "localhost"):
        return clean
    raise ValueError(f"Blocked non-pinned X API base URL: {clean}")


class XApiV2Client:
    """Hardened X API v2 client supporting OAuth 1.0a User Context and OAuth 2.0 Bearer tokens."""

    def __init__(
        self,
        *,
        api_key: str = "",
        api_secret: str = "",
        access_token: str = "",
        access_token_secret: str = "",
        user_bearer_token: str = "",
        api_base: str = DEFAULT_X_API_BASE,
        allow_loopback_http: bool = False,
        timeout: float = 20.0,
    ) -> None:
        self.api_base = _validate_api_base(api_base, allow_loopback_http=allow_loopback_http)
        self.allow_loopback_http = allow_loopback_http
        self.timeout = float(timeout)

        self._api_key = api_key.strip()
        self._api_secret = api_secret.strip()
        self._access_token = access_token.strip()
        self._access_token_secret = access_token_secret.strip()
        self._user_bearer_token = user_bearer_token.strip()

        has_oauth1 = all((self._api_key, self._api_secret, self._access_token, self._access_token_secret))
        has_oauth2 = bool(self._user_bearer_token)
        if not has_oauth1 and not has_oauth2:
            raise ValueError("Missing X API credentials")
        self.use_oauth1 = has_oauth1

    @classmethod
    def from_env(cls) -> "XApiV2Client | None":
        api_key = os.environ.get("X_API_KEY", "").strip()
        api_secret = os.environ.get("X_API_SECRET", "").strip()
        access_token = os.environ.get("X_ACCESS_TOKEN", "").strip()
        access_token_secret = os.environ.get("X_ACCESS_TOKEN_SECRET", "").strip()
        user_bearer = os.environ.get("X_USER_ACCESS_TOKEN", "").strip()

        has_oauth1 = all((api_key, api_secret, access_token, access_token_secret))
        if not has_oauth1 and not user_bearer:
            return None
        return cls(
            api_key=api_key,
            api_secret=api_secret,
            access_token=access_token,
            access_token_secret=access_token_secret,
            user_bearer_token=user_bearer,
        )

    def _auth_header(self, method: str, url: str) -> str:
        if self.use_oauth1:
            return build_oauth1_header(
                method,
                url,
                self._api_key,
                self._api_secret,
                self._access_token,
                self._access_token_secret,
            )
        return f"Bearer {self._user_bearer_token}"

    def _request_json(
        self,
        method: str,
        path: str,
        *,
        body: bytes,
        content_type: str,
    ) -> dict:
        if not path.startswith("/"):
            path = "/" + path
        url = f"{self.api_base}{path}"
        parsed = urllib.parse.urlsplit(url)
        host = (parsed.hostname or "").lower()
        if not (
            (parsed.scheme == "https" and host == "api.x.com" and parsed.path.startswith("/2/"))
            or (self.allow_loopback_http and parsed.scheme == "http" and host in ("127.0.0.1", "localhost"))
        ):
            raise ValueError(f"Blocked off-origin X API target: {url}")

        headers = {
            "Authorization": self._auth_header(method, url),
            "Content-Type": content_type,
            "Accept": "application/json",
            "User-Agent": "wheresgood-food-autopost/1.0",
        }
        req = urllib.request.Request(url, data=body, headers=headers, method=method.upper())
        try:
            with NO_REDIRECT_OPENER.open(req, timeout=self.timeout) as resp:
                raw = resp.read(MAX_API_RESPONSE_BYTES + 1)
                if len(raw) > MAX_API_RESPONSE_BYTES:
                    raise RuntimeError(f"X API response exceeded {MAX_API_RESPONSE_BYTES} byte limit")
                if not raw:
                    return {}
                return json.loads(raw.decode("utf-8"))
        except urllib.error.HTTPError as err:
            err_body = ""
            try:
                raw_err = err.read(4096)
                err_body = raw_err.decode("utf-8", errors="replace")
            except Exception:
                pass
            raise urllib.error.HTTPError(
                url,
                err.code,
                f"HTTP {err.code}: {err_body[:400]}",
                err.headers,
                None,
            ) from None

    def upload_media_png(self, png_bytes: bytes, alt_text: str | None = None) -> str:
        """Upload a PNG image via POST /2/media/upload and optionally attach alt text."""
        if not png_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Media payload must be a valid PNG file")
        if len(png_bytes) > MAX_MEDIA_PNG_BYTES:
            raise ValueError(f"PNG payload exceeds {MAX_MEDIA_PNG_BYTES} byte X limit")

        body, content_type = _encode_multipart_formdata(
            {"media_category": "tweet_image", "media_type": "image/png"},
            file_field="media",
            filename="creator-map.png",
            file_bytes=png_bytes,
            content_type="image/png",
        )
        res = self._request_json("POST", "/media/upload", body=body, content_type=content_type)
        media_id = str((res.get("data") or {}).get("id") or res.get("media_id_string") or "").strip()
        if not VALID_TWEET_ID_RE.fullmatch(media_id):
            raise RuntimeError(f"Unexpected media ID returned by X API: {res!r}")

        if alt_text:
            clean_alt = " ".join(alt_text.split()).strip()[:1000]
            if clean_alt:
                meta_payload = json.dumps({
                    "id": media_id,
                    "metadata": {"alt_text": {"text": clean_alt}},
                }).encode("utf-8")
                try:
                    self._request_json("POST", "/media/metadata", body=meta_payload, content_type="application/json")
                except Exception as meta_err:
                    print(f"Warning: media alt-text metadata skipped ({meta_err})", file=sys.stderr)

        return media_id

    def create_tweet(
        self,
        text: str,
        *,
        media_ids: list[str] | None = None,
        quote_tweet_id: str | None = None,
        reply_to_tweet_id: str | None = None,
    ) -> dict:
        """Create a tweet via POST /2/tweets with automatic fallback if quoting is rejected."""
        if quote_tweet_id and reply_to_tweet_id:
            raise ValueError("Cannot set both quote_tweet_id and reply_to_tweet_id")

        payload: dict = {"text": text}
        if media_ids:
            payload["media"] = {"media_ids": [str(m) for m in media_ids]}
        if quote_tweet_id:
            if not VALID_TWEET_ID_RE.fullmatch(str(quote_tweet_id)):
                raise ValueError(f"Invalid quote_tweet_id: {quote_tweet_id!r}")
            payload["quote_tweet_id"] = str(quote_tweet_id)
        if reply_to_tweet_id:
            if not VALID_TWEET_ID_RE.fullmatch(str(reply_to_tweet_id)):
                raise ValueError(f"Invalid reply_to_tweet_id: {reply_to_tweet_id!r}")
            payload["reply"] = {"in_reply_to_tweet_id": str(reply_to_tweet_id)}

        try:
            res = self._request_json(
                "POST",
                "/tweets",
                body=json.dumps(payload).encode("utf-8"),
                content_type="application/json",
            )
            return res.get("data") if isinstance(res.get("data"), dict) else res
        except urllib.error.HTTPError as err:
            if quote_tweet_id and err.code in (400, 403):
                payload.pop("quote_tweet_id", None)
                res = self._request_json(
                    "POST",
                    "/tweets",
                    body=json.dumps(payload).encode("utf-8"),
                    content_type="application/json",
                )
                return res.get("data") if isinstance(res.get("data"), dict) else res
            raise


def _safe_filename_slug(raw: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "_", raw.strip().lstrip("@")) or "item"


def execute_plan(
    plan: dict,
    state: dict,
    state_path: pathlib.Path,
    *,
    client: XApiV2Client | None = None,
    dry_run: bool = True,
    out_dir: pathlib.Path | None = None,
    offline_maps: bool = False,
    inter_post_delay_s: float = 2.0,
    now_utc: datetime.datetime | None = None,
) -> dict:
    """Render map PNGs, compose tweets, and either preview (dry-run) or publish crash-safely."""
    now = now_utc or utc_now()
    if out_dir:
        out_dir.mkdir(parents=True, exist_ok=True)

    actions = list(plan.get("spotlights") or []) + list(plan.get("roundups") or [])
    previews: list[dict] = []
    posted: list[dict] = []

    for idx, action in enumerate(actions):
        if render_creator_map is None:
            raise RuntimeError("Pillow is required to render creator map PNGs")
        kind = action["kind"]
        city = action["city"]

        if kind == "spotlight":
            delta_count = len(action.get("delta_venue_ids") or []) if action.get("is_update") else 0
            png_bytes = render_creator_map.render_creator_map_png(
                action["handle"],
                city,
                action["venues"],
                offline=offline_maps,
                update_delta=delta_count,
            )
            copy = compose_spotlight_tweets(action)
            fname = f"{city}_{_safe_filename_slug(action['handle'])}.png"
        else:
            png_bytes = render_creator_map.render_roundup_map_png(
                city,
                action["handles"],
                action["venues"],
                offline=offline_maps,
            )
            copy = compose_roundup_tweets(action)
            fname = f"{city}_roundup_{idx + 1}.png"

        png_path_str: str | None = None
        if out_dir:
            png_path = out_dir / fname
            png_path.write_bytes(png_bytes)
            png_path_str = str(png_path)

        preview_record = {
            "kind": kind,
            "city": city,
            "handles": [action["handle"]] if kind == "spotlight" else list(action["handles"]),
            "venue_count": len(action["venues"]),
            "main_text": copy["main_text"],
            "main_weighted_chars": weighted_tweet_len(copy["main_text"]),
            "reply_text": copy["reply_text"],
            "reply_weighted_chars": weighted_tweet_len(copy["reply_text"]),
            "quote_tweet_id": copy["quote_tweet_id"],
            "alt_text": copy["alt_text"],
            "png_bytes": len(png_bytes),
            "png_path": png_path_str,
        }

        if dry_run:
            previews.append(preview_record)
            continue

        assert client is not None
        media_id = client.upload_media_png(png_bytes, alt_text=copy["alt_text"])
        main_res = client.create_tweet(
            copy["main_text"],
            media_ids=[media_id],
            quote_tweet_id=copy["quote_tweet_id"],
        )
        main_tweet_id = str(main_res.get("id") or "").strip()
        if not VALID_TWEET_ID_RE.fullmatch(main_tweet_id):
            raise RuntimeError(f"X API returned invalid tweet id: {main_res!r}")

        posted_ts = utc_now_iso(now)
        creators_state = state.setdefault("creators", {})
        history = state.setdefault("post_history", [])

        if kind == "spotlight":
            skey = action["state_key"]
            prev = creators_state.get(skey) or {}
            union_ids = sorted(set(prev.get("announced_venue_ids") or []) | set(action["venue_ids"]))
            creators_state[skey] = {
                "city": city,
                "handle": action["handle"],
                "status": "spotlight",
                "announced_venue_ids": union_ids,
                "last_announced_utc": posted_ts,
                "last_tweet_id": main_tweet_id,
                "last_reply_tweet_id": prev.get("last_reply_tweet_id"),
            }
            history_entry = {
                "kind": "spotlight",
                "city": city,
                "handles": [action["handle"]],
                "venue_ids": list(action["venue_ids"]),
                "tweet_id": main_tweet_id,
                "reply_tweet_id": None,
                "posted_utc": posted_ts,
            }
        else:
            for contrib in action["contributors"]:
                skey = contrib["state_key"]
                prev = creators_state.get(skey) or {}
                prev_status = str(prev.get("status") or "roundup")
                keep_status = prev_status if STATUS_PRECEDENCE.get(prev_status, 0) > STATUS_PRECEDENCE["roundup"] else "roundup"
                union_ids = sorted(set(prev.get("announced_venue_ids") or []) | set(contrib["all_venue_ids"]))
                creators_state[skey] = {
                    "city": city,
                    "handle": contrib["handle"],
                    "status": keep_status,
                    "announced_venue_ids": union_ids,
                    "last_announced_utc": posted_ts,
                    "last_tweet_id": main_tweet_id,
                    "last_reply_tweet_id": prev.get("last_reply_tweet_id"),
                }
            history_entry = {
                "kind": "roundup",
                "city": city,
                "handles": list(action["handles"]),
                "venue_ids": list(action["venue_ids"]),
                "tweet_id": main_tweet_id,
                "reply_tweet_id": None,
                "posted_utc": posted_ts,
            }

        history.append(history_entry)
        # Crash-safe persist immediately after main tweet succeeds so retries never double-post
        save_autopost_state(state_path, state, now=now)

        reply_tweet_id: str | None = None
        try:
            reply_res = client.create_tweet(copy["reply_text"], reply_to_tweet_id=main_tweet_id)
            candidate_rid = str(reply_res.get("id") or "").strip()
            if VALID_TWEET_ID_RE.fullmatch(candidate_rid):
                reply_tweet_id = candidate_rid
                history_entry["reply_tweet_id"] = reply_tweet_id
                if kind == "spotlight":
                    creators_state[action["state_key"]]["last_reply_tweet_id"] = reply_tweet_id
                else:
                    for contrib in action["contributors"]:
                        creators_state[contrib["state_key"]]["last_reply_tweet_id"] = reply_tweet_id
                save_autopost_state(state_path, state, now=now)
        except Exception as reply_err:
            print(f"Warning: follow-up reply failed for tweet {main_tweet_id} ({reply_err})", file=sys.stderr)

        preview_record["tweet_id"] = main_tweet_id
        preview_record["reply_tweet_id"] = reply_tweet_id
        posted.append(preview_record)

        if inter_post_delay_s > 0 and idx + 1 < len(actions):
            time.sleep(inter_post_delay_s)

    return {
        "dry_run": dry_run,
        "planned_spotlights": len(plan.get("spotlights") or []),
        "planned_roundups": len(plan.get("roundups") or []),
        "deferred_spotlights": len(plan.get("deferred_spotlights") or []),
        "deferred_roundups": len(plan.get("deferred_roundups") or []),
        "pending_threshold": len(plan.get("pending_threshold") or []),
        "posted": posted,
        "previews": previews,
        "budget": plan.get("budget") or {},
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Hybrid X autopost pipeline for wheresgood.food creator maps.")
    parser.add_argument("--city", choices=("sydney", "melbourne", "all"), default="all")
    parser.add_argument("--dry-run", action="store_true", help="Render PNGs and compose tweets without calling X API or mutating state")
    parser.add_argument("--out-dir", type=pathlib.Path, default=None, help="Directory to save rendered PNG previews")
    parser.add_argument("--seed-baseline", action="store_true", help="Record all current X creators as baseline in autopost_state.json")
    parser.add_argument("--merge-state", type=pathlib.Path, default=None, help="Merge another autopost_state.json file into --state-file")
    parser.add_argument("--spotlight", type=str, default=None, help="Manually target a single X handle (e.g. @justiinqin)")
    parser.add_argument("--force", action="store_true", help="Bypass cooldown and 24h drip limit for --spotlight")
    parser.add_argument("--max-spotlights", type=int, default=2, help="Max spotlight tweets per run")
    parser.add_argument("--max-roundups", type=int, default=1, help="Max roundup tweets per run")
    parser.add_argument("--offline-maps", action="store_true", help="Use offline architectural radar grid instead of live map tiles")
    parser.add_argument("--require-creds", action="store_true", help="Exit non-zero if live posting lacks X credentials")
    parser.add_argument("--summary-json", type=pathlib.Path, default=None, help="Optional file path to write JSON execution summary")
    parser.add_argument("--state-file", type=pathlib.Path, default=DEFAULT_STATE_PATH, help="Path to autopost_state.json")
    args = parser.parse_args()

    cities: tuple[str, ...] = ("sydney", "melbourne") if args.city == "all" else (args.city,)

    if args.merge_state:
        local_state = load_autopost_state(args.state_file)
        remote_state = load_autopost_state(args.merge_state)
        merged = merge_autopost_states(local_state, remote_state)
        save_autopost_state(args.state_file, merged)
        print(f"Merged {args.merge_state} into {args.state_file} ({len(merged['creators'])} creators, {len(merged['post_history'])} posts)")
        if not args.seed_baseline and not args.spotlight and not args.dry_run:
            # Continue with normal run if neither dry-run nor seed-baseline? Actually merging is a pre-step in CI, so return only if explicitly requested alone?
            # Wait: allow --merge-state to run standalone if nothing else specified, OR let CI run --merge-state first cleanly.
            return 0

    if args.seed_baseline:
        seeded = seed_baseline_state(DATA_DIR, args.state_file, cities=cities)
        print(f"Seeded baseline autopost state at {args.state_file} ({len(seeded['creators'])} X creator entries)")
        return 0

    creators_by_city = load_creators_for_cities(DATA_DIR, cities=cities)
    state = load_autopost_state(args.state_file)

    plan = plan_posts(
        creators_by_city,
        state,
        max_spotlights_per_run=args.max_spotlights,
        max_roundups_per_run=args.max_roundups,
        target_handle=args.spotlight,
        target_city=None if args.city == "all" else args.city,
        force=args.force,
    )

    if plan.get("manual_not_found"):
        print(f"No verified X creator venues found for {plan['manual_not_found']}.", file=sys.stderr)
        return 1

    actions_count = len(plan["spotlights"]) + len(plan["roundups"])
    if actions_count == 0:
        summary = {
            "dry_run": args.dry_run,
            "planned_spotlights": 0,
            "planned_roundups": 0,
            "deferred_spotlights": len(plan["deferred_spotlights"]),
            "deferred_roundups": len(plan["deferred_roundups"]),
            "pending_threshold": len(plan["pending_threshold"]),
            "posted": [],
            "previews": [],
            "budget": plan["budget"],
            "skipped_reason": "nothing_due",
        }
        if args.summary_json:
            _atomic_write_text(args.summary_json, json.dumps(summary, indent=2, ensure_ascii=False) + "\n")
        print(json.dumps(summary, indent=2, ensure_ascii=False))
        return 0

    client: XApiV2Client | None = None
    if not args.dry_run:
        client = XApiV2Client.from_env()
        if client is None:
            msg = (
                "X autopost credentials not configured. Add OAuth 1.0a secrets "
                "(X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET) "
                "or X_USER_ACCESS_TOKEN to enable live posting."
            )
            print(msg)
            summary = {
                "dry_run": False,
                "planned_spotlights": len(plan["spotlights"]),
                "planned_roundups": len(plan["roundups"]),
                "deferred_spotlights": len(plan["deferred_spotlights"]),
                "deferred_roundups": len(plan["deferred_roundups"]),
                "pending_threshold": len(plan["pending_threshold"]),
                "posted": [],
                "previews": [],
                "budget": plan["budget"],
                "skipped_reason": "missing_credentials",
            }
            if args.summary_json:
                _atomic_write_text(args.summary_json, json.dumps(summary, indent=2, ensure_ascii=False) + "\n")
            return 1 if args.require_creds else 0

    summary = execute_plan(
        plan,
        state,
        args.state_file,
        client=client,
        dry_run=args.dry_run,
        out_dir=args.out_dir,
        offline_maps=args.offline_maps,
    )
    if args.summary_json:
        _atomic_write_text(args.summary_json, json.dumps(summary, indent=2, ensure_ascii=False) + "\n")
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
