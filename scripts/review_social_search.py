"""Find public food posts using anonymous web search, without account tokens."""
from collections import defaultdict
from datetime import date
import json
import re
from urllib.parse import urlsplit
from urllib.request import Request

HANDLE = r"[a-zA-Z0-9_.]{1,30}"
TIKTOK = re.compile(rf"/@({HANDLE})/(video|photo)/(\d{{10,24}})/?")
INSTAGRAM = re.compile(rf"/(?:({HANDLE})/)?(reel|p|tv)/([a-zA-Z0-9_-]{{5,20}})/?")
TOPICS = ("restaurant review", "best cheap eats", "new cafe", "foodie must try",
          "noodles restaurant", "bakery review", "brunch cafe")


def post(platform, raw):
    """Restrict search output to canonical public post URLs, never arbitrary result URLs."""
    try:
        url = urlsplit(raw)
    except (TypeError, ValueError):
        return None
    if url.scheme != "https" or url.netloc.lower() not in {platform + ".com", "www." + platform + ".com"}:
        return None
    pattern = TIKTOK if platform == "tiktok" else INSTAGRAM
    match = pattern.fullmatch(url.path)
    if not match:
        return None
    name, kind, code = match.groups()
    handle = "@" + name if name else ""
    base = "https://www." + platform + ".com/"
    if platform == "tiktok":
        base += handle + "/"
    return base + kind + "/" + code, handle


def byline(content):
    """Only credit the Instagram byline, never a restaurant tagged in the caption."""
    match = re.match(rf"^# (?:Post|Reel|Video) by [^\n]*?\(@({HANDLE})\)\s*$",
                     content.split("\n", 1)[0], re.I)
    return "@" + match[1] if match else ""


def search(scope, read, food, errors):
    cities = ("sydney", "melbourne") if scope == "all" else (scope,)
    topic = TOPICS[date.today().weekday()]
    seen = set()
    for city in cities:
        for platform, site in (("instagram", "instagram.com/reel"), ("tiktok", "tiktok.com")):
            query = f"site:{site} {city} food {topic}"
            payload = json.dumps({"query": query, "limit": 10}).encode()
            req = Request("https://api.firecrawl.dev/v2/search", data=payload,
                          headers={"Content-Type": "application/json"})
            try:
                result = json.loads(read(req))
                if not isinstance(result, dict) or not result.get("success") or not isinstance(result.get("data"), dict):
                    raise ValueError("anonymous search unavailable")
                hits = result["data"].get("web", [])
                if not isinstance(hits, list):
                    raise ValueError("invalid search results")
            except (ValueError, OSError) as exc:
                errors[f"{city} {platform} search"] = str(exc)
                return
            for item in hits[:10]:
                if not isinstance(item, dict) or not isinstance(item.get("url"), str):
                    continue
                parsed = post(platform, item["url"])
                if not parsed or parsed[0] in seen:
                    continue
                note = " ".join(str(item.get(k) or "") for k in ("title", "description")).strip()[:1500]
                if not food.search(note) or city not in note.lower():
                    continue
                seen.add(parsed[0])
                yield {"url": parsed[0], "handle": parsed[1], "note": note, "city": city,
                       "discovery": "public_search"}


def creator_index(queue):
    """Only publish explicit bylines and canonical post handles from indexed public results."""
    creators = defaultdict(list)
    for row in queue.values():
        if row.get("discovery") != "public_search":
            continue
        for platform in ("instagram", "tiktok"):
            parsed = post(platform, row["url"])
            if not parsed:
                continue
            url, handle = parsed
            if not handle and row.get("source") == "firecrawl":
                handle = byline(row["content"])
            if handle:
                creators[platform + ":" + handle.lower()].append(url)
    return dict(sorted(creators.items()))
