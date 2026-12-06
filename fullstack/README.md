# sydney table (Full-Stack Next.js 15 + Convex + Convex Auth + MapLibre GL)

Real-time full-stack social food atlas for NeurIPS 2026 Sydney powered by **Convex** (`useQuery` live subscriptions, `Convex Auth`, and built-in daily `convex/crons.ts`).

## Architecture
- **Frontend:** Next.js 15 App Router, React 19, Tailwind CSS, MapLibre GL JS (OpenFreeMap Positron vector tiles).
- **Real-Time Backend:** **Convex** (`convex/schema.ts`, `convex/saved.ts`, `convex/meetups.ts`, `convex/social.ts`, `convex/venues.ts`).
- **Authentication:** **Convex Auth** (`@convex-dev/auth` with Password sign-in out of the box; zero third-party email API keys required).
- **Daily Open-Status & Best-Review Cron:** `convex/crons.ts` + `convex/refreshActions.ts` (`"use node";`), scheduled daily at 5:00 AM Sydney AEDT (`18:00 UTC`).
- **Auto-Pulled Restaurant Video Embeds:** `/api/venue-media` & `/api/parse-social`.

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
   - `GOOGLE_PLACES_API_KEY` (activates the daily 5am AEDT open-status & review cron)
   - `SITE_URL` (your Vercel domain)
3. In Vercel Environment Variables, add:
   - `NEXT_PUBLIC_CONVEX_URL` (your Convex production URL)
   - `NEXT_PUBLIC_FIRST_TABLE_REFERRAL_URL` & `NEXT_PUBLIC_EATCLUB_REFERRAL_URL`
   - `CONVEX_DEPLOY_KEY` (required for Vercel Production; `vercel.json` runs `scripts/vercel-build.mjs` to deploy Convex together with Next.js via `convex deploy --cmd 'npm run build'` and fails fast on production if `CONVEX_DEPLOY_KEY` is missing).

## AI Agent Integration (CLI, HTTP API & Remote MCP)

All agent interfaces are **read-only, zero-auth, and CORS-enabled**:

- **CLI (`cli/`, zero dependencies):**
  ```bash
  npx wheresgood open --near icc --cuisine ramen --max-walk 15
  # Or locally from the repo root:
  node cli/bin/wheresgood.mjs pick --mood dinner --group 6 --count 3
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
