# NeurIPS 2026 Sydney Food Citation Atlas

Interactive, zero-API-key Sydney dining map and Google My Maps pack compiled from audited X/Twitter recommendation threads for NeurIPS 2026 attendees at ICC Sydney.

- **Live Interactive Map:** https://sassdude.github.io/neurips-2026-sydney-food-map/
- **Google My Maps KML (All 95 pins, 8 layers):** `neurips_2026_sydney_food_google_mymaps.kml`
- **Google My Maps KML (Top 10 + ICC only):** `neurips_2026_sydney_food_top10.kml`
- **CSV / GeoJSON:** `neurips_2026_sydney_food.csv` · `neurips_2026_sydney_food.geojson`

## Importing into Google My Maps

1. Download `neurips_2026_sydney_food_google_mymaps.kml` (or `neurips_2026_sydney_food_top10.kml`).
2. Open [mymaps.google.com](https://www.google.com/maps/d/) -> **Create a New Map** -> **Import** -> drop the `.kml` file.
3. Click **Share** to open it inside the Google Maps iOS/Android app.

> **Privacy note:** Public Google My Maps links display the owner's Google Account name. Use a secondary/project Google account if you share a My Maps URL publicly, or share the GitHub Pages interactive atlas URL directly (zero personal info attached).

## Automatic X (Twitter) Sync

This repo includes `scripts/sync_from_x.py` and a ready-to-enable GitHub Actions workflow template at `scripts/sync-x.workflow.yml` (runs every 6 hours, `0 */6 * * *`):

- **Automated cloud mode (X API v2):** Copy `scripts/sync-x.workflow.yml` to `.github/workflows/sync-x.yml` in the GitHub UI and add `X_BEARER_TOKEN` under **Settings -> Secrets and variables -> Actions**. The workflow automatically fetches new NeurIPS Sydney food posts, deduplicates against `seen_tweet_ids`, updates venue citations, rebuilds `index.html` + `.kml` + `.csv` + `.geojson`, and redeploys GitHub Pages.
- **Manual/Local ingest mode:** Run `python scripts/sync_from_x.py --ingest new_posts.json` locally and push.

## AI Agent Integration (Agent Skill, HTTP API, Remote MCP & CLI)

All agent interfaces are **read-only, zero-auth, and CORS-enabled** (`https://wheresgood.food`):

- **Agent Skill (zero npm publishing needed — Claude Code, Codex, Cursor, OpenCode):**
  ```bash
  npx skills add SassDude/neurips-2026-sydney-food-map --skill wheresgood-food
  ```
- **Remote MCP (Stateless Streamable HTTP):**
  ```json
  {
    "mcpServers": {
      "wheresgood": {
        "type": "http",
        "url": "https://wheresgood.food/api/mcp"
      }
    }
  }
  ```
- **Direct HTTP API & Discovery Docs:**
  - Endpoints: `/api/v1/venues`, `/api/v1/venues/{id}`, `/api/v1/pick`, `/api/v1/meetups`, `/api/v1/meta`
  - Discovery: [`https://wheresgood.food/llms.txt`](https://wheresgood.food/llms.txt) · [`https://wheresgood.food/skill.md`](https://wheresgood.food/skill.md)
- **CLI (`cli/`, zero dependencies, auto-JSON when non-TTY):**
  ```bash
  npx wheresgood open --near icc --cuisine ramen --max-walk 15
  # Or directly from this repo:
  node cli/bin/wheresgood.mjs pick --mood dinner --group 6 --count 3
  ```
