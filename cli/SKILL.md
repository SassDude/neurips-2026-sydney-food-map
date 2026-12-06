---
name: wheresgood-food
description: Find open-now restaurants, cafes, bars, First Table/EatClub deals, public dining lists, day-by-day itineraries, and NeurIPS 2026 food meetups across Sydney and Melbourne using wheresgood.food via HTTP API, Remote MCP, or CLI.
---

# wheresgood-food — Sydney & Melbourne Dining, Lists & NeurIPS 2026 Skill

Use this skill whenever the user asks where to eat, grab coffee, find a bar, book a group dinner, snag a First Table / EatClub dining deal, browse curated food lists, build a multi-day food itinerary, or join a NeurIPS 2026 food meetup in Sydney or Melbourne.

All endpoints are **read-only, zero-auth, and CORS-enabled** (`https://wheresgood.food`).

## Choose Your Interface

1. **HTTP API (`curl` / fetch)** — works everywhere with **zero installation**:
   ```bash
   curl -s "https://wheresgood.food/api/v1/venues?openNow=true&near=icc&maxWalkMin=15&limit=5"
   ```
2. **Remote MCP (Streamable HTTP)** — for MCP clients without shell access:
   - URL: `https://wheresgood.food/api/mcp`
   - Tools: `search_venues`, `get_venue`, `pick_spot`, `list_meetups`, `get_atlas_meta`, `list_public_lists`, `get_public_list`, `plan_itinerary`
   - Resources: `wheresgood://sydney/meta`, `wheresgood://melbourne/meta`, `wheresgood://sydney/guide`, `wheresgood://sydney/lists`
3. **CLI (`npx wheresgood` v0.2.0 / local repo `node cli/bin/wheresgood.mjs`)** — optional terminal wrapper (auto-outputs compact JSON when non-TTY):
   ```bash
   npx wheresgood open --near icc --max-walk 15
   npx wheresgood open --city melbourne --near flinders --cuisine coffee
   ```

## Quick Recipes

### 1. Open right now near ICC Sydney (or Melbourne CBD / landmarks)
```bash
curl -s "https://wheresgood.food/api/v1/venues?openNow=true&near=icc&maxWalkMin=15&limit=8"
curl -s "https://wheresgood.food/api/v1/venues?city=melbourne&openNow=true&near=fitzroy&cuisine=coffee&limit=5"
curl -s "https://wheresgood.food/api/v1/venues?openNow=true&near=barangaroo&cuisine=bars&deals=true"
```
CLI equivalent:
```bash
npx wheresgood open --near icc --max-walk 15 --limit 8
npx wheresgood open --city melbourne --near fitzroy --cuisine coffee --limit 5
npx wheresgood open --near barangaroo --cuisine bars --deals
```

### 2. Quick recommendation for a mood or group size
```bash
curl -s "https://wheresgood.food/api/v1/pick?mood=lunch&near=icc&count=3"
curl -s "https://wheresgood.food/api/v1/pick?mood=dinner&groupSize=6&area=cbd&count=3"
curl -s "https://wheresgood.food/api/v1/pick?city=melbourne&mood=bars&near=degraves&count=3"
```
CLI equivalent:
```bash
npx wheresgood pick --mood lunch --near icc --count 3
npx wheresgood pick --mood dinner --group 6 --area cbd --count 3
npx wheresgood pick --city melbourne --mood bars --near degraves --count 3
```

### 3. Search by craving, dietary tag, price, or curator
```bash
curl -s "https://wheresgood.food/api/v1/venues?q=laksa&area=haymarket"
curl -s "https://wheresgood.food/api/v1/venues?dietary=vegetarian,gluten_free&maxPrice=%24%24&openNow=true"
curl -s "https://wheresgood.food/api/v1/venues?city=melbourne&cuisine=coffee&area=carlton"
```
CLI equivalent:
```bash
npx wheresgood search "laksa" --area haymarket
npx wheresgood search --dietary vegetarian,gluten_free --max-price $$ --open-now
npx wheresgood search --city melbourne --cuisine coffee --area carlton
```
Dietary values (aliases accepted): `vegetarian` (`veg`), `gluten_free` (`gf`), `halal_friendly` (`halal`), `groups_6_plus` (`groups`), `walk_in` (`walkin`).

### 4. Inspect one venue (full hours, pros, watch-outs, reviews, booking)
```bash
curl -s "https://wheresgood.food/api/v1/venues/bistecca"
curl -s "https://wheresgood.food/api/v1/venues/lune-fitzroy?city=melbourne"
```
CLI equivalent:
```bash
npx wheresgood venue bistecca
npx wheresgood venue lune-fitzroy --city melbourne
```

### 5. Browse public lists & build a day-by-day itinerary (Sydney + Melbourne)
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

### 6. Find NeurIPS 2026 food meetups & side events
```bash
curl -s "https://wheresgood.food/api/v1/meetups?date=today&hasOpenSeats=true"
curl -s "https://wheresgood.food/api/v1/meetups?area=darling-harbour&officialOnly=true&includePast=true"
```
CLI equivalent:
```bash
npx wheresgood meetups --date today --open-seats
npx wheresgood meetups --area darling-harbour --official --include-past
```

### 7. Discover all valid cuisines, suburbs, and landmarks
```bash
curl -s "https://wheresgood.food/api/v1/meta"
curl -s "https://wheresgood.food/api/v1/meta?city=melbourne"
```
CLI equivalent: `npx wheresgood meta` or `npx wheresgood meta --city melbourne`

- **Sydney `near` landmarks**: `icc`, `darling-harbour`, `haymarket`, `chinatown`, `barangaroo`, `cbd`, `town-hall`, `wynyard`, `circular-quay`, `the-rocks`, `central`, `surry-hills`, `darlinghurst`, `potts-point`, `chippendale`, `pyrmont`, `newtown`, `marrickville`, `bondi`, `manly` — or any venue ID (e.g. `bistecca`) or `lat,lng` in Greater Sydney.
- **Melbourne `near` landmarks (`city=melbourne`)**: `cbd`, `flinders-st`, `flinders`, `fed-square`, `degraves`, `chinatown`, `fitzroy`, `collingwood`, `carlton`, `richmond`, `south-yarra`, `prahran`, `south-melbourne`, `footscray`, `st-kilda`, `brunswick` — or any Melbourne venue ID (e.g. `lune-fitzroy`) or `lat,lng` in Greater Melbourne.

## Response Guidelines for Agents

- Always verify `openNow` and `openLabel` before recommending a place for *right now*.
- Surface practical details from the API response: walk time (`walkMin` from `originLabel`), `benchScore` / `benchTier`, `price`, `quietWindow`, `watchOut`, and any `deal.badge`.
- Always include the venue's **wheresgood.food** link (`url`, e.g. `https://wheresgood.food/?venue=bistecca`, `https://wheresgood.food/melbourne?venue=lune-fitzroy`, or `?list=seed-icc-walk`) and either `bookingUrl` or `googleMapsUrl` so the user can open it in one tap.
- If using the CLI in a pipe/agent shell (non-TTY), `wheresgood` outputs compact JSON automatically; pass `--text` for human-readable output or `--json` to force JSON in interactive terminals.
