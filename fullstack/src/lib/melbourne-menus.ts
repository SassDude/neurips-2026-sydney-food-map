import type { MenuSnapshot } from "./venue-menus";

export const melbourneMenus: Record<string, readonly MenuSnapshot[]> = {
  "melbourne:askal-melbourne": [
    {
      label: "Bahala ka na! · group banquet for 8 or more",
      url: "https://www.askalmelbourne.com/menu",
      checked: "2026-12-12",
      set: { kind: "regular", priceAUD: 90, minGuests: 8 },
      dishes: [
        { name: "Pandesal with coconut butter" },
        { name: "Chicken inasal skewer" },
        { name: "Lamb shoulder kaldereta" },
        { name: "Cashew praline sylavanas ice cream sandwich" }
      ]
    }
  ],
  "melbourne:bar-liberty": [
    {
      label: "Set menu (sample) · Mon–Sat · required for groups of 6+",
      url: "https://barliberty.com/welcome",
      checked: "2026-12-12",
      set: { kind: "regular", priceAUD: 85 },
      dishes: [
        { name: "Cured rainbow trout with green olive" },
        { name: "Apera chicken with broad beans" },
        { name: "Bavarian cream with roasted rhubarb" },
        { name: "Lamington" }
      ]
    }
  ],
  "melbourne:nomad-melbourne": [
    {
      label: "À la carte",
      url: "https://nomad.melbourne/",
      checked: "2026-12-12",
      dishes: [
        { name: "Hawkesbury River school prawns", priceAUD: 22 },
        { name: "Wood-fired flatbread with za’atar", priceAUD: 15 },
        { name: "Hibiscus and black lime granita", priceAUD: 19 },
        { name: "Olive oil ice cream sandwich", priceAUD: 25 }
      ]
    },
    {
      label: "Feast · shared by the table · minimum 2 · +10% Sundays, +15% public holidays",
      url: "https://nomad.melbourne/",
      checked: "2026-12-12",
      set: { kind: "regular", priceAUD: 125, minGuests: 2 },
      dishes: [
        { name: "Bluefin tuna escabeche" },
        { name: "Zucchini flowers with truffle honey" },
        { name: "Charcoal roast chicken with harissa" },
        { name: "Olive oil ice cream sandwich" }
      ]
    }
  ],
  "melbourne:supernormal-melbourne": [
    {
      label: "À la carte",
      url: "https://supernormal.net.au/menu",
      checked: "2026-12-12",
      dishes: [
        { name: "Pan-fried pork dumplings (6)", priceAUD: 23 },
        { name: "Duck bao", priceAUD: 34 },
        { name: "Mushroom and Koshihikari rice claypot", priceAUD: 39 },
        { name: "Whole flounder with dashi", priceAUD: 65 }
      ]
    },
    {
      label: "Banquet · lamb shoulder",
      url: "https://supernormal.net.au/menu",
      checked: "2026-12-12",
      set: { kind: "regular", priceAUD: 90 },
      dishes: [
        { name: "Korean rice cakes" },
        { name: "Prawn and chicken dumplings" },
        { name: "Szechuan lamb shoulder" },
        { name: "Peanut butter parfait" }
      ]
    },
    {
      label: "Banquet · lobster roll and rib-eye",
      url: "https://supernormal.net.au/menu",
      checked: "2026-12-12",
      set: { kind: "regular", priceAUD: 130 },
      dishes: [
        { name: "New England lobster roll" },
        { name: "Pork and chive dumplings" },
        { name: "Boneless rib-eye with nori mustard" },
        { name: "Peanut butter parfait" }
      ]
    }
  ],
  "melbourne:tipo-00": [
    {
      label: "À la carte",
      url: "https://www.tipo00.com.au/home",
      checked: "2026-12-12",
      dishes: [
        { name: "Squid ink tagliolini with bottarga", priceAUD: 40 },
        { name: "King prawn spaghetti", priceAUD: 60 },
        { name: "Wagyu beef pappardelle", priceAUD: 42 },
        { name: "Potato gnocchi with braised duck", priceAUD: 44 }
      ]
    },
    {
      // Group policy: https://www.tipo00.com.au/reservations
      label: "Chef’s menu · groups of 6+ must choose a set menu",
      url: "https://www.tipo00.com.au/home",
      checked: "2026-12-12",
      set: { kind: "regular", priceAUD: 110 },
      dishes: [{ name: "Chef’s selection of starters, pasta and dessert" }]
    }
  ]
};
