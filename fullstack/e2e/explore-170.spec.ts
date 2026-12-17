import { expect, test } from "@playwright/test";

test("A–Z adds letter groups in place and keeps direct jumps available", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("article[data-venue-card]").first()).toBeVisible();
  await page.locator("#explore-tab-az").click();
  const more = page.getByRole("button", { name: /Show more places from/ });
  await expect(more).toBeVisible();
  const cards = page.locator("article[data-venue-card]");
  const initial = await cards.count();
  const letter = (await more.innerText()).trim().slice(-1);
  await more.click();
  await expect(page.locator(`[id="az-heading-${letter}"]`)).toBeFocused();
  expect(await cards.count()).toBeGreaterThan(initial);
  const index = page.getByRole("group", { name: "Jump to letter" });
  await index.getByRole("button", { name: "S", exact: true }).click();
  await expect(more).toHaveCount(0);
  await expect(cards.first()).toBeVisible();
  await index.getByRole("button", { name: "All", exact: true }).click();
  await expect(more).toBeVisible();
  await expect(cards).toHaveCount(initial);
});
