import { describe, expect, it } from "vitest";
import { dishList, readQueue } from "./queue";

const entry = {
  url: "https://www.instagram.com/reel/abcdef/",
  publishedAt: "2026-12-01T00:00:00Z",
  extraction: {
    dishes: ["udon", "soba"],
    recommendedDishes: ["soba"],
    venueHints: ["Noodle House"]
  },
  internal: "not uploaded"
};

describe("review staging imports", () => {
  it("accepts keyed and array exports, preserving only allowed fields", () => {
    const result = readQueue(JSON.stringify([entry]));
    expect(result).toEqual(readQueue(JSON.stringify({ source: entry })));
    expect(result[0]).toMatchObject({ ...entry.extraction, publishedAt: entry.publishedAt });
    expect(result[0]).not.toHaveProperty("internal");
    expect(result[0]).not.toHaveProperty("extraction");
  });

  it("requires an explicit recommendation", () => {
    const [row] = readQueue(JSON.stringify([{ url: entry.url, dishes: ["udon"] }]));
    expect(row.recommendedDishes).toEqual([]);
  });

  it("checks all rows before the first batch can be sent", () => {
    const rows = [...Array(25).fill(entry), { url: "javascript:alert(1)" }];
    expect(() => readQueue(JSON.stringify(rows))).toThrow();
    expect(() => readQueue(JSON.stringify([{ ...entry, author: "x".repeat(161) }]))).toThrow();
  });

  it("keeps distinct dish names for publication", () => {
    expect(dishList("udon, udon，拉面\nsoba,")).toEqual(["udon", "拉面", "soba"]);
  });
});
