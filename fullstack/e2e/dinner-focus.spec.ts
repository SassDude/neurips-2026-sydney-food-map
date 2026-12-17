import { expect, test } from "@playwright/test";

test("Resetting the dinner shortlist restores keyboard focus and keeps phone links clear", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(page.locator("article[data-venue-card]").first()).toBeVisible();
  const picker = page.getByRole("combobox", { name: "Dining occasion" });
  if (await picker.isVisible()) await picker.selectOption({ label: "Business dinner" });
  else await page.getByRole("group", { name: "Dining occasion" }).getByRole("button", { name: "Business dinner" }).click();
  await page.getByText("Office & budget").click();
  await page.getByLabel("Set menu guests").selectOption("6");
  const group = page.getByRole("group", { name: "Dinner shortlist" });
  const remove = group.getByRole("button", { name: /^Remove / });
  await expect(remove).toHaveCount(3);
  await remove.first().press("Enter");
  await expect(group.getByLabel("Add venue to shortlist")).toBeFocused();
  await group.getByRole("button", { name: "Use first 3 matches" }).press("Enter");
  await expect(remove).toHaveCount(3);
  const summary = group.getByText(/Set menu estimates for 6 guests/);
  await expect(summary).toBeFocused();
  if (!isMobile) return;
  await expect.poll(() => group.locator("legend").evaluate(node =>
    node.getBoundingClientRect().top >= document.querySelector("header.sticky")!.getBoundingClientRect().bottom
  )).toBe(true);

  const link = group.getByRole("link").first();
  for (const edge of ["top", "bottom"]) {
    await summary.focus();
    // Simulate a browser leaving focus partly covered at either viewport edge.
    await link.evaluate((node, edge) => {
      const rect = node.getBoundingClientRect();
      const y = edge === "top" ? 2 : window.innerHeight - rect.height - 2;
      window.scrollBy({ top: rect.top - y, behavior: "instant" });
      node.focus({ preventScroll: true });
    }, edge);
    await expect(link).toBeFocused();
    await expect.poll(() => link.evaluate(node => {
      const rect = node.getBoundingClientRect();
      const header = document.querySelector("header.sticky")!.getBoundingClientRect();
      const dock = document.querySelector('nav[aria-label="Mobile quick navigation"]')!.getBoundingClientRect();
      return rect.top >= header.bottom + 4 && rect.bottom <= dock.top - 4;
    })).toBe(true);
  }
});
