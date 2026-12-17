import type { MenuSnapshot } from "./venue-menus";

// HTML prices only. The linked 2023 PDF differs (see MENU-181.md).
export const menu181: Record<string, readonly MenuSnapshot[]> = {
  "sydney:kaska-darlinghurst": [{
    label: "Darlinghurst · All day · undated online menu, confirm prices and surcharges",
    url: "https://kaska-eatery.squarespace.com/menu",
    checked: "2026-12-13",
    dishes: [
      { name: "Avocado toast with soft-boiled egg", priceAUD: 17 },
      { name: "Avocado toast with soft-boiled egg and spicy sesame black beans", priceAUD: 21.5 },
      { name: "Avocado toast with soft-boiled egg and Meredith goats cheese", priceAUD: 21.5 },
      { name: "Roast pumpkin and ferments bowl", priceAUD: 21.5 },
      { name: "Ploughman's plate with leg ham", priceAUD: 23.5 },
      { name: "Tuna, egg, mayo and avocado sandwich", priceAUD: 18.5 },
      { name: "Bang Bang chicken sandwich", priceAUD: 17.5 },
      { name: "4 cheese toastie", priceAUD: 14.5 }
    ]
  }]
};
