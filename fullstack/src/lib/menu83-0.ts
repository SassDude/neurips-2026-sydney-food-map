import type { MenuSnapshot } from "./venue-menus";

const checked = "2026-12-12";

export const menu83_0: Record<string, readonly MenuSnapshot[]> = {
  "sydney:sushi-hub": [{
    label: "World Square, Shop 09.K4, 644 George St (outside Coles) · online pickup",
    url: "https://order.sushihub.com.au/store/Sushi%20Hub%20-%20World%20Tower",
    checked,
    dishes: [
      { name: "Avocado & cucumber roll", priceAUD: 4 },
      { name: "Brown rice salmon avocado roll", priceAUD: 5.2 },
      { name: "Grilled salmon nigiri", priceAUD: 2.3 },
      { name: "BBQ unagi box", priceAUD: 10.5 },
      { name: "Salmon & prawn box", priceAUD: 11 },
      { name: "Assorted sushi box", priceAUD: 17 },
    ],
  }],
  "sydney:ooshman-waterloo": [{
    label: "83/788 Bourke St, Waterloo · select Waterloo for online pickup",
    url: "https://order.ooshman.au/",
    checked,
    dishes: [
      { name: "Zaatar & cheese", priceAUD: 9.5 },
      { name: "Sujuk & cheese melt", priceAUD: 12.5 },
      { name: "Chicken & mushroom boat", priceAUD: 13.5 },
      { name: "Fully Tabouli wrap", priceAUD: 15.5 },
      { name: "Chicken lemongrass pizza", priceAUD: 20 },
      { name: "Spicy prawns & chorizo pizza", priceAUD: 26 },
    ],
  }],
};
