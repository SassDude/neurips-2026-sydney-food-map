"""Auto-sync new NeurIPS 2026 Sydney food recommendations from X (Twitter).

Supports two clean, sanctioned modes (never bypasses anti-bot/Cloudflare gates):
  1. Official X API v2 Recent Search: set X_BEARER_TOKEN env var (runs automatically
     every 6 hours in GitHub Actions).
  2. Local JSON ingest: `python scripts/sync_from_x.py --ingest new_posts.json`
     where `new_posts.json` is a list of `{id, handle, url, text}` objects.

Matched venues increment their citation count & append the source @handle link;
unmatched posts containing dining keywords are queued in data/pending_review.json
so new venues can be verified and geocoded cleanly without false positives.
"""
import argparse
import datetime
import json
import os
import pathlib
import re
import sys
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
sys.path.insert(0, str(ROOT / "scripts"))
import build_site

SATIRE_PATTERNS = [
    r"\bmcdonald'?s\b.*\bmacca'?s\b.*\bfine dining\b",
    r"\bkangaroo\s+uber\b",
    r"\bdrop\s+bear\b",
    r"\bshrimp\s+on\s+the\s+barbie\b",
]

X_QUERIES = [
    '(NeurIPS OR #NeurIPS2026) Sydney (food OR restaurant OR coffee OR brunch OR dinner OR cafe OR eat OR steak OR ramen OR bakery) -is:retweet lang:en',
    '"ICC Sydney" (food OR coffee OR lunch OR dinner OR restaurant) -is:retweet lang:en',
]


def is_satire(text: str) -> bool:
    low = text.lower()
    return any(re.search(pat, low) for pat in SATIRE_PATTERNS)


def fetch_x_api_v2(bearer_token: str, since_id: str | None = None):
    tweets = {}
    users = {}
    for query in X_QUERIES:
        params = {
            "query": query,
            "max_results": 50,
            "tweet.fields": "created_at,public_metrics,author_id",
            "expansions": "author_id",
            "user.fields": "username,name",
        }
        if since_id:
            params["since_id"] = since_id
        url = "https://api.twitter.com/2/tweets/search/recent?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(
            url,
            headers={
                "Authorization": f"Bearer {bearer_token}",
                "User-Agent": "NeurIPS2026SydneyFoodAtlas/1.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                payload = json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="ignore")[:300]
            print(f"X API HTTP {e.code} for query: {body}")
            continue
        except Exception as e:
            print(f"X API request error: {e}")
            continue

        for u in payload.get("includes", {}).get("users", []):
            users[u["id"]] = u.get("username", "unknown")
        for t in payload.get("data", []):
            tid = str(t["id"])
            uname = users.get(t.get("author_id"), "unknown")
            handle = f"@{uname}" if not uname.startswith("@") else uname
            tweets[tid] = {
                "id": tid,
                "handle": handle,
                "url": f"https://x.com/{uname}/status/{tid}",
                "text": t.get("text", ""),
                "created_at": t.get("created_at", ""),
            }
    return list(tweets.values())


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


def sync_posts(posts: list) -> dict:
    master_path = DATA_DIR / "venues_master.json"
    master = json.loads(master_path.read_text(encoding="utf-8"))
    seen = set(str(x) for x in master.get("seen_tweet_ids", []))
    venues = master["venues"]

    pending_path = DATA_DIR / "pending_review.json"
    pending = json.loads(pending_path.read_text(encoding="utf-8")) if pending_path.exists() else []
    pending_ids = {str(p.get("id")) for p in pending}

    new_threads = 0
    new_mentions = 0
    queued_for_review = 0

    for post in posts:
        tid = str(post["id"])
        if tid in seen:
            continue
        text = post.get("text", "")
        if not text or is_satire(text):
            seen.add(tid)
            continue

        handle = post["handle"]
        if not handle.startswith("@"):
            handle = "@" + handle
        url = post.get("url") or f"https://x.com/{handle.lstrip('@')}/status/{tid}"

        matched = match_venues_in_text(text, venues)
        if matched:
            any_added = False
            for v in matched:
                existing_handles = {h["handle"].lower() for h in v["handles"]}
                if handle.lower() not in existing_handles:
                    v["handles"].append({"handle": handle, "url": url})
                    v["citations"] = len(v["handles"])
                    new_mentions += 1
                    any_added = True
            if any_added:
                new_threads += 1
            seen.add(tid)
        else:
            if tid not in pending_ids:
                pending.append({
                    "id": tid,
                    "handle": handle,
                    "url": url,
                    "text": text[:400],
                    "discovered_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                })
                pending_ids.add(tid)
                queued_for_review += 1
            seen.add(tid)

    now_utc = datetime.datetime.now(datetime.timezone.utc)
    sydney_now = now_utc + datetime.timedelta(hours=11)
    master["seen_tweet_ids"] = sorted(seen)
    master["thread_count"] = int(master.get("thread_count", 39)) + new_threads
    master["last_synced_utc"] = now_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
    master["last_synced_label"] = sydney_now.strftime("%b %d, %Y").replace(" 0", " ")

    master_path.write_text(json.dumps(master, indent=2, ensure_ascii=False), encoding="utf-8")
    if queued_for_review > 0 or pending_path.exists():
        pending_path.write_text(json.dumps(pending[-100:], indent=2, ensure_ascii=False), encoding="utf-8")

    return {
        "new_threads": new_threads,
        "new_mentions": new_mentions,
        "queued_for_review": queued_for_review,
        "total_threads": master["thread_count"],
    }


def main():
    parser = argparse.ArgumentParser(description="Sync NeurIPS 2026 Sydney food posts from X.")
    parser.add_argument("--ingest", type=pathlib.Path, help="Local JSON file of new X posts to ingest")
    args = parser.parse_args()

    posts = []
    if args.ingest:
        posts = json.loads(args.ingest.read_text(encoding="utf-8"))
        print(f"Loaded {len(posts)} posts from {args.ingest}")
    else:
        token = os.environ.get("X_BEARER_TOKEN", "").strip()
        if not token:
            print("X_BEARER_TOKEN not set. Skipping live X API v2 fetch (no error).")
            print("To enable automatic 6-hour X polling in GitHub Actions, add X_BEARER_TOKEN in repo Settings -> Secrets -> Actions.")
            return 0
        master = json.loads((DATA_DIR / "venues_master.json").read_text(encoding="utf-8"))
        seen_numeric = [int(x) for x in master.get("seen_tweet_ids", []) if str(x).isdigit()]
        since_id = str(max(seen_numeric)) if seen_numeric else None
        posts = fetch_x_api_v2(token, since_id=since_id)
        print(f"Fetched {len(posts)} candidate posts from X API v2 (since_id={since_id})")

    summary = sync_posts(posts)
    print("Sync summary:", json.dumps(summary))
    build_site.build()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
