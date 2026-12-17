import { expect, test } from "@playwright/test";

test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 640 } });

test("A host can rotate a narrow phone and finish seating without losing consent", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/partner-brief.html");
  await page.getByRole("link", { name: /Try the dinner demo/ }).tap();
  const cuisine = page.getByLabel("Lou’s host table");
  await expect(cuisine).toBeEnabled();
  await expect(cuisine.locator('option[value="Thai"]')).toBeDisabled();
  await cuisine.selectOption("Japanese");
  const consent = page.getByRole("checkbox", { name: /Lou agreed/ });
  await expect(consent).not.toBeChecked();
  await consent.tap();
  await page.setViewportSize({ width: 640, height: 320 });
  await expect(consent).toBeChecked();
  await expect(cuisine).toHaveValue("Japanese");
  await page.getByRole("button", { name: "Seat Lou" }).tap();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(page.getByText(/30 matched · 5 tables · 0 unmatched/)).toBeVisible();
  await expect(page.getByText("6/6", { exact: true })).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
