"""Revisit only automatically discovered public leads. Default is a production dry run."""
import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re

if __package__:
    from . import import_reviews as job, review_lab, review_articles, review_verification, review_relevance
else:
    import import_reviews as job
    import review_lab, review_articles, review_verification, review_relevance


def backlog(approved=False):
    cursor = None
    while True:
        data = job.post(dict(backlog=True, approved=approved, cursor=cursor))
        yield from data["page"]
        if data["isDone"]:
            break
        cursor = data["continueCursor"]


def prepare(row, datasets):
    if not row["candidates"]:
        row["candidates"] = list(review_lab.candidates(row["note"], datasets, row["city"]))[:30]
    row["venueHints"] = [h for h in row["venueHints"] if not re.search(
        r"\b(might just|food news|low-key|adelaide oval|city square|new two-pronged|to your favourite|\.com$)\b", h, re.I)]
    if row["candidates"] or row["venueHints"] or not row["note"].strip():
        return
    headline = row["note"].splitlines()[0] if row["note"] else ""
    title = headline.rsplit(" - ", 1)[0].removeprefix("First Look: ")
    if review_articles.GUIDE.search(title):
        return
    name = re.split(r"\s+(?:[|]|in |opens? |is serving |serves |has opened |comes to )", title, 1, flags=re.I)[0]
    if re.search(r"\b(viral|owner|this|after|opening|restaurant owner|aussie|forced|iconic|free|heading|cult|new|hidden|first|chain|classic)\b", name, re.I):
        return
    if 5 <= len(name) <= 50 and len(name.split()) <= 6 and name[0].isupper() and (
            name != title or re.search(r"cafe|kitchen|burger|bakery|bar|restaurant|diner", name, re.I)):
        row["venueHints"] = [name]


def process(entries, budget, local_ai=False, recheck=False):
    datasets = review_lab.social.load_city_datasets()
    if local_ai:
        review_relevance.classify(entries)
    rows = [job.normalize(r) for r in entries]
    for row in rows:
        prepare(row, datasets)
    children = [] if recheck else review_articles.enrich_articles(rows, budget)
    rows.extend(job.normalize(r) for r in children)
    # Stable rotation lets different restaurants receive the limited free searches.
    seed = str(int(datetime.now(timezone.utc).timestamp() // 21600))
    rows.sort(key=lambda r: (not bool(r["candidates"]), sha256((seed+r["url"]).encode()).digest()))
    if budget:
        job.enrich(rows)
    stats = review_verification.verify(rows, budget)
    for row in rows:
        row["reassessed"] = True
    print("Guide sections", len(children), "Verification", stats)
    return rows


def submit(rows, apply=False, recheck=False):
    counts = Counter()
    for i in range(0, len(rows), 10):
        counts.update(job.send(rows[i:i+10], not apply, recheck))
    print("Applied" if apply else "Preview", dict(counts))
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("all", "research", "weekly", "monthly", "daily"), default="all")
    parser.add_argument("--snapshot", type=Path)
    parser.add_argument("--prepared", type=Path)
    parser.add_argument("--save", type=Path)
    parser.add_argument("--budget", type=int, choices=range(13), default=4)
    parser.add_argument("--local-ai", action="store_true")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    recheck = args.mode == "monthly"
    if args.prepared:
        rows = json.loads(args.prepared.read_text(encoding="utf8"))
    else:
        entries = json.loads(args.snapshot.read_text(encoding="utf8")) if args.snapshot else list(backlog(recheck))
        if args.mode != "all":
            entries.sort(key=lambda r: (args.mode=="research" and r.get("category") not in ("research","guide","missing-date"),
                                        r.get("reviewedAt") or 0))
            if args.mode == "research":
                entries = entries[:40]
            elif args.mode == "daily":
                entries = [r for r in entries if r.get("category") != "revalidate"]
        rows = process(entries, args.budget, args.local_ai, recheck)
    if args.save:
        args.save.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf8")
    submit(rows, args.apply, recheck)


if __name__ == "__main__":
    main()
