import React from "react";
import { HeartIcon, MapPinIcon } from "./CuisineIcon";

type Destination = "timeline" | "map" | "lists";

export function dinerNavigation(count: number): { id: Destination; label: string; count?: number }[] {
  return [
    { id: "timeline", label: "Explore" },
    { id: "map", label: "Map" },
    { id: "lists", label: "My places", count: count || undefined }
  ];
}

export function MobileNavigation({ current, count, onSelect }: {
  current: string;
  count: number;
  onSelect: (destination: Destination) => void;
}) {
  return (
    <nav
      aria-label="Mobile quick navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line-strong bg-surface pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-1.5 [@media(max-height:500px)]:pt-1 pb-[max(0.45rem,env(safe-area-inset-bottom))] grid grid-cols-3 gap-2 shadow-[var(--wg-shadow-dock)]"
    >
      {dinerNavigation(count).map(({ id: tid, label, count: badge }) => {
        const active = current === tid;
        return (
          <button
            key={tid}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => onSelect(tid)}
            className={`min-w-0 min-h-[46px] [@media(max-height:500px)]:min-h-[44px] flex flex-col [@media(max-height:500px)]:flex-row items-center justify-center gap-0.5 [@media(max-height:500px)]:gap-1.5 py-1.5 [@media(max-height:500px)]:py-0.5 px-1 rounded-full text-xs font-bold leading-tight whitespace-nowrap border transition ${
              active
                ? "bg-accent-soft text-accent-ink border-accent/35 dark:border-accent/45 shadow-xs"
                : "text-muted border-transparent"
            }`}
          >
            {tid === "timeline" && (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="w-5 h-5"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="8" />
                <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
              </svg>
            )}
            {tid === "map" && <MapPinIcon className="w-5 h-5" />}
            {tid === "lists" && (
              <HeartIcon filled={active} className="w-5 h-5" />
            )}
            <span className="truncate max-w-full">
              {badge
                ? `${label} (${badge})`
                : label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
