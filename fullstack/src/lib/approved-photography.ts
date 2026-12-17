import type { Venue } from "./types";

// Only reviewed local files. See PHOTO-CREDITS.md for provenance and scope.
const photographs = new Map([
  ["sydney:keg-and-brew-hotel", {
    file: "Keg_&_Brew_Hotel_in_Surry_Hills_April_2026.jpg",
    year: 2026,
    caption: "Keg & Brew Hotel entrance on Foveaux Street in Surry Hills",
    author: "Nick-D",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
  }],
  ["sydney:lord-wolseley-hotel", {
    file: "Lord_Wolseley_Hotel_002a.jpg",
    year: 2020,
    caption: "Trees shading the Lord Wolseley Hotel in Ultimo in 2020",
    author: "Sardaka",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
  }],
  ["melbourne:brother-baba-budan", {
    file: "Soymilk_coffee_art_flickr_user_avlxyz.jpg",
    year: 2009,
    caption: "Rosetta on a soy latte at Brother Baba Budan in 2009",
    author: "avlxyz",
    licence: "CC BY-SA 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0/"
  }],
  ["melbourne:pidapipo-degraves", {
    file: "Degraves_Street,_Melbourne,_February_2022.jpg",
    year: 2022,
    caption: "Pidapipó’s red neon gelateria sign at 8 Degraves Street in Melbourne",
    author: "Philip Mallis",
    licence: "CC BY-SA 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0/"
  }],
  ["melbourne:easeys-collingwood", {
    file: "Hitachi_trains_Easey's_rooftop_Collingwood_February_2024.jpg",
    year: 2024,
    caption: "Preserved Hitachi train carriages on the roof of Easey's in Collingwood",
    author: "Marcnut1996",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
  }],
  ["sydney:the-lord-nelson", {
    file: "Lord_Nelson_Hotel_&_Brewery_-_Miller's_Point,_Sydney,_NSW_(7889955274).jpg",
    year: 2012,
    caption: "The Lord Nelson Brewery Hotel's sandstone frontage at Kent Street and Argyle Place in 2012",
    author: "sv1ambo",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0/"
  }],
  ["sydney:the-hero-of-waterloo", {
    file: "Hero_of_Waterloo_Hotel_-_Miller's_Point,_Sydney,_NSW_(7875807460).jpg",
    year: 2012,
    caption: "Timber bar, stools and stone fireplace inside the Hero of Waterloo in Millers Point in 2012",
    author: "sv1ambo",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0/"
  }],
  ["sydney:the-australian-the-rocks", {
    file: "Australian_Hotel_-_The_Rocks_NSW_(12865950154).jpg",
    year: 2014,
    caption: "Outdoor tables below the Australian Hotel sign on Cumberland Street in The Rocks in 2014",
    author: "sv1ambo",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0/"
  }],
  ["sydney:the-dolphin-hotel", {
    file: "The_Dolphin_Hotel_Surry_Hills_May_2026.jpg",
    year: 2026,
    caption: "The Dolphin Hotel's brick facade and outdoor tables on Crown Street in Surry Hills",
    author: "Nick-D",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
  }],
  ["sydney:the-clock-hotel", {
    file: "Surry_Hills_The_Clock.JPG",
    year: 2007,
    caption: "The Clock Hotel's wraparound balcony and clock tower in Surry Hills in 2007",
    author: "J Bar",
    licence: "CC BY 2.5",
    licenceUrl: "https://creativecommons.org/licenses/by/2.5/"
  }],
  ["sydney:chat-thai-haymarket", {
    file: "Thawt_Mun_Pla_Thai_redfish_cakes_-_Chat_Thai,_Haymarket.jpg",
    year: 2009,
    caption: "Thai redfish cakes at Chat Thai on Campbell Street in Haymarket in 2009",
    author: "Alpha",
    licence: "CC BY-SA 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0/"
  }],
  ["sydney:the-glenmore", {
    file: "Sydney_The_Rocks_Glenmore_Hotel_seen_from_the_west.jpg",
    year: 2024,
    caption: "The Glenmore Hotel's brick frontage and outdoor tables in The Rocks",
    author: "Ymblanter",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
  }],
  ["sydney:opera-bar", {
    file: "Opera_Bar_01.jpg",
    year: 2023,
    caption: "Bar counter and seating at Opera Bar on the Sydney Opera House Lower Concourse",
    author: "Chris.sherlock2",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
  }],
  ["sydney:harrys-cafe-de-wheels", {
    file: "Harrys_cafe_de_wheels_sideview.jpg",
    year: 2006,
    caption: "Harry's Cafe de Wheels kiosk in Woolloomooloo in 2006",
    author: "AussieBruce",
    licence: "Public domain",
    licenceUrl: "https://commons.wikimedia.org/wiki/File:Harrys_cafe_de_wheels_sideview.jpg#Licensing"
  }],
  ["melbourne:caretakers-cottage", {
    file: "Wesley_Church_Melbourne_caretakers_house.jpg",
    year: 2024,
    caption: "Brick entrance and outdoor tables at Caretaker's Cottage in Wesley Place",
    author: "Rohanstorey",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0/"
  }],
  ["melbourne:good-measure", {
    file: "Good_Measure_interior.png",
    year: 2026,
    caption: "Customers at the counter inside Good Measure in Carlton",
    author: "Whonting",
    licence: "CC0 1.0",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/"
  }],
  ["melbourne:flower-drum", {
    file: "Flower_Drum_Melbourne.jpg",
    year: 2025,
    caption: "Flower Drum's red sign and entrance on Market Lane in Melbourne",
    author: "Orangesclub",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
  }],
  ["melbourne:pellegrinis-espresso", {
    file: "Pellegrinis_at_dusk_December_2012.jpg",
    year: 2012,
    caption: "Pellegrini's Espresso Bar on Bourke Street at dusk in 2012",
    author: "Nick-D",
    licence: "CC BY-SA 3.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/"
  }],
  ["sydney:sydney-fish-market", {
    file: "View_from_northern_entrance_of_Sydney_Fish_Market.jpg",
    year: 2026,
    caption: "Outdoor seating at Sydney Fish Market overlooking Anzac Bridge",
    author: "Riedsa",
    licence: "CC0 1.0",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/"
  }],
  ["melbourne:lune-fitzroy", {
    file: "LuneCruffinBox.jpg",
    year: 2015,
    caption: "Lune Croissanterie cruffins photographed in 2015",
    author: "Badbobbyreid",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
  }]
]);

export function approvedPhotography(venue: Pick<Venue, "city" | "id">) {
  const photo = photographs.get(`${venue.city}:${venue.id}`);
  if (!photo) return;
  return {
    ...photo,
    url: "/photography/" + photo.file,
    source: "https://commons.wikimedia.org/wiki/File:" + photo.file
  };
}

// These hqdefault frames have portrait footage between mirrored/dimmed side panels.
// Some use ordinary watch URLs, so isShort alone misses them.
const portraitFrames = new Set([
  "y-ID6xksCno", "MbqEM6QgpGQ", "LcPJYEEEaZE", "4MyUcALwFwg", "_P-hUFdv_Ow"
]);

export function videoPreview(venue: Pick<Venue, "youtube_videos">, url?: string) {
  const id = url?.match(/^https:\/\/i\.ytimg\.com\/vi\/([\w-]{11})\/hqdefault\.jpg$/)?.[1];
  if (!id) return;
  const video = venue.youtube_videos.find(item => item.videoId === id);
  return {
    source: "https://www.youtube.com/watch?v=" + id,
    portrait: portraitFrames.has(id) || video?.isShort === true
  };
}
