import { expect, it } from "vitest";
import { interpretDinner, suggestDinner } from "../dinner-request";
import { loadAtlasData } from "../venues-data";

it("interprets a client dinner in the local calendar, including the year boundary", () => {
  const result = interpretDinner("Quiet Italian for six executives within a 10-minute walk of Martin Place under $150 each tomorrow at 7pm", "sydney", new Date("2026-12-30T17:00:00Z"));
  expect(result).toMatchObject({ guests: 6, quiet: true, cuisine: "italian", walk: true,
    max: 150, strict: true, date: "2027-01-01", time: "19:00", office: { city: "sydney" } });
});

it("rejects unsupported landmarks, ambiguous budgets and unsupported group sizes", () => {
  for (const request of ["Dinner for 15", "Dinner for six $100 total", "Dinner for six near Docklands",
    "Dinner for six near Martin Place", "Dinner for six within 20 minutes of Town Hall"]) {
    expect(() => interpretDinner(request, "melbourne")).toThrow();
  }
});

it("keeps strict price ceilings and does not fill an empty result with unrelated venues", () => {
  const venues = loadAtlasData("sydney").venues;
  const result = suggestDinner("Dinner for six under $150 each", "sydney", venues).selected;
  expect(result).toHaveLength(3);
  for (const item of result) {
    expect(item.price).toBeLessThan(150);
    expect(item.source).toMatch(/^https:/);
    expect(item.status).toBe("Unconfirmed");
  }
  expect(suggestDinner("Italian for 6 under $1", "sydney", venues).selected).toHaveLength(0);
  const italian = suggestDinner("Italian for six under $150", "sydney", venues).selected.map(v => v.id);
  expect(italian).not.toContain("restaurant-hubert");
  expect(italian).toContain("bottega-coco");
});
