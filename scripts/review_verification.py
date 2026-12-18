"""Verify public discovery entries using attributable, branch-specific evidence."""
from datetime import datetime, timezone
from http.client import HTTPException
import json
import re
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

if __package__:
    from . import sync_from_social as social
    from .review_social_search import post
else:
    import sync_from_social as social
    from review_social_search import post

OUTLETS = {
    "broadsheet.com.au", "theurbanlist.com", "sitchu.com.au", "concreteplayground.com",
    "timeout.com", "smh.com.au", "theage.com.au", "secretsydney.com", "secretmelbourne.com",
    "gourmettraveller.com.au", "goodfood.com.au", "australiantraveller.com"
}
BLOCK = re.compile(r"\b(?:closed?|closure|closing|relocating|sponsored|gifted|advertisement|"
                   r"permanently|shuts?|former|discontinued|coming soon|will open)\b|#ad\b", re.I)


def _norm(value):
    return re.sub(r"[\W_]+", " ", (value or "").casefold()).strip()


def _contains(text, value):
    return bool(_norm(value)) and " " + _norm(value) + " " in " " + _norm(text) + " "


def _host(url):
    if not isinstance(url, str) or len(url) > 1024 or re.search(r"[\s\\]", url):
        return ""
    try:
        parsed = urlsplit(url)
        host = parsed.hostname or ""
    except ValueError:
        return ""
    if parsed.scheme != "https" or parsed.netloc.lower() != host or not re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", host):
        return ""
    return host.removeprefix("www.")


def _family(host):
    # Shared publisher groups and Google News redirects must not count twice.
    if host in {"smh.com.au", "theage.com.au", "goodfood.com.au"}:
        return "nine"
    if host in {"secretsydney.com", "secretmelbourne.com"}:
        return "secretmedia"
    return host.split(".")[0].removeprefix("the")


def _iso(raw):
    if not isinstance(raw, str) or not re.match(r"^20\d\d-\d\d-\d\d(?:$|T)", raw):
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if not dt.tzinfo:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat() if dt <= datetime.now(timezone.utc) else None
    except ValueError:
        return None


def _published(fields):
    # Never use crawl time, modified time, ID-derived dates, or relative search dates.
    for key in ("article:published_time", "datePublished", "publishedTime", "publishedAt", "publishDate"):
        value = _iso(fields.get(key))
        if value:
            return value
    return None


def _call(route, payload):
    request = Request("https://api.firecrawl.dev/v2/" + route, data=json.dumps(payload).encode(),
                      headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=12) as response:
        result = json.loads(response.read(1_000_000))
    if not isinstance(result, dict) or not result.get("success") or not isinstance(result.get("data"), dict):
        raise ValueError("No provider response")
    return result["data"]


def _catalog():
    result = {}
    for city, data in social.load_city_datasets().items():
        for venue in data["master"]["venues"]:
            if venue.get("tier") in ("hq", "precinct"):
                continue
            extra = data["enriched"]["venues"].get(venue["id"], {})
            result[city + ":" + venue["id"]] = {
                **venue, "instagram_handle": extra.get("instagram_handle") or venue.get("instagram_handle"),
                "editorial_refs": extra.get("editorial_refs") or [],
            }
    return result


def _target(row, catalog):
    ids = row.get("candidates", [])
    if ids:
        if len(ids) != 1 or not ids[0].startswith(row.get("city", "") + ":"):
            return None
        return catalog.get(ids[0])
    hints = row.get("venueHints") or (row.get("extraction") or {}).get("venueHints", [])
    if len(hints) != 1:
        return None
    place = row.get("place") or {}
    if place and _norm(place.get("name")) != _norm(hints[0]):
        return None
    return place or {"name": hints[0]}


def _publisher(row):
    host = _host(row["url"])
    if host != "news.google.com":
        return _family(host)
    author = _norm(row.get("author")).replace(" ", "")
    if author in {"theage", "theagecomau", "smhcomau", "goodfood", "thesydneymorningherald"}:
        return "nine"
    if author.startswith("secret"):
        return "secretmedia"
    if author.startswith("broadsheet"):
        return "broadsheet"
    if "urbanlist" in author:
        return "urbanlist"
    if author.startswith("timeout"):
        return "timeout"
    return author.removeprefix("the")


