import { recheckedSydney } from "./menu-recheck.ts";
import type { MenuSnapshot } from "./venue-menus";

const checked = "2026-12-12";

const original: Record<string, readonly MenuSnapshot[]> = {
  "sydney:marrickville-pork-roll-darling-sq": [{ label: "Darling Square · online orders", url: "https://marrickvilleporkroll.byto.com.au/", checked, dishes: [{ name: "Pork roll", priceAUD: 10 }] }],
  "sydney:medan-ciak": [{ label: "City · $10 minimum per diner · prices as at 1 March 2025", url: "https://img1.wsimg.com/blobby/go/771bdb27-a140-493e-9f1d-549292343df5/Menu%20City%20page%201.pdf", checked, dishes: [{ name: "Nasi goreng Kampoeng", priceAUD: 19.9 }] }],
  "sydney:neptunes-grotto": [{ label: "Dinner", url: "https://cdn.sanity.io/files/lxj4d7gl/production/314a8b622b1213acd01a733f1196a9b8feb18035.pdf/Grotto%20Dinner%20Menu%20WEBSITE%2028.10.26.pdf", checked, dishes: [{ name: "Tuna caponata", priceAUD: 33 }] }],
  "sydney:ni-hao-bar": [{ label: "Dining menu", url: "https://nihaobar.com.au/wp-content/uploads/2026/07/Ni-hao-bar-FULL-NEW.pdf", checked, dishes: [{ name: "Bang bang chicken", priceAUD: 13 }] }],
  "sydney:nichi-getsu-do": [{ label: "Ramen", url: "https://www.nichigetsudo.com.au/s/menu_a3-20261012.pdf", checked, dishes: [{ name: "Special miso ramen", priceAUD: 29 }] }],
  "sydney:noodle-face": [{ label: "Darling Quarter · online orders", url: "https://noodleface.byto.com.au/", checked, dishes: [{ name: "Shanghai scallion noodles", priceAUD: 13.8 }] }],
  "sydney:old-town-hk-barangaroo": [{ label: "Barangaroo · yum cha", url: "https://oldtownhongkong.com.au/wp-content/uploads/2022/10/Old-Town-Menu-oct2022.pdf", checked, dishes: [{ name: "Pork and prawn siu mai (4)", priceAUD: 13.8 }] }],
  "sydney:opera-bar": [{ label: "Spring / summer menu", url: "https://operabar.com.au/wp-content/uploads/sites/27/2026/12/OPERA-BAR-Menu.pdf", checked, dishes: [{ name: "Lemongrass pork chop", priceAUD: 42 }] }, { label: "Opera Bar, Sydney Opera House · walk-ins only · also on the late-night menu from 10pm", url: "https://operabar.com.au/menus/", checked, dishes: [{ name: "Crispy fried chicken with native tamarind, chilli, rice cakes and peanuts", priceAUD: 21 }] }],
  "sydney:pablo-and-rustys": [{ label: "Sydney CBD café", url: "https://cdn.shopify.com/s/files/1/1975/3647/files/P_R_Menu_1025.pdf?v=1761171211", checked, dishes: [{ name: "Ham and cheddar toastie", priceAUD: 18 }] }],
  "sydney:paradiso-potts-point": [{ label: "À la carte", url: "https://fratelliparadiso.com/menu/", checked, dishes: [{ name: "Rigatoni alla amatriciana", priceAUD: 38 }] }],
  "sydney:paramount-coffee-project": [{ label: "All day", url: "https://www.paramountcoffeeproject.com.au/http/wwwparamountcoffeeprojectcomau/menu", checked, dishes: [{ name: "Shokupan yuzu French toast", priceAUD: 24 }] }],
  "sydney:pina-potts-point": [{ label: "Potts Point · online orders", url: "https://order.pinapottspoint.com.au/", checked, dishes: [{ name: "Bunless chicken sandwich", priceAUD: 18 }] }],
  "sydney:pj-obriens": [{ label: "Sydney pub menu", url: "https://www.pjobriens.com.au/sydney/wp-content/uploads/sites/3/2026/02/SYD-FOOD-October2026.jpg", checked, dishes: [{ name: "Beef and Guinness pie", priceAUD: 28.5 }] }],
  "sydney:reuben-hills": [{ label: "All day", url: "https://www.reubenhills.com.au/pages/cafemenu", checked, dishes: [{ name: "Beef birria torta", priceAUD: 28 }] }],
  "sydney:rockpool-bar-grill": [{ label: "Sydney · à la carte", url: "https://hunterstreethospitality.com.au/wp-content/uploads/2026/12/ALC-04.12.26.pdf", checked, dishes: [{ name: "Sommerlad chicken with sweet corn and guajillo", priceAUD: 73 }] }],
  "sydney:sakura-house": [{ label: "Izakaya plates", url: "https://www.sakurahousesydney.com/s/Sakura-House-Menu", checked, dishes: [{ name: "Chicken gyoza (5)", priceAUD: 22 }] }],
  "sydney:shortstop-coffee-donuts": [
    { label: "Sydney · raised doughnut", url: "https://www.short-stop.com.au/product/cinnamon-cardamom-and-sugar/", checked: "2026-12-13", dishes: [{ name: "Cinnamon, cardamom and sugar doughnut", priceAUD: 6 }] },
    { archived: true, label: "Sydney · pre-order", url: "https://www.short-stop.com.au/product-category/sydney/", checked, dishes: [{ name: "Cinnamon, cardamom and sugar doughnut", priceAUD: 6 }] }
  ],
  "sydney:tan-viet-haymarket": [{ label: "Darling Square", url: "https://tanviet.com.au/wp-content/uploads/2025/11/2026-Version-Darling-Square-Menu-compressed.pdf", checked, dishes: [{ name: "Rare beef phở", priceAUD: 20.5 }] }],
  "sydney:thanon-khaosan": [{ label: "Lunch special", url: "https://thanonkhaosan.com.au/menu", checked, dishes: [{ name: "Khao kha moo", priceAUD: 17.9 }] }],
  "sydney:the-caterpillar-club": [{ label: "Hot dogs all night · other supper 5-10pm · Sundays +10%, public holidays +15%", url: "https://swillhouse.com/wp-content/uploads/menus/2026_Caterpillar-Club-Main-Menu_Web.pdf", checked: "2026-12-13", dishes: [{ name: "Caterpillar hot dog", priceAUD: 13.5 }] }, { archived: true, label: "Supper · available all night", url: "https://swillhouse.com/wp-content/uploads/menus/2026_Caterpillar-Club-Main-Menu_Web.pdf", checked, dishes: [{ name: "Caterpillar hot dog", priceAUD: 13.5 }] }],
  "sydney:the-lord-nelson": [{ label: "Upstairs restaurant", url: "https://framerusercontent.com/assets/Qn0Do6TY3tLHqxKyB7dtY1nsVs.pdf", checked, dishes: [{ name: "Welsh rarebit", priceAUD: 16 }] }],
  "sydney:the-old-fitz": [{ label: "Pub menu", url: "https://cdn.sanity.io/files/9lny8onv/production/2555f757ecb77f84103234619ac8090934a05122.pdf", checked, dishes: [{ name: "Fitz chicken burger with chips", priceAUD: 26 }] }],
  "sydney:the-plaza-hotel": [{ label: "Shared plates", url: "https://www.plazahotel.sydney/menu", checked, dishes: [{ name: "Roasted mortadella skewers (3)", priceAUD: 23 }] }],
  "sydney:the-shop-wine-bar": [{ label: "Breakfast until 11.45am", url: "https://theshopandwinebar.com/s/ShopWineBar-Menu-260526.pdf", checked, dishes: [{ name: "Ham and cheese croissant pocket", priceAUD: 11 }] }],
  "sydney:the-tea-cosy": [{ label: "Winter menu · drinks extra", url: "https://www.theteacosy.com.au/menu", checked, dishes: [{ name: "Devonshire scones with jam and cream (basket)", priceAUD: 20 }] }],
  "sydney:theeca": [{ label: "Winter brunch", url: "https://www.theeca.com.au/s/THEECA_WinterBrunchMenu_28_July-3.pdf", checked, dishes: [{ name: "Theeca’s big breakfast", priceAUD: 33 }] }],
  "sydney:tokyo-lamington": [{ label: "Newtown · online orders", url: "https://www.tokyolamington.com/product/fairy-bread-popcorn-lamington/4", checked, dishes: [{ name: "Fairy bread popcorn lamington", priceAUD: 8.5 }] }],
  "sydney:vin-cenzos": [{ label: "Snacks", url: "https://vin-cenzos.com/wp-content/uploads/2026/11/VC-Menu.pdf", checked, dishes: [{ name: "Arancini con ’nduja", priceAUD: 19 }] }],
  "sydney:wine-bar-at-the-international": [{ label: "Wine Bar · autumn à la carte", url: "https://internationalsydney.com/site/wp-content/uploads/2026/04/The-Wine-Bar-Autumn-A-La-Carte-Menu-2026.pdf", checked, dishes: [{ name: "INTL burger with fries", priceAUD: 27 }] }],
  "sydney:xopp-darling-square": [{ label: "Lunch and dinner · $40 minimum per person", url: "https://goldencentury.com.au/wp-content/uploads/260630-XOPP-menu-A4-updated.pdf", checked, dishes: [{ name: "Golden prawn toast (4)", priceAUD: 12 }] }],
  "sydney:yulli-s": [{ label: "Vegan lunch and dinner", url: "https://yullis.com.au/wp-content/uploads/2026/11/A-la-carte-Menu-Yullis-Surry-Hills.pdf", checked, dishes: [{ name: "Kale and saltbush gyoza", priceAUD: 16.5 }] }],
};

export const sydneyMBeta = { ...original, ...recheckedSydney(original, "tokyo-lamington") };
