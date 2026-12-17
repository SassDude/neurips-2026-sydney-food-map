import type { MenuSnapshot } from "./venue-menus";

const checked = "2026-12-12";

export const sydneyM52: Record<string, readonly MenuSnapshot[]> = {
  "sydney:mr-wong": [{ label: "Lunch only · 10% service for 8+ Mon–Sat · 10% Sundays · 15% public holidays", url: "https://merivale.com/venues/mrwong/menu/", checked, dishes: [{ name: "Aromatic duck spring rolls (3)", priceAUD: 26 }] }],
  "sydney:nel-restaurant": [{ label: "The Story of Christmas · 12 courses per person · drinks pairings extra", url: "https://www.nelrestaurant.com.au/menu-concepts", checked, set: { kind: "regular", priceAUD: 205 }, dishes: [{ name: "Shrimp on the barbie" }, { name: "Yule Borscht" }] }],
  "sydney:ona-coffee-marrickville": [{ label: "Marrickville · brunch", url: "https://www.onacoffeesydney.com/menu", checked, dishes: [{ name: "Lemon myrtle chilli scramble", priceAUD: 26 }] }],
  "sydney:parami-cbd": [{ label: "Alberta Street · seasonal menu", url: "https://parami.com.au/", checked, dishes: [{ name: "Tori soboro onigiri", priceAUD: 5.5 }] }],
  "sydney:sample-coffee": [{ label: "Surry Hills · summer only, weekdays 7am-3pm", url: "https://samplecoffee.com.au/pages/locations-surry-hills", checked: "2026-12-13", dishes: [{ name: "Pacemaker espresso soft serve", priceAUD: 8 }] }, { archived: true, label: "Surry Hills · summer only", url: "https://samplecoffee.com.au/pages/locations-surry-hills", checked, dishes: [{ name: "Pacemaker espresso soft serve", priceAUD: 8 }] }],
  "sydney:spice-alley": [{ label: "Kensington Street · Nomu Bar", url: "https://spicealley.com.au/wp-content/uploads/2026/05/NomuBar_FoodMenu_0526_WEB.pdf", checked, dishes: [{ name: "Chicken karaage", priceAUD: 13 }] }],
  "sydney:sydney-fish-market": [{ label: "Fish Market Cafe · Glebe takeaway, chips or rice +$1.50, salad +$4.50", url: "https://fishmarketcafe.com.au/menu/", checked: "2026-12-13", dishes: [{ name: "Grilled Atlantic salmon", priceAUD: 23.5 }] }, { archived: true, label: "Fish Market Cafe · Glebe takeaway · sides extra", url: "https://fishmarketcafe.com.au/menu/", checked, dishes: [{ name: "Grilled Atlantic salmon", priceAUD: 23.5 }] }],
};
