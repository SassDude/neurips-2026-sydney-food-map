"""Bounded, anonymous editorial discovery. Keep short, attributed section evidence only."""
from datetime import date
from hashlib import sha256
from html import unescape
import json
import re
from urllib.parse import urlsplit
from urllib.request import Request

if __package__:
    from . import review_lab as lab
    from .review_extract import DISCLOSURE, extract
else:
    import review_lab as lab
    from review_extract import DISCLOSURE, extract

PUBLISHERS = {
    "broadsheet": "broadsheet.com.au", "urban list": "theurbanlist.com",
    "the urban list": "theurbanlist.com", "concrete playground": "concreteplayground.com",
    "secret sydney": "secretsydney.com", "secret melbourne": "secretmelbourne.com",
    "the age": "theage.com.au", "smh.com.au": "smh.com.au",
    "the sydney morning herald": "smh.com.au", "time out": "timeout.com",
    "sitchu": "sitchu.com.au", "sitchu australia": "sitchu.com.au",
    "good food": "goodfood.com.au", "gourmet traveller": "gourmettraveller.com.au",
    "australian traveller": "australiantraveller.com"
}
GUIDE = re.compile(r"\b(best|guide|where to|favourites?|restaurants|cafes|bakeries|top \d+)\b", re.I)
NAV = re.compile(r"^(read (more|next)|related|also read|more like|you may|you might|subscribe|"
                 r"sign up|recommended for you|more from|advertisement|other stories)\b", re.I)
ADDRESS = re.compile(r"\b\d+[a-z]?\b.{1,60}\b(?:street|st|rd|road|avenue|ave|lane|ln|parade|place|drive|highway)\b", re.I)
HEADING = re.compile(r"^#{2,5}\s+(.+?)\s*$")
FOOD = re.compile(r"\b(?:menu|serves?|dish|dishes|kitchen|order|chef|panini|diner|dinner|sandwich|lunch|steak|pasta)\b", re.I)


def _public_url(raw, expected=""):
    if not isinstance(raw, str) or len(raw) > 2048 or re.search(r"[\s\\\x00-\x1f]", raw):
        return ""
    try:
        url = urlsplit(raw)
        domain = url.netloc.lower().removeprefix("www.")
    except ValueError:
        return ""
    if (url.scheme != "https" or domain not in PUBLISHERS.values() or (expected and domain != expected)
            or url.path in ("", "/") or url.path.startswith("//")):
        return ""
    return "https://" + url.netloc.lower() + url.path.rstrip("/")


def _call(method, payload):
    req = Request("https://api.firecrawl.dev/v2/" + method, data=json.dumps(payload).encode(),
                  headers={"Content-Type": "application/json"})
    response = json.loads(lab.read_url(req))
    if not isinstance(response, dict) or not response.get("success") or not isinstance(response.get("data"), dict):
        raise ValueError("anonymous extraction unavailable")
    return response["data"]


def _find(entry, domain):
    title = entry["note"].splitlines()[0].rsplit(" - ", 1)[0][:160]
    words = set(re.findall(r"\w+", title.lower()))
    if len(words) < 3:
        return ""
    hits = _call("search", {"query": f"site:{domain} {title}", "limit": 5}).get("web")
    for hit in hits[:5] if isinstance(hits, list) else []:
        if not isinstance(hit, dict):
            continue
        target = _public_url(hit.get("url"), domain)
        found = set(re.findall(r"\w+", str(hit.get("title", "")).lower()))
        if target and len(words & found) >= 0.8 * len(words):
            return target
    return ""


def _plain(raw):
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", raw)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    return " ".join(unescape(text).replace("**", "").split())


