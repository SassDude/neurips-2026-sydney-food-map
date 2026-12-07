# neurips-2026-sydney-food-map

Interactive zero-API-key Sydney dining atlas and Google My Maps KML/CSV/GeoJSON pack for NeurIPS 2026 attendees at ICC Sydney, hosted live on GitHub Pages (`https://sassdude.github.io/neurips-2026-sydney-food-map/`).

## Commands

- Rebuild `index.html`, `.kml`, `.csv`, and `.geojson` from `data/venues_master.json`, `data/thumbnails.json`, and `scripts/atlas_template.html`:
  `python scripts/build_site.py`
- Ingest new X posts locally and rebuild:
  `python scripts/sync_from_x.py --ingest <file.json>`
- Preview creator food map PNGs and hybrid X autopost copy without posting:
  `python scripts/autopost_x.py --dry-run --out-dir <dir>`
- Run live hybrid X autopost (spotlights for >=3 spots, batch roundups for 1-2 spots):
  `python scripts/autopost_x.py`

## Rules

- Keep this GitHub repository **public** so GitHub Pages hosting at `https://sassdude.github.io/neurips-2026-sydney-food-map/` stays live.
- Never commit `.env*`, `X_BEARER_TOKEN`, X OAuth 1.0a/2.0 write secrets (`X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_TOKEN_SECRET`, `X_USER_ACCESS_TOKEN`), API keys, or personal Google Account identifiers.
