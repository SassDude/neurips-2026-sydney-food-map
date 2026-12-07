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
let bodyOverflowLocked = false;
let touchMoveHandler: ((e: TouchEvent) => void) | null = null;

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
        if (targetEl?.closest("input, textarea, select")) {
          return;
        }
        const scrollEl = targetEl?.closest<HTMLElement>(
          '[data-modal-scroll="true"]'
        );
        if (scrollEl && scrollEl.scrollHeight > scrollEl.clientHeight + 1) {
          return;
        }
        if (e.cancelable) {
          e.preventDefault();
        }
      };
      document.addEventListener("touchmove", touchMoveHandler, {
        passive: false
      });
    } else {
      savedBodyOverflow = document.body.style.overflow;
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
      if (touchMoveHandler) {
        document.removeEventListener("touchmove", touchMoveHandler);
        touchMoveHandler = null;
      }
      if (bodyOverflowLocked) {
        document.body.style.overflow = savedBodyOverflow ?? "";
        savedBodyOverflow = null;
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
    if (bodyOverflowLocked) {
      document.body.style.overflow = savedBodyOverflow ?? "";
    }
  }
  activeLockCount = 0;
  savedBodyOverflow = null;
  bodyOverflowLocked = false;
  touchMoveHandler = null;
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
        const nextMaxCardHeight = Math.max(220, Math.round(vp.height) - 24);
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
