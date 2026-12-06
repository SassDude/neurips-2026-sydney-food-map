# Security Audit & Hardening Report — wheresgood.food (NeurIPS 2026 Sydney Food Atlas)

> **Scope & Baseline:** Full-layer security audit across the static GitHub Pages atlas, Python build/sync/indexer pipeline, Next.js 15 App Router & APIs, Convex schema/auth/functions, React 19 UI, GitHub Actions workflow templates, and npm supply chain, rebased cleanly onto `main` (`67a293c`).  
> **Methodology:** Multi-agent 5-layer audit + Cloudflare `security-audit-skill` cross-check (`11` coverage units covering `72/72` baseline files; `40` pre-remediation records: `10` confirmed [2 High, 4 Medium, 4 Low], `6` needs_validation, `24` refuted) followed by layered remediation on `main` + this branch.

---

## Summary of Hardening Applied Across `main` + This PR

### 1. Supply-Chain & Dependency Remediation (`npm audit` -> 0 Vulnerabilities)
- Upgraded core packages in [fullstack/package.json](fullstack/package.json):
  - `@auth/core`: `^0.37.0` -> `^0.41.3`
  - `@convex-dev/auth`: `^0.0.86` -> `^0.0.99` (fixes rate-limit bypass `GHSA-c3rg-jwq9-3233`)
  - `next`: `^15.3.2` -> `^15.5.29`
  - `maplibre-gl`: `^5.3.0` -> `^5.24.1` (already matched in static [scripts/atlas_template.html](scripts/atlas_template.html) & [index.html](index.html) with SHA-384 SRI)
  - `react` & `react-dom`: `^19.0.0` -> `^19.3.1`
  - `zod`: `^3.24.2` -> `^4.6.7`
  - `postcss`: `^8.5.23` + `"overrides": { "ws": ">=8.23.0", "postcss": "^8.5.23" }`

### 2. Authentication, Client Session Privacy & Error Boundaries
- **Server Password Policy ([fullstack/convex/auth.ts](fullstack/convex/auth.ts)):** Enforced `10..128` non-blank password length via `validatePasswordRequirements` alongside email/name sanitization.
- **Generic Auth Errors & Input Attributes ([fullstack/src/components/Modals.tsx](fullstack/src/components/Modals.tsx)):** Removed raw `err.message` exposure in `AuthModal`; added generic sign-in/sign-up messages, `minLength={10}`, `maxLength={128}`, and standard `autoComplete` attributes.
- **Complete Sign-Out & Account-Switch Purge ([fullstack/src/components/SydneyTableApp.tsx](fullstack/src/components/SydneyTableApp.tsx)):** Added `clearSessionStorageAndState()` across all 10 `wg_*` keys (including `wg_calendar`, `wg_lists`, `wg_tried`, `wg_refs`, `wg_rsvps`, `wg_user`, `wg_verifications_v1`, `wg_ux_pulse_v1`) on sign-out and account transitions, plus per-key storage read isolation (`safeReadStorageJson`).
- **Crash Containment & HTTPS Enforcement ([fullstack/src/components/ConvexBridge.tsx](fullstack/src/components/ConvexBridge.tsx), [fullstack/src/app/error.tsx](fullstack/src/app/error.tsx), [fullstack/src/components/ConvexClientProvider.tsx](fullstack/src/components/ConvexClientProvider.tsx)):** Wrapped Convex live subscriptions in `ConvexErrorBoundary` falling back to static mode, added root App Router recovery UI without stack-trace leakage, and required `https:` (without credentials) for `NEXT_PUBLIC_CONVEX_URL` in production.

### 3. Next.js Security Headers, Embed Sandboxing, Python ETL & CI
- **HSTS + CSP ([fullstack/next.config.ts](fullstack/next.config.ts)):** Added `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` on top of `main`'s CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
- **Video Embed & Lookup Hardening ([fullstack/src/components/VenueSheet.tsx](fullstack/src/components/VenueSheet.tsx)):** Added `venueId` query param to `/api/venue-media`, enforced `sandbox="allow-scripts allow-same-origin allow-presentation"` + `loading="lazy"` on YouTube/TikTok/Instagram iframes, and dropped `clipboard-write` from YouTube `allow`.
- **GitHub Actions Workflow Template ([scripts/sync-x.workflow.yml](scripts/sync-x.workflow.yml)):** Locked workflow `permissions: {}`, scoped job permissions, `concurrency`, `timeout-minutes: 10`, pinned all 3 actions to verified 40-char commit SHAs (`persist-credentials: false`), and switched direct push on `main` to PR creation on `bot/sync-x-map` excluding `data/pending_review.json`.
- **Google Places / Supabase Indexer ([fullstack/scripts/daily_review_indexer.py](fullstack/scripts/daily_review_indexer.py)):** Blocked HTTP redirects via `NoRedirectHandler`, enforced HTTPS Supabase URLs without embedded credentials, capped upstream responses at 5 MB, validated `businessStatus` & `googleMapsUri`, and added atomic file writes.
- **Repo Hygiene ([.gitignore](.gitignore), [fullstack/.gitignore](fullstack/.gitignore), [fullstack/.env.example](fullstack/.env.example), [fullstack/README.md](fullstack/README.md)):** Documented required Convex env vars without real secrets, ignored `.env*`/`*.pem`/`*.key`/`credentials.json`, and updated install docs to `npm ci`.

### 4. Baseline Hardening Already Merged on `main` (`67a293c`)
- SSRF defense in `fullstack/src/lib/ssrf.ts` (IPv4/IPv6/mapped/NAT64/6to4 blocking, DNS rebinding pinning, wall-clock & DNS timeouts, manual redirect re-checks, bounded reads), bounded ICS parsing, sliding-window rate limiting, curated venue lookup gating on `/api/venue-media`, single-pass template rendering + formula-safe CSV export + MapLibre `5.24.1` SRI + static CSP meta in `scripts/`, and Convex schema/query/mutation bounds across `fullstack/convex/`.

---

## Non-Blocking Operational Notes
- **Email Verification:** Convex Auth `Password` currently operates without an outbound email verification provider; configure `verify`/`reset` if mailbox ownership enforcement is needed.
- **Rate Limiter Proxy Trust:** In-memory rate limiting expects Vercel proxy headers (`x-vercel-forwarded-for`); self-hosting outside Vercel/Cloudflare requires externalizing state or locking proxy headers.
- **Deploy Checklist:** Push Convex changes via `npx convex deploy`, keep `JWKS`, `JWT_PRIVATE_KEY`, and `SITE_URL` intact in Convex dashboard settings (and add `GOOGLE_PLACES_API_KEY` when enabling the daily Places refresh cron), keep the GitHub repository public for GitHub Pages, and enforce branch protection on `main`.
