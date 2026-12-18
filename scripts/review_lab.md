# Free review staging

Run from the project root with Python 3.10+. No installation or API keys required.

    python scripts/review_lab.py --benchmark
    python scripts/review_lab.py --discover sydney --firecrawl 2
    python scripts/review_lab.py --discover melbourne
    python scripts/review_lab.py --ingest links.txt --oembed 10 --firecrawl 5
    python -m unittest scripts.test_review_lab

Use one public URL per line, optionally followed by a pipe and notes. The existing Instagram and TikTok export parser also accepts JSON and ZIP. Omit network flags for offline imports. Discovery fetches RSS. The oEmbed budget covers TikTok and YouTube combined, plus up to the same number of TikTok short-link lookups. Use canonical post URLs when possible.

Firecrawl is opt-in. It sends eligible Instagram, TikTok and allowlisted editorial URLs without query strings or fragments to the anonymous endpoint. Use only for links you can share. No API credentials are loaded. The first error stops Firecrawl for that run. Limits apply per invocation. Cached content is reused. X links use supplied notes only.

Inspect data/review_lab/queue.json locally. Keep this ignored directory private. Run one writer at a time. Entries are keyed by post ID or article path. A candidate is a name or handle match, not a verified endorsement. Check the original, branch, creator, sponsorship and any price signals before using the existing publishing workflow. Editorial matches use headlines to avoid navigation text. Missing text and ambiguous matches need manual review. The local script does not publish directly.

The offline benchmark groups existing references by URL identity and checks whether a single text match is among the recorded venue associations. It uses stored titles and captions, not fresh provider calls or independently labelled ground truth.

## Discovery and moderation

    python scripts/review_lab.py --discover all --creators data/review_creators.json --export
    python scripts/review_lab.py --ingest links.txt --local-ai --export
    python -m unittest scripts.test_review_lab scripts.test_review_extract

The daily GitHub workflow uses fresh public RSS and YouTube feeds and retains a public-only artifact for two days. It becomes active on the default branch. Add YouTube channel IDs with a handle and city to the creator watchlist. Anonymous Firecrawl search rotates topics by day to find indexed Instagram and TikTok posts. The workflow makes at most four searches and two enrichment requests. Anonymous access can be rate limited. The creators.json artifact lists attributed public social discoveries. For a local run add --social-search all --firecrawl 2 to the discovery command.

Rules extract a limited multilingual food vocabulary, recommendation cues, possible venues and disclosure signals. The optional local model uses Ollama with qwen2.5:0.5b on loopback for new inputs. It falls back to rules on failure. Text mentions are suggestions. For offline speech recognition on authorized files see [local transcription](review_transcribe.md).

The local dashboard export includes the entire queue, including personal imports. Inspect and remove sensitive content before upload. Matches sort ahead of potential new venues. Uploading to /admin/reviews stores the supplied evidence in Convex. The production workflow imports its fresh public artifact automatically. Local exports remain manual. Existing source keys are skipped, including rejected entries.

Deploy the Convex schema and functions before the application. Set REVIEW_MODERATOR_IDS in Convex to comma-separated authenticated user IDs. Access defaults to nobody. Sign in on the atlas, open /admin/reviews and select the JSON file. Verify the creator, restaurant branch, disclosures and dishes against the source. Each source can be assigned to one venue. When no match exists the first extracted name becomes a private draft on import. Verify the address, suburb, coordinates, cuisine and price before approval. Approval creates or reuses a community venue and publishes the source in one transaction. Matching checks the catalog and latest 100 approved community venues in the city. A rejection stays private.

The Reviews tab displays approved links and dishes. It counts unique normalized author names across the last 100 approvals per venue and shows the latest ten links. The trends feed compares unique authors over two consecutive seven-day periods with up to 500 dated mentions per city. At least two current authors and a positive change are required. Disclosure flags exclude a source from both rankings. Name matching cannot establish creator independence.


## Daily import controls

The main-branch job sends batches of ten to the Convex HTTP action. Configure the same random REVIEW_DISCOVERY_TOKEN in GitHub Actions secrets and Convex. Set the repository variable REVIEW_IMPORT_ENABLED to 1 to import. Set it to 0 to stop uploads. The Convex variable REVIEW_AUTO_APPROVE must be 1 to publish automatically. Set it to 0 for queue-only imports. Preview a public export with python scripts/import_reviews.py path/to/dashboard.json using the token in the environment. Only --apply writes.

Automatic approval requires a named source from a monitored YouTube feed or eligible editorial coverage under 90 days old. The name and specific suburb must appear together. Promotional signals, closure language, ambiguous catalog matches and undated social search hits stay pending. Unknown names require a unique OpenStreetMap food venue with an address, cuisine, matching suburb, valid city coordinates and no nearby conflict. A failed map lookup leaves drafts pending. Map locations are credited to OpenStreetMap contributors. No price or dish recommendation is inferred.

Replays skip decisions and manual submissions. Undecided workflow entries can be reconsidered when map evidence becomes available. The dashboard shows 50 pending items at a time with matches and possible new venues first.
If Overpass is unavailable, the importer checks up to five names per city with Photon and verifies any exact match against current OpenStreetMap tags. Missing address or cuisine still blocks automatic creation.
