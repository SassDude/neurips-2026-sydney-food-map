"use client";

import type { Venue } from "@/lib/types";
import { compareRevision, sourceReview } from "@/lib/menu-revisions";
import { getVenueMenus, menuFreshness, validMenuDay, type MenuSnapshot } from "@/lib/venue-menus";
import { MenuPhotoReader } from "./MenuPhotoReader";

function price(amount: number) {
  return `$${amount.toFixed(Number.isInteger(amount) ? 0 : 2)}`;
}

const sydneyDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Australia/Sydney" });

function MenuEdition({ menu, editions, now }: {
  menu: MenuSnapshot; editions: readonly MenuSnapshot[]; now: Date;
}) {
  const today = sydneyDay.format(now);
  const observed = validMenuDay(menu.checked) && menu.checked <= today;
  const aged = observed && Date.parse(today) - Date.parse(menu.checked) >= 90 * 86_400_000;
  const review = sourceReview(menu, now);
  const comparison = observed ? compareRevision(menu, editions) : undefined;
  return (
    <div className="space-y-1.5 border-t border-line pt-2">
      <h4 className="font-semibold">
        <a className="underline underline-offset-2" href={menu.url} target="_blank" rel="noopener noreferrer">
          {menu.label}{menu.eventDate && validMenuDay(menu.eventDate) && ` · Event ${menu.eventDate}`} ↗
        </a>
      </h4>
      <p className="leading-relaxed text-muted">
        {observed ? `Last checked ${menu.checked}` : "Check date unverified"} · {review}
        <br />
        {menu.published && validMenuDay(menu.published) && observed && menu.published <= menu.checked
          ? `Published ${menu.published}` : "Publication date unknown"}
        {menu.documentDate && validMenuDay(menu.documentDate) && ` · Document dated ${menu.documentDate}`}
        {menu.validUntil && validMenuDay(menu.validUntil) && ` · Valid through ${menu.validUntil}`}
      </p>
      {review === "Past menu" ? (
        <p className="font-semibold">Historical menu and prices only.</p>
      ) : review === "Check source now" && (
        <p className="font-semibold">
          {aged ? "Checked 90 or more days ago." : "Menu dates need verification."} Confirm prices and availability with the venue.
        </p>
      )}
      <a className="inline-block break-all underline underline-offset-2" href={menu.url} target="_blank" rel="noopener noreferrer">
        Check source at {new URL(menu.url).hostname} ↗
      </a>
      {menu.set && <p className="font-semibold">{price(menu.set.priceAUD)} per person</p>}
      <ul className="space-y-1">
        {menu.dishes.map(({ name, priceAUD }, index) => (
          <li key={index} className="flex justify-between gap-3">
            <span>{name}</span>
            {priceAUD !== undefined && <span className="tabular-nums">{price(priceAUD)}</span>}
          </li>
        ))}
      </ul>
      {comparison?.rows.length ? (
        <details className="space-y-1.5">
          <summary className="cursor-pointer font-semibold">
            Compare prices · {comparison.previous.checked} → {menu.checked}
          </summary>
          <ul className="space-y-1">
            {comparison.rows.map(({ name, before, after, delta }, index) => (
              <li className="flex flex-wrap justify-between gap-x-2" key={index}>
                <span>{name}</span>
                <span className="tabular-nums">
                  {price(before)} → {price(after)} ({delta === 0 ? "same price" : `${delta > 0 ? "+" : "−"}${price(Math.abs(delta))}`})
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <p className="text-muted">
          {comparison ? `No matching prices from ${comparison.previous.checked}.` : "No comparable earlier check for this offer."}
        </p>
      )}
    </div>
  );
}

export function VenueMenu({ venue }: { venue: Venue }) {
  const menus = getVenueMenus(venue);
  const now = new Date();
  const recent: MenuSnapshot[] = [];
  const uncertain: MenuSnapshot[] = [];
  const history: MenuSnapshot[] = [];
  for (const menu of [...menus].sort((a, b) => b.checked.localeCompare(a.checked))) {
    const status = menuFreshness(menu, now);
    if (status === "Past menu") history.push(menu);
    else if (status === "Recently checked") recent.push(menu);
    else uncertain.push(menu);
  }
  const edition = (menu: MenuSnapshot, index: number) => (
    <MenuEdition key={JSON.stringify([menu.url, menu.label, menu.checked, index])} menu={menu} editions={menus} now={now} />
  );
  return (
    <section aria-label="Menu" className="space-y-2 text-xs text-ink">
      {menus.length > 0 ? (
        <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
          <h3 className="text-sm font-semibold">Menu highlights · AUD</h3>
          <p className="text-muted">Check dates show when we saw the official menu. Publication dates and price changes may differ.</p>
          {recent.map(edition)}
          {uncertain.map(edition)}
          {history.length > 0 && (
            <details className="space-y-2">
              <summary className="cursor-pointer font-semibold">Menu history ({history.length})</summary>
              {history.map(edition)}
            </details>
          )}
          <p className="text-muted">Incomplete history. We compare matching prices from the same offer and source. Missing dishes may still be available. Photos saved in this browser stay separate.</p>
        </div>
      ) : (
        <p className="text-muted">No official menu on file. You can review and save a photo in this browser.</p>
      )}
      <MenuPhotoReader venue={venue} />
    </section>
  );
}
