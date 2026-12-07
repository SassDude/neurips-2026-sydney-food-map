---
name: wheresgood-food
description: Find open-now restaurants, cafes, bars, live reservation slots, First Table/EatClub deals, public dining lists, day-by-day itineraries, and NeurIPS 2026 food meetups across Sydney and Melbourne using wheresgood.food via HTTP API, Remote MCP, or CLI.
---

# wheresgood-food — Sydney & Melbourne Dining, Live Tables & NeurIPS 2026 Skill

Use this skill whenever the user asks where to eat, grab coffee, find a bar, check live reservation openings, book a group dinner, snag a First Table / EatClub dining deal, browse curated food lists, build a multi-day food itinerary, or join a NeurIPS 2026 food meetup in Sydney (or Melbourne).

All endpoints are **read-only, zero-auth, and CORS-enabled** (`https://wheresgood.food`).

## Choose Your Interface

1. **HTTP API (`curl` / fetch)** — works everywhere with **zero installation**:
   ```bash
   curl -s "https://wheresgood.food/api/v1/venues?openNow=true&near=icc&maxWalkMin=15&limit=5"
   ```
2. **Remote MCP (Streamable HTTP)** — for MCP clients without shell access:
   - URL: `https://wheresgood.food/api/mcp`
   - Tools: `search_venues`, `get_venue`, `pick_spot`, `check_booking_slots`, `list_meetups`, `get_atlas_meta`, `list_public_lists`, `get_public_list`, `plan_itinerary`
   - Resources: `wheresgood://sydney/meta`, `wheresgood://sydney/guide`, `wheresgood://sydney/lists`
3. **CLI (`npx wheresgood` / local repo `node cli/bin/wheresgood.mjs`)** — optional terminal wrapper (auto-outputs compact JSON when non-TTY):
   ```bash
   npx wheresgood open --near icc --max-walk 15
   ```

## Quick Recipes

### 1. Open right now near ICC Sydney or Melbourne CBD
```bash
curl -s "https://wheresgood.food/api/v1/venues?openNow=true&near=icc&maxWalkMin=15&limit=8"
curl -s "https://wheresgood.food/api/v1/venues?city=melbourne&openNow=true&near=flinders-lane&maxWalkMin=15&limit=8"
curl -s "https://wheresgood.food/api/v1/venues?openNow=true&near=surry-hills&cuisine=coffee&limit=5"
curl -s "https://wheresgood.food/api/v1/venues?openNow=true&near=barangaroo&cuisine=bars&deals=true"
curl -s "https://wheresgood.food/api/v1/venues?inAppBookable=true&cuisine=steakhouse"
```
CLI equivalent:
```bash
npx wheresgood open --near icc --max-walk 15 --limit 8
npx wheresgood open --city melbourne --near flinders-lane --max-walk 15 --limit 8
npx wheresgood open --near surry-hills --cuisine coffee --limit 5
npx wheresgood open --near barangaroo --cuisine bars --deals
npx wheresgood search --in-app-bookable --cuisine steakhouse
```

### 2. Check live booking slots or find open tables tonight
```bash
curl -s "https://wheresgood.food/api/v1/booking-slots?venueId=xopp-darling-square&date=2026-12-08&time=19:00&guests=4"
curl -s "https://wheresgood.food/api/v1/booking-slots?tonight=true&city=sydney&guests=2&limit=10"
```
CLI equivalent:
```bash
npx wheresgood slots xopp-darling-square --date 2026-12-08 --time 19:00 --guests 4
npx wheresgood slots --tonight --city melbourne --guests 2
```

### 3. Quick recommendation for a mood or group size
```bash
curl -s "https://wheresgood.food/api/v1/pick?mood=lunch&near=icc&count=3"
curl -s "https://wheresgood.food/api/v1/pick?city=melbourne&mood=dinner&near=fitzroy&count=3"
curl -s "https://wheresgood.food/api/v1/pick?mood=dinner&groupSize=6&area=cbd&bookable=true&count=3"
curl -s "https://wheresgood.food/api/v1/pick?mood=deal&openNow=true&count=3"
```
CLI equivalent:
```bash
npx wheresgood pick --mood lunch --near icc --count 3
npx wheresgood pick --city melbourne --mood dinner --near fitzroy --count 3
npx wheresgood pick --mood dinner --group 6 --area cbd --bookable --count 3
npx wheresgood pick --mood deal --open-now --count 3
```

### 4. Search by craving, dietary tag, price, or curator
```bash
curl -s "https://wheresgood.food/api/v1/venues?q=laksa&area=haymarket"
curl -s "https://wheresgood.food/api/v1/venues?dietary=vegetarian,gluten_free&maxPrice=%24%24&openNow=true"
curl -s "https://wheresgood.food/api/v1/venues?cuisine=steakhouse&minRating=4.5&sort=bench"
```
CLI equivalent:
```bash
npx wheresgood search "laksa" --area haymarket
npx wheresgood search --dietary vegetarian,gluten_free --max-price $$ --open-now
npx wheresgood search --cuisine steakhouse --min-rating 4.5 --sort bench
```
Dietary values (aliases accepted): `vegetarian` (`veg`), `gluten_free` (`gf`), `halal_friendly` (`halal`), `groups_6_plus` (`groups`), `walk_in` (`walkin`).