def _collect(row, target, hits):
    name = target["name"]
    suburb = target.get("neighborhood") or row["city"]
    street = (target.get("address") or "").split(",")[0]
    handle = (target.get("instagram_handle") or "").lower().lstrip("@")
    booking = _host(target.get("booking_url"))
    label = "".join(_norm(name).split())
    seen = {_publisher(row), _family(_host(row.get("parentUrl")))}
    original = _norm(row.get("note", "")).split()
    headlines = {" ".join(original[:10])} if len(original) >= 10 else set()
    snippets = set()
    found = {}
    for hit in hits:
        if not isinstance(hit, dict):
            continue
        url = hit.get("url")
        host = _host(url)
        if not host or _family(host) in seen:
            continue
        title = hit.get("title") or ""
        description = hit.get("description") or ""
        if not isinstance(title, str) or not isinstance(description, str):
            continue
        quote = " ".join((title + " " + description).split())[:350]
        headline = " ".join(_norm(title).split()[:10])
        body = " ".join(_norm(description).split()[:12])
        if (_contains(quote, name) and _contains(quote, suburb)
                and re.search(r"\b(permanently closed|closed permanently|has closed|shut down|relocated)\b", quote, re.I)):
            found.setdefault("closure", {"url": url, "kind": "closure", "quote": quote})
            continue
        if BLOCK.search(quote) or not _contains(quote, name) or not _contains(quote, suburb):
            continue
        if headline and (headline in headlines or (len(headline) >= 25 and _contains(row.get("note"), headline))):
            continue
        if body and body in snippets:
            continue
        exact_address = bool(re.search(r"\d", street) and _contains(quote, street))
        # Domain name alone is not sufficient to establish ownership.
        direct = bool(host == booking and host not in {
            "sevenrooms.com", "opentable.com.au", "opentable.com", "resy.com", "thefork.com.au",
            "eatclub.com.au", "firsttable.com.au", "nowbookit.com", "bookings.nowbookit.com", "quandoo.com.au", "thefork.com"
        })
        official = direct or (exact_address and len(label) >= 6 and
                              host in {label + suffix for suffix in (".com.au", ".com", ".au")})
        path = urlsplit(url).path.strip("/").casefold()
        social_match = bool(handle and host == "instagram.com" and path == handle)
        independent = host in OUTLETS and _publisher(row) and _family(host) != _publisher(row)
        if not (official or social_match or independent):
            continue
        seen.add(_family(host))
        if headline:
            headlines.add(headline)
        if body:
            snippets.add(body)
        base = {"url": url, "quote": quote}
        kind = "official" if official else "social" if social_match else "independent"
        found.setdefault(kind, {"kind": kind, **base})
        if exact_address:
            found.setdefault("address", {"kind": "address", **base})
        published = _published(hit)
        if published and re.search(r"\b(?:open daily|now open|open for|serving|accepting bookings|open seven days)\b", quote, re.I):
            found.setdefault("operating", {"kind": "operating", **base, "asOf": published})
    return list(found.values())


def verify(entries, budget):
    """Mutate public rows. Budget is a total API-request cap, independent of entry count."""
    catalog = _catalog()
    stats = dict(calls=0, dated=0, supported=0, errors=0)
    limit = min(max(0, budget), 20)
    cache = {}

    def request(route, payload):
        key = (route, json.dumps(payload))
        if key not in cache:
            if stats["errors"] or stats["calls"] >= limit:
                return {}
            stats["calls"] += 1
            try:
                cache[key] = _call(route, payload)
            except (OSError, HTTPException, TypeError, ValueError):
                stats["errors"] += 1
                return {}
        return cache[key]

    for row in entries:
        row["evidence"] = []
        if row.get("disclosure_signal") or row.get("city") not in ("sydney", "melbourne"):
            continue
        if not row.get("publishedAt"):
            for platform in ("instagram", "tiktok"):
                source = post(platform, row.get("url", ""))
                if not source:
                    continue
                data = request("scrape", {"url": source[0], "formats": ["markdown"]})
                meta = data.get("metadata") or {}
                if not isinstance(meta, dict):
                    continue
                canonical = meta.get("sourceURL") or meta.get("url") or source[0]
                resolved = post(platform, canonical)
                published = _published(meta)
                if not published and platform == "tiktok" and isinstance(data.get("markdown"), str):
                    # Firecrawl TikTok provider header, not a date mentioned in the caption.
                    signature = r"^\*\*" + re.escape(source[1]) + r"\*\*[^\n]{0,100}?\u00b7 (\d{4}-\d{2}-\d{2}) \u00b7 "
                    match = re.search(signature, data["markdown"][:1500], re.M)
                    published = _iso(match[1]) if match else None
                if resolved and resolved[0] == source[0] and published:
                    row["publishedAt"] = published
                    stats["dated"] += 1
                break
        target = _target(row, catalog)
        if not target:
            continue
        name = target.get("name", "")
        note = row.get("note", "")
        if (not isinstance(name, str) or not 4 <= len(name) <= 90 or not _contains(note, name)
                or BLOCK.search(note) or re.search(r"[\n\r\"<>:]", name)):
            continue
        area = target.get("neighborhood") or row["city"]
        query = f'"{name}" "{area}" restaurant'
        response = request("search", {"query": query, "limit": 10})
        hits = response.get("web")
        hits = hits[:10] if isinstance(hits, list) else []
        # Previously indexed articles are usable if their actual text supports the branch.
        for ref in target.get("editorial_refs", []):
            hits.append({"url": ref.get("url"), "title": ref.get("title"), "description": ref.get("quote")})
        row["evidence"] = _collect(row, target, hits)
        stats["supported"] += bool(row["evidence"])
    return stats
