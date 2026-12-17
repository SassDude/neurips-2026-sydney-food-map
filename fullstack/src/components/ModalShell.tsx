"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { blurActiveElement, useSafeModalViewport } from "@/lib/modal-lock";

const activeModalStack: Array<{ id: string; weight: number }> = [];

function getTopModalId(): string | null {
  if (activeModalStack.length === 0) return null;
  let best = activeModalStack[0];
  for (let i = 1; i < activeModalStack.length; i += 1) {
    const entry = activeModalStack[i];
    if (entry.weight >= best.weight) {
      best = entry;
    }
  }
  return best.id;
}

export function hasOpenModal(): boolean {
  return activeModalStack.length > 0;
}

function syncModalStackInert() {
  if (typeof document === "undefined") return;
  const hasOpenModals = activeModalStack.length > 0;
  const appShell = document.querySelector<HTMLElement>('[data-app-shell="true"]');
  if (appShell) {
    if (hasOpenModals) {
      appShell.setAttribute("aria-hidden", "true");
      appShell.setAttribute("inert", "");
    } else {
      appShell.removeAttribute("aria-hidden");
      appShell.removeAttribute("inert");
    }
  }
  const topId = getTopModalId();
  document
    .querySelectorAll<HTMLElement>('[data-modal-shell="true"]')
    .forEach((portal) => {
      if (topId !== null && portal.dataset.modalId !== topId) {
        portal.setAttribute("aria-hidden", "true");
        portal.setAttribute("inert", "");
      } else {
        portal.removeAttribute("aria-hidden");
        portal.removeAttribute("inert");
      }
    });
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  "iframe",
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]'
].join(", ");

function getFocusableDescendants(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      el.dataset.modalBackdrop !== "true" &&
      el.getClientRects().length > 0 &&
      window.getComputedStyle(el).visibility !== "hidden"
  );
}

export const MODAL_LAYERS = {
  sheet: "z-50",
  lightbox: "z-[60]",
  modal: "z-[70]",
  priority: "z-[75]",
  auth: "z-[80]"
} as const;

export type ModalLayer = keyof typeof MODAL_LAYERS;

const MODAL_LAYER_WEIGHTS: Record<ModalLayer, number> = {
  sheet: 50,
  lightbox: 60,
  modal: 70,
  priority: 75,
  auth: 80
};

export type ModalPlacement = "center" | "bottom-sheet" | "drawer-right" | "top";

const PLACEMENT_CLASSES: Record<ModalPlacement, string> = {
  center:
    "flex items-center justify-center p-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]",
  "bottom-sheet":
    "flex items-end sm:items-center justify-center p-0 sm:p-4 [@media(max-height:500px)]:sm:p-2 sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))]",
  "drawer-right": "flex items-end sm:items-stretch sm:justify-end p-0",
  top: "flex items-start justify-center p-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(4rem,env(safe-area-inset-top))] sm:pt-20"
};

export interface ModalShellRenderProps {
  maxCardHeight: number | null;
  keyboardOpen: boolean;
  handleClose: () => void;
}

