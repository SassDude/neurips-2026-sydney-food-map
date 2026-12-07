import { redirect } from "next/navigation";
import { parseCitySlug } from "@/lib/cities";
import { resolvePublicMeetupById } from "@/lib/agent-live";

export const dynamic = "force-dynamic";

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

type RouteParams = Promise<{ id: string }>;
type RouteSearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ShortMeetupRedirectPage({
  params,
  searchParams
}: {
  params: RouteParams;
  searchParams: RouteSearchParams;
}) {
  const { id } = await params;
  const cleanId = typeof id === "string" ? id.trim() : "";
  if (!cleanId || !SAFE_ID_RE.test(cleanId)) {
    redirect("/?tab=meetups");
  }

  const resolvedSearch = await searchParams;
  const rawCity = Array.isArray(resolvedSearch.city)
    ? resolvedSearch.city[0]
    : resolvedSearch.city;
  const city = parseCitySlug(typeof rawCity === "string" ? rawCity : undefined);

  const matchedMeetup = await resolvePublicMeetupById(cleanId);
  const qs = new URLSearchParams({
    tab: "meetups",
    table: matchedMeetup ? matchedMeetup.id : cleanId
  });
  if (matchedMeetup?.venueId && SAFE_ID_RE.test(matchedMeetup.venueId)) {
    qs.set("venue", matchedMeetup.venueId);
  }
  if (city === "melbourne") {
    qs.set("city", "melbourne");
  }

  redirect(`/?${qs.toString()}`);
}
