import { expect, test } from "@playwright/test";

const phone = { width: 320, height: 640 };
test.use({ viewport: phone, hasTouch: true });

test("R163 narrow search dismisses focus on Enter and returns it on Clear", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const search = page.getByRole("searchbox", { name: "Search dish, place or area in Sydney" });
  const clear = page.getByRole("button", { name: "Clear search", exact: true });
  await expect(search).toBeEditable();
  await search.tap();

  // Approximate the space left above a soft keyboard.
  await page.setViewportSize({ ...phone, height: 340 });
  await page.keyboard.type("unagi box");
  await expect(search).toHaveValue("unagi box");
  await expect(search).toBeFocused();
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(clear).toBeInViewport({ ratio: 1 });
  expect(await search.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone.width);

  await page.keyboard.press("Enter");
  await expect(search).not.toBeFocused();
  await page.setViewportSize(phone);
  await expect(page.locator("article[data-venue-card] a").filter({ hasText: "World Square" }).first()).toBeVisible();
  await clear.tap();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await page.keyboard.type("ramen");
  await expect(search).toHaveValue("ramen");
  expect(errors).toEqual([]);
});
