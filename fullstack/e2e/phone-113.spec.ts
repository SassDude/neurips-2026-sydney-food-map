import { expect, test, type Locator } from "@playwright/test";

// Keep Chromium's desktop layout engine and enable touch on both projects.
test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

async function expectNoOverflow(surface: Locator) {
  await expect.poll(() => surface.evaluate(el => el.scrollWidth - el.clientWidth),
    { message: `Horizontal overflow on ${surface}` }).toBeLessThanOrEqual(1);
}

async function expectReachable(control: Locator) {
  await expect(control).toBeInViewport({ ratio: 1 });
  await expect.poll(() => control.evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
}

async function expectKeyboardFocus(control: Locator) {
  await expect(control).toBeFocused();
  await expect(control).toHaveCSS("outline-style", "solid");
  await expect.poll(() => control.evaluate(el =>
    el.matches(":focus-visible") && parseFloat(getComputedStyle(el).outlineWidth) > 0
  )).toBe(true);
  await expectReachable(control);
}

test("R113 narrow Explore filters support touch and visible keyboard focus", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() !== "error") return;
    const url = message.location().url;
    if (/^https?:/.test(url) && new URL(url).origin !== new URL(page.url()).origin) return;
    // Local Next does not serve the Vercel analytics script.
    if (url.includes("/_vercel/insights/") || message.text().includes("/_vercel/insights/")) return;
    errors.push(message.text());
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("searchbox", { name: "Search dish, place or area in Sydney" })).toBeEditable();
  const root = page.locator("html");
  const filters = page.getByRole("button", { name: /^Filters/i });
  const drawer = page.getByRole("dialog", { name: /Filter Sydney Spots/i });
  const close = drawer.getByRole("button", { name: "Close", exact: true });
  const show = drawer.getByRole("button", { name: /^Show \d+ Sydney Spots$/i });
  const casual = drawer.getByRole("button", { name: "≤$$ Casual", exact: true });

  await expectNoOverflow(root);
  await filters.scrollIntoViewIfNeeded();
  await filters.tap();
  await expectReachable(close);
  await casual.tap();
  await expect(casual).toHaveAttribute("aria-pressed", "true");
  const scrollRegions = drawer.locator('[data-modal-scroll="true"]');
  await expect(scrollRegions.first()).toBeVisible();
  for (const region of await scrollRegions.all()) await expectNoOverflow(region);
  await expectReachable(show);
  await show.tap();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("button", { name: /Remove Cost: .*Casual/ })).toBeVisible();
  await expectNoOverflow(root);

  await filters.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await expectReachable(filters);
  const startY = await page.evaluate(() => window.scrollY);
  await filters.tap();
  await expect(drawer).toBeVisible();
  await page.locator('[data-modal-backdrop="true"]').tap({ position: { x: 20, y: 20 } });
  await expect(drawer).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe("");
  await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - startY))
    .toBeLessThanOrEqual(40);

  await filters.tap();
  await expect(drawer).toBeFocused();
  await page.keyboard.press("Tab");
  await expectKeyboardFocus(close);
  await page.keyboard.press("Shift+Tab");
  await expectKeyboardFocus(show);
  await page.keyboard.press("Enter");
  await expect(drawer).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.body.style.position)).toBe("");
  expect(errors).toEqual([]);
});

