---
name: verify-wheresgood
description: End-to-end verification skill, feature map, and anti-feature-overlap contract for wheresgood.food (Next.js fullstack app, API/MCP, CLI, and static GitHub Pages atlas). Load before adding new UI surfaces or verifying code changes.
---

# verify-wheresgood

Project-local verification harness for `wheresgood.food`, modeled on the `pstack` verification-map pattern (`Launch -> Doctor -> Drive -> Evidence -> Cleanup & Maintain`).

## 1. Anti-Feature-Overlap Pre-Check (Run Before Coding)

Before creating any new modal, sheet, drawer, filter surface, route, API endpoint, or CLI subcommand:

1. Read [references/features/README.md](./references/features/README.md) and the relevant feature doc in `references/features/*.md`.
2. Reuse existing primitives rather than building a parallel flow:
   - **Dialogs / Sheets / Drawers / Lightboxes:** MUST wrap `<ModalShell>` in `fullstack/src/components/ModalShell.tsx` (never hand-roll `createPortal`, `overflow: hidden`, or `visualViewport` listeners).
   - **API & MCP queries:** Reuse `fullstack/src/lib/agent-query.ts` across `/api/v1/*` and `/api/mcp`.
   - **Public consumer skill:** Keep `skills/wheresgood-food/SKILL.md` strictly for external diners/agents querying `wheresgood.food`; keep internal QA docs here.

## 2. Doctor (Read-Only Readiness Checks)

Verify the local workspace before driving browser or server tests:

```powershell
node -v
Test-Path fullstack/node_modules
npm --prefix fullstack run typecheck
npm --prefix fullstack test
Test-Path fullstack/.next/BUILD_ID
```

- If `fullstack/node_modules` is missing: run `npm --prefix fullstack ci`.
- If `fullstack/.next/BUILD_ID` is missing or stale after edits: run `npm --prefix fullstack run build`.
- If Playwright browsers are missing: run `npm --prefix fullstack exec -- playwright install chromium webkit`.

## 3. Launch

- **Playwright automated server (preferred):** `playwright.config.ts` starts `npm run start -- -H 127.0.0.1 -p 3100` automatically when `PLAYWRIGHT_BASE_URL` is unset.
- **Manual production server check:**
  ```powershell
  npm --prefix fullstack run build
  npm --prefix fullstack run start -- -H 127.0.0.1 -p 3100
  ```
- **Target staging/production read-only synthetic check:** set `PLAYWRIGHT_BASE_URL=https://wheresgood.food` and run only `@synthetic` specs.

## 4. Drive (Progressive Disclosure)

Load **only** the feature map file(s) matching your change, or sweep top-to-bottom using `references/features/README.md`:

| Change Area | Feature Doc | Primary Verification Command |
| :--- | :--- | :--- |
| Modals, sheets, drawers, scroll lock, Safari fixes | [modals-and-sheets.md](./references/features/modals-and-sheets.md) | `npm --prefix fullstack run test:e2e:mobile` |
| Explore feed, filters, MapLibre map, City switcher, Deals, Bench | [explore-map-filters.md](./references/features/explore-map-filters.md) | `npm --prefix fullstack run test:e2e:pw` |
| Reviews, Passport, Food Wrapped, Lists, Meetups, `/share` | [social-lists-passport.md](./references/features/social-lists-passport.md) | `npm --prefix fullstack run test:e2e` & `test:e2e:pw` |
| `/api/v1/*`, `/api/mcp`, `cli/`, static Python atlas | [api-mcp-cli-static.md](./references/features/api-mcp-cli-static.md) | `npm --prefix fullstack run test:agent` & `node --test cli/test/cli.test.mjs` |

### Core Commands

```powershell
# Fast unit, security, agent, CLI, and Python regressions
npm --prefix fullstack run typecheck
npm --prefix fullstack test
npm --prefix fullstack run test:security
npm --prefix fullstack run test:agent
node --test cli/test/cli.test.mjs
python scripts/test_security_regressions.py -v
python -m unittest scripts/test_sync_from_x.py -v

# Real-browser Playwright QA (Desktop Chromium + Mobile WebKit iPhone 14)
npm --prefix fullstack run build
npm --prefix fullstack run test:e2e:mobile
npm --prefix fullstack run test:e2e:pw

# Existing 6-flow desktop CDP smoke suite
npm --prefix fullstack run test:e2e

# Read-only production synthetic smoke check (Mobile WebKit)
$env:PLAYWRIGHT_BASE_URL="https://wheresgood.food"; npm --prefix fullstack run test:e2e:synthetic
```

## 5. Evidence Requirements ("Prove It Works")

Never claim a UI or API fix works from code inspection alone:

1. Run the relevant check **after** your final edit and report raw passing output (never summarize away failures or skipped assertions).
2. For any modal, overlay, layout, or mobile change, `npm --prefix fullstack run test:e2e:mobile` (WebKit `iPhone 14`, `390x844`, `hasTouch: true`) MUST pass with:
   - `0` `pageerror` and `0` unexpected `console.error` events,
   - `document.elementFromPoint` hit-test passing on close (`×`) and primary action buttons,
   - backdrop tap dismissal passing,
   - `document.body.style.position === ""` and `window.scrollY` restored after close.

## 6. Cleanup & Upkeep (`maintain-verification-skill`)

- Playwright cleans up its own `webServer` process tree; if a manual `next start` was started, terminate it and do not leave `fullstack/playwright-report/`, `fullstack/test-results/`, or scratch files tracked in git.
- **Keep this skill alive:** whenever a PR adds, modifies, or removes a user-facing screen, modal, API endpoint, or CLI subcommand, update the matching `references/features/*.md` file in the same PR and merge/remove any obsolete or overlapping recipes.
