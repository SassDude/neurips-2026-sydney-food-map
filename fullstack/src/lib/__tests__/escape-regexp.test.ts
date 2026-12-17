import { describe, expect, it } from "vitest";
import { escapeRegExp } from "../escape-regexp";
import { matchVenuesFromShare } from "../venue-match";

describe("escapeRegExp", () => {
  it("matches each operator literally, including a trailing backslash", () => {
    for (const char of ".*+?^$(){}|[]\\") {
      const pattern = new RegExp("^" + escapeRegExp(char) + "$", "u");
      expect(pattern.test(char)).toBe(true);
      expect(pattern.test("x")).toBe(false);
    }
  });

  it("preserves empty text and ordinary venue punctuation", () => {
    expect(escapeRegExp("")).toBe("");
    expect(escapeRegExp("Café-bar / 茶 & Co")).toBe("Café-bar / 茶 & Co");
  });

  it("only matches a dotted handle with literal dots and intact boundaries", () => {
    const venues = [{
      id: "1", name: "Orchard", neighborhood: "CBD", cuisine: "Cafe",
      tier: "standard", instagram_handle: "sip.eat", lat: 0, lng: 0
    }];
    const match = (text: string) => matchVenuesFromShare({ venues, text }).matchedVenue;
    expect(match("Try @Sip.Eat!")).toMatchObject({ id: "1", score: 95 });
    expect(match("Try @sipXeat!")).toBeUndefined();
    expect(match("Try @sip.eat.more!")).toBeUndefined();
  });
});
