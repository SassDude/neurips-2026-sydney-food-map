"use client";

import { useEffect, useRef } from "react";
import type React from "react";
import { blurActiveElement } from "@/lib/modal-lock";

export interface UseBottomSheetDragOptions {
  enabled: boolean;
  sheetRef: React.RefObject<HTMLDivElement | null>;
  sheetEl?: HTMLDivElement | null;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  dragEls?: Array<HTMLElement | null>;
  onDismiss: () => void;
  thresholdPx?: number;
}

const FORM_OR_NO_DRAG_SELECTOR =
  'input, select, textarea, [data-no-sheet-drag="true"]';
const NON_HANDLE_INTERACTIVE_SELECTOR = "button, a, input, select, textarea";
const DRAG_SLOP_PX = 6;
const DISMISS_DURATION_MS = 180;
const SNAP_DURATION_MS = 200;

export function useBottomSheetDrag(opts: UseBottomSheetDragOptions): void {
  const {
    enabled,
    sheetRef,
    sheetEl,
    scrollRef,
    dragEls,
    onDismiss,
    thresholdPx = 100
  } = opts;

  const onDismissRef = useRef(onDismiss);
  const dragElsRef = useRef(dragEls);

  useEffect(() => {
    onDismissRef.current = onDismiss;
    dragElsRef.current = dragEls;
  });

  useEffect(() => {
    const sheet = sheetEl ?? sheetRef.current;
    if (!enabled || !sheet || typeof window === "undefined") {
      return;
    }

    const backdrop =
      sheet
        .closest('[data-modal-shell="true"]')
        ?.querySelector<HTMLElement>('[data-modal-backdrop="true"]') ?? null;

    let active = false;
    let dragging = false;
    let lockedOut = false;
    let fromScrollOnly = false;
    let isDismissing = false;
    let startX = 0;
    let startY = 0;
    let dragOriginY = 0;
    let startTime = 0;
    let lastY = 0;
    let lastTime = 0;
    let recentVelocity = 0;
    let currentDy = 0;
    let dismissTimer: number | null = null;
    let fallbackResetTimer: number | null = null;
    let snapTimer: number | null = null;
    let suppressClickTimer: number | null = null;
    let clickSuppressor: ((ev: MouseEvent) => void) | null = null;

    const clearTimers = () => {
      if (dismissTimer !== null) {
        window.clearTimeout(dismissTimer);
        dismissTimer = null;
      }
      if (fallbackResetTimer !== null) {
        window.clearTimeout(fallbackResetTimer);
        fallbackResetTimer = null;
      }
      if (snapTimer !== null) {
        window.clearTimeout(snapTimer);
        snapTimer = null;
      }
    };

    const clearClickSuppressor = () => {
      if (suppressClickTimer !== null) {
        window.clearTimeout(suppressClickTimer);
        suppressClickTimer = null;
      }
      if (clickSuppressor) {
        sheet.removeEventListener("click", clickSuppressor, true);
        clickSuppressor = null;
      }
    };

    const armClickSuppressor = () => {
      clearClickSuppressor();
      clickSuppressor = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
        clearClickSuppressor();
      };
      sheet.addEventListener("click", clickSuppressor, true);
    };

    const resetSheetStyle = () => {
      sheet.style.transition = "";
      sheet.style.transform = "";
      sheet.style.willChange = "";
      if (backdrop) {
        backdrop.style.transition = "";
        backdrop.style.opacity = "";
      }
    };

    const hasScrolledVerticalAncestor = (targetEl: Element): boolean => {
      let el: HTMLElement | null =
        targetEl instanceof HTMLElement
          ? targetEl
          : targetEl.parentElement ?? null;
      while (el && el !== sheet) {
        if (el.scrollHeight > el.clientHeight + 2) {
          const overflowY = window.getComputedStyle(el).overflowY;
          if (
            (overflowY === "auto" ||
              overflowY === "scroll" ||
              overflowY === "overlay") &&
            el.scrollTop > 2
          ) {
            return true;
          }
        }
        el = el.parentElement;
      }
      return false;
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (isDismissing) return;
      if (e.touches.length !== 1) return;

      clearClickSuppressor();

      const target =
        e.target instanceof Element
          ? e.target
          : e.target instanceof Node
            ? e.target.parentElement
            : null;
      if (!target) return;

      const explicitEls = dragElsRef.current ?? [];
      const inDragEl = explicitEls.some(
        (el) => el !== null && el.contains(target)
      );

      if (target.closest(FORM_OR_NO_DRAG_SELECTOR)) {
        return;
      }
      if (!inDragEl && target.closest(NON_HANDLE_INTERACTIVE_SELECTOR)) {
        return;
      }

      const scrollEl = scrollRef?.current ?? null;
      const inScrollEl = Boolean(scrollEl && scrollEl.contains(target));

      if (!inDragEl && !inScrollEl) {
        return;
      }

      if (!inDragEl && hasScrolledVerticalAncestor(target)) {
        return;
      }

      if (inScrollEl && !inDragEl && scrollEl && scrollEl.scrollTop > 0) {
        return;
      }

      clearTimers();

      const touch = e.touches[0];
      active = true;
      dragging = false;
      lockedOut = false;
      fromScrollOnly = inScrollEl && !inDragEl;
      startX = touch.clientX;
      startY = touch.clientY;
      dragOriginY = touch.clientY;
      startTime = Date.now();
      lastY = 0;
      lastTime = startTime;
      recentVelocity = 0;
      currentDy = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!active || lockedOut) return;
      if (e.touches.length !== 1) {
        active = false;
        lockedOut = true;
        if (dragging) {
          dragging = false;
          currentDy = 0;
          lastY = 0;
          recentVelocity = 0;
          clearClickSuppressor();
          resetSheetStyle();
        }
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (!dragging) {
        if (Math.abs(dx) > DRAG_SLOP_PX && Math.abs(dx) >= Math.abs(dy)) {
          lockedOut = true;
          return;
        }
        if (dy < -DRAG_SLOP_PX) {
          lockedOut = true;
          return;
        }
        const scrollEl = scrollRef?.current ?? null;
        const target =
          e.target instanceof Element
            ? e.target
            : e.target instanceof Node
              ? e.target.parentElement
              : null;
        if (
          fromScrollOnly &&
          ((scrollEl && scrollEl.scrollTop > 0) ||
            (target && hasScrolledVerticalAncestor(target)))
        ) {
          lockedOut = true;
          return;
        }
        if (dy > DRAG_SLOP_PX && dy > Math.abs(dx)) {
          dragging = true;
          dragOriginY = touch.clientY;
          armClickSuppressor();
          sheet.style.transition = "none";
          sheet.style.willChange = "transform";
        } else {
          return;
        }
      }

      if (e.cancelable) {
        e.preventDefault();
      }
      const offset = Math.max(0, touch.clientY - dragOriginY);
      const now = Date.now();
      const dt = Math.max(1, now - lastTime);
      recentVelocity = (offset - lastY) / dt;
      lastY = offset;
      lastTime = now;
      currentDy = offset;
      sheet.style.transform = `translateY(${offset}px)`;
      if (backdrop) {
        backdrop.style.transition = "none";
        backdrop.style.opacity = String(
          Math.max(0.15, 1 - offset / Math.max(260, sheet.offsetHeight || 360))
        );
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length > 0) return;
      if (!active) return;
      active = false;

      if (!dragging) {
        if (sheet.style.transform || sheet.style.transition) {
          resetSheetStyle();
        }
        return;
      }
      dragging = false;

      if (clickSuppressor) {
        suppressClickTimer = window.setTimeout(clearClickSuppressor, 350);
      }

      const elapsed = Math.max(1, Date.now() - startTime);
      const hasRecentMotion = Date.now() - lastTime <= 100;
      const effectiveVelocity = hasRecentMotion
        ? Math.max(currentDy / elapsed, recentVelocity)
        : currentDy / elapsed;
      const shouldDismiss =
        (!hasRecentMotion || recentVelocity >= -0.15) &&
        (currentDy >= thresholdPx || (currentDy >= 48 && effectiveVelocity >= 0.55));

      const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (shouldDismiss) {
        if (prefersReducedMotion) {
          resetSheetStyle();
          blurActiveElement();
          onDismissRef.current();
          return;
        }
        isDismissing = true;
        sheet.style.transition = `transform ${DISMISS_DURATION_MS}ms cubic-bezier(0.32, 0.72, 0, 1)`;
        sheet.style.transform = "translateY(100%)";
        if (backdrop) {
          backdrop.style.transition = `opacity ${DISMISS_DURATION_MS}ms cubic-bezier(0.32, 0.72, 0, 1)`;
          backdrop.style.opacity = "0";
        }
        dismissTimer = window.setTimeout(() => {
          dismissTimer = null;
          blurActiveElement();
          onDismissRef.current();
          fallbackResetTimer = window.setTimeout(() => {
            fallbackResetTimer = null;
            resetSheetStyle();
            isDismissing = false;
          }, 320);
        }, DISMISS_DURATION_MS);
        return;
      }

      if (prefersReducedMotion) {
        resetSheetStyle();
        return;
      }

      sheet.style.transition = `transform ${SNAP_DURATION_MS}ms cubic-bezier(0.32, 0.72, 0, 1)`;
      sheet.style.transform = "translateY(0px)";
      if (backdrop) {
        backdrop.style.transition = `opacity ${SNAP_DURATION_MS}ms cubic-bezier(0.32, 0.72, 0, 1)`;
        backdrop.style.opacity = "1";
      }
      snapTimer = window.setTimeout(() => {
        snapTimer = null;
        resetSheetStyle();
      }, SNAP_DURATION_MS);
    };

    const handleTouchCancel = () => {
      if (!active) return;
      active = false;
      dragging = false;
      lockedOut = false;
      clearTimers();
      clearClickSuppressor();
      resetSheetStyle();
    };

    sheet.addEventListener("touchstart", handleTouchStart, { passive: true });
    sheet.addEventListener("touchmove", handleTouchMove, { passive: false });
    sheet.addEventListener("touchend", handleTouchEnd, { passive: true });
    sheet.addEventListener("touchcancel", handleTouchCancel, { passive: true });

    return () => {
      clearTimers();
      clearClickSuppressor();
      sheet.removeEventListener("touchstart", handleTouchStart);
      sheet.removeEventListener("touchmove", handleTouchMove);
      sheet.removeEventListener("touchend", handleTouchEnd);
      sheet.removeEventListener("touchcancel", handleTouchCancel);
      resetSheetStyle();
    };
  }, [enabled, sheetEl, sheetRef, scrollRef, thresholdPx]);
}
