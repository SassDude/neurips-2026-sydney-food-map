import { expect, test, type Page } from "@playwright/test";

test("branch photos open from the venue sheet and menu attribution survives switching groups", async ({ page }) => {
  // Substitute bytes only. The branch lookup, captions, source and URLs are real.
  await page.route("https://images.squarespace-cdn.com/**", route => route.fulfill({
    contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"/>'
  }));
  await page.goto("/?venue=cairo-takeaway");
  const gallery = page.getByRole("region", { name: "Restaurant photos" });
  for (const kind of ["Food", "Menu"]) {
    await gallery.getByRole("button", {name: new RegExp(kind + " photos")}).click();
    const viewer = page.getByRole("dialog", {name: new RegExp(kind + " photos at Cairo Takeaway", "i")});
    await expect(viewer.getByRole("link", {name: /Source/})).toHaveAttribute("href", /cairotakeaway\.com/);
    if (kind === "Menu") await expect(viewer.getByRole("link", {name: /full-size menu/})).toHaveAttribute("href", /Menu_Sep2025/);
    await viewer.getByRole("button", {name: "Close", exact: true}).last().click();
    await expect(viewer).toBeHidden();
    await expect(gallery).toBeVisible();
  }
});

async function expectResults(page: Page, cuisine: RegExp) {
  const cards = page.locator("article[data-venue-card]");
  await expect(cards.first()).toBeVisible();
  await expect(cards.filter({ hasNot: page.getByText(cuisine) })).toHaveCount(0);
}

test("Search area sorts filtered spots by distance and clears independently", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {value: {
      getCurrentPosition(success: PositionCallback) {
        window.addEventListener("late-position", () => success({
          coords: {latitude: -37.8136, longitude: 144.9631}
        } as GeolocationPosition), {once:true});
        document.documentElement.dataset.gpsRequested = "yes";
      }
    }});
  });
  await page.goto("/?cuisine=Japanese");
  const japanese = page.getByRole("button", { name: "Remove Japanese" });
  await expect(japanese).toBeVisible();
  const trigger = page.getByRole("button", { name: /^Search area/ });
  const dialog = page.getByRole("dialog", { name: "Search area" });
  const search = dialog.getByRole("searchbox");
  await page.getByRole("button", {name: "Near Me", exact:true}).first().click();
  await expect(page.locator("html")).toHaveAttribute("data-gps-requested", "yes");
  await trigger.click();
  await search.fill("Haymarket");
  await dialog.getByRole("button", { name: /^Haymarket (Suburb|Landmark)/ }).click();
  await expect(dialog).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event("late-position")));
  await expect(trigger).toHaveAccessibleName("Search area Haymarket");
  await expect(page.getByRole("button", { name: /^Near .*nearest distance/, pressed: true })).toBeVisible();
  await expectResults(page, /^Japanese$/);

  await trigger.click();
  await expect(search).toHaveValue("");
  await dialog.getByRole("button", { name: /^Clear search area .*Haymarket/ }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toHaveAccessibleName("Search area");
  await expect(japanese).toBeVisible();
});

test("a multi-cuisine link supports removing and restoring individual cuisines", async ({ page, isMobile }) => {
  await page.goto("/?cuisine=Japanese%7CKorean");
  const chips = page.getByRole("group", { name: "Active filters" });
  const japanese = chips.getByRole("button", { name: "Remove Japanese" });
  const korean = chips.getByRole("button", { name: "Remove Korean" });
  await expect(japanese).toBeVisible();
  await expect(korean).toBeVisible();
  await expectResults(page, /^(Japanese|Korean)$/);

  await japanese.click();
  await expect(japanese).toHaveCount(0);
  await expect(korean).toBeVisible();
  await expectResults(page, /^Korean$/);

  await page.getByRole("button", { name: isMobile ? /^Filters.*Price.*Cuisine/ : /^More Filters/ }).click();
  const picker = page.getByRole("group", { name: /Cuisine .*match any/ });
  await picker.getByRole("button", { name: "Japanese", pressed: false }).click();
  await expect(picker.getByRole("button", { pressed: true })).toHaveCount(2);
  await expect(picker.getByRole("button", { name: "Korean", pressed: true })).toBeVisible();
  await page.getByRole("button", {
    name: isMobile ? /^Show \d+ Sydney Spots$/ : "Close filters popover",
  }).click();
  await expect(japanese).toBeVisible();
  await expectResults(page, /^(Japanese|Korean)$/);

  await korean.click();
  await expect(korean).toHaveCount(0);
  await expectResults(page, /^Japanese$/);
  await japanese.click();
  await expect(japanese).toHaveCount(0);
});
