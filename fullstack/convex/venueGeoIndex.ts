export interface CanonicalVenueGeo {
  city: "sydney" | "melbourne";
  name: string;
  neighborhood: string;
  lat: number;
  lng: number;
}

export const VENUE_GEO_INDEX: Record<string, CanonicalVenueGeo> = {
  "single-o": {
    "city": "sydney",
    "name": "Single O",
    "neighborhood": "Surry Hills",
    "lat": -33.88118,
    "lng": 151.209681
  },
  "sydney-fish-market": {
    "city": "sydney",
    "name": "Sydney Fish Market",
    "neighborhood": "Pyrmont / Blackwattle Bay",
    "lat": -33.87438,
    "lng": 151.190668
  },
  "reuben-hills": {
    "city": "sydney",
    "name": "Reuben Hills",
    "neighborhood": "Surry Hills",
    "lat": -33.882901,
    "lng": 151.21099
  },
  "edition-roasters": {
    "city": "sydney",
    "name": "Edition Roasters",
    "neighborhood": "Haymarket / Darling Square",
    "lat": -33.877916,
    "lng": 151.200466
  },
  "restaurant-hubert": {
    "city": "sydney",
    "name": "Restaurant Hubert",
    "neighborhood": "CBD",
    "lat": -33.86544,
    "lng": 151.21048
  },
  "skittle-lane": {
    "city": "sydney",
    "name": "Skittle Lane",
    "neighborhood": "CBD",
    "lat": -33.868654,
    "lng": 151.204802
  },
  "ho-jiak-haymarket": {
    "city": "sydney",
    "name": "Ho Jiak Haymarket",
    "neighborhood": "Haymarket",
    "lat": -33.8793,
    "lng": 151.203676
  },
  "paramount-coffee-project": {
    "city": "sydney",
    "name": "Paramount Coffee Project",
    "neighborhood": "Surry Hills",
    "lat": -33.879463,
    "lng": 151.211107
  },
  "mr-wong": {
    "city": "sydney",
    "name": "Mr. Wong",
    "neighborhood": "CBD",
    "lat": -33.86405,
    "lng": 151.20815
  },
  "diggy-doos": {
    "city": "sydney",
    "name": "Diggy Doo's Coffee",
    "neighborhood": "CBD",
    "lat": -33.863356,
    "lng": 151.207683
  },
  "yo-chi": {
    "city": "sydney",
    "name": "Yo-Chi",
    "neighborhood": "Multiple locations",
    "lat": -33.8754,
    "lng": 151.206585
  },
  "artificer": {
    "city": "sydney",
    "name": "Artificer",
    "neighborhood": "Surry Hills",
    "lat": -33.887169,
    "lng": 151.215205
  },
  "marrickville-pork-roll-darling-sq": {
    "city": "sydney",
    "name": "Marrickville Pork Roll (Darling Sq)",
    "neighborhood": "Darling Square / Haymarket",
    "lat": -33.878352,
    "lng": 151.201477
  },
  "bornga": {
    "city": "sydney",
    "name": "Bornga",
    "neighborhood": "Haymarket / CBD",
    "lat": -33.878996,
    "lng": 151.20353
  },
  "the-gidley": {
    "city": "sydney",
    "name": "The Gidley",
    "neighborhood": "CBD",
    "lat": -33.86918,
    "lng": 151.20985
  },
  "bourke-street-bakery": {
    "city": "sydney",
    "name": "Bourke Street Bakery",
    "neighborhood": "Barangaroo",
    "lat": -33.864561,
    "lng": 151.201435
  },
  "firedoor": {
    "city": "sydney",
    "name": "Firedoor",
    "neighborhood": "Surry Hills",
    "lat": -33.881561,
    "lng": 151.209892
  },
  "jibbi": {
    "city": "sydney",
    "name": "Jibbi",
    "neighborhood": "Surry Hills",
    "lat": -33.883517,
    "lng": 151.210115
  },
  "bistecca": {
    "city": "sydney",
    "name": "Bistecca",
    "neighborhood": "CBD",
    "lat": -33.86415,
    "lng": 151.2078
  },
  "gelato-messina": {
    "city": "sydney",
    "name": "Gelato Messina",
    "neighborhood": "Circular Quay / Multiple locations",
    "lat": -33.862134,
    "lng": 151.20988
  },
  "nakano-darling": {
    "city": "sydney",
    "name": "Nakano Darling",
    "neighborhood": "Haymarket / Steam Mill Lane",
    "lat": -33.878252,
    "lng": 151.20151
  },
  "pho-gia-hoi": {
    "city": "sydney",
    "name": "Pho Gia Hoi",
    "neighborhood": "Haymarket",
    "lat": -33.878487,
    "lng": 151.205658
  },
  "homm-dessert-homme": {
    "city": "sydney",
    "name": "Homm Dessert (Homme)",
    "neighborhood": "CBD / Haymarket",
    "lat": -33.880519,
    "lng": 151.203437
  },
  "leible-coffee": {
    "city": "sydney",
    "name": "Leible Coffee",
    "neighborhood": "CBD",
    "lat": -33.86987,
    "lng": 151.205996
  },
  "ramblin-rascal-tavern": {
    "city": "sydney",
    "name": "Ramblin' Rascal Tavern",
    "neighborhood": "CBD",
    "lat": -33.873061,
    "lng": 151.209691
  },
  "an-an-vietnamese-eatery": {
    "city": "sydney",
    "name": "An An Vietnamese Eatery",
    "neighborhood": "CBD",
    "lat": -33.86942,
    "lng": 151.20532
  },
  "ace-hotel-sydney-good-chemistry-coffee": {
    "city": "sydney",
    "name": "Ace Hotel Sydney (Good Chemistry Coffee)",
    "neighborhood": "Surry Hills",
    "lat": -33.878847,
    "lng": 151.209966
  },
  "belles-hot-chicken-barangaroo": {
    "city": "sydney",
    "name": "Belles Hot Chicken",
    "neighborhood": "Barangaroo",
    "lat": -33.865399,
    "lng": 151.201393
  },
  "pellegrino-2000": {
    "city": "sydney",
    "name": "Pellegrino 2000",
    "neighborhood": "Surry Hills",
    "lat": -33.879989,
    "lng": 151.209894
  },
  "bar-totti-s-cbd": {
    "city": "sydney",
    "name": "Bar Totti's (CBD)",
    "neighborhood": "CBD / Bondi / Rozelle",
    "lat": -33.866455,
    "lng": 151.207348
  },
  "lune-croissanterie": {
    "city": "sydney",
    "name": "Lune Croissanterie",
    "neighborhood": "Martin Place / CBD",
    "lat": -33.86674,
    "lng": 151.20995
  },
  "rockpool-bar-grill": {
    "city": "sydney",
    "name": "Rockpool Bar & Grill",
    "neighborhood": "CBD",
    "lat": -33.866006,
    "lng": 151.210336
  },
  "bar-copains": {
    "city": "sydney",
    "name": "Bar Copains",
    "neighborhood": "Surry Hills",
    "lat": -33.883015,
    "lng": 151.211301
  },
  "beta-coffee": {
    "city": "sydney",
    "name": "Beta Coffee",
    "neighborhood": "Surry Hills",
    "lat": -33.885987,
    "lng": 151.207721
  },
  "haven": {
    "city": "sydney",
    "name": "Haven",
    "neighborhood": "Barangaroo",
    "lat": -33.862574,
    "lng": 151.201674
  },
  "mapo": {
    "city": "sydney",
    "name": "Mapo",
    "neighborhood": "Darlinghurst",
    "lat": -33.878767,
    "lng": 151.215021
  },
  "humble-bakery": {
    "city": "sydney",
    "name": "Humble Bakery",
    "neighborhood": "Surry Hills",
    "lat": -33.88651,
    "lng": 151.20937
  },
  "neptunes-grotto": {
    "city": "sydney",
    "name": "Neptune's Grotto",
    "neighborhood": "CBD",
    "lat": -33.863253,
    "lng": 151.210911
  },
  "overflow-room": {
    "city": "sydney",
    "name": "Overflow Room",
    "neighborhood": "Surry Hills",
    "lat": -33.883386,
    "lng": 151.216501
  },
  "primary-coffee": {
    "city": "sydney",
    "name": "Primary Coffee Roasters",
    "neighborhood": "Potts Point / Marrickville",
    "lat": -33.87379,
    "lng": 151.225089
  },
  "september-cafe": {
    "city": "sydney",
    "name": "September Cafe",
    "neighborhood": "Darlinghurst",
    "lat": -33.878824,
    "lng": 151.226709
  },
  "tokyo-lamington": {
    "city": "sydney",
    "name": "Tokyo Lamington",
    "neighborhood": "Newtown",
    "lat": -33.896999,
    "lng": 151.178425
  },
  "algorithm": {
    "city": "sydney",
    "name": "Algorithm",
    "neighborhood": "Marrickville",
    "lat": -33.912584,
    "lng": 151.160975
  },
  "fratelli-fresh-darling-harbour": {
    "city": "sydney",
    "name": "Fratelli Fresh",
    "neighborhood": "Darling Harbour",
    "lat": -33.875075,
    "lng": 151.20076
  },
  "guzman-y-gomez": {
    "city": "sydney",
    "name": "Guzman y Gomez",
    "neighborhood": "Multiple locations",
    "lat": -33.875141,
    "lng": 151.200787
  },
  "cafe-alma": {
    "city": "sydney",
    "name": "Cafe Alma",
    "neighborhood": "Darling Quarter",
    "lat": -33.874801,
    "lng": 151.202635
  },
  "lord-wolseley-hotel": {
    "city": "sydney",
    "name": "Lord Wolseley Hotel",
    "neighborhood": "Ultimo",
    "lat": -33.876667,
    "lng": 151.196667
  },
  "mumian-dining": {
    "city": "sydney",
    "name": "MuMian",
    "neighborhood": "Darling Quarter",
    "lat": -33.875095,
    "lng": 151.202766
  },
  "nok-nok-thai": {
    "city": "sydney",
    "name": "Nok Nok Thai Eating House",
    "neighborhood": "Darling Quarter",
    "lat": -33.874875,
    "lng": 151.202626
  },
  "noodle-face": {
    "city": "sydney",
    "name": "Noodle Face",
    "neighborhood": "Darling Quarter",
    "lat": -33.875075,
    "lng": 151.202606
  },
  "auvers-haymarket": {
    "city": "sydney",
    "name": "Auvers Restaurant (Darling Sq)",
    "neighborhood": "Haymarket",
    "lat": -33.878,
    "lng": 151.2022
  },
  "batch-brewing-darling-square": {
    "city": "sydney",
    "name": "Batch Brewing Co",
    "neighborhood": "Darling Square / Haymarket",
    "lat": -33.877887,
    "lng": 151.202183
  },
  "bettys-burgers-darling-quarter": {
    "city": "sydney",
    "name": "Betty's Burgers",
    "neighborhood": "Darling Quarter",
    "lat": -33.875015,
    "lng": 151.202846
  },
  "champagne-bar-sofitel": {
    "city": "sydney",
    "name": "Champagne Bar at Sofitel",
    "neighborhood": "Darling Harbour",
    "lat": -33.872632,
    "lng": 151.198581
  },
  "medan-ciak": {
    "city": "sydney",
    "name": "Medan Ciak",
    "neighborhood": "CBD",
    "lat": -33.875658,
    "lng": 151.204261
  },
  "planar-darling-quarter": {
    "city": "sydney",
    "name": "Planar",
    "neighborhood": "Darling Quarter",
    "lat": -33.874835,
    "lng": 151.202826
  },
  "blackbird-cafe": {
    "city": "sydney",
    "name": "Blackbird Cafe",
    "neighborhood": "Cockle Bay Wharf / Darling Harbour",
    "lat": -33.872569,
    "lng": 151.202049
  },
  "mamak-haymarket": {
    "city": "sydney",
    "name": "Mamak",
    "neighborhood": "Haymarket",
    "lat": -33.877718,
    "lng": 151.204228
  },
  "tan-viet-haymarket": {
    "city": "sydney",
    "name": "Tan Viet",
    "neighborhood": "Haymarket / Steam Mill Lane",
    "lat": -33.878232,
    "lng": 151.201397
  },
  "xopp-darling-square": {
    "city": "sydney",
    "name": "XOPP by Golden Century",
    "neighborhood": "Darling Square / Haymarket",
    "lat": -33.877841,
    "lng": 151.202162
  },
  "chinta-ria-buddha-love": {
    "city": "sydney",
    "name": "Chinta Ria Buddha Love",
    "neighborhood": "Darling Square / Haymarket",
    "lat": -33.878451,
    "lng": 151.20201
  },
  "lilong-darling-square": {
    "city": "sydney",
    "name": "LiLong by Taste of Shanghai",
    "neighborhood": "Darling Square / Haymarket",
    "lat": -33.878652,
    "lng": 151.202334
  },
  "baia-the-italian": {
    "city": "sydney",
    "name": "Baia the Italian",
    "neighborhood": "Cockle Bay Wharf / Darling Harbour",
    "lat": -33.870952,
    "lng": 151.202209
  },
  "dopa-darling-square": {
    "city": "sydney",
    "name": "Dopa",
    "neighborhood": "Darling Square / Haymarket",
    "lat": -33.878615,
    "lng": 151.203174
  },
  "iiko-mazesoba": {
    "city": "sydney",
    "name": "IIKO Mazesoba",
    "neighborhood": "Darling Square / Haymarket",
    "lat": -33.878679,
    "lng": 151.202936
  },
  "mr-lam": {
    "city": "sydney",
    "name": "Mr Lam",
    "neighborhood": "CBD / Haymarket",
    "lat": -33.878152,
    "lng": 151.204024
  },
  "shortstop-coffee-donuts": {
    "city": "sydney",
    "name": "Shortstop Coffee & Donuts",
    "neighborhood": "Darling Square / Haymarket",
    "lat": -33.87878,
    "lng": 151.202944
  },
  "taste-of-changbai": {
    "city": "sydney",
    "name": "Taste of Changbai",
    "neighborhood": "Chinatown / Haymarket",
    "lat": -33.878111,
    "lng": 151.203829
  },
  "banh-mi-district": {
    "city": "sydney",
    "name": "Banh Mi District",
    "neighborhood": "Haymarket",
    "lat": -33.878262,
    "lng": 151.204787
  },
  "cantina-ok": {
    "city": "sydney",
    "name": "Cantina OK!",
    "neighborhood": "CBD",
    "lat": -33.870269,
    "lng": 151.205053
  },
  "dae-jang-kum": {
    "city": "sydney",
    "name": "Dae Jang Kum",
    "neighborhood": "Haymarket / Chinatown",
    "lat": -33.877756,
    "lng": 151.205323
  },
  "gumshara-ramen": {
    "city": "sydney",
    "name": "Gumshara Ramen",
    "neighborhood": "Haymarket / Chinatown",
    "lat": -33.87881,
    "lng": 151.20369
  },
  "hansang-haymarket": {
    "city": "sydney",
    "name": "Hansang",
    "neighborhood": "Haymarket",
    "lat": -33.877909,
    "lng": 151.20529
  },
  "ice-kirin-bar": {
    "city": "sydney",
    "name": "Ice Kirin Bar",
    "neighborhood": "Haymarket / Burwood",
    "lat": -33.874759,
    "lng": 151.205512
  },
  "nichi-getsu-do": {
    "city": "sydney",
    "name": "Nichi Getsu Dō",
    "neighborhood": "CBD",
    "lat": -33.869851,
    "lng": 151.204718
  },
  "nicks-seafood": {
    "city": "sydney",
    "name": "Nick's Seafood",
    "neighborhood": "Cockle Bay Wharf / Darling Harbour",
    "lat": -33.870752,
    "lng": 151.202369
  },
  "porkfat-haymarket": {
    "city": "sydney",
    "name": "Porkfat",
    "neighborhood": "Haymarket",
    "lat": -33.881037,
    "lng": 151.202502
  },
  "don-don": {
    "city": "sydney",
    "name": "Don Don",
    "neighborhood": "CBD",
    "lat": -33.876667,
    "lng": 151.206293
  },
  "emperors-garden-bakery": {
    "city": "sydney",
    "name": "Emperor's Garden Cakes & Bakery",
    "neighborhood": "Haymarket / Chinatown",
    "lat": -33.87924,
    "lng": 151.20395
  },
  "letao": {
    "city": "sydney",
    "name": "LeTAO",
    "neighborhood": "CBD / Regent Place",
    "lat": -33.874704,
    "lng": 151.206172
  },
  "taste-of-shanghai-world-square": {
    "city": "sydney",
    "name": "Taste of Shanghai",
    "neighborhood": "Haymarket / CBD",
    "lat": -33.874332,
    "lng": 151.206921
  },
  "the-duke-of-clarence": {
    "city": "sydney",
    "name": "The Duke of Clarence",
    "neighborhood": "CBD",
    "lat": -33.869709,
    "lng": 151.20575
  },
  "the-plaza-hotel": {
    "city": "sydney",
    "name": "The Plaza Hotel",
    "neighborhood": "CBD",
    "lat": -33.8754,
    "lng": 151.206585
  },
  "black-star-pastry": {
    "city": "sydney",
    "name": "Black Star Pastry",
    "neighborhood": "Newtown / CBD / Multiple locations",
    "lat": -33.872773,
    "lng": 151.207516
  },
  "chat-thai-haymarket": {
    "city": "sydney",
    "name": "Chat Thai Haymarket",
    "neighborhood": "Haymarket / Thai Town",
    "lat": -33.87912,
    "lng": 151.20638
  },
  "ni-hao-bar": {
    "city": "sydney",
    "name": "Ni Hao Bar & Dining",
    "neighborhood": "CBD",
    "lat": -33.877589,
    "lng": 151.207738
  },
  "pablo-and-rustys": {
    "city": "sydney",
    "name": "Pablo & Rusty's",
    "neighborhood": "CBD",
    "lat": -33.87248,
    "lng": 151.209115
  },
  "stitch-coffee": {
    "city": "sydney",
    "name": "Stitch Coffee",
    "neighborhood": "CBD / Marrickville",
    "lat": -33.871435,
    "lng": 151.206669
  },
  "sushi-hub": {
    "city": "sydney",
    "name": "Sushi Hub",
    "neighborhood": "Multiple locations",
    "lat": -33.877637,
    "lng": 151.207038
  },
  "yok-yor-thai-food-factory": {
    "city": "sydney",
    "name": "Yok Yor Thai Food Factory",
    "neighborhood": "Haymarket",
    "lat": -33.879718,
    "lng": 151.207995
  },
  "ap-place-cbd": {
    "city": "sydney",
    "name": "A.P Place",
    "neighborhood": "CBD",
    "lat": -33.86767,
    "lng": 151.206491
  },
  "city-oltra": {
    "city": "sydney",
    "name": "City Oltra",
    "neighborhood": "Haymarket",
    "lat": -33.882171,
    "lng": 151.206915
  },
  "common-supply": {
    "city": "sydney",
    "name": "Common Supply",
    "neighborhood": "Multiple locations",
    "lat": -33.86962,
    "lng": 151.20542
  },
  "gyokuu-fish-market": {
    "city": "sydney",
    "name": "Gyokuu",
    "neighborhood": "Pyrmont / Blackwattle Bay",
    "lat": -33.87428,
    "lng": 151.190768
  },
  "kajiken": {
    "city": "sydney",
    "name": "Kajiken",
    "neighborhood": "CBD / Haymarket",
    "lat": -33.880868,
    "lng": 151.204812
  },
  "outta-coffee": {
    "city": "sydney",
    "name": "Outta Coffee",
    "neighborhood": "Haymarket",
    "lat": -33.881942,
    "lng": 151.204068
  },
  "parami-cbd": {
    "city": "sydney",
    "name": "Parami",
    "neighborhood": "CBD",
    "lat": -33.877963,
    "lng": 151.210622
  },
  "thanon-khaosan": {
    "city": "sydney",
    "name": "Thanon Khaosan",
    "neighborhood": "Haymarket / Thai Town",
    "lat": -33.87873,
    "lng": 151.207246
  },
  "king-clarence": {
    "city": "sydney",
    "name": "King Clarence",
    "neighborhood": "CBD",
    "lat": -33.86849,
    "lng": 151.205012
  },
  "lal-qila-darling-harbour": {
    "city": "sydney",
    "name": "Lal Qila",
    "neighborhood": "King Street Wharf / Darling Harbour",
    "lat": -33.867587,
    "lng": 151.202055
  },
  "mecca-bah": {
    "city": "sydney",
    "name": "Mecca Bah",
    "neighborhood": "King Street Wharf / Darling Harbour",
    "lat": -33.867452,
    "lng": 151.201399
  },
  "pj-obriens": {
    "city": "sydney",
    "name": "P.J. O'Brien's",
    "neighborhood": "CBD",
    "lat": -33.868848,
    "lng": 151.205421
  },
  "wine-bar-at-the-international": {
    "city": "sydney",
    "name": "The Wine Bar at The International",
    "neighborhood": "CBD",
    "lat": -33.868683,
    "lng": 151.209287
  },
  "tios-cerveceria": {
    "city": "sydney",
    "name": "Tio's Cerveceria",
    "neighborhood": "Surry Hills",
    "lat": -33.879674,
    "lng": 151.210458
  },
  "1915-lanzhou-beef-noodles": {
    "city": "sydney",
    "name": "1915 Lanzhou Beef Noodles",
    "neighborhood": "Haymarket / CBD",
    "lat": -33.882941,
    "lng": 151.203549
  },
  "fabbrica-pasta-shop": {
    "city": "sydney",
    "name": "Fabbrica Pasta Shop",
    "neighborhood": "CBD",
    "lat": -33.869208,
    "lng": 151.210066
  },
  "grandfathers-cbd": {
    "city": "sydney",
    "name": "Grandfathers",
    "neighborhood": "CBD",
    "lat": -33.866864,
    "lng": 151.208295
  },
  "gumption": {
    "city": "sydney",
    "name": "Gumption by Coffee Alchemy",
    "neighborhood": "CBD",
    "lat": -33.869389,
    "lng": 151.20763
  },
  "hotel-cbd": {
    "city": "sydney",
    "name": "Hotel CBD",
    "neighborhood": "CBD",
    "lat": -33.868581,
    "lng": 151.205839
  },
  "hustlers-sydney": {
    "city": "sydney",
    "name": "Hustlers",
    "neighborhood": "CBD",
    "lat": -33.868179,
    "lng": 151.205967
  },
  "manjits-wharf": {
    "city": "sydney",
    "name": "Manjits Wharf",
    "neighborhood": "King Street Wharf / Darling Harbour",
    "lat": -33.866488,
    "lng": 151.201781
  },
  "ragazzi-wine-pasta": {
    "city": "sydney",
    "name": "Ragazzi",
    "neighborhood": "CBD",
    "lat": -33.866964,
    "lng": 151.208195
  },
  "fortress-sydney": {
    "city": "sydney",
    "name": "Fortress Sydney",
    "neighborhood": "Chippendale",
    "lat": -33.884549,
    "lng": 151.200452
  },
  "lmassif-cave": {
    "city": "sydney",
    "name": "L'Massif Cave",
    "neighborhood": "Surry Hills",
    "lat": -33.883285,
    "lng": 151.21014
  },
  "old-town-hk-barangaroo": {
    "city": "sydney",
    "name": "Old Town Hong Kong Cuisine",
    "neighborhood": "Barangaroo",
    "lat": -33.8648,
    "lng": 151.2016
  },
  "sakura-house": {
    "city": "sydney",
    "name": "Sakura House",
    "neighborhood": "CBD",
    "lat": -33.868795,
    "lng": 151.210807
  },
  "the-caterpillar-club": {
    "city": "sydney",
    "name": "The Caterpillar Club",
    "neighborhood": "CBD",
    "lat": -33.86625,
    "lng": 151.208295
  },
  "alberto-s-lounge": {
    "city": "sydney",
    "name": "Alberto's Lounge",
    "neighborhood": "CBD / Surry Hills",
    "lat": -33.877799,
    "lng": 151.210531
  },
  "anita-gelato": {
    "city": "sydney",
    "name": "Anita Gelato",
    "neighborhood": "Chippendale / Bondi / Multiple locations",
    "lat": -33.884774,
    "lng": 151.200539
  },
  "australian-museum": {
    "city": "sydney",
    "name": "Australian Museum",
    "neighborhood": "Sydney CBD",
    "lat": -33.874349,
    "lng": 151.213256
  },
  "gogyo-surry-hills": {
    "city": "sydney",
    "name": "Gogyo",
    "neighborhood": "Surry Hills",
    "lat": -33.884211,
    "lng": 151.210204
  },
  "malibu-sydney": {
    "city": "sydney",
    "name": "Malibu Sydney",
    "neighborhood": "Surry Hills",
    "lat": -33.880815,
    "lng": 151.209385
  },
  "mishys-surry-hills": {
    "city": "sydney",
    "name": "Mishy's",
    "neighborhood": "Surry Hills",
    "lat": -33.881489,
    "lng": 151.21244
  },
  "osteria-luna": {
    "city": "sydney",
    "name": "Osteria Luna",
    "neighborhood": "CBD",
    "lat": -33.868989,
    "lng": 151.209002
  },
  "blackwattle-bay-sydney-uni": {
    "city": "sydney",
    "name": "Glebe, Sydney Uni & Blackwattle Bay Kayaking",
    "neighborhood": "Glebe",
    "lat": -33.87252,
    "lng": 151.185372
  },
  "jimmys-falafel": {
    "city": "sydney",
    "name": "Jimmy's Falafel",
    "neighborhood": "CBD",
    "lat": -33.866748,
    "lng": 151.207301
  },
  "spice-alley": {
    "city": "sydney",
    "name": "Spice Alley",
    "neighborhood": "Chippendale",
    "lat": -33.885166,
    "lng": 151.201947
  },
  "bessies-and-almas": {
    "city": "sydney",
    "name": "Bessie's & Alma's",
    "neighborhood": "Surry Hills",
    "lat": -33.883411,
    "lng": 151.212551
  },
  "mamuki-bake-bar": {
    "city": "sydney",
    "name": "MaMUKI Bake Bar",
    "neighborhood": "Glebe",
    "lat": -33.884025,
    "lng": 151.192254
  },
  "pieno-surry-hills": {
    "city": "sydney",
    "name": "Pieno",
    "neighborhood": "Surry Hills",
    "lat": -33.881462,
    "lng": 151.214579
  },
  "zushi": {
    "city": "sydney",
    "name": "Zushi",
    "neighborhood": "Barangaroo / Surry Hills",
    "lat": -33.864878,
    "lng": 151.201342
  },
  "bar-conte": {
    "city": "sydney",
    "name": "Bar Conte",
    "neighborhood": "Surry Hills",
    "lat": -33.88504,
    "lng": 151.212818
  },
  "fishbowl": {
    "city": "sydney",
    "name": "Fishbowl",
    "neighborhood": "Multiple locations",
    "lat": -33.864099,
    "lng": 151.202697
  },
  "kiddo-coffee": {
    "city": "sydney",
    "name": "Kiddo Coffee",
    "neighborhood": "Surry Hills",
    "lat": -33.883343,
    "lng": 151.209384
  },
  "pool-club-at-ivy": {
    "city": "sydney",
    "name": "Pool Club at Ivy",
    "neighborhood": "CBD",
    "lat": -33.86631,
    "lng": 151.207652
  },
  "tobys-estate-chippendale": {
    "city": "sydney",
    "name": "Toby's Estate",
    "neighborhood": "Chippendale",
    "lat": -33.885687,
    "lng": 151.194624
  },
  "clam-bar": {
    "city": "sydney",
    "name": "Clam Bar",
    "neighborhood": "CBD",
    "lat": -33.863253,
    "lng": 151.210911
  },
  "keg-and-brew-hotel": {
    "city": "sydney",
    "name": "Keg & Brew Hotel",
    "neighborhood": "Surry Hills",
    "lat": -33.883856,
    "lng": 151.209953
  },
  "the-dolphin-hotel": {
    "city": "sydney",
    "name": "The Dolphin Hotel",
    "neighborhood": "Surry Hills",
    "lat": -33.884689,
    "lng": 151.214292
  },
  "the-glenmore": {
    "city": "sydney",
    "name": "The Glenmore Hotel",
    "neighborhood": "The Rocks",
    "lat": -33.86126,
    "lng": 151.206161
  },
  "the-meat-wine-co": {
    "city": "sydney",
    "name": "The Meat & Wine Co",
    "neighborhood": "Barangaroo / Circular Quay",
    "lat": -33.863569,
    "lng": 151.201646
  },
  "loulou-boulangerie": {
    "city": "sydney",
    "name": "Loulou Boulangerie",
    "neighborhood": "Martin Place / CBD",
    "lat": -33.86668,
    "lng": 151.2104
  },
  "woodcut": {
    "city": "sydney",
    "name": "Woodcut",
    "neighborhood": "Barangaroo",
    "lat": -33.86268,
    "lng": 151.201195
  },
  "chophouse": {
    "city": "sydney",
    "name": "Chophouse",
    "neighborhood": "CBD",
    "lat": -33.865457,
    "lng": 151.209991
  },
  "dean-and-nancy-on-22": {
    "city": "sydney",
    "name": "Dean & Nancy on 22",
    "neighborhood": "CBD",
    "lat": -33.866447,
    "lng": 151.211577
  },
  "flour-stone": {
    "city": "sydney",
    "name": "Flour & Stone",
    "neighborhood": "Woolloomooloo",
    "lat": -33.873573,
    "lng": 151.215405
  },
  "golden-century-crown-sydney": {
    "city": "sydney",
    "name": "Golden Century (Crown Sydney)",
    "neighborhood": "Barangaroo",
    "lat": -33.86243,
    "lng": 151.20109
  },
  "mecca-coffee": {
    "city": "sydney",
    "name": "Mecca Coffee",
    "neighborhood": "Darlinghurst / Alexandria",
    "lat": -33.878866,
    "lng": 151.214749
  },
  "the-clock-hotel": {
    "city": "sydney",
    "name": "The Clock Hotel",
    "neighborhood": "Surry Hills",
    "lat": -33.886379,
    "lng": 151.214021
  },
  "theeca": {
    "city": "sydney",
    "name": "Theeca",
    "neighborhood": "Darlinghurst",
    "lat": -33.878405,
    "lng": 151.214698
  },
  "alfie-s": {
    "city": "sydney",
    "name": "Alfie's",
    "neighborhood": "CBD",
    "lat": -33.86485,
    "lng": 151.21065
  },
  "art-gallery-of-nsw": {
    "city": "sydney",
    "name": "Art Gallery of NSW",
    "neighborhood": "The Domain / CBD",
    "lat": -33.868607,
    "lng": 151.217418
  },
  "axil-coffee-surry-hills": {
    "city": "sydney",
    "name": "Axil Coffee Roasters",
    "neighborhood": "Surry Hills",
    "lat": -33.887838,
    "lng": 151.213529
  },
  "the-old-fitz": {
    "city": "sydney",
    "name": "Old Fitzroy Hotel",
    "neighborhood": "Woolloomooloo",
    "lat": -33.873132,
    "lng": 151.22063
  },
  "sample-coffee": {
    "city": "sydney",
    "name": "Sample Coffee",
    "neighborhood": "Surry Hills",
    "lat": -33.886724,
    "lng": 151.209137
  },
  "sydney-observatory": {
    "city": "sydney",
    "name": "Sydney Observatory",
    "neighborhood": "Millers Point / The Rocks",
    "lat": -33.859537,
    "lng": 151.204673
  },
  "the-lord-nelson": {
    "city": "sydney",
    "name": "The Lord Nelson Brewery Hotel",
    "neighborhood": "The Rocks",
    "lat": -33.858156,
    "lng": 151.203332
  },
  "vin-cenzos": {
    "city": "sydney",
    "name": "Vin-Cenzo's",
    "neighborhood": "Darlinghurst",
    "lat": -33.878111,
    "lng": 151.220212
  },
  "banksia-bakehouse": {
    "city": "sydney",
    "name": "Banksia Bakehouse",
    "neighborhood": "Wynyard / CBD",
    "lat": -33.862766,
    "lng": 151.207106
  },
  "good-ways-deli": {
    "city": "sydney",
    "name": "Good Ways Deli",
    "neighborhood": "Redfern",
    "lat": -33.891546,
    "lng": 151.208551
  },
  "south-dowling-sandwiches": {
    "city": "sydney",
    "name": "South Dowling Sandwiches",
    "neighborhood": "Darlinghurst",
    "lat": -33.88343,
    "lng": 151.218544
  },
  "the-cricketers-arms": {
    "city": "sydney",
    "name": "The Cricketers Arms Hotel",
    "neighborhood": "Surry Hills",
    "lat": -33.885681,
    "lng": 151.217267
  },
  "the-hero-of-waterloo": {
    "city": "sydney",
    "name": "The Hero of Waterloo",
    "neighborhood": "Millers Point / The Rocks",
    "lat": -33.857984,
    "lng": 151.20575
  },
  "bouillon-l-entrecôte": {
    "city": "sydney",
    "name": "Bouillon L'Entrecôte",
    "neighborhood": "Circular Quay",
    "lat": -33.862469,
    "lng": 151.210743
  },
  "cafe-sydney": {
    "city": "sydney",
    "name": "Cafe Sydney",
    "neighborhood": "Circular Quay",
    "lat": -33.86225,
    "lng": 151.21085
  },
  "dumpling-and-noodle-house": {
    "city": "sydney",
    "name": "Dumpling and Noodle House",
    "neighborhood": "Potts Point",
    "lat": -33.869933,
    "lng": 151.223207
  },
  "erciyes-surry-hills": {
    "city": "sydney",
    "name": "Erciyes",
    "neighborhood": "Surry Hills",
    "lat": -33.891706,
    "lng": 151.212956
  },
  "the-tea-cosy": {
    "city": "sydney",
    "name": "The Tea Cosy",
    "neighborhood": "The Rocks",
    "lat": -33.857924,
    "lng": 151.208395
  },
  "armorica": {
    "city": "sydney",
    "name": "Armorica",
    "neighborhood": "Surry Hills",
    "lat": -33.886856,
    "lng": 151.213844
  },
  "city-extra": {
    "city": "sydney",
    "name": "City Extra",
    "neighborhood": "Circular Quay",
    "lat": -33.861359,
    "lng": 151.210719
  },
  "opera-bar": {
    "city": "sydney",
    "name": "Opera Bar",
    "neighborhood": "Circular Quay",
    "lat": -33.858334,
    "lng": 151.213847
  },
  "yulli-s": {
    "city": "sydney",
    "name": "Yulli's",
    "neighborhood": "Surry Hills",
    "lat": -33.886376,
    "lng": 151.213679
  },
  "fouratefive": {
    "city": "sydney",
    "name": "FourAteFive",
    "neighborhood": "Surry Hills",
    "lat": -33.88675,
    "lng": 151.21405
  },
  "the-australian-the-rocks": {
    "city": "sydney",
    "name": "The Australian (The Rocks)",
    "neighborhood": "The Rocks",
    "lat": -33.859645,
    "lng": 151.207022
  },
  "paradiso-potts-point": {
    "city": "sydney",
    "name": "Paradiso",
    "neighborhood": "Potts Point",
    "lat": -33.868851,
    "lng": 151.225218
  },
  "shadow-baking": {
    "city": "sydney",
    "name": "Shadow Baking",
    "neighborhood": "Darlinghurst",
    "lat": -33.880195,
    "lng": 151.220067
  },
  "pancakes-on-the-rocks": {
    "city": "sydney",
    "name": "Pancakes on the Rocks",
    "neighborhood": "The Rocks / Darling Square",
    "lat": -33.858469,
    "lng": 151.208298
  },
  "porteño": {
    "city": "sydney",
    "name": "Porteño",
    "neighborhood": "Surry Hills",
    "lat": -33.890703,
    "lng": 151.210277
  },
  "6head": {
    "city": "sydney",
    "name": "6HEAD",
    "neighborhood": "The Rocks",
    "lat": -33.858632,
    "lng": 151.209605
  },
  "harrys-cafe-de-wheels": {
    "city": "sydney",
    "name": "Harry's Cafe de Wheels",
    "neighborhood": "Woolloomooloo",
    "lat": -33.869254,
    "lng": 151.221182
  },
  "jinius": {
    "city": "sydney",
    "name": "Jinius",
    "neighborhood": "Dawes Point",
    "lat": -33.856794,
    "lng": 151.205846
  },
  "sydney-opera-house-circular-quay": {
    "city": "sydney",
    "name": "Sydney Opera House & Circular Quay",
    "neighborhood": "Circular Quay",
    "lat": -33.856784,
    "lng": 151.215297
  },
  "bella-brutta": {
    "city": "sydney",
    "name": "Bella Brutta",
    "neighborhood": "Newtown",
    "lat": -33.893085,
    "lng": 151.183601
  },
  "pina-potts-point": {
    "city": "sydney",
    "name": "Pina",
    "neighborhood": "Potts Point",
    "lat": -33.871968,
    "lng": 151.22369
  },
  "adelaides-kitchen": {
    "city": "sydney",
    "name": "Adelaide's Kitchen",
    "neighborhood": "Paddington",
    "lat": -33.887823,
    "lng": 151.227946
  },
  "iki-dining": {
    "city": "sydney",
    "name": "IKI Dining",
    "neighborhood": "Potts Point",
    "lat": -33.872975,
    "lng": 151.224368
  },
  "kaska-darlinghurst": {
    "city": "sydney",
    "name": "KASKA Eatery & Cafe",
    "neighborhood": "Darlinghurst",
    "lat": -33.878704,
    "lng": 151.224653
  },
  "royal-botanic-garden-mrs-macquaries": {
    "city": "sydney",
    "name": "Royal Botanic Garden & Mrs Macquarie's Chair",
    "neighborhood": "Sydney CBD",
    "lat": -33.859706,
    "lng": 151.222565
  },
  "elizabeth-bay-to-rose-bay-walk": {
    "city": "sydney",
    "name": "Elizabeth Bay to Rose Bay Sunset Walk",
    "neighborhood": "Elizabeth Bay",
    "lat": -33.8703,
    "lng": 151.229442
  },
  "cho-cho-san": {
    "city": "sydney",
    "name": "Cho Cho San",
    "neighborhood": "Potts Point",
    "lat": -33.869462,
    "lng": 151.225368
  },
  "the-apollo": {
    "city": "sydney",
    "name": "The Apollo",
    "neighborhood": "Potts Point",
    "lat": -33.870857,
    "lng": 151.225433
  },
  "funkis-koket": {
    "city": "sydney",
    "name": "Funkis Köket",
    "neighborhood": "Paddington",
    "lat": -33.884643,
    "lng": 151.225096
  },
  "el-jannah": {
    "city": "sydney",
    "name": "El Jannah",
    "neighborhood": "Multiple locations",
    "lat": -33.893815,
    "lng": 151.18333
  },
  "one-another-newtown": {
    "city": "sydney",
    "name": "One Another",
    "neighborhood": "Newtown",
    "lat": -33.895533,
    "lng": 151.184735
  },
  "cairo-takeaway": {
    "city": "sydney",
    "name": "Cairo Takeaway",
    "neighborhood": "Enmore",
    "lat": -33.898585,
    "lng": 151.174927
  },
  "ooshman-waterloo": {
    "city": "sydney",
    "name": "OOSHMAN",
    "neighborhood": "Waterloo / Enmore",
    "lat": -33.898464,
    "lng": 151.211878
  },
  "kirribilli-jacaranda-walk": {
    "city": "sydney",
    "name": "Kirribilli (Jacaranda Streets)",
    "neighborhood": "Kirribilli",
    "lat": -33.844158,
    "lng": 151.213771
  },
  "saint-peter": {
    "city": "sydney",
    "name": "Saint Peter",
    "neighborhood": "Paddington",
    "lat": -33.886506,
    "lng": 151.231885
  },
  "soulmate-coffee": {
    "city": "sydney",
    "name": "Soulmate Coffee",
    "neighborhood": "Newtown",
    "lat": -33.897606,
    "lng": 151.173473
  },
  "fiore-bread": {
    "city": "sydney",
    "name": "Fiore Bread",
    "neighborhood": "McMahons Point",
    "lat": -33.844433,
    "lng": 151.204466
  },
  "redleaf-beach": {
    "city": "sydney",
    "name": "Redleaf Beach (Murray Rose Pool)",
    "neighborhood": "Double Bay",
    "lat": -33.872316,
    "lng": 151.246685
  },
  "hearthe": {
    "city": "sydney",
    "name": "Hearthe",
    "neighborhood": "Stanmore",
    "lat": -33.893849,
    "lng": 151.164439
  },
  "babas-place": {
    "city": "sydney",
    "name": "Baba's Place",
    "neighborhood": "Marrickville",
    "lat": -33.911254,
    "lng": 151.166447
  },
  "the-grounds-of-alexandria": {
    "city": "sydney",
    "name": "The Grounds of Alexandria",
    "neighborhood": "Alexandria",
    "lat": -33.910631,
    "lng": 151.194281
  },
  "superfreak": {
    "city": "sydney",
    "name": "Superfreak",
    "neighborhood": "Marrickville",
    "lat": -33.90263,
    "lng": 151.169189
  },
  "bradleys-head-to-chowder-bay": {
    "city": "sydney",
    "name": "Bradleys Head to Chowder Bay Walk",
    "neighborhood": "Mosman",
    "lat": -33.853614,
    "lng": 151.246731
  },
  "deluca-coffee": {
    "city": "sydney",
    "name": "Deluca Coffee",
    "neighborhood": "Marrickville",
    "lat": -33.903819,
    "lng": 151.165923
  },
  "athol-beach-wharf": {
    "city": "sydney",
    "name": "Athol Beach & Athol Wharf",
    "neighborhood": "Mosman",
    "lat": -33.8467,
    "lng": 151.245333
  },
  "double-tap-coffee": {
    "city": "sydney",
    "name": "Double Tap Coffee",
    "neighborhood": "Marrickville",
    "lat": -33.907214,
    "lng": 151.167265
  },
  "frangos": {
    "city": "sydney",
    "name": "Frangos",
    "neighborhood": "Multiple locations",
    "lat": -33.896496,
    "lng": 151.153492
  },
  "sonoma-bakery": {
    "city": "sydney",
    "name": "Sonoma Bakery",
    "neighborhood": "Alexandria",
    "lat": -33.920674,
    "lng": 151.195899
  },
  "ona-coffee-marrickville": {
    "city": "sydney",
    "name": "ONA Coffee",
    "neighborhood": "Marrickville",
    "lat": -33.913364,
    "lng": 151.161576
  },
  "hermitage-foreshore-walk": {
    "city": "sydney",
    "name": "Hermitage Foreshore Walk",
    "neighborhood": "Vaucluse",
    "lat": -33.862459,
    "lng": 151.268663
  },
  "only-coffee-project": {
    "city": "sydney",
    "name": "Only Coffee Project",
    "neighborhood": "Crows Nest / North Sydney",
    "lat": -33.82429,
    "lng": 151.200632
  },
  "milk-beach": {
    "city": "sydney",
    "name": "Milk Beach",
    "neighborhood": "Vaucluse",
    "lat": -33.856545,
    "lng": 151.267319
  },
  "queens-beach-vaucluse": {
    "city": "sydney",
    "name": "Queens Beach",
    "neighborhood": "Vaucluse",
    "lat": -33.861131,
    "lng": 151.268932
  },
  "shark-beach-nielsen-park": {
    "city": "sydney",
    "name": "Shark Beach (Nielsen Park)",
    "neighborhood": "Vaucluse",
    "lat": -33.851373,
    "lng": 151.26656
  },
  "tamarama-beach": {
    "city": "sydney",
    "name": "Tamarama Beach",
    "neighborhood": "Tamarama",
    "lat": -33.900535,
    "lng": 151.270617
  },
  "sit-marrickville": {
    "city": "sydney",
    "name": "SIT",
    "neighborhood": "Marrickville",
    "lat": -33.914982,
    "lng": 151.152292
  },
  "bondi-icebergs-pool": {
    "city": "sydney",
    "name": "Bondi Icebergs Pool & Sauna",
    "neighborhood": "Bondi Beach",
    "lat": -33.895273,
    "lng": 151.274408
  },
  "bronte-baths": {
    "city": "sydney",
    "name": "Bronte Baths (Bronte Ocean Pool)",
    "neighborhood": "Bronte",
    "lat": -33.905234,
    "lng": 151.269304
  },
  "balmoral-beach": {
    "city": "sydney",
    "name": "Balmoral Beach",
    "neighborhood": "Mosman",
    "lat": -33.824069,
    "lng": 151.251289
  },
  "bondi-beach": {
    "city": "sydney",
    "name": "Bondi Beach",
    "neighborhood": "Bondi Beach",
    "lat": -33.890105,
    "lng": 151.27758
  },
  "bondi-to-coogee-walk": {
    "city": "sydney",
    "name": "Bondi to Coogee Coastal Walk",
    "neighborhood": "Bondi to Coogee",
    "lat": -33.898436,
    "lng": 151.275061
  },
  "coogee-beach": {
    "city": "sydney",
    "name": "Coogee Beach",
    "neighborhood": "Coogee",
    "lat": -33.920834,
    "lng": 151.257915
  },
  "clovelly-beach": {
    "city": "sydney",
    "name": "Clovelly Beach",
    "neighborhood": "Clovelly",
    "lat": -33.913508,
    "lng": 151.266355
  },
  "gordons-bay": {
    "city": "sydney",
    "name": "Gordon's Bay",
    "neighborhood": "Clovelly",
    "lat": -33.915797,
    "lng": 151.264812
  },
  "parsley-bay-beach": {
    "city": "sydney",
    "name": "Parsley Bay Reserve & Beach",
    "neighborhood": "Vaucluse",
    "lat": -33.851851,
    "lng": 151.277772
  },
  "mcivers-ladies-baths": {
    "city": "sydney",
    "name": "McIver's Ladies Baths",
    "neighborhood": "Coogee",
    "lat": -33.924259,
    "lng": 151.258656
  },
  "wylies-baths": {
    "city": "sydney",
    "name": "Wylie's Baths",
    "neighborhood": "Coogee",
    "lat": -33.925584,
    "lng": 151.259411
  },
  "the-shop-wine-bar": {
    "city": "sydney",
    "name": "The Shop & Wine Bar",
    "neighborhood": "Bondi",
    "lat": -33.887174,
    "lng": 151.271802
  },
  "camp-cove-beach": {
    "city": "sydney",
    "name": "Camp Cove & Watsons Bay",
    "neighborhood": "Watsons Bay",
    "lat": -33.839689,
    "lng": 151.279032
  },
  "my-flower-man": {
    "city": "sydney",
    "name": "My Flower Man",
    "neighborhood": "Bondi",
    "lat": -33.89768,
    "lng": 151.273687
  },
  "spit-to-manly-walk": {
    "city": "sydney",
    "name": "Spit to Manly Coastal Walk",
    "neighborhood": "Mosman / Manly",
    "lat": -33.806607,
    "lng": 151.247115
  },
  "north-bondi-rsl": {
    "city": "sydney",
    "name": "North Bondi RSL",
    "neighborhood": "North Bondi",
    "lat": -33.890368,
    "lng": 151.282662
  },
  "little-l-s": {
    "city": "sydney",
    "name": "Little L's",
    "neighborhood": "North Bondi",
    "lat": -33.889649,
    "lng": 151.28352
  },
  "maroubra-beach": {
    "city": "sydney",
    "name": "Maroubra Beach",
    "neighborhood": "Maroubra",
    "lat": -33.949637,
    "lng": 151.256701
  },
  "malabar-headland-walk": {
    "city": "sydney",
    "name": "Malabar Headland Coastal Walk & Beach",
    "neighborhood": "Malabar",
    "lat": -33.964395,
    "lng": 151.251873
  },
  "cafe-crop": {
    "city": "sydney",
    "name": "Cafe Crop",
    "neighborhood": "Strathfield / Burwood / CBD",
    "lat": -33.872297,
    "lng": 151.093921
  },
  "manly-beach": {
    "city": "sydney",
    "name": "Manly Beach",
    "neighborhood": "Manly",
    "lat": -33.797742,
    "lng": 151.28894
  },
  "shelly-beach-manly": {
    "city": "sydney",
    "name": "Shelly Beach (Manly)",
    "neighborhood": "Manly",
    "lat": -33.800499,
    "lng": 151.298003
  },
  "freshwater-beach": {
    "city": "sydney",
    "name": "Freshwater Beach (Freshie)",
    "neighborhood": "Freshwater",
    "lat": -33.782093,
    "lng": 151.290581
  },
  "butter-boy": {
    "city": "sydney",
    "name": "Butter Boy",
    "neighborhood": "Manly",
    "lat": -33.797841,
    "lng": 151.287166
  },
  "dolce-bakehouse-gelato": {
    "city": "sydney",
    "name": "Dolce Bakehouse & Gelato",
    "neighborhood": "Sydney",
    "lat": -33.842231,
    "lng": 151.069777
  },
  "avalon-beach": {
    "city": "sydney",
    "name": "Avalon Beach",
    "neighborhood": "Avalon Beach",
    "lat": -33.636504,
    "lng": 151.32903
  },
  "wattamolla-beach-rnp": {
    "city": "sydney",
    "name": "Wattamolla Beach (Royal National Park)",
    "neighborhood": "Royal National Park",
    "lat": -34.137709,
    "lng": 151.114765
  },
  "ku-ring-gai-chase-np": {
    "city": "sydney",
    "name": "Ku-ring-gai Chase National Park",
    "neighborhood": "Ku-ring-gai Chase",
    "lat": -33.57914,
    "lng": 151.309244
  },
  "palm-beach-barrenjoey": {
    "city": "sydney",
    "name": "Palm Beach & Barrenjoey Lighthouse",
    "neighborhood": "Palm Beach",
    "lat": -33.580189,
    "lng": 151.329826
  },
  "maitland-bay-bouddi": {
    "city": "sydney",
    "name": "Maitland Bay & Bouddi Coastal Walk",
    "neighborhood": "Bouddi National Park",
    "lat": -33.523998,
    "lng": 151.395612
  },
  "minnehaha-falls-blue-mountains": {
    "city": "sydney",
    "name": "Minnehaha Falls & Blue Mountains",
    "neighborhood": "Blue Mountains",
    "lat": -33.679375,
    "lng": 150.32727
  },
  "bar-morris": {
    "city": "sydney",
    "name": "Bar Morris",
    "neighborhood": "Haymarket",
    "lat": -33.8785,
    "lng": 151.2072
  },
  "bellucci-cucina": {
    "city": "sydney",
    "name": "Bellucci Cucina",
    "neighborhood": "Sydney CBD",
    "lat": -33.8698,
    "lng": 151.2073
  },
  "tiva-sydney": {
    "city": "sydney",
    "name": "Tiva",
    "neighborhood": "Sydney CBD",
    "lat": -33.8689,
    "lng": 151.2063
  },
  "sydney-common": {
    "city": "sydney",
    "name": "Sydney Common",
    "neighborhood": "Sydney CBD",
    "lat": -33.8712,
    "lng": 151.2097
  },
  "nel-restaurant": {
    "city": "sydney",
    "name": "NEL Restaurant",
    "neighborhood": "Surry Hills / CBD Fringe",
    "lat": -33.87943,
    "lng": 151.20932
  },
  "bottega-coco": {
    "city": "sydney",
    "name": "Bottega Coco",
    "neighborhood": "Barangaroo",
    "lat": -33.86506,
    "lng": 151.20224
  },
  "balcon-by-tapavino": {
    "city": "sydney",
    "name": "Balcon by Tapavino",
    "neighborhood": "Sydney CBD",
    "lat": -33.8655,
    "lng": 151.2102
  },
  "lotus-barangaroo": {
    "city": "sydney",
    "name": "Lotus Barangaroo",
    "neighborhood": "Barangaroo",
    "lat": -33.86368,
    "lng": 151.20121
  },
  "brasserie-1930": {
    "city": "sydney",
    "name": "Brasserie 1930 (Capella)",
    "neighborhood": "Sydney CBD",
    "lat": -33.86375,
    "lng": 151.21045
  },
  "bills-surry-hills": {
    "city": "sydney",
    "name": "bills Surry Hills",
    "neighborhood": "Surry Hills",
    "lat": -33.88425,
    "lng": 151.21435
  },
  "lode-pies-pastries": {
    "city": "sydney",
    "name": "Lode Pies & Pastries",
    "neighborhood": "Surry Hills",
    "lat": -33.88682,
    "lng": 151.21398
  },
  "headlands-coffee": {
    "city": "sydney",
    "name": "Headlands Coffee",
    "neighborhood": "Summer Hill",
    "lat": -33.893857,
    "lng": 151.142805
  },
  "soi-38": {
    "city": "melbourne",
    "name": "Soi 38",
    "neighborhood": "Melbourne CBD",
    "lat": -37.813871,
    "lng": 144.966902
  },
  "embla-melbourne": {
    "city": "melbourne",
    "name": "Embla",
    "neighborhood": "Melbourne CBD",
    "lat": -37.81347,
    "lng": 144.968602
  },
  "pidapipo-degraves": {
    "city": "melbourne",
    "name": "Pidapipó (Degraves St)",
    "neighborhood": "Melbourne CBD",
    "lat": -37.817605,
    "lng": 144.965963
  },
  "warkop-cbd": {
    "city": "melbourne",
    "name": "Warkop",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811292,
    "lng": 144.969101
  },
  "caretakers-cottage": {
    "city": "melbourne",
    "name": "Caretaker's Cottage",
    "neighborhood": "Melbourne CBD",
    "lat": -37.809641,
    "lng": 144.967837
  },
  "hectors-deli": {
    "city": "melbourne",
    "name": "Hector's Deli (South Melbourne)",
    "neighborhood": "South Melbourne",
    "lat": -37.832269,
    "lng": 144.959528
  },
  "moon-cruller": {
    "city": "melbourne",
    "name": "Moon Cruller (Degraves St)",
    "neighborhood": "Melbourne CBD",
    "lat": -37.81693,
    "lng": 144.965846
  },
  "kisume-melbourne": {
    "city": "melbourne",
    "name": "Kisumé",
    "neighborhood": "Melbourne CBD",
    "lat": -37.81608,
    "lng": 144.96863
  },
  "grill-americano": {
    "city": "melbourne",
    "name": "Grill Americano",
    "neighborhood": "Melbourne CBD",
    "lat": -37.815291,
    "lng": 144.970676
  },
  "shandong-mama": {
    "city": "melbourne",
    "name": "ShanDong MaMa",
    "neighborhood": "Melbourne CBD",
    "lat": -37.812739,
    "lng": 144.967494
  },
  "mr-ramen-san": {
    "city": "melbourne",
    "name": "Mr Ramen San",
    "neighborhood": "Melbourne CBD",
    "lat": -37.813246,
    "lng": 144.962362
  },
  "di-stasio-citta": {
    "city": "melbourne",
    "name": "Di Stasio Città",
    "neighborhood": "Melbourne CBD",
    "lat": -37.812723,
    "lng": 144.973541
  },
  "maison-batard": {
    "city": "melbourne",
    "name": "Maison Bâtard",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811792,
    "lng": 144.972352
  },
  "super-taco-cbd": {
    "city": "melbourne",
    "name": "Super Taco",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811384,
    "lng": 144.971192
  },
  "siglo-bar": {
    "city": "melbourne",
    "name": "Siglo",
    "neighborhood": "Melbourne CBD",
    "lat": -37.810875,
    "lng": 144.972622
  },
  "umee-cafe": {
    "city": "melbourne",
    "name": "Umee Cafe",
    "neighborhood": "Melbourne CBD",
    "lat": -37.817786,
    "lng": 144.95545
  },
  "regulars-cbd": {
    "city": "melbourne",
    "name": "Regulars",
    "neighborhood": "Melbourne CBD",
    "lat": -37.807867,
    "lng": 144.960628
  },
  "cutler-and-co": {
    "city": "melbourne",
    "name": "Cutler & Co.",
    "neighborhood": "Fitzroy",
    "lat": -37.805482,
    "lng": 144.975936
  },
  "marion-wine-bar": {
    "city": "melbourne",
    "name": "Marion Wine Bar",
    "neighborhood": "Fitzroy",
    "lat": -37.80548,
    "lng": 144.975852
  },
  "good-measure": {
    "city": "melbourne",
    "name": "Good Measure",
    "neighborhood": "Carlton",
    "lat": -37.801108,
    "lng": 144.966676
  },
  "leonardos-pizza-palace": {
    "city": "melbourne",
    "name": "Leonardo's Pizza Palace",
    "neighborhood": "Carlton",
    "lat": -37.801121,
    "lng": 144.968605
  },
  "auction-rooms": {
    "city": "melbourne",
    "name": "Auction Rooms",
    "neighborhood": "North Melbourne",
    "lat": -37.802496,
    "lng": 144.949517
  },
  "phuoc-thanh": {
    "city": "melbourne",
    "name": "Phuoc Thanh Bakery",
    "neighborhood": "Richmond",
    "lat": -37.820683,
    "lng": 144.993822
  },
  "baker-bleu-cremorne": {
    "city": "melbourne",
    "name": "Baker Bleu (Cremorne)",
    "neighborhood": "Cremorne / Richmond",
    "lat": -37.82768,
    "lng": 144.991913
  },
  "piccolina-collingwood": {
    "city": "melbourne",
    "name": "Piccolina Gelateria (Collingwood)",
    "neighborhood": "Collingwood",
    "lat": -37.800422,
    "lng": 144.98417
  },
  "dua-bakehouse": {
    "city": "melbourne",
    "name": "Dua Bakehouse",
    "neighborhood": "Collingwood",
    "lat": -37.799875,
    "lng": 144.985887
  },
  "pho-hung-vuong-saigon": {
    "city": "melbourne",
    "name": "Pho Hung Vuong Saigon",
    "neighborhood": "Footscray",
    "lat": -37.799763,
    "lng": 144.900688
  },
  "chin-chin-melbourne": {
    "city": "melbourne",
    "name": "Chin Chin",
    "neighborhood": "Melbourne CBD",
    "lat": -37.815584,
    "lng": 144.970342
  },
  "eau-de-vie-melbourne": {
    "city": "melbourne",
    "name": "Eau de Vie",
    "neighborhood": "Melbourne CBD",
    "lat": -37.815796,
    "lng": 144.971587
  },
  "lee-ho-fook": {
    "city": "melbourne",
    "name": "Lee Ho Fook",
    "neighborhood": "Melbourne CBD",
    "lat": -37.815534,
    "lng": 144.97135
  },
  "cumulus-inc": {
    "city": "melbourne",
    "name": "Cumulus Inc.",
    "neighborhood": "Melbourne CBD",
    "lat": -37.814815,
    "lng": 144.973027
  },
  "brother-baba-budan": {
    "city": "melbourne",
    "name": "Brother Baba Budan",
    "neighborhood": "Melbourne CBD",
    "lat": -37.813506,
    "lng": 144.962087
  },
  "hakata-gensuke-cbd": {
    "city": "melbourne",
    "name": "Hakata Gensuke (Russell St)",
    "neighborhood": "Melbourne CBD",
    "lat": -37.812281,
    "lng": 144.968061
  },
  "rockpool-melbourne": {
    "city": "melbourne",
    "name": "Rockpool Bar & Grill (Melbourne)",
    "neighborhood": "Southbank",
    "lat": -37.821804,
    "lng": 144.960163
  },
  "askal-melbourne": {
    "city": "melbourne",
    "name": "Askal",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811688,
    "lng": 144.970128
  },
  "bar-lourinha": {
    "city": "melbourne",
    "name": "Bar Lourinhã",
    "neighborhood": "Melbourne CBD",
    "lat": -37.812725,
    "lng": 144.972477
  },
  "flower-drum": {
    "city": "melbourne",
    "name": "Flower Drum",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811867,
    "lng": 144.969217
  },
  "hutong-dumpling-bar": {
    "city": "melbourne",
    "name": "HuTong Dumpling Bar",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811871,
    "lng": 144.969395
  },
  "shujinko-russell": {
    "city": "melbourne",
    "name": "Shujinko (Russell St)",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811326,
    "lng": 144.967155
  },
  "pellegrinis-espresso": {
    "city": "melbourne",
    "name": "Pellegrini's Espresso Bar",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811719,
    "lng": 144.971211
  },
  "bar-margaux": {
    "city": "melbourne",
    "name": "Bar Margaux",
    "neighborhood": "Melbourne CBD",
    "lat": -37.810172,
    "lng": 144.965241
  },
  "sunda-melbourne": {
    "city": "melbourne",
    "name": "Sunda",
    "neighborhood": "Melbourne CBD",
    "lat": -37.810429,
    "lng": 144.971102
  },
  "queen-st-bb": {
    "city": "melbourne",
    "name": "Queen St BB",
    "neighborhood": "Melbourne CBD",
    "lat": -37.809096,
    "lng": 144.958276
  },
  "bottari-melbourne": {
    "city": "melbourne",
    "name": "Bottari",
    "neighborhood": "Melbourne CBD",
    "lat": -37.804346,
    "lng": 144.959019
  },
  "heebi-carlton": {
    "city": "melbourne",
    "name": "Heebi",
    "neighborhood": "Carlton",
    "lat": -37.802685,
    "lng": 144.964056
  },
  "south-melbourne-market-oysters": {
    "city": "melbourne",
    "name": "Aptus Seafoods (South Melbourne Market)",
    "neighborhood": "South Melbourne",
    "lat": -37.83265,
    "lng": 144.956262
  },
  "di-stasio-carlton": {
    "city": "melbourne",
    "name": "Di Stasio Carlton",
    "neighborhood": "Carlton",
    "lat": -37.79836,
    "lng": 144.966872
  },
  "smith-and-deli": {
    "city": "melbourne",
    "name": "Smith + Deli",
    "neighborhood": "Collingwood",
    "lat": -37.804685,
    "lng": 144.985339
  },
  "smith-st-bistrot": {
    "city": "melbourne",
    "name": "Smith St Bistrot",
    "neighborhood": "Collingwood",
    "lat": -37.800233,
    "lng": 144.984221
  },
  "bar-liberty": {
    "city": "melbourne",
    "name": "Bar Liberty",
    "neighborhood": "Fitzroy",
    "lat": -37.798943,
    "lng": 144.982794
  },
  "industry-beans-fitzroy": {
    "city": "melbourne",
    "name": "Industry Beans (Fitzroy)",
    "neighborhood": "Fitzroy",
    "lat": -37.794766,
    "lng": 144.978141
  },
  "easeys-collingwood": {
    "city": "melbourne",
    "name": "Easey's",
    "neighborhood": "Collingwood",
    "lat": -37.797541,
    "lng": 144.986356
  },
  "lankan-tucker": {
    "city": "melbourne",
    "name": "Lankan Tucker",
    "neighborhood": "Carlton",
    "lat": -37.792642,
    "lng": 144.969251
  },
  "entrecote-prahran": {
    "city": "melbourne",
    "name": "Entrecôte",
    "neighborhood": "Prahran",
    "lat": -37.84942,
    "lng": 144.991528
  },
  "laksa-king": {
    "city": "melbourne",
    "name": "Laksa King",
    "neighborhood": "Flemington",
    "lat": -37.787897,
    "lng": 144.929551
  },
  "itera-brunswick": {
    "city": "melbourne",
    "name": "Itera",
    "neighborhood": "Brunswick",
    "lat": -37.765889,
    "lng": 144.961347
  },
  "nhu-lan-footscray": {
    "city": "melbourne",
    "name": "Nhu Lan Bakery",
    "neighborhood": "Footscray",
    "lat": -37.799853,
    "lng": 144.901415
  },
  "collins-kitchen": {
    "city": "melbourne",
    "name": "Collins Kitchen (Grand Hyatt)",
    "neighborhood": "Melbourne CBD",
    "lat": -37.815156,
    "lng": 144.969836
  },
  "a-hereford-beefstouw": {
    "city": "melbourne",
    "name": "A Hereford Beefstouw",
    "neighborhood": "Melbourne CBD",
    "lat": -37.815792,
    "lng": 144.971304
  },
  "bar-bambi": {
    "city": "melbourne",
    "name": "Bar Bambi",
    "neighborhood": "Melbourne CBD",
    "lat": -37.815565,
    "lng": 144.970993
  },
  "street-taste-melbourne": {
    "city": "melbourne",
    "name": "Street Taste - Melbourne",
    "neighborhood": "Melbourne CBD",
    "lat": -37.814849,
    "lng": 144.963718
  },
  "maison-bake-cbd": {
    "city": "melbourne",
    "name": "Maison Bake",
    "neighborhood": "Melbourne CBD",
    "lat": -37.812362,
    "lng": 144.964886
  },
  "myrtle-wine-bar": {
    "city": "melbourne",
    "name": "Myrtle Wine Bar",
    "neighborhood": "Melbourne CBD",
    "lat": -37.813804,
    "lng": 144.961846
  },
  "claypots-barbarossa": {
    "city": "melbourne",
    "name": "Claypots Barbarossa",
    "neighborhood": "Melbourne CBD",
    "lat": -37.813345,
    "lng": 144.961094
  },
  "flappy-joes": {
    "city": "melbourne",
    "name": "Flappy Joe's",
    "neighborhood": "Melbourne CBD",
    "lat": -37.814025,
    "lng": 144.960561
  },
  "her-bar": {
    "city": "melbourne",
    "name": "Her Bar",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811582,
    "lng": 144.964133
  },
  "shanghai-street-cbd": {
    "city": "melbourne",
    "name": "Shanghai Street",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811522,
    "lng": 144.968325
  },
  "sweetie-and-moustache-dessert-lounge": {
    "city": "melbourne",
    "name": "Sweetie & Moustache Dessert Lounge",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811682,
    "lng": 144.967386
  },
  "dainty-sichuan": {
    "city": "melbourne",
    "name": "Dainty Sichuan",
    "neighborhood": "Melbourne CBD",
    "lat": -37.810809,
    "lng": 144.96799
  },
  "kudo-bakery-cbd": {
    "city": "melbourne",
    "name": "Kudo",
    "neighborhood": "Melbourne CBD",
    "lat": -37.81242,
    "lng": 144.972957
  },
  "dolly-melbourne": {
    "city": "melbourne",
    "name": "Dolly (Le Méridien)",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811067,
    "lng": 144.97212
  },
  "no-biggie": {
    "city": "melbourne",
    "name": "No Biggie",
    "neighborhood": "Melbourne CBD",
    "lat": -37.810196,
    "lng": 144.968621
  },
  "salted-egg-cbd": {
    "city": "melbourne",
    "name": "Salted Egg",
    "neighborhood": "Melbourne CBD",
    "lat": -37.810226,
    "lng": 144.963274
  },
  "disuko": {
    "city": "melbourne",
    "name": "Disuko",
    "neighborhood": "Melbourne CBD",
    "lat": -37.809425,
    "lng": 144.970772
  },
  "changgo-kbbq": {
    "city": "melbourne",
    "name": "ChangGo Korean BBQ",
    "neighborhood": "Melbourne CBD",
    "lat": -37.809433,
    "lng": 144.961752
  },
  "common-cuts": {
    "city": "melbourne",
    "name": "Common Cuts",
    "neighborhood": "Melbourne CBD",
    "lat": -37.807549,
    "lng": 144.966104
  },
  "ssam-kbbq-cbd": {
    "city": "melbourne",
    "name": "SSAM Korean BBQ",
    "neighborhood": "Melbourne CBD",
    "lat": -37.813803,
    "lng": 144.954265
  },
  "mansae-kbbq": {
    "city": "melbourne",
    "name": "Mansae Korean BBQ",
    "neighborhood": "Melbourne CBD",
    "lat": -37.807573,
    "lng": 144.958775
  },
  "cafe-victoria": {
    "city": "melbourne",
    "name": "Cafe Victoria",
    "neighborhood": "Melbourne CBD",
    "lat": -37.806763,
    "lng": 144.959464
  },
  "poodle-bar-bistro": {
    "city": "melbourne",
    "name": "Poodle Bar & Bistro",
    "neighborhood": "Fitzroy",
    "lat": -37.805512,
    "lng": 144.976688
  },
  "hareruya-pantry": {
    "city": "melbourne",
    "name": "Hareruya Pantry",
    "neighborhood": "Carlton",
    "lat": -37.803246,
    "lng": 144.962852
  },
  "smithburg": {
    "city": "melbourne",
    "name": "Smithburg",
    "neighborhood": "South Melbourne",
    "lat": -37.831763,
    "lng": 144.956854
  },
  "moon-mart": {
    "city": "melbourne",
    "name": "Moon Mart",
    "neighborhood": "South Melbourne",
    "lat": -37.834295,
    "lng": 144.961369
  },
  "seven-seeds-carlton": {
    "city": "melbourne",
    "name": "Seven Seeds",
    "neighborhood": "Carlton",
    "lat": -37.802835,
    "lng": 144.959035
  },
  "kushiro-fitzroy": {
    "city": "melbourne",
    "name": "Kushiro",
    "neighborhood": "Fitzroy",
    "lat": -37.802211,
    "lng": 144.977498
  },
  "doc-pizza-carlton": {
    "city": "melbourne",
    "name": "D.O.C Pizza & Mozzarella Bar",
    "neighborhood": "Carlton",
    "lat": -37.798964,
    "lng": 144.968528
  },
  "hungs-bakery-richmond": {
    "city": "melbourne",
    "name": "Hung's Bakery",
    "neighborhood": "Richmond",
    "lat": -37.82385,
    "lng": 144.990937
  },
  "jimmy-watsons": {
    "city": "melbourne",
    "name": "Jimmy Watson's Wine Bar",
    "neighborhood": "Carlton",
    "lat": -37.79754,
    "lng": 144.967265
  },
  "al-dente-enoteca": {
    "city": "melbourne",
    "name": "Al Dente Enoteca",
    "neighborhood": "Carlton",
    "lat": -37.796351,
    "lng": 144.974933
  },
  "udon-izakaya-tanukiya": {
    "city": "melbourne",
    "name": "Udon Izakaya Tanukiya",
    "neighborhood": "Fitzroy",
    "lat": -37.799128,
    "lng": 144.983534
  },
  "bistro-x-fitzroy": {
    "city": "melbourne",
    "name": "Bistro X",
    "neighborhood": "Fitzroy",
    "lat": -37.795972,
    "lng": 144.977713
  },
  "shop-ramen-fitzroy": {
    "city": "melbourne",
    "name": "Shop Ramen",
    "neighborhood": "Fitzroy",
    "lat": -37.799248,
    "lng": 144.984016
  },
  "hope-st-radio": {
    "city": "melbourne",
    "name": "Hope St Radio",
    "neighborhood": "Collingwood",
    "lat": -37.79929,
    "lng": 144.98613
  },
  "gogyo-fitzroy": {
    "city": "melbourne",
    "name": "Gogyo",
    "neighborhood": "Fitzroy",
    "lat": -37.794584,
    "lng": 144.978917
  },
  "i-love-pho-richmond": {
    "city": "melbourne",
    "name": "I Love Pho (Richmond)",
    "neighborhood": "Richmond",
    "lat": -37.8255,
    "lng": 144.997642
  },
  "pacific-seafood-bbq-richmond": {
    "city": "melbourne",
    "name": "Pacific Seafood BBQ House",
    "neighborhood": "Richmond",
    "lat": -37.818078,
    "lng": 144.999068
  },
  "ca-com-banh-mi": {
    "city": "melbourne",
    "name": "Cá Com Bánh Mì Bar",
    "neighborhood": "Richmond",
    "lat": -37.819046,
    "lng": 145.002519
  },
  "florian-eatery": {
    "city": "melbourne",
    "name": "Florian Eatery",
    "neighborhood": "Carlton North",
    "lat": -37.790676,
    "lng": 144.971482
  },
  "yan-melbourne": {
    "city": "melbourne",
    "name": "Yan Melbourne",
    "neighborhood": "South Yarra",
    "lat": -37.837874,
    "lng": 144.992404
  },
  "brooki-bakehouse-melb": {
    "city": "melbourne",
    "name": "Brooki Bakehouse (South Yarra)",
    "neighborhood": "South Yarra",
    "lat": -37.83737,
    "lng": 144.995668
  },
  "yugen-dining": {
    "city": "melbourne",
    "name": "Yugen Dining",
    "neighborhood": "South Yarra",
    "lat": -37.83737,
    "lng": 144.995668
  },
  "dutton-garage-cafe": {
    "city": "melbourne",
    "name": "Dutton Garage Cafe (Dutton Cafeteria)",
    "neighborhood": "Richmond",
    "lat": -37.828014,
    "lng": 145.005932
  },
  "luckys-chapel-st": {
    "city": "melbourne",
    "name": "Lucky's",
    "neighborhood": "Prahran / Windsor",
    "lat": -37.851949,
    "lng": 144.993162
  },
  "hanoi-hannah-prahran": {
    "city": "melbourne",
    "name": "Hanoi Hannah",
    "neighborhood": "Prahran / Windsor",
    "lat": -37.852141,
    "lng": 144.994373
  },
  "wild-life-bakery": {
    "city": "melbourne",
    "name": "Wild Life Bakery",
    "neighborhood": "Brunswick East",
    "lat": -37.770286,
    "lng": 144.974027
  },
  "luthers-scoops": {
    "city": "melbourne",
    "name": "Luther's Scoops",
    "neighborhood": "Brunswick",
    "lat": -37.765661,
    "lng": 144.962761
  },
  "sabi-sounds": {
    "city": "melbourne",
    "name": "Sabi Sounds",
    "neighborhood": "Hawthorn",
    "lat": -37.819217,
    "lng": 145.035641
  },
  "olivine-wine-bar": {
    "city": "melbourne",
    "name": "Olivine",
    "neighborhood": "Coburg",
    "lat": -37.737816,
    "lng": 144.968128
  },
  "charlies-deli": {
    "city": "melbourne",
    "name": "Charlie's Deli",
    "neighborhood": "Niddrie",
    "lat": -37.74399,
    "lng": 144.89112
  },
  "elios-place": {
    "city": "melbourne",
    "name": "Elio's Place",
    "neighborhood": "Melbourne CBD",
    "lat": -37.816636,
    "lng": 144.96602
  },
  "nomad-melbourne": {
    "city": "melbourne",
    "name": "Nomad Melbourne",
    "neighborhood": "Melbourne CBD",
    "lat": -37.816205,
    "lng": 144.968273
  },
  "supernormal-melbourne": {
    "city": "melbourne",
    "name": "Supernormal",
    "neighborhood": "Melbourne CBD",
    "lat": -37.815959,
    "lng": 144.968326
  },
  "gimlet-cavendish-house": {
    "city": "melbourne",
    "name": "Gimlet at Cavendish House",
    "neighborhood": "Melbourne CBD",
    "lat": -37.81588,
    "lng": 144.969307
  },
  "bar-jayda": {
    "city": "melbourne",
    "name": "Bar Jayda",
    "neighborhood": "Melbourne CBD",
    "lat": -37.818345,
    "lng": 144.962741
  },
  "agathe-patisserie": {
    "city": "melbourne",
    "name": "Agathé Pâtisserie (Royal Arcade)",
    "neighborhood": "Melbourne CBD",
    "lat": -37.814617,
    "lng": 144.963716
  },
  "kantin-kita": {
    "city": "melbourne",
    "name": "Kantin Kita",
    "neighborhood": "Southbank",
    "lat": -37.822441,
    "lng": 144.965027
  },
  "yappari-steak": {
    "city": "melbourne",
    "name": "Yappari Steak",
    "neighborhood": "Melbourne CBD",
    "lat": -37.812784,
    "lng": 144.965017
  },
  "guljak-topokki-chicken": {
    "city": "melbourne",
    "name": "Guljak Topokki Chicken",
    "neighborhood": "Melbourne CBD",
    "lat": -37.81271,
    "lng": 144.96403
  },
  "kariton-sorbetes": {
    "city": "melbourne",
    "name": "Kariton Sorbetes",
    "neighborhood": "Melbourne CBD",
    "lat": -37.812252,
    "lng": 144.967634
  },
  "soaz-22": {
    "city": "melbourne",
    "name": "Soaz 22",
    "neighborhood": "Melbourne CBD",
    "lat": -37.814478,
    "lng": 144.960746
  },
  "taqueria-sin-nombre": {
    "city": "melbourne",
    "name": "Taqueria Sin Nombre",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811869,
    "lng": 144.966381
  },
  "tipo-00": {
    "city": "melbourne",
    "name": "Tipo 00",
    "neighborhood": "Melbourne CBD",
    "lat": -37.813546,
    "lng": 144.961987
  },
  "kanom": {
    "city": "melbourne",
    "name": "Kanom",
    "neighborhood": "Melbourne CBD",
    "lat": -37.812024,
    "lng": 144.969994
  },
  "khao-soi": {
    "city": "melbourne",
    "name": "Khao Soi",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811485,
    "lng": 144.969268
  },
  "cote-basque": {
    "city": "melbourne",
    "name": "Côte Basque",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811422,
    "lng": 144.97099
  },
  "market-lane-cbd": {
    "city": "melbourne",
    "name": "Market Lane Coffee (Mitchell House)",
    "neighborhood": "Melbourne CBD",
    "lat": -37.81221,
    "lng": 144.961931
  },
  "bakemono-bakers": {
    "city": "melbourne",
    "name": "Bakemono Bakers",
    "neighborhood": "Melbourne CBD",
    "lat": -37.810845,
    "lng": 144.963884
  },
  "operator-diner": {
    "city": "melbourne",
    "name": "Operator Diner",
    "neighborhood": "Melbourne CBD",
    "lat": -37.810196,
    "lng": 144.968622
  },
  "patricia-coffee": {
    "city": "melbourne",
    "name": "Patricia Coffee Brewers",
    "neighborhood": "Melbourne CBD",
    "lat": -37.814703,
    "lng": 144.958293
  },
  "fuwa-kakigori": {
    "city": "melbourne",
    "name": "Fuwa Kakigōri",
    "neighborhood": "Melbourne CBD",
    "lat": -37.811268,
    "lng": 144.96
  },
  "karomi-cafe-baskerville-lane": {
    "city": "melbourne",
    "name": "Karomi Cafe - Baskerville Lane",
    "neighborhood": "Melbourne CBD",
    "lat": -37.809612,
    "lng": 144.962306
  },
  "wooss-au-melbourne": {
    "city": "melbourne",
    "name": "Wooss Au Melbourne",
    "neighborhood": "Melbourne CBD",
    "lat": -37.809772,
    "lng": 144.96246
  },
  "joomak": {
    "city": "melbourne",
    "name": "Joomak",
    "neighborhood": "Melbourne CBD",
    "lat": -37.808947,
    "lng": 144.963233
  },
  "higher-ground": {
    "city": "melbourne",
    "name": "Higher Ground",
    "neighborhood": "Melbourne CBD",
    "lat": -37.815897,
    "lng": 144.953157
  },
  "operator-25": {
    "city": "melbourne",
    "name": "Operator 25",
    "neighborhood": "Melbourne CBD",
    "lat": -37.810715,
    "lng": 144.957123
  },
  "dong-bunbun": {
    "city": "melbourne",
    "name": "Dong Bunbun",
    "neighborhood": "Melbourne CBD",
    "lat": -37.807795,
    "lng": 144.959919
  },
  "cardigan-55": {
    "city": "melbourne",
    "name": "Cardigan 55",
    "neighborhood": "Carlton",
    "lat": -37.805443,
    "lng": 144.964351
  },
  "from-here-by-mike": {
    "city": "melbourne",
    "name": "From Here by Mike",
    "neighborhood": "Docklands",
    "lat": -37.823008,
    "lng": 144.950442
  },
  "mandina-kitchen": {
    "city": "melbourne",
    "name": "Mandina Kitchen",
    "neighborhood": "Carlton",
    "lat": -37.803788,
    "lng": 144.966167
  },
  "uptown-jazz-cafe": {
    "city": "melbourne",
    "name": "Uptown Jazz Cafe",
    "neighborhood": "Fitzroy",
    "lat": -37.80214,
    "lng": 144.97758
  },
  "garfield-pizzeria": {
    "city": "melbourne",
    "name": "Garfield Pizzeria",
    "neighborhood": "Carlton",
    "lat": -37.79838,
    "lng": 144.967066
  },
  "sangaweech": {
    "city": "melbourne",
    "name": "Sangaweech",
    "neighborhood": "Carlton",
    "lat": -37.798039,
    "lng": 144.967666
  },
  "proud-mary": {
    "city": "melbourne",
    "name": "Proud Mary",
    "neighborhood": "Collingwood",
    "lat": -37.802337,
    "lng": 144.985247
  },
  "the-real-greek-souvlaki-bar": {
    "city": "melbourne",
    "name": "The Real Greek Souvlaki Bar",
    "neighborhood": "Fitzroy",
    "lat": -37.797687,
    "lng": 144.978368
  },
  "faradays-cage": {
    "city": "melbourne",
    "name": "Faraday's Cage",
    "neighborhood": "Fitzroy",
    "lat": -37.799347,
    "lng": 144.982822
  },
  "pony-white": {
    "city": "melbourne",
    "name": "Pony White",
    "neighborhood": "Fitzroy",
    "lat": -37.798019,
    "lng": 144.981789
  },
  "lune-fitzroy": {
    "city": "melbourne",
    "name": "Lune Croissanterie (Fitzroy)",
    "neighborhood": "Fitzroy",
    "lat": -37.795962,
    "lng": 144.979943
  },
  "pinto-tiramisu": {
    "city": "melbourne",
    "name": "Pinto Tiramisu",
    "neighborhood": "Fitzroy",
    "lat": -37.795565,
    "lng": 144.979803
  },
  "macgregors-original": {
    "city": "melbourne",
    "name": "Macgregor's Original",
    "neighborhood": "Abbotsford",
    "lat": -37.801517,
    "lng": 144.997657
  },
  "sams-cali-cantina": {
    "city": "melbourne",
    "name": "Sam's Cali Cantina",
    "neighborhood": "South Yarra",
    "lat": -37.83666,
    "lng": 144.99646
  },
  "leonards-house-of-love": {
    "city": "melbourne",
    "name": "Leonards House of Love",
    "neighborhood": "South Yarra",
    "lat": -37.843694,
    "lng": 144.995612
  },
  "firebird": {
    "city": "melbourne",
    "name": "Firebird",
    "neighborhood": "Prahran",
    "lat": -37.851992,
    "lng": 144.995491
  },
  "daphne": {
    "city": "melbourne",
    "name": "Daphne",
    "neighborhood": "Brunswick",
    "lat": -37.777046,
    "lng": 144.971113
  },
  "times-new-roman": {
    "city": "melbourne",
    "name": "Times New Roman",
    "neighborhood": "Brunswick",
    "lat": -37.776731,
    "lng": 144.971156
  },
  "windsor-wine-room": {
    "city": "melbourne",
    "name": "Windsor Wine Room",
    "neighborhood": "Windsor",
    "lat": -37.855593,
    "lng": 144.99276
  },
  "yakamoz": {
    "city": "melbourne",
    "name": "Yakamoz",
    "neighborhood": "Brunswick",
    "lat": -37.776432,
    "lng": 144.97114
  },
  "beautiful-jim-key-cafe": {
    "city": "melbourne",
    "name": "Beautiful Jim Key Cafe",
    "neighborhood": "Brunswick",
    "lat": -37.775207,
    "lng": 144.959804
  },
  "juanita-peaches": {
    "city": "melbourne",
    "name": "Juanita Peaches",
    "neighborhood": "Brunswick",
    "lat": -37.774072,
    "lng": 144.961721
  },
  "ophelia-westgarth": {
    "city": "melbourne",
    "name": "Ophelia Westgarth",
    "neighborhood": "Northcote",
    "lat": -37.780189,
    "lng": 144.996533
  },
  "bitey-kebab": {
    "city": "melbourne",
    "name": "Bitey Kebab",
    "neighborhood": "St Kilda",
    "lat": -37.864624,
    "lng": 144.984997
  },
  "yang-thai": {
    "city": "melbourne",
    "name": "Yang Thai",
    "neighborhood": "St Kilda",
    "lat": -37.870378,
    "lng": 144.981196
  },
  "bar-selecta-hawthorn": {
    "city": "melbourne",
    "name": "Bar Selecta Hawthorn",
    "neighborhood": "Hawthorn",
    "lat": -37.819199,
    "lng": 145.035538
  },
  "gamsa-korean-bbq": {
    "city": "melbourne",
    "name": "Gamsa Korean BBQ",
    "neighborhood": "Hawthorn",
    "lat": -37.823205,
    "lng": 145.035061
  },
  "charcoal-grill-on-the-hill": {
    "city": "melbourne",
    "name": "Charcoal Grill on The Hill",
    "neighborhood": "Kew",
    "lat": -37.805033,
    "lng": 145.035209
  },
  "advieh-cafe": {
    "city": "melbourne",
    "name": "Advieh Cafe",
    "neighborhood": "Seddon",
    "lat": -37.809422,
    "lng": 144.890143
  },
  "cafe-ogawa": {
    "city": "melbourne",
    "name": "Cafe Ogawa",
    "neighborhood": "Ascot Vale",
    "lat": -37.772329,
    "lng": 144.915495
  },
  "lieu-prive": {
    "city": "melbourne",
    "name": "Lieu Privé",
    "neighborhood": "Hawthorn",
    "lat": -37.823916,
    "lng": 145.045261
  },
  "mietta-by-rosemary": {
    "city": "melbourne",
    "name": "Mietta by Rosemary",
    "neighborhood": "Malvern",
    "lat": -37.8654,
    "lng": 145.0276
  },
  "saint-burgs-maribyrnong": {
    "city": "melbourne",
    "name": "Saint Burgs Maribyrnong",
    "neighborhood": "Maribyrnong",
    "lat": -37.784614,
    "lng": 144.894057
  },
  "grounds-of-eden": {
    "city": "melbourne",
    "name": "Grounds Of Eden",
    "neighborhood": "Coburg",
    "lat": -37.745521,
    "lng": 144.966034
  },
  "sushi-baby": {
    "city": "melbourne",
    "name": "Sushi Baby",
    "neighborhood": "Brighton",
    "lat": -37.896103,
    "lng": 144.994931
  },
  "mckinly-eatery": {
    "city": "melbourne",
    "name": "Mckinly Eatery",
    "neighborhood": "Balwyn",
    "lat": -37.803768,
    "lng": 145.083779
  },
  "the-bing-box-nom-nom-desserts": {
    "city": "melbourne",
    "name": "The Bing Box Nom Nom Desserts",
    "neighborhood": "Carnegie",
    "lat": -37.888736,
    "lng": 145.057359
  },
  "bill-and-ellies": {
    "city": "melbourne",
    "name": "Bill & Ellie's",
    "neighborhood": "Malvern East",
    "lat": -37.88119,
    "lng": 145.07896
  },
  "via-porta": {
    "city": "melbourne",
    "name": "Via Porta",
    "neighborhood": "Mont Albert",
    "lat": -37.815497,
    "lng": 145.104279
  },
  "zamarut-afghan-restaurant": {
    "city": "melbourne",
    "name": "Zamarut Afghan Restaurant",
    "neighborhood": "Sunshine",
    "lat": -37.785914,
    "lng": 144.832101
  },
  "arshee-fried-chicken": {
    "city": "melbourne",
    "name": "Arshee Fried Chicken",
    "neighborhood": "Burwood",
    "lat": -37.85119,
    "lng": 145.104645
  },
  "seoul-bakery-boxhill": {
    "city": "melbourne",
    "name": "Seoul Bakery Boxhill",
    "neighborhood": "Box Hill",
    "lat": -37.817604,
    "lng": 145.118398
  },
  "alexs-fish-and-chips-and-take-away-food": {
    "city": "melbourne",
    "name": "Alex's Fish & Chips & Take Away Food",
    "neighborhood": "Altona",
    "lat": -37.85763,
    "lng": 144.81873
  },
  "podian-bbq-house": {
    "city": "melbourne",
    "name": "PoDian BBQ House",
    "neighborhood": "Burwood",
    "lat": -37.850265,
    "lng": 145.119708
  },
  "mgl-mongolian-restaurant": {
    "city": "melbourne",
    "name": "MGL Mongolian Restaurant",
    "neighborhood": "Blackburn",
    "lat": -37.820061,
    "lng": 145.153218
  },
  "pockets-tullamarine": {
    "city": "melbourne",
    "name": "Pockets Tullamarine",
    "neighborhood": "Westmeadows",
    "lat": -37.686019,
    "lng": 144.881673
  },
  "mr-robertson-cafe": {
    "city": "melbourne",
    "name": "Mr Robertson Cafe",
    "neighborhood": "Nunawading",
    "lat": -37.822596,
    "lng": 145.181289
  },
  "dutch-rules-distilling-co": {
    "city": "melbourne",
    "name": "Dutch Rules Distilling Co",
    "neighborhood": "Mitcham",
    "lat": -37.816518,
    "lng": 145.195351
  },
  "tungthit-sizzling-steak-springvale": {
    "city": "melbourne",
    "name": "Tungthit Sizzling Steak Springvale",
    "neighborhood": "Springvale",
    "lat": -37.95128,
    "lng": 145.15274
  }
};

