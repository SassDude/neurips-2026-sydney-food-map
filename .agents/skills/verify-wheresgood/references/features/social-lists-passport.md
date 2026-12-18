# Social, Reviews, Lists, Passport & `/share`

Covers community dining interactions, personal tracking, and link ingestion.

## Sub-features

- **`SLP-01` Diner Reviews & Photos (`VenueSheet.tsx`, `image-upload.ts`):** Star rating (`1`–`5`), review text, `Would Go Again` / `Maybe` / `Pass`, standout dishes (`+ Dish`), live wait tier (`Walk-in`, etc.), and photo upload preview + Convex/local persistence.
- **`SLP-02` Visit Passport, Searchable Visited Personalization & Food Wrapped (`BenchAndListsViews.tsx`, `/api/og`):** `Been (N)` header pill / `Lists` passport (`Places You've Gone`), live multi-token search, `🗺 Google Tracked` filter & 5-mode sort, inline `1`–`5★` rating & remove controls for taste profile calibration, collapsible `Sync from Google Maps` (Timeline `timelineObjects`/`semanticSegments` & `Reviews.json` preview-first import as `google_import`), `Share My Food Wrapped` rendering `1200×630` PNG via `/api/og?mode=passport`.
- **`SLP-03` Post-Visit Prompts & Service Worker (`visit-prompts.ts`, `public/sw.js`):** `Test Prompt` trigger, `Post-Visit Review Prompt` quick `5★` launcher into `VenueSheet`, and `/sw.js` `OPEN_REVIEW_PROMPT` support.
- **`SLP-04` Shared Meal Invites (`visits.ts`):** Deep-link `/?shared_meal=<venue>&host=<name>&dishes=<list>` banner -> `Confirm I Ate Here` -> opens `VenueSheet` pre-tagged with companion & dishes.
- **`SLP-05` Lists, Google Saved Places Sync, Knowledge Graph, Collab, Voting, Export & Watch Tour (`ListsView`, `KnowledgeGraphView`, `ListBuilder`, `ListCollabModal`, `ListExportModal`, `WatchListModal`):** Create lists, preview-first multi-file Google Takeout Saved Places (CSV/JSON/KML) & shared Maps URL sync into `My Saved Places`, interactive Pan & Zoom Dining Knowledge Graph connecting people, creators, lists, visited spots, taste-twin recommendations & place types, zero-signup `?spots=` shortlist sharing, vote spots, co-edit invite codes, KML/CSV/Google Maps Route/Day-by-Day Itinerary export, and swipeable TikTok/IG/YouTube `WatchListModal`.
- **`SLP-06` Meetups, `/t/[id]` & Table Match (`MeetupsView.tsx`, `TableMatchView.tsx`, `/t/[id]`):** Calendar-aware (`Free` / `Conflict`) meetup RSVPs, auto-RSVP gate, waitlist alerts, `/t/[id]` short invite links + OG cards, X/Bluesky sharing, and researcher `Join This Drop` table matching.
- **`SLP-07` Share Target & Social Import (`/share`, `ShareReceiverClient.tsx`, `/api/parse-social`, `/api/import-list`, `list-import.ts`):** Preview-first social/Maps URL matching and Meta 2026 Instagram `label_values` JSON (`saved_posts.json`/`saved_collections.json`) + mojibake normalization with explicit user save confirmation.

- **Review moderation** at `/admin/reviews` shows scored evidence and decision history, reopens automated decisions, verifies new branch drafts and publishes attributed recommendations to the Reviews tab. Check signed-out access with `npx playwright test review-moderation`. Exercise imports and approvals only on isolated test accounts and databases. Run `npm test -- reviewLab reviewSignals src/app/admin/reviews` for decision and ranking coverage.

## How to get to it (user POV)

- **Review & Save-to-List:** Click any venue card -> fill review form -> submit -> tap `+ Create ... Would Go Again` prompt.
- **Been Passport & Food Wrapped:** Tap `Been (0)` in header -> `Test Prompt` or `Share My Food Wrapped`.
- **Lists / Collab / Watch / Export:** Navigate to `Lists` tab -> pick any list card action.
- **Meetups / Table Match:** Navigate to `Social` tab -> switch sub-tabs (`Meetups`, `Table Match`, `Curators`, `Snapshots`).

## Driving it with Playwright

```powershell
# Existing 6-flow desktop browser E2E (reviews, photos, Save-to-List, Test Prompt, For You, Food Wrapped, /sw.js, Shared Meal Invite)
npm --prefix fullstack run build
npm --prefix fullstack run test:e2e

# Playwright core review & tab flow (Chromium + Mobile WebKit)
npm --prefix fullstack run test:e2e:pw
```

## Gotchas

- **GET share parameters must NEVER auto-mutate state:** Security regressions (`test-security-regressions.mjs`) require `SocialImportModal` / `/share` to parse read-only previews (`autoCommit: false`) and wait for explicit user click before mutating Convex or `localStorage`.
- **Storage ownership isolation (`storage-ownership.ts`):** Signing out clears all `WG_STORAGE_KEYS`, detaches Web Push subscriptions before token revocation, and increments `sessionResetKey` on `AuthModal`, `CalendarSyncModal`, `SubmitSpotModal`, and `DealsView`.
- **Convex optional offline mode:** E2E runs without live Convex credentials fall back cleanly to local state; do not assume Convex auth is logged in during local CI.