def _sections(markdown):
    """Require a named heading, food context and a branch cue in the same block."""
    heading, body = "", []
    for line in [*markdown.splitlines(), "## Related"]:
        match = HEADING.match(line)
        text = _plain(match[1] if match else line)
        if not text:
            continue
        if not match or ADDRESS.search(text) or (
                heading and not body and re.fullmatch(r"[A-Z][\w'-]*(?: [A-Z][\w'-]*){0,3}", text)
                and line.startswith("###") and not NAV.search(text)):
            if heading and len(body) < 8:
                body.append(text)
            continue
        if heading and body:
            name = re.split(r", | \| | – | — | - ", heading)[0]
            excerpt = " ".join([heading, *body])[:600]
            has_location = name != heading or ADDRESS.search(excerpt) or re.search(r"\bin [A-Z][\w'-]+", excerpt)
            if (has_location and 3 <= len(name) <= 80 and len(name.split()) <= 8 and
                    not GUIDE.search(name) and not re.search(r"[?!:]|^(?:image|what|how|why|our)\b", name, re.I)
                    and (lab.FOOD.search(excerpt) or FOOD.search(excerpt))):
                yield name, excerpt
        if NAV.search(text):
            break
        heading = re.sub(r"^\d+[.)]\s*", "", text)
        body = []


def _single(entry, text):
    """A single-venue article must repeat the lead name alongside a branch address."""
    note = entry["note"].splitlines()[0].rsplit(" - ", 1)[0]
    if GUIDE.search(note):
        return
    hints = extract(note)["venueHints"]
    if len(hints) != 1:
        return
    name = hints[0]
    body = _plain(text[:12000])
    address = ADDRESS.search(body)
    if address and name in body and (lab.FOOD.search(body) or FOOD.search(body)):
        start = max(0, address.start() - 100)
        yield name, note[:240] + "\n" + body[start:address.end() + 160]


def enrich_articles(entries, budget):
    """Return child leads. Budget counts both searches and scrapes, with no paid fallback."""
    remaining = max(0, min(int(budget), 12))
    if not remaining:
        return []
    children, visited, seen = [], set(), set()
    datasets = lab.social.load_city_datasets()
    # Rotate guides daily so a small budget doesn't always fetch the first article.
    def priority(entry):
        seed = date.today().isoformat() + entry.get("url", "")
        return not GUIDE.search(entry.get("note", "")), sha256(seed.encode()).digest()

    for entry in sorted(entries, key=priority):
        if not remaining or len(children) >= 100:
            break
        parent, city = entry.get("url", ""), entry.get("city", "")
        if (entry.get("parentUrl") or city not in ("sydney", "melbourne") or
                not entry.get("note", "").strip() or not entry.get("author", "").strip()):
            continue
        article = _public_url(parent)
        try:
            if parent.startswith("https://news.google.com/rss/articles/"):
                domain = PUBLISHERS.get(entry["author"].strip().lower())
                if not domain or remaining < 2:
                    continue
                remaining -= 1
                article = _find(entry, domain)
            if not article or article in visited:
                continue
            visited.add(article)
            remaining -= 1
            data = _call("scrape", {"url": article, "onlyMainContent": True, "formats": ["markdown"]})
        except (OSError, ValueError) as exc:
            print("Article enrichment stopped:", type(exc).__name__, getattr(exc, "code", ""))
            break
        meta = data.get("metadata") or {}
        if not isinstance(meta, dict) or not isinstance(data.get("markdown"), str):
            continue
        domain = urlsplit(article).hostname.removeprefix("www.")
        final = _public_url(meta.get("url", article), domain)
        if not final or meta.get("statusCode", 200) != 200:
            continue
        text = data["markdown"][:180000]
        other = "melbourne" if city == "sydney" else "sydney"
        if other in final.lower() and city not in final.lower():
            continue
        paid = bool(entry.get("disclosure_signal") or DISCLOSURE.search(text))
        for name, excerpt in list(_sections(text)) or _single(entry, text):
            address = ADDRESS.search(excerpt)
            identifier = name + (" " + address[0] if address else "")
            section = sha256(identifier.casefold().encode()).hexdigest()[:16]
            if (final, section) in seen:
                continue
            seen.add((final, section))
            signals = extract(excerpt)
            signals["venueHints"] = [name]
            matches = list(lab.candidates(excerpt, datasets, city))
            children.append(dict(url=final, parentUrl=parent, section=section, note=excerpt,
                                 content="", city=city, author=entry["author"],
                                 publishedAt=entry.get("publishedAt", ""), source="firecrawl",
                                 extraction=signals, candidates=matches, disclosure_signal=paid,
                                 status="candidate" if len(matches) == 1 else "ambiguous" if matches else "unmatched"))
            if len(children) >= 100:
                break
    return children
