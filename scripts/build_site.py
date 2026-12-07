"""Rebuild index.html, KMLs, CSV, and GeoJSON from data/venues_master.json.

Pure Python standard library (zero external dependencies) so it runs identically
locally and inside GitHub Actions.
"""
import csv
import html
import json
import math
import pathlib
import re
import shutil
import urllib.parse
from typing import Any
from xml.sax.saxutils import escape as xml_escape

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
FULLSTACK_DATA_DIR = ROOT / "fullstack" / "data"
SCRIPTS_DIR = ROOT / "scripts"
X_HOST_ALLOWLIST = {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}
SOCIAL_HOST_ALLOWLIST = {
    "tiktok.com",
    "www.tiktok.com",
    "m.tiktok.com",
    "vt.tiktok.com",
    "vm.tiktok.com",
    "instagram.com",
    "www.instagram.com",
    "youtube.com",
    "www.youtube.com",
    "youtu.be",
    "reddit.com",
    "www.reddit.com",
}
EDITORIAL_HOST_ALLOWLIST = (
    "broadsheet.com.au",
    "goodfood.com.au",
    "smh.com.au",
    "theage.com.au",
    "timeout.com",
    "concreteplayground.com",
    "gourmettraveller.com.au",
    "theurbanlist.com",
    "sitchu.com.au",
    "worlds101best.com",
    "worldbeststeaks.com",
    "theworldsbestburgers.com",
    "burgerdudes.se",
    "theworlds100bestcoffeeshops.com",
    "theworlds50best.com",
    "the50.com",
)
EDITORIAL_ALLOWED_SLUGS = {
    "broadsheet",
    "goodfood",
    "timeout",
    "concrete_playground",
    "gourmet_traveller",
    "urban_list",
    "sitchu",
    "worlds_best_burgers",
    "burgerdudes",
    "worlds_best_steaks",
    "worlds_best_coffee",
    "worlds_50_best",
    "editorial",
}
EDITORIAL_ALLOWED_KINDS = {"ranking", "hat", "review", "guide"}
TIKTOK_PLAYER_QUERY = "description=1&music_info=1"
TIKTOK_EMBED_RE = re.compile(
    r"^https://www\.tiktok\.com/(?:embed/v2|player/v1)/(\d{10,24})$", re.ASCII
)
IG_EMBED_RE = re.compile(
    r"^https://www\.instagram\.com/(reel|p)/([A-Za-z0-9_-]{5,20})/embed/$", re.ASCII
)
TIKTOK_THUMB_HOST_SUFFIXES = (
    "tiktokcdn.com",
    "tiktokcdn-us.com",
    "tiktokcdn-eu.com",
    "tiktokcdn-in.com",
    "tiktokv.com",
    "muscdn.com",
    "ibytedtos.com",
    "byteoversea.com",
)
ASCII_HOST_RE = re.compile(
    r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$",
    re.ASCII,
)
X_STATUS_PATH_RE = re.compile(r"^/([A-Za-z0-9_]{1,15})/status/([0-9]{1,20})/?$", re.ASCII)
X_PROFILE_PATH_RE = re.compile(r"^/([A-Za-z0-9_]{1,15})/?$", re.ASCII)
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r", "\n")
CITY_HUB_PLACE_QUERIES = {
    "sydney": "ICC Sydney, 14 Darling Dr, Sydney NSW 2000",
    "melbourne": "Flinders St Station, Flinders St, Melbourne VIC 3000",
}
ICC_SYDNEY_PLACE_QUERY = CITY_HUB_PLACE_QUERIES["sydney"]
TIKTOK_PLACE_HOST_ALLOWLIST = {"tiktok.com", "www.tiktok.com"}
TIKTOK_PLACE_PATH_RE = re.compile(r"^/place/[A-Za-z0-9._%-]+-\d{10,24}/?$")
TIKTOK_PLACE_ID_RE = re.compile(r"^\d{10,24}$")
GENERIC_LOCALITIES = {
    "cbd",
    "sydney cbd",
    "sydney",
    "melbourne cbd",
    "melbourne",
    "multiple locations",
}


def city_display_name(city: str | None = None) -> str:
    return "Melbourne" if str(city or "").strip().lower() == "melbourne" else "Sydney"


def clean_venue_name(name: str) -> str:
    """Remove parenthetical qualifiers from a venue name for cleaner place searches."""
    raw = str(name or "").strip()
    cleaned = re.sub(r"\s+", " ", re.sub(r"\s*\([^)]*\)", "", raw)).strip()
    return cleaned or raw


