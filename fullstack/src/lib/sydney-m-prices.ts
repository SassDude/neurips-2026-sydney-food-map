import type { MenuSnapshot } from "./venue-menus";

const checked = "2026-12-12";

export const sydneyMPrices: Record<string, readonly MenuSnapshot[]> = {
  "sydney:mamak-haymarket": [
    {
      label: "Food menu",
      url: "https://www.mamak.com.au/mamakmenu",
      checked,
      dishes: [
        { name: "Roti canai (1)", priceAUD: 11.5 },
        { name: "Kari ayam", priceAUD: 26 },
        { name: "Kari sayur", priceAUD: 23 }
      ]
    }
  ],
  "sydney:manjits-wharf": [
    {
      label: "Dining menu",
      url: "https://www.manjits.com.au/wp-content/uploads/2026/06/2026-Dining-Menu-Print.pdf",
      checked,
      dishes: [
        { name: "Gol gappa (4)", priceAUD: 15.9 },
        { name: "Samosa chaat", priceAUD: 17.9 },
        { name: "Murgh Mumtaz Begam (butter chicken)", priceAUD: 37.9 }
      ]
    }
  ],
  "sydney:mecca-bah": [
    {
      label: "Main menu",
      url: "https://meccabah.sydney/food-menu/main-menu/",
      checked,
      dishes: [
        { name: "Batata bi kizbara", priceAUD: 19 },
        { name: "Grilled salmon with tabbouleh", priceAUD: 47 },
        { name: "Spiced barramundi", priceAUD: 47 }
      ]
    }
  ],
  "sydney:mumian-dining": [
    {
      label: "Lunch and dinner",
      url: "https://mumian.au/menu",
      checked,
      dishes: [
        { name: "Tempura eggplant", priceAUD: 18 },
        { name: "Scallop and prawn san choy bow (2)", priceAUD: 21 },
        { name: "Kung pao chicken", priceAUD: 36 }
      ]
    }
  ],
  "sydney:nakano-darling": [
    {
      label: "Food menu",
      url: "https://nakanodarling.com.au/new-page-1",
      checked,
      dishes: [
        { name: "Chicken karaage (5 pieces)", priceAUD: 12.9 },
        { name: "Pork gyoza (5 pieces)", priceAUD: 12.9 }
      ]
    }
  ],
  "sydney:nicks-seafood": [
    {
      label: "À la carte",
      url: "https://www.nicksgroup.com.au/wp-content/uploads/2026/10/nsr-main-menu-web.pdf",
      checked,
      dishes: [
        { name: "Sizzling garlic prawns", priceAUD: 34 },
        { name: "Grilled barramundi fillet", priceAUD: 54 },
        { name: "Fisherman’s platter for two", priceAUD: 115 }
      ]
    }
  ],
  "sydney:north-bondi-rsl": [
    {
      label: "Bistro · Daily from 11 am, non-member prices",
      url: "https://northbondirsl.com.au/wp-content/uploads/2026/10/NBRSL_MainMenu_Summer2026_Final.pdf",
      checked,
      dishes: [
        { name: "Margherita pizza", priceAUD: 20.5 },
        { name: "Pepperoni pizza", priceAUD: 24.5 },
        { name: "Pasta alla vodka", priceAUD: 22.5 }
      ]
    }
  ],
  "sydney:pancakes-on-the-rocks": [
    {
      label: "All-day breakfast",
      url: "https://pancakesontherocks.au/menu/",
      checked,
      dishes: [
        { name: "Aussie Sunrise", priceAUD: 19.95 },
        { name: "Pancake Egg N Hash", priceAUD: 18.95 },
        { name: "Pancakes N Scrambled Eggs", priceAUD: 15.95 }
      ]
    }
  ],
  "sydney:planar-darling-quarter": [
    {
      label: "Main menu",
      url: "https://www.planarrestaurant.com.au/menu/main-menu/",
      checked,
      dishes: [
        { name: "Caprese sbagliata", priceAUD: 27 },
        { name: "Risotto ai funghi", priceAUD: 38 },
        { name: "Rigatoni all’amatriciana", priceAUD: 40 }
      ]
    }
  ],
  "sydney:ragazzi-wine-pasta": [
    {
      label: "Food menu · 8 December sample",
      url: "https://cdn.sanity.io/files/b07h8r21/production/460adff8bf801c2a4dc9d0401003da338a723fbb.pdf",
      checked,
      dishes: [
        { name: "Spaghetti cacio e pepe", priceAUD: 31 },
        { name: "Ricotta and artichoke ravioli", priceAUD: 38 },
        { name: "Cavatelli with raw red prawn", priceAUD: 44 }
      ]
    }
  ],
  "sydney:saint-peter": [
    {
      label: "10-course dinner per person · Nightly from 5:30 pm, allow 3 hours · +10% Sundays, +15% public holidays, 10% service for 6+",
      url: "https://www.saintpeter.com.au/reservations",
      checked,
      set: { kind: "regular", priceAUD: 395 },
      dishes: []
    }
  ],
  "sydney:single-o": [
    {
      label: "Surry Hills · All-day dine-in",
      url: "https://cdn.shopify.com/s/files/1/1103/9622/files/menu-surry-hills-single-o.pdf?v=1784259172",
      checked,
      dishes: [
        { name: "Banana bread with espresso butter", priceAUD: 13 },
        { name: "Lemon and pepperberry chicken toastie", priceAUD: 25 }
      ]
    }
  ],
  "sydney:south-dowling-sandwiches": [
    {
      label: "Sandwiches",
      url: "https://www.southdowling.com.au/",
      checked,
      dishes: [
        { name: "The Biatch", priceAUD: 17.5 },
        { name: "The Daniel", priceAUD: 15 },
        { name: "The Justin", priceAUD: 15 }
      ]
    }
  ],
  "sydney:the-apollo": [
    {
      label: "À la carte",
      url: "https://www.orkhestra.com.au/venues/the-apollo-sydney/menu",
      checked,
      dishes: [
        { name: "Taramosalata", priceAUD: 19.5 },
        { name: "Saganaki with honey", priceAUD: 29 },
        { name: "Warrigal greens spanakopita", priceAUD: 25 }
      ]
    },
    {
      label: "Full Greek · whole table · sample banquet, confirm pricing",
      url: "https://www.orkhestra.com.au/venues/the-apollo-sydney/menu",
      checked: "2026-12-13",
      set: { kind: "regular", priceAUD: 82 },
      dishes: [{ name: "Lamb shoulder" }, { name: "Village salad" }, { name: "Saganaki" }]
    }
  ],
  "sydney:the-australian-the-rocks": [
    {
      label: "Share plates",
      url: "https://www.australianheritagehotel.com/menu",
      checked,
      dishes: [
        { name: "Crispy squid", priceAUD: 24 },
        { name: "Crocodile toast", priceAUD: 15 },
        { name: "Cheesy garlic bread", priceAUD: 14 }
      ]
    }
  ],
  "sydney:the-clock-hotel": [
    {
      label: "Food menu",
      url: "https://clockhotel.com.au/wp-content/uploads/2026/11/CLOCK-FoodBev-A5.pdf",
      checked,
      dishes: [
        { name: "Crispy corn ribs", priceAUD: 21 },
        { name: "Tuna tostadas (3)", priceAUD: 24 },
        { name: "The Clock cheeseburger", priceAUD: 26 }
      ]
    }
  ],
  "sydney:the-dolphin-hotel": [
    {
      label: "Public bar · pizza",
      url: "https://dolphinhotel.com.au/public-bar/",
      checked: "2026-12-13",
      dishes: [
        { name: "Margherita", priceAUD: 24 },
        { name: "Cacio e pepe", priceAUD: 26 },
        { name: "Merguez sausage", priceAUD: 26 }
      ]
    }, { archived: true,
      label: "Pizza",
      url: "https://dolphinhotel.com.au/public-bar/",
      checked,
      dishes: [
        { name: "Margherita", priceAUD: 24 },
        { name: "Cacio e pepe", priceAUD: 26 },
        { name: "Merguez sausage", priceAUD: 26 }
      ]
    }
  ],
  "sydney:the-duke-of-clarence": [
    {
      label: "Lunch and dinner · Monday to Saturday",
      url: "https://thedukeofclarence.com/wp-content/uploads/2026/10/DukeMenu_15Oct.pdf",
      checked,
      dishes: [
        { name: "Scotch egg with mustard mayo", priceAUD: 19 },
        { name: "Fish and chips", priceAUD: 31 },
        { name: "Clarence burger", priceAUD: 29 }
      ]
    }
  ],
  "sydney:the-glenmore": [
    {
      label: "Share plates",
      url: "https://www.theglenmore.com.au/menu",
      checked,
      dishes: [
        { name: "Fried Sicilian green olives", priceAUD: 16 },
        { name: "Prawn toast", priceAUD: 27.5 },
        { name: "Parmesan arancini (4)", priceAUD: 18.5 }
      ]
    }
  ],
  "sydney:the-grounds-of-alexandria": [
    {
      label: "Cafe breakfast daily until 11:30am · weekends +10% under 10 guests, service +10% for 10+, public holidays +15%",
      url: "https://thegrounds.com.au/dine-in/the-grounds-cafe/",
      checked: "2026-12-13",
      dishes: [
        { name: "Toasted banana bread", priceAUD: 17 },
        { name: "Toasted crumpets", priceAUD: 16 },
        { name: "Hot smoked salmon crumpet", priceAUD: 19 }
      ]
    }, { archived: true,
      label: "Café breakfast · Daily until 11:30 am",
      url: "https://thegrounds.com.au/dine-in/the-grounds-cafe/",
      checked,
      dishes: [
        { name: "Toasted banana bread", priceAUD: 17 },
        { name: "Toasted crumpets", priceAUD: 16 },
        { name: "Hot smoked salmon crumpet", priceAUD: 19 }
      ]
    }
  ],
  "sydney:the-hero-of-waterloo": [
    {
      label: "À la carte",
      url: "https://heroofwaterloo.com.au/wp-content/uploads/2025/01/Hero-Ala-Carte-Menu-2025-v1.pdf",
      checked,
      dishes: [
        { name: "Wild mushroom arancini", priceAUD: 18.5 },
        { name: "Chicken souvlaki", priceAUD: 17.8 },
        { name: "Beef Wellington", priceAUD: 51.8 }
      ]
    }
  ],
  "sydney:the-meat-wine-co": [
    {
      label: "A la carte · Sundays +7.5%, public holidays +10% · 11+ guests pay 10% service instead",
      url: "https://themeatandwineco.com/menus/a-la-carte-menu/",
      checked: "2026-12-13",
      dishes: [
        { name: "Bruschetta", priceAUD: 18 },
        { name: "Aged Wagyu tartare", priceAUD: 33 },
        { name: "Hokkaido scallop ceviche", priceAUD: 36 }
      ]
    }, { archived: true,
      label: "À la carte",
      url: "https://themeatandwineco.com/menus/a-la-carte-menu/",
      checked,
      dishes: [
        { name: "Bruschetta", priceAUD: 18 },
        { name: "Aged Wagyu tartare", priceAUD: 33 },
        { name: "Hokkaido scallop ceviche", priceAUD: 36 }
      ]
    }
  ],
  "sydney:woodcut": [
    {
      label: "Food menu",
      url: "https://www.crownsydney.com.au/getsydmedia/9ac3bae5-6b3e-4d34-a034-1511607cfad0/crown-sydney-woodcut-food-menu.pdf?ext=.pdf",
      checked,
      dishes: [
        { name: "Wagyu beef skewer (each)", priceAUD: 26 },
        { name: "Chargrilled octopus with potatoes", priceAUD: 41 },
        { name: "Portarlington mussels", priceAUD: 45 }
      ]
    }
  ],
  "sydney:yok-yor-thai-food-factory": [
    {
      label: "Entrées",
      url: "https://www.yokyor.com.au/menu",
      checked,
      dishes: [
        { name: "Satay chicken (6 skewers)", priceAUD: 12.5 },
        { name: "Gai hor bai teuy (4 pieces)", priceAUD: 12.5 }
      ]
    }
  ],
  "sydney:zushi": [
    {
      label: "Barangaroo · À la carte",
      url: "https://zushi.com.au/wp-content/uploads/2026/09/18.09.26-ZB-ALC-Menu-.pdf",
      documentDate: "2026-09-18",
      checked,
      dishes: [
        { name: "King prawn tempura (3 pieces)", priceAUD: 49 },
        { name: "Yuzu chicken", priceAUD: 38 },
        { name: "Miso salmon", priceAUD: 48 }
      ]
    }
  ]
};
