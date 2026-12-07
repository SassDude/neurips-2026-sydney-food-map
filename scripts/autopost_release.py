"""Automated @wheresgoodfood release announcements when new features ship to main.

Reuses XApiV2Client, weighted tweet length rules, atomic file persistence, and
UTC timestamp helpers from scripts/autopost_x.py. Filters out maintenance commits
and data/docs-only syncs (creator/venue drops are handled by autopost_x.py),
sanitizes PR/commit copy for public X posts, dedupes by commit SHA & PR number,
and enforces a rolling 24-hour release tweet cap in data/release_autopost_state.json.
"""
from __future__ import annotations

import argparse
import datetime
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
DEFAULT_STATE_PATH = DATA_DIR / "release_autopost_state.json"
SITE_URL = "https://wheresgood.food"
MAX_RELEASE_POSTS_PER_24H = 3

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import autopost_x

NON_FEATURE_PATH_PREFIXES = ("data/", "feedback/", "docs/", ".github/")
NON_FEATURE_EXACT_FILES = frozenset({"index.html", "README.md", "AGENTS.md"})
NON_FEATURE_SUFFIXES = (".md", ".kml", ".csv", ".geojson")

ANNOUNCE_LABELS = frozenset({"announce", "release-tweet"})

SUPPRESS_RE = re.compile(r"\[(?:no-tweet|skip\s+tweet|skip\s+ci)\]", re.IGNORECASE)
FEAT_PREFIX_RE = re.compile(r"^feat(?:\([^)]+\))?!?:\s+(.+)$", re.IGNORECASE)
MAINT_PREFIX_RE = re.compile(
    r"^(?:chore|fix|docs|ci|test|refactor|style|perf|build|revert)(?:\([^)]+\))?!?:\s+",
    re.IGNORECASE,
)

PR_NUMBER_SUFFIX_RE = re.compile(r"\s*\(#\d+\)\s*$")
MD_IMAGE_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
MD_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]+\)")
HTML_TAG_RE = re.compile(r"<[^>]+>")
INLINE_CODE_RE = re.compile(r"`([^`]+)`")
EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
SECRET_TOKEN_RE = re.compile(
    r"\b(?:ghp_[A-Za-z0-9]{10,}|gho_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}"
    r"|sk_(?:live|test)_[A-Za-z0-9]{10,}|re_[A-Za-z0-9_]{10,}"
    r"|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]+)?)\b"
)
MENTION_RE = re.compile(r"(?<![A-Za-z0-9_])@([A-Za-z0-9_]{1,30})")
RAW_URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
INTERNAL_NOISE_RE = re.compile(
    r"(?:\.(?:ts|tsx|mjs|js|py|yml|yaml|json|css)\b|"
    r"\b(?:convex|scripts|fullstack|\.github)/|"
    r"\b(?:typecheck|vitest|playwright|unittest|migration|regression|sha-?pinned|"
    r"eslint|tsc\b|npm\s+run|vercel\s+preview)\b)",
    re.IGNORECASE,
)


def default_state() -> dict:
    return {
        "schema_version": 1,
        "baseline_commit": "22162e9",
        "posted_commits": ["22162e9"],
        "posted_prs": [],
        "post_history": [],
    }


def _normalize_state(raw: dict | None) -> dict:
    base = default_state()
    if not isinstance(raw, dict):
        return base

    commits: list[str] = []
    seen_commits: set[str] = set()
    for item in raw.get("posted_commits") or []:
        s = str(item).strip().lower()
        if re.fullmatch(r"[0-9a-f]{7,40}", s) and s not in seen_commits:
            seen_commits.add(s)
            commits.append(s)

    prs: list[int] = []
    seen_prs: set[int] = set()
    for item in raw.get("posted_prs") or []:
        try:
            num = int(item)
        except (TypeError, ValueError):
            continue
        if num > 0 and num not in seen_prs:
            seen_prs.add(num)
            prs.append(num)

    history: list[dict] = []
    seen_tweet_ids: set[str] = set()
    for entry in raw.get("post_history") or []:
        if not isinstance(entry, dict):
            continue
        tid = str(entry.get("tweet_id") or "").strip()
        if tid and tid in seen_tweet_ids:
            continue
        if tid:
            seen_tweet_ids.add(tid)
        history.append(dict(entry))

    return {
        "schema_version": 1,
        "baseline_commit": str(raw.get("baseline_commit") or base["baseline_commit"]),
        "posted_commits": commits,
        "posted_prs": prs,
        "post_history": history,
    }


