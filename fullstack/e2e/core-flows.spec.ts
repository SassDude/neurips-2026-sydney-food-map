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

test.describe("Core App Flows & Public API/MCP Health", () => {
  test("Sydney (/) and Melbourne (/melbourne) render cards and switch nav tabs cleanly", async ({
    page
  }, testInfo) => {
    const errors = collectErrors(page);
    const isMobile = Boolean(testInfo.project.use.isMobile);

    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Where to eat in Sydney/i })
    ).toBeVisible();
    await expect(page.locator('article[data-venue-card="true"]').first()).toBeVisible();

    if (isMobile) {
      const nav = page.getByRole("navigation", {
        name: "Mobile quick navigation"
      });
      await expect(nav.getByRole("button", { name: "Explore" })).toBeVisible();
      await expect(nav.getByRole("button", { name: "Map" })).toBeVisible();
      await expect(nav.getByRole("button", { name: "My places" })).toBeVisible();

      await page.getByRole("button", { name: "More header tools" }).click();
      await page.getByRole("button", { name: "Restaurant rankings" }).click();
      await expect(
        page.getByRole("heading", { name: /RestaurantBench Leaderboard/i })
      ).toBeVisible();
      await page.getByRole("button", { name: /Back to Explore/i }).click();

      await page.getByRole("button", { name: "More header tools" }).click();
      await page.getByRole("button", { name: "Dining deals" }).click();
      await expect(
        page.getByRole("heading", { name: /50% Off First Table/i })
      ).toBeVisible();
      await page.getByRole("button", { name: /Back to Explore/i }).click();

      await nav.getByRole("button", { name: "My places" }).click();
      await expect(page.getByRole("tab", { name: /Knowledge Graph/i })).toBeVisible();

      await nav.getByRole("button", { name: "Explore" }).click();
      await expect(page.locator('article[data-venue-card="true"]').first()).toBeVisible();
    } else {
      const nav = page.getByRole("navigation", {
        name: "Primary sections"
      });
      await expect(nav.getByRole("button", { name: "Explore" })).toBeVisible();
      await expect(nav.getByRole("button", { name: "Map" })).toBeVisible();
      await expect(nav.getByRole("button", { name: "My places" })).toBeVisible();

      await page.getByRole("button", { name: "More header tools" }).click();
      await page.getByRole("button", { name: "Restaurant rankings" }).click();
      await expect(
        page.getByRole("heading", { name: /RestaurantBench Leaderboard/i })
      ).toBeVisible();
      await page.getByRole("button", { name: /Back to Explore/i }).click();

      await page.getByRole("button", { name: "More header tools" }).click();
      await page.getByRole("button", { name: "Dining deals" }).click();
      await expect(
        page.getByRole("heading", { name: /50% Off First Table/i })
      ).toBeVisible();
      await page.getByRole("button", { name: /Back to Explore/i }).click();

      await nav.getByRole("button", { name: "My places" }).click();
      await expect(page.getByRole("tab", { name: /Knowledge Graph/i })).toBeVisible();

      await nav.getByRole("button", { name: "Explore" }).click();
      await expect(page.locator('article[data-venue-card="true"]').first()).toBeVisible();
    }

    await page.goto("/melbourne");
    await expect(
      page.getByRole("heading", { name: /Where to eat in Melbourne/i })
    ).toBeVisible();
    await expect(page.locator('article[data-venue-card="true"]').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const cityPath of ["/", "/melbourne"]) {
    test(`Occasions narrow and reset the dining feed at ${cityPath}`, async ({ page }) => {
      await page.goto(cityPath);
      const choices = page.getByRole("group", { name: "Dining occasion" });
      const picker = page.getByRole("combobox", { name: "Dining occasion" });
      const cards = page.locator('article[data-venue-card="true"]');
      await expect(cards.first()).toBeVisible();
      for (const label of ["Business dinner", "Private rooms", "Date night", "Group dining", "Quick lunch", "After-work drinks"]) {
        if (await picker.isVisible()) {
          await picker.selectOption({ label });
          await expect(page.getByRole("button", { name: "Near Me", exact: true })).toBeInViewport();
        } else {
          const choice = choices.getByRole("button", { name: label });
          await choice.click();
          await expect(choice).toHaveAttribute("aria-pressed", "true");
        }
        await expect(page.getByRole("button", { name: `Clear occasion: ${label}` })).toBeVisible();
        await expect(cards.first()).toBeVisible();
        if (label === "Private rooms") {
          await expect(cards).toHaveCount(cityPath === "/" ? 2 : 3);
          for (const card of await cards.all()) {
            const enquiry = card.getByRole("link", { name: /^Private room enquiries at / });
            await expect(enquiry).toHaveAttribute("href", /^https:\/\//);
            await expect(card.getByText("Instant booking")).toHaveCount(0);
          }
        }
        if (label === "Business dinner") {
          const firstDinner = cards.first();
          await expect(firstDinner.getByText(/Evenings:|Evening hours listed daily|Confirm dinner hours/)).toBeVisible();
          await firstDinner.getByRole("button", { name: /booking options for /i }).click();
          const booking = page.getByRole("dialog", { name: /^Book / });
          await expect(booking).toBeVisible();
          await booking.getByRole("button", { name: "Close booking dialog" }).click();
          await expect(booking).toBeHidden();
          if (await picker.isVisible()) await picker.scrollIntoViewIfNeeded();
        }
      }
      await page.getByRole("button", { name: "Clear occasion: After-work drinks" }).click();
      if (await picker.isVisible()) {
        await expect(picker).toHaveValue("");
        await expect(page.getByRole("button", { name: /Filters.*Price.*Cuisine/i })).toBeVisible();
        for (const name of [/^Been to /, /^Host meetup at /]) {
          const action = cards.first().getByRole("button", { name });
          await expect(action).toBeVisible();
          await expect.poll(async () => (await action.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
      } else {
        await expect(choices.getByRole("button", { name: "All places" })).toHaveAttribute("aria-pressed", "true");
        const price = page.getByRole("combobox", { name: "Price range" });
        await price.selectOption("$$");
        await page.getByRole("button", { name: /Remove Cost:.*Casual/ }).click();
        await expect(price).toHaveValue("all");
      }
    });
  }

  test("Diner review submission updates Diner Reviews inside VenueSheet", async ({
    page
  }) => {
    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const errors = collectErrors(page);

    const firstHeading = page.locator('article[data-venue-card="true"] h3').first();
    await expect(firstHeading).toBeVisible();
    const venueName = (await firstHeading.textContent())?.trim() || "";
    await firstHeading.click();

    const dialog = page.getByRole("dialog", { name: venueName });
    await expect(dialog).toBeVisible();

    await dialog.getByRole("tab", { name: /Reviews/i }).click();
    await dialog.getByRole("radio", { name: "5 stars" }).click();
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
