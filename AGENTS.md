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
- Fullstack checks (`fullstack/`):
  - `npm --prefix fullstack run typecheck`
  - `npm --prefix fullstack test`
  - `npm --prefix fullstack run test:security`
  - `npm --prefix fullstack run build`
  - `npm --prefix fullstack run test:e2e`
  - `npm --prefix fullstack run test:e2e:pw` (Chromium + Mobile WebKit QA; see `.agents/skills/verify-wheresgood/SKILL.md`)

## Rules

- Keep this GitHub repository **public** so GitHub Pages hosting at `https://sassdude.github.io/neurips-2026-sydney-food-map/` stays live.
- Never commit `.env*`, `X_BEARER_TOKEN`, X OAuth 1.0a/2.0 write secrets (`X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_TOKEN_SECRET`, `X_USER_ACCESS_TOKEN`), API keys, or personal Google Account identifiers.
- **iOS Safari Modal Rules (`fullstack/`):**
  - Render all modal dialogs, sheets, drawers, and lightboxes through `<ModalShell>` (`fullstack/src/components/ModalShell.tsx`) with semantic `layer` (`sheet` / `lightbox` / `modal` / `priority` / `auth` via `MODAL_LAYERS`) and mark scrollable card bodies with `data-modal-scroll="true"`.
  - Never mutate `document.documentElement.style.overflow` or `document.body.style.overflow` directly in components (scroll locking is handled in `fullstack/src/lib/modal-lock.ts`).
  - Never put `overflow-y-auto` on a `position: fixed` `inset-0` overlay or shift its `top` using `visualViewport.offsetTop`.
  - Never use `anim-arc-in` or unprefixed `backdrop-blur` on modal backdrops (prefix desktop blur, e.g., `sm:backdrop-blur-sm`); prefer `dvh` over `vh` inside `<ModalShell>`.
  - Always namespace sibling reset keys uniquely (e.g., ``key={`auth-${sessionResetKey}`}``, ``key={`calendar-${sessionResetKey}`}``) — never reuse a bare `key={sessionResetKey}` across sibling elements under the same parent, because duplicate keys corrupt React reconciliation and leave portaled modals orphaned in `document.body`.
