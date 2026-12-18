import { describe, expect, it } from "vitest";
import { consensus, rising, sourceKey } from "../../../convex/reviewSignals";

const day = 86400000;
const now = 20 * day;
const row = { venueId: "cafe", author: "Pat", dishes: ["Laksa"], sponsored: false, publishedMs: now, url: "https://example.org" };

describe("approved review signals", () => {
  it("counts authors once across reposts and skips promotion", () => {
    const rows = [row, {...row, author:"@pat", dishes:["laksa"]}, {...row, author:"Lee", sponsored:true}];
    expect(consensus(rows)).toEqual([{name:"Laksa", count:1}]);
    expect(rising(rows, now)).toEqual([]);
  });
  it("compares adjacent weeks using publication dates", () => {
    const rows = [row, {...row, author:"Lee"}, {...row, publishedMs:now-7*day},
      {...row, author:"Old", publishedMs:0}, {...row, author:"future", publishedMs:now+day}];
    expect(rising(rows, now)).toMatchObject([{count:2, score:1}]);
  });
  it("deduplicates social aliases and rejects unsafe URLs", () => {
    expect(sourceKey("https://youtu.be/abcdefghijk")).toBe(sourceKey("https://www.youtube.com/watch?v=abcdefghijk"));
    expect(sourceKey("https://instagram.com/p/abcd123/?ref=abc")).toBe("instagram:abcd123");
    expect(() => sourceKey("javascript:alert(1)")).toThrow();
  });
});
