import { expect, test } from "@playwright/test";

const portrait = { width: 360, height: 740 };
const landscape = { width: portrait.height, height: portrait.width };

test.use({ isMobile: true, hasTouch: true, viewport: portrait });

test("phone discovery keeps an area query through rotation and returns focus on dismissal", async ({ page }) => {
  await page.goto("/");
  const actions = page.getByRole("group", { name: "Quick actions" });
  await actions.getByRole("button", { name: "Find food" }).tap();
  await expect(page.getByRole("searchbox", { name: "Search dish, place or area in Sydney" })).toBeFocused();

  // Open from keyboard focus because WebKit doesn't always focus tapped buttons.
  const trigger = page.getByRole("button", { name: "Search area", exact: true });
  await trigger.press("Enter");
  const picker = page.getByRole("dialog", { name: "Search area" });
  const query = picker.getByRole("searchbox");
  await query.fill("Haymarket");
  await page.setViewportSize(landscape);
  await expect(query).toHaveValue("Haymarket");
  await expect(picker.getByRole("button", { name: /^Haymarket (Suburb|Landmark)$/ })).toBeInViewport();
  await picker.getByRole("button", { name: "Close", exact: true }).tap();
  await expect(picker).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.setViewportSize(portrait);
  await trigger.tap();
  await expect(query).toHaveValue("");
  await picker.getByRole("button", { name: "Close", exact: true }).tap();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});

test.describe("Melbourne discovery", () => {
  test.use({
    permissions: ["geolocation"],
    geolocation: { latitude: -37.8136, longitude: 144.9631 },
  });

  test("switching from St Kilda to GPS moves the same radius to the CBD", async ({ page }) => {
    await page.route("https://photon.komoot.io/reverse**", route => route.fulfill({
      json: { features: [{ properties: { suburb: "Melbourne CBD" } }] },
    }));
    await page.goto("/melbourne");
    const area = page.getByRole("button", { name: /^Search area/ });
    const picker = page.getByRole("dialog", { name: "Search area" });
    await area.tap();
    await picker.getByRole("searchbox").fill("St Kilda");
    await picker.getByRole("button", { name: /^St Kilda (Suburb|Landmark)$/ }).tap();
    await expect(area).toHaveAccessibleName("Search area St Kilda");

    const filters = page.getByRole("button", { name: /^Filters.*Price.*Cuisine/ });
    const drawer = page.getByRole("dialog", { name: "Filter Melbourne Spots" });
    const show = drawer.getByRole("button", { name: /^Show [1-9]\d* Melbourne Spots$/ });
    await filters.tap();
    const radius = drawer.getByRole("group", { name: "Distance from St Kilda" })
      .getByRole("button", { name: "1.5km", exact: true });
    await radius.tap();
    await expect(radius).toHaveAttribute("aria-pressed", "true");
    await show.tap();
    await expect(drawer).toBeHidden();

    const chip = page.getByRole("button", { name: "Remove <=1.5km", exact: true });
    await expect(chip).toBeVisible();
    const venues = page.locator("article[data-venue-card] [data-venue-open]");
    await expect(venues.first()).toBeVisible();
    const localSpot = await venues.first().innerText();

    const actions = page.getByRole("group", { name: "Quick actions" });
    await actions.getByRole("button", { name: "Near Me", pressed: false }).tap();
    await expect(actions.getByRole("button", { name: "GPS On", pressed: true })).toBeVisible();
    await expect(area).toHaveAccessibleName("Search area");
    await expect(page.getByText("Distances from Melbourne CBD", { exact: true })).toBeVisible();
    await expect(chip).toBeVisible();
    // The two 1.5 km circles are disjoint.
    await expect(venues.first()).toBeVisible();
    await expect(venues.getByText(localSpot, { exact: true })).toHaveCount(0);
    await filters.tap();
    const gps = drawer.getByRole("group", { name: "Distance from you (GPS)" });
    await expect(gps.getByRole("button", { name: "1.5km", pressed: true })).toBeVisible();
    await show.tap();
    await expect(drawer).toBeHidden();
  });
});
