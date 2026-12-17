import type { MenuSnapshot } from "./venue-menus";

// documentDate records a full date in the menu filename. Upload folders and
// month-only filenames don't establish a publication day.
const checked = "2026-12-12";
const pellegrino = {
  url: "https://cdn.sanity.io/files/pc86bwcw/production/c9a5a37edc016e19c75d5683f967e08ce965f01c.pdf/A%20la%20carte%20%26%20set%208.11.26.pdf",
  documentDate: "2026-11-08",
  checked
};
const lotus = {
  url: "https://www.lotusdininggroup.com/s/Lotus-Barangaroo-Banquet-and-ALC-menu_Oct-2026.pdf",
  checked
};
const bottega = {
  url: "https://bottegacoco.com.au/menus/main-menu/",
  checked
};

export const sydneyMenus: Record<string, readonly MenuSnapshot[]> = {
  "sydney:porkfat-haymarket": [{
    label: "À la carte · up to 4 adults · set menu required from 5",
    url: "https://www.porkfat.com.au/menu",
    checked: "2026-12-12",
    dishes: [
      { name: "Tamarind chicken wings (4)", priceAUD: 23 },
      { name: "Papaya salad with salted duck egg", priceAUD: 29 },
      { name: "Coconut ice cream", priceAUD: 20 }
    ]
  }],
  "sydney:chat-thai-haymarket": [{
    label: "Thaitown · menu highlights",
    url: "https://chatthai.com.au/ct_branches/thaitown/",
    checked: "2026-12-12",
    dishes: [
      { name: "Mhu bhing grilled pork skewers (2)", priceAUD: 7 },
      { name: "Chicken satay (2)", priceAUD: 7 },
      { name: "Khanom jeeb wonton dumplings (4)", priceAUD: 10 }
    ]
  }],
  "sydney:pellegrino-2000": [
    {
      ...pellegrino,
      label: "Menu del giorno · 10% service for 5+ Mon–Sat · Sundays +10%, public holidays +15% instead",
      set: { kind: "regular", priceAUD: 99 },
      dishes: [{ name: "Tonno alla Napoletana" }, { name: "Casarecce primavera" }, { name: "Pork cotoletta" }]
    },
    {
      ...pellegrino,
      label: "À la carte",
      dishes: [
        { name: "Focaccia e burro", priceAUD: 13 },
        { name: "Ravioli di gamberi", priceAUD: 44 },
        { name: "Hazelnut tiramisù", priceAUD: 22 }
      ]
    }
  ],
  "sydney:osteria-luna": [
    {
      label: "Famiglia · sharing menu for 8+ only · 10% service fee on final bill",
      url: "https://osterialuna.sydney/wp-content/uploads/sites/5/2026/10/Osteria_Luna_Famiglia_Group_231126.pdf",
      documentDate: "2026-11-23",
      checked,
      set: { kind: "regular", priceAUD: 90, minGuests: 8 },
      dishes: [{ name: "Garlic focaccia" }, { name: "Conchiglie al forno" }, { name: "Chicken cotoletta" }]
    },
    {
      label: "À la carte",
      url: "https://osterialuna.sydney/wp-content/uploads/sites/5/2026/11/Osteria_Luna_ALC_-271126.pdf",
      documentDate: "2026-11-27",
      checked,
      dishes: [
        { name: "Garlic focaccia", priceAUD: 6 },
        { name: "Tableside caprese salad", priceAUD: 32 },
        { name: "Tomato and mozzarella arancini (each)", priceAUD: 8 }
      ]
    }
  ],
  "sydney:lotus-barangaroo": [
    {
      ...lotus,
      label: "Banquet · 2–3 guests only · Sundays +10%, public holidays +15%",
      set: { kind: "regular", priceAUD: 69, minGuests: 2, maxGuests: 3 },
      dishes: [{ name: "Shiitake mushroom dumplings" }, { name: "Kung Pao chicken" }, { name: "Masterstock crispy pork" }]
    },
    {
      ...lotus,
      label: "Banquet · 2–6 guests only · Sundays +10%, public holidays +15%",
      set: { kind: "regular", priceAUD: 89, minGuests: 2, maxGuests: 6 },
      dishes: [{ name: "Beef and leek dumplings" }, { name: "Wok-fried Wagyu fillet" }, { name: "Masterstock crispy pork" }]
    },
    {
      ...lotus,
      label: "Banquet · 4+ guests · 10% service for 8+ · Sundays +10%, public holidays +15%",
      set: { kind: "regular", priceAUD: 109, minGuests: 4 },
      dishes: [{ name: "Pork and chive dumplings" }, { name: "BBQ duck with pancakes" }, { name: "Steamed barramundi" }]
    },
    {
      ...lotus,
      label: "À la carte",
      dishes: [
        { name: "Prawn, calamari and ginger dumplings (4)", priceAUD: 22 },
        { name: "Kung Pao chicken", priceAUD: 38 },
        { name: "Masterstock crispy pork", priceAUD: 39 }
      ]
    }
  ],
  "sydney:bottega-coco": [
    {
      ...bottega,
      label: "A Taste of Italy · shared banquet for 2+ · 10% service for 10+ · Sundays and public holidays +15%",
      set: { kind: "regular", priceAUD: 85, minGuests: 2 },
      dishes: [{ name: "Pear and pecorino focaccia" }, { name: "Tuna tartare" }, { name: "Tiramisu" }]
    },
    {
      ...bottega,
      label: "À la carte",
      dishes: [
        { name: "Focaccia bianca", priceAUD: 16 },
        { name: "Burrata with grilled peach", priceAUD: 33 },
        { name: "Stuffed zucchini flowers", priceAUD: 30 }
      ]
    }
  ],
  "sydney:sydney-common": [
    {
      label: "Tasting Table · seasonal sharing menu",
      url: "https://mds-assets.marriott.com/cms-platform-for-marriott/sydsi-sydney-common/sc-summer-menu-dec.pdf",
      checked,
      set: { kind: "regular", priceAUD: 110 },
      dishes: [{ name: "Kingfish crudo" }, { name: "Wagyu blade or steamed Murray cod" }, { name: "Tres leches" }]
    }
  ],
  "sydney:bar-copains": [
    {
      label: "Good Times Menu · 10% service for 6+ Mon–Sat · Sundays +10%, public holidays +15%",
      url: "https://barcopains.com/wp-content/uploads/2026/11/BC-Good-Times-89.pdf",
      checked,
      set: { kind: "regular", priceAUD: 89 },
      dishes: [{ name: "King George whiting sandwich" }, { name: "BBQ half chicken" }, { name: "Amaro crème caramel" }]
    },
    {
      label: "À la carte",
      url: "https://barcopains.com/wp-content/uploads/2026/11/BC-Menu.pdf",
      checked,
      dishes: [
        { name: "Marinated olives", priceAUD: 12 },
        { name: "Beef tartare with potato crisps", priceAUD: 32 },
        { name: "Chicken liver parfait", priceAUD: 28 }
      ]
    }
  ],
  "sydney:the-gidley": [
    {
      label: "À la carte · discretionary 10% service for 6+ · Sundays +10%, public holidays +15%",
      url: "https://www.liquidandlarder.com.au/venues/the-gidley/menus/",
      checked,
      dishes: [
        { name: "Beef tartare crumpet (each)", priceAUD: 14 },
        { name: "The Gidley burger to share", priceAUD: 32 },
        { name: "Grilled Murray cod", priceAUD: 72 },
        { name: "Spinalis (220 g)", priceAUD: 87 }
      ]
    }
  ],
  "sydney:porteño": [
    {
      label: "Signature banquet · sample",
      url: "https://www.porteno.com.au/s/Signature-Banquet-October-2026.pdf",
      checked,
      set: { kind: "regular", priceAUD: 155 },
      dishes: [{ name: "Wood-fired cheese" }, { name: "Ironbark-smoked chicken" }, { name: "Flan mixto" }]
    }
  ]
};
