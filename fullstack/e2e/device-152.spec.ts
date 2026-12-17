import { expect, test } from "@playwright/test";

const portrait = { width: 390, height: 844 };
test.use({ viewport: portrait, hasTouch: true });

test("R152 rotating with Filters open releases the sheet and keeps the budget", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const bodyStyles = () => page.evaluate(() => [document.body.style.position, document.body.style.overflow]);
  const initialStyles = await bodyStyles();
  const filters = page.getByRole("button", { name: /^Filters/i });
  const sheet = page.getByRole("dialog", { name: /^(Mobile filters|Filter Sydney Spots)$/i });
  const casual = sheet.getByRole("button", { name: "≤$$ Casual", exact: true });
  await filters.tap();
  await casual.tap();
  await expect(casual).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-modal-shell="true"]')).toHaveCount(1);

  // At 768px the sheet is hidden by CSS. A hidden portal can still lock the page.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('[data-modal-shell="true"]')).toHaveCount(0);
  await expect.poll(bodyStyles).toEqual(initialStyles);
  await page.getByRole("button", { name: /^More Filters/i }).tap();
  const popover = page.getByRole("dialog", { name: "Additional filters" });
  await popover.getByRole("button", { name: "Close filters popover" }).tap();
  await expect(popover).toHaveCount(0);

  await page.setViewportSize(portrait);
  await filters.tap();
  await expect(casual).toHaveAttribute("aria-pressed", "true");
  const show = sheet.getByRole("button", { name: /^Show \d+ Sydney Spots$/ });
  await expect(show).toBeInViewport({ ratio: 1 });
  await show.tap();
  await expect(sheet).toHaveCount(0);
  await expect.poll(bodyStyles).toEqual(initialStyles);
  expect(errors).toEqual([]);
});
