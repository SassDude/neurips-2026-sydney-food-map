"use client";

import React from "react";
import Link from "next/link";
import { isSafeHttpUrl } from "@/lib/url-safety";
import type {
  ViralSheetMotif,
  ViralSheetRow,
  ViralSheetSpec
} from "@/lib/viral-sheets";

function MotifIllustration({ motif }: { motif: ViralSheetMotif }) {
  switch (motif) {
    case "coffee":
      return (
        <svg
          width="88"
          height="42"
          viewBox="0 0 112 52"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M48 12C48 9 51 8 51 5"
            stroke="#141B17"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M56 12C56 8.5 59 7 59 3.5"
            stroke="#141B17"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M64 12C64 9 67 8 67 5"
            stroke="#141B17"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M38 18H74V29C74 37.8 66.8 43 56 43C45.2 43 38 37.8 38 29V18Z"
            fill="#141B17"
          />
          <path
            d="M74 21H79C82.3 21 84.5 23.2 84.5 26.2C84.5 29.2 82.3 31.4 79 31.4H73"
            stroke="#141B17"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M31 46H81"
            stroke="#141B17"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case "deals":
      return (
        <svg
          width="98"
          height="42"
          viewBox="0 0 124 52"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="62" cy="11" r="3.2" fill="#141B17" />
          <path
            d="M35 39C35 24.1 47.1 13 62 13C76.9 13 89 24.1 89 39H35Z"
            fill="#141B17"
          />
          <path
            d="M44 29C46 23 51 19 57 17.8"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.65"
          />
          <path
            d="M26 44H98"
            stroke="#141B17"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case "late-night":
      return (
        <svg
          width="98"
          height="42"
          viewBox="0 0 124 52"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M41 12H71C71 21.5 64.2 28.5 56 28.5C47.8 28.5 41 21.5 41 12Z"
            fill="#141B17"
          />
          <path
            d="M56 28.5V43"
            stroke="#141B17"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M45 45H67"
            stroke="#141B17"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M84 11C79.5 11.4 76 15.2 76 19.8C76 24.7 80 28.7 84.9 28.7C87.2 28.7 89.3 27.8 90.8 26.3C86.7 26 83.4 22.6 83.4 18.4C83.4 15.5 85 12.9 87.3 11.6C86.3 11.2 85.2 11 84 11Z"
            fill="#141B17"
          />
        </svg>
      );
    case "events":
      return (
        <svg
          width="118"
          height="42"
          viewBox="0 0 152 52"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M36 42C41 25 53 13 67 10C65 22 65 32 69 42H36Z"
            fill="#141B17"
          />
          <path
            d="M68 42C71 26 80 17 92 14C90 25 90 34 94 42H68Z"
            fill="#141B17"
            opacity="0.88"
          />
          <path
            d="M93 42C95 31 102 24 111 22C110 30 110 36 113 42H93Z"
            fill="#141B17"
            opacity="0.72"
          />
          <path
            d="M24 44.5H128"
            stroke="#141B17"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case "dining":
    default:
      return (
        <svg
          width="104"
          height="42"
          viewBox="0 0 132 52"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M55 9C55 6.8 57.5 6 57.5 3.5"
            stroke="#141B17"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M66 9C66 6.2 68.5 5.2 68.5 2.5"
            stroke="#141B17"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M77 9C77 6.8 79.5 6 79.5 3.5"
            stroke="#141B17"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M40 22H92C92 34.2 81.5 42 66 42C50.5 42 40 34.2 40 22Z"
            fill="#141B17"
          />
          <path
            d="M53 45H79"
            stroke="#141B17"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M44 17L88 12"
            stroke="#141B17"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M44 20.5L90 17"
            stroke="#141B17"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

function getRowHref(row: ViralSheetRow, city: ViralSheetSpec["city"]): {
  href: string;
  external: boolean;
} {
  const basePath = city === "melbourne" ? "/melbourne" : "/";
  if (row.kind === "venue" && row.venueId) {
    return {
      href: `${basePath}?venue=${encodeURIComponent(row.venueId)}`,
      external: false
    };
  }
  if (row.kind === "event" && row.externalUrl && isSafeHttpUrl(row.externalUrl)) {
    return {
      href: row.externalUrl,
      external: true
    };
  }
  return {
    href: `${basePath}?tab=social`,
    external: false
  };
}

export function ViralSheetCard({
  spec,
  interactive = true,
  animateKey = 0
}: {
  spec: ViralSheetSpec;
  interactive?: boolean;
  animateKey?: number;
}) {
  const basePath = spec.city === "melbourne" ? "/melbourne" : "/";
  const footerHref =
    spec.id === "events"
      ? `${basePath}?tab=social`
      : spec.id === "deals"
        ? `${basePath}?tab=deals`
        : basePath;

  let rowIdx = 0;

  return (
    <article
      key={animateKey}
      className="w-full max-w-[540px] mx-auto rounded-[28px] bg-white border border-[#E6EAEF] shadow-[0_20px_50px_-20px_rgba(20,27,23,0.16)] px-5 py-6 sm:px-7 sm:py-7 text-[#14181B]"
    >
      {/* Headline */}
      <header className="anim-card-enter" style={{ "--stagger-i": 0 } as React.CSSProperties}>
        <h2 className="font-sans font-extrabold text-[27px] sm:text-[34px] leading-[1.06] tracking-[-0.035em] text-[#111315]">
          <span>{spec.titlePrefix}</span>
          <span className="font-editorial italic font-normal text-[32px] sm:text-[40px] leading-[0.94] tracking-[-0.015em] pr-[3px] pl-[1px]">
            {spec.titleAccent}
          </span>
          <span>{spec.titleSuffix}</span>
          <br />
          <span>{spec.titleLine2}</span>
        </h2>

        {/* Centered Ink Divider */}
        <div className="relative flex items-center justify-center h-[42px] mt-2.5">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-[27px] h-[1.5px] bg-gradient-to-r from-transparent via-[#CFD6DD] to-transparent"
          />
          <div className="relative z-10 bg-white px-3.5 flex items-center justify-center">
            <MotifIllustration motif={spec.motif} />
          </div>
        </div>
      </header>

      {/* Grouped White Rounded Cards */}
      <div className="mt-3 space-y-2.5 sm:space-y-3">
        {spec.groups.length === 0 ? (
          <div className="rounded-2xl border border-[#EAECEF] bg-white px-5 py-8 text-center text-sm text-[#7B848E]">
            No matching spots for these filters — try widening walk time or clearing filters.
          </div>
        ) : (
          spec.groups.map((group) => (
            <section
              key={group.id}
              className="rounded-2xl border border-[#EAECEF] bg-white px-3.5 py-3 sm:px-4 sm:py-3.5 shadow-[0_1px_2px_rgba(17,19,21,0.025)] flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-3"
            >
              <div className="sm:w-[74px] shrink-0 flex sm:flex-col items-baseline sm:items-start gap-1.5 sm:gap-0 pt-0.5">
                <span className="text-[9.5px] sm:text-[10px] font-semibold uppercase tracking-[0.07em] text-[#9AA1A9]">
                  {group.eyebrow}
                </span>
                <span className="text-[12.5px] sm:text-[13px] font-extrabold tracking-[-0.02em] text-[#14181B] leading-tight">
                  {group.label}
                </span>
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                {group.rows.map((row) => {
                  const idx = rowIdx++;
                  const dest = getRowHref(row, spec.city);
                  const inner = (
                    <>
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                        <span
                          className="w-8 h-8 sm:w-9 sm:h-9 rounded-[9px] shrink-0 flex items-center justify-center font-extrabold text-[11px] sm:text-[12px] tracking-[-0.02em]"
                          style={{
                            backgroundColor: row.badge.bg,
                            color: row.badge.fg,
                            border: row.badge.border
                              ? `1.5px solid ${row.badge.border}`
                              : undefined
                          }}
                        >
                          {row.badge.text}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-[13px] sm:text-[14px] text-[#14181B] tracking-[-0.015em] leading-snug truncate">
                            {row.title}
                          </div>
                          <div className="font-medium text-[11px] sm:text-[11.5px] text-[#7B848E] leading-snug truncate">
                            {row.subtitle}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11.5px] sm:text-[12.5px] font-semibold text-[#2E343B] tabular-nums whitespace-nowrap shrink-0 ml-2">
                        {row.rightStat}
                      </span>
                    </>
                  );

                  if (!interactive) {
                    return (
                      <div
                        key={row.id}
                        style={{ "--stagger-i": idx + 1 } as React.CSSProperties}
                        className="anim-card-enter flex items-center justify-between gap-2"
                      >
                        {inner}
                      </div>
                    );
                  }

                  if (dest.external) {
                    return (
                      <a
                        key={row.id}
                        href={dest.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ "--stagger-i": idx + 1 } as React.CSSProperties}
                        className="anim-card-enter flex items-center justify-between gap-2 rounded-xl -mx-1.5 px-1.5 py-0.5 hover:bg-[#F5F7F9] transition-colors"
                      >
                        {inner}
                      </a>
                    );
                  }

                  return (
                    <Link
                      key={row.id}
                      href={dest.href}
                      style={{ "--stagger-i": idx + 1 } as React.CSSProperties}
                      className="anim-card-enter flex items-center justify-between gap-2 rounded-xl -mx-1.5 px-1.5 py-0.5 hover:bg-[#F5F7F9] transition-colors"
                    >
                      {inner}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Footer CTA + Black Pill */}
      <footer
        className="anim-card-enter mt-4 pt-1 flex items-center justify-between gap-3"
        style={{ "--stagger-i": 8 } as React.CSSProperties}
      >
        {interactive ? (
          <Link
            href={footerHref}
            className="text-[12px] sm:text-[13px] font-medium text-[#525B65] hover:text-[#14181B] transition-colors truncate"
          >
            {spec.footerCta}
          </Link>
        ) : (
          <span className="text-[12px] sm:text-[13px] font-medium text-[#525B65] truncate">
            {spec.footerCta}
          </span>
        )}

        <Link
          href={basePath}
          className="inline-flex items-center gap-2 rounded-full bg-[#141B17] text-white pl-2.5 pr-3.5 py-1.5 text-[12.5px] sm:text-[13px] font-bold tracking-[-0.015em] shadow-sm hover:bg-[#24312A] transition-colors shrink-0"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 64 64"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M32 55C30.9 55 29.9 54.3 28.8 52.8C22.8 45.0 14.2 37.0 14.2 26.4A17.8 17.8 0 1 1 49.8 26.4C49.8 37.0 41.2 45.0 35.2 52.8C34.1 54.3 33.1 55 32 55Z"
              fill="#EA4B8C"
            />
            <path
              d="M24.2 17.6A1.6 1.6 0 0 1 27.4 17.6V24.4A1.5 1.5 0 0 0 30.4 24.4V17.6A1.6 1.6 0 0 1 33.6 17.6V24.4A1.5 1.5 0 0 0 36.6 24.4V17.6A1.6 1.6 0 0 1 39.8 17.6V26.0C39.8 29.9 37.3 32.3 34.1 32.8V43.1A2.1 2.1 0 0 1 29.9 43.1V32.8C26.7 32.3 24.2 29.9 24.2 26.0Z"
              fill="#FFFDF9"
            />
          </svg>
          <span>wheresgood.food</span>
        </Link>
      </footer>
    </article>
  );
}
