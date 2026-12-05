# neurips-2026-sydney-food-map

Interactive zero-API-key Sydney dining atlas and Google My Maps KML/CSV/GeoJSON pack for NeurIPS 2026 attendees at ICC Sydney, hosted live on GitHub Pages (`https://sassdude.github.io/neurips-2026-sydney-food-map/`).

## Commands

- Rebuild `index.html`, `.kml`, `.csv`, and `.geojson` from `data/venues_master.json`, `data/thumbnails.json`, and `scripts/atlas_template.html`:
  `python scripts/build_site.py`
- Ingest new X posts locally and rebuild:
  `python scripts/sync_from_x.py --ingest <file.json>`

## Rules

- Keep this GitHub repository **public** so GitHub Pages hosting at `https://sassdude.github.io/neurips-2026-sydney-food-map/` stays live.
- Never commit `.env*`, `X_BEARER_TOKEN` / API keys, or personal Google Account identifiers.
