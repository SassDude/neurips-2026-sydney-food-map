import type { MenuSnapshot } from "./venue-menus";

// Branch pickup prices. The check date records observation, not publication.
export const menu144: Record<string, readonly MenuSnapshot[]> = {
  "sydney:anita-gelato": [{
    sharingOnly: true,
    label: "Chippendale · 28 Broadway · pickup tubs and boxes",
    url: "https://anita.bopple.app/anita-chippendale/menu",
    checked: "2026-12-13",
    dishes: [
      { name: "Small gelato tub (up to three flavours)", priceAUD: 28 },
      { name: "Large gelato tub (up to four flavours)", priceAUD: 50 },
      { name: "Small yogurt box", priceAUD: 28 },
      { name: "Large yogurt box", priceAUD: 50 },
    ],
  }],
  "sydney:harrys-cafe-de-wheels": [{
    label: "Woolloomooloo · Cowper Wharf Road at Dowling Street · pickup",
    url: "https://harryscafe.loke.app/20821/menu",
    checked: "2026-12-13",
    dishes: [
      { name: "6 popcorn pies", priceAUD: 9.9 },
      { name: "12 popcorn pies", priceAUD: 17.9 },
      { name: "20 popcorn pies", priceAUD: 27.9 },
      { name: "30 popcorn pies", priceAUD: 39.9 },
      { name: "Cheese dog", priceAUD: 12.9 },
      { name: "Cheesy chips", priceAUD: 9.9 },
    ],
  }],
  "sydney:homm-dessert-homme": [{
    label: "Homm Dessert Haymarket · Ultimo Road · pickup",
    url: "https://hommdesserthaymarket.lifeintouch.net/",
    checked: "2026-12-13",
    dishes: [
      { name: "Thai tea avalanche bingsu", priceAUD: 27.8 },
      { name: "Mango sticky rice bingsu", priceAUD: 25.8 },
      { name: "Salted egg coconut bingsu", priceAUD: 27.8 },
      { name: "Homm’s taro bingsu", priceAUD: 27.8 },
    ],
  }],
};
