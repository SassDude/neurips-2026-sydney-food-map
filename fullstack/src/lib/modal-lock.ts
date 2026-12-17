"use client";

import { useEffect, useState } from "react";

export interface SafeModalViewport {
  keyboardOpen: boolean;
  maxCardHeight: number | null;
  bottomInset: number;
}

const INITIAL_VIEWPORT_STATE: SafeModalViewport = {
  keyboardOpen: false,
  maxCardHeight: null,
  bottomInset: 0
};

let activeLockCount = 0;
let savedBodyOverflow: string | null = null;
let savedBodyPaddingRight: string | null = null;
let bodyOverflowLocked = false;
let touchMoveHandler: ((e: TouchEvent) => void) | null = null;
let touchEndHandler: (() => void) | null = null;
let lastTouchId: number | null = null;
let lastTouchX: number | null = null;
let lastTouchY: number | null = null;
let lastTouchTime = 0;

function resetTouchTracking(): void {
  lastTouchId = null;
  lastTouchX = null;
  lastTouchY = null;
  lastTouchTime = 0;
}

function findHorizontalScrollContainer(
  targetEl: Element | null
): HTMLElement | null {
  let el: HTMLElement | null =
    targetEl instanceof HTMLElement
      ? targetEl
      : targetEl?.parentElement ?? null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const style = window.getComputedStyle(el);
      const ox = style.overflowX;
      if (ox !== "hidden" && ox !== "clip") {
        if (
          ox === "auto" ||
          ox === "scroll" ||
          el.dataset.modalScroll === "true" ||
          ((ox === "" || ox === "visible") &&
            (el.classList.contains("overflow-x-auto") ||
              el.classList.contains("overflow-x-scroll")))
        ) {
          return el;
        }
      }
    }
    if (el.dataset.modalShell === "true") break;
    el = el.parentElement;
  }
  return null;
}

function findVerticalScrollContainers(
  targetEl: Element | null
): HTMLElement[] {
  const containers: HTMLElement[] = [];
  let el: HTMLElement | null =
    targetEl instanceof HTMLElement
      ? targetEl
      : targetEl?.parentElement ?? null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.dataset.modalShell === "true") break;
    if (el.scrollHeight > el.clientHeight + 1) {
      const overflowY = window.getComputedStyle(el).overflowY;
      if (
        el.dataset.modalScroll === "true" ||
        overflowY === "auto" ||
        overflowY === "scroll"
      ) {
        containers.push(el);
      }
    }
    el = el.parentElement;
  }
  return containers;
}

export function isIosTouchDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function blurActiveElement(): void {
  if (typeof document === "undefined") return;
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

export function acquireModalScrollLock(): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }

  activeLockCount += 1;
  if (activeLockCount === 1) {
    if (isIosTouchDevice()) {
      touchMoveHandler = (e: TouchEvent) => {
        if ((e.touches?.length ?? 0) > 1) return;
        const targetEl =
          e.target instanceof Element
            ? e.target
            : e.target instanceof Node
              ? e.target.parentElement
              : null;
        if (
          targetEl instanceof HTMLTextAreaElement ||
          (targetEl instanceof HTMLInputElement &&
            (targetEl.type === "range" || targetEl.selectionStart !== null))
        ) {
          return;
        }

        const touch = e.touches?.[0];
        const hasCoords =
          touch != null &&
          typeof touch.clientX === "number" &&
          typeof touch.clientY === "number";
        let dx: number | null = null;
        let dy: number | null = null;
        if (hasCoords) {
          // Use frame-cadence (<180ms) + <=140px discontinuity reset with only
          // touchmove + touchcancel (no touchstart/touchend/pointerdown listeners)
          // so rapid sequential swipes reusing touch.identifier === 0 never
          // compute a bogus delta against the prior swipe's endpoint.
          const now = Date.now();
          const touchId =
            typeof touch.identifier === "number" ? touch.identifier : 0;
          if (
            lastTouchId === touchId &&
            lastTouchX !== null &&
            lastTouchY !== null &&
            now - lastTouchTime < 180 &&
            Math.abs(touch.clientX - lastTouchX) <= 140 &&
            Math.abs(touch.clientY - lastTouchY) <= 140
          ) {
            dx = touch.clientX - lastTouchX;
            dy = touch.clientY - lastTouchY;
          }
          lastTouchId = touchId;
          lastTouchX = touch.clientX;
          lastTouchY = touch.clientY;
          lastTouchTime = now;
        }

        const hScrollEl = findHorizontalScrollContainer(targetEl);
        if (hScrollEl) {
          const maxScrollLeft = hScrollEl.scrollWidth - hScrollEl.clientWidth;
          if (dx !== null && dy !== null) {
            if (Math.abs(dx) >= Math.abs(dy)) {
              const canScrollLeft = hScrollEl.scrollLeft > 0;
              const canScrollRight = hScrollEl.scrollLeft < maxScrollLeft - 1;
              if ((dx > 0 && canScrollLeft) || (dx < 0 && canScrollRight)) {
                return;
              }
            }
          } else if (
            hScrollEl.scrollLeft > 0 ||
            hScrollEl.scrollLeft < maxScrollLeft - 1
          ) {
            return;
          }
        }

        const vScrollEls = findVerticalScrollContainers(targetEl);
        if (vScrollEls.length > 0) {
          if (dy === null) {
            return;
          }
          for (const scrollEl of vScrollEls) {
            const maxScrollTop = scrollEl.scrollHeight - scrollEl.clientHeight;
            const atTopPullingDown = dy > 0 && scrollEl.scrollTop <= 0;
            const atBottomPullingUp =
              dy < 0 && scrollEl.scrollTop >= maxScrollTop - 1;
            if (!atTopPullingDown && !atBottomPullingUp) {
              return;
            }
          }
        }
        if (e.cancelable) {
          e.preventDefault();
        }
      };
      touchEndHandler = () => {
        resetTouchTracking();
      };
      document.addEventListener("touchmove", touchMoveHandler, {
        passive: false
      });
      document.addEventListener("touchcancel", touchEndHandler, {
        passive: true
      });
    } else {
      savedBodyOverflow = document.body.style.overflow;
      savedBodyPaddingRight = document.body.style.paddingRight;
      const scrollbarWidth =
        typeof window !== "undefined"
          ? Math.max(0, window.innerWidth - document.documentElement.clientWidth)
          : 0;
      if (scrollbarWidth > 0) {
        const computedPaddingRight =
          parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
        document.body.style.paddingRight = `${computedPaddingRight + scrollbarWidth}px`;
      }
      document.body.style.overflow = "hidden";
      bodyOverflowLocked = true;
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLockCount = Math.max(0, activeLockCount - 1);
    if (activeLockCount === 0) {
      resetTouchTracking();
      if (touchMoveHandler) {
        document.removeEventListener("touchmove", touchMoveHandler);
        touchMoveHandler = null;
      }
      if (touchEndHandler) {
        document.removeEventListener("touchcancel", touchEndHandler);
        touchEndHandler = null;
      }
      if (bodyOverflowLocked) {
        document.body.style.overflow = savedBodyOverflow ?? "";
        document.body.style.paddingRight = savedBodyPaddingRight ?? "";
        savedBodyOverflow = null;
        savedBodyPaddingRight = null;
        bodyOverflowLocked = false;
      }
    }
  };
}

