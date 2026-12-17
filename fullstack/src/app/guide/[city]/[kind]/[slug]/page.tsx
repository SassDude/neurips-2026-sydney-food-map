import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CITY_CONFIGS } from "@/lib/cities";
import { loadMultiCityAtlasData } from "@/lib/venues-data";
import { guideCatalog, venuePath } from "../../../catalog";

type Props = { params: Promise<{ city: string; kind: string; slug: string }> };

// Generate and cache only requested pages from the bundled catalog.
export function generateStaticParams() {
  return [];
}

async function resolveGuide({ params }: Props) {
  const { city, kind, slug } = await params;
  if (city !== "sydney" && city !== "melbourne") notFound();
  const name = CITY_CONFIGS[city].name;
  const { dining, collections } = guideCatalog(city, loadMultiCityAtlasData().byCity[city].venues);
  // On-demand static generation can supply the encoded segment on a cache miss.
  const venue = kind === "venue" ? dining.find(v => v.id === slug || encodeURIComponent(v.id) === slug) : undefined;
  const path = venue ? venuePath(city, venue) : `/guide/${city}/${kind}/${encodeURIComponent(slug)}`;
  const collection = collections.get(path);
  if (!venue && !collection) notFound();
  const title = collection?.title ?? `${venue!.name} in ${venue!.neighborhood}, ${name}`;
  const description = collection
    ? `${collection.places.length} places including ${collection.places.slice(0, 3).map(v => v.name).join(", ")}. ${collection.hint}`.trim()
    : [venue!.cuisine, venue!.address, venue!.tips].filter(Boolean).join(" · ").slice(0, 160);
  return { city, name, title, description, venue, collection, collections, url: "https://wheresgood.food" + path } as const;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { title, description, url } = await resolveGuide(props);
  const images = ["/og-preview.png"];
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images }
  };
}

export default async function GuidePage(props: Props) {
  const { city, name, title, venue, collection, collections, url } = await resolveGuide(props);
  const atlas = city === "sydney" ? "/" : "/melbourne";
  const schema = venue ? {
    "@type": "FoodEstablishment", name: venue.name, address: venue.address,
    servesCuisine: venue.cuisine, priceRange: venue.price
  } : {
    "@type": "ItemList", name: title,
    itemListElement: collection!.places.map((v, index) => ({
      "@type": "ListItem", position: index + 1, name: v.name,
      url: new URL(venuePath(city, v), url).href
    }))
  };
  const related = venue ? [...collections].filter(([, group]) => group.places.includes(venue)) : [];

  return (
    <main className="mx-auto max-w-3xl px-5 py-12 leading-relaxed sm:py-20">
      <script type="application/ld+json" dangerouslySetInnerHTML={{
        __html: JSON.stringify({ "@context": "https://schema.org", url, ...schema }).replace(/</g, "\\u003c")
      }} />
      <a className="font-bold underline underline-offset-4" href={atlas}>wheresgood.food · {name} atlas</a>
      <h1 className="my-6 font-[family-name:var(--font-editorial)] text-5xl sm:text-6xl">{title}</h1>
      {venue && (
        <article className="space-y-5">
          <p className="font-semibold">{[venue.cuisine, venue.price].filter(Boolean).join(" · ")}</p>
          <address className="not-italic">{venue.address}</address>
          <p>{venue.tips}</p>
          {venue.watch_out && <p>{venue.watch_out}</p>}
          <a className="inline-block rounded-full bg-stone-900 px-5 py-3 text-white dark:bg-white dark:text-black"
            href={atlas + "?venue=" + encodeURIComponent(venue.id)}>View {venue.name} on the atlas</a>
          {related.length > 0 && <nav className="grid gap-3 border-t pt-6" aria-label="Related guides">
            {related.map(([path, group]) => <a className="underline" key={path} href={path}>{group.title}</a>)}
          </nav>}
        </article>
      )}
      {collection && <>
        <p className="mb-6">{collection.places.length} places. {collection.hint}</p>
        <ul className="divide-y border-t">
          {collection.places.map(v => (
            <li className="space-y-2 py-6" key={v.id}>
              <h2 className="text-xl font-bold"><a className="underline underline-offset-4" href={venuePath(city, v)}>{v.name}</a></h2>
              <p className="text-sm font-semibold">{[v.neighborhood, v.cuisine, v.price].filter(Boolean).join(" · ")}</p>
              <p>{v.tips || v.address}</p>
            </li>
          ))}
        </ul>
      </>}
    </main>
  );
}
