"use client";

import { useState } from "react";
import type { UserVenueReview, Venue } from "@/lib/types";
import type { VenuePhoto as Photo } from "@/lib/venue-photos";
import { getVenueMenus, menuFreshness } from "@/lib/venue-menus";
import { isSafeHttpUrl, isSafeReviewPhotoUrl, isSafeSnapshotImageUrl } from "@/lib/url-safety";
import { ModalShell } from "./ModalShell";

type Props = {
  venue: Venue;
  photos: readonly Photo[];
  reviews: readonly UserVenueReview[];
  allowLocalConvex: boolean;
};
const titles = { food: "Food photos", menu: "Menu photos" };

function groupPhotos({ venue, photos, reviews, allowLocalConvex }: Props) {
  const groups: Record<Photo["kind"], Photo[]> = { food: [], menu: [] };
  const seen = new Set<string>();
  function add(photo: Photo) {
    if (seen.has(photo.url)) return;
    seen.add(photo.url);
    groups[photo.kind].push(photo);
  }

  for (const photo of photos) add(photo);
  for (const { url, caption, credit } of venue.photos) {
    if (!isSafeSnapshotImageUrl(url) || /\b(room|interior|exterior|entrance|facade)\b/i.test(caption)) continue;
    const kind = /\bmenu\b/i.test(caption) ? "menu"
      : /\b(food|dish|dishes|dessert|pizza|burger|ramen|sushi|pasta|steak|dumplings)\b/i.test(caption) ? "food" : null;
    if (kind && !caption.startsWith(venue.name + " (")) {
      add({ kind, url, alt: caption, credit, source: "Venue gallery · Date unknown", checked: "" });
    }
  }
  for (const review of reviews) {
    const url = review.photoUrl;
    if (review.venueId !== venue.id || !url || !isSafeReviewPhotoUrl(url, allowLocalConvex)) continue;
    // General comments about the menu don't identify the attached image.
    const menu = /^(?:menu(?:\s+(?:photo|page))?|photo of (?:the )?menu)(?:$|[.:!])/i.test(review.comment.trim());
    if (!menu && !review.dishes?.length && !/^food photo\b/i.test(review.comment)) continue;
    add({
      kind: menu ? "menu" : "food",
      url,
      alt: menu ? `Menu at ${venue.name}` : review.dishes?.join(", ") || `Food at ${venue.name}`,
      credit: review.authorHandle,
      source: `Diner review · ${review.triedAtLabel}`,
      checked: ""
    });
  }
  return groups;
}

export function VenuePhotoGalleries(props: Props) {
  const { venue } = props;
  const groups = groupPhotos(props);
  const [failed, setFailed] = useState<string[]>([]);
  const markFailed = (url: string) => {
    setFailed(list => [...list, url]);
    select(current => current?.url === url ? null : current);
  };
  groups.food = groups.food.filter(photo => !failed.includes(photo.url));
  groups.menu = groups.menu.filter(photo => !failed.includes(photo.url));
  const [selection, select] = useState<Pick<Photo, "kind" | "url"> | null>(null);
  const gallery = selection ? groups[selection.kind] : [];
  const index = gallery.findIndex(photo => photo.url === selection?.url);
  const current = gallery[index];
  const branch = [venue.name, venue.address, venue.neighborhood, venue.city].filter(Boolean).join(" ");
  const menu = !groups.menu.length && getVenueMenus(venue).find(
    item => isSafeHttpUrl(item.url) && menuFreshness(item) !== "Past menu"
  );

  return (
    <section aria-label="Restaurant photos" className="grid grid-cols-2 gap-2 text-ink">
      {failed.length > 0 && <p role="status" className="col-span-2 text-xs text-muted">Some photos couldn't load.</p>}
      {(["food", "menu"] as const).map(kind => {
        const items = groups[kind];
        const cover = items[0];
        const title = titles[kind];
        const search = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(branch + " " + title)}`;
        return (
          <div key={kind} className="min-w-0 rounded-xl border border-line bg-surface">
            {cover ? (
              <button type="button" aria-haspopup="dialog" onClick={() => select(cover)}
                className="block w-full overflow-hidden rounded-xl text-left">
                <span className="flex items-center justify-between gap-1 p-2 text-sm font-bold">
                  {title} <span className="text-xs text-muted">{items.length}</span>
                </span>
                <img src={cover.url} alt={cover.alt} loading="lazy" referrerPolicy="no-referrer"
                  onError={() => markFailed(cover.url)}
                  className={`h-24 w-full ${kind === "menu" ? "object-contain" : "object-cover"}`} />
              </button>
            ) : (
              <div className="p-2 text-xs">
                <h3 className="text-sm font-bold">{title}</h3>
                <p className="mt-1 text-muted">None on file</p>
                <a href={search} target="_blank" rel="noopener noreferrer"
                  aria-label={`Search Google Images for ${title.toLowerCase()} at ${branch}`}
                  className="flex min-h-11 items-center font-semibold underline">Google Images ↗</a>
                {kind === "menu" && menu && (
                  <a href={menu.url} target="_blank" rel="noopener noreferrer"
                    className="flex min-h-11 items-center font-semibold underline">Official menu ↗</a>
                )}
              </div>
            )}
          </div>
        );
      })}
      {current && (
        <ModalShell open layer="lightbox" ariaLabel={`${titles[current.kind]} at ${venue.name}`}
          onClose={() => select(null)} backdropClassName="bg-black/85">
          {({ handleClose }) => (
            <figure data-modal-scroll="true" className="relative z-10 max-h-[90dvh] w-full max-w-3xl overflow-y-auto overscroll-contain rounded-xl bg-black p-3 text-sm text-white">
              <div className="flex items-center justify-between gap-2">
                <span aria-live="polite">{titles[current.kind]} · {index + 1} of {gallery.length}</span>
                <button type="button" className="min-h-11 px-3 font-bold" onClick={handleClose}>Close</button>
              </div>
              <img src={current.url} alt={current.alt} referrerPolicy="no-referrer"
                onError={() => markFailed(current.url)}
                className="h-[55dvh] w-full object-contain" />
              {gallery.length > 1 && (
                <div className="flex justify-between">
                  <button type="button" className="min-h-11 px-3" onClick={() => select(gallery[(index + gallery.length - 1) % gallery.length])}>Previous</button>
                  <button type="button" className="min-h-11 px-3" onClick={() => select(gallery[(index + 1) % gallery.length])}>Next</button>
                </div>
              )}
              <figcaption className="break-words py-2 text-xs">
                <p className="mb-1 text-sm">{current.alt}</p>
                {current.kind === "menu" && <>
                  <a className="inline-flex min-h-11 items-center underline" href={current.url} target="_blank" rel="noreferrer">Open full-size menu ↗</a>
                  <p className="mb-2">Menu prices may have changed. Check dates refer to the image link.</p>
                </>}
                {current.credit} · {isSafeHttpUrl(current.source) ? (
                  <a href={current.source} target="_blank" rel="noopener noreferrer" className="underline">Source ↗</a>
                ) : current.source}
                {current.checked && <> · Checked <time dateTime={current.checked}>{current.checked}</time></>}
              </figcaption>
            </figure>
          )}
        </ModalShell>
      )}
    </section>
  );
}
