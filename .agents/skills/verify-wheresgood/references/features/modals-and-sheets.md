# Modals, Sheets, Drawers & Lightboxes

All 14 full-viewport dialogs in `fullstack/src/components/` are unified on `<ModalShell>` (`fullstack/src/components/ModalShell.tsx`) backed by `fullstack/src/lib/modal-lock.ts`.

## Sub-features

- **`MS-01` Ref-counted fixed-body scroll lock (`modal-lock.ts`):** Captures `window.scrollY` on `0 -> 1`, sets `position: fixed; top: -${scrollY}px; width: 100%; overflow: hidden`, and restores styles + `window.scrollTo(0, scrollY)` on `1 -> 0`. Uses `useSafeModalViewport` for iOS soft-keyboard padding.
- **`MS-02` Native `<button>` backdrop:** `<button type="button" data-modal-backdrop="true" className="fixed inset-0 z-0 cursor-pointer ... touch-none">` eliminates the iOS Safari React portal `<div>` click-delegation bug.
- **`MS-03` Pinned header & footer inside `100dvh`:** Header (`×`) and optional footer (`Done` / CTA) are `shrink-0`; body is `flex-1 overflow-y-auto overscroll-contain touch-pan-y` marked with `data-modal-scroll="true"`.
- **`MS-04` Stacked dialogs & `MODAL_LAYERS`:** Semantic z-index tiers (`sheet: z-50`, `lightbox: z-[60]`, `modal: z-[70]`, `priority: z-[75]`, `auth: z-[80]`) on `[data-modal-shell="true"]`.
- **`MS-05` Dialog inventory (14 total):**
  1. `CalendarSyncModal` (`BenchAndListsViews.tsx`, `layer="modal"`)
  2. `AuthModal` (`Modals.tsx`, `layer="auth"`)
  3. `SocialImportModal` (`Modals.tsx`, `layer="modal"`)
  4. `SubmitSpotModal` (`SubmitSpotModal.tsx`, `layer="modal"`)
  5. `CitySwitcherModal` (`CityAndTrends.tsx`, `layer="modal"`)
  6. Mobile Filters bottom-sheet (`CommandFilterBar.tsx`, `layer="sheet"`, `placement="bottom-sheet"`)
  7. `VenueSheet` drawer (`VenueSheet.tsx`, `layer="sheet"`, `placement="drawer-right"`)
  8. `VenueSheet` enlarged photo lightbox (`VenueSheet.tsx`, `layer="lightbox"`)
  9. `BookingModal` (`BookingModal.tsx`, `layer="modal"`)
  10. `FeedbackModal` (`FeedbackModal.tsx`, `layer="priority"`)
  11. `ListCollabModal` (`ListCollabModal.tsx`, `layer="modal"`)
  12. `ListExportModal` (`ListExportModal.tsx`, `layer="modal"`)
  13. `WatchListModal` (`WatchListModal.tsx`, `layer="modal"`)
  14. `CommandPalette` (`SydneyTableApp.tsx`, `layer="priority"`, `placement="top"`)

## How to get to it (user POV)

- **Calendar (`CalendarSyncModal`):** Header `Cal` / `Sync Cal` button, Command Palette (`/` -> `Sync .ics Calendar`), or inside `VenueSheet` via `Sync .ics calendar to check if you're free`.
- **Auth (`AuthModal`):** Header `Sign in` (or user pill) button, or prompt inside `SubmitSpotModal` / `ListCollabModal`.
- **Social Import (`SocialImportModal`):** Header `+ Vid` / `+ Video` button, or `/share` deep-link intent.
- **City Picker (`CitySwitcherModal`):** Header city pill (`SYD · More` / `SYD//26`).
- **Mobile Filters:** `Filters` button in `CommandFilterBar` on viewports `< 768px`.
- **Submit Spot (`SubmitSpotModal`):** Desktop header `+ Spot` button or `SocialImportModal` fallback.
- **Venue Sheet & Photo Lightbox:** Tap any `article[role="button"]` venue card -> tap a gallery photo to open Lightbox.
- **Lists Modals (`ListCollabModal`, `ListExportModal`, `WatchListModal`):** Open `Lists` tab -> tap `Collab`, `Export`, or `Watch` on a list card.
- **Feedback (`FeedbackModal`):** Header `Feedback` button (`aria-label="Send feedback or report a bug"`), Command Palette (`/`), or inside `VenueSheet` (`Report Wrong Info`).
- **On-Platform Booking (`BookingModal`):** Inside `VenueSheet` (`Book on wheresgood.food (N)` or SevenRooms slot chip).
- **Command Palette:** Press `/` or `Cmd+K` (or click `Search` in header).

## Driving it with Playwright

Run the mobile WebKit + desktop Chromium modal contract suite:

```powershell
npm --prefix fullstack run test:e2e:mobile
npm --prefix fullstack run test:e2e:pw
```

Automated assertions in `fullstack/e2e/mobile-modals.spec.ts`:
- Scroll page (`y = 400..600`) before opening modals.
- Open `CalendarSyncModal` -> click `Load NeurIPS Daytime Schedule` -> assert `Close` (`×`) and `Done` are inside `innerWidth × innerHeight` and pass `document.elementFromPoint(cx, cy)`.
- Dismiss via `Done`, via backdrop tap (`touchscreen.tap` at exposed `[data-modal-backdrop="true"]`), and via `×`; verify `document.body.style.position === ""` and `window.scrollY` restores within `±40px`.
- Repeat for `AuthModal`, `SocialImportModal`, `CitySwitcherModal`, `FeedbackModal`, Mobile `Filters` drawer, desktop `SubmitSpotModal`, `BookingModal`, and stacked `VenueSheet` -> `CalendarSyncModal` (checking computed `zIndex`).

## Gotchas

- **Never use `100vh` or `visualViewport.offsetTop` on fixed overlays:** `100vh` clips behind Safari's dynamic bottom toolbar, and applying `vp.offsetTop` on `position: fixed` double-offsets iOS hit-testing. Use `ModalShell`'s `100dvh` + `position: fixed` body lock.
- **Never animate modal panels with `transform`:** Use opacity-only `.anim-modal-fade` (`globals.css`); CSS `transform` during entry/idle creates WebKit fixed-input coordinate bugs.
- **Never attach backdrop clicks to a `<div>`:** iOS Safari suppresses bubbling `click` on portaled `<div>` elements without interactive semantics or `cursor: pointer`. Keep `<button type="button" data-modal-backdrop="true">`.
- **Never pass inline `onClose` into a `useEffect` dependency array:** `ModalShell` isolates `onCloseRef` so parent Convex/timer re-renders never unlock/re-lock scroll mid-session.
- **Never share bare `key={sessionResetKey}` across sibling views or portals:** In React 19 `mapRemainingChildren`, identical stringified sibling keys (`"0"`) collide in the parent child map and orphan portal host nodes, leaving `AuthModal` / `CalendarSyncModal` dialogs stuck open on close. Prefix every reset key per component (`key={`auth-${sessionResetKey}`}`, `key={`calendar-${sessionResetKey}`}`, `key={`submit-spot-${sessionResetKey}`}`, etc.).
