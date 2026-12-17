"use client";

import React from "react";
import type { BenchResult } from "@/lib/bench";
import { getBenchBadgeClasses } from "@/lib/benchBadge";

export interface BenchBadgeProps {
  grade: BenchResult["grade"] | string;
  score: number;
  variant?: "full" | "compact";
  showPrefix?: boolean;
  className?: string;
}

/**
 * Unified Bench Score badge pill ("S · 89" or compact "S 89") shared across
 * discovery cards, map sidebar rows, Food Decider results, Passport rows,
 * and the venue detail sheet header.
 */
export function BenchBadge({
  grade,
  score,
  variant = "full",
  showPrefix = false,
  className = ""
}: BenchBadgeProps) {
  const tone = getBenchBadgeClasses(grade);
  const sizing =
    variant === "compact"
      ? "px-1.5 py-0.5 text-[11px]"
      : "px-2 py-0.5 text-[11px]";

  return (
    <span
      data-bench-badge="true"
      style={{ fontFeatureSettings: '"zero" 0' }}
      className={`inline-flex shrink-0 items-center gap-1 rounded-[6px] border font-sans font-bold leading-none tabular tracking-normal ${sizing} ${tone} ${className}`.trim()}
    >
      <span className="sr-only">
        Bench score {Math.round(score)}, grade {grade}
      </span>
      <span aria-hidden="true" className="inline-flex items-center gap-1">
        {showPrefix && (
          <span className="opacity-90 font-mono text-[10.5px] sm:text-[11px] font-bold tracking-wider uppercase">
            BENCH
          </span>
        )}
        <span>{grade}</span>
        {variant !== "compact" && <span aria-hidden="true">·</span>}
        <span>{Math.round(score)}</span>
      </span>
    </span>
  );
}
