"""Auto-sync new NeurIPS 2026 Sydney food recommendations from X (Twitter).

Supports clean, sanctioned modes (never bypasses anti-bot/Cloudflare gates):
  1. Official X API v2 Recent Search + conversation expansion: set X_BEARER_TOKEN
     env var (runs automatically every 6 hours in GitHub Actions).
  2. Local JSON ingest: `python scripts/sync_from_x.py --ingest new_posts.json`
     where `new_posts.json` is a list of post dicts (`{id, handle, url, text, ...}`)
     or nested thread bundles (`{root: {...}, replies: [...]}` or `{..., replies: [...]}`).
     By default, candidate posts queue into `data/pending_review.json` until
     `--approve-direct` is passed explicitly.
  3. Coverage audit: `python scripts/sync_from_x.py --audit [--strict]`
  4. Gap-free browser harvest plan: `python scripts/sync_from_x.py --emit-harvest-plan`

Matched venues (when approved) update `handles`, `creators`, `sources`, and
`citations` together; teaser posts ("see in comments", threads, reply-heavy roots,
external guides) are tracked in `data/watch_conversations.json` so they are
expanded rather than dropped.
"""
import argparse
import datetime
import ipaddress
import json
import os
import pathlib
import re
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
FULLSTACK_DATA_DIR = ROOT / "fullstack" / "data"
sys.path.insert(0, str(ROOT / "scripts"))
import build_site

TWITTER_EPOCH_MS = 1288834974657
DEFAULT_LOOKBACK_DAYS = 10

VALID_X_USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{1,15}$", re.ASCII)
VALID_TWEET_ID_RE = re.compile(r"^[0-9]{1,20}$", re.ASCII)
X_API_V2_PREFIX = "https://api.twitter.com/2/"
MAX_API_RESPONSE_BYTES = 2 * 1024 * 1024

SATIRE_PATTERNS = [
    r"\bmcdonald'?s\b.*\bmacca'?s\b.*\bfine dining\b",
    r"\bkangaroo\s+uber\b",
    r"\bdrop\s+bear\b",
    r"\bshrimp\s+on\s+the\s+barbie\b",
    r"\bmount\s+druitt\b",
    r"\bredfern\s+houso",
    r"\bcoogee\s+bay\s+hotel\b.*\bchocolate\s+ice\s+cream\b",
    r"\bdrive\s+to\s+perth\b",
    r"\blakemba\b.*\bpunch\s*bowl\b",
    r"\bstop\s+posting\s+your\s+sydney\s+recommendations\b",
]

STRONG_COMMENT_TEASER_PATTERNS = [
    r"\bin\s+(?:the\s+)?comments\b",
    r"\bin\s+(?:the\s+)?replies\b",
    r"\bsee\s+(?:in\s+)?(?:the\s+)?comments\b",
    r"\bsee\s+below\b",
    r"🧵",
    r"\b1/\d+\b",
    r"👇",
]

THREAD_EXPANSION_PATTERNS = STRONG_COMMENT_TEASER_PATTERNS + [
    r"\bthread\b",
    r"\bungatekeep",
    r"\bmy\s+sydney\s+(?:food|bar|coffee|spot|spots|list|rec|recs)\b",
    r"\bsharing\s+my\s+sydney\b",
    r"\bcheat\s+sheet\b",
    r"\bguide\b",
]

X_INTERNAL_HOSTS = {
    "x.com",
    "www.x.com",
    "mobile.x.com",
    "twitter.com",
    "www.twitter.com",
    "mobile.twitter.com",
    "pic.twitter.com",
    "pic.x.com",
    "pbs.twimg.com",
    "video.twimg.com",
}

LOCAL_BLOCKED_HOSTS = {
    "localhost",
    "localhost.localdomain",
    "0.0.0.0",
    "::1",
    "169.254.169.254",
}

X_QUERIES = [
    '(NeurIPS OR #NeurIPS2026 OR NeurIPS26 OR @NeurIPSConf) Sydney (food OR restaurant OR restaurants OR eat OR eats OR dining OR lunch OR dinner OR brunch) -is:retweet lang:en',
    '(NeurIPS OR #NeurIPS2026 OR NeurIPS26 OR @NeurIPSConf) Sydney (coffee OR cafe OR cafes OR bakery OR croissant OR pastry OR gelato OR matcha OR bar OR bars OR pub OR wine OR lamington) -is:retweet lang:en',
    '(NeurIPS OR #NeurIPS2026 OR NeurIPS26 OR @NeurIPSConf) Sydney (ungatekeep OR ungatekeeping OR recs OR recommendations OR spots OR "my list" OR "food guide" OR "sydney guide" OR "sydney list" OR "cheat sheet") -is:retweet lang:en',
    '(NeurIPS OR #NeurIPS2026 OR NeurIPS26 OR @NeurIPSConf) Sydney (steak OR ramen OR "banh mi" OR "pork roll" OR malaysian OR thai OR "dim sum" OR seafood OR "fish market" OR hsp OR chinatown OR "surry hills" OR haymarket) -is:retweet lang:en',
    '"ICC Sydney" (food OR coffee OR cafe OR lunch OR dinner OR restaurant OR bar OR spots OR eats) -is:retweet lang:en',
    '@wheresgoodfood -from:wheresgoodfood -is:retweet',
]

CREATOR_UPDATE_SUFFIX = (
    " (food OR restaurant OR dinner OR lunch OR brunch OR breakfast OR coffee OR cafe OR bakery "
    "OR croissant OR gelato OR dessert OR bar OR pub OR steak OR pho OR ramen OR itinerary OR guide "
    "OR list OR recs OR spots OR sydney OR melbourne) -is:retweet"
)


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Refuse HTTP redirects so X API bearer tokens are never forwarded off-origin."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(
            req.full_url,
            code,
            f"Redirects are blocked for X API requests ({code})",
            headers,
            fp,
        )


NO_REDIRECT_OPENER = urllib.request.build_opener(NoRedirectHandler)


def utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sanitize_x_identity(raw_handle: str, raw_tid: str) -> tuple[str, str, str] | None:
    """Validate an X username and tweet ID, returning (@handle, canonical_x_url, tid) or None."""
    tid = str(raw_tid or "").strip()
    if not VALID_TWEET_ID_RE.fullmatch(tid):
        return None
    uname = str(raw_handle or "").strip().lstrip("@")
    if not VALID_X_USERNAME_RE.fullmatch(uname):
        return None
    return f"@{uname}", f"https://x.com/{uname}/status/{tid}", tid


