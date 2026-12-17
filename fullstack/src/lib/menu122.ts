import type { MenuSnapshot } from "./venue-menus";

export const menu122: Record<string, readonly MenuSnapshot[]> = {
  "sydney:fishbowl": [{
    label: "Select Barangaroo · Tenancy C1.02, Scotch Row · base prices before extras",
    url: "https://order.thisbowl.com/en-au/",
    checked: "2026-12-13",
    dishes: [
      { name: "Salmon O.G. bowl", priceAUD: 16.9 },
      { name: "Chicken O.G. bowl", priceAUD: 15.9 },
      { name: "Braised beef bowl", priceAUD: 18.9 },
      { name: "Tofu Boys bowl", priceAUD: 14.4 },
    ],
  }],
  "sydney:lune-croissanterie": [{
    label: "Metro Martin Place · Castlereagh St entry · same-day pickup",
    url: "https://oo.abacus.co/en/store/6460516/menu/",
    checked: "2026-12-13",
    dishes: [
      { name: "Traditional croissant", priceAUD: 7.8 },
      { name: "Morning bun", priceAUD: 10.1 },
      { name: "Ham and Gruyère croissant", priceAUD: 12.8 },
      { name: "Almond croissant", priceAUD: 13 },
    ],
  }],
};
