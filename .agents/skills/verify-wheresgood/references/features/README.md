# wheresgood.food Feature Map Index

Use this index for two jobs:

1. **Before building:** check whether a user-facing surface or primitive already exists so agents do not create overlapping modals, filter bars, or duplicate API routes.
2. **During QA:** follow the deterministic top-to-bottom regression sweep order below.

## Top-to-Bottom Regression Sweep Order

| Order | Surface | File | Scope |
| :---: | :--- | :--- | :--- |
| 1 | Modals, Sheets, Drawers & Lightbox | [modals-and-sheets.md](./modals-and-sheets.md) | All 14 `ModalShell` dialogs (`BookingModal`, `FeedbackModal`, `AuthModal`, etc.), iOS WebKit hit-testing, backdrop tap, nested stacking, fixed-body scroll restoration |
| 2 | Explore, Map, Filters & City Switching | [explore-map-filters.md](./explore-map-filters.md) | Mobile-first hero, `CommandFilterBar`, `For You` / `By Time` / `A–Z`, `VectorClusterMap`, Sydney (`/`) ↔ Melbourne (`/melbourne`), Command Palette, `BenchView`, `DealsView` |
| 3 | Social, Reviews, Lists, Passport & `/share` | [social-lists-passport.md](./social-lists-passport.md) | Zero-signup `?spots=` shortlists, Diner reviews & photos, `Been` passport & Food Wrapped OG PNG, Post-Visit Prompts, Shared Meal Invites, Collaborative Lists/Voting/Export/WatchList, `/t/[id]` group invites, `MeetupsView`, `TableMatchView`, `/share` |
| 4 | HTTP API, Remote MCP, CLI, X Bot & Static Atlas | [api-mcp-cli-static.md](./api-mcp-cli-static.md) | `/api/v1/*`, `/api/mcp`, `/api/x/*` mention bot, `cli/bin/wheresgood.mjs`, `scripts/build_site.py`, `scripts/sync_from_x.py`, `scripts/autopost_x.py`, GitHub workflows |

## Canonical Single-Primitive Rules

- **One Modal Primitive:** Every full-screen overlay, dialog, bottom-sheet, side drawer, or lightbox MUST render through `fullstack/src/components/ModalShell.tsx`. Enforced by `fullstack/scripts/test-security-regressions.mjs`.
- **One Filter Surface:** Do not add secondary filter drawers; extend `fullstack/src/components/CommandFilterBar.tsx`.
- **One Agent Query Engine:** `/api/v1/*` routes and `/api/mcp` tools share `fullstack/src/lib/agent-query.ts`.
- **One Public Agent Skill vs. One Repo QA Skill:** External dining skill lives in `skills/wheresgood-food/SKILL.md`; internal QA verification map lives in `.agents/skills/verify-wheresgood/`.