def load_state(path: pathlib.Path = DEFAULT_STATE_PATH) -> dict:
    if not path.exists():
        return default_state()
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default_state()
    return _normalize_state(parsed)


def save_state(path: pathlib.Path, state: dict) -> None:
    normalized = _normalize_state(state)
    autopost_x._atomic_write_text(
        path, json.dumps(normalized, indent=2, ensure_ascii=False) + "\n"
    )


def merge_states(local_state: dict, remote_state: dict) -> dict:
    local = _normalize_state(local_state)
    remote = _normalize_state(remote_state)

    commits = list(local["posted_commits"])
    for c in remote["posted_commits"]:
        if c not in commits:
            commits.append(c)

    prs = list(local["posted_prs"])
    for p in remote["posted_prs"]:
        if p not in prs:
            prs.append(p)

    history = list(local["post_history"])
    seen_keys = {
        (str(e.get("commit_sha") or ""), str(e.get("tweet_id") or ""))
        for e in history
    }
    for entry in remote["post_history"]:
        k = (str(entry.get("commit_sha") or ""), str(entry.get("tweet_id") or ""))
        if k not in seen_keys:
            seen_keys.add(k)
            history.append(entry)

    history.sort(key=lambda e: str(e.get("posted_at") or ""))
    return {
        "schema_version": 1,
        "baseline_commit": local.get("baseline_commit") or remote.get("baseline_commit") or "22162e9",
        "posted_commits": commits,
        "posted_prs": prs,
        "post_history": history,
    }


def count_recent_posts_24h(
    state: dict, now_dt: datetime.datetime | None = None
) -> int:
    now = now_dt or autopost_x.utc_now()
    cutoff = now - datetime.timedelta(hours=24)
    count = 0
    for entry in state.get("post_history") or []:
        if not isinstance(entry, dict):
            continue
        dt = autopost_x._parse_utc_iso(entry.get("posted_at"))
        if dt and dt >= cutoff:
            count += 1
    return count


def _is_non_feature_path(path_str: str) -> bool:
    p = path_str.replace("\\", "/").strip().lstrip("./")
    if not p:
        return True
    if p in NON_FEATURE_EXACT_FILES:
        return True
    if p.startswith(NON_FEATURE_PATH_PREFIXES):
        return True
    if p.lower().endswith(NON_FEATURE_SUFFIXES):
        return True
    return False


def is_release_worthy_commit(
    subject: str,
    body: str = "",
    changed_files: list[str] | tuple[str, ...] = (),
    pr_title: str = "",
    pr_labels: list[str] | tuple[str, ...] = (),
    force: bool = False,
) -> tuple[bool, str]:
    """Return (eligible, reason) for whether a commit/PR should trigger a release tweet."""
    clean_subject = (subject or "").strip()
    clean_pr_title = (pr_title or "").strip()
    clean_body = (body or "").strip()
    normalized_labels = {
        str(lbl).strip().lower() for lbl in (pr_labels or ()) if str(lbl).strip()
    }
    has_announce_label = bool(ANNOUNCE_LABELS & normalized_labels)

    if not force:
        for text_blob in (clean_subject, clean_pr_title, clean_body):
            if SUPPRESS_RE.search(text_blob):
                return False, "suppressed_by_tag"

    effective_title = clean_pr_title or clean_subject
    if not effective_title and not force and not has_announce_label:
        return False, "empty_title"

    if not force and not has_announce_label:
        if MAINT_PREFIX_RE.match(effective_title):
            return False, "non_feature_prefix"
        if not FEAT_PREFIX_RE.match(effective_title):
            return False, "missing_feat_prefix"

    files = [str(f).strip() for f in (changed_files or ()) if str(f).strip()]
    if files and not force and not has_announce_label:
        if all(_is_non_feature_path(p) for p in files):
            return False, "non_feature_paths_only"

    return True, "eligible"


