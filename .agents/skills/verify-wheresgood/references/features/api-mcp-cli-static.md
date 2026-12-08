# HTTP API, Remote MCP, CLI & Static Atlas

Covers agent-facing read-only endpoints, the `wheresgood` CLI, and the Python static GitHub Pages pipeline.

## Sub-features

- **`AMC-01` Public REST API (`fullstack/src/app/api/v1/`):**
  - `GET /api/v1/meta` (cities, cuisines, neighborhoods, landmarks, dietary tags)
  - `GET /api/v1/venues` & `GET /api/v1/venues/[id]`
  - `GET /api/v1/pick` (mood/group/budget recommendations)
  - `GET /api/v1/lists` & `GET /api/v1/lists/[id]`
  - `GET /api/v1/graph` (people, creators, public lists, visited spots, place types & neighborhoods subgraph)
  - `GET /api/v1/itinerary` (day-by-day proximity itinerary)
  - `GET /api/v1/meetups`
- **`AMC-02` Remote MCP (`fullstack/src/app/api/mcp/route.ts`, `mcp-server.ts`):** JSON-RPC Streamable HTTP exposing `search_venues`, `get_venue`, `pick_spot`, `check_booking_slots`, `query_knowledge_graph`, `list_meetups`, `get_atlas_meta`, `list_public_lists`, `get_public_list`, `plan_itinerary` and `wheresgood://sydney/*` + `wheresgood://melbourne/*` resources.
- **`AMC-03` `wheresgood` CLI (`cli/bin/wheresgood.mjs`, `cli/src/cli.mjs`):** Commands `open`, `search`, `pick`, `venue`, `lists`, `list`, `itinerary`, `meetups`, `drops`, `requests`, `tweet`, `meta`, `skill`. Auto-outputs JSON on non-TTY.
- **`AMC-04` Static Atlas & X Autopost/Bot (`scripts/build_site.py`, `scripts/sync_from_x.py`, `scripts/sync_from_social.py`, `scripts/autopost_x.py`, `/api/x/*`):** Builds root `index.html`, `.kml`, `.csv`, `.geojson` from `data/venues_master.json`, `data/thumbnails.json`, and `scripts/atlas_template.html`, plus creator food-map autoposting and `@wheresgoodfood` mention bot endpoints (`/api/x/mentions/poll`, `/api/x/webhook`, `/api/x/simulate`).
- **`AMC-05` Security & CI Workflows (`.github/workflows/*.yml`):** `security-ci.yml`, `qa-e2e.yml`, `prod-synthetic-qa.yml`, `sync-x.yml`, `sync-social.yml`, `autopost-creators.yml`, `booking-link-audit.yml`, `seed-youtube-shorts.yml`, `publish-cli.yml`.

## How to get to it (user POV)

- **HTTP / MCP clients:** `https://wheresgood.food/api/v1/*` and `https://wheresgood.food/api/mcp` (or `http://127.0.0.1:3100/...` locally).
- **Terminal CLI:** `node cli/bin/wheresgood.mjs --api http://127.0.0.1:3100 open --near icc`.
- **Static site:** Root `index.html` served at `https://sassdude.github.io/neurips-2026-sydney-food-map/`.

## Driving it with Playwright & Test Runners

```powershell
# Agent API & MCP unit/integration suite
npm --prefix fullstack run test:agent

# CLI unit suite
node --test cli/test/cli.test.mjs

# Python static atlas, X sync & workflow YAML security regressions
python scripts/test_security_regressions.py -v
python -m unittest scripts/test_sync_from_x.py -v
python scripts/sync_from_x.py --audit --strict

# Live API & MCP assertions inside Playwright
npm --prefix fullstack run test:e2e:pw
```

## Gotchas

- **GitHub workflow YAML hardening (`scripts/test_security_regressions.py`):** Every file under `.github/workflows/*.yml` MUST have top-level `permissions: {}`, 40-char commit SHA pins on every `uses:`, `persist-credentials: false` on checkout, and **no** unquoted plain YAML scalars containing `: ` or trailing `:`.
- **Static `index.html` opaque `file://` origin:** `fullstack/src/lib/__tests__/static-atlas-file-origin.test.ts` tests booting root `index.html` when `localStorage` throws `SecurityError` and `maplibregl` is unavailable. Rebuild static assets with `python scripts/build_site.py` whenever `data/` or `scripts/atlas_template.html` changes.
- **Never edit `skills/wheresgood-food/SKILL.md` for internal QA rules:** That file is the public consumer skill returned by `npx wheresgood skill` and `https://wheresgood.food/skill.md`.
