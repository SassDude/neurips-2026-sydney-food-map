import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

describe("static index.html file:// opaque-origin resilience", () => {
  it("boots cleanly and runs Table Drops + Profile Socials when localStorage throws SecurityError and maplibregl is missing", () => {
    const htmlPath = path.resolve(process.cwd(), "..", "index.html");
    const html = fs.readFileSync(htmlPath, "utf8");
    const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g));
    expect(scripts.length).toBeGreaterThanOrEqual(1);
    const inlineCode = scripts[scripts.length - 1][1];

    const dom = new JSDOM(html, {
      url: "file:///C:/Users/demo/neurips-food-map/index.html",
      runScripts: "outside-only",
      pretendToBeVisual: true
    });

    const { window } = dom;
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException(
          "Failed to read the 'localStorage' property from 'Window': Access is denied for this document.",
          "SecurityError"
        );
      }
    });

    window.eval(inlineCode);
    const doc = window.document;

    expect(Number(doc.getElementById("cntTimeline")?.textContent)).toBeGreaterThan(100);
    expect(doc.getElementById("vectorMap")?.textContent).toMatch(/require network|unavailable/i);

    (doc.querySelector('[data-tab="social"]') as HTMLElement).click();
    (doc.querySelector('[data-sub="match"]') as HTMLElement).click();
    (doc.getElementById("toggleLabBtn") as HTMLElement).click();

    const scenarioBtns = doc.querySelectorAll("#labScenarioGrid [data-lab-scenario]");
    expect(scenarioBtns.length).toBe(5);
    (scenarioBtns[0] as HTMLElement).click();

    const matchedHtml = doc.getElementById("matchedTablesList")?.textContent || "";
    expect(matchedHtml).toContain("Shared Wishlist:");
    expect(matchedHtml).toContain("Chat Thai Haymarket");

    (doc.querySelector("[data-tm-confirm-all]") as HTMLElement).click();
    expect(doc.getElementById("matchedTablesList")?.textContent).toContain(
      "Secret Table Revealed"
    );

    (doc.getElementById("openAccountBtn") as HTMLElement).click();
    (doc.getElementById("profName") as HTMLInputElement).value = "Alice";
    (doc.getElementById("profTrack") as HTMLSelectElement).value = "RL & Agents";
    doc
      .getElementById("profileForm")
      ?.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    expect(doc.getElementById("profPreview")?.textContent).toContain("RL & Agents");

    dom.window.close();
  });
});
