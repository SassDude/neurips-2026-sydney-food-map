import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { approvedPhotography } from "../approved-photography";
import { loadAtlasData } from "../venues-data";

const credits = readFileSync("PHOTO-CREDITS.md", "utf8").split("\n## ");
const venues = loadAtlasData("melbourne").venues;

it.each(["caretakers-cottage", "good-measure", "flower-drum", "pellegrinis-espresso"])(
  "matches the local photograph and its published credit for %s", id => {
    const venue = venues.find(item => item.id === id)!;
    const photo = approvedPhotography(venue)!;
    const entry = credits.find(section => section.includes(photo.source))!;
    const bytes = readFileSync("public" + photo.url);
    expect(entry).toContain(createHash("sha256").update(bytes).digest("hex").toUpperCase());
    expect(entry).toContain(photo.author);
    expect(entry).toContain(`[${photo.licence}](${photo.licenceUrl})`);
    expect(approvedPhotography({ city: "sydney", id })).toBeUndefined();
  }
);