export function __resetModalLockForTests(): void {
  if (typeof document !== "undefined") {
    if (touchMoveHandler) {
      document.removeEventListener("touchmove", touchMoveHandler);
    }
    if (touchEndHandler) {
      document.removeEventListener("touchcancel", touchEndHandler);
    }
    if (bodyOverflowLocked) {
      document.body.style.overflow = savedBodyOverflow ?? "";
      document.body.style.paddingRight = savedBodyPaddingRight ?? "";
    }
  }
  resetTouchTracking();
  activeLockCount = 0;
  savedBodyOverflow = null;
  savedBodyPaddingRight = null;
  bodyOverflowLocked = false;
  touchMoveHandler = null;
  touchEndHandler = null;
}

export function useSafeModalViewport(open: boolean): SafeModalViewport {
  const [viewport, setViewport] = useState<SafeModalViewport>(
    INITIAL_VIEWPORT_STATE
  );

  useEffect(() => {
    if (!open || typeof window === "undefined") {
      setViewport((prev) =>
        !prev.keyboardOpen &&
        prev.maxCardHeight === null &&
        prev.bottomInset === 0
          ? prev
          : INITIAL_VIEWPORT_STATE
      );
      return;
    }

    const releaseLock = acquireModalScrollLock();
    const vp = window.visualViewport;
    let closeTimer: number | null = null;
    let wasKeyboardOpen = false;

    const clearCloseTimer = () => {
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
    };

    const syncViewport = () => {
      if (!vp) {
        setViewport((prev) =>
          !prev.keyboardOpen &&
          prev.maxCardHeight === null &&
          prev.bottomInset === 0
            ? prev
            : INITIAL_VIEWPORT_STATE
        );
        return;
      }

      const rawDiff = window.innerHeight - vp.height;
      const keyboardOpen = rawDiff > 110;
      if (keyboardOpen) {
        clearCloseTimer();
        wasKeyboardOpen = true;
        const nextMaxCardHeight = Math.min(
          Math.floor(vp.height - 16),
          Math.max(160, Math.floor(vp.height - 48))
        );
        const nextBottomInset = Math.max(
          0,
          Math.round(window.innerHeight - vp.height - Math.max(0, vp.offsetTop))
        );
        setViewport((prev) =>
          prev.keyboardOpen &&
          prev.maxCardHeight === nextMaxCardHeight &&
          prev.bottomInset === nextBottomInset
            ? prev
            : {
                keyboardOpen: true,
                maxCardHeight: nextMaxCardHeight,
                bottomInset: nextBottomInset
              }
        );
        return;
      }

      if (wasKeyboardOpen) {
        if (closeTimer === null) {
          closeTimer = window.setTimeout(() => {
            closeTimer = null;
            wasKeyboardOpen = false;
            setViewport(INITIAL_VIEWPORT_STATE);
          }, 150);
        }
        return;
      }

      setViewport((prev) =>
        !prev.keyboardOpen &&
        prev.maxCardHeight === null &&
        prev.bottomInset === 0
          ? prev
          : INITIAL_VIEWPORT_STATE
      );
    };

    syncViewport();
    if (vp) {
      vp.addEventListener("resize", syncViewport);
      vp.addEventListener("scroll", syncViewport);
    }

    return () => {
      clearCloseTimer();
      releaseLock();
      if (vp) {
        vp.removeEventListener("resize", syncViewport);
        vp.removeEventListener("scroll", syncViewport);
      }
    };
  }, [open]);

  return viewport;
}
