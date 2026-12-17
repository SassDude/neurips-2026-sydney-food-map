import { expect, test, type Locator, type Page } from "@playwright/test";

function trackRuntimeErrors(page: Page) {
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
      // Ignore third-party embed/tile/analytics console noise in headless browsers;
      // same-origin HTTP errors are caught directly with full URLs via page.on("response").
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

async function scrollFeed(page: Page, y: number) {
  await page.evaluate((targetY) => window.scrollTo(0, targetY), y);
  await expect
    .poll(() => page.evaluate(() => Math.round(window.scrollY)), {
      timeout: 5_000
    })
    .toBeGreaterThanOrEqual(Math.max(0, y - 40));
  return page.evaluate(() => Math.round(window.scrollY));
}

async function ensureHeaderToolVisible(page: Page, target: Locator) {
  if (await target.isVisible().catch(() => false)) {
    return;
  }
  const toolsToggle = page
    .locator("header")
    .getByRole("button", { name: "More header tools" });
  if (await toolsToggle.isVisible().catch(() => false)) {
    await toolsToggle.click();
  }
  await expect(target).toBeVisible();
}

async function assertButtonHitTestableAndInViewport(
  page: Page,
  button: Locator,
  label: string
) {
  await expect(button, `${label} must be visible`).toBeVisible();

  await expect
    .poll(
      async () => {
        const box = await button.boundingBox();
        if (!box || box.width <= 0 || box.height <= 0) {
          return "missing-box";
        }
        const vp = await page.evaluate(() => ({
          w: window.innerWidth,
          h: window.innerHeight
        }));
        if (
          box.x < 0 ||
          box.y < 0 ||
          box.x + box.width > vp.w + 1 ||
          box.y + box.height > vp.h + 1
        ) {
          return `out-of-viewport:${JSON.stringify({ box, vp })}`;
        }
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const hitOk = await button.evaluate(
          (el, coords) => {
            const hit = document.elementFromPoint(coords.cx, coords.cy);
            return Boolean(hit && (hit === el || el.contains(hit)));
          },
          { cx, cy }
        );
        return hitOk ? "ok" : "hit-blocked";
      },
      {
        timeout: 5_000,
        message: `${label} must stay inside viewport and pass elementFromPoint hit-test`
      }
    )
    .toBe("ok");
}

async function assertBackdropDismisses(
  page: Page,
  dialog: Locator,
  hasTouch: boolean
) {
  const point = await page.evaluate(() => {
    const vpW = window.innerWidth;
    const vpH = window.innerHeight;
    const candidates: Array<[number, number]> = [
      [12, 12],
      [24, 24],
      [Math.floor(vpW / 2), 12],
      [vpW - 12, 12],
      [12, vpH - 12]
    ];
    for (const [x, y] of candidates) {
      const el = document.elementFromPoint(x, y);
      if (el && el.getAttribute("data-modal-backdrop") === "true") {
        return { x, y };
      }
    }
    return null;
  });

  expect(point, "Expected an exposed backdrop coordinate").not.toBeNull();
  if (!point) return;

  if (hasTouch) {
    await page.touchscreen.tap(point.x, point.y);
  } else {
    await page.mouse.click(point.x, point.y);
  }
  await expect(dialog).toBeHidden();
}

async function assertScrollUnlockedAndRestored(
  page: Page,
  expectedScrollY: number
) {
  await expect
    .poll(
      () =>
        page.evaluate(() => ({
          position: document.body.style.position,
          overflow: document.body.style.overflow,
          scrollY: Math.round(window.scrollY)
        })),
      { timeout: 5_000 }
    )
    .toEqual({
      position: "",
      overflow: "",
      scrollY: expect.any(Number)
    });

  const currentY = await page.evaluate(() => Math.round(window.scrollY));
  expect(Math.abs(currentY - expectedScrollY)).toBeLessThanOrEqual(40);
}

test.describe("Mobile & Desktop Modal Dismissal & Hit-Test Contract", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator('article[data-venue-card="true"]').first()).toBeVisible();
  });

  test("CalendarSyncModal loads preset and dismisses via Done, ×, and backdrop without scroll lock trap", async ({
    page
  }, testInfo) => {
    const hasTouch = Boolean(testInfo.project.use.hasTouch);
    const errors = trackRuntimeErrors(page);
    const startY = await scrollFeed(page, 600);

    const calBtn = page
      .locator("header")
      .getByRole("button", { name: /^(?:Sync )?Cal(?:\s*\(\d+\))?$/i });
    await ensureHeaderToolVisible(page, calBtn);
    // Expanding the tools must not move the feed before the modal opens.
    expect(Math.abs(await page.evaluate(() => window.scrollY) - startY)).toBeLessThanOrEqual(40);
    await calBtn.click();

    const dialog = page.getByRole("dialog", { name: "Sync Calendar" });
    await expect(dialog).toBeVisible();

    await dialog
      .getByRole("button", { name: /Load NeurIPS Daytime Schedule/i })
      .click();
    await expect(dialog.getByText(/Synced Busy Blocks \(5\)/i)).toBeVisible();

    const closeBtn = dialog.getByRole("button", { name: /^Close$/i });
    const doneBtn = dialog.getByRole("button", { name: /^Done$/i });
    await assertButtonHitTestableAndInViewport(page, closeBtn, "Calendar ×");
    await assertButtonHitTestableAndInViewport(page, doneBtn, "Calendar Done");

    await doneBtn.click();
    await expect(dialog).toBeHidden();
    await assertScrollUnlockedAndRestored(page, startY);

    // Reopen and dismiss via backdrop tap/click
    await ensureHeaderToolVisible(page, calBtn);
    await calBtn.click();
    await expect(dialog).toBeVisible();
    await assertBackdropDismisses(page, dialog, hasTouch);
    await assertScrollUnlockedAndRestored(page, startY);

    // Reopen and dismiss via × button
    await ensureHeaderToolVisible(page, calBtn);
    await calBtn.click();
    await expect(dialog).toBeVisible();
    await assertButtonHitTestableAndInViewport(page, closeBtn, "Calendar ×");
    await closeBtn.click();
    await expect(dialog).toBeHidden();
    await assertScrollUnlockedAndRestored(page, startY);

    expect(errors).toEqual([]);
  });

  test("AuthModal, SocialImportModal, and CitySwitcherModal dismiss cleanly from scrolled viewport", async ({
    page
  }, testInfo) => {
    const hasTouch = Boolean(testInfo.project.use.hasTouch);
    const errors = trackRuntimeErrors(page);
    const startY = await scrollFeed(page, 400);

    // 1. AuthModal
    const signInBtn = page
      .locator("header")
      .getByRole("button", { name: "Sign in" });
    await ensureHeaderToolVisible(page, signInBtn);
    await signInBtn.click();
    const authDialog = page.getByRole("dialog", {
      name: "Sign In & Sync Live via Convex"
    });
    await expect(authDialog).toBeVisible();
    await assertButtonHitTestableAndInViewport(
      page,
      authDialog.getByRole("button", { name: /^Close$/i }),
      "Auth ×"
    );
    await assertBackdropDismisses(page, authDialog, hasTouch);
    await assertScrollUnlockedAndRestored(page, startY);

    // 2. SocialImportModal
    const socialBtn = page
      .locator("header")
      .getByRole("button", { name: "Add TikTok or Instagram Video" });
    await ensureHeaderToolVisible(page, socialBtn);
    await socialBtn.click();
    const importDialog = page.getByRole("dialog", {
      name: "Drop a Reel, TikTok, X, YouTube Short or Maps Pin"
    });
    await expect(importDialog).toBeVisible();
    await assertButtonHitTestableAndInViewport(
      page,
      importDialog.getByRole("button", { name: /^Close$/i }),
      "SocialImport ×"
    );
    await assertBackdropDismisses(page, importDialog, hasTouch);
    await assertScrollUnlockedAndRestored(page, startY);

    // 3. CitySwitcherModal
    await page
      .locator('button[title="Switch city or vote for the next city edition"]')
      .click();
    const cityDialog = page.getByRole("dialog", { name: "City Editions" });
    await expect(cityDialog).toBeVisible();
    await assertButtonHitTestableAndInViewport(
      page,
      cityDialog.getByRole("button", { name: /^Close$/i }),
      "CitySwitcher Close"
    );
    await assertBackdropDismisses(page, cityDialog, hasTouch);
    await assertScrollUnlockedAndRestored(page, startY);

    expect(errors).toEqual([]);
  });

  test("Mobile Filters drawer dismisses cleanly and restores scroll on mobile", async ({
    page
  }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    test.skip(!isMobile, "Mobile Filters drawer is mobile-only (< 768px)");

    const hasTouch = Boolean(testInfo.project.use.hasTouch);
    const errors = trackRuntimeErrors(page);
    const filtersBtn = page.getByRole("button", { name: /^Filters/i });
    await scrollFeed(page, 20);
    await filtersBtn.scrollIntoViewIfNeeded();
    const startY = await page.evaluate(() => Math.round(window.scrollY));

    await filtersBtn.click();
    const drawer = page.getByRole("dialog", {
      name: /^(?:Mobile filters|Filter .* Spots)$/i
    });
    await expect(drawer).toBeVisible();

    await assertButtonHitTestableAndInViewport(
      page,
      drawer.getByRole("button", { name: /^Close$/i }),
      "MobileFilters ×"
    );
    await assertButtonHitTestableAndInViewport(
      page,
      drawer.getByRole("button", { name: /^Show \d+ .* Spots$/i }),
      "MobileFilters CTA"
    );

    await assertBackdropDismisses(page, drawer, hasTouch);
    await assertScrollUnlockedAndRestored(page, startY);
    expect(errors).toEqual([]);
  });

  test("VenueSheet + nested CalendarSyncModal stack cleanly and restore scroll on close", async ({
    page
  }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    const errors = trackRuntimeErrors(page);
    await scrollFeed(page, 500);

    const firstHeading = page
      .locator('article[data-venue-card="true"] h3')
      .nth(isMobile ? 1 : 2);
    await firstHeading.scrollIntoViewIfNeeded();
    const startY = await page.evaluate(() => Math.round(window.scrollY));
    expect(startY).toBeGreaterThanOrEqual(400);
    const venueName = (await firstHeading.textContent())?.trim() || "";
    await firstHeading.click();

    const venueDialog = page.getByRole("dialog", { name: venueName });
    await expect(venueDialog).toBeVisible();
    const closeVenueBtn = venueDialog.getByRole("button", {
      name: "Close venue details"
    });
    await assertButtonHitTestableAndInViewport(
      page,
      closeVenueBtn,
      "VenueSheet ×"
    );

    const nestedCalBtn = venueDialog.getByRole("button", {
      name: /Sync \.ics calendar/i
    });
    if ((await nestedCalBtn.count()) > 0) {
      await nestedCalBtn.first().scrollIntoViewIfNeeded();
      await nestedCalBtn.first().click();

      const calDialog = page.getByRole("dialog", { name: "Sync Calendar" });
      await expect(calDialog).toBeVisible();

      const stackZ = await page.evaluate(() => {
        const shells = [...document.querySelectorAll('[data-modal-shell="true"]')];
        return shells.map((el) => Number(getComputedStyle(el).zIndex || 0));
      });
      expect(stackZ.length).toBe(2);
      expect(stackZ[1]).toBeGreaterThan(stackZ[0]);

      const calDone = calDialog.getByRole("button", { name: /^Done$/i });
      await assertButtonHitTestableAndInViewport(
        page,
        calDone,
        "Nested Calendar Done"
      );
      await calDone.click();
      await expect(calDialog).toBeHidden();

      // VenueSheet remains open and PR #42 ref-counted scroll lock remains intact
      await expect(venueDialog).toBeVisible();
      expect(await page.locator('[data-modal-shell="true"]').count()).toBe(1);
      const lockState = await page.evaluate(() => ({
        position: document.body.style.position,
        overflow: document.body.style.overflow
      }));
      if (isMobile) {
        expect(lockState).toEqual({ position: "", overflow: "" });
      } else {
        expect(lockState.overflow).toBe("hidden");
      }
    }

    await assertButtonHitTestableAndInViewport(
      page,
      closeVenueBtn,
      "VenueSheet × after nested close"
    );
    const scrollYBeforeClose = await page.evaluate(() => Math.round(window.scrollY));
    expect(scrollYBeforeClose).toBeGreaterThanOrEqual(startY - 40);
    await closeVenueBtn.click();
    await expect(venueDialog).toBeHidden();
    await assertScrollUnlockedAndRestored(page, scrollYBeforeClose);
    expect(errors).toEqual([]);
  });

  test("SubmitSpotModal opens and dismisses cleanly on desktop", async ({
    page
  }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    test.skip(isMobile, "+ Spot header CTA is desktop-only (>= 768px)");

    const errors = trackRuntimeErrors(page);
    await page
      .locator("header")
      .getByRole("button", { name: /Submit a missing/i })
      .click();

    const dialog = page.getByRole("dialog", { name: /Submit a missing/i });
    await expect(dialog).toBeVisible();
    await assertButtonHitTestableAndInViewport(
      page,
      dialog.getByRole("button", { name: /^Close$/i }),
      "SubmitSpot ×"
    );
    await assertButtonHitTestableAndInViewport(
      page,
      dialog.getByRole("button", { name: /Sign In to Add Spot/i }),
      "SubmitSpot CTA"
    );
    await assertBackdropDismisses(page, dialog, false);
    expect(errors).toEqual([]);
  });

  test("FeedbackModal and BookingModal open and dismiss cleanly without scroll lock trap", async ({
    page
  }, testInfo) => {
    const hasTouch = Boolean(testInfo.project.use.hasTouch);
    const errors = trackRuntimeErrors(page);
    const startY = await scrollFeed(page, 400);

    // 1. FeedbackModal via header Feedback button
    const feedbackBtn = page
      .locator("header")
      .getByRole("button", { name: "Send feedback or report a bug" });
    await ensureHeaderToolVisible(page, feedbackBtn);
    await feedbackBtn.click();
    const feedbackDialog = page.getByRole("dialog", { name: "Send Feedback" });
    await expect(feedbackDialog).toBeVisible();
    await assertButtonHitTestableAndInViewport(
      page,
      feedbackDialog.getByRole("button", { name: /^Close$/i }),
      "Feedback ×"
    );
    await assertBackdropDismisses(page, feedbackDialog, hasTouch);
    await assertScrollUnlockedAndRestored(page, startY);

    // 2. BookingModal via first Instant booking / Book in-app venue card -> VenueSheet -> Book on wheresgood.food
    const bookCard = page
      .locator('article[data-venue-card="true"]')
      .filter({ hasText: /Instant booking|Book in-app/i })
      .first();
    if ((await bookCard.count()) > 0) {
      // Playwright considers content under the sticky header in view. Its
      // click retry can then scroll the page after we have sampled scrollY.
      const title = bookCard.locator("h3").first();
      await title.scrollIntoViewIfNeeded();
      await title.evaluate(el => {
        const headerBottom = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
        const top = el.getBoundingClientRect().top;
        if (top < headerBottom) window.scrollBy(0, top - headerBottom - 24);
      });
      await title.click({ trial: true });
      const cardScrollY = await page.evaluate(() => Math.round(window.scrollY));
      await title.click();
      expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(cardScrollY);

      const venueDialog = page.locator('[data-modal-shell="true"][role="dialog"]').first();
      await expect(venueDialog).toBeVisible();
      const bookInAppBtn = venueDialog.getByRole("button", {
        name: /Book on wheresgood\.food/i
      });
      await bookInAppBtn.scrollIntoViewIfNeeded();
      await bookInAppBtn.click();

      const bookingDialog = page.getByRole("dialog", {
        name: /^Book (?:table at )?/i
      });
      await expect(bookingDialog).toBeVisible();
      await assertButtonHitTestableAndInViewport(
        page,
        bookingDialog.getByRole("button", { name: "Close booking dialog" }),
        "Booking ×"
      );
      await bookingDialog.getByRole("button", { name: "Close booking dialog" }).click();
      await expect(bookingDialog).toBeHidden();

      const scrollYBeforeVenueClose = await page.evaluate(() =>
        Math.round(window.scrollY)
      );
      expect(scrollYBeforeVenueClose).toBeGreaterThanOrEqual(cardScrollY - 40);
      await venueDialog.getByRole("button", { name: "Close venue details" }).click();
      await expect(venueDialog).toBeHidden();
      await assertScrollUnlockedAndRestored(page, scrollYBeforeVenueClose);
    }

    expect(errors).toEqual([]);
  });
});
