import { loadMultiCityAtlasData } from "@/lib/venues-data";
import { ReviewQueue } from "./ReviewQueue";

export const metadata = {
  title: "Review moderation",
  robots: { index: false, follow: false }
};

export default function ReviewsPage() {
  const venues = loadMultiCityAtlasData().allVenues
    .filter(v => !["hq", "precinct"].includes(v.tier))
    .map(({ id, city, name, neighborhood }) => ({
      id, city, label: [name, neighborhood, city].filter(Boolean).join(" · ")
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 text-ink sm:px-8">
      <a href="/" className="font-semibold text-accent-ink">← Explore</a>
      <h1 className="font-display text-3xl font-bold">Review moderation</h1>
      <ReviewQueue venues={venues} />
    </main>
  );
}
