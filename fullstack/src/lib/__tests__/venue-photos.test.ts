import { expect, it } from "vitest";
import { loadAtlasData } from "../venues-data";
import { venuePhotos } from "../venue-photos";
import { sydneyPhotos } from "../sydney-photos";
import { melbournePhotos } from "../melbourne-photos";
import { validMenuDay } from "../venue-menus";
import { additionalPhotos as moreSydney } from "../sydney-additional";
import { additionalPhotos as moreMelbourne } from "../melbourne-additional";

for (const [city, original, additions] of [["sydney", sydneyPhotos, moreSydney], ["melbourne", melbournePhotos, moreMelbourne]] as const) {
  const catalogue = { ...original, ...additions };
  it(city + " links attributed food and menu media to existing branches", () => {
    const branches = new Set(loadAtlasData(city).venues.map(venue => venue.id));
    for (const [id, photos] of Object.entries(catalogue)) {
      expect(branches.has(id), id).toBe(true);
      expect(venuePhotos({city,id})).toEqual(photos);
      expect(photos.length).toBeGreaterThan(0);
      expect(photos.every(p => ["food", "menu"].includes(p.kind))).toBe(true);
      if (Object.hasOwn(original, id)) {
        expect(photos.some(p => p.kind === "food")).toBe(true);
        expect(Object.hasOwn(additions, id)).toBe(false);
        expect(photos.some(p => p.kind === "menu")).toBe(true);
      }
      expect(new Set(photos.map(p => p.url)).size).toBe(photos.length);
      for (const photo of photos) {
        expect(validMenuDay(photo.checked)).toBe(true);
        expect(photo.credit.trim()).toBeTruthy();
        expect(photo.alt.trim()).toBeTruthy();
        for (const url of [photo.url, photo.source]) expect(new URL(url).protocol).toBe("https:");
      }
    }
  });
}
