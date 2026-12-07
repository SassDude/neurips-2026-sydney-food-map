# Explore, Map, Filters & City Switching

Covers primary discovery surfaces across Sydney (`/`) and Melbourne (`/melbourne`).

## Sub-features

- **`EMF-01` Explore Feed (`SydneyTableApp.tsx`):** Mobile-first compact hero, Three view modes (`For You`, `By Time`, `A–Z`), Venue cards (`VenueCard.tsx`), and live open/closed badge calculation (`hours.ts`).
- **`EMF-02` Command Filter Bar (`CommandFilterBar.tsx`):** Search input, `Open Now`, `Near Me` (GPS), `Hot 30d`, `50% Deals`, `Tables Tonight`, cuisine chips, desktop `More Filters` popover, and mobile `Filters` bottom-sheet drawer (`ModalShell`).
- **`EMF-03` Taste Engine & Budget Lock (`taste.ts`):** `For You` personalized recommendations, `Not for me` thumbs-down persistence (`wg_disliked`), `Reset hidden`, and `≤ $$` budget lock (`wg_taste_prefs`).
- **`EMF-04` Interactive Map (`VectorClusterMap.tsx`):** MapLibre GL cluster/pin map synchronized with active city and filters.
- **`EMF-05` Multi-City Switching & Rollout (`cities.ts`, `CityAndTrends.tsx`):** `SYD` / `MEL` quick toggle, `/melbourne` route, and `CitySwitcherModal` expansion voting.
- **`EMF-06` Bench & Deals Tabs (`BenchAndListsViews.tsx`, `SocialTabs.tsx`):** `RestaurantBench` 0–100 leaderboard (`BenchView`) and First Table / EatClub partner hub (`DealsView`).

## How to get to it (user POV)

- **Explore / Map / Bench / Lists / Social / Deals:** Mobile fixed bottom bar (`nav[aria-label="Mobile quick navigation"]`) or desktop header tab strip.
- **For You / By Time / A–Z:** `[role="tab"]` pills at the top of the Explore feed.
- **City switch:** Header `SYD` / `MEL` pill toggle or `SYD · More` (`CitySwitcherModal`).
- **Command Palette:** Press `/` or `Cmd+K`, or tap `Search /` in desktop header.

## Driving it with Playwright

```powershell
npm --prefix fullstack run test:e2e:pw
```

- `fullstack/e2e/core-flows.spec.ts` verifies `/` and `/melbourne` load with `h1` and `article[role="button"]` cards, switches across `Bench`, `Deals`, and `Explore` on both desktop and mobile WebKit, and asserts `0` runtime errors.
- `fullstack/scripts/test-e2e-browser.mjs` verifies `For You` tab, `Not for me:` hiding (`wg_disliked`), `Reset hidden`, and `≤ $$` budget lock (`wg_taste_prefs`).

## Gotchas

- **Desktop vs. Mobile controls:** `+ Spot` and the `More Filters` popover are desktop (`>= 768px`) only; the `Filters` bottom-sheet drawer and `nav[aria-label="Mobile quick navigation"]` are mobile (`< 768px`) only.
- **Offline CI tiles:** Vector tile / `_vercel/insights` requests can fail when offline; Playwright error trackers intentionally ignore third-party tile/analytics console errors while failing on app errors.
- **Desktop filter popover (`CommandFilterBar.tsx`):** The desktop `More Filters` dropdown is an anchored `absolute` popover (`role="dialog"` without `aria-modal="true"`), not a full-screen modal.
