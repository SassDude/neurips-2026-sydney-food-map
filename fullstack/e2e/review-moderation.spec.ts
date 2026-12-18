import { expect, test } from "@playwright/test";

test("@synthetic review moderation stays private when signed out", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const response = await page.goto("/admin/reviews");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Review moderation" })).toBeVisible();
  const expected = process.env.PLAYWRIGHT_BASE_URL
    ? /with a moderator account/
    : /with a moderator account|Connect Convex to moderate reviews/;
  await expect(page.getByText(expected)).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});