### 5. Inspect one venue (full hours, pros, watch-outs, reviews, booking)
```bash
curl -s "https://wheresgood.food/api/v1/venues/bistecca"
curl -s "https://wheresgood.food/api/v1/venues/single-o"
```
CLI equivalent:
```bash
npx wheresgood venue bistecca
npx wheresgood venue single-o
```

### 6. Browse public lists & build a day-by-day itinerary (Sydney + Melbourne)
```bash
curl -s "https://wheresgood.food/api/v1/lists?city=melbourne"
curl -s "https://wheresgood.food/api/v1/lists/seed-melb-laneways"
curl -s "https://wheresgood.food/api/v1/itinerary?list=seed-icc-walk&days=2"
curl -s "https://wheresgood.food/api/v1/itinerary?venues=lune-fitzroy,patricia-coffee,soi-38&city=melbourne&days=1"
```
CLI equivalent:
```bash
npx wheresgood lists --city melbourne
npx wheresgood list seed-melb-laneways
npx wheresgood itinerary --list seed-icc-walk --days 2
npx wheresgood itinerary --venues lune-fitzroy,patricia-coffee,soi-38 --city melbourne --days 1
```

### 7. Find NeurIPS 2026 food meetups & side events
```bash
curl -s "https://wheresgood.food/api/v1/meetups?date=today&hasOpenSeats=true"
curl -s "https://wheresgood.food/api/v1/meetups?area=darling-harbour&officialOnly=true&includePast=true"
curl -s "https://wheresgood.food/api/v1/table-drops?area=haymarket"
curl -s "https://wheresgood.food/api/v1/place-requests?city=sydney"
```
CLI equivalent:
```bash
npx wheresgood meetups --date today --open-seats
npx wheresgood meetups --area darling-harbour --official --include-past
npx wheresgood drops --area haymarket
npx wheresgood requests --city sydney
npx wheresgood search --city melbourne --near fitzroy --cuisine coffee
npx wheresgood tweet "ramen near Surry Hills"
```

### 8. `@wheresgoodfood` X (Twitter) Mention Bot
Tag `@wheresgoodfood` on X for location-based picks, full CLI execution, group tables, Table Drops, or place requests:
```text
@wheresgoodfood ramen near Surry Hills
@wheresgoodfood coffee in Fitzroy
@wheresgoodfood open --near icc --cuisine ramen --max-walk 15
@wheresgoodfood group create "Post-poster ramen" --venue gumshara-ramen --time "2026-12-08 19:00" --seats 6 --mode eatclub
@wheresgoodfood drop --area haymarket --cuisine ramen,thai --window "Tue 7pm" --group 4 --budget $$ --first-table
@wheresgoodfood add "Pina" --area "Potts Point" --city sydney --cuisine coffee
```
Dry-run simulator: `POST https://wheresgood.food/api/x/simulate` (`{"text":"ramen near Surry Hills"}`).

### 9. Discover all valid cuisines, suburbs, and landmarks
```bash
curl -s "https://wheresgood.food/api/v1/meta"
curl -s "https://wheresgood.food/api/v1/meta?city=melbourne"
```
CLI equivalent: `npx wheresgood meta` (or `npx wheresgood meta --city melbourne`)

Valid Sydney `near` landmarks include: `icc`, `darling-harbour`, `haymarket`, `chinatown`, `barangaroo`, `cbd`, `town-hall`, `wynyard`, `circular-quay`, `the-rocks`, `central`, `surry-hills`, `darlinghurst`, `potts-point`, `chippendale`, `pyrmont`, `newtown`, `marrickville`, `bondi`, `manly`. Valid Melbourne `near` landmarks (with `city=melbourne`) include: `cbd`, `flinders-st`, `flinders-lane`, `chinatown`, `fitzroy`, `collingwood`, `carlton`, `richmond`, `south-yarra`, `prahran`, `south-melbourne`, `footscray` — plus any venue ID (e.g. `bistecca`, `lune-fitzroy`) or `lat,lng`.

## Response Guidelines for Agents

- Always verify `openNow` and `openLabel` before recommending a place for *right now*, and check `check_booking_slots` / `/api/v1/booking-slots` when recommending a sit-down dinner tonight.
- Surface practical details from the API response: walk time (`walkMin` from `originLabel`), `benchScore` / `benchTier`, `price`, `quietWindow`, `watchOut`, `bookingMode` / `bookingProvider`, and any `deal.badge`.
- Always include the venue's **wheresgood.food** link (`url`, e.g. `https://wheresgood.food/?venue=bistecca` or `?list=seed-icc-walk`) and either `bookingUrl` or `googleMapsUrl` so the user can open it in one tap.
- If using the CLI in a pipe/agent shell (non-TTY), `wheresgood` outputs compact JSON automatically; pass `--text` for human-readable output or `--json` to force JSON in interactive terminals.
