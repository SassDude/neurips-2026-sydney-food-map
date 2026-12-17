import { expect, test } from "@playwright/test";

test("Explore adds sections and search results in place and resets on filter changes", async ({ page }) => {
  await page.goto("/");
  const cards = page.locator("article[data-venue-card]");
  const sections = page.getByRole("button", { name: "Show more sections" });
  await expect(sections).toBeEnabled();
  const initial = await cards.count();
  expect(initial).toBeGreaterThan(0);
  expect(initial).toBeLessThanOrEqual(12);
  await sections.press("Enter");
  await expect(cards.nth(initial).locator("[data-venue-open]")).toBeFocused();

  const search = page.getByRole("searchbox", { name: /Search dish, place or area in Sydney/ });
  const more = page.getByRole("button", { name: /^Show more places \(/ });
  await search.fill("a");
  await expect(more).toContainText("12 of");
  await expect(cards).toHaveCount(12);
  const first = await cards.first().locator("[data-venue-open]").innerText();
  await more.press("Enter");
  await expect(cards.nth(12).locator("[data-venue-open]")).toBeFocused();
  await expect(cards).toHaveCount(24);
  await expect(cards.first().locator("[data-venue-open]")).toHaveText(first);

  await search.fill("e");
  await expect(cards).toHaveCount(12);
  await expect(more).toContainText("12 of");
  await search.clear();
  await expect(more).toHaveCount(0);
  await expect(sections).toBeVisible();
  await expect(cards).toHaveCount(initial);
});