def clean_venue_address(address: str | None) -> str:
    """Remove parenthetical street hints from a venue address."""
    raw = str(address or "").strip()
    cleaned = re.sub(r"\s*\([^)]*\)", "", raw)
    cleaned = re.sub(r"\s+,", ",", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip(" ,")


def build_google_maps_place_query(
    name: str,
    address: str | None = None,
    neighborhood: str | None = None,
    city: str = "sydney",
) -> str:
    """Build a restaurant/venue place query string instead of raw lat,lng coordinates."""
    clean_name = clean_venue_name(name)
    clean_addr = clean_venue_address(address)
    if clean_name and clean_addr:
        if clean_addr.lower().startswith(clean_name.lower()):
            return clean_addr
        return f"{clean_name}, {clean_addr}"
    if clean_name:
        city_name = city_display_name(city)
        locality = str(neighborhood or "").split("/")[0].strip()
        parts = [clean_name]
        if (
            locality
            and locality.lower() not in GENERIC_LOCALITIES
            and locality.lower() not in clean_name.lower()
        ):
            parts.append(locality)
        joined = ", ".join(parts)
        if city_name.lower() not in joined.lower():
            joined = f"{joined}, {city_name}"
        return joined
    return clean_addr


def build_google_maps_place_url(
    name: str,
    address: str | None,
    neighborhood: str | None,
    lat: float,
    lng: float,
    place_id: str | None = None,
    city: str = "sydney",
) -> str:
    """Build a Google Maps URL that opens the restaurant/place listing rather than a bare coordinate pin."""
    query = build_google_maps_place_query(name, address, neighborhood, city=city)
    if query:
        q = urllib.parse.quote(query, safe="")
        pid = str(place_id or "").strip()
        if pid:
            return f"https://www.google.com/maps/search/?api=1&query={q}&query_place_id={urllib.parse.quote(pid, safe='')}"
        return f"https://www.google.com/maps/search/?api=1&query={q}"
    return f"https://www.google.com/maps/search/?api=1&query={float(lat):.6f},{float(lng):.6f}"


def build_google_maps_directions_url(
    name: str,
    address: str | None,
    neighborhood: str | None,
    lat: float,
    lng: float,
    origin_query: str | None = None,
    place_id: str | None = None,
    city: str = "sydney",
) -> str:
    """Build a Google Maps walking directions URL targeting the restaurant/place listing."""
    dest_query = build_google_maps_place_query(name, address, neighborhood, city=city)
    dest = (
        urllib.parse.quote(dest_query, safe="")
        if dest_query
        else f"{float(lat):.6f},{float(lng):.6f}"
    )
    pid = str(place_id or "").strip()
    place_param = (
        f"&destination_place_id={urllib.parse.quote(pid, safe='')}"
        if (dest_query and pid)
        else ""
    )
    if origin_query and origin_query.strip():
        origin = urllib.parse.quote(origin_query.strip(), safe="")
        return f"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={dest}{place_param}&travelmode=walking"
    return f"https://www.google.com/maps/dir/?api=1&destination={dest}{place_param}&travelmode=walking"


def safe_tiktok_place_url(raw_url: str | None) -> str:
    """Validate a canonical TikTok /place/<slug>-<poi_id> URL, returning '' if invalid."""
    if not raw_url:
        return ""
    try:
        parsed = urllib.parse.urlparse(str(raw_url).strip())
        host = (parsed.hostname or "").lower()
        path = parsed.path or ""
        if (
            parsed.scheme == "https"
            and not parsed.username
            and not parsed.password
            and host in TIKTOK_PLACE_HOST_ALLOWLIST
            and not parsed.query
            and not parsed.fragment
            and TIKTOK_PLACE_PATH_RE.fullmatch(path)
        ):
            return f"https://www.tiktok.com{path.rstrip('/')}"
    except Exception:
        pass
    return ""


def build_tiktok_place_url(
    name: str,
    neighborhood: str | None = None,
    city: str = "sydney",
    tiktok_place_url: str | None = None,
    tiktok_place_id: str | None = None,
) -> str:
    """Build a TikTok tagged-place URL (/place/ when POI ID exists, else Top/Place /search?q=)."""
    direct = safe_tiktok_place_url(tiktok_place_url)
    if direct:
        return direct
    city_name = city_display_name(city)
    pid = str(tiktok_place_id or "").strip()
    if TIKTOK_PLACE_ID_RE.fullmatch(pid):
        slug = re.sub(r"[^A-Za-z0-9]+", "-", clean_venue_name(name)).strip("-") or f"{city_name}-Place"
        return f"https://www.tiktok.com/place/{urllib.parse.quote(slug, safe='-')}-{pid}"
    clean_name = clean_venue_name(name)
    locality = str(neighborhood or "").split("/")[0].strip()
    if (
        not locality
        or locality.lower() in GENERIC_LOCALITIES
        or locality.lower() in clean_name.lower()
        or city_name.lower() in clean_name.lower()
    ):
        locality = ""
    parts = [p for p in (clean_name, locality) if p]
    query = " ".join(parts).strip() or f"{city_name} food"
    if city_name.lower() not in query.lower():
        query = f"{query} {city_name}"
    return f"https://www.tiktok.com/search?q={urllib.parse.quote(query, safe='')}"


def safe_x_status_url(handle: str, raw_url: str | None) -> str:
    """Validate citation links against expected X handle status or profile paths, returning '' on mismatch."""
    uname = re.sub(r"[^A-Za-z0-9_]", "", str(handle or "").lstrip("@"))[:15]
    if not uname or not raw_url:
        return ""
    try:
        parsed = urllib.parse.urlparse(str(raw_url).strip())
        host = (parsed.hostname or "").lower()
        if (
            parsed.scheme in ("http", "https")
            and not parsed.username
            and not parsed.password
            and host in X_HOST_ALLOWLIST
        ):
            path = parsed.path or ""
            m = X_STATUS_PATH_RE.fullmatch(path)
            if m and m.group(1).lower() == uname.lower():
                return f"https://x.com/{m.group(1)}/status/{m.group(2)}"
            mp = X_PROFILE_PATH_RE.fullmatch(path)
            if mp and mp.group(1).lower() == uname.lower():
                return f"https://x.com/{mp.group(1)}"
    except Exception:
        pass
    return ""


def safe_social_url(raw_url: str | None) -> str:
    """Validate non-X social citation URLs against an explicit https allowlist."""
    if not raw_url:
        return ""
    try:
        parsed = urllib.parse.urlparse(str(raw_url).strip())
        host = (parsed.hostname or "").lower()
        if (
            parsed.scheme == "https"
            and not parsed.username
            and not parsed.password
            and host in SOCIAL_HOST_ALLOWLIST
        ):
            clean_query = parsed.query if host == "www.youtube.com" and parsed.path == "/watch" else ""
            return urllib.parse.urlunparse(("https", host, parsed.path or "/", "", clean_query, ""))
    except Exception:
        pass
    return ""


def safe_http_url(raw_url: str | None) -> str | None:
    """Allow only clean http(s) URLs without control chars, credentials, or authority backslashes."""
    if not raw_url or not isinstance(raw_url, str):
        return None
    cleaned = raw_url.strip()
    if not cleaned or any(ord(c) < 32 or ord(c) == 127 for c in cleaned):
        return None
    try:
        parsed = urllib.parse.urlparse(cleaned)
        host = (parsed.hostname or "").lower()
        if (
            parsed.scheme.lower() in ("http", "https")
            and host
            and not parsed.username
            and not parsed.password
            and "@" not in (parsed.netloc or "")
            and "\\" not in (parsed.netloc or "")
        ):
            return cleaned
    except Exception:
        return None
    return None


def safe_inline_json(obj) -> str:
    """Serialize JSON for inline <script> blocks, escaping </, HTML comment starts, and U+2028/U+2029."""
    return (
        json.dumps(obj, ensure_ascii=False)
        .replace("</", "<\\/")
        .replace("<!--", "\\u003c!--")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def safe_tiktok_thumbnail(raw_url: str | None) -> str:
    """Allow only clean https TikTok CDN thumbnail URLs without creds, ports, queries, or fragments."""
    if not raw_url or not isinstance(raw_url, str):
        return ""
    cleaned = raw_url.strip()
    if (
        not cleaned
        or len(cleaned) > 500
        or "\\" in cleaned
        or any(ord(c) <= 32 or ord(c) == 127 for c in cleaned)
    ):
        return ""
    try:
        parsed = urllib.parse.urlsplit(cleaned)
        port = parsed.port
        host = (parsed.hostname or "").lower()
        if (
            parsed.scheme != "https"
            or parsed.username
            or parsed.password
            or port is not None
            or parsed.query
            or parsed.fragment
            or "@" in (parsed.netloc or "")
            or not ASCII_HOST_RE.fullmatch(host)
            or not parsed.path.startswith("/")
            or len(parsed.path) <= 1
        ):
            return ""
        if any(
            host == suffix or host.endswith("." + suffix)
            for suffix in TIKTOK_THUMB_HOST_SUFFIXES
        ):
            return urllib.parse.urlunsplit(("https", host, parsed.path, "", ""))
    except ValueError:
        return ""
    return ""


def sanitize_embed_videos(raw_list, kind: str) -> list[dict]:
    """Keep only canonically validated TikTok (player/v1) or Instagram Reel/Post embeds."""
    out = []
    seen = set()
    for item in raw_list or []:
        if not isinstance(item, dict):
            continue
        emb = str(item.get("embedUrl") or "").strip().split("?")[0].split("#")[0]
        if kind == "tiktok":
            m = TIKTOK_EMBED_RE.fullmatch(emb)
            if not m:
                continue
            vid = m.group(1)
            if vid in seen:
                continue
            seen.add(vid)
            author = str(item.get("author") or "TikTok").strip()[:80]
            fallback_url = f"https://www.tiktok.com/video/{vid}"
            if author.startswith("@") and re.fullmatch(r"@[A-Za-z0-9._]{1,30}", author):
                fallback_url = f"https://www.tiktok.com/{author}/video/{vid}"
            safe_url = safe_social_url(item.get("url")) or fallback_url
            thumb = safe_tiktok_thumbnail(item.get("thumbnailUrl"))
            rec = {
                "videoId": vid,
                "url": safe_url,
                "embedUrl": f"https://www.tiktok.com/player/v1/{vid}?{TIKTOK_PLAYER_QUERY}",
                "author": author,
                "caption": str(item.get("caption") or "").strip()[:300],
            }
            if thumb:
                rec["thumbnailUrl"] = thumb
            out.append(rec)
        elif kind == "instagram":
            if emb.endswith("/embed"):
                emb = emb + "/"
            m = IG_EMBED_RE.fullmatch(emb)
            if not m:
                continue
            seg_from_embed, code = m.group(1), m.group(2)
            if code in seen:
                continue
            seen.add(code)
            raw_kind = str(
                item.get("kind") or ("post" if seg_from_embed == "p" else "reel")
            ).strip().lower()
            ig_kind = "post" if raw_kind == "post" else "reel"
            out_seg = "p" if ig_kind == "post" else "reel"
            canonical_embed = f"https://www.instagram.com/{out_seg}/{code}/embed/"
            safe_url = (
                safe_social_url(item.get("url"))
                or f"https://www.instagram.com/{out_seg}/{code}/"
            )
            out.append({
                "shortcode": code,
                "url": safe_url,
                "embedUrl": canonical_embed,
                "author": str(item.get("author") or "Instagram").strip()[:80],
                "caption": str(item.get("caption") or "").strip()[:300],
                "kind": ig_kind,
            })
    return out


def neutralize_csv_cell(val):
    """Prevent spreadsheet formula interpretation on untrusted text cells while keeping finite numbers raw."""
    if val is None:
        return ""
    if not isinstance(val, bool) and isinstance(val, (int, float)):
        return val if math.isfinite(val) else ""
    text = str(val)
    if text and text[0] in FORMULA_PREFIXES:
        return "'" + text
    return text


def safe_csv_number(val, allow_empty: bool = False):
    """Return finite numbers raw for numeric CSV columns, otherwise neutralize as untrusted text."""
    if allow_empty and (val is None or val == ""):
        return ""
    if not isinstance(val, bool) and isinstance(val, (int, float)) and math.isfinite(val):
        return val
    return neutralize_csv_cell(val)


def render_template_single_pass(tpl: str, replacements: dict[str, str]) -> str:
    """Substitute all template placeholders in one regex pass so values are never re-expanded."""
    pattern = re.compile("|".join(re.escape(k) for k in replacements))
    return pattern.sub(lambda m: replacements[m.group(0)], tpl)


def safe_https_provider_url(raw_url: str | None, allowed_hosts: tuple[str, ...]) -> str:
    """Return canonical HTTPS URL only when host matches an allowlisted domain."""
    if not raw_url:
        return ""
    trimmed = str(raw_url).strip()
    if (
        len(trimmed) > 600
        or "\\" in trimmed
        or any(ord(ch) <= 0x20 or ord(ch) == 0x7F for ch in trimmed)
    ):
        return ""
    try:
        parsed = urllib.parse.urlparse(trimmed)
        host = (parsed.hostname or "").lower()
        if (
            parsed.scheme == "https"
            and not parsed.username
            and not parsed.password
            and any(host == h or host.endswith(f".{h}") for h in allowed_hosts)
        ):
            return parsed.geturl()
    except Exception:
        pass
    return ""


def _safe_osm_https_url(raw_url: Any) -> str | None:
    """Return canonical HTTPS URL without credentials or control chars, or None."""
    if not isinstance(raw_url, str):
        return None
    trimmed = raw_url.strip()
    if (
        not trimmed
        or len(trimmed) > 500
        or "\\" in trimmed
        or any(ord(ch) <= 0x20 or ord(ch) == 0x7F for ch in trimmed)
    ):
        return None
    try:
        p = urllib.parse.urlparse(trimmed)
    except ValueError:
        return None
    if p.scheme == "https" and p.hostname and p.username is None and p.password is None:
        return p.geturl()
    return None


def sanitize_integrations(raw_integ: Any) -> dict[str, Any]:
    """Sanitize integrations dict so unsafe or unpinned URLs never survive into built HTML."""
    if not isinstance(raw_integ, dict):
        return {}
    provider_hosts = {
        "yelp": ("yelp.com", "yelp.com.au"),
        "zomato": ("zomato.com",),
        "foursquare": ("foursquare.com",),
        "tripadvisor": ("tripadvisor.com", "tripadvisor.com.au"),
        "opentable": ("opentable.com.au", "opentable.com"),
    }
    clean_integ: dict[str, Any] = {}
    for pname, pval in raw_integ.items():
        if not isinstance(pval, dict):
            continue
        if pname == "osm":
            osm_entry = dict(pval)
            osm_url = safe_https_provider_url(pval.get("osmUrl"), ("openstreetmap.org",))
            osm_entry["osmUrl"] = osm_url or None
            osm_entry["website"] = _safe_osm_https_url(pval.get("website"))
            cleaned_osm = {k: v2 for k, v2 in osm_entry.items() if v2 is not None}
            if cleaned_osm:
                clean_integ["osm"] = cleaned_osm
        elif pname in provider_hosts:
            entry = dict(pval)
            safe_u = safe_https_provider_url(pval.get("url"), provider_hosts[pname])
            if safe_u:
                entry["url"] = safe_u
                clean_integ[pname] = entry
    return clean_integ


def sanitize_editorial_refs(raw_list: Any) -> list[dict[str, Any]]:
    """Keep only allowlisted HTTPS editorial/ranking references with bounded metadata."""
    out: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for item in raw_list or []:
        if not isinstance(item, dict):
            continue
        safe_url = safe_https_provider_url(item.get("url"), EDITORIAL_HOST_ALLOWLIST)
        if not safe_url:
            continue
        slug = str(item.get("slug") or "").strip().lower()
        if slug not in EDITORIAL_ALLOWED_SLUGS:
            continue
        kind = str(item.get("kind") or "guide").strip().lower()
        if kind not in EDITORIAL_ALLOWED_KINDS:
            kind = "guide"
        outlet = str(item.get("outlet") or "").strip()[:80]
        badge = str(item.get("badge") or outlet).strip()[:80]
        title = str(item.get("title") or badge or outlet).strip()[:200]
        if not outlet or not title:
            continue
        key = (slug, safe_url)
        if key in seen:
            continue
        seen.add(key)
        rec: dict[str, Any] = {
            "outlet": outlet,
            "slug": slug,
            "kind": kind,
            "badge": badge,
            "title": title,
            "url": safe_url,
        }
        quote = str(item.get("quote") or "").strip()[:300]
        if quote:
            rec["quote"] = quote
        raw_rank = item.get("rank")
        if isinstance(raw_rank, int) and not isinstance(raw_rank, bool) and 1 <= raw_rank <= 500:
            rec["rank"] = raw_rank
        raw_year = item.get("year")
        if isinstance(raw_year, int) and not isinstance(raw_year, bool) and 2000 <= raw_year <= 2035:
            rec["year"] = raw_year
        out.append(rec)
    return out


def build_platform_urls(item: dict, city: str | None = None) -> dict[str, str]:
    """Build deterministic zero-key deep links for OpenTable, Yelp, Zomato, TripAdvisor, Foursquare, Resy, Guides, Delivery, and Uber."""
    city_slug = "melbourne" if str(city or item.get("city") or "").strip().lower() == "melbourne" else "sydney"
    city_name = "Melbourne" if city_slug == "melbourne" else "Sydney"
    state_code = "VIC" if city_slug == "melbourne" else "NSW"

    name = str(item.get("name") or "")
    clean_name = name.split("(")[0].strip() or name
    neighborhood = str(item.get("neighborhood") or city_name).strip()
    address = str(item.get("address") or f"{clean_name}, {city_name} {state_code}").strip()
    lat_s = f"{float(item['lat']):.6f}"
    lng_s = f"{float(item['lng']):.6f}"

    ot_rid = re.sub(r"[^0-9]", "", str(item.get("opentable_rid") or ""))
    ot_slug = re.sub(r"[^A-Za-z0-9-]", "", str(item.get("opentable_slug") or ""))
    if ot_slug and ot_rid:
        ot_url = (
            f"https://www.opentable.com.au/r/{urllib.parse.quote(ot_slug)}"
            f"?restref={ot_rid}&covers=2&dateTime=2026-12-08T19%3A00%3A00&ot_source=wheresgood.food"
        )
    elif ot_rid:
        ot_url = (
            f"https://www.opentable.com.au/restaurant/profile/{ot_rid}"
            f"?covers=2&dateTime=2026-12-08T19%3A00%3A00&ot_source=wheresgood.food"
        )
    else:
        ot_url = (
            f"https://www.opentable.com.au/s/?term={urllib.parse.quote(f'{clean_name} {city_name}')}"
            f"&covers=2&dateTime=2026-12-08T19%3A00%3A00&ot_source=wheresgood.food"
        )

    yelp_alias = re.sub(r"[^A-Za-z0-9_-]", "", str(item.get("yelp_alias") or ""))
    loc = (
        f"{neighborhood}, {city_name} {state_code}"
        if neighborhood and neighborhood != city_name
        else f"{city_name} {state_code}"
    )
    yelp_url = (
        f"https://www.yelp.com.au/biz/{urllib.parse.quote(yelp_alias)}"
        if yelp_alias
        else f"https://www.yelp.com.au/search?find_desc={urllib.parse.quote(clean_name)}&find_loc={urllib.parse.quote(loc)}"
    )

    zomato_q = (
        f"{clean_name} {neighborhood}".strip()
        if neighborhood and neighborhood != city_name
        else clean_name
    )
    zomato_url = safe_https_provider_url(item.get("zomato_url"), ("zomato.com",)) or (
        f"https://www.zomato.com/{city_slug}/restaurants?q={urllib.parse.quote(zomato_q)}"
    )

    ta_url = safe_https_provider_url(
        item.get("tripadvisor_url"), ("tripadvisor.com", "tripadvisor.com.au")
    ) or f"https://www.tripadvisor.com.au/Search?q={urllib.parse.quote(f'{clean_name} {neighborhood} {city_name}')}"

    fsq_id = re.sub(r"[^A-Za-z0-9]", "", str(item.get("foursquare_id") or ""))
    fsq_near = urllib.parse.quote(f"{city_name}, {state_code}")
    fsq_url = (
        f"https://foursquare.com/v/{urllib.parse.quote(fsq_id)}"
        if fsq_id
        else f"https://foursquare.com/explore?near={fsq_near}&q={urllib.parse.quote(clean_name)}"
    )

    resy_city = "melbourne-vic" if city_slug == "melbourne" else "sydney-nsw"
    resy_slug = re.sub(r"[^A-Za-z0-9-]", "", str(item.get("resy_slug") or ""))
    resy_url = (
        f"https://resy.com/cities/{resy_city}/venues/{urllib.parse.quote(resy_slug)}?date=2026-12-08&seats=2"
        if resy_slug
        else f"https://resy.com/cities/{resy_city}?date=2026-12-08&seats=2&query={urllib.parse.quote(clean_name)}"
    )

    direct_broadsheet = safe_https_provider_url(item.get("broadsheet_url"), ("broadsheet.com.au",))
    if not direct_broadsheet:
        for ref in sanitize_editorial_refs(item.get("editorial_refs")):
            if ref["slug"] == "broadsheet":
                direct_broadsheet = ref["url"]
                break
    broadsheet_url = (
        direct_broadsheet
        or f"https://www.broadsheet.com.au/{city_slug}/search?q={urllib.parse.quote(clean_name)}"
    )

    return {
        "opentable_search": ot_url,
        "yelp_search": yelp_url,
        "zomato_search": zomato_url,
        "tripadvisor_search": ta_url,
        "foursquare_search": fsq_url,
        "resy_search": resy_url,
        "broadsheet_search": broadsheet_url,
        "goodfood_search": f"https://www.goodfood.com.au/search?text={urllib.parse.quote(clean_name)}",
        "timeout_search": f"https://www.timeout.com/{city_slug}/search?q={urllib.parse.quote(clean_name)}",
        "concrete_playground_search": f"https://concreteplayground.com/{city_slug}?s={urllib.parse.quote(clean_name)}",
        "gourmet_traveller_search": f"https://www.gourmettraveller.com.au/?s={urllib.parse.quote(clean_name)}",
        "urban_list_search": f"https://www.theurbanlist.com/{city_slug}/search?q={urllib.parse.quote(clean_name)}",
        "sitchu_search": f"https://sitchu.com.au/?s={urllib.parse.quote(clean_name)}",
        "worlds_best_burgers_url": "https://www.worlds101best.com/burgers/our-list",
        "burgerdudes_url": "https://www.theworldsbestburgers.com/",
        "ubereats_search": f"https://www.ubereats.com/au/search?q={urllib.parse.quote(clean_name)}",
        "doordash_search": f"https://www.doordash.com/en-AU/search/store/{urllib.parse.quote(clean_name, safe='')}/",
        "uber_ride": (
            f"https://m.uber.com/ul/?action=setPickup&pickup=my_location"
            f"&dropoff[latitude]={lat_s}&dropoff[longitude]={lng_s}"
            f"&dropoff[nickname]={urllib.parse.quote(clean_name)}"
            f"&dropoff[formatted_address]={urllib.parse.quote(address)}"
        ),
        "osm_map": f"https://www.openstreetmap.org/?mlat={lat_s}&mlon={lng_s}#map=18/{lat_s}/{lng_s}",
    }

KML_STYLES = {
    "hq": ("ff1f1a17", "http://maps.google.com/mapfiles/kml/shapes/star.png", 1.35),
    "top10": ("ff3e8ad8", "http://maps.google.com/mapfiles/kml/paddle/ylw-stars.png", 1.25),
    "Coffee & Cafes": ("ff477cb0", "http://maps.google.com/mapfiles/kml/shapes/coffee.png", 1.05),
    "Brunch & Bakeries": ("ff549ad4", "http://maps.google.com/mapfiles/kml/shapes/dining.png", 1.05),
    "Steak & Bistro": ("ff25298c", "http://maps.google.com/mapfiles/kml/shapes/dining.png", 1.05),
    "Asian & Chinatown": ("ff182a99", "http://maps.google.com/mapfiles/kml/shapes/dining.png", 1.05),
    "Casual & Seafood": ("ff4e7a3a", "http://maps.google.com/mapfiles/kml/shapes/dining.png", 1.05),
    "Desserts & Pastries": ("ff6b9cb5", "http://maps.google.com/mapfiles/kml/shapes/snack_bar.png", 1.05),
    "Pubs & Wine Bars": ("ff382d7a", "http://maps.google.com/mapfiles/kml/shapes/bars.png", 1.05),
    "Food Precincts": ("ff8c856e", "http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png", 1.0),
    "Beaches & Ocean Pools": ("ffd49a2a", "http://maps.google.com/mapfiles/kml/shapes/swimming.png", 1.05),
    "Walks & Sights": ("ff3a8a5c", "http://maps.google.com/mapfiles/kml/shapes/hiker.png", 1.05),
}


def style_id_for(v):
    if v["tier"] == "hq":
        return "style_hq"
    if v["tier"] == "top10":
        return "style_top10"
    if v.get("category") not in KML_STYLES:
        return "style_casual___seafood"
    return "style_" + "".join(c.lower() if c.isalnum() else "_" for c in v["category"])


def placemark_xml(v, hub_label="ICC Sydney", handle_fallback="Conference HQ"):
    prefix = f"#{v['rank']:02d} " if v["tier"] == "top10" else ""
    title = xml_escape(f"{prefix}{v['name']}")
    handles_str = ", ".join(h["handle"] for h in v["handles"]) if v["handles"] else handle_fallback
    badge = (
        handle_fallback if v["tier"] == "hq"
        else f"Top 10 Consensus (#{v['rank']:02d} · {v['citations']} citations)" if v["tier"] == "top10"
        else f"{v['citations']} citations" if v["citations"] > 1
        else "1 citation"
    )
    desc_html = (
        f"<b>{html.escape(v['category'])} · {html.escape(v['neighborhood'])}</b><br/>"
        f"<b>Status:</b> {html.escape(badge)}<br/>"
        f"<b>Address:</b> {html.escape(v['address'])}<br/>"
        f"<b>From {html.escape(hub_label)}:</b> {html.escape(v['transit_label'])} ({v['dist_km']} km)<br/><br/>"
        f"{html.escape(v['tips'])}<br/><br/>"
        f"<b>Cited by:</b> {html.escape(handles_str)}<br/><br/>"
        f"<a href=\"{html.escape(v['urls']['directions_from_icc'])}\">Directions from {html.escape(hub_label)} (Google Maps)</a> | "
        f"<a href=\"{html.escape(v['urls']['directions_from_here'])}\">Directions from My Location</a> | "
        f"<a href=\"{html.escape(v['urls']['google_maps'])}\">Open Place in Google Maps</a>"
    )
    safe_cdata = desc_html.replace("]]>", "]]]]><![CDATA[>")
    return f"""      <Placemark>
        <name>{title}</name>
        <description><![CDATA[{safe_cdata}]]></description>
        <styleUrl>#{style_id_for(v)}</styleUrl>
        <Point>
          <coordinates>{v['lng']},{v['lat']},0</coordinates>
        </Point>
      </Placemark>"""


def build_kml(doc_name, doc_desc, folder_groups, hub_label="ICC Sydney", handle_fallback="Conference HQ"):
    styles_xml = []
    for key, (color, icon, scale) in KML_STYLES.items():
        sid = "style_" + (
            "hq" if key == "hq"
            else "top10" if key == "top10"
            else "".join(c.lower() if c.isalnum() else "_" for c in key)
        )
        styles_xml.append(f"""    <Style id="{sid}">
      <IconStyle>
        <color>{color}</color>
        <scale>{scale}</scale>
        <Icon><href>{icon}</href></Icon>
      </IconStyle>
    </Style>""")

    folders_xml = []
    for fname, items in folder_groups:
        if not items:
            continue
        pms = "\n".join(placemark_xml(v, hub_label=hub_label, handle_fallback=handle_fallback) for v in items)
        folders_xml.append(f"""    <Folder>
      <name>{xml_escape(fname)}</name>
{pms}
    </Folder>""")

    return f"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>{xml_escape(doc_name)}</name>
    <description>{xml_escape(doc_desc)}</description>
{chr(10).join(styles_xml)}
{chr(10).join(folders_xml)}
  </Document>
</kml>
"""


def recompute_tiers(venues):
    """Keep HQ fixed, precincts fixed, and rank physical venues cleanly."""
    hq = [v for v in venues if v["tier"] == "hq"]
    precincts = [v for v in venues if v["category"] == "Food Precincts"]
    physical = [v for v in venues if v["tier"] != "hq" and v["category"] != "Food Precincts"]

    # Sort physical venues: citations desc, preserve existing Top 10 tie-break, then walk_min asc
    physical.sort(
        key=lambda v: (
            -v["citations"],
            v["rank"] if isinstance(v.get("rank"), int) and v["rank"] > 0 else 999,
            v["walk_min"],
            v["name"],
        )
    )
    for idx, v in enumerate(physical, 1):
        if idx <= 10:
            v["rank"] = idx
            v["tier"] = "top10"
        else:
            v["rank"] = None
            v["tier"] = "multi" if v["citations"] >= 2 else "single"

    precincts.sort(key=lambda v: (-v["citations"], v["walk_min"], v["name"]))
    for v in precincts:
        v["rank"] = None
        v["tier"] = "precinct"

    return hq + physical + precincts


def _sanitize_handle_entry(h: dict) -> dict:
    handle = str(h.get("handle", "")).strip()
    raw_url = str(h.get("url") or "").strip()
    if raw_url:
        try:
            host = (urllib.parse.urlparse(raw_url).hostname or "").lower()
        except Exception:
            host = ""
        if host in SOCIAL_HOST_ALLOWLIST:
            return {"handle": handle, "url": safe_social_url(raw_url)}
    return {"handle": handle, "url": safe_x_status_url(handle, raw_url)}


def _apply_venue_external_urls(
    venue: dict,
    extra: dict | None = None,
    city: str = "sydney",
    hub_place_query: str | None = None,
    include_instagram_direct: bool = False,
    ig_handle: str | None = None,
    fallback_slug: str = "sydneyfood",
) -> dict:
    """Populate place-based Google Maps, Apple Maps, TikTok Places, and optional Instagram URLs."""
    extra_dict = extra or {}
    place_id = extra_dict.get("google_place_id") or venue.get("google_place_id")
    tt_place_url = extra_dict.get("tiktok_place_url") or venue.get("tiktok_place_url")
    tt_place_id = extra_dict.get("tiktok_place_id") or venue.get("tiktok_place_id")
    origin_q = hub_place_query or CITY_HUB_PLACE_QUERIES.get(city, ICC_SYDNEY_PLACE_QUERY)

    lat_f = float(venue["lat"])
    lng_f = float(venue["lng"])
    lat_s = f"{lat_f:.6f}"
    lng_s = f"{lng_f:.6f}"
    gmaps_url = build_google_maps_place_url(
        venue["name"],
        venue.get("address"),
        venue.get("neighborhood"),
        lat_f,
        lng_f,
        place_id,
        city=city,
    )
    urls = dict(venue.get("urls") or {})
    urls["google_maps"] = gmaps_url
    urls["google_reviews"] = gmaps_url
    urls["directions_from_here"] = build_google_maps_directions_url(
        venue["name"],
        venue.get("address"),
        venue.get("neighborhood"),
        lat_f,
        lng_f,
        place_id=place_id,
        city=city,
    )
    urls["directions_from_icc"] = build_google_maps_directions_url(
        venue["name"],
        venue.get("address"),
        venue.get("neighborhood"),
        lat_f,
        lng_f,
        origin_query=origin_q,
        place_id=place_id,
        city=city,
    )
    urls["apple_maps"] = f"https://maps.apple.com/?daddr={lat_s},{lng_s}&q={urllib.parse.quote(venue['name'])}"
    urls["tiktok_search"] = build_tiktok_place_url(
        venue["name"], venue.get("neighborhood"), city, tt_place_url, tt_place_id
    )
    if include_instagram_direct:
        ig_slug = "".join(ch for ch in venue["name"].lower().replace("&", "and") if ch.isalnum()) or fallback_slug
        urls["instagram_direct"] = (
            f"https://www.instagram.com/{urllib.parse.quote(ig_handle.lstrip('@'))}/"
            if ig_handle
            else f"https://www.instagram.com/explore/tags/{urllib.parse.quote(ig_slug)}/"
        )
    venue["urls"] = urls
    booking_url = str(venue.get("booking_url") or "").strip()
    if re.match(
        r"^https?://(?:www\.)?google\.com/maps/search/\?api=1&",
        booking_url,
    ):
        venue["booking_url"] = None
    return urls


def _sync_venue_creators_and_urls(
    venues,
    hub_lat: float = -33.8752,
    hub_lng: float = 151.1997,
    city: str = "sydney",
    enriched_venues: dict | None = None,
    hub_place_query: str | None = None,
):
    """Sanitize X/social URLs, keep citations/creators/sources synced, and build place-based URLs."""
    for v in venues:
        v["city"] = v.get("city") or city
        handles = [_sanitize_handle_entry(h) for h in (v.get("handles") or [])]
        v["handles"] = handles
        creators = list(v.get("creators") or [])
        sources = list(v.get("sources") or [])

        for c in creators:
            plat = (c.get("platform") or "").lower()
            if plat == "x":
                c["url"] = safe_x_status_url(c.get("handle", ""), c.get("url"))
            elif c.get("url"):
                c["url"] = safe_social_url(c.get("url"))

        if v.get("tier") != "hq":
            existing_non_x = {
                (c.get("handle") or "").lower()
                for c in creators
                if (c.get("platform") or "").lower() in ("instagram", "tiktok")
            }
            x_handles = [
                h
                for h in handles
                if "x.com/" in h["url"]
                or (not h["url"] and h["handle"].lower() not in existing_non_x)
            ]
            if city == "sydney":
                v["citations"] = len(handles)
            elif not v.get("citations"):
                v["citations"] = max(len(handles), len(creators))
            elif x_handles and len(handles) > 0 and len(x_handles) == len(handles):
                v["citations"] = len(handles)
            existing_x = {
                (c.get("handle") or "").lower()
                for c in creators
                if (c.get("platform") or "").lower() == "x"
            }
            for h in x_handles:
                hl = h["handle"].lower()
                if hl and hl not in existing_x:
                    creators.append({"handle": h["handle"], "platform": "x", "url": h["url"]})
                    existing_x.add(hl)
            if x_handles and "x" not in sources:
                sources.append("x")

        v["creators"] = creators
        v["sources"] = sources

        extra = (enriched_venues or {}).get(v["id"]) or {}
        _apply_venue_external_urls(
            v,
            extra,
            city=city,
            hub_place_query=hub_place_query or CITY_HUB_PLACE_QUERIES.get(city, ICC_SYDNEY_PLACE_QUERY),
        )


def normalize_master_and_export(
    master_filename,
    city,
    hub_lat,
    hub_lng,
    hub_label,
    hub_short,
    hq_title,
    csv_filename,
    geojson_filename,
    geojson_name_tpl,
    full_kml_filename,
    full_kml_name,
    full_kml_desc_tpl,
    top10_kml_filename,
    top10_kml_name,
    top10_kml_desc_tpl,
    first_layer_title,
    top10_hq_layer_title,
    top10_list_title,
    handle_fallback,
    enriched_filename: str | None = None,
    hub_place_query: str | None = None,
):
    master_path = DATA_DIR / master_filename
    master = json.loads(master_path.read_text(encoding="utf-8"))
    enr_file = enriched_filename or (
        "melbourne_enriched_media.json" if city == "melbourne" else "enriched_media_and_events.json"
    )
    enr_path = DATA_DIR / enr_file
    enriched_venues = (
        (json.loads(enr_path.read_text(encoding="utf-8")).get("venues") or {})
        if enr_path.exists()
        else {}
    )
    _sync_venue_creators_and_urls(
        master["venues"],
        hub_lat=hub_lat,
        hub_lng=hub_lng,
        city=city,
        enriched_venues=enriched_venues,
        hub_place_query=hub_place_query,
    )
    venues = recompute_tiers(master["venues"])
    master["venues"] = venues
    master_json_text = json.dumps(master, indent=2, ensure_ascii=False)
    master_path.write_text(master_json_text, encoding="utf-8", newline="\n")

    venue_count = sum(1 for v in venues if v["tier"] in ("top10", "multi", "single"))
    multi_count = sum(1 for v in venues if v["tier"] in ("top10", "multi"))
    precinct_count = sum(1 for v in venues if v["tier"] == "precinct")
    thread_count = master["thread_count"]
    synced_label = master["last_synced_label"]

    # 1. CSV (with spreadsheet formula injection neutralization)
    csv_path = ROOT / csv_filename
    with csv_path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow([
            "Name", "Tier", "Top 10 Rank", "Citations", "Category", "Neighborhood",
            "Address", "Latitude", "Longitude", f"Distance from {hub_label} (km)",
            f"Transit from {hub_label}", "Must-Order & Tips", "Cited By",
            "Google Maps Link", f"Directions from {hub_label} (Google Maps)"
        ])
        for v in venues:
            tier_label = (
                hq_title if v["tier"] == "hq"
                else f"Top 10 (#{v['rank']:02d})" if v["tier"] == "top10"
                else "Multi-Cited (2+)" if v["tier"] == "multi"
                else "Food Precinct" if v["tier"] == "precinct"
                else "Community Pick"
            )
            handles_joined = ", ".join(h["handle"] for h in v["handles"])
            w.writerow([
                neutralize_csv_cell(v["name"]),
                neutralize_csv_cell(tier_label),
                safe_csv_number(v["rank"] if v["rank"] and v["rank"] > 0 else "", allow_empty=True),
                safe_csv_number(v["citations"]),
                neutralize_csv_cell(v["category"]),
                neutralize_csv_cell(v["neighborhood"]),
                neutralize_csv_cell(v["address"]),
                safe_csv_number(v["lat"]),
                safe_csv_number(v["lng"]),
                safe_csv_number(v["dist_km"]),
                neutralize_csv_cell(v["transit_label"]),
                neutralize_csv_cell(v["tips"]),
                neutralize_csv_cell(handles_joined),
                neutralize_csv_cell(v["urls"]["google_maps"]),
                neutralize_csv_cell(v["urls"]["directions_from_icc"]),
            ])

    # 2. GeoJSON
    geojson_obj = {
        "type": "FeatureCollection",
        "name": geojson_name_tpl.format(threads=thread_count),
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [v["lng"], v["lat"]]},
                "properties": {
                    "id": v["id"], "city": city, "name": v["name"], "tier": v["tier"], "rank": v["rank"],
                    "citations": v["citations"], "category": v["category"],
                    "neighborhood": v["neighborhood"], "address": v["address"],
                    f"dist_km_from_{hub_short.lower()}": v["dist_km"],
                    f"walk_min_from_{hub_short.lower()}": v["walk_min"],
                    "transit_label": v["transit_label"], "tips": v["tips"],
                    "cited_by": [h["handle"] for h in v["handles"]],
                    "google_maps_url": v["urls"]["google_maps"],
                    f"directions_from_{hub_short.lower()}_url": v["urls"]["directions_from_icc"],
                    "apple_maps_url": v["urls"]["apple_maps"],
                },
            }
            for v in venues
        ],
    }
    (ROOT / geojson_filename).write_text(
        json.dumps(geojson_obj, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n"
    )

    # 3. KMLs (non-overlapping layers for Google My Maps)
    full_folders = [
        (first_layer_title, [v for v in venues if v["tier"] in ("hq", "top10")]),
        ("02 · Coffee, Cafes & Bakeries", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] in ("Coffee & Cafes", "Brunch & Bakeries")]),
        ("03 · Steak, Bistro & Fine Dining", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Steak & Bistro"]),
        ("04 · Asian & Chinatown", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Asian & Chinatown"]),
        ("05 · Casual, Street Food & Seafood", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] in ("Casual & Seafood",)]),
        ("06 · Desserts, Gelato & CroissantBench", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Desserts & Pastries"]),
        ("07 · Pubs & Wine Bars", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Pubs & Wine Bars"]),
        ("08 · Food Precincts & Suburbs", [v for v in venues if v["tier"] == "precinct"]),
        ("09 · Beaches & Ocean Pools", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Beaches & Ocean Pools"]),
        ("10 · Coastal Walks, Parks & Sights", [v for v in venues if v["tier"] not in ("hq", "top10") and v["category"] == "Walks & Sights"]),
    ]
    (ROOT / full_kml_filename).write_text(
        build_kml(
            full_kml_name.format(threads=thread_count),
            full_kml_desc_tpl.format(venues=venue_count, precincts=precinct_count, threads=thread_count, synced=synced_label),
            full_folders,
            hub_label=hub_label,
            handle_fallback=handle_fallback,
        ),
        encoding="utf-8",
        newline="\n",
    )

    top10_folders = [
        (top10_hq_layer_title, [v for v in venues if v["tier"] == "hq"]),
        (top10_list_title, [v for v in venues if v["tier"] == "top10"]),
    ]
    (ROOT / top10_kml_filename).write_text(
        build_kml(
            top10_kml_name,
            top10_kml_desc_tpl.format(threads=thread_count),
            top10_folders,
            hub_label=hub_label,
            handle_fallback=handle_fallback,
        ),
        encoding="utf-8",
        newline="\n",
    )
    return master, venues, venue_count, multi_count, precinct_count, thread_count, synced_label


def merge_enriched_html(
    venues,
    enriched_filename: str,
    thumbs_filename: str,
    hub_lat: float,
    hub_lng: float,
    fallback_slug: str,
    city_tag_suffix: str,
    city: str = "sydney",
    hub_place_query: str | None = None,
):
    thumbs_path = DATA_DIR / thumbs_filename
    thumbs = json.loads(thumbs_path.read_text(encoding="utf-8")) if thumbs_path.exists() else {}
    enriched_path = DATA_DIR / enriched_filename
    enriched = (
        json.loads(enriched_path.read_text(encoding="utf-8"))
        if enriched_path.exists()
        else {"venues": {}, "real_neurips_events": []}
    )
    enriched_venues = enriched.get("venues") or {}
    real_events = enriched.get("real_neurips_events") or []

    venues_for_html = []
    for v in venues:
        item = {k: val for k, val in v.items() if k != "match_terms"}
        extra = enriched_venues.get(v["id"]) or {}
        ig_handle = extra.get("instagram_handle") or item.get("instagram_handle")
        item["instagram_handle"] = ig_handle
        item["business_status"] = extra.get("business_status") or item.get("business_status") or "OPERATIONAL"
        item["last_verified_label"] = extra.get("still_open_note") or "Open · Verified Dec 2026"
        citations = int(item.get("citations") or 0)
        tt_vids = sanitize_embed_videos(extra.get("tiktok_videos") or item.get("tiktok_videos") or [], "tiktok")
        ig_reels = sanitize_embed_videos(extra.get("instagram_reels") or item.get("instagram_reels") or [], "instagram")
        item["tiktok_videos"] = tt_vids
        item["instagram_reels"] = ig_reels
        if tt_vids and "tiktok" not in (item.get("sources") or []):
            item["sources"] = list(item.get("sources") or []) + ["tiktok"]
        if ig_reels and "instagram" not in (item.get("sources") or []):
            item["sources"] = list(item.get("sources") or []) + ["instagram"]
        item["hot_30d"] = bool(
            extra["hot_30d"]
            if "hot_30d" in extra
            else (citations >= 2 or "tiktok" in (item.get("sources") or []))
        )
        item["recent_30d_mentions"] = int(extra.get("recent_30d_mentions") or citations)
        rev_out = []
        for rev in extra.get("featured_reviews") or []:
            if not isinstance(rev, dict):
                continue
            rev_copy = dict(rev)
            if rev_copy.get("url"):
                safe_rev_url = safe_http_url(rev_copy.get("url"))
                if safe_rev_url:
                    rev_copy["url"] = safe_rev_url
                else:
                    rev_copy.pop("url", None)
            rev_out.append(rev_copy)
        item["featured_reviews"] = rev_out
        editorial_refs = sanitize_editorial_refs(
            extra.get("editorial_refs") or item.get("editorial_refs") or []
        )
        if editorial_refs:
            item["editorial_refs"] = editorial_refs
            item_sources = list(item.get("sources") or [])
            if "editorial" not in item_sources:
                item_sources.append("editorial")
            if any(r["slug"] == "broadsheet" for r in editorial_refs) and "broadsheet" not in item_sources:
                item_sources.append("broadsheet")
            if (
                any(r["slug"] in ("worlds_best_burgers", "burgerdudes") for r in editorial_refs)
                and "worlds_best_burgers" not in item_sources
            ):
                item_sources.append("worlds_best_burgers")
            if any(r["kind"] in ("ranking", "hat") for r in editorial_refs) and "awards" not in item_sources:
                item_sources.append("awards")
            item["sources"] = item_sources
        else:
            item.pop("editorial_refs", None)
        yt_out = []
        for yt in extra.get("youtube_videos") or []:
            if not isinstance(yt, dict):
                continue
            yt_copy = dict(yt)
            yt_copy["url"] = safe_http_url(yt.get("url")) or ""
            yt_copy["embedUrl"] = safe_http_url(yt.get("embedUrl")) or ""
            yt_copy["thumbnailUrl"] = safe_http_url(yt.get("thumbnailUrl")) or ""
            if yt_copy["url"] and yt_copy["embedUrl"]:
                yt_out.append(yt_copy)
        item["youtube_videos"] = yt_out
        item["hours_summary"] = extra.get("hours_summary")
        item["hours_schedule"] = extra.get("hours_schedule")
        item["hours_verified"] = bool(extra.get("hours_verified", False))
        item["busy_peak"] = extra.get("busy_peak")
        item["quiet_window"] = extra.get("quiet_window")
        item["busy_bars"] = extra.get("busy_bars")
        item["dietary_tags"] = extra.get("dietary_tags") or []
        booking_mode = extra.get("booking_mode") or item.get("booking_mode")
        if booking_mode:
            item["booking_mode"] = booking_mode
        booking_note = extra.get("booking_note") if extra.get("booking_note") is not None else item.get("booking_note")
        if booking_note:
            item["booking_note"] = booking_note
        else:
            item.pop("booking_note", None)
        if booking_mode == "walk_in":
            item["booking_url"] = None
            item["booking_provider"] = None
            item.pop("booking_embed_type", None)
            item.pop("booking_embed_id", None)
            item.pop("booking_embed_url", None)
        else:
            item["booking_url"] = safe_http_url(extra.get("booking_url") or item.get("booking_url"))
            item["booking_provider"] = extra.get("booking_provider") or item.get("booking_provider")
            embed_type = extra.get("booking_embed_type") or item.get("booking_embed_type")
            embed_id = extra.get("booking_embed_id") or item.get("booking_embed_id")
            embed_url = safe_http_url(extra.get("booking_embed_url") or item.get("booking_embed_url"))
            if embed_type:
                item["booking_embed_type"] = embed_type
            if embed_id:
                item["booking_embed_id"] = embed_id
            if embed_url:
                item["booking_embed_url"] = embed_url
        for key in (
            "yelp_alias",
            "opentable_rid",
            "opentable_slug",
            "resy_slug",
            "zomato_url",
            "tripadvisor_url",
            "foursquare_id",
        ):
            val = extra.get(key) if extra.get(key) is not None else item.get(key)
            if val is not None:
                item[key] = val
        raw_integ = extra.get("integrations") if extra.get("integrations") is not None else item.get("integrations")
        item.pop("integrations", None)
        clean_integ = sanitize_integrations(raw_integ)
        if clean_integ:
            item["integrations"] = clean_integ
        if isinstance(item.get("deal"), dict):
            deal_copy = dict(item["deal"])
            if deal_copy.get("url"):
                deal_copy["url"] = safe_http_url(deal_copy.get("url")) or ""
            if isinstance(deal_copy.get("platform_urls"), dict):
                clean_plat_urls = {}
                for plat_k, plat_u in deal_copy["platform_urls"].items():
                    safe_pu = safe_http_url(plat_u)
                    if safe_pu:
                        clean_plat_urls[plat_k] = safe_pu
                deal_copy["platform_urls"] = clean_plat_urls
            item["deal"] = deal_copy
        item["photo_b64"] = thumbs.get(v["id"])

        _apply_venue_external_urls(
            item,
            extra,
            city=city,
            hub_place_query=hub_place_query or CITY_HUB_PLACE_QUERIES.get(city, ICC_SYDNEY_PLACE_QUERY),
            include_instagram_direct=True,
            ig_handle=ig_handle,
            fallback_slug=fallback_slug,
        )
        item["urls"].update(build_platform_urls(item, city=city))
        venues_for_html.append(item)

    return venues_for_html, real_events


def _attach_route_urls(trails_list, by_id):
    valid = []
    for tr in trails_list:
        stop_objs = [by_id[sid] for sid in tr["stops"] if sid in by_id]
        if len(stop_objs) < 2:
            continue
        city = tr.get("city") or "sydney"
        origin_q = build_google_maps_place_query(
            stop_objs[0]["name"], stop_objs[0].get("address"), stop_objs[0].get("neighborhood"), city=city
        )
        dest_q = build_google_maps_place_query(
            stop_objs[-1]["name"], stop_objs[-1].get("address"), stop_objs[-1].get("neighborhood"), city=city
        )
        origin = urllib.parse.quote(origin_q, safe="")
        dest = urllib.parse.quote(dest_q, safe="")
        wps = "|".join(
            build_google_maps_place_query(s["name"], s.get("address"), s.get("neighborhood"), city=city)
            for s in stop_objs[1:-1]
        )
        tr["stops"] = [s["id"] for s in stop_objs]
        tr["google_route_url"] = (
            f"https://www.google.com/maps/dir/?api=1&origin={origin}&destination={dest}"
            + (f"&waypoints={urllib.parse.quote(wps, safe='')}" if wps else "")
            + f"&travelmode={tr['mode']}"
        )
        valid.append(tr)
    return valid


def build():
    # 1. Sydney master + CSV / GeoJSON / KML exports + enriched HTML payload
    _, venues, venue_count, multi_count, precinct_count, thread_count, synced_label = normalize_master_and_export(
        master_filename="venues_master.json",
        city="sydney",
        hub_lat=-33.8752,
        hub_lng=151.1997,
        hub_label="ICC Sydney",
        hub_short="ICC",
        hq_title="Conference HQ",
        csv_filename="neurips_2026_sydney_food.csv",
        geojson_filename="neurips_2026_sydney_food.geojson",
        geojson_name_tpl="NeurIPS 2026 Sydney Food Recommendations ({threads} X Threads)",
        full_kml_filename="neurips_2026_sydney_food_google_mymaps.kml",
        full_kml_name="NeurIPS 2026 Sydney Food Guide ({threads} X Threads)",
        full_kml_desc_tpl="All {venues} physical Sydney food spots + {precincts} food precincts + ICC Sydney HQ sourced from {threads} audited NeurIPS 2026 X threads (synced {synced}).",
        top10_kml_filename="neurips_2026_sydney_food_top10.kml",
        top10_kml_name="NeurIPS 2026 Sydney Top 10 Food Consensus",
        top10_kml_desc_tpl="ICC Sydney + Top 10 most-cited Sydney food recommendations from {threads} audited NeurIPS 2026 X threads.",
        first_layer_title="01 · ICC Sydney & Top 10 Consensus",
        top10_hq_layer_title="Conference HQ (ICC Sydney)",
        top10_list_title="Top 10 Consensus Food Spots",
        handle_fallback="Conference HQ",
        enriched_filename="enriched_media_and_events.json",
        hub_place_query=CITY_HUB_PLACE_QUERIES["sydney"],
    )

    by_id = {v["id"]: v for v in venues}
    cname_to_id = {v["canonical_name"]: v["id"] for v in venues}
    trails = _attach_route_urls(
        [
            {
                "id": "icc-quick-walk",
                "city": "sydney",
                "name": "ICC Quick Walk",
                "subtitle": "Skip Darling Harbour tourist traps in 15 min total walking",
                "mode": "walking",
                "stops": [
                    cname_to_id.get("ICC Sydney", ""),
                    cname_to_id.get("Edition Roasters", ""),
                    cname_to_id.get("Marrickville Pork Roll", ""),
                    cname_to_id.get("Ho Jiak", ""),
                    cname_to_id.get("Bornga", ""),
                ],
            },
            {
                "id": "surry-hills-coffee",
                "city": "sydney",
                "name": "Surry Hills Coffee",
                "subtitle": "Sydney's highest-cited specialty roasteries & rooftop bakery",
                "mode": "walking",
                "stops": [
                    cname_to_id.get("Single O", ""),
                    cname_to_id.get("Paramount Coffee Project / Paramount House (PCP & A.P House)", ""),
                    cname_to_id.get("Reuben Hills", ""),
                    cname_to_id.get("Artificer", ""),
                ],
            },
            {
                "id": "croissantbench-v1",
                "city": "sydney",
                "name": "CroissantBench v1",
                "subtitle": "@pennepastaa's viral CBD to Darlinghurst pastry run",
                "mode": "walking",
                "stops": [
                    cname_to_id.get("Banksia Bakehouse", ""),
                    cname_to_id.get("Lune Croissanterie", ""),
                    cname_to_id.get("Loulou Boulangerie", ""),
                    cname_to_id.get("Shadow Baking", ""),
                ],
            },
            {
                "id": "cbd-steak-jazz",
                "city": "sydney",
                "name": "CBD Steak & Jazz",
                "subtitle": "Subterranean steakhouses, dim sum & late-night dive bar",
                "mode": "walking",
                "stops": [
                    cname_to_id.get("The Gidley", ""),
                    cname_to_id.get("Bistecca", ""),
                    cname_to_id.get("Mr Wong", ""),
                    cname_to_id.get("Restaurant Hubert", ""),
                    cname_to_id.get("Ramblin Rascal Tavern", ""),
                ],
            },
            {
                "id": "bondi-to-coogee-swims",
                "city": "sydney",
                "name": "Bondi to Coogee Walk & Ocean Pools",
                "subtitle": "@slugell's iconic 6 km clifftop walk & ocean swim stops",
                "mode": "walking",
                "stops": [
                    "bondi-icebergs-pool",
                    "tamarama-beach",
                    "bronte-baths",
                    "gordons-bay",
                    "clovelly-beach",
                    "wylies-baths",
                ],
            },
            {
                "id": "harbour-secret-beaches",
                "city": "sydney",
                "name": "Harbour Secret Beaches & Foreshore Walk",
                "subtitle": "@slugell's ungatekept Vaucluse harbour coves & picnic trail",
                "mode": "walking",
                "stops": [
                    "hermitage-foreshore-walk",
                    "queens-beach-vaucluse",
                    "milk-beach",
                    "shark-beach-nielsen-park",
                    "parsley-bay-beach",
                    "camp-cove-beach",
                ],
            },
        ],
        by_id,
    )

    venues_for_html, real_events = merge_enriched_html(
        venues,
        "enriched_media_and_events.json",
        "thumbnails.json",
        hub_lat=-33.8752,
        hub_lng=151.1997,
        fallback_slug="sydneyfood",
        city_tag_suffix="sydney",
        city="sydney",
        hub_place_query=CITY_HUB_PLACE_QUERIES["sydney"],
    )

    # 2. Melbourne master + CSV / GeoJSON / KML exports + enriched HTML payload
    _, melb_venues, melb_venue_count, melb_multi_count, melb_precinct_count, _, _ = normalize_master_and_export(
        master_filename="melbourne_venues_master.json",
        city="melbourne",
        hub_lat=-37.8183,
        hub_lng=144.9671,
        hub_label="Flinders St",
        hub_short="CBD",
        hq_title="Melbourne CBD Hub",
        csv_filename="melbourne_food_atlas.csv",
        geojson_filename="melbourne_food_atlas.geojson",
        geojson_name_tpl="wheresgood.food Melbourne Atlas ({threads} Creator Lists)",
        full_kml_filename="melbourne_food_atlas_google_mymaps.kml",
        full_kml_name="wheresgood.food Melbourne Food Atlas",
        full_kml_desc_tpl="All {venues} physical Melbourne food spots + {precincts} food precincts + Flinders St CBD Hub (synced {synced}).",
        top10_kml_filename="melbourne_food_atlas_top10.kml",
        top10_kml_name="wheresgood.food Melbourne Top 10 Consensus",
        top10_kml_desc_tpl="Flinders St CBD Hub + Top 10 most-cited Melbourne food recommendations ({threads} social sources).",
        first_layer_title="01 · Flinders St CBD & Top 10 Consensus",
        top10_hq_layer_title="Melbourne CBD Hub (Flinders St)",
        top10_list_title="Melbourne Top 10 Consensus Spots",
        handle_fallback="Melbourne Hub",
        enriched_filename="melbourne_enriched_media.json",
        hub_place_query=CITY_HUB_PLACE_QUERIES["melbourne"],
    )
    melb_venues_html, melb_events = merge_enriched_html(
        melb_venues,
        "melbourne_enriched_media.json",
        "melbourne_thumbnails.json",
        hub_lat=-37.8183,
        hub_lng=144.9671,
        fallback_slug="melbournefood",
        city_tag_suffix="melbourne",
        city="melbourne",
        hub_place_query=CITY_HUB_PLACE_QUERIES["melbourne"],
    )
    melb_by_id = {v["id"]: v for v in melb_venues}
    melb_physical = [v for v in melb_venues if v["tier"] in ("top10", "multi", "single")]
    melb_trails = _attach_route_urls(
        [
            {
                "id": "melb-cbd-laneways",
                "city": "melbourne",
                "name": "Melbourne CBD & Flinders Lane Walk",
                "subtitle": "Laneway coffee, Chinatown dumplings & iconic Flinders Lane plates",
                "mode": "walking",
                "stops": [v["id"] for v in melb_physical if "cbd" in v.get("neighborhood", "").lower()][:4],
            },
            {
                "id": "melb-fitzroy-run",
                "city": "melbourne",
                "name": "Fitzroy & Collingwood Coffee + Pastry",
                "subtitle": "Gertrude St & Smith St bakeries, roasters & wine rooms",
                "mode": "walking",
                "stops": [v["id"] for v in melb_physical if any(sub in v.get("neighborhood", "").lower() for sub in ("fitzroy", "collingwood"))][:4],
            },
            {
                "id": "melb-top-consensus",
                "city": "melbourne",
                "name": "Melbourne Consensus Top 5",
                "subtitle": "Highest-cited creator & local favourite picks across the inner north & CBD",
                "mode": "walking",
                "stops": [v["id"] for v in melb_physical[:5]],
            },
        ],
        melb_by_id,
    )

    creator_avatars_path = DATA_DIR / "creator_avatars.json"
    creator_avatars = (
        json.loads(creator_avatars_path.read_text(encoding="utf-8"))
        if creator_avatars_path.exists()
        else {"instagram": {}, "tiktok": {}}
    )

    tpl = (SCRIPTS_DIR / "atlas_template.html").read_text(encoding="utf-8")
    kicker = f"NEURIPS 2026 SYDNEY · N = {thread_count} X THREADS · {venue_count} VENUES · OPEN-CHECKED {synced_label.upper()}"
    rendered = render_template_single_pass(
        tpl,
        {
            "__KICKER_TEXT__": html.escape(kicker),
            "__SYNCED_LABEL__": html.escape(synced_label),
            "__VENUE_COUNT__": str(venue_count),
            "__MULTI_COUNT__": str(multi_count),
            "__TOTAL_PINS__": str(len(venues)),
            "__MELBOURNE_VENUE_COUNT__": str(melb_venue_count),
            "__MELBOURNE_MULTI_COUNT__": str(melb_multi_count),
            "__MELBOURNE_TOTAL_PINS__": str(len(melb_venues)),
            "__VENUES_JSON__": safe_inline_json(venues_for_html),
            "__MELBOURNE_VENUES_JSON__": safe_inline_json(melb_venues_html),
            "__TRAILS_JSON__": safe_inline_json(trails),
            "__MELBOURNE_TRAILS_JSON__": safe_inline_json(melb_trails),
            "__EVENTS_JSON__": safe_inline_json(real_events),
            "__MELBOURNE_EVENTS_JSON__": safe_inline_json(melb_events),
            "__CREATOR_AVATARS_JSON__": safe_inline_json(creator_avatars),
        },
    )
    (ROOT / "index.html").write_text(rendered, encoding="utf-8", newline="\n")

    FULLSTACK_DATA_DIR.mkdir(parents=True, exist_ok=True)
    for fname in (
        "venues_master.json",
        "enriched_media_and_events.json",
        "thumbnails.json",
        "melbourne_venues_master.json",
        "melbourne_enriched_media.json",
        "melbourne_thumbnails.json",
        "creator_avatars.json",
    ):
        src = DATA_DIR / fname
        if src.exists():
            shutil.copy2(src, FULLSTACK_DATA_DIR / fname)

    print(
        f"Built site: Sydney {len(venues)} pins ({venue_count} venues, {precinct_count} precincts), {len(real_events)} events; "
        f"Melbourne {len(melb_venues)} pins ({melb_venue_count} venues, {melb_precinct_count} precincts); "
        f"synced 6 JSONs to fullstack/data, date {synced_label}"
    )


if __name__ == "__main__":
    build()