export function ModalShell({
  open,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  layer = "modal",
  placement = "center",
  wrapperClassName,
  backdropClassName = "bg-black/55 sm:bg-black/45 dark:bg-black/75 sm:backdrop-blur-[3px]",
  backdropAriaLabel,
  dismissDisabled = false,
  closeOnEscape = true,
  adjustForKeyboard = true,
  children
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  layer?: ModalLayer;
  placement?: ModalPlacement;
  wrapperClassName?: string;
  backdropClassName?: string;
  backdropAriaLabel?: string;
  dismissDisabled?: boolean;
  closeOnEscape?: boolean;
  adjustForKeyboard?: boolean;
  children:
    | React.ReactNode
    | ((props: ModalShellRenderProps) => React.ReactNode);
}) {
  const modalId = useId();
  const [mounted, setMounted] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const restoreFocusRafRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const dismissDisabledRef = useRef(dismissDisabled);
  const closeOnEscapeRef = useRef(closeOnEscape);

  useEffect(() => {
    onCloseRef.current = onClose;
    dismissDisabledRef.current = dismissDisabled;
    closeOnEscapeRef.current = closeOnEscape;
  });

  const visualViewport = useSafeModalViewport(open);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open || !mounted) return;
    if (restoreFocusRafRef.current !== null) {
      cancelAnimationFrame(restoreFocusRafRef.current);
      restoreFocusRafRef.current = null;
    }
    // Capture previous activeElement BEFORE syncModalStackInert() marks the background inert
    previousFocusRef.current =
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    activeModalStack.push({
      id: modalId,
      weight: MODAL_LAYER_WEIGHTS[layer]
    });
    syncModalStackInert();
    if (
      typeof document !== "undefined" &&
      containerRef.current &&
      !containerRef.current.contains(document.activeElement)
    ) {
      containerRef.current.focus({ preventScroll: true });
    }
    return () => {
      if (restoreFocusRafRef.current !== null) {
        cancelAnimationFrame(restoreFocusRafRef.current);
        restoreFocusRafRef.current = null;
      }
      let idx = -1;
      for (let i = activeModalStack.length - 1; i >= 0; i -= 1) {
        if (activeModalStack[i].id === modalId) {
          idx = i;
          break;
        }
      }
      if (idx !== -1) activeModalStack.splice(idx, 1);
      syncModalStackInert();
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      restoreFocusRafRef.current = requestAnimationFrame(() => {
        restoreFocusRafRef.current = null;
        if (prev && prev.isConnected && !prev.closest("[inert]")) {
          prev.focus({ preventScroll: true });
          return;
        }
        if (activeModalStack.length > 0) {
          const topId = getTopModalId();
          const topPortal = Array.from(
            document.querySelectorAll<HTMLElement>('[data-modal-shell="true"]')
          ).find((el) => el.dataset.modalId === topId);
          if (topPortal && !topPortal.contains(document.activeElement)) {
            topPortal.focus({ preventScroll: true });
          }
        } else {
          document.getElementById("main-content")?.focus({ preventScroll: true });
        }
      });
    };
  }, [open, mounted, modalId, layer]);

  useEffect(() => {
    if (!open || !mounted || typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if (getTopModalId() !== modalId) return;
      if (e.key === "Escape") {
        if (closeOnEscapeRef.current && !dismissDisabledRef.current) {
          e.preventDefault();
          blurActiveElement();
          onCloseRef.current();
        }
        return;
      }
      if (e.key === "Tab" && containerRef.current) {
        const focusables = getFocusableDescendants(containerRef.current);
        if (focusables.length === 0) {
          e.preventDefault();
          containerRef.current.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        if (!active || !containerRef.current.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus({ preventScroll: true });
          return;
        }
        if (e.shiftKey) {
          if (active === first || active === containerRef.current) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (active === containerRef.current) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        } else if (active === last) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, mounted, modalId]);

  // Conditional sheets unmount on close. Leave their focus restoration scheduled.
  // Reopening the same shell cancels it in the stack effect above.

  if (!open || !mounted) return null;

  const handleClose = () => {
    blurActiveElement();
    onCloseRef.current();
  };

  const keyboardPaddingBottom =
    adjustForKeyboard && visualViewport.bottomInset > 0
      ? visualViewport.bottomInset +
        (placement === "center" || placement === "top" ? 16 : 0)
      : 0;

  const placementClass =
    placement === "top" && adjustForKeyboard && visualViewport.keyboardOpen
      ? "flex items-start justify-center p-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-3 sm:pt-20"
      : PLACEMENT_CLASSES[placement];

  const modalNode = (
    <div
      ref={containerRef}
      data-modal-shell="true"
      data-modal-id={modalId}
      tabIndex={-1}
      style={
        keyboardPaddingBottom > 0
          ? { paddingBottom: `${keyboardPaddingBottom}px` }
          : undefined
      }
      className={[
        "fixed inset-0",
        MODAL_LAYERS[layer],
        "isolate overflow-hidden",
        placementClass,
        "focus:outline-none",
        wrapperClassName
      ]
        .filter(Boolean)
        .join(" ")}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      aria-label={ariaLabelledBy ? undefined : ariaLabel}
    >
      <button
        type="button"
        data-modal-backdrop="true"
        tabIndex={-1}
        aria-hidden="true"
        aria-label={
          backdropAriaLabel ?? (ariaLabel ? `Close ${ariaLabel}` : "Close dialog")
        }
        className={`fixed inset-0 z-0 cursor-pointer border-0 p-0 touch-none ${backdropClassName}`}
        onPointerDown={() => {
          pointerDownOnBackdropRef.current = true;
        }}
        onPointerCancel={() => {
          pointerDownOnBackdropRef.current = false;
        }}
        onClick={(e) => {
          const startedOnBackdrop = pointerDownOnBackdropRef.current;
          pointerDownOnBackdropRef.current = false;
          if ((e.detail === 0 || startedOnBackdrop) && !dismissDisabled) {
            handleClose();
          }
        }}
      />
      {typeof children === "function"
        ? children({
            maxCardHeight: adjustForKeyboard
              ? visualViewport.maxCardHeight
              : null,
            keyboardOpen: visualViewport.keyboardOpen,
            handleClose
          })
        : children}
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(modalNode, document.body)
    : modalNode;
}