def normalize_handle(handle: str) -> str:
    h = (handle or "").strip()
    if not h:
        return "@unknown"
    return h if h.startswith("@") else f"@{h}"


def snowflake_to_utc(tid: str) -> datetime.datetime | None:
    s = str(tid or "")
    if len(s) > 20 or not (s.isascii() and s.isdigit()):
        return None
    val = int(s)
    if val < (1 << 22):
        return None
    ts_ms = (val >> 22) + TWITTER_EPOCH_MS
    try:
        return datetime.datetime.fromtimestamp(ts_ms / 1000.0, tz=datetime.timezone.utc)
    except (OverflowError, OSError, ValueError):
        return None


def extract_tweet_id_from_url(url: str) -> str | None:
    m = re.search(r"/status/([0-9]{1,20})(?:[/?#]|$)", str(url or ""), re.ASCII)
    return m.group(1) if m else None


def is_satire(text: str) -> bool:
    low = (text or "").lower()
    return any(re.search(pat, low) for pat in SATIRE_PATTERNS)


def _is_safe_external_http_url(raw: str, include_tco: bool = False) -> bool:
    """Allow only public http/https URLs without credentials, loopback, link-local, or X hosts."""
    if not isinstance(raw, str) or any(ord(c) < 32 or ord(c) == 127 for c in raw):
        return False
    try:
        parsed = urllib.parse.urlparse(raw)
    except Exception:
        return False
    if parsed.scheme.lower() not in ("http", "https"):
        return False
    if parsed.username or parsed.password or "@" in (parsed.netloc or "") or "\\" in (parsed.netloc or ""):
        return False
    host = (parsed.hostname or "").lower().strip("[]").rstrip(".")
    if not host or host in X_INTERNAL_HOSTS or host in LOCAL_BLOCKED_HOSTS:
        return False
    if host.endswith(".local") or host.endswith(".localhost") or host.endswith(".internal"):
        return False
    if host == "t.co" and not include_tco:
        return False
    if host.startswith("127.") or host.startswith("169.254."):
        return False
    raw_labels = host.split(".")
    if any(lbl.startswith(("0x", "0X")) for lbl in raw_labels):
        return False
    if host.isascii() and raw_labels and all(lbl.isdigit() for lbl in raw_labels):
        if len(raw_labels) != 4 or any(len(lbl) > 1 and lbl.startswith("0") for lbl in raw_labels):
            return False
    try:
        addr = ipaddress.ip_address(host)
        mapped = getattr(addr, "ipv4_mapped", None)
        sixtofour = getattr(addr, "sixtofour", None)
        nat64 = (
            ipaddress.IPv4Address(int(addr) & 0xFFFFFFFF)
            if addr.version == 6 and addr in ipaddress.IPv6Network("64:ff9b::/96")
            else None
        )
        for check_ip in (addr, mapped, sixtofour, nat64):
            if check_ip is not None and (
                not check_ip.is_global
                or check_ip.is_loopback
                or check_ip.is_private
                or check_ip.is_link_local
                or check_ip.is_reserved
                or check_ip.is_multicast
                or check_ip.is_unspecified
            ):
                return False
    except ValueError:
        pass
    return True


def extract_external_urls(post: dict, include_unexpanded_tco: bool = False) -> list[str]:
    """Return deduplicated public HTTP(S) external non-X URLs from a post dict or X API entities."""
    candidates: list[str] = []
    for key in ("external_urls", "urls"):
        val = post.get(key)
        if isinstance(val, list):
            for u in val:
                if isinstance(u, str):
                    candidates.append(u)
                elif isinstance(u, dict):
                    resolved = u.get("unwound_url") or u.get("expanded_url") or u.get("url")
                    if resolved:
                        candidates.append(resolved)

    tco_mapped: set[str] = set()
    entities = post.get("entities") or {}
    if isinstance(entities, dict):
        for uobj in entities.get("urls") or []:
            if isinstance(uobj, dict):
                raw_u = uobj.get("url")
                resolved = uobj.get("unwound_url") or uobj.get("expanded_url") or raw_u
                if raw_u and resolved and raw_u != resolved:
                    tco_mapped.add(raw_u)
                if resolved:
                    candidates.append(resolved)

    text = str(post.get("text") or "")
    for found in re.findall(r"https?://[^\s<>\"')\]]+", text):
        cleaned = found.rstrip(".,;:!?")
        if cleaned not in tco_mapped:
            candidates.append(cleaned)

    out: list[str] = []
    seen_urls: set[str] = set()
    for raw in candidates:
        u = str(raw).strip().rstrip(".,;:!?")
        if not u or not _is_safe_external_http_url(u, include_tco=include_unexpanded_tco):
            continue
        if u not in seen_urls:
            seen_urls.add(u)
            out.append(u)
    return out


def needs_conversation_expansion(post: dict, matched_venues: list) -> tuple[bool, str | None]:
    """Detect teaser posts whose venues live in self-replies, comments, or external guides."""
    text = str(post.get("text") or "")
    low = text.lower()
    if any(re.search(pat, low) for pat in STRONG_COMMENT_TEASER_PATTERNS):
        if not matched_venues or len(matched_venues) <= 1:
            return True, "comments_or_thread_teaser"

    ext_urls = extract_external_urls(post, include_unexpanded_tco=False)
    if ext_urls and (not matched_venues or any(re.search(pat, low) for pat in THREAD_EXPANSION_PATTERNS)):
        return True, "external_guide"

    if not matched_venues and any(re.search(pat, low) for pat in THREAD_EXPANSION_PATTERNS):
        return True, "comments_or_thread_teaser"

    metrics = post.get("public_metrics") or {}
    reply_count = int(post.get("reply_count") or (metrics.get("reply_count") if isinstance(metrics, dict) else 0) or 0)
    if reply_count >= 1 and not matched_venues:
        return True, "has_replies_no_root_venues"

    if not matched_venues and extract_external_urls(post, include_unexpanded_tco=True):
        return True, "external_guide"

    return False, None


def _is_valid_x_api_url(url: str) -> bool:
    if not isinstance(url, str) or not url.startswith(X_API_V2_PREFIX):
        return False
    parsed = urllib.parse.urlparse(url)
    return (
        parsed.scheme == "https"
        and (parsed.hostname or "").lower() == "api.twitter.com"
        and parsed.port is None
        and not parsed.username
        and not parsed.password
    )


