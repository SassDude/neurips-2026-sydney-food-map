"use client";

import React, { useId } from "react";

interface BrandLogoProps {
  size?: "sm" | "md";
}

/**
 * Canonical wheresgood.food "Culinary Fork Pin" mark + Caveat script wordmark.
 */
export function BrandLogo({ size = "md" }: BrandLogoProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `wg-bg-${uid}`;
  const pinId = `wg-pin-${uid}`;
  const iconPx = size === "sm" ? 24 : 32;
  const textClass =
    size === "sm"
      ? "font-script text-[25px] font-bold tracking-[-0.01em] leading-[0.92] -translate-y-[1px]"
      : "font-script text-[24px] sm:text-[31px] md:text-[33px] font-bold tracking-[-0.01em] leading-[0.92] -translate-y-[1px]";

  return (
    <span className="inline-flex items-center gap-1.5 sm:gap-2.5 select-none">
      <svg
        width={iconPx}
        height={iconPx}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 drop-shadow-[0_3px_8px_rgba(20,27,23,0.16)] ${
          size === "sm" ? "w-6 h-6" : "w-[26px] h-[26px] sm:w-8 sm:h-8"
        }`}
      >
        <defs>
          <linearGradient
            id={bgId}
            x1="8"
            y1="4"
            x2="56"
            y2="62"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#212B25" />
            <stop offset="55%" stopColor="#141B17" />
            <stop offset="100%" stopColor="#0C110E" />
          </linearGradient>
          <linearGradient
            id={pinId}
            x1="16"
            y1="10"
            x2="48"
            y2="54"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#EA4B8C" />
            <stop offset="52%" stopColor="#C8286B" />
            <stop offset="100%" stopColor="#A91E58" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="15"
          fill="none"
          stroke="#FFFDF9"
          strokeOpacity="0.18"
          strokeWidth="1.5"
        />
        <path
          d="M32 55C30.9 55 29.9 54.3 28.8 52.8C22.8 45.0 14.2 37.0 14.2 26.4A17.8 17.8 0 1 1 49.8 26.4C49.8 37.0 41.2 45.0 35.2 52.8C34.1 54.3 33.1 55 32 55Z"
          fill={`url(#${pinId})`}
        />
        <path
          d="M24.2 17.6A1.6 1.6 0 0 1 27.4 17.6V24.4A1.5 1.5 0 0 0 30.4 24.4V17.6A1.6 1.6 0 0 1 33.6 17.6V24.4A1.5 1.5 0 0 0 36.6 24.4V17.6A1.6 1.6 0 0 1 39.8 17.6V26.0C39.8 29.9 37.3 32.3 34.1 32.8V43.1A2.1 2.1 0 0 1 29.9 43.1V32.8C26.7 32.3 24.2 29.9 24.2 26.0Z"
          fill="#FFFDF9"
        />
      </svg>
      <span className={textClass}>
        <span className="text-ink">wheresgood</span>
        <span className="text-accent">.food</span>
      </span>
    </span>
  );
}
