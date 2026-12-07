import { afterEach, describe, expect, it } from "vitest";
import { classifyLocationCoverage, resolveAreaRequestTarget } from "@/lib/location";
import {
  applyThemeToDocument,
  getToggledThemePreference,
  parseThemePreference,
  resolveTheme
} from "@/lib/theme";
import { loadMultiCityAtlasData } from "@/lib/venues-data";

const DATASETS_BY_CITY = loadMultiCityAtlasData().byCity;

describe("theme helpers & DOM application", () => {
  afterEach(() => {
    document.documentElement.classList.remove("dark");
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.themePref;
    document.documentElement.style.colorScheme = "";
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  });

  it("parses, resolves, and toggles theme preferences accurately", () => {
    expect(parseThemePreference("dark")).toBe("dark");
    expect(parseThemePreference("light")).toBe("light");
    expect(parseThemePreference("system")).toBe("system");
    expect(parseThemePreference("invalid")).toBe("system");
    expect(parseThemePreference(null)).toBe("system");

    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");

    expect(getToggledThemePreference("dark")).toBe("light");
    expect(getToggledThemePreference("light")).toBe("dark");
  });

  it("updates documentElement class, data attributes, colorScheme, and theme-color meta tag", () => {
    applyThemeToDocument("dark", "system");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.themePref).toBe("system");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(
      document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")
    ).toBe("#0C110E");

    applyThemeToDocument("light", "light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.themePref).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(
      document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")
    ).toBe("#EFF3F0");
  });
});

describe("location coverage classification & expansion targets", () => {
  it("detects covered Sydney CBD & Melbourne Fitzroy coordinates", () => {
    const sydneyCov = classifyLocationCoverage(-33.8752, 151.1997, DATASETS_BY_CITY);
    expect(sydneyCov.status).toBe("covered");
    expect(sydneyCov.matchedLiveCity).toBe("sydney");
    expect(sydneyCov.countWithin5Km).toBeGreaterThan(20);

    const melbourneCov = classifyLocationCoverage(-37.8005, 144.9785, DATASETS_BY_CITY);
    expect(melbourneCov.status).toBe("covered");
    expect(melbourneCov.matchedLiveCity).toBe("melbourne");
    expect(melbourneCov.countWithin5Km).toBeGreaterThan(10);
  });

  it("detects metro_edge in outer Sydney and uncovered cities in Perth/Brisbane", () => {
    const cronullaEdge = classifyLocationCoverage(-34.057, 151.152, DATASETS_BY_CITY);
    expect(cronullaEdge.status).toBe("metro_edge");
    expect(cronullaEdge.matchedLiveCity).toBe("sydney");
    expect(cronullaEdge.countWithin5Km).toBe(0);

    const perthCov = classifyLocationCoverage(-31.9505, 115.8605, DATASETS_BY_CITY);
    expect(perthCov.status).toBe("uncovered");
    expect(perthCov.matchedLiveCity).toBeNull();
    expect(perthCov.matchedExpansionSlug).toBe("perth");

    const brisbaneCov = classifyLocationCoverage(-27.4698, 153.0251, DATASETS_BY_CITY);
    expect(brisbaneCov.status).toBe("uncovered");
    expect(brisbaneCov.matchedExpansionSlug).toBe("brisbane");
  });

  it("resolves known city requests and custom suburbs to valid expansion slugs", () => {
    expect(resolveAreaRequestTarget("Fremantle")).toEqual({
      citySlug: "perth",
      displayLabel: "Fremantle"
    });
    expect(resolveAreaRequestTarget("Parramatta")).toEqual({
      citySlug: "suburb-request",
      displayLabel: "Parramatta"
    });
    expect(resolveAreaRequestTarget("Gold Coast")).toEqual({
      citySlug: "gold-coast",
      displayLabel: "Gold Coast"
    });
  });
});
