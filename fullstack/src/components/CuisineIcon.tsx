"use client";

import React from "react";

interface IconProps {
  className?: string;
}

export function FlameIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.7 2.4c.3 2.5-.9 4.4-2.3 5.9-1.2 1.3-2.4 2.7-2.4 5 0 2.5 1.8 4.4 4.2 4.4 2.6 0 4.5-2 4.5-4.7 0-1.6-.6-3-1.4-4.1.9.4 2.4 1.8 2.4 4.7 0 4.1-3.1 7.4-7.2 7.4-4 0-7-3-7-7 0-3.4 2.2-6 4.4-8.1 1.7-1.6 3.5-3.1 4.8-3.5z" />
    </svg>
  );
}

export function StarIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.6z" />
    </svg>
  );
}

export function HeartIcon({
  filled = false,
  className = "w-4 h-4"
}: IconProps & { filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.4 4.6a5.4 5.4 0 0 0-7.6 0L12 5.4l-.8-.8a5.4 5.4 0 0 0-7.6 7.6l.8.8L12 20.6l7.6-7.6.8-.8a5.4 5.4 0 0 0 0-7.6z" />
    </svg>
  );
}

export function MapPinIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

export function CameraIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.2-2h4.6l1.2 2h2A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5v-9z" />
      <circle cx="12" cy="13" r="3.2" />
    </svg>
  );
}

export function CuisineIcon({
  cuisine,
  className = "w-3.5 h-3.5"
}: {
  cuisine: string;
  className?: string;
}) {
  const c = cuisine.toLowerCase();

  // Coffee & Brunch: steaming cup
  if (c.includes("coffee") || c.includes("brunch")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M17 8h1.5a3 3 0 0 1 0 6H17" />
        <path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8z" />
        <path d="M8 3v2M12 3v2" />
      </svg>
    );
  }

  // Bakery & Croissants
  if (c.includes("bakery") || c.includes("croissant")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M4.5 14.5C4.5 9.5 8 6.5 12 6.5s7.5 3 7.5 8c0 1.7-1.4 3-3.1 3H7.6c-1.7 0-3.1-1.3-3.1-3z" />
        <path d="M9.5 6.8L8.5 17.5M14.5 6.8l1 10.7" />
      </svg>
    );
  }

  // Japanese / Sushi / Ramen: bowl + chopsticks
  if (c.includes("japanese")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M4 12h16a8 8 0 0 1-16 0z" />
        <path d="M9 20h6M10 12L19 4M14 12L21 7" />
      </svg>
    );
  }

  // Chinese & Cantonese: bamboo steamer / dumpling
  if (c.includes("chinese") || c.includes("cantonese")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M3.5 14c0-4.7 3.8-8 8.5-8s8.5 3.3 8.5 8c0 2.2-1.8 4-4 4h-9c-2.2 0-4-1.8-4-4z" />
        <path d="M9 6.5c.8 1.5 1.8 2.2 3 2.2s2.2-.7 3-2.2" />
      </svg>
    );
  }

  // Korean: grill / sizzling pot
  if (c.includes("korean")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <circle cx="12" cy="13" r="7" />
        <path d="M8.5 10.5v5M12 9.5v7M15.5 10.5v5M9 3.5c0 1.2 1 1.5 1 2.5M14 3.5c0 1.2 1 1.5 1 2.5" />
      </svg>
    );
  }

  // Malaysian & SE Asian: wok & spice
  if (c.includes("malaysian") || c.includes("se asian")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M3 12h15a6.5 6.5 0 0 1-13 0z" />
        <path d="M18 12l3.5-2.5M7 8.5c0-1.5 1.5-2 1.5-3.5M11.5 8.5c0-1.5 1.5-2 1.5-3.5" />
      </svg>
    );
  }

  // Vietnamese: pho bowl / herbs
  if (c.includes("vietnamese")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M4 13h16a7.5 7.5 0 0 1-16 0z" />
        <path d="M7 9c2-2 4-2 5 0 1-2 3-2 5 0M9 20.5h6" />
      </svg>
    );
  }

  // Steakhouse & Grill: knife & fork / flame cut
  if (c.includes("steak") || c.includes("grill")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M6 14.5c0-4.4 3.4-8.5 8.2-8.5 3.2 0 5.3 2 5.3 4.8 0 4.5-3.6 7.7-8.4 7.7-3 0-5.1-1.5-5.1-4z" />
        <circle cx="14.5" cy="10.5" r="1.6" />
      </svg>
    );
  }

  // Seafood & Oysters: fish
  if (c.includes("seafood") || c.includes("oyster")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M3 12s3.5-6 9.5-6c3.8 0 6.5 2.5 8.5 6-2 3.5-4.7 6-8.5 6C6.5 18 3 12 3 12z" />
        <path d="M3 12l-1-3M3 12l-1 3" />
        <circle cx="16.5" cy="11.2" r="0.9" fill="currentColor" />
      </svg>
    );
  }

  // French & Italian: wine glass
  if (c.includes("french") || c.includes("italian")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M8 3h8l-1 6a4 4 0 0 1-6 0L8 3z" />
        <path d="M12 13v7M8.5 20h7" />
      </svg>
    );
  }

  // Gelato & Desserts: ice cream cone
  if (c.includes("gelato") || c.includes("dessert")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M8 11a4 4 0 1 1 8 0" />
        <path d="M7.5 11h9l-4.5 10-4.5-10z" />
      </svg>
    );
  }

  // Pubs & Wine Bars: mug / cocktail
  if (c.includes("pub") || c.includes("wine") || c.includes("bar")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M5 4h14l-7 8-7-8z" />
        <path d="M12 12v8M8 20h8" />
      </svg>
    );
  }

  // Burgers & Casual: burger layers
  if (c.includes("burger") || c.includes("casual")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M4 11a8 6 0 0 1 16 0H4z" />
        <path d="M3.5 14h17M5 17.5h14a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 17.5z" />
      </svg>
    );
  }

  // Beaches & Ocean Pools: ocean waves
  if (c.includes("beach") || c.includes("ocean pool") || c.includes("swim")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M2 12c2.2-2.2 4.4-2.2 6.6 0s4.4 2.2 6.8 0 4.4-2.2 6.6 0" />
        <path d="M2 17c2.2-2.2 4.4-2.2 6.6 0s4.4 2.2 6.8 0 4.4-2.2 6.6 0" />
        <circle cx="17.5" cy="6.5" r="2.5" />
      </svg>
    );
  }

  // Coastal Walks, Parks & City Sights: trail & peaks
  if (c.includes("walk") || c.includes("sight") || c.includes("hike") || c.includes("park")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d="M3 19l6-11 4.5 7 3-4.5L21 19H3z" />
        <circle cx="17" cy="6" r="2" />
      </svg>
    );
  }

  // Food Precincts: compass / district
  if (c.includes("precinct")) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <circle cx="12" cy="12" r="9" />
        <polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" />
      </svg>
    );
  }

  // Default: fork & knife
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 12.5V21M17 3v18M17 3a3.5 3.5 0 0 1 0 7" />
    </svg>
  );
}
