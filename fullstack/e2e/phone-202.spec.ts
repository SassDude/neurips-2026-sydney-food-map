import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });

test("Touch handoff keeps the chosen role through rotation and return from a new tab", async ({ page, context }) => {
  await page.goto("/beta");
  const role = page.getByRole("button", { name: /Business traveller/ });
  await role.tap();
  await expect(role).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 740, height: 360 });
  const start = page.getByRole("link", { name: /Start task/ });
  await expect(start).toHaveAttribute("href", "/melbourne");
  const tab = context.waitForEvent("page");
  await start.tap();
  const task = await tab;
  await task.waitForURL("**/melbourne");
  await task.close();
  await page.bringToFront();
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(role).toBeDisabled();
  await expect(role).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Stop timer/ }).tap();
  const outcome = page.locator('select[name="outcome"]');
  await expect(outcome).toBeFocused();
  await expect(outcome).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: /Reset task|End without sending/ }).tap();
  await expect(role).toBeFocused();
  await expect(role).toBeEnabled();
});
