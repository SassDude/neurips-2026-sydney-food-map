"use client";

import React, { useEffect } from "react";

interface AppErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AppError({ error, reset }: AppErrorProps) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      console.error(
        "[wheresgood.food] error boundary triggered",
        error?.digest || ""
      );
    }
  }, [error]);

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-12 bg-[#EFF3F0] text-[#141B17]">
      <div className="w-full max-w-md rounded-2xl border border-[#D1DDD5] bg-white/95 p-6 shadow-sm">
        <p className="font-mono text-xs uppercase tracking-wider text-stone-500">
          wheresgood.food · Sydney
        </p>
        <h1 className="mt-2 text-xl font-bold tracking-tight text-stone-900">
          Something went wrong loading this view
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-stone-600">
          A temporary error interrupted the Sydney food atlas. Your saved venues
          and filters are safe—try refreshing the view below.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center rounded-xl bg-[#141B17] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-[#141B17]/30"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-xl border border-[#D1DDD5] bg-white px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50 focus:outline-none focus:ring-2 focus:ring-stone-400/30"
          >
            Reload page
          </button>
        </div>
      </div>
    </main>
  );
}
