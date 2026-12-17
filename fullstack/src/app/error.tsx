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
    <main className="min-h-screen flex items-center justify-center px-4 py-12 bg-mist text-ink">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-card">
        <p className="font-mono text-xs uppercase tracking-wider text-muted">
          wheresgood.food
        </p>
        <h1 className="mt-2 text-xl font-bold tracking-tight text-ink">
          Something went wrong loading this view
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          A temporary error interrupted this food atlas. Your saved venues
          and filters are safe—try refreshing the view below.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-ink-fg transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line-strong bg-subtle px-4 py-2 text-sm font-medium text-ink transition hover:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Reload page
          </button>
        </div>
      </div>
    </main>
  );
}