def sanitize_release_text(text: str) -> str:
    """Sanitize commit/PR prose for safe public X posting."""
    s = str(text or "")
    s = s.replace("\r\n", "\n").replace("\r", "\n")
    s = MD_IMAGE_RE.sub("", s)
    s = MD_LINK_RE.sub(r"\1", s)
    s = HTML_TAG_RE.sub("", s)
    s = INLINE_CODE_RE.sub(r"\1", s)
    s = EMAIL_RE.sub("", s)
    s = SECRET_TOKEN_RE.sub("", s)
    s = RAW_URL_RE.sub("", s)

    def _replace_mention(match: re.Match) -> str:
        handle = match.group(1)
        if handle.lower() == "wheresgoodfood":
            return "@wheresgoodfood"
        return handle

    s = MENTION_RE.sub(_replace_mention, s)
    s = PR_NUMBER_SUFFIX_RE.sub("", s)
    s = " ".join(s.split()).strip()
    return s


def _clean_headline(raw_title: str) -> str:
    stripped = (raw_title or "").strip()
    m = FEAT_PREFIX_RE.match(stripped)
    if m:
        stripped = m.group(1).strip()
    cleaned = sanitize_release_text(stripped).rstrip(".!?;:")
    if cleaned:
        cleaned = cleaned[0].upper() + cleaned[1:]
    return cleaned or "New updates live"


def extract_user_highlights(
    pr_body: str = "",
    commit_body: str = "",
    *,
    max_highlights: int = 2,
) -> list[str]:
    """Extract up to max_highlights short user-facing bullets from PR or commit body."""
    source_text = ""
    if pr_body and pr_body.strip():
        summary_match = re.search(
            r"^##\s*Summary\s*$([\s\S]*?)(?:^##\s|\Z)",
            pr_body,
            flags=re.MULTILINE | re.IGNORECASE,
        )
        source_text = summary_match.group(1) if summary_match else pr_body
    elif commit_body and commit_body.strip():
        source_text = commit_body

    if not source_text:
        return []

    highlights: list[str] = []
    seen_lower: set[str] = set()
    for raw_line in source_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if re.match(r"^[-*]\s+\[[ xX]\]\s+", line):
            continue
        bullet_m = re.match(r"^(?:[-*•]|(?:\d+\.))\s+(.+)$", line)
        if not bullet_m:
            continue
        candidate_raw = bullet_m.group(1).strip()
        if INTERNAL_NOISE_RE.search(candidate_raw):
            continue
        clean = sanitize_release_text(candidate_raw)
        clean = re.sub(r"^(?:added|adds|added support for|implemented)\s+", "", clean, flags=re.IGNORECASE).strip()
        clean = clean.rstrip(".")
        if len(clean) < 12:
            continue
        if len(clean) > 90:
            clean = clean[:89].rstrip(" ,;:-") + "…"
        low = clean.lower()
        if low in seen_lower:
            continue
        seen_lower.add(low)
        highlights.append(clean[0].upper() + clean[1:])
        if len(highlights) >= max_highlights:
            break
    return highlights


def truncate_to_weighted_limit(text: str, max_weighted: int) -> str:
    """Truncate text cleanly at word boundary with ellipsis so weighted_tweet_len <= max_weighted."""
    s = str(text or "").strip()
    if autopost_x.weighted_tweet_len(s) <= max_weighted:
        return s
    if max_weighted <= 1:
        return "…"[:max_weighted]

    candidate = s
    while candidate and autopost_x.weighted_tweet_len(candidate + "…") > max_weighted:
        if " " in candidate:
            candidate = candidate.rsplit(" ", 1)[0].rstrip(" ,;:-")
        else:
            candidate = candidate[:-1]
    if not candidate:
        raw = s
        while raw and autopost_x.weighted_tweet_len(raw + "…") > max_weighted:
            raw = raw[:-1]
        return (raw + "…") if raw else ""
    return candidate + "…"


def _infer_release_url(headline: str, highlights: list[str]) -> str:
    combined = " ".join([headline, *highlights]).lower()
    if "melbourne" in combined and "sydney" not in combined:
        return f"{SITE_URL}/melbourne"
    if "sheet" in combined or "google maps" in combined or "kml" in combined:
        return f"{SITE_URL}/sheets"
    if "meetup" in combined or "table drop" in combined:
        return f"{SITE_URL}/?tab=meetups"
    return SITE_URL


