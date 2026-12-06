# sydney table (Full-Stack Next.js 15 + Convex + Convex Auth + MapLibre GL)

Real-time full-stack social food atlas for NeurIPS 2026 Sydney powered by **Convex** (`useQuery` live subscriptions, `Convex Auth`, and built-in daily `convex/crons.ts`).

## Architecture
- **Frontend:** Next.js 15 App Router, React 19, Tailwind CSS, MapLibre GL JS (OpenFreeMap Positron vector tiles).
- **Real-Time Backend:** **Convex** (`convex/schema.ts`, `convex/saved.ts`, `convex/meetups.ts`, `convex/social.ts`, `convex/venues.ts`).
- **Authentication:** **Convex Auth** (`@convex-dev/auth` with Password sign-in out of the box; zero third-party email API keys required).
- **Daily Open-Status, Multi-Platform & Best-Review Crons:** `convex/crons.ts` + `convex/refreshActions.ts` (`"use node";`), scheduled daily at 5:00 AM – 5:30 AM Sydney AEDT (`18:00–18:30 UTC`), syncing Google Places, OpenStreetMap Overpass, Yelp Fusion, Foursquare Places, TripAdvisor, Zomato Partner Bridge, Reddit `r/FoodSydney`, and Sydney editorial guides.
- **Auto-Pulled Restaurant Video Embeds & Multi-Platform Integrations:** `/api/venue-media`, `/api/venue-integrations`, & `/api/parse-social`.
  - Zero-key integrations active out of the box: **OpenStreetMap Overpass** live hours/amenities/contact details, **OpenTable AU** / **SevenRooms** / **Resy** parameter-aware reservation links (`dateTime` & `covers`/`seats`), **Yelp AU**, **Zomato** (archive/global link + partner bridge), **TripAdvisor**, **Foursquare**, **Broadsheet**, **Good Food**, **Time Out**, **Concrete Playground**, **Uber Eats AU**, **DoorDash AU**, and **Uber Ride**.
  - Optional live API keys (server-side only): `YELP_API_KEY`, `FSQ_API_KEY`, `TRIPADVISOR_API_KEY`, `OPENTABLE_API_BASE` + `OPENTABLE_API_KEY`, `ZOMATO_API_URL` + `ZOMATO_API_KEY`, and `GOOGLE_PLACES_API_KEY`.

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
   - Set Vercel Build Command to `npx convex deploy --cmd 'npm run build'` (with `CONVEX_DEPLOY_KEY`).
