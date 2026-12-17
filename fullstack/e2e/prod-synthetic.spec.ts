import { expect, test } from "@playwright/test";

test.describe("@synthetic Read-only Production Synthetic Health Check", () => {
  test("Public pages, APIs, MCP, and Mobile WebKit modals remain healthy", async ({
    page,
    request
  }, testInfo) => {
    const hasTouch = Boolean(testInfo.project.use.hasTouch);
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (resp) => {
      if (resp.status() >= 500) {
        serverErrors.push(`${resp.status()} ${resp.url()}`);
      }
    });

    // 1. HTTP & API checks
    for (const p of ["/", "/melbourne", "/api/v1/meta"]) {
      const resp = await request.get(p);
      expect(resp.status(), `${p} should return 200`).toBe(200);
    }
    const mcpResp = await request.post("/api/mcp", {
      data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    });
    expect(mcpResp.status()).toBe(200);
    const mcpBody = (await mcpResp.json()) as {
      result?: { tools?: Array<{ name: string }> };
    };
    expect(mcpBody.result?.tools?.length ?? 0).toBeGreaterThan(0);

    // 2. Mobile WebKit CalendarSyncModal & VenueSheet smoke check
    await page.goto("/");
    await expect(page.locator('article[data-venue-card="true"]').first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 500));

    const calBtn = page
      .locator("header")
      .getByRole("button", { name: /^(?:Sync )?Cal(?:\s*\(\d+\))?$/i });
    if (!(await calBtn.isVisible().catch(() => false))) {
      const toolsToggle = page
        .locator("header")
        .getByRole("button", { name: "More header tools" });
      if (await toolsToggle.isVisible().catch(() => false)) {
        await toolsToggle.click();
      }
    }
    await calBtn.click();
    const calDialog = page.getByRole("dialog", { name: "Sync Calendar" });
    await expect(calDialog).toBeVisible();

    for (const btnName of [/^Close$/i, /^Done$/i]) {
      const btn = calDialog.getByRole("button", { name: btnName });
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box).not.toBeNull();
      const hitOk = await btn.evaluate(
        (el, coords) => {
          const hit = document.elementFromPoint(coords.cx, coords.cy);
          return Boolean(hit && (hit === el || el.contains(hit)));
        },
        { cx: box!.x + box!.width / 2, cy: box!.y + box!.height / 2 }
      );
      expect(hitOk).toBe(true);
    }

    if (hasTouch) {
      await page.touchscreen.tap(12, 12);
    } else {
      await page.mouse.click(12, 12);
    }
    await expect(calDialog).toBeHidden();

    const firstHeading = page.locator('article[data-venue-card="true"] h3').first();
    const venueName = (await firstHeading.textContent())?.trim() || "";
    await firstHeading.click();
    const venueDialog = page.getByRole("dialog", { name: venueName });
    await expect(venueDialog).toBeVisible();
    await venueDialog
      .getByRole("button", { name: "Close venue details" })
      .click();
    await expect(venueDialog).toBeHidden();

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