def build_release_tweet(
    headline_raw: str,
    highlights: list[str] | None = None,
    *,
    url: str | None = None,
) -> str:
    """Compose a concise feature release tweet strictly within X's 280 weighted chars."""
    headline = _clean_headline(headline_raw)
    clean_highlights = [
        sanitize_release_text(h).rstrip(".")
        for h in (highlights or [])
        if sanitize_release_text(h)
    ][:2]
    target_url = (url or _infer_release_url(headline, clean_highlights)).strip() or SITE_URL
    footer = f"Try it live: {target_url}"
    prefix = "Just shipped on wheresgood.food: "

    for count in (len(clean_highlights), 1, 0):
        subset = clean_highlights[:count]
        body_lines = [prefix + headline]
        if subset:
            body_lines.append("")
            for item in subset:
                body_lines.append(f"• {item}")
        body_lines.extend(["", footer])
        tweet = "\n".join(body_lines)
        if autopost_x.weighted_tweet_len(tweet) <= autopost_x.MAX_TWEET_WEIGHTED_CHARS:
            return tweet

    reserved = autopost_x.weighted_tweet_len(prefix + "\n\n" + footer)
    budget = max(12, autopost_x.MAX_TWEET_WEIGHTED_CHARS - reserved)
    fitted_headline = truncate_to_weighted_limit(headline, budget)
    return f"{prefix}{fitted_headline}\n\n{footer}"


def _run_git(args: list[str]) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=True,
    )
    return proc.stdout


def inspect_commit(commit_ref: str) -> dict:
    raw = _run_git(["show", "-s", "--format=%H%n%s%n%b", commit_ref])
    lines = raw.splitlines()
    sha = lines[0].strip().lower() if lines else ""
    subject = lines[1].strip() if len(lines) > 1 else ""
    body = "\n".join(lines[2:]).strip() if len(lines) > 2 else ""

    files_raw = _run_git(
        ["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", commit_ref]
    )
    changed_files = [
        ln.strip() for ln in files_raw.splitlines() if ln.strip()
    ]
    return {
        "sha": sha,
        "short_sha": sha[:7],
        "subject": subject,
        "body": body,
        "changed_files": changed_files,
    }


def _load_pr_metadata(pr_json_path: pathlib.Path | None) -> dict:
    if not pr_json_path or not pr_json_path.exists():
        return {}
    raw = pr_json_path.read_text(encoding="utf-8").strip()
    if not raw:
        return {}
    parsed = json.loads(raw)
    if isinstance(parsed, list):
        parsed = parsed[0] if parsed else {}
    if not isinstance(parsed, dict):
        return {}

    labels_raw = parsed.get("labels") or []
    labels: list[str] = []
    for item in labels_raw:
        if isinstance(item, dict) and item.get("name"):
            labels.append(str(item["name"]))
        elif isinstance(item, str):
            labels.append(item)

    pr_num_raw = parsed.get("number")
    pr_number = int(pr_num_raw) if isinstance(pr_num_raw, int) and pr_num_raw > 0 else None
    return {
        "number": pr_number,
        "title": str(parsed.get("title") or "").strip(),
        "body": str(parsed.get("body") or "").strip(),
        "labels": labels,
    }


def _is_already_posted(state: dict, commit_sha: str, pr_number: int | None) -> bool:
    sha_low = commit_sha.lower()
    short_low = sha_low[:7]
    for recorded in state.get("posted_commits") or []:
        r = str(recorded).lower()
        if r == sha_low or (short_low and r.startswith(short_low)) or (len(r) >= 7 and sha_low.startswith(r)):
            return True
    if pr_number is not None and pr_number in (state.get("posted_prs") or []):
        return True
    return False


