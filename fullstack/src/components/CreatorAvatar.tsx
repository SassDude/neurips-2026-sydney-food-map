"use client";

import React, { useState } from "react";
import { getCreatorAvatarUrl } from "@/lib/referrals";

const PALETTE = [
  "bg-accent-soft text-accent-ink",
  "bg-matcha-soft text-matcha-ink",
  "bg-honey-soft text-honey-ink",
  "bg-rush-soft text-rush-ink",
  "bg-ink text-white"
];

function hashColor(handle: string): string {
  let h = 0;
  for (let i = 0; i < handle.length; i++) {
    h = (h * 31 + handle.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(h) % PALETTE.length];
}

export function CreatorAvatar({
  handle,
  platform = "x",
  size = "md"
}: {
  handle: string;
  platform?: "x" | "tiktok" | "instagram";
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const [failed, setFailed] = useState(false);
  const clean = handle.replace(/^@+/, "").trim();
  const initials = (clean.slice(0, 2) || "WG").toUpperCase();
  const url = getCreatorAvatarUrl(clean, platform);

  const dims =
    size === "xs"
      ? "w-5 h-5 text-[9px]"
      : size === "sm"
        ? "w-7 h-7 text-[10px]"
        : size === "lg"
          ? "w-11 h-11 text-sm"
          : "w-9 h-9 text-xs";

  if (!url || failed) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-1 ring-ink/10 ${dims} ${hashColor(clean)}`}
      >
        {initials}
      </span>
    );
  }

  return (
    <img
      src={url}
      alt={`@${clean}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full object-cover ring-1 ring-ink/10 bg-muted-soft ${dims}`}
    />
  );
}
