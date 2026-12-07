# sydney table (Full-Stack Next.js 15 + Convex + Convex Auth + MapLibre GL)

Real-time full-stack social food atlas for NeurIPS 2026 Sydney powered by **Convex** (`useQuery` live subscriptions, `Convex Auth`, and built-in daily `convex/crons.ts`).

## Architecture
- **Frontend:** Next.js 15 App Router, React 19, Tailwind CSS, MapLibre GL JS (OpenFreeMap Positron vector tiles).
- **Real-Time Backend:** **Convex** (`convex/schema.ts`, `convex/saved.ts`, `convex/meetups.ts`, `convex/social.ts`, `convex/venues.ts`).
- **Authentication:** **Convex Auth** (`@convex-dev/auth` with Password + Resend 8-digit OTP email verification and password reset, plus optional 1-tap Google Sign-In).
- **Daily Open-Status, Multi-Platform & Best-Review Crons:** `convex/crons.ts` + `convex/refreshActions.ts` (`"use node";`), scheduled daily at 5:00 AM – 5:30 AM Sydney AEDT (`18:00–18:30 UTC`), syncing Google Places, OpenStreetMap Overpass, Yelp Fusion, Foursquare Places, TripAdvisor, Zomato Partner Bridge, Reddit `r/FoodSydney`, and Sydney editorial guides.
- **Auto-Pulled Restaurant Video Embeds & Multi-Platform Integrations:** `/api/venue-media`, `/api/venue-integrations`, & `/api/parse-social`.
  - Best-effort TikTok + Instagram Reel/Post + YouTube Shorts/Video discovery: curates preloaded embeds and optionally unlocks server-side search via `SERPER_API_KEY` or `BRAVE_SEARCH_API_KEY`, plus local CLI curation (`python scripts/sync_social_media.py --verify` / `--ingest` / `--discover`).
  - Zero-key integrations active out of the box: **OpenStreetMap Overpass** live hours/amenities/contact details, **OpenTable AU** / **SevenRooms** / **Resy** parameter-aware reservation links (`dateTime` & `covers`/`seats`), **Yelp AU**, **Zomato** (archive/global link + partner bridge), **TripAdvisor**, **Foursquare**, **Broadsheet**, **Good Food**, **Time Out**, **Concrete Playground**, **Uber Eats AU**, **DoorDash AU**, and **Uber Ride**.
  - Optional live API keys (server-side only): `SERPER_API_KEY`, `BRAVE_SEARCH_API_KEY`, `YELP_API_KEY`, `FSQ_API_KEY`, `TRIPADVISOR_API_KEY`, `OPENTABLE_API_BASE` + `OPENTABLE_API_KEY`, `ZOMATO_API_URL` + `ZOMATO_API_KEY`, and `GOOGLE_PLACES_API_KEY`.

## Local Setup (2 Commands)
```bash
npm ci
npx convex dev
```
Then initialize Convex Auth keys once against your Convex deployment:
```bash
npx @convex-dev/auth
```
Finally start Next.js:
```bash
npm run dev
```

## Deploy to Vercel + Convex
1. Push to GitHub and import into Vercel with **Root Directory** set to `fullstack`.
2. In Convex Dashboard -> Settings -> Environment Variables, add:
   - `RESEND_API_KEY` (required in production for auth OTP email verification & password reset)
   - `RESEND_EMAIL_DOMAIN` (verified Resend sending domain, e.g. `wheresgood.food`; sends from `auth@<domain>`)
   - `SITE_URL` (your Vercel domain)
   - `AUTH_GOOGLE_ID` & `AUTH_GOOGLE_SECRET` (optional; enables 1-tap Google Sign-In)
   - `GOOGLE_PLACES_API_KEY` (optional; activates the daily 5am AEDT open-status & review cron)
   - `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_TOKEN_SECRET` or `X_OAUTH2_ACCESS_TOKEN` (optional; auto-posts opted-in `@wheresgoodfood` group-search tweets via X API v2)
   - `GROUP_TWEET_NOTIFY_EMAIL` & `X_DAILY_POST_CAP` (optional; sends 1-click "Post on X" fallback drafts via Resend when X keys are unset/fail/hit the daily cap, default `15`/24h)
3. In Vercel Environment Variables, add:
   - `NEXT_PUBLIC_CONVEX_URL` (your Convex production URL)
   - `NEXT_PUBLIC_CONVEX_SITE_URL` (optional Convex HTTP site URL)
   - `KV_REST_API_URL` & `KV_REST_API_TOKEN` (optional Vercel KV / Upstash Redis for distributed cross-instance API rate limiting; falls back to per-instance in-memory LRU when unset)
   - `TRUST_PROXY_HEADERS` (optional non-Vercel reverse-proxy flag `"1"` to read `cf-connecting-ip` / `x-real-ip` / `x-forwarded-for`; when unset off Vercel, API rate limits fail closed into a shared `"anonymous"` bucket)
   - `NEXT_PUBLIC_FIRST_TABLE_REFERRAL_URL` & `NEXT_PUBLIC_EATCLUB_REFERRAL_URL`
   - `CONVEX_DEPLOY_KEY` (required for Vercel Production; `vercel.json` runs `scripts/vercel-build.mjs` to deploy Convex together with Next.js via `convex deploy --cmd 'npm run build'` and fails fast on production if `CONVEX_DEPLOY_KEY` is missing).

## AI Agent Integration (Agent Skill, HTTP API, Remote MCP & CLI)

All agent interfaces are **read-only, zero-auth, and CORS-enabled**:

- **Agent Skill (zero npm publishing needed):**
  ```bash
  npx skills add SassDude/neurips-2026-sydney-food-map --skill wheresgood-food
  ```
- **Remote MCP (`POST /api/mcp`):**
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
- **Filtered HTTP API & Discovery Docs:**
  - `GET /api/v1/venues`, `GET /api/v1/venues/[id]`, `GET /api/v1/pick`, `GET /api/v1/meetups`, `GET /api/v1/meta`
  - `/llms.txt` and `/skill.md`
- **CLI (`cli/`, zero dependencies):**
  ```bash
  npx wheresgood open --near icc --cuisine ramen --max-walk 15
  # Or locally from the repo root:
  node cli/bin/wheresgood.mjs pick --mood dinner --group 6 --count 3
  ```