def run_release_autopost(
    *,
    commit_ref: str = "HEAD",
    state_path: pathlib.Path = DEFAULT_STATE_PATH,
    pr_json_path: pathlib.Path | None = None,
    dry_run: bool = False,
    force: bool = False,
    max_per_24h: int = MAX_RELEASE_POSTS_PER_24H,
    client: autopost_x.XApiV2Client | None = None,
    now_utc: datetime.datetime | None = None,
) -> dict:
    now = now_utc or autopost_x.utc_now()
    commit = inspect_commit(commit_ref)
    pr_meta = _load_pr_metadata(pr_json_path)
    state = load_state(state_path)

    pr_number: int | None = pr_meta.get("number")
    pr_title: str = pr_meta.get("title") or ""
    pr_body: str = pr_meta.get("body") or ""
    pr_labels: list[str] = pr_meta.get("labels") or []

    if not pr_number:
        subj_pr = re.search(r"\(#(\d+)\)\s*$", commit["subject"])
        if subj_pr:
            pr_number = int(subj_pr.group(1))

    summary: dict = {
        "mode": "dry_run" if dry_run else "live",
        "dry_run": dry_run,
        "commit_sha": commit["sha"],
        "short_sha": commit["short_sha"],
        "pr_number": pr_number,
        "eligible": False,
        "posted": False,
        "skipped_reason": None,
        "tweet_text": None,
        "weighted_length": 0,
        "tweet_id": None,
    }

    if not force and _is_already_posted(state, commit["sha"], pr_number):
        summary["skipped_reason"] = "already_posted"
        return summary

    eligible, reason = is_release_worthy_commit(
        commit["subject"],
        commit["body"],
        commit["changed_files"],
        pr_title=pr_title,
        pr_labels=pr_labels,
        force=force,
    )
    summary["eligible"] = eligible
    if not eligible:
        summary["skipped_reason"] = reason
        return summary

    recent_24h = count_recent_posts_24h(state, now)
    if not force and recent_24h >= max(1, int(max_per_24h)):
        summary["skipped_reason"] = "rate_limit_24h"
        return summary

    headline_source = pr_title or commit["subject"]
    highlights = extract_user_highlights(pr_body, commit["body"])
    tweet_text = build_release_tweet(headline_source, highlights)
    summary["tweet_text"] = tweet_text
    summary["weighted_length"] = autopost_x.weighted_tweet_len(tweet_text)

    if dry_run:
        return summary

    active_client = client or autopost_x.XApiV2Client.from_env()
    if active_client is None:
        summary["skipped_reason"] = "missing_credentials"
        return summary

    posted = active_client.create_tweet(tweet_text)
    tweet_id = str(posted.get("id") or "").strip() or None
    summary["posted"] = True
    summary["tweet_id"] = tweet_id

    if commit["sha"] and commit["sha"] not in state["posted_commits"]:
        state["posted_commits"].append(commit["sha"])
    if commit["short_sha"] and commit["short_sha"] not in state["posted_commits"]:
        state["posted_commits"].append(commit["short_sha"])
    if pr_number is not None and pr_number not in state["posted_prs"]:
        state["posted_prs"].append(pr_number)

    state["post_history"].append(
        {
            "commit_sha": commit["sha"],
            "short_sha": commit["short_sha"],
            "pr_number": pr_number,
            "tweet_id": tweet_id,
            "text": tweet_text,
            "posted_at": autopost_x.utc_now_iso(now),
        }
    )
    save_state(state_path, state)
    return summary


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Auto-tweet newly shipped feature releases for wheresgood.food."
    )
    parser.add_argument("--commit", default="HEAD", help="Git commit SHA or ref to evaluate (default: HEAD)")
    parser.add_argument("--state-path", type=pathlib.Path, default=DEFAULT_STATE_PATH, help="Path to release_autopost_state.json")
    parser.add_argument("--merge-state", type=pathlib.Path, default=None, help="Optional remote state JSON to merge before running")
    parser.add_argument("--merge-only", action="store_true", help="Merge --merge-state into --state-path and exit without evaluating commit")
    parser.add_argument("--pr-json", type=pathlib.Path, default=None, help="Optional JSON file containing PR metadata {number, title, body, labels}")
    parser.add_argument("--dry-run", action="store_true", help="Preview formatted release tweet without posting or modifying state")
    parser.add_argument("--force", action="store_true", help="Bypass commit-prefix, path, dedupe, and 24h cap filters")
    parser.add_argument("--max-per-24h", type=int, default=MAX_RELEASE_POSTS_PER_24H, help="Maximum live release tweets allowed per rolling 24h")
    parser.add_argument("--summary-json", type=pathlib.Path, default=None, help="Optional output path for JSON run summary")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if args.merge_state and args.merge_state.exists():
        local = load_state(args.state_path)
        remote = load_state(args.merge_state)
        merged = merge_states(local, remote)
        save_state(args.state_path, merged)
        if args.merge_only:
            return 0

    summary = run_release_autopost(
        commit_ref=args.commit,
        state_path=args.state_path,
        pr_json_path=args.pr_json,
        dry_run=args.dry_run,
        force=args.force,
        max_per_24h=args.max_per_24h,
    )
    if args.summary_json:
        autopost_x._atomic_write_text(
            args.summary_json,
            json.dumps(summary, indent=2, ensure_ascii=False) + "\n",
        )
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
