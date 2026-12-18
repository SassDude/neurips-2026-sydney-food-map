"""Free-only review staging. Never publishes or reads paid API credentials."""
import argparse
from collections import Counter, defaultdict
from email.utils import parsedate_to_datetime
from functools import lru_cache
import json
from pathlib import Path
import re
import urllib.request
from urllib.parse import urlsplit, parse_qs, urlencode
import xml.etree.ElementTree as ET

if __package__:
    from . import sync_from_social as social
    from .review_extract import extract
    from . import review_social_search as indexed
else:
    import sync_from_social as social
    from review_extract import extract
    import review_social_search as indexed

LAB = social.DATA_DIR / "review_lab"
OUTLETS = {"secretsydney.com", "secretmelbourne.com", "concreteplayground.com",
           "sitchu.com.au", "www.smh.com.au", "www.theage.com.au",
           "www.broadsheet.com.au", "www.timeout.com"}
FOOD = re.compile(
    r"restaurant|bakery|dining|café|cafe|food|ramen|pizza|burger|brunch|eatery|coffee|menu|dumpling|sushi"
    r"|美食|餐厅|餐廳|探店|グルメ|レストラン|맛집|식당|quán ăn", re.I
)
FORMATS = {"tiktok_videos": "caption", "instagram_reels": "caption",
           "youtube_videos": "title", "editorial_refs": "title"}


def identity(url):
    try:
        u = urlsplit(url)
        if u.scheme != "https" or not u.hostname or u.netloc.lower() != u.hostname:
            return None
    except ValueError:
        return None
    platform = social.detect_platform(url)
    if platform == "tiktok":
        m = re.fullmatch(r"/@[-.\w]+/(?:video|photo)/(\d{10,24})/?", u.path)
        if m:
            return "tiktok:" + m[1]
    if platform == "instagram":
        code = social.extract_instagram_shortcode(u.path) if re.fullmatch(r"/(?:reel|p|tv)/[A-Za-z0-9_-]{5,20}/?", u.path) else None
        return "instagram:" + code if code else None
    if platform == "x":
        m = re.search(r"/status/(\d+)", u.path)
        return "x:" + m[1] if m else None
    if u.hostname in {"youtube.com", "www.youtube.com", "youtu.be"}:
        vid = u.path.strip("/") if u.hostname == "youtu.be" else parse_qs(u.query).get("v", [""])[0]
        if u.path.startswith("/shorts/"):
            vid = u.path.removeprefix("/shorts/").rstrip("/")
        return "youtube:" + vid if re.fullmatch(r"[\w-]{11}", vid) else None
    if u.hostname in OUTLETS or platform == "tiktok" or u.hostname == "news.google.com":
        return u.hostname + u.path.rstrip("/")
    return None


@lru_cache(maxsize=4096)
def normalized(term):
    return social._norm_text(term.split("(")[0])


def candidates(text, datasets, city=""):
    # Keep all branches and roundup matches instead of accepting the first hit.
    low = social._norm_text(text)
    for name, dataset in datasets.items():
        if city and name != city:
            continue
        for venue in dataset["master"]["venues"]:
            terms = venue.get("match_terms") or [venue.get("canonical_name", ""), venue.get("name", "")]
            handle = (venue.get("instagram_handle") or "").lstrip("@")
            if not any(normalized(t) in low for t in [*terms, handle] if t):
                continue
            one = {name: {"master": {"venues": [venue]}}}
            if social.match_venue_in_datasets(text, one, require_food_signal=True):
                yield name + ":" + venue["id"]


def benchmark(datasets):
    expected = defaultdict(set)
    captions = {}
    stats = defaultdict(Counter)
    for city, dataset in datasets.items():
        for vid, extra in dataset["enriched"]["venues"].items():
            for kind, field in FORMATS.items():
                for row in extra.get(kind, []):
                    key = (kind, identity(row["url"]) or row["url"])
                    expected[key].add(city + ":" + vid)
                    captions.setdefault(key, row.get(field) or "")
    for key, truth in expected.items():
        hits = set(candidates(captions[key], datasets))
        outcome = ("unmatched" if not hits else "multiple" if len(hits) > 1
                   else "agrees" if hits <= truth else "disagrees")
        stats[key[0]][outcome] += 1
    return stats


def read_url(request):
    with urllib.request.urlopen(request, timeout=15) as response:
        data = response.read(2_000_001)
        if len(data) > 2_000_000:
            raise ValueError("oversized response")
        return data


