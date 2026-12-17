import { useMemo } from "react";
import { getCityOpenStatus } from "@/lib/hours";
import { getTimeOfDayFit, recommendVenues, TASTE_TAGS } from "@/lib/taste";
import type { Venue } from "@/lib/types";

type Props = {
  input: Parameters<typeof recommendVenues>[0];
  now: Date;
  onOpen: (venue: Venue) => void;
  onPassport: () => void;
  onDismiss: () => void;
  onHide: (id: string) => void;
  hasTasteLocks: boolean;
  groupHref: string;
};

export function SavedPlaceSuggestion({ input, now, onOpen, onPassport, onDismiss, onHide, hasTasteLocks, groupHref }: Props) {
  const venue = useMemo(() => {
    if (input.excludeSaved) return;
    // Rank saves separately so the main feed's twelve-pick limit can't bury them.
    if (input.savedIds.size) {
      const venues = input.venues.filter(v => input.savedIds.has(v.id));
      const picks = recommendVenues({ ...input, venues, limit: venues.length });
      if (picks.length) return (picks.find(pick => input.isOpenNowFn?.(pick.venue)) ?? picks[0]).venue;
    }
    if (!input.preferredCuisine && !hasTasteLocks) return;
    const venues = input.preferredCuisine
      ? input.venues.filter(v => v.cuisine === input.preferredCuisine)
      : input.venues;
    return recommendVenues({ ...input, venues, limit: 1 })[0]?.venue;
  }, [input, hasTasteLocks]);

  if (!venue) return null;
  const saved = input.savedIds.has(venue.id);
  const source = saved ? "From your saved places" : [
    input.preferredCuisine,
    ...TASTE_TAGS.filter(tag => input.dietaryLocks?.includes(tag.id)).map(tag => tag.label),
    input.maxPriceTier && `Up to ${input.maxPriceTier}`
  ].filter(Boolean).join(" · ");
  const hours = getCityOpenStatus(venue, now);
  const reason = hours.isOpenNow && input.sydneyHour !== undefined
    ? getTimeOfDayFit(venue, input.sydneyHour).reason
    : undefined;

  return (
    <section aria-label="Continue planning" className="relative flex flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-subtle px-3 py-2 sm:pr-20">
      <div className="min-w-0">
        <h2 className="pr-16 text-sm font-semibold text-ink sm:pr-0">Continue planning</h2>
        <button type="button" onClick={() => onOpen(venue)}
          className="block min-h-[44px] pr-12 text-left text-sm font-semibold text-ink sm:pr-0">
          <span className="underline underline-offset-2">{venue.name}</span>
          <span className="text-xs font-normal text-muted"> · {source}</span>
          <span className="block text-xs font-normal text-muted">
            {reason && `${reason} · `}{hours.label}
          </span>
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 text-xs font-semibold text-accent-ink">
        {saved && <button type="button" onClick={onPassport} className="min-h-11">View Passport</button>}
        <a href={groupHref} className="inline-flex min-h-11 items-center">Plan a group dinner</a>
        <button type="button" onClick={() => onHide(venue.id)} className="min-h-11 text-muted">Not for me</button>
        <button type="button" onClick={onDismiss} className="absolute right-3 top-0 min-h-11 text-muted sm:top-1/2 sm:-translate-y-1/2">Dismiss</button>
      </div>
    </section>
  );
}
