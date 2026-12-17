import { expect, test } from "@playwright/test";

test("Small cards show the suburb and return focus after Escape", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const card = page.locator("article[data-venue-card]").first();
  const open = card.locator("[data-venue-open]");
  await expect(open).toBeVisible();
  await expect(card.locator("span[title].break-words").first()).toBeVisible();
  expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Close venue details" })).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
});
