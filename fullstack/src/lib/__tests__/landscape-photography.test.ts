import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { expect, it } from "vitest";
import { approvedPhotography } from "../approved-photography";
import { loadAtlasData } from "../venues-data";

const credits = readFileSync("PHOTO-CREDITS.md", "utf8").split("\n## ");

it.each([
  ["sydney", "keg-and-brew-hotel", "Nick-D", "CC BY-SA 4.0"],
  ["sydney", "lord-wolseley-hotel", "Sardaka", "CC BY-SA 4.0"],
  ["melbourne", "brother-baba-budan", "avlxyz", "CC BY-SA 2.0"],
  ["melbourne", "pidapipo-degraves", "Philip Mallis", "CC BY-SA 2.0"],
  ["melbourne", "easeys-collingwood", "Marcnut1996", "CC BY-SA 4.0"],
  ["sydney", "the-lord-nelson", "sv1ambo", "CC BY 2.0"],
  ["sydney", "the-hero-of-waterloo", "sv1ambo", "CC BY 2.0"],
  ["sydney", "the-australian-the-rocks", "sv1ambo", "CC BY 2.0"],
  ["sydney", "the-dolphin-hotel", "Nick-D", "CC BY-SA 4.0"],
  ["sydney", "the-clock-hotel", "J Bar", "CC BY 2.5"]
] as const)("checks the landscape photo and credit for %s/%s", async (city, id, author, licence) => {
  const venue = loadAtlasData(city).venues.find(item => item.id === id)!;
  const photo = approvedPhotography(venue)!;
  expect(photo).toMatchObject({ author, licence });
  expect(approvedPhotography({ city: city === "sydney" ? "melbourne" : "sydney", id })).toBeUndefined();
  const bytes = readFileSync("public" + photo.url);
  expect(await sharp(bytes).metadata()).toMatchObject({ format: "jpeg", width: 960, height: 720 });
  const credit = credits.find(section => section.includes(photo.source));
  expect(credit).toContain(`by ${author},`);
  expect(credit).toContain(`[${licence}](${photo.licenceUrl})`);
  expect(credit).toContain(createHash("sha256").update(bytes).digest("hex").toUpperCase());
});

it.each([
  ["the-lord-nelson", "19 Kent St", "7889955274"],
  ["the-hero-of-waterloo", "81 Lower Fort St", "7875807460"],
  ["the-australian-the-rocks", "100 Cumberland St", "12865950154"]
])("ties the reviewed Flickr image to the street address for %s", (id, address, flickrId) => {
  const venue = loadAtlasData("sydney").venues.find(item => item.id === id)!;
  expect(venue.address).toContain(address);
  const photo = approvedPhotography(venue)!;
  expect(photo.file).toContain(`(${flickrId}).jpg`);
  const credit = credits.find(section => section.includes(photo.source));
  expect(credit).toContain(`https://www.flickr.com/photos/50415738@N04/${flickrId}/`);
  expect(credit).toContain(`(public${photo.url})`);
});
