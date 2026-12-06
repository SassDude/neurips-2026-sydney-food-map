# `wheresgood` CLI

Zero-dependency Node.js (>=20) CLI for [wheresgood.food](https://wheresgood.food) — find live open-now restaurants, cafes, bars, First Table / EatClub dining deals, and NeurIPS 2026 meetups around ICC Sydney.

> **For AI coding agents (zero npm setup required):** install the `wheresgood-food` skill directly from GitHub:
> ```bash
> npx skills add SassDude/neurips-2026-sydney-food-map --skill wheresgood-food
> ```

## Quickstart

Run via `npx` (once published to npm) or directly from a checkout of this repo:

```bash
# Find spots open right now within a 15-minute walk of ICC Sydney
npx wheresgood open --near icc --max-walk 15

# Search by craving, suburb, dietary tag, or deals
npx wheresgood search "laksa" --area haymarket
npx wheresgood search --cuisine bars --near barangaroo --deals

# Get top 3 smart picks for a group dinner
npx wheresgood pick --mood dinner --group 6 --count 3

# Inspect full venue hours, pros, watch-outs, and booking links
npx wheresgood venue bistecca

# Check NeurIPS 2026 food meetups and side events
npx wheresgood meetups --date today --open-seats

# Inspect live counts, cuisines, neighborhoods, and landmarks
npx wheresgood meta

# Print the bundled agent skill instructions (offline)
npx wheresgood skill
```

### Local Repo Usage (Before Publishing to npm)

```bash
node cli/bin/wheresgood.mjs open --near icc --max-walk 15
# Or link globally in your local workspace:
npm --prefix cli link
wheresgood open --near icc --max-walk 15
```

### Publishing to npm

- **Initial manual publish:**
  ```bash
  cd cli
  npm test
  npm publish --dry-run
  npm publish --access public
  ```
- **Automated releases via npm OIDC Trusted Publishing:** Link `wheresgood` on npmjs.com to `.github/workflows/publish-cli.yml` (repo `SassDude/neurips-2026-sydney-food-map`, workflow `publish-cli.yml`), then push a version tag matching `cli/package.json` (e.g. `git tag cli-v0.1.0 && git push origin cli-v0.1.0`). No long-lived `NPM_TOKEN` secret is required.

## Agent & Non-TTY Behavior

- **Automatic JSON in pipes/agents**: When `stdout` is not a TTY, `wheresgood` automatically emits compact JSON. Pass `--text` (`--pretty`) to force human-readable text, or `--json` to force JSON in interactive terminals.
- **Custom server URL**: Override the API origin with `--api http://127.0.0.1:3000` or `WHERESGOOD_API_URL`.
- **Exit codes**:
  - `0` — Success
  - `2` — Invalid CLI flags or arguments
  - `3` — Not found (`404`, includes closest venue suggestions when available)
  - `4` — Network, timeout, rate-limit, or API error

## Remote MCP (For Agents Without Shell Access)

Connect any Streamable HTTP MCP client to:

```
https://wheresgood.food/api/mcp
```

Tools exposed: `search_venues`, `get_venue`, `pick_spot`, `list_meetups`, `get_atlas_meta`.
Discovery docs: [`https://wheresgood.food/llms.txt`](https://wheresgood.food/llms.txt) and [`https://wheresgood.food/skill.md`](https://wheresgood.food/skill.md).