def discover(city, errors):
    for label, url in social.public_news_feeds()[city]:
        try:
            root = ET.fromstring(read_url(url))
        except (OSError, ValueError, ET.ParseError) as exc:
            errors[label] = str(exc)
            continue
        for item in root.iter("item"):
            title = item.findtext("title") or ""
            link = item.findtext("link") or ""
            other = "melbourne" if city == "sydney" else "sydney"
            if re.search(rf"/(recipes/|brisbane-|{other}-)", link, re.I):
                continue
            if FOOD.search(title):
                try:
                    published = parsedate_to_datetime(item.findtext("pubDate") or "").isoformat()
                except (ValueError, TypeError, OverflowError):
                    published = ""
                publisher = item.findtext("source") or ("" if label.startswith("GNews") else label)
                yield {"city": city, "url": link, "note": title, "handle": publisher,
                       "publishedAt": published}


def monitor_creators(path, errors):
    channels = json.loads(path.read_text(encoding="utf-8-sig"))
    for channel, config in channels.items():
        city = config["city"]
        if not re.fullmatch(r"UC[A-Za-z0-9_-]{22}", channel) or city not in ("sydney", "melbourne"):
            raise ValueError("Invalid YouTube channel ID or city")
        try:
            feed = ET.fromstring(read_url("https://www.youtube.com/feeds/videos.xml?channel_id=" + channel))
        except (OSError, ValueError, ET.ParseError) as exc:
            errors[channel] = str(exc)
            continue
        for entry in feed.findall("{*}entry"):
            video = entry.findtext("{*}videoId") or ""
            title = entry.findtext("{*}title") or ""
            description = entry.findtext("{*}group/{*}description") or ""
            note = (title + "\n" + description[:800]).strip()
            if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video) or not FOOD.search(note):
                continue
            other = "melbourne" if city == "sydney" else "sydney"
            if other in title.lower() and city not in title.lower():
                continue
            yield {"city": city, "url": "https://www.youtube.com/watch?v=" + video,
                   "note": note, "handle": config["handle"],
                   "publishedAt": entry.findtext("{*}published") or ""}


def firecrawl(url):
    # Anonymous requests only. Never send private exports or notes.
    payload = json.dumps({"url": url, "formats": ["markdown"]}).encode()
    request = urllib.request.Request("https://api.firecrawl.dev/v2/scrape", data=payload,
                                     headers={"Content-Type": "application/json"})
    result = json.loads(read_url(request))
    content = (result.get("data") or {}).get("markdown", "")
    if not result.get("success") or not content.strip():
        raise ValueError("no markdown")
    return content[:6000]


def stage(rows, datasets, queue, fire_limit, oembed_limit, use_ai=False):
    stats = Counter()
    for row in rows:
        url = row["url"].strip()
        key = identity(url)
        if not key:
            stats["unsupported"] += 1
            continue
        if key.startswith(("vm.tiktok.com/", "vt.tiktok.com/")) and stats["short_links"] < oembed_limit:
            stats["short_links"] += 1
            resolved = social.resolve_tiktok_short_url(url)
            resolved_id = identity(resolved)
            if resolved_id and resolved_id.startswith("tiktok:"):
                url, key = resolved, resolved_id
        previous = queue.get(key, {})
        note = row.get("note", "").strip() or previous.get("note", "")
        if row.get("discovery") and previous.get("note") and not previous.get("discovery"):
            note = previous["note"]
        author = row.get("handle") or previous.get("author", "")
        city = row.get("city") or previous.get("city", "")
        content = previous.get("content", "")
        source = previous.get("source", "")
        if not content and key.startswith("tiktok:") and "/video/" in url and stats["oembed_calls"] < oembed_limit:
            stats["oembed_calls"] += 1
            meta = social.fetch_tiktok_oembed(url)[1]
            if meta:
                content = meta["caption"]
                author = author or meta["author"]
                source = "oembed"
        if not content and key.startswith("youtube:") and stats["oembed_calls"] < oembed_limit:
            stats["oembed_calls"] += 1
            query = urlencode({"url": "https://www.youtube.com/watch?v=" + key[8:], "format": "json"})
            try:
                video = json.loads(read_url("https://www.youtube.com/oembed?" + query))
                content = video.get("title") or ""
                author = author or video.get("author_name", "")
                source = "oembed"
            except (ValueError, OSError):
                stats["oembed_errors"] += 1
        social_post = key.startswith(("instagram:", "tiktok:"))
        eligible = (social_post and "/photo/" not in url) or urlsplit(url).hostname in OUTLETS
        if not content and eligible and stats["firecrawl_calls"] < fire_limit:
            stats["firecrawl_calls"] += 1
            try:
                content = firecrawl(url.split("?")[0].split("#")[0])
                source = "firecrawl"
            except (OSError, ValueError) as exc:
                stats["firecrawl_errors"] += 1
                print("Anonymous Firecrawl stopped:", exc)
                fire_limit = 0
        if not author and key.startswith("instagram:") and source == "firecrawl":
            author = indexed.byline(content)
        evidence = (note + " " + content).strip()
        # Editorial pages include unrelated navigation, ads and recommended stories.
        match_text = note if source == "firecrawl" and not social_post else evidence
        extraction = extract(match_text, use_ai=use_ai)
        matches = list(candidates(match_text, datasets, city))
        status = ("needs_text" if not match_text else "unmatched" if not matches
                  else "ambiguous" if len(matches) > 1 else "candidate")
        queue[key] = dict(url=url, author=author, city=city, note=note, content=content,
                          publishedAt=row.get("publishedAt") or previous.get("publishedAt", ""),
                          discovery=row.get("discovery", previous.get("discovery", "")),
                          extraction=extraction,
                          source=source, candidates=matches, status=status,
                          prices=sorted(set(re.findall(r"\$\d+(?:\.\d{2})?", match_text))),
                          disclosure_signal=extraction["disclosureSignal"])
        stats["existing" if previous else "new"] += 1
    return stats


