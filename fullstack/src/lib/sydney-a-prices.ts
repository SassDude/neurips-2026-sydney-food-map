import type { MenuSnapshot } from "./venue-menus";

const checked = "2026-12-12";

export const sydneyAPrices: Record<string, readonly MenuSnapshot[]> = {
  "sydney:6head": [{
    label: "Sydney à la carte",
    url: "https://6head.com.au/sydney-restaurant/all-day-menu/",
    checked,
    dishes: [
      { name: "Kombu-cured yellowtail kingfish", priceAUD: 39 },
      { name: "Sesame-seared yellowfin tuna", priceAUD: 34 },
      { name: "Wagyu beef tartare", priceAUD: 39 }
    ]
  }],
  "sydney:alberto-s-lounge": [{
    label: "A la carte · 10% service for 6+, Sundays +10%, public holidays +15%",
    url: "https://swillhouse.com/wp-content/uploads/menus/Alberto-Main-Menu_16.11.26_v2-1.pdf",
    checked: "2026-12-13",
    dishes: [
      { name: "Fried calamari with sage and lemon", priceAUD: 26 },
      { name: "Spaghetti carbonara", priceAUD: 42 },
      { name: "Risotto al salto with braised oxtail", priceAUD: 58 }
    ]
  }, { archived: true,
    label: "À la carte",
    url: "https://swillhouse.com/wp-content/uploads/menus/Alberto-Main-Menu_16.11.26_v2-1.pdf",
    checked,
    dishes: [
      { name: "Fried calamari with sage and lemon", priceAUD: 26 },
      { name: "Spaghetti carbonara", priceAUD: 42 },
      { name: "Risotto al salto with braised oxtail", priceAUD: 58 }
    ]
  }],
  "sydney:alfie-s": [{
    label: "Steak and sides",
    url: "https://www.liquidandlarder.com.au/venues/alfies/menus/",
    checked,
    dishes: [
      { name: "Sirloin with green mustard (220g)", priceAUD: 46 },
      { name: "Confit garlic mushrooms (full portion)", priceAUD: 18 },
      { name: "Charred cauliflower fioretto (full portion)", priceAUD: 18 }
    ]
  }],
  "sydney:armorica": [{
    label: "À la carte",
    url: "https://cdn.prod.website-files.com/667c021b0b149037e3e82bb2/6b05263bee69e02bf42f3d20_ALC%2024.11.26.pdf",
    checked,
    dishes: [
      { name: "Spanner crab cake (1)", priceAUD: 14 },
      { name: "Pork and duck terrine", priceAUD: 32 },
      { name: "1824 Angus beef tartare", priceAUD: 35 }
    ]
  }],
  "sydney:auvers-haymarket": [{
    label: "Darling Square · brunch and lunch",
    url: "https://www.auverscafe.com.au/_files/ugd/fe74a5_5bb571bdd94044c59c0463f2a5b47537.pdf",
    checked,
    dishes: [
      { name: "Singapore chilli crab omelette", priceAUD: 26 },
      { name: "Wagyu noodle", priceAUD: 38 },
      { name: "Singapore chilli lobster pasta", priceAUD: 46 }
    ]
  }],
  "sydney:balcon-by-tapavino": [{
    label: "À la carte",
    url: "https://www.balconrestaurant.com.au/_files/ugd/492c42_ff0da8ef0813442f80a53e85bd57c5ab.pdf",
    checked,
    dishes: [
      { name: "Josper roasted eggplant", priceAUD: 24 },
      { name: "Galician-style Fremantle octopus", priceAUD: 37 },
      { name: "Basque sirloin steak (250g)", priceAUD: 59 }
    ]
  }],
  "sydney:bar-conte": [{
    label: "Surry Hills · pasta",
    url: "https://barconte.com.au/menu-surry-hills",
    checked,
    dishes: [
      { name: "Gnocchi with gorgonzola and walnuts", priceAUD: 32 },
      { name: "Busiate with prawns", priceAUD: 44 },
      { name: "Lamb ragù pappardelle", priceAUD: 48 }
    ]
  }],
  "sydney:bella-brutta": [{
    label: "Dine-in pizza",
    url: "https://www.bellabrutta.com.au/s/BB-Menu-AUG-2026.pdf",
    checked,
    dishes: [
      { name: "Margherita", priceAUD: 26 },
      { name: "Pepperoni", priceAUD: 36 },
      { name: "Clam with pecorino and fermented chilli", priceAUD: 39 }
    ]
  }],
  "sydney:bellucci-cucina": [{
    label: "Lunch and dinner",
    url: "https://bellucci.com.au/wp-content/uploads/2026/12/SUMMER_MENU_26_271.pdf",
    checked,
    dishes: [
      { name: "Margherita pizza", priceAUD: 26.5 },
      { name: "Calzone", priceAUD: 29 },
      { name: "Lamb ragù pappardelle", priceAUD: 37 }
    ]
  }],
  "sydney:bistecca": [{
    label: "Dining room",
    url: "https://www.liquidandlarder.com.au/venues/bistecca/menus/",
    checked,
    dishes: [
      { name: "Porchetta with pickled celery", priceAUD: 15 },
      { name: "Beetroot-cured kingfish", priceAUD: 20 },
      { name: "Bistecca alla Fiorentina (per 100g)", priceAUD: 22 }
    ]
  }],
  "sydney:blackbird-cafe": [{
    label: "Entrées to share",
    url: "https://blackbirdcafe.com.au/menu/food-menu/",
    checked,
    dishes: [
      { name: "Salt and pepper calamari", priceAUD: 30 },
      { name: "Pumpkin, pea and mozzarella arancini (4)", priceAUD: 25 },
      { name: "Chicken tacos", priceAUD: 25 }
    ]
  }],
  "sydney:bouillon-l-entrecôte": [{
    label: "Lunch and dinner · hors d’œuvre",
    url: "https://www.lentrecotegroup.com.au/_files/ugd/ec26c3_fce34a723a974a7e82bddc8e575472df.pdf",
    checked,
    dishes: [
      { name: "Sydney rock oyster with mignonette (each)", priceAUD: 8 },
      { name: "Crabe façon Thermidor", priceAUD: 32 },
      { name: "Prawn vol-au-vent", priceAUD: 31 }
    ]
  }],
  "sydney:cafe-sydney": [{
    label: "À la carte",
    url: "https://cafesydney.com/wp-content/uploads/CAFE-SYDNEY-ALC-MENU.pdf",
    checked,
    dishes: [
      { name: "Cavatelli with asparagus and ricotta salata", priceAUD: 39 },
      { name: "Barramundi with sake-steamed clams", priceAUD: 45 },
      { name: "Roast Aylesbury duck breast", priceAUD: 50 }
    ]
  }],
  "sydney:chinta-ria-buddha-love": [{
    label: "Darling Square · à la carte",
    url: "https://www.chintariabuddhalove.com/s/Menu-D-n-3_compressed.pdf",
    checked,
    dishes: [
      { name: "Chilli chicken", priceAUD: 31 },
      { name: "Tofu Ria", priceAUD: 22 },
      { name: "Sambal kangkong", priceAUD: 21 }
    ]
  }],
  "sydney:cho-cho-san": [{
    label: "À la carte",
    url: "https://www.orkhestra.com.au/venues/cho-cho-san/menu",
    checked,
    dishes: [
      { name: "Pork katsu steam bun (each)", priceAUD: 15 },
      { name: "Chicken karaage", priceAUD: 23 },
      { name: "Wagyu udon", priceAUD: 29 }
    ]
  }],
  "sydney:chophouse": [{
    label: "Starters and grill · 10% service for 8+, Sundays +10%, public holidays +15%",
    url: "https://chophousesydney.com.au/food-menu",
    checked: "2026-12-13",
    dishes: [
      { name: "Steak tartare", priceAUD: 29 },
      { name: "Grilled octopus with chimichurri", priceAUD: 31 },
      { name: "Scotch fillet (300g)", priceAUD: 77 }
    ]
  }, { archived: true,
    label: "Starters and grill",
    url: "https://chophousesydney.com.au/food-menu",
    checked,
    dishes: [
      { name: "Steak tartare", priceAUD: 29 },
      { name: "Grilled octopus with chimichurri", priceAUD: 31 },
      { name: "Scotch fillet (300g)", priceAUD: 77 }
    ]
  }],
  "sydney:city-extra": [{
    label: "Circular Quay · à la carte",
    url: "https://cityextra.com.au/city-extra-24hr-menu/",
    checked,
    dishes: [
      { name: "Bruschetta", priceAUD: 16 },
      { name: "Salt and pepper squid", priceAUD: 24 },
      { name: "Seafood mornay crêpes (main)", priceAUD: 38 }
    ]
  }],
  "sydney:clam-bar": [{
    label: "À la carte",
    url: "https://cdn.sanity.io/files/nema3aoc/production_new/671ac413242337aa2d2d01c7b7b6689fbf69c710.pdf/Clam%20Bar%20Web%2022.10.26.pdf",
    checked,
    dishes: [
      { name: "Chopped beef with dill pickles", priceAUD: 32 },
      { name: "Tuna tartare", priceAUD: 38 },
      { name: "Coconut clams", priceAUD: 46 }
    ]
  }],
  "sydney:firedoor": [{
    label: "Six-course dinner per person · sample menu · dry-aged beef upgrade and drinks extra",
    url: "https://firedoor.com.au/menu/",
    checked,
    set: { kind: "regular", priceAUD: 240 },
    dishes: [
      { name: "Bluefin tuna with radish and karkalla" },
      { name: "Murray cod with grilled asparagus" },
      { name: "Westholme wagyu with gem lettuce" }
    ]
  }],
  "sydney:fouratefive": [{
    label: "All-day breakfast",
    url: "https://www.fouratefive.com/",
    checked,
    dishes: [
      { name: "485 breakfast plate", priceAUD: 29 },
      { name: "Beetroot labneh", priceAUD: 23 },
      { name: "Apple, macadamia and coconut bircher", priceAUD: 19 }
    ]
  }],
  "sydney:fratelli-fresh-darling-harbour": [{
    label: "Darling Harbour · pasta and pizza",
    url: "https://hunterstreethospitality.com.au/wp-content/uploads/2026/12/FF_DH_FOOD-MENU_NOV-26_V4.pdf",
    checked,
    dishes: [
      { name: "Prawn linguine", priceAUD: 35 },
      { name: "Crab spaghetti alla chitarra", priceAUD: 36 },
      { name: "Margherita pizza", priceAUD: 28 }
    ]
  }],
  "sydney:golden-century-crown-sydney": [{
    label: "À la carte",
    url: "https://www.crownsydney.com.au/getsydmedia/4bfefaf1-a611-4250-91c1-d50fb3237da1/crown-sydney-restaurants-golden-century-food-menu.pdf?ext=.pdf",
    checked,
    dishes: [
      { name: "Vegetarian spring rolls (3)", priceAUD: 16 },
      { name: "Salt and pepper squid", priceAUD: 44 },
      { name: "Peking duck (half, two courses)", priceAUD: 58 }
    ]
  }],
  "sydney:hustlers-sydney": [{
    label: "À la carte",
    url: "https://cdn.prod.website-files.com/6446583cdb4ffc5d54161f39/6b0c7ce301bb4a25ba925b3d_6b0c7ca808995e04711f1e1a_menu-summer-2026.pdf",
    checked,
    dishes: [
      { name: "Soft As chicken", priceAUD: 39 },
      { name: "Deep-fried lamb ribs", priceAUD: 58 },
      { name: "Baked barramundi", priceAUD: 41 }
    ]
  }],
  "sydney:keg-and-brew-hotel": [{
    label: "Pub menu",
    url: "https://www.kegandbrew.com.au/_files/ugd/b991a6_e9d74585d03f4d0cb598ca7f9bbd4a3a.pdf",
    checked,
    dishes: [
      { name: "Cheeseburger spring rolls (4)", priceAUD: 15 },
      { name: "Pulled pork nachos", priceAUD: 28 },
      { name: "Scotch steak (250g) with two sides and sauce", priceAUD: 44 }
    ]
  }],
  "sydney:king-clarence": [{
    label: "À la carte",
    url: "https://www.bentleyrestaurantgroup.com.au/s/EDITING-KC-MENU-19.pdf",
    checked,
    dishes: [
      { name: "Fish finger bao", priceAUD: 16 },
      { name: "Wild-caught barramundi with tomato ssamjang", priceAUD: 49 },
      { name: "Yamba pippies with roasted chicken butter", priceAUD: 56 }
    ]
  }],
  "sydney:lal-qila-darling-harbour": [{
    label: "Darling Harbour · à la carte",
    url: "https://www.lalqila.com.au/darling-harbour-menu",
    checked,
    dishes: [
      { name: "Shahi samosa", priceAUD: 19.9 },
      { name: "Murgh Makhan (butter chicken)", priceAUD: 29.9 },
      { name: "Shahjahani Sialkoti chops", priceAUD: 35.9 }
    ]
  }]
};
