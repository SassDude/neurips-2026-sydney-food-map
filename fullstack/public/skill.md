---
name: wheresgood
description: Find open-now restaurants, cafes, bars, First Table/EatClub deals, and NeurIPS 2026 food meetups around ICC Sydney using wheresgood.food via CLI, HTTP API, or Remote MCP.
---

# wheresgood.food — Sydney Dining & NeurIPS 2026 Skill

Use this skill whenever the user asks where to eat, grab coffee, find a bar, book a group dinner, snag a First Table / EatClub dining deal, or join a NeurIPS 2026 food meetup in Sydney.

All endpoints are **read-only, zero-auth, and CORS-enabled**.

## Choose Your Interface

1. **Shell available (`npx` / Node >=20)** — preferred for coding & terminal agents (zero context bloat):
   ```bash
   npx wheresgood open --near icc --max-walk 15
   ```
2. **HTTP fetch / `curl`** — if `npx` is unavailable:
   ```bash
   curl -s "https://wheresgood.food/api/v1/venues?openNow=true&near=icc&maxWalkMin=15&limit=5"
   ```
3. **Remote MCP (Streamable HTTP)** — for MCP clients without shell access:
   - URL: `https://wheresgood.food/api/mcp`
   - Tools: `search_venues`, `get_venue`, `pick_spot`, `list_meetups`, `get_atlas_meta`

## Quick Recipes

### 1. Open right now near ICC Sydney (or another landmark)
```bash
npx wheresgood open --near icc --max-walk 15 --limit 8
npx wheresgood open --near surry-hills --cuisine coffee --limit 5
npx wheresgood open --near barangaroo --cuisine bars --deals
```
HTTP equivalent:
`GET https://wheresgood.food/api/v1/venues?openNow=true&near=surry-hills&cuisine=coffee&limit=5`

### 2. Quick recommendation for a mood or group size
```bash
npx wheresgood pick --mood lunch --near icc --count 3
npx wheresgood pick --mood dinner --group 6 --area cbd --count 3
npx wheresgood pick --mood deal --open-now --count 3
```
HTTP equivalent:
`GET https://wheresgood.food/api/v1/pick?mood=dinner&groupSize=6&area=cbd&count=3`

### 3. Search by craving, dietary tag, price, or curator
```bash
npx wheresgood search "laksa" --area haymarket
npx wheresgood search --dietary vegetarian,gluten_free --max-price $$ --open-now
npx wheresgood search --cuisine steakhouse --min-rating 4.5 --sort bench
```
Dietary values (aliases accepted): `vegetarian` (`veg`), `gluten_free` (`gf`), `halal_friendly` (`halal`), `groups_6_plus` (`groups`), `walk_in` (`walkin`).

### 4. Inspect one venue (full hours, pros, watch-outs, reviews, booking)
```bash
npx wheresgood venue bistecca
npx wheresgood venue single-o
```
HTTP equivalent:
`GET https://wheresgood.food/api/v1/venues/bistecca`

### 5. Find NeurIPS 2026 food meetups & side events
```bash
npx wheresgood meetups --date today --open-seats
npx wheresgood meetups --area darling-harbour --official --include-past
```
HTTP equivalent:
`GET https://wheresgood.food/api/v1/meetups?date=today&hasOpenSeats=true`

### 6. Discover all valid cuisines, suburbs, and landmarks
```bash
npx wheresgood meta
```
Valid `--near` landmarks include: `icc`, `darling-harbour`, `haymarket`, `chinatown`, `barangaroo`, `cbd`, `town-hall`, `wynyard`, `circular-quay`, `the-rocks`, `central`, `surry-hills`, `darlinghurst`, `potts-point`, `chippendale`, `pyrmont`, `newtown`, `marrickville`, `bondi`, `manly` — or any venue ID (e.g. `bistecca`) or `lat,lng` in Greater Sydney.

## Response Guidelines for Agents

- Always verify `openNow` and `openLabel` before recommending a place for *right now*.
- Surface practical details from the API response: walk time (`walkMin` from `originLabel`), `benchScore` / `benchTier`, `price`, `quietWindow`, `watchOut`, and any `deal.badge`.
- Always include the venue's **wheresgood.food** link (`url`, e.g. `https://wheresgood.food/?venue=bistecca`) and either `bookingUrl` or `googleMapsUrl` so the user can open it in one tap.
- When `cli` runs in a pipe/agent shell (non-TTY), `npx wheresgood ...` outputs compact JSON automatically; pass `--text` for human-readable output or `--json` to force JSON in interactive terminals.
