import type { FocusEvent } from "react";

let stopWatching: (() => void) | undefined;

// Native focus scrolling can leave a control behind the sticky header or phone dock.
export function revealDinnerFocus({ target }: FocusEvent<HTMLElement>) {
  // Nested dinner panels can capture the same focus event.
  stopWatching?.();
  const viewport = window.visualViewport;
  let frame: number | undefined;

  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    viewport?.removeEventListener("resize", schedule);
    viewport?.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    target.removeEventListener("blur", stop);
    stopWatching = undefined;
  }

  function schedule() {
    frame ??= requestAnimationFrame(reveal);
  }

  function reveal() {
    frame = undefined;
    if (document.activeElement !== target) return stop();
    if (window.innerWidth >= 768) return;
    const start = viewport?.offsetTop ?? 0;
    const end = start + (viewport?.height ?? window.innerHeight);
    const header = document.querySelector("header.sticky")?.getBoundingClientRect();
    const dock = document.querySelector('nav[aria-label="Mobile quick navigation"]')?.getBoundingClientRect();
    const top = Math.max(start, header?.bottom ?? 0) + 8;
    const bottom = Math.min(end, dock?.height ? dock.top : end) - 8;
    const rect = target.getBoundingClientRect();
    if (rect.top < top || rect.bottom > bottom) {
      window.scrollBy({ top: (rect.top + rect.bottom - top - bottom) / 2, behavior: "instant" });
    }
  }

  stopWatching = stop;
  target.addEventListener("blur", stop);
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  window.addEventListener("resize", schedule);
  schedule();
}