def _x_api_get(url: str, bearer_token: str) -> dict | None:
    if not _is_valid_x_api_url(url):
        print(f"Blocked invalid X API URL: {str(url)[:80]}")
        return None
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {bearer_token}",
            "User-Agent": "NeurIPS2026SydneyFoodAtlas/2.0",
        },
    )
    try:
        with NO_REDIRECT_OPENER.open(req, timeout=20) as r:
            raw_bytes = r.read(MAX_API_RESPONSE_BYTES + 1)
            if len(raw_bytes) > MAX_API_RESPONSE_BYTES:
                print(f"X API response exceeded {MAX_API_RESPONSE_BYTES} byte limit for {url[:80]}")
                return None
            return json.loads(raw_bytes.decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read(4096).decode("utf-8", errors="ignore")[:300]
        print(f"X API HTTP {e.code} for {url[:80]}: {body}")
        return None
    except Exception as e:
        print(f"X API request error: {e}")
        return None


def _parse_x_api_payload(payload: dict) -> list[dict]:
    if not isinstance(payload, dict):
        return []
    users = {}
    includes = payload.get("includes") or {}
    if isinstance(includes, dict):
        for u in includes.get("users") or []:
            if isinstance(u, dict) and "id" in u:
                users[u["id"]] = u.get("username", "unknown")
    out = []
    for t in payload.get("data") or []:
        if not isinstance(t, dict) or t.get("id") is None:
            continue
        tid = str(t["id"])
        uname = users.get(t.get("author_id"), "unknown")
        identity = sanitize_x_identity(uname, tid)
        if not identity:
            continue
        handle, url, clean_tid = identity
        raw_cid = str(t.get("conversation_id") or "").strip()
        conv_id = raw_cid if VALID_TWEET_ID_RE.fullmatch(raw_cid) else clean_tid
        post = {
            "id": clean_tid,
            "conversation_id": conv_id,
            "in_reply_to_user_id": t.get("in_reply_to_user_id"),
            "handle": handle,
            "url": url,
            "text": t.get("text", ""),
            "created_at": t.get("created_at", ""),
            "public_metrics": t.get("public_metrics") or {},
            "entities": t.get("entities") or {},
            "referenced_tweets": t.get("referenced_tweets") or [],
        }
        post["external_urls"] = extract_external_urls(post, include_unexpanded_tco=False)
        out.append(post)
    return out


def _is_x_url(raw_url: str) -> bool:
    if not raw_url:
        return False
    try:
        parsed = urllib.parse.urlparse(str(raw_url).strip())
    except Exception:
        return False
    return (
        parsed.scheme in ("http", "https")
        and (parsed.hostname or "").lower() in build_site.X_HOST_ALLOWLIST
    )


def extract_indexed_x_handles(data_dir: pathlib.Path | None = None) -> list[dict]:
    """Return unique valid X creators indexed across Sydney & Melbourne master JSONs."""
    target_dir = data_dir or DATA_DIR
    records: dict[str, dict] = {}
    for fname in ("venues_master.json", "melbourne_venues_master.json"):
        path = target_dir / fname
        if not path.exists():
            continue
        try:
            master = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue
        for v in master.get("venues") or []:
            vid = str(v.get("id") or v.get("name") or "")
            candidates: list[tuple[str, str]] = []
            for h in v.get("handles") or []:
                candidates.append((str(h.get("handle") or ""), str(h.get("url") or "")))
            for c in v.get("creators") or []:
                if str(c.get("platform") or "").lower() == "x":
                    candidates.append((str(c.get("handle") or ""), str(c.get("url") or "")))
            for raw_handle, raw_url in candidates:
                if not _is_x_url(raw_url):
                    continue
                uname = raw_handle.strip().lstrip("@")
                if not VALID_X_USERNAME_RE.fullmatch(uname):
                    continue
                key = uname.lower()
                rec = records.get(key)
                if rec is None:
                    rec = {
                        "handle": f"@{uname}",
                        "username": uname,
                        "profile_url": f"https://x.com/{uname}",
                        "venue_ids": set(),
                        "latest_status_id": None,
                    }
                    records[key] = rec
                if vid:
                    rec["venue_ids"].add(vid)
                tid = extract_tweet_id_from_url(raw_url)
                if tid and VALID_TWEET_ID_RE.fullmatch(tid):
                    prev = rec["latest_status_id"]
                    if prev is None or int(tid) > int(prev):
                        rec["latest_status_id"] = tid
    out = [
        {
            "handle": r["handle"],
            "username": r["username"],
            "profile_url": r["profile_url"],
            "venue_count": len(r["venue_ids"]),
            "latest_status_id": r["latest_status_id"],
        }
        for r in records.values()
    ]
    out.sort(key=lambda r: (-r["venue_count"], r["username"].lower()))
    return out


def build_indexed_creator_queries(
    creators: list[dict] | list[str],
    max_query_len: int = 480,
) -> list[str]:
    """Pack validated `from:<username>` clauses into <= max_query_len search queries."""
    seen: set[str] = set()
    clauses: list[str] = []
    for item in creators:
        raw_u = (item.get("username") or item.get("handle") or "") if isinstance(item, dict) else str(item or "")
        uname = str(raw_u).strip().lstrip("@")
        if not VALID_X_USERNAME_RE.fullmatch(uname):
            continue
        key = uname.lower()
        if key in seen:
            continue
        seen.add(key)
        clauses.append(f"from:{uname}")

    batches: list[str] = []
    current: list[str] = []
    for clause in clauses:
        candidate = current + [clause]
        candidate_query = "(" + " OR ".join(candidate) + ")" + CREATOR_UPDATE_SUFFIX
        if current and len(candidate_query) > max_query_len:
            batches.append("(" + " OR ".join(current) + ")" + CREATOR_UPDATE_SUFFIX)
            current = [clause]
        else:
            current = candidate
    if current:
        batches.append("(" + " OR ".join(current) + ")" + CREATOR_UPDATE_SUFFIX)
    return batches


def fetch_x_api_v2(
    bearer_token: str,
    query_since_ids: dict[str, str] | None = None,
    backfill: bool = False,
    lookback_days: int = DEFAULT_LOOKBACK_DAYS,
    extra_queries: list[str] | None = None,
) -> tuple[list[dict], dict[str, str]]:
    """Fetch recent tweets across all X_QUERIES and optional extra_queries using per-query since_id watermarks."""
    tweets: dict[str, dict] = {}
    updated_watermarks = dict(query_since_ids or {})
    api_days = min(max(1, int(lookback_days)), 7)
    delta = datetime.timedelta(days=api_days) - (
        datetime.timedelta(minutes=5) if api_days == 7 else datetime.timedelta(0)
    )
    backfill_start_time = (datetime.datetime.now(datetime.timezone.utc) - delta).strftime("%Y-%m-%dT%H:%M:%SZ")

    all_queries = [q for q in (list(X_QUERIES) + list(extra_queries or [])) if isinstance(q, str) and q.strip()]
    for query in all_queries:
        params: dict[str, object] = {
            "query": query,
            "max_results": 50,
            "tweet.fields": "created_at,public_metrics,author_id,conversation_id,in_reply_to_user_id,referenced_tweets,entities",
            "expansions": "author_id",
            "user.fields": "username,name",
        }
        since_id = None if backfill else updated_watermarks.get(query)
        if since_id and VALID_TWEET_ID_RE.fullmatch(str(since_id).strip()):
            params["since_id"] = str(since_id).strip()
        elif backfill:
            params["start_time"] = backfill_start_time
        url = f"{X_API_V2_PREFIX}tweets/search/recent?" + urllib.parse.urlencode(params)
        payload = _x_api_get(url, bearer_token)
        if not payload:
            continue
        parsed = _parse_x_api_payload(payload)
        numeric_ids = [
            int(str(p["id"]).strip())
            for p in parsed
            if VALID_TWEET_ID_RE.fullmatch(str(p["id"]).strip())
        ]
        if numeric_ids:
            prev_raw = str(updated_watermarks.get(query, "")).strip()
            prev = int(prev_raw) if VALID_TWEET_ID_RE.fullmatch(prev_raw) else 0
            updated_watermarks[query] = str(max(prev, max(numeric_ids)))
        for p in parsed:
            tweets[p["id"]] = p
    return list(tweets.values()), updated_watermarks


def fetch_conversation_replies_v2(
    bearer_token: str,
    conversation_id: str,
    max_pages: int = 2,
) -> list[dict]:
    """Fetch replies in a validated numeric conversation thread via X API v2 Recent Search."""
    cid = str(conversation_id or "").strip()
    if not VALID_TWEET_ID_RE.fullmatch(cid):
        return []

    replies: dict[str, dict] = {}
    next_token: str | None = None
    for _ in range(max_pages):
        params: dict[str, object] = {
            "query": f"conversation_id:{cid} -is:retweet",
            "max_results": 50,
            "tweet.fields": "created_at,public_metrics,author_id,conversation_id,in_reply_to_user_id,referenced_tweets,entities",
            "expansions": "author_id",
            "user.fields": "username,name",
        }
        if next_token:
            params["next_token"] = next_token
        url = f"{X_API_V2_PREFIX}tweets/search/recent?" + urllib.parse.urlencode(params)
        payload = _x_api_get(url, bearer_token)
        if not payload:
            break
        for p in _parse_x_api_payload(payload):
            if str(p["id"]) != cid:
                replies[p["id"]] = p
        next_token = (payload.get("meta") or {}).get("next_token")
        if not next_token:
            break
    return sorted(replies.values(), key=lambda x: str(x["id"]))


def match_venues_in_text(text: str, venues: list) -> list:
    matched = []
    for v in venues:
        if v["tier"] == "hq":
            continue
        terms = v.get("match_terms") or [v["canonical_name"], v["name"]]
        for term in terms:
            t = term.strip()
            if len(t) < 4:
                continue
            # Require word boundaries to prevent substring false positives
            if re.search(r"(?i)(?<![a-z0-9])" + re.escape(t) + r"(?![a-z0-9])", text):
                matched.append(v)
                break
    return matched


def credit_venue_handle(venue: dict, handle: str, url: str) -> bool:
    """Credit an X handle on both `handles` and `creators`, keeping `citations` & `sources` in sync."""
    norm = normalize_handle(handle)
    handles = venue.setdefault("handles", [])
    creators = venue.setdefault("creators", [])
    sources = venue.setdefault("sources", [])

    added_handle = False
    if norm.lower() not in {h["handle"].lower() for h in handles}:
        handles.append({"handle": norm, "url": url})
        added_handle = True

    creator_keys = {(c.get("platform", "").lower(), c.get("handle", "").lower()) for c in creators}
    if ("x", norm.lower()) not in creator_keys:
        creators.append({"handle": norm, "platform": "x", "url": url})

    if "x" not in sources:
        sources.append("x")

    venue["citations"] = len(handles)
    return added_handle


def load_watch_state(data_dir: pathlib.Path) -> dict:
    watch_path = data_dir / "watch_conversations.json"
    if watch_path.exists():
        raw = json.loads(watch_path.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            raw.setdefault("conversations", {})
            raw.setdefault("classified_non_venue_tweets", {})
            return raw
    return {"conversations": {}, "classified_non_venue_tweets": {}}


def _atomic_write_text(path: pathlib.Path, content: str) -> None:
    """Write UTF-8 text via a temporary file in the same directory and os.replace."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            "w",
            encoding="utf-8",
            dir=str(path.parent),
            prefix=f".{path.name}.",
            suffix=".tmp",
            delete=False,
        ) as f:
            tmp_path = pathlib.Path(f.name)
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, path)
    except Exception:
        if tmp_path is not None:
            try:
                tmp_path.unlink(missing_ok=True)
            except OSError:
                pass
        raise


def save_watch_state(data_dir: pathlib.Path, watch_state: dict) -> None:
    watch_path = data_dir / "watch_conversations.json"
    _atomic_write_text(watch_path, json.dumps(watch_state, indent=2, ensure_ascii=False))


def load_sync_state(data_dir: pathlib.Path) -> dict:
    state_path = data_dir / "sync_state.json"
    if state_path.exists():
        raw = json.loads(state_path.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            raw.setdefault("query_since_ids", {})
            return raw
    return {"query_since_ids": {}}


def save_sync_state(data_dir: pathlib.Path, state: dict) -> None:
    state_path = data_dir / "sync_state.json"
    _atomic_write_text(state_path, json.dumps(state, indent=2, ensure_ascii=False))


def _normalize_post_bundle(item: dict) -> tuple[dict | None, list[dict]]:
    if "root" in item:
        raw_root = item.get("root")
        if not isinstance(raw_root, dict):
            return None, []
        root = dict(raw_root)
        raw_replies = item.get("replies") if "replies" in item else root.get("replies")
        replies = list(raw_replies) if isinstance(raw_replies, list) else []
    else:
        root = dict(item)
        raw_replies = root.pop("replies", None)
        replies = list(raw_replies) if isinstance(raw_replies, list) else []
    return root, replies


MAX_QUEUED_TEXT_CHARS = 4000


def _resolve_approved_venues(post_dict: dict, text: str, venues: list, venues_by_id: dict) -> list:
    """Resolve venue matches from full text plus catalog-validated queued venue IDs on explicit approval."""
    resolved = list(match_venues_in_text(text, venues))
    seen_ids = {v.get("id") for v in resolved if v.get("id")}
    raw_ids = post_dict.get("matched_venue_ids")
    if isinstance(raw_ids, list):
        for vid in raw_ids:
            if not isinstance(vid, str) or vid in seen_ids:
                continue
            venue = venues_by_id.get(vid)
            if venue and venue.get("tier") not in ("hq", "precinct"):
                resolved.append(venue)
                seen_ids.add(vid)
    return resolved


def sync_posts(
    posts: list,
    approve_direct: bool = False,
    data_dir: pathlib.Path | None = None,
) -> dict:
    """Process X posts/thread bundles into venues_master.json or pending_review.json.

    Unless `approve_direct=True`, matches are queued in `pending_review.json` without
    mutating `venues_master.json` handles/citations or marking non-satire posts as seen.
    """
    target_dir = data_dir or DATA_DIR
    master_path = target_dir / "venues_master.json"
    master = json.loads(master_path.read_text(encoding="utf-8"))
    seen = set(str(x) for x in master.get("seen_tweet_ids", []))
    venues = master["venues"]
    venues_by_id = {v["id"]: v for v in venues if isinstance(v.get("id"), str)}

    pending_path = target_dir / "pending_review.json"
    pending = json.loads(pending_path.read_text(encoding="utf-8")) if pending_path.exists() else []
    pending_ids = {str(p.get("id")) for p in pending}
    pending_changed = False

    watch_state = load_watch_state(target_dir)
    conversations = watch_state["conversations"]
    classified = watch_state["classified_non_venue_tweets"]
    watch_changed = False

    now_utc = datetime.datetime.now(datetime.timezone.utc)
    now_iso = now_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
    sydney_now = now_utc + datetime.timedelta(hours=11)

    new_threads = 0
    new_mentions = 0
    queued_for_review = 0
    skipped_invalid = 0
    watched_threads = 0
    expanded_threads = 0

    for item in posts:
        if not isinstance(item, dict):
            skipped_invalid += 1
            continue
        root, replies = _normalize_post_bundle(item)
        if root is None:
            skipped_invalid += 1
            continue
        identity = sanitize_x_identity(root.get("handle", ""), root.get("id", ""))
        if not identity:
            skipped_invalid += 1
            continue
        handle, url, tid = identity

        raw_conv = str(root.get("conversation_id") or "").strip()
        conv_id = raw_conv if VALID_TWEET_ID_RE.fullmatch(raw_conv) else tid
        text = str(root.get("text", "") or "")

        root_already_seen = tid in seen
        thread_credited = False

        if not root_already_seen:
            if not text or is_satire(text):
                seen.add(tid)
                if text and is_satire(text):
                    classified[tid] = {
                        "id": tid,
                        "handle": handle,
                        "url": url,
                        "classification": "satire",
                        "note": text[:160],
                    }
                    watch_changed = True
                continue

            matched = match_venues_in_text(text, venues)

            if approve_direct:
                approved_matched = _resolve_approved_venues(root, text, venues, venues_by_id)
                expand_needed, reason = needs_conversation_expansion(root, approved_matched)
                if approved_matched:
                    for v in approved_matched:
                        if credit_venue_handle(v, handle, url):
                            new_mentions += 1
                            thread_credited = True
                    seen.add(tid)
                    if tid in pending_ids:
                        pending = [p for p in pending if str(p.get("id")) != tid]
                        pending_ids.discard(tid)
                        pending_changed = True

                if expand_needed and not replies:
                    status = "pending_external_guide" if reason == "external_guide" else "pending_expansion"
                    ext_urls = extract_external_urls(root, include_unexpanded_tco=(not approved_matched))
                    existing = conversations.get(tid) or {}
                    conversations[tid] = {
                        "id": tid,
                        "conversation_id": conv_id,
                        "handle": handle,
                        "url": url,
                        "text": text[:MAX_QUEUED_TEXT_CHARS],
                        "reason": reason,
                        "external_urls": ext_urls or existing.get("external_urls") or [],
                        "status": existing.get("status") if existing.get("status") == "expanded" else status,
                        "discovered_utc": existing.get("discovered_utc") or now_iso,
                        "last_checked_utc": now_iso,
                        "expanded_reply_count": int(existing.get("expanded_reply_count") or 0),
                    }
                    watch_changed = True
                    if conversations[tid]["status"] != "expanded":
                        watched_threads += 1
                    seen.add(tid)
                elif not approved_matched and not replies:
                    if tid not in pending_ids:
                        pending.append({
                            "id": tid,
                            "handle": handle,
                            "url": url,
                            "text": text[:MAX_QUEUED_TEXT_CHARS],
                            "matched_venue_ids": [],
                            "status": "pending_review",
                            "discovered_utc": now_utc.isoformat(),
                        })
                        pending_ids.add(tid)
                        queued_for_review += 1
                        pending_changed = True
                elif replies and not approved_matched:
                    seen.add(tid)
            else:
                expand_needed, reason = needs_conversation_expansion(root, matched)
                if expand_needed and not replies:
                    status = "pending_external_guide" if reason == "external_guide" else "pending_expansion"
                    ext_urls = extract_external_urls(root, include_unexpanded_tco=(not matched))
                    existing = conversations.get(tid) or {}
                    conversations[tid] = {
                        "id": tid,
                        "conversation_id": conv_id,
                        "handle": handle,
                        "url": url,
                        "text": text[:MAX_QUEUED_TEXT_CHARS],
                        "reason": reason,
                        "external_urls": ext_urls or existing.get("external_urls") or [],
                        "status": existing.get("status") if existing.get("status") == "expanded" else status,
                        "discovered_utc": existing.get("discovered_utc") or now_iso,
                        "last_checked_utc": now_iso,
                        "expanded_reply_count": int(existing.get("expanded_reply_count") or 0),
                    }
                    watch_changed = True
                    if conversations[tid]["status"] != "expanded":
                        watched_threads += 1
                elif not expand_needed:
                    if tid not in pending_ids:
                        pending.append({
                            "id": tid,
                            "handle": handle,
                            "url": url,
                            "text": text[:MAX_QUEUED_TEXT_CHARS],
                            "matched_venue_ids": [v["id"] for v in matched],
                            "status": "pending_review",
                            "discovered_utc": now_utc.isoformat(),
                        })
                        pending_ids.add(tid)
                        queued_for_review += 1
                        pending_changed = True

        if replies:
            if approve_direct:
                reply_credited = False
                for r in replies:
                    if not isinstance(r, dict):
                        skipped_invalid += 1
                        continue
                    r_identity = sanitize_x_identity(r.get("handle") or handle, r.get("id", ""))
                    if not r_identity:
                        skipped_invalid += 1
                        continue
                    rhandle, rurl, rid = r_identity
                    if rid in seen:
                        continue
                    rtext = str(r.get("text", "") or "")
                    if not rtext or is_satire(rtext):
                        seen.add(rid)
                        if rtext and is_satire(rtext):
                            classified[rid] = {
                                "id": rid,
                                "handle": rhandle,
                                "url": rurl,
                                "classification": "satire",
                                "note": rtext[:160],
                            }
                            watch_changed = True
                        continue
                    credit_handle = handle if rhandle.lower() == handle.lower() else rhandle
                    approved_rmatched = _resolve_approved_venues(r, rtext, venues, venues_by_id)
                    for v in approved_rmatched:
                        if credit_venue_handle(v, credit_handle, rurl):
                            new_mentions += 1
                            reply_credited = True
                    if not approved_rmatched:
                        classified[rid] = {
                            "id": rid,
                            "handle": rhandle,
                            "url": rurl,
                            "classification": "non_venue_reply",
                            "note": rtext[:160],
                        }
                        watch_changed = True
                    seen.add(rid)
                    if rid in pending_ids:
                        pending = [p for p in pending if str(p.get("id")) != rid]
                        pending_ids.discard(rid)
                        pending_changed = True

                existing = conversations.get(tid) or {}
                conversations[tid] = {
                    "id": tid,
                    "conversation_id": conv_id,
                    "handle": handle,
                    "url": url,
                    "text": (text or existing.get("text") or "")[:MAX_QUEUED_TEXT_CHARS],
                    "reason": existing.get("reason") or "comments_or_thread_teaser",
                    "external_urls": extract_external_urls(root) or existing.get("external_urls") or [],
                    "status": "expanded",
                    "discovered_utc": existing.get("discovered_utc") or now_iso,
                    "last_checked_utc": now_iso,
                    "expanded_reply_count": max(int(existing.get("expanded_reply_count") or 0), len(replies)),
                }
                watch_changed = True
                expanded_threads += 1
                if reply_credited:
                    thread_credited = True
            else:
                for r in replies:
                    if not isinstance(r, dict):
                        skipped_invalid += 1
                        continue
                    r_identity = sanitize_x_identity(r.get("handle") or handle, r.get("id", ""))
                    if not r_identity:
                        skipped_invalid += 1
                        continue
                    rhandle, rurl, rid = r_identity
                    if rid in seen:
                        continue
                    rtext = str(r.get("text", "") or "")
                    if not rtext or is_satire(rtext):
                        seen.add(rid)
                        if rtext and is_satire(rtext):
                            classified[rid] = {
                                "id": rid,
                                "handle": rhandle,
                                "url": rurl,
                                "classification": "satire",
                                "note": rtext[:160],
                            }
                            watch_changed = True
                        continue
                    rmatched = match_venues_in_text(rtext, venues)
                    if rid not in pending_ids:
                        pending.append({
                            "id": rid,
                            "conversation_id": conv_id,
                            "handle": rhandle,
                            "url": rurl,
                            "text": rtext[:MAX_QUEUED_TEXT_CHARS],
                            "matched_venue_ids": [v["id"] for v in rmatched],
                            "status": "pending_review",
                            "discovered_utc": now_utc.isoformat(),
                        })
                        pending_ids.add(rid)
                        queued_for_review += 1
                        pending_changed = True

                existing = conversations.get(tid) or {}
                conversations[tid] = {
                    "id": tid,
                    "conversation_id": conv_id,
                    "handle": handle,
                    "url": url,
                    "text": (text or existing.get("text") or "")[:MAX_QUEUED_TEXT_CHARS],
                    "reason": existing.get("reason") or "comments_or_thread_teaser",
                    "external_urls": extract_external_urls(root) or existing.get("external_urls") or [],
                    "status": existing.get("status") if existing.get("status") == "expanded" else "pending_review_replies",
                    "discovered_utc": existing.get("discovered_utc") or now_iso,
                    "last_checked_utc": now_iso,
                    "expanded_reply_count": int(existing.get("expanded_reply_count") or 0),
                }
                watch_changed = True

        if thread_credited:
            new_threads += 1

    master["seen_tweet_ids"] = sorted(seen)
    master["thread_count"] = int(master.get("thread_count", 0)) + new_threads
    master["last_synced_utc"] = now_iso
    master["last_synced_label"] = sydney_now.strftime("%b %d, %Y").replace(" 0", " ")

    _atomic_write_text(master_path, json.dumps(master, indent=2, ensure_ascii=False))
    if watch_changed or (target_dir / "watch_conversations.json").exists():
        save_watch_state(target_dir, watch_state)
    if pending_changed or pending_path.exists():
        _atomic_write_text(pending_path, json.dumps(pending, indent=2, ensure_ascii=False))

    return {
        "new_threads": new_threads,
        "new_mentions": new_mentions,
        "queued_for_review": queued_for_review,
        "skipped_invalid": skipped_invalid,
        "watched_threads": watched_threads,
        "expanded_threads": expanded_threads,
        "total_threads": master["thread_count"],
    }


def expand_watched_conversations(
    bearer_token: str,
    approve_direct: bool = False,
    data_dir: pathlib.Path | None = None,
    max_conversations: int = 20,
) -> dict:
    """Fetch replies for non-expanded comment/thread entries in watch_conversations.json."""
    target_dir = data_dir or DATA_DIR
    watch_state = load_watch_state(target_dir)
    conversations = watch_state["conversations"]
    to_expand = [
        c for c in conversations.values()
        if c.get("status") == "pending_expansion"
    ][: max(1, int(max_conversations))]
    if not to_expand:
        return {"checked": 0, "new_threads": 0, "new_mentions": 0}

    bundles = []
    for entry in to_expand:
        conv_id = str(entry.get("conversation_id") or entry["id"])
        replies = fetch_conversation_replies_v2(bearer_token, conv_id)
        if replies:
            bundles.append({"root": entry, "replies": replies})
        else:
            entry["last_checked_utc"] = utc_now_iso()

    save_watch_state(target_dir, watch_state)
    if bundles:
        summary = sync_posts(bundles, approve_direct=approve_direct, data_dir=target_dir)
        summary["checked"] = len(to_expand)
        return summary
    return {"checked": len(to_expand), "new_threads": 0, "new_mentions": 0}


def run_audit(
    data_dir: pathlib.Path | None = None,
    fullstack_data_dir: pathlib.Path | None = None,
) -> dict:
    """Audit X coverage, date gaps, pending expansions, and venue/creator invariants."""
    target_dir = data_dir or DATA_DIR
    fs_dir = fullstack_data_dir if fullstack_data_dir is not None else FULLSTACK_DATA_DIR
    master = json.loads((target_dir / "venues_master.json").read_text(encoding="utf-8"))
    watch_state = load_watch_state(target_dir)
    venues = master.get("venues", [])

    seen = {str(x) for x in master.get("seen_tweet_ids", [])}
    attached_ids: set[str] = set()
    invariant_violations: list[dict] = []

    for v in venues:
        if v.get("tier") == "hq":
            continue
        handles = v.get("handles") or []
        creators = v.get("creators") or []
        if int(v.get("citations") or 0) != len(handles):
            invariant_violations.append({
                "venue_id": v["id"],
                "issue": "citations_mismatch",
                "citations": v.get("citations"),
                "handles_len": len(handles),
            })
        creator_x = {
            (c.get("handle") or "").lower()
            for c in creators
            if (c.get("platform") or "").lower() == "x"
        }
        for h in handles:
            tid = extract_tweet_id_from_url(h.get("url", ""))
            if tid:
                attached_ids.add(tid)
            if h.get("handle", "").lower() not in creator_x:
                invariant_violations.append({
                    "venue_id": v["id"],
                    "issue": "handle_missing_in_creators",
                    "handle": h.get("handle"),
                })
        for c in creators:
            tid = extract_tweet_id_from_url(c.get("url", ""))
            if tid:
                attached_ids.add(tid)

    conversations = watch_state.get("conversations", {})
    classified = dict(watch_state.get("classified_non_venue_tweets", {}))
    classified.update(master.get("excluded_tweet_ids") or {})

    watched_ids = set(conversations.keys())
    classified_ids = set(classified.keys())
    unaccounted_seen_ids = sorted(seen - attached_ids - watched_ids - classified_ids)

    pending_watch = [
        {
            "id": cid,
            "handle": c.get("handle"),
            "status": c.get("status"),
            "reason": c.get("reason"),
            "url": c.get("url"),
            "external_urls": c.get("external_urls") or [],
        }
        for cid, c in sorted(conversations.items())
        if c.get("status") != "expanded"
    ]

    # Drift check between data/venues_master.json and fullstack/data/venues_master.json
    fullstack_drift = False
    fs_master_path = fs_dir / "venues_master.json"
    if fs_master_path.exists():
        fs_master = json.loads(fs_master_path.read_text(encoding="utf-8"))
        fullstack_drift = fs_master != master

    # Date gap check (> 18 hours) across NeurIPS window (Nov 23 .. min(now, Dec 12))
    window_start = datetime.datetime(2026, 11, 23, 0, 0, tzinfo=datetime.timezone.utc)
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    window_end = min(now_utc, datetime.datetime(2026, 12, 12, 23, 59, tzinfo=datetime.timezone.utc))

    all_tids = seen | attached_ids | watched_ids | classified_ids
    timestamps = []
    for tid in all_tids:
        dt = snowflake_to_utc(tid)
        if dt and window_start <= dt <= window_end:
            timestamps.append(dt)
    timestamps.sort()

    date_gaps: list[dict] = []
    if timestamps:
        prev = timestamps[0]
        for cur in timestamps[1:]:
            gap_h = (cur - prev).total_seconds() / 3600.0
            if gap_h > 18.0:
                date_gaps.append({
                    "start_utc": prev.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "end_utc": cur.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "hours": round(gap_h, 1),
                })
            prev = cur
        tail_h = (window_end - timestamps[-1]).total_seconds() / 3600.0
        if tail_h > 18.0:
            date_gaps.append({
                "start_utc": timestamps[-1].strftime("%Y-%m-%dT%H:%M:%SZ"),
                "end_utc": window_end.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "hours": round(tail_h, 1),
            })

    return {
        "total_venues": len(venues),
        "seen_tweet_ids": len(seen),
        "attached_tweet_ids": len(attached_ids),
        "watched_conversations": len(conversations),
        "classified_non_venue_tweets": len(classified),
        "unaccounted_seen_ids": unaccounted_seen_ids,
        "pending_watch": pending_watch,
        "date_gaps_gt_18h": date_gaps,
        "invariant_violations": invariant_violations,
        "fullstack_drift": fullstack_drift,
    }


def emit_creator_check_plan(
    lookback_days: int = 2,
    data_dir: pathlib.Path | None = None,
    since_date: str | None = None,
    until_date: str | None = None,
) -> dict:
    """Emit indexed X creators, batched live search URLs, and watched external guides."""
    target_dir = data_dir or DATA_DIR
    sydney_today = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=11)).date()
    days = max(1, int(lookback_days))
    since_d = since_date or (sydney_today - datetime.timedelta(days=days)).isoformat()
    until_d = until_date or (sydney_today + datetime.timedelta(days=1)).isoformat()

    creators = extract_indexed_x_handles(target_dir)
    queries = build_indexed_creator_queries(creators)
    creator_searches = []
    for idx, q in enumerate(queries, 1):
        web_q = q.replace("-is:retweet", "-filter:retweets")
        full_q = f"{web_q} since:{since_d} until:{until_d}"
        creator_searches.append({
            "batch_index": idx,
            "query": q,
            "url": "https://x.com/search?" + urllib.parse.urlencode({"q": full_q, "f": "live"}),
        })

    watch_state = load_watch_state(target_dir)
    watched_external_guides = [
        {
            "handle": c.get("handle"),
            "url": c.get("url"),
            "external_urls": c.get("external_urls") or [],
        }
        for _, c in sorted((watch_state.get("conversations") or {}).items())
        if c.get("external_urls")
    ]
    return {
        "since_date": since_d,
        "until_date": until_d,
        "lookback_days": days,
        "indexed_creator_count": len(creators),
        "creators": creators,
        "batch_count": len(creator_searches),
        "creator_searches": creator_searches,
        "watched_external_guides": watched_external_guides,
    }


def emit_harvest_plan(
    start_date: str | None = None,
    end_date: str | None = None,
    lookback_days: int = DEFAULT_LOOKBACK_DAYS,
    data_dir: pathlib.Path | None = None,
) -> dict:
    """Emit day-by-day X live/top search URLs plus pending watch conversation URLs."""
    target_dir = data_dir or DATA_DIR
    watch_state = load_watch_state(target_dir)
    sydney_today = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=11)).date()
    effective_lookback = max(7, int(lookback_days))
    if not start_date:
        start_date = (sydney_today - datetime.timedelta(days=effective_lookback)).isoformat()
    if not end_date:
        end_date = (sydney_today + datetime.timedelta(days=1)).isoformat()

    d0 = datetime.date.fromisoformat(start_date)
    d1 = datetime.date.fromisoformat(end_date)
    windows = []
    cur = d0
    while cur < d1:
        nxt = cur + datetime.timedelta(days=1)
        windows.append((cur.isoformat(), nxt.isoformat()))
        cur = nxt

    searches = []
    for since_d, until_d in windows:
        for idx, q in enumerate(X_QUERIES, 1):
            web_q = q.replace("-is:retweet", "-filter:retweets")
            full_q = f"{web_q} since:{since_d} until:{until_d}"
            for tab in ("live", "top"):
                url = "https://x.com/search?" + urllib.parse.urlencode({"q": full_q, "f": tab})
                searches.append({
                    "since": since_d,
                    "until": until_d,
                    "query_index": idx,
                    "mode": tab,
                    "url": url,
                })

    pending_conversations = [
        {
            "id": cid,
            "handle": c.get("handle"),
            "status": c.get("status"),
            "reason": c.get("reason"),
            "url": c.get("url"),
            "external_urls": c.get("external_urls") or [],
        }
        for cid, c in sorted(watch_state.get("conversations", {}).items())
        if c.get("status") != "expanded"
    ]
    creator_plan = emit_creator_check_plan(
        lookback_days=effective_lookback,
        data_dir=target_dir,
        since_date=start_date,
        until_date=end_date,
    )
    return {
        "start_date": start_date,
        "end_date": end_date,
        "lookback_days": effective_lookback,
        "day_windows": len(windows),
        "search_urls_count": len(searches),
        "searches": searches,
        "pending_conversations": pending_conversations,
        "indexed_creator_count": creator_plan["indexed_creator_count"],
        "creator_searches": creator_plan["creator_searches"],
    }


def main():
    parser = argparse.ArgumentParser(description="Sync NeurIPS 2026 Sydney food posts from X.")
    parser.add_argument("--ingest", type=pathlib.Path, help="Local JSON file of new X posts or thread bundles to ingest")
    parser.add_argument(
        "--approve-direct",
        action="store_true",
        help="Explicitly apply matched posts to venues_master.json instead of queuing in pending_review.json",
    )
    parser.add_argument("--backfill", action="store_true", help="Ignore stored per-query since_id watermarks when querying X API v2")
    parser.add_argument("--expand-conversations", action="store_true", help="Also expand pending conversations in data/watch_conversations.json via X API v2")
    parser.add_argument("--audit", action="store_true", help="Audit X coverage, gaps, pending conversations, and data invariants")
    parser.add_argument("--strict", action="store_true", help="Exit non-zero from --audit if invariants or data sync checks fail")
    parser.add_argument("--emit-harvest-plan", action="store_true", help="Print day-by-day X search URLs and pending threads to harvest")
    parser.add_argument("--emit-creator-check", action="store_true", help="Print indexed X creators and batched live search URLs for daily list-update checks")
    parser.add_argument("--days", type=int, default=2, help="Lookback days (>=1) for --emit-creator-check")
    parser.add_argument("--start", default=None, help="Optional start date YYYY-MM-DD for --emit-harvest-plan (defaults to --lookback-days ago)")
    parser.add_argument("--end", default=None, help="Exclusive end date YYYY-MM-DD for --emit-harvest-plan")
    parser.add_argument("--lookback-days", type=int, default=DEFAULT_LOOKBACK_DAYS, help="Rolling lookback days (>=7) for harvest plan & API backfill")
    args = parser.parse_args()

    if args.audit:
        report = run_audit()
        print(json.dumps(report, indent=2, ensure_ascii=False))
        if args.strict and (
            report["invariant_violations"]
            or report["fullstack_drift"]
            or report["unaccounted_seen_ids"]
        ):
            return 1
        return 0

    if args.emit_harvest_plan:
        plan = emit_harvest_plan(start_date=args.start, end_date=args.end, lookback_days=args.lookback_days)
        print(json.dumps(plan, indent=2, ensure_ascii=False))
        return 0

    if args.emit_creator_check:
        plan = emit_creator_check_plan(lookback_days=args.days)
        print(json.dumps(plan, indent=2, ensure_ascii=False))
        return 0

    posts = []
    if args.ingest:
        loaded = json.loads(args.ingest.read_text(encoding="utf-8"))
        if not isinstance(loaded, list):
            raise SystemExit("Ingest JSON must be a list of post objects.")
        posts = loaded
        print(f"Loaded {len(posts)} posts/bundles from {args.ingest}")
        summary = sync_posts(posts, approve_direct=args.approve_direct)
    else:
        token = os.environ.get("X_BEARER_TOKEN", "").strip()
        if not token:
            print("X_BEARER_TOKEN not set. Skipping live X API v2 fetch (no error).")
            print("To enable automatic 6-hour X polling in GitHub Actions, add X_BEARER_TOKEN in repo Settings -> Secrets -> Actions.")
            return 0
        sync_state = load_sync_state(DATA_DIR)
        creator_queries = build_indexed_creator_queries(extract_indexed_x_handles(DATA_DIR))
        posts, updated_watermarks = fetch_x_api_v2(
            token,
            query_since_ids=sync_state.get("query_since_ids"),
            backfill=args.backfill,
            lookback_days=args.lookback_days,
            extra_queries=creator_queries,
        )
        sync_state["query_since_ids"] = updated_watermarks
        sync_state["last_api_fetch_utc"] = utc_now_iso()
        save_sync_state(DATA_DIR, sync_state)
        print(f"Fetched {len(posts)} candidate posts from X API v2 (backfill={args.backfill})")
        summary = sync_posts(posts, approve_direct=args.approve_direct)
        exp_summary = expand_watched_conversations(token, approve_direct=args.approve_direct)
        summary["conversation_expansion"] = exp_summary

    print("Sync summary:", json.dumps(summary, ensure_ascii=False))
    build_site.build()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
