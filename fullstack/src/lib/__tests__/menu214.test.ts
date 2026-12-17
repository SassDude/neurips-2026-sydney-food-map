// @vitest-environment node
import { expect, it } from "vitest";
import { getVenueMenus, matchedDish, sampleDish } from "../venue-menus";

const branch = { city: "sydney", id: "bar-totti-s-cbd" } as const;

it("preserves the CBD sample and earlier search results", () => {
  expect(sampleDish(branch, new Date("2026-12-13"))).toMatchObject({
    name: "Wood-fired bread", priceAUD: 19.5, checked: "2026-12-12"
  });
  expect(matchedDish(branch, "burrata")).toMatchObject({ priceAUD: 19.5, checked: "2026-12-12" });
});

it("finds all 57 additional prices at the correct branch and distinguishes portion sizes", () => {
  const edition = getVenueMenus(branch).find(menu => menu.checked === "2026-12-13");
  expect(edition?.dishes).toHaveLength(57);
  for (const dish of edition!.dishes) {
    expect(dish.priceAUD).toBeGreaterThan(0);
    expect(matchedDish(branch, dish.name)).toMatchObject({
      ...dish, checked: "2026-12-13", url: "https://merivale.com/venues/bar-tottis/menu/"
    });
  }
  expect(matchedDish(branch, "half tomatoes")?.priceAUD).toBe(9.5);
  expect(matchedDish(branch, "whole tomatoes")?.priceAUD).toBe(17.5);
  expect(matchedDish(branch, "lobster vodka")?.priceAUD).toBe(79);
  expect(matchedDish({ ...branch, city: "melbourne" }, "lobster vodka")).toBeUndefined();
});