export const MELBOURNE_CLAIMABLE_VENUE_IDS = new Set<string>([
  "soi-38",
  "embla-melbourne",
  "pidapipo-degraves",
  "warkop-cbd",
  "caretakers-cottage",
  "hectors-deli",
  "moon-cruller",
  "kisume-melbourne",
  "grill-americano",
  "shandong-mama",
  "mr-ramen-san",
  "di-stasio-citta",
  "maison-batard",
  "super-taco-cbd",
  "siglo-bar",
  "umee-cafe",
  "regulars-cbd",
  "cutler-and-co",
  "marion-wine-bar",
  "good-measure",
  "leonardos-pizza-palace",
  "auction-rooms",
  "phuoc-thanh",
  "baker-bleu-cremorne",
  "piccolina-collingwood",
  "dua-bakehouse",
  "pho-hung-vuong-saigon",
  "chin-chin-melbourne",
  "eau-de-vie-melbourne",
  "lee-ho-fook",
  "cumulus-inc",
  "brother-baba-budan",
  "hakata-gensuke-cbd",
  "rockpool-melbourne",
  "askal-melbourne",
  "bar-lourinha",
  "flower-drum",
  "hutong-dumpling-bar",
  "shujinko-russell",
  "pellegrinis-espresso",
  "bar-margaux",
  "sunda-melbourne",
  "queen-st-bb",
  "bottari-melbourne",
  "heebi-carlton",
  "south-melbourne-market-oysters",
  "di-stasio-carlton",
  "smith-and-deli",
  "smith-st-bistrot",
  "bar-liberty",
  "industry-beans-fitzroy",
  "easeys-collingwood",
  "lankan-tucker",
  "entrecote-prahran",
  "laksa-king",
  "itera-brunswick",
  "nhu-lan-footscray",
  "collins-kitchen",
  "a-hereford-beefstouw",
  "bar-bambi",
  "street-taste-melbourne",
  "maison-bake-cbd",
  "myrtle-wine-bar",
  "claypots-barbarossa",
  "flappy-joes",
  "her-bar",
  "shanghai-street-cbd",
  "sweetie-and-moustache-dessert-lounge",
  "dainty-sichuan",
  "kudo-bakery-cbd",
  "dolly-melbourne",
  "no-biggie",
  "salted-egg-cbd",
  "disuko",
  "changgo-kbbq",
  "common-cuts",
  "ssam-kbbq-cbd",
  "mansae-kbbq",
  "cafe-victoria",
  "poodle-bar-bistro",
  "hareruya-pantry",
  "smithburg",
  "moon-mart",
  "seven-seeds-carlton",
  "kushiro-fitzroy",
  "doc-pizza-carlton",
  "hungs-bakery-richmond",
  "jimmy-watsons",
  "al-dente-enoteca",
  "udon-izakaya-tanukiya",
  "bistro-x-fitzroy",
  "shop-ramen-fitzroy",
  "hope-st-radio",
  "gogyo-fitzroy",
  "i-love-pho-richmond",
  "pacific-seafood-bbq-richmond",
  "ca-com-banh-mi",
  "florian-eatery",
  "yan-melbourne",
  "brooki-bakehouse-melb",
  "yugen-dining",
  "dutton-garage-cafe",
  "luckys-chapel-st",
  "hanoi-hannah-prahran",
  "wild-life-bakery",
  "luthers-scoops",
  "sabi-sounds",
  "olivine-wine-bar",
  "charlies-deli",
  "elios-place",
  "nomad-melbourne",
  "supernormal-melbourne",
  "gimlet-cavendish-house",
  "bar-jayda",
  "agathe-patisserie",
  "kantin-kita",
  "yappari-steak",
  "guljak-topokki-chicken",
  "kariton-sorbetes",
  "soaz-22",
  "taqueria-sin-nombre",
  "tipo-00",
  "kanom",
  "khao-soi",
  "cote-basque",
  "market-lane-cbd",
  "bakemono-bakers",
  "operator-diner",
  "patricia-coffee",
  "fuwa-kakigori",
  "karomi-cafe-baskerville-lane",
  "wooss-au-melbourne",
  "joomak",
  "higher-ground",
  "operator-25",
  "dong-bunbun",
  "cardigan-55",
  "from-here-by-mike",
  "mandina-kitchen",
  "uptown-jazz-cafe",
  "garfield-pizzeria",
  "sangaweech",
  "proud-mary",
  "the-real-greek-souvlaki-bar",
  "faradays-cage",
  "pony-white",
  "lune-fitzroy",
  "pinto-tiramisu",
  "macgregors-original",
  "sams-cali-cantina",
  "leonards-house-of-love",
  "firebird",
  "daphne",
  "times-new-roman",
  "windsor-wine-room",
  "yakamoz",
  "beautiful-jim-key-cafe",
  "juanita-peaches",
  "ophelia-westgarth",
  "bitey-kebab",
  "yang-thai",
  "bar-selecta-hawthorn",
  "gamsa-korean-bbq",
  "charcoal-grill-on-the-hill",
  "advieh-cafe",
  "cafe-ogawa",
  "lieu-prive",
  "mietta-by-rosemary",
  "saint-burgs-maribyrnong",
  "grounds-of-eden",
  "sushi-baby",
  "mckinly-eatery",
  "the-bing-box-nom-nom-desserts",
  "bill-and-ellies",
  "via-porta",
  "zamarut-afghan-restaurant",
  "arshee-fried-chicken",
  "seoul-bakery-boxhill",
  "alexs-fish-and-chips-and-take-away-food",
  "podian-bbq-house",
  "mgl-mongolian-restaurant",
  "pockets-tullamarine",
  "mr-robertson-cafe",
  "dutch-rules-distilling-co",
  "tungthit-sizzling-steak-springvale"
]);

export function getCanonicalVenueGeo(venueId: string): CanonicalVenueGeo | null {
  const entry = VENUE_GEO_INDEX[venueId];
  return entry ?? null;
}
