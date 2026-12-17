// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { metadata } from "@/app/partners/page";
import PartnerImage, { size } from "@/app/partners/opengraph-image";
import sitemap from "@/app/sitemap";
import { buildCityPageMetadata } from "@/lib/page-metadata";

vi.mock("@/lib/agent-live", () => ({
  getLiveAtlasSnapshot: async () => ({ meetups: [] }),
  resolvePublicMeetupById: async () => null
}));
vi.mock("@/lib/public-list-resolver", () => ({ resolvePublicListForShare: async () => null }));
vi.mock("@/lib/venues-data", () => ({
  loadMultiCityAtlasData: () => ({ byCity: {
    sydney: { venues: [
      { id: "tea-house", name: "Tea House", neighborhood: "Surry Hills",
        cuisine: "Coffee & tea", category: "Cafe", handles: [], creators: [] },
      { id: "closed", name: "Closed", neighborhood: "Old Town", cuisine: "Thai",
        category: "Restaurant", business_status: "CLOSED_PERMANENTLY", handles: [], creators: [] }
    ] },
    melbourne: { venues: [
      { id: "cafe", name: "Sample", neighborhood: "Carlton", cuisine: "Coffee & tea", category: "Cafe" }
    ] }
  } })
}));

const melbourne = "https://wheresgood.food/melbourne";
const partners = "https://wheresgood.food/partners";

describe("Public dining previews", () => {
  const home = "https://wheresgood.food";
  const title = "wheresgood.food | Sydney · Open Right Now";

  it.each([
    ["venue", "tea-house", "tea-house", "Tea House (Surry Hills) | wheresgood.food"],
    ["area", " surry  hills ", "Surry Hills", "Open Near Surry Hills Right Now | wheresgood.food"],
    ["cuisine", "coffee & tea", "Coffee & tea", title]
  ])("shares only the resolved Sydney %s", async (key, input, value, expectedTitle) => {
    const page = await buildCityPageMetadata({ [key]: input, utm_source: "campaign" });
    const canonical = home + "/?" + key + "=" + encodeURIComponent(value);
    expect(page.alternates?.canonical).toBe(canonical);
    if (key !== "area") expect((await sitemap()).map(entry => entry.url)).toContain(canonical);
    expect(page.title).toBe(expectedTitle);
    expect(page.description).toContain(value === "tea-house" ? "Tea House" : value);
    expect(page.robots).toBeUndefined();
    const images = [{ url: "/api/og?" + new URLSearchParams({ [key]: value }) }];
    expect(page.openGraph).toMatchObject({ url: canonical, images });
    expect(page.twitter).toMatchObject({ images });
    expect(JSON.stringify(page)).not.toContain("campaign");
  });

  it("keeps the Sydney venue preview clean on a private link", async () => {
    const clean = await buildCityPageMetadata({ venue: "tea-house" });
    const mixed = await buildCityPageMetadata({
      venue: "tea-house", area: "Surry Hills", cuisine: "Cafe",
      lat: "-33.88", lng: "151.21", spots: "secret", host: "private"
    });
    expect(mixed).toEqual({ ...clean, robots: { index: false } });
  });

  it("excludes repeated values even when the first venue is public", async () => {
    const clean = await buildCityPageMetadata({ venue: "tea-house" });
    const page = await buildCityPageMetadata({ venue: ["tea-house", "private"] });
    expect(page).toEqual({ ...clean, robots: { index: false } });
  });

  it.each(["venue", "area", "cuisine", "creator", "tab", "city", "list", "table", "token", "utm_private"])(
    "does not index or echo unresolved %s values", async key => {
      const homePage = await buildCityPageMetadata({});
      expect(homePage.title).toBe(title);
      expect(homePage.alternates?.canonical).toBe(home);
      const page = await buildCityPageMetadata({ [key]: key === "venue" ? "closed" : "private" });
      expect(page).toEqual({ ...homePage, robots: { index: false } });
    }
  );

  it("shares the Sydney demo with a large local PNG", async () => {
    expect(metadata.title).toMatch(/Sydney.*12 or 30/);
    expect(metadata.alternates?.canonical).toBe(partners);
    const images = [{ url: partners + "/opengraph-image", ...size }];
    expect(metadata.openGraph).toMatchObject({ url: partners, images });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image", images });
    const png = new DataView(await PartnerImage().arrayBuffer());
    expect([png.getUint32(16), png.getUint32(20)]).toEqual([1200, 630]);
  });

  it("keeps the Melbourne readiness title and city preview even with a conflicting city", async () => {
    const page = await buildCityPageMetadata({ city: "sydney" }, "melbourne");
    expect(page.title).toMatch(/^Melbourne Live Food Atlas/);
    expect(page.alternates?.canonical).toBe(melbourne);
    const preview = { title: page.title, images: [{ url: "/api/og?city=melbourne" }] };
    expect(page.openGraph).toMatchObject({ ...preview, url: melbourne });
    expect(page.twitter).toMatchObject(preview);
    expect(JSON.stringify(page)).not.toMatch(/Sydney/i);
  });

  it("keeps private inputs out of previews and requests no indexing", async () => {
    const page = await buildCityPageMetadata({
      lat: "-37.8101", lng: "144.9612", list: "secret", table: "secret", spots: "secret"
    }, "melbourne");
    expect(page.robots).toMatchObject({ index: false });
    expect(JSON.stringify(page)).not.toMatch(/secret|37\.8101|144\.9612/);
  });

  it("uses canonical paths for public pages and Melbourne catalog links", async () => {
    const urls = (await sitemap()).map(entry => entry.url);
    for (const url of [partners, melbourne]) expect(urls.filter(u => u === url)).toHaveLength(1);
    expect(urls.join(" ")).not.toMatch(/melbourne\/\?|\/vote|\/insights|\/beta|[?&](list|lat|lng|spots)=/);
    for (const params of [{ venue: "cafe" }, { cuisine: "Coffee & tea" }]) {
      const page = await buildCityPageMetadata(params, "melbourne");
      expect(urls).toContain(page.alternates?.canonical);
      expect(page.openGraph?.url).toBe(page.alternates?.canonical);
      expect(page.title).toContain("Melbourne");
    }
  });
});
