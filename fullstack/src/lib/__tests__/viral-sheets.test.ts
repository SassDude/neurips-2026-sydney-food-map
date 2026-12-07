import { describe, expect, it } from "vitest";
import { loadAtlasData } from "@/lib/venues-data";
import {
  VIRAL_SHEET_PRESETS,
  buildCustomViralSheet,
  buildViralSheet,
  buildViralTweetCopy,
  parseViralPresetParam,
  sanitizeSheetQueryParams
} from "@/lib/viral-sheets";

const sydneyBundle = loadAtlasData("sydney");
const melbourneBundle = loadAtlasData("melbourne");

describe("viral-sheets engine", () => {
  it("builds all 5 Sydney presets with 10-12 unique rows and valid metadata", () => {
    for (const preset of VIRAL_SHEET_PRESETS) {
      const sheet = buildViralSheet(preset.id, sydneyBundle);
      expect(sheet.id).toBe(preset.id);
      expect(sheet.city).toBe("sydney");
      expect(sheet.groups.length).toBeGreaterThanOrEqual(3);
      expect(sheet.rowCount).toBeGreaterThanOrEqual(10);
      expect(sheet.rowCount).toBeLessThanOrEqual(12);
      expect(sheet.footerCta.endsWith("→")).toBe(true);
      expect(sheet.titleAccent.length).toBeGreaterThan(2);

      const allRowIds = sheet.groups.flatMap((g) => g.rows.map((r) => r.id));
      expect(new Set(allRowIds).size).toBe(allRowIds.length);
      for (const group of sheet.groups) {
        expect(group.rows.length).toBeGreaterThan(0);
        for (const row of group.rows) {
          expect(row.title.length).toBeGreaterThan(0);
          expect(row.subtitle.length).toBeGreaterThan(0);
          expect(row.rightStat.length).toBeGreaterThan(0);
          expect(row.badge.text.length).toBeGreaterThan(0);
          expect(row.badge.bg).toMatch(/^#/);
        }
      }
    }
  });

  it("builds Melbourne presets cleanly and falls back gracefully for Sydney-only events", () => {
    for (const preset of VIRAL_SHEET_PRESETS.filter((p) => !p.sydneyOnly)) {
      const sheet = buildViralSheet(preset.id, melbourneBundle);
      expect(sheet.city).toBe("melbourne");
      expect(sheet.groups.length).toBeGreaterThanOrEqual(2);
      expect(sheet.rowCount).toBeGreaterThanOrEqual(8);
    }

    const fallback = buildViralSheet("events", melbourneBundle);
    expect(fallback.city).toBe("melbourne");
    expect(fallback.id).toBe("most-cited");
    expect(fallback.rowCount).toBeGreaterThan(0);
  });

  it("filters custom sheets accurately, enforces 12-row cap, and strips HTML/control chars", () => {
    const custom = buildCustomViralSheet(sydneyBundle, {
      category: "Coffee & Cafes",
      maxWalkMin: 15,
      titlePrefix: "Top\n<script>",
      titleAccent: "Espresso\t<b>",
      titleSuffix: "Runs",
      titleLine2: "Near\rICC"
    });
    expect(custom.id).toBe("custom");
    expect(custom.motif).toBe("coffee");
    expect(custom.rowCount).toBeGreaterThan(0);
    expect(custom.rowCount).toBeLessThanOrEqual(12);
    expect(custom.titlePrefix).not.toMatch(/[<>]/);
    expect(custom.titleAccent).not.toMatch(/[<>]/);
    expect(custom.titleLine2).not.toMatch(/[\r\n]/);

    const dealSheet = buildCustomViralSheet(sydneyBundle, {
      dealsOnly: true,
      maxWalkMin: 20
    });
    expect(dealSheet.motif).toBe("deals");
    expect(dealSheet.rowCount).toBeGreaterThan(0);
    for (const grp of dealSheet.groups) {
      for (const row of grp.rows) {
        expect(row.rightStat).toMatch(/50%|40%|EatClub/);
      }
    }

    const lateSheet = buildCustomViralSheet(sydneyBundle, {
      lateOnly: true
    });
    expect(lateSheet.motif).toBe("late-night");
    expect(lateSheet.rowCount).toBeGreaterThan(0);

    const explicit = buildCustomViralSheet(sydneyBundle, {
      venueIds: ["single-o", "edition-roasters", "reuben-hills"]
    });
    expect(explicit.rowCount).toBe(3);
  });

  it("parses and sanitizes sheet query parameters safely", () => {
    expect(parseViralPresetParam("COFFEE")).toBe("coffee");
    expect(parseViralPresetParam("unknown-preset")).toBe("most-cited");

    const parsed = sanitizeSheetQueryParams(
      new URLSearchParams(
        "preset=custom&category=Coffee+%26+Cafes&area=CBD&maxWalk=15&deals=1&late=true&ids=single-o,reuben-hills&titleAccent=%3Cb%3EFood%3C/b%3E"
      )
    );
    expect(parsed.preset).toBe("custom");
    expect(parsed.customFilters.category).toBe("Coffee & Cafes");
    expect(parsed.customFilters.neighborhood).toBe("CBD");
    expect(parsed.customFilters.maxWalkMin).toBe(15);
    expect(parsed.customFilters.dealsOnly).toBe(true);
    expect(parsed.customFilters.lateOnly).toBe(true);
    expect(parsed.customFilters.venueIds).toEqual(["single-o", "reuben-hills"]);
    expect(parsed.customFilters.titleAccent).not.toContain("<");
  });

  it("generates link-free main X post and self-reply containing share URL", () => {
    for (const preset of VIRAL_SHEET_PRESETS) {
      const sheet = buildViralSheet(preset.id, sydneyBundle);
      const url = `https://wheresgood.food/sheets?preset=${preset.id}`;
      const copy = buildViralTweetCopy(sheet, url);
      expect(copy.mainPost.length).toBeGreaterThan(30);
      expect(copy.mainPost).not.toContain("https://");
      expect(copy.selfReply).toContain(url);
      expect(copy.altHook.length).toBeGreaterThan(30);
    }
  });
});
