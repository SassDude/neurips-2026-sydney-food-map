// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import GuidePage, { generateMetadata, generateStaticParams } from "@/app/guide/[city]/[kind]/[slug]/page";
import sitemap from "@/app/sitemap";
import { loadMultiCityAtlasData } from "@/lib/venues-data";

vi.mock("@/lib/agent-live", () => ({ getLiveAtlasSnapshot: async () => ({ meetups: [] }) }));

function props(path: string) {
  const [, , city, kind, slug] = path.split("/");
  return { params: Promise.resolve({ city, kind, slug: decodeURIComponent(slug) }) };
}

it("keeps encoded venue names canonical on the first static request", async () => {
  const slug = encodeURIComponent("porteño");
  const meta = await generateMetadata({ params: Promise.resolve({ city: "sydney", kind: "venue", slug }) });
  expect(meta.alternates?.canonical).toBe("https://wheresgood.food/guide/sydney/venue/" + slug);
});

it("generates guides on demand and lists each eligible venue once", async () => {
  expect(generateStaticParams()).toEqual([]);
  const urls = (await sitemap()).map(e => e.url).filter(url => url.includes("/guide/"));
  expect(new Set(urls).size).toBe(urls.length);
  const expected = loadMultiCityAtlasData().allVenues
    .filter(v => !["hq", "precinct"].includes(v.tier) && !v.business_status?.startsWith("CLOSED"))
    .map(v => `https://wheresgood.food/guide/${v.city}/venue/${encodeURIComponent(v.id)}`);
  expect(urls.filter(url => url.includes("/venue/")).sort()).toEqual(expected.sort());
  for (const url of urls) {
    const metadata = await generateMetadata(props(new URL(url).pathname));
    expect(metadata.alternates?.canonical).toBe(url);
    expect(metadata.openGraph?.url).toBe(url);
    expect(metadata.description).toBeTruthy();
  }
});

it.each(["sydney", "melbourne"])("links substantive %s collections and venue details both ways", async city => {
  const paths = (await sitemap()).map(e => new URL(e.url).pathname);
  for (const kind of ["suburb", "cuisine", "occasion"]) {
    const path = paths.find(p => p.startsWith(`/guide/${city}/${kind}/`))!;
    const html = renderToStaticMarkup(await GuidePage(props(path)));
    const links = [...html.matchAll(/href="(\/guide\/[^"]+\/venue\/[^"]+)"/g)];
    expect(links.length).toBeGreaterThanOrEqual(3);
    const detail = renderToStaticMarkup(await GuidePage(props(links[0][1])));
    expect(detail).toContain(`href="${path}"`);
    expect(detail).toContain('"@type":"FoodEstablishment"');
    expect(detail).toContain(city === "sydney" ? 'href="/?venue=' : 'href="/melbourne?venue=');
  }
});

it.each(["sydney/venue/icc-sydney", "unknown/venue/single-o", "melbourne/cuisine/missing"])(
  "returns 404 for %s", async path => {
    await expect(GuidePage(props("/guide/" + path))).rejects.toThrow(/404|NOT_FOUND/);
  }
);
