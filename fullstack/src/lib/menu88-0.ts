import { recheckedSydney } from "./menu-recheck.ts";
import type { MenuSnapshot } from "./venue-menus";

const checked = "2026-12-12";

const original: Record<string, readonly MenuSnapshot[]> = {
  "sydney:shadow-baking": [{
    label: "243 Victoria St, Darlinghurst · daily toasties",
    url: "https://www.shadowbaking.com/darlinghurst-menu",
    checked,
    dishes: [
      { name: "Kimchi & cheese toastie", priceAUD: 16.5 },
      { name: "Chicken & chimichurri toastie", priceAUD: 18.5 },
      { name: "Croque madame", priceAUD: 18.5 },
    ],
  }],
  "sydney:lode-pies-pastries": [{
    label: "487 Crown St, Surry Hills · online pickup, subject to stock and available slots",
    url: "https://www.lodepies.com/s/order?location=LX7ABEJNTVFEG",
    checked,
    dishes: [
      { name: "Plain croissant", priceAUD: 7 },
      { name: "Pork sausage roll", priceAUD: 9 },
      { name: "PAC 2.0 chocolate croissant", priceAUD: 10 },
      { name: "Ah-Mund Maverick", priceAUD: 12 },
      { name: "Bolognese pie", priceAUD: 14 },
      { name: "Wagyu beef & mushroom pie", priceAUD: 14.5 },
    ],
  }],
  "sydney:butter-boy": [{
    sharingOnly: true,
    label: "Shop 9, 74–78 The Corso, Manly · preorder for pickup",
    url: "https://butterboybake.square.site/?location=LD4JG37NPXWXX",
    checked,
    dishes: [
      { name: "Signature cookies (6 pack)", priceAUD: 48 },
      { name: "Cookie cake (24 cm, about 16 slices)", priceAUD: 65 },
    ],
  }],
  "sydney:mishys-surry-hills": [{
    label: "113 Reservoir St, Surry Hills · à la carte · 10% service for 6+, 10% Sundays, 15% public holidays",
    url: "https://mishyssydney.com.au/pages/menus",
    checked,
    documentDate: "2026-11-09",
    dishes: [
      { name: "Sydney rock oyster with finger lime (each)", priceAUD: 7 },
      { name: "Zucchini flower with goat’s curd and honey (each)", priceAUD: 8 },
      { name: "Tuna crudo with green olives and almonds", priceAUD: 33 },
      { name: "Roast chicken with fennel and farro", priceAUD: 37 },
      { name: "Prawn cavatelli with fermented chilli", priceAUD: 38 },
      { name: "Miso lamb with smoked eggplant", priceAUD: 42 },
    ],
  }],
};

export const menu88_0 = { ...original, ...recheckedSydney(original, "shadow-baking", "lode-pies-pastries", "butter-boy") };
