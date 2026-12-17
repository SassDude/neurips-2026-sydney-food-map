import { expect, test } from "@playwright/test";

test("Narrow beta page shows every role before scrolling and keeps privacy details before launch", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/beta");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const roles = page.getByRole("group", { name: "Choose a role" }).getByRole("button");
  await expect(roles).toHaveCount(3);
  for (const role of await roles.all()) {
    await expect(role).toBeInViewport({ ratio: 1 });
    expect(await role.evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const start = page.getByRole("link", { name: /Start task/ });
  const disclosure = page.locator("#trial-disclosure");
  await expect(disclosure).toBeVisible();
  await expect(start).toHaveAccessibleDescription(/(Practice mode|Live trial).*Supervised sessions.*public on GitHub/);
  expect(await disclosure.evaluate(node => node.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(await start.evaluate(node => node.getBoundingClientRect().top));
});

test("Keyboard users can change beta roles and reach the selected task", async ({ page, browserName }) => {
  await page.goto("/beta");
  const diner = page.getByRole("button", { name: "Everyday diner" });
  const business = page.getByRole("button", { name: /Business traveller/ });
  const organiser = page.getByRole("button", { name: "Dinner organiser" });
  const start = page.getByRole("link", { name: /Start task/ });
  await expect(diner).toHaveAttribute("aria-pressed", "true");
  // Mobile WebKit can skip buttons during Tab traversal.
  if (browserName === "webkit") await business.focus();
  else await diner.press("Tab");
  await expect(business).toBeFocused();
  await page.keyboard.press("Space");
  await expect(diner).toHaveAttribute("aria-pressed", "false");
  await expect(business).toHaveAttribute("aria-pressed", "true");
  await expect(start).toHaveAttribute("href", "/melbourne");
  if (browserName === "webkit") await organiser.focus();
  else await page.keyboard.press("Tab");
  await expect(organiser).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(organiser).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 2 })).toContainText("30-person");
  await expect(start).toHaveAttribute("href", "/partners");
  if (browserName !== "webkit") {
    await page.keyboard.press("Tab");
    await expect(start).toBeFocused();
  }
});
