"use client";

import React from "react";
import type { SocialLinks } from "@/lib/types";
import {
  getSocialLinkItems,
  normalizeAffiliation,
  normalizeResearchTrack
} from "@/lib/socials";

export function SocialLinksBadges({
  socials,
  showAffiliation = true,
  researchTrack
}: {
  socials?: SocialLinks;
  showAffiliation?: boolean;
  researchTrack?: string;
}) {
  const affiliation = showAffiliation
    ? normalizeAffiliation(socials?.affiliation)
    : undefined;
  const normalizedTrack = showAffiliation
    ? normalizeResearchTrack(researchTrack || socials?.researchTrack)
    : undefined;
  const track =
    normalizedTrack && normalizedTrack !== "Any / Open"
      ? normalizedTrack
      : undefined;
  const items = getSocialLinkItems(socials);

  if (!affiliation && !track && items.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1 pt-1">
      {affiliation && (
        <span className="rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold text-ink">
          {affiliation}
        </span>
      )}
      {track && (
        <span className="rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-ink">
          {track}
        </span>
      )}
      {items.map((item) => {
        const pillStyle =
          item.key === "scholar"
            ? "border-indigo-200 bg-indigo-50 text-indigo-900 hover:border-indigo-400"
            : item.key === "x"
              ? "border-ink bg-ink text-white hover:bg-black"
              : "border-line bg-paper text-ink hover:border-ink";

        return (
          <a
            key={`${item.key}-${item.href}`}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${pillStyle}`}
          >
            {item.key === "scholar" && (
              <span aria-hidden="true" className="text-[9px]">
                🎓
              </span>
            )}
            <span>{item.label}</span>
          </a>
        );
      })}
    </div>
  );
}
