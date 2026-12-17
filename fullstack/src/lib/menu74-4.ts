import { recheckedSydney } from "./menu-recheck.ts";
import type { MenuSnapshot } from "./venue-menus";

const checked = "2026-12-12";

const original: Record<string, readonly MenuSnapshot[]> = {
  "sydney:mamuki-bake-bar": [{ label: "16 Glebe Point Rd, Glebe · online pickup", url: "https://glebe.mamuki.com.au/", checked, dishes: [{ name: "Ochazuke", priceAUD: 25.9 }] }],
  "sydney:fiore-bread": [{ label: "129 Blues Point Road, McMahons Point · pickup drinks", url: "https://bopple.app/fiore-bread/menu", checked, dishes: [{ name: "San Pellegrino Chinotto (330 ml)", priceAUD: 4.5 }, { name: "Acqua Panna (250 ml glass)", priceAUD: 4 }] }],
  "sydney:sonoma-bakery": [{ label: "32–44 Birmingham St, Alexandria · seasonal bakery pickup", url: "https://sonomabakery.bopple.app/sonoma-alexandria", checked, dishes: [{ name: "Strawberry Rhubarb Volcano", priceAUD: 10 }, { name: "Fruit mince tart (single)", priceAUD: 4.5 }, { name: "Coconut Rocher (10 pack)", priceAUD: 18 }] }],
};

export const menu74_4 = { ...original, ...recheckedSydney(original, "mamuki-bake-bar") };
