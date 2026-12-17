import type { Venue } from "./types";

interface PrivateRoom {
  minGuests?: number;
  image: string;
  description: string;
  url: string;
  checked: string;
}

const rooms = new Map<string, PrivateRoom>([
  ["sydney:the-gidley", {
    image: "https://www.liquidandlarder.com.au/wp-content/uploads/2023/08/The-Gidley-Norfolk-Room-1024x278.jpg",
    description: "Norfolk Room · up to 20 guests",
    url: "https://www.liquidandlarder.com.au/venues/the-gidley/the-norfolk-room/",
    checked: "2026-12-12"
  }],
  ["sydney:restaurant-hubert", {
    image: "https://swillhouse.com/wp-content/uploads/2023/06/beatrix-dining-room-2000x.jpg",
    description: "Beatrix Dining Room · private hire",
    url: "https://swillhouse.com/private-hire-place/restaurant-hubert-beatrix-dining-room/",
    checked: "2026-12-12"
  }],
  ["melbourne:cumulus-inc", {
    image: "https://images.squarespace-cdn.com/content/v1/5ea8e1f8abe1676d79f292ab/29db47d5-2fd5-4b51-a6c0-34e332e810ad/Arc+One+HR+18.jpg?format=750w",
    description: "Private dining room · 20 seated",
    url: "https://www.cumulusinc.com.au/privatedining",
    checked: "2026-12-12"
  }],
  ["melbourne:flower-drum", {
    minGuests: 10,
    image: "https://flowerdrum.melbourne/wp-content/uploads/2015/08/Private-Room-21.jpg",
    description: "Private dining · 10–40 guests · minimum spend",
    url: "https://flowerdrum.melbourne/private-dining/",
    checked: "2026-12-12"
  }],
  ["melbourne:supernormal-melbourne", {
    image: "https://images.squarespace-cdn.com/content/v1/5bf37e5155b02cb97822a273/1739252007344-B04QEBBT52R9EE312E7R/SNOCT_lr+27_ZS+edit.jpg?format=750w",
    description: "Private dining room · 40 seated",
    url: "https://supernormal.net.au/events",
    checked: "2026-12-12"
  }]
]);

export function privateRoomFor(venue: Pick<Venue, "city" | "id">) {
  return rooms.get(`${venue.city}:${venue.id}`);
}
