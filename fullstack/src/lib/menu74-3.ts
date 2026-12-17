import type { MenuSnapshot } from "./venue-menus";

const checked = "2026-12-12";

export const menu74_3: Record<string, readonly MenuSnapshot[]> = {
  "melbourne:myrtle-wine-bar": [{
    label: "15 Warburton Lane ? drinks list",
    url: "https://www.myrtlewinebar.com.au/s/02112026-Myrtle-Wine-List.pdf",
    checked: "2026-12-13",
    dishes: [
      { name: "Calamansi Fizz", priceAUD: 19 },
      { name: "Passionfruit Coconut Splice", priceAUD: 19 },
      { name: "Bickford?s Ginger Ale", priceAUD: 6 },
    ],
  }, { label: "15 Warburton Lane · Valentine’s Day 2026 only · bookings essential · includes a glass of Blanc de Blanc", url: "https://www.myrtlewinebar.com.au/valentines-day", checked, eventDate: "2026-02-14", archived: true, set: { kind: "event", priceAUD: 129 }, dishes: [{ name: "Rosemary focaccia with whipped ricotta and roast pepper salsa" }, { name: "Duck for two (shared main option)" }] }],
  "melbourne:no-biggie": [{ label: "130 Lonsdale Street · Group Bookings for 8–12 · set menu required for ages 12+ · weekends +10%, public holidays +15%", url: "https://linktr.ee/nobiggie.melb", checked, set: { kind: "regular", priceAUD: 50, minGuests: 8, maxGuests: 12 }, dishes: [{ name: "Steak and fries" }, { name: "Shared Caesar salad" }, { name: "Tiramisu" }] }],
};
