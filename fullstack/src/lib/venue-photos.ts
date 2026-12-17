import { sydneyPhotos } from "./sydney-photos";
import { melbournePhotos } from "./melbourne-photos";
import { additionalPhotos as moreSydney } from "./sydney-additional";
import { additionalPhotos as moreMelbourne } from "./melbourne-additional";

export type VenuePhoto = {
  kind: "food" | "menu";
  url: string;
  alt: string;
  source: string;
  credit: string;
  checked: string;
};

const galleries = {
  sydney: { ...moreSydney, ...sydneyPhotos },
  melbourne: { ...moreMelbourne, ...melbournePhotos },
};

export function venuePhotos(venue: {id: string; city?: string}): readonly VenuePhoto[] {
  const photos = venue.city === "melbourne" ? galleries.melbourne : galleries.sydney;
  return Object.hasOwn(photos, venue.id) ? photos[venue.id] : [];
}
