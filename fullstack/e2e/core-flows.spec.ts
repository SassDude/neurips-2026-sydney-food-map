import { expect, test, type Page } from "@playwright/test";

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (err) => {
    if (
      err.message.includes("openfreemap") ||
      (err.message.includes("due to access control checks") &&
        (err.message.includes("/sw.js") ||
          /127\.0\.0\.1:\d+\/[0-9a-f-]{36}/i.test(err.message)))
    ) {
      return;
    }
    errors.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      const locUrl = msg.location()?.url || "";
      try {
        const pageUrl = page.url();
        if (
          locUrl.startsWith("http") &&
          pageUrl.startsWith("http") &&
          new URL(locUrl).origin !== new URL(pageUrl).origin
        ) {
          return;
        }
      } catch {
        // Ignore URL parse edge cases and fall through to pattern filters.
      }
      if (
        locUrl.includes("/_vercel/insights/") ||
        text.includes("_vercel/insights") ||
        locUrl.includes("openfreemap") ||
        text.includes("openfreemap") ||
        locUrl.includes("sevenrooms") ||
        text.includes("sevenrooms") ||
        locUrl.includes("tile") ||
        text.includes("tile") ||
        text.includes("'allow-presentation' is an invalid sandbox flag") ||
        text.includes("compute-pressure") ||
        text.includes("Failed to load resource: the server responded with a status of ")
      ) {
        return;
      }
      errors.push(`console.error: ${text}`);
    }
  });
  page.on("response", (resp) => {
    const status = resp.status();
    const url = resp.url();
    if (status < 400 || url.includes("/_vercel/insights/")) return;
    try {
      const pageUrl = page.url();
      if (pageUrl.startsWith("http") && new URL(url).origin !== new URL(pageUrl).origin) {
        return;
      }
    } catch {
      return;
    }
    errors.push(`http ${status}: ${url}`);
  });
  return errors;
}

test("desktop header keeps the city and theme controls separate", async ({ page, isMobile }) => {
  test.skip(isMobile, "Desktop breakpoints");
  await page.goto("/");
  const header = page.locator("header").first();
  const city = header.getByTitle("Switch city or vote for the next city edition");
  const theme = header.getByLabel("Appearance theme");
  await expect(theme).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  for (const width of [1024, 1280, 1535, 1536, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const a = await city.boundingBox();
    const b = await theme.boundingBox();
    if (!a || !b) throw new Error(`Missing header controls at ${width}px`);
    expect(a.x + a.width <= b.x || a.y + a.height <= b.y, `Overlap at ${width}px`).toBe(true);
  }
});

test.describe("Core App Flows & Public API/MCP Health", () => {
  test("Sydney (/) and Melbourne (/melbourne) render cards and switch nav tabs cleanly", async ({
    page
  }, testInfo) => {
    const errors = collectErrors(page);
    const isMobile = Boolean(testInfo.project.use.isMobile);

    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Find where's actually good in Sydney/i })
    ).toBeVisible();
    await expect(page.locator('article[role="button"]').first()).toBeVisible();

    if (isMobile) {
      const nav = page.getByRole("navigation", {
        name: "Mobile quick navigation"
      });
      await nav.getByRole("button", { name: "Bench" }).click();
      await expect(
        page.getByRole("heading", { name: /RestaurantBench Leaderboard/i })
      ).toBeVisible();

      await nav.getByRole("button", { name: "Deals" }).click();
      await expect(page.getByText(/First Table/i).first()).toBeVisible();

      await nav.getByRole("button", { name: "Explore" }).click();
      await expect(page.locator('article[role="button"]').first()).toBeVisible();
    } else {
      await page.getByRole("button", { name: /Bench/i }).first().click();
      await expect(
        page.getByRole("heading", { name: /RestaurantBench Leaderboard/i })
      ).toBeVisible();

      await page.getByRole("button", { name: /Deals/i }).first().click();
      await expect(page.getByText(/First Table/i).first()).toBeVisible();

      await page.getByRole("button", { name: /Explore/i }).first().click();
      await expect(page.locator('article[role="button"]').first()).toBeVisible();
    }

    await page.goto("/melbourne");
    await expect(
      page.getByRole("heading", { name: /Find where's actually good in Melbourne/i })
    ).toBeVisible();
    await expect(page.locator('article[role="button"]').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Diner review submission updates Diner Reviews inside VenueSheet", async ({
    page
  }) => {
    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const errors = collectErrors(page);

    const firstHeading = page.locator('article[role="button"] h3').first();
    await expect(firstHeading).toBeVisible();
    const venueName = (await firstHeading.textContent())?.trim() || "";
    await firstHeading.click();

    const dialog = page.getByRole("dialog", { name: venueName });
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "5 stars" }).click();
    await dialog
      .locator("textarea")
      .fill("Unreal broth and crispy edges — verified in Playwright!");
    await dialog
      .locator('input[placeholder*="Char Kway Teow"]')
      .fill("Wagyu Skewer");
    await dialog.getByRole("button", { name: "+ Dish" }).click();
    await dialog.locator('button[type="submit"]').first().click();

    await expect(dialog.getByText("Diner Reviews (1)")).toBeVisible();
    await expect(dialog.getByText("Wagyu Skewer").first()).toBeVisible();

    await dialog.getByRole("button", { name: "Close venue details" }).click();
    await expect(dialog).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("Public /api/v1/* and /api/mcp endpoints return healthy responses", async ({
    request
  }) => {
    const metaResp = await request.get("/api/v1/meta");
    expect(metaResp.status()).toBe(200);
    const metaJson = (await metaResp.json()) as {
      name?: string;
      counts?: { totalDiningVenues?: number };
      facets?: { cuisines?: unknown[] };
    };
    expect(typeof metaJson.name === "string" && metaJson.name.length > 0).toBe(true);
    expect(metaJson.counts?.totalDiningVenues ?? 0).toBeGreaterThan(0);
    expect(Array.isArray(metaJson.facets?.cuisines)).toBe(true);
    expect(metaJson.facets?.cuisines?.length ?? 0).toBeGreaterThan(0);

    const venuesResp = await request.get("/api/v1/venues?limit=3");
    expect(venuesResp.status()).toBe(200);
    const venuesJson = (await venuesResp.json()) as { venues?: unknown[] };
    expect(Array.isArray(venuesJson.venues)).toBe(true);
    expect(venuesJson.venues?.length).toBeGreaterThan(0);

    const listsResp = await request.get("/api/v1/lists?city=melbourne");
    expect(listsResp.status()).toBe(200);
    const listsJson = (await listsResp.json()) as { lists?: unknown[] };
    expect(Array.isArray(listsJson.lists)).toBe(true);
    expect(listsJson.lists?.length).toBeGreaterThan(0);

    const mcpResp = await request.post("/api/mcp", {
      data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    });
    expect(mcpResp.status()).toBe(200);
    const mcpJson = (await mcpResp.json()) as {
      result?: { tools?: Array<{ name: string }> };
    };
    expect(mcpJson.result?.tools?.some((t) => t.name === "search_venues")).toBe(
      true
    );
  });
});
