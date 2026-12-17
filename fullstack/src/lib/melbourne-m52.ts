import type { MenuSnapshot } from "./venue-menus";

export const melbourneM52: Record<string, readonly MenuSnapshot[]> = {
  "melbourne:moon-mart": [{
    label: "South Melbourne · Sample daytime menu · Weekends +10%, public holidays +15%",
    url: "https://www.moonmart.com.au/menu",
    checked: "2026-12-13",
    dishes: [{ name: "Pork katsu sando", priceAUD: 25 }, { name: "Kimchi jaffle", priceAUD: 16 }]
  }],
  "melbourne:phuoc-thanh": [{
    label: "Richmond · Catering by email · Minimum 10 rolls, plus $5 per box of 10 · Confirm pickup location",
    url: "https://www.phuocthanhbakery.com/catering",
    checked: "2026-12-12",
    dishes: [{ name: "Crispy pork bánh mì (per roll)", priceAUD: 11.7 }]
  }],
  "melbourne:saint-burgs-maribyrnong": [{
    label: "Edgewater Boulevard · Online pickup",
    url: "https://st-burgs.square.site/s/order",
    checked: "2026-12-13",
    dishes: [{ name: "The Durger", priceAUD: 15 }, { name: "The Double D", priceAUD: 18 }]
  }],
  "melbourne:south-melbourne-market-oysters": [{
    label: "Aptus Seafoods · South Melbourne Market online shop",
    url: "https://www.aptusseafoods.com.au/product-category/all-products/",
    checked: "2026-12-12",
    dishes: [{ name: "Cooked tempura prawn rolls", priceAUD: 7.99 }]
  }],
  "melbourne:street-taste-melbourne": [{
    label: "136 Elizabeth Street · Online pickup",
    url: "https://streettastemel.lifeintouch.net/",
    checked: "2026-12-12",
    dishes: [{ name: "Cauliflower taco", priceAUD: 9.5 }, { name: "Beef birria tacos (2)", priceAUD: 19.9 }]
  }],
  "melbourne:sweetie-and-moustache-dessert-lounge": [{
    label: "Russell Street · View Menu",
    url: "https://sweetieandmoustachebar.com.au/",
    checked: "2026-12-12",
    dishes: [{ name: "Lotus French toast", priceAUD: 19 }]
  }]
};
