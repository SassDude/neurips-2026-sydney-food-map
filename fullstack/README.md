# sydney table (Full-Stack Next.js 15 + Supabase + MapLibre GL)

Full-stack social dining atlas for NeurIPS 2026 Sydney combining:
- **Maple Social Club** warm cream paper editorial ground (`#F9F7F3`), handwritten rose wordmark, and candid IRL **Snapshots**.
- **LA Chess Club / Checkmate** quiet activity-first minimalism and 4-person **Table Match**.
- **Luma + whosin.town** floating pill nav, chronological dining timeline, clean **MapLibre GL + OpenFreeMap Positron** vector map clustering, **15 real NeurIPS 2026 Sydney Luma side-events**, live multi-user **Meetup RSVPs**, and **First Table / EatClub** referral + group table bookings.

## Quick Start (Local)
```bash
npm install
cp .env.example .env.local
npm run dev
```
The app renders immediately with the bundled verified 105-venue dataset even before Supabase keys are set.

## Activate Full-Stack Cloud Sync (3 Steps)
1. **Create a free Supabase project** and run `supabase/migrations/001_sydney_table.sql` in the SQL Editor.
2. **Deploy to Vercel** (Root Directory: `fullstack` or standalone repo) and add your env vars from `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_FIRST_TABLE_REFERRAL_URL`, `NEXT_PUBLIC_EATCLUB_REFERRAL_URL`
   - `GOOGLE_PLACES_API_KEY`, `CRON_SECRET`
3. **Daily Review & Still-Open Indexer**:
   - `vercel.json` automatically invokes `/api/cron/daily-refresh` daily at 5:00 AM Sydney time (`0 18 * * *` UTC).
   - Or run `python scripts/daily_review_indexer.py --limit 40` from GitHub Actions / local cron.
