import type { MenuSnapshot } from "./venue-menus";

const checked = "2026-12-13";

export const menu112_2: Record<string, readonly MenuSnapshot[]> = {
  "melbourne:bakemono-bakers": [{
    label: "273 Little Lonsdale St, Melbourne · next-day pickup, availability varies by time slot",
    url: "https://www.bakemonobakers.com.au/menu.html",
    checked,
    dishes: [
      { name: "Plain croissant", priceAUD: 7 },
      { name: "Chocolate croissant", priceAUD: 8 },
      { name: "Yuzu almond croissant", priceAUD: 11.5 },
      { name: "Ham and cheese croissant", priceAUD: 10.5 },
    ],
  }],
  "melbourne:bitey-kebab": [{
    label: "77 Inkerman St, St Kilda · online pickup, base prices before extras",
    url: "https://bitey-kebab.square.site/s/order",
    checked,
    dishes: [
      { name: "Kebab", priceAUD: 11.99 },
      { name: "Healthy kebab", priceAUD: 12.99 },
      { name: "Potato cake (1 piece)", priceAUD: 1.99 },
    ],
  }],
  "melbourne:joomak": [{
    label: "Basement, 407/409 Swanston St, Melbourne · dine-in table menu, New section",
    url: "https://joomak-melbourne.web.app/#/order/menu",
    checked,
    dishes: [
      { name: "Umami pork yakisoba", priceAUD: 35 },
      { name: "Rosé chicken yakisoba", priceAUD: 38 },
    ],
  }],
};
