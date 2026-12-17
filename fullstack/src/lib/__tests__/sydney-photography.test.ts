import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { approvedPhotography } from "../approved-photography";
import { loadAtlasData } from "../venues-data";

const venues = loadAtlasData("sydney").venues;
const credits = readFileSync("PHOTO-CREDITS.md", "utf8").split("\n## ");

it.each([
  ["chat-thai-haymarket", "Alpha", "CC BY-SA 2.0"],
  ["the-glenmore", "Ymblanter", "CC BY-SA 4.0"],
  ["opera-bar", "Chris.sherlock2", "CC BY-SA 4.0"],
  ["harrys-cafe-de-wheels", "AussieBruce", "Public domain"]
])("matches the Sydney venue, credit and reviewed bytes for %s", (id, author, licence) => {
  const photo = approvedPhotography(venues.find(venue => venue.id === id)!)!;
  expect(photo).toMatchObject({ author, licence });
  expect(approvedPhotography({ city: "melbourne", id })).toBeUndefined();
  const section = credits.find(entry => entry.includes(photo.source))!;
  expect(section).toContain(`by ${author},`);
  expect(section).toContain(`[${licence}](${photo.licenceUrl})`);
  expect(section).toContain(`(public${photo.url})`);
  const bytes = readFileSync("public" + photo.url);
  expect(section).toContain(createHash("sha256").update(bytes).digest("hex").toUpperCase());
});