def export_queue(path, queue):
    path = path.resolve()
    if path.parent != LAB.resolve() or path.suffix != ".json" or path.name.lower() == "queue.json":
        raise ValueError("Choose a separate .json file inside data/review_lab")
    ranked = sorted(queue.values(), key=lambda row: (
        not row.get("candidates"), not row.get("extraction", {}).get("venueHints"),
        not row.get("extraction", {}).get("recommendedDishes")))
    path.write_text(json.dumps(ranked, ensure_ascii=False, indent=2), encoding="utf8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--benchmark", action="store_true")
    parser.add_argument("--discover", choices=["sydney", "melbourne", "all"])
    parser.add_argument("--social-search", choices=["sydney", "melbourne", "all"],
                        help="Find indexed Instagram and TikTok posts via anonymous Firecrawl search")
    parser.add_argument("--ingest", type=Path)
    parser.add_argument("--creators", type=Path, help="Public YouTube channels JSON file")
    parser.add_argument("--local-ai", action="store_true", help="Use local Ollama during extraction")
    parser.add_argument("--export", nargs="?", const=LAB / "dashboard.json", type=Path,
                        help="Export all local queue entries to an ignored dashboard JSON file")
    parser.add_argument("--firecrawl", type=int, choices=range(11), default=0)
    parser.add_argument("--oembed", type=int, choices=range(21), default=0)
    args = parser.parse_args()
    datasets = social.load_city_datasets()
    if args.benchmark:
        print(json.dumps(benchmark(datasets), indent=2))
    if not (args.ingest or args.discover or args.creators or args.social_search or args.export):
        if not args.benchmark:
            parser.print_help()
        return
    errors = {}
    rows = social.parse_ingest_file(args.ingest) if args.ingest else []
    if args.social_search:
        rows.extend(indexed.search(args.social_search, read_url, FOOD, errors))
    if args.discover:
        for city in ("sydney", "melbourne") if args.discover == "all" else (args.discover,):
            rows.extend(discover(city, errors))
    if args.creators:
        rows.extend(monitor_creators(args.creators, errors))
    LAB.mkdir(exist_ok=True)
    path = LAB / "queue.json"
    queue = json.loads(path.read_text(encoding="utf8")) if path.exists() else {}
    search_failed = any(key.endswith(" search") for key in errors)
    stats = stage(rows, datasets, queue, 0 if search_failed else args.firecrawl, args.oembed, args.local_ai)
    for entry in queue.values():
        if "extraction" not in entry or (entry["extraction"].get("extractor") != "ollama" and not args.local_ai):
            content = entry.get("content", "") if social.detect_platform(entry["url"]) != "unknown" else ""
            entry["extraction"] = extract((entry["note"] + " " + content).strip(), use_ai=args.local_ai)
        entry["disclosure_signal"] = entry["extraction"]["disclosureSignal"]
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(queue, ensure_ascii=False, indent=2), encoding="utf8")
    tmp.replace(path)
    if args.social_search:
        creators = indexed.creator_index(queue)
        (LAB / "creators.json").write_text(json.dumps(creators, indent=2), encoding="utf8")
        stats["indexed_creators_total"] = len(creators)
        stats["social_search_posts"] = sum(r.get("discovery") == "public_search" for r in rows)
    if args.export:
        export_queue(args.export, queue)
    print(json.dumps(dict(run=stats, feed_errors=errors,
                          queue=Counter(r["status"] for r in queue.values())), indent=2))


if __name__ == "__main__":
    main()
