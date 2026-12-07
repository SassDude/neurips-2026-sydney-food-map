"use client";

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { blurActiveElement, useSafeModalViewport } from "@/lib/modal-lock";

export const MODAL_LAYERS = {
  sheet: "z-50",
  lightbox: "z-[60]",
  modal: "z-[70]",
  priority: "z-[75]",
  auth: "z-[80]"
} as const;

export type ModalLayer = keyof typeof MODAL_LAYERS;

export type ModalPlacement = "center" | "bottom-sheet" | "drawer-right" | "top";

const PLACEMENT_CLASSES: Record<ModalPlacement, string> = {
  center: "flex items-center justify-center p-4",
  "bottom-sheet": "flex items-end sm:items-center justify-center p-0 sm:p-4",
  "drawer-right": "flex items-end sm:items-stretch sm:justify-end p-0",
  top: "flex items-start justify-center p-4 pt-16 sm:pt-20"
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
  layer = "modal",
  placement = "center",
  wrapperClassName,
  backdropClassName = "bg-ink/55 sm:bg-ink/45 sm:backdrop-blur-[3px]",
  backdropAriaLabel,
  dismissDisabled = false,
  closeOnEscape = true,
  adjustForKeyboard = true,
  children
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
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
  const pointerDownOnBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissDisabledRef = useRef(dismissDisabled);
  dismissDisabledRef.current = dismissDisabled;

  const visualViewport = useSafeModalViewport(open);

  useEffect(() => {
    if (!open || !closeOnEscape || typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !dismissDisabledRef.current) {
        blurActiveElement();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closeOnEscape]);

  if (!open) return null;

  const handleClose = () => {
    blurActiveElement();
    onCloseRef.current();
  };

  const keyboardPaddingBottom =
    adjustForKeyboard && visualViewport.bottomInset > 0
      ? visualViewport.bottomInset +
        (placement === "center" || placement === "top" ? 16 : 0)
      : 0;

  const modalNode = (
    <div
      data-modal-shell="true"
      style={
        keyboardPaddingBottom > 0
          ? { paddingBottom: `${keyboardPaddingBottom}px` }
          : undefined
      }
      className={[
        "fixed inset-0",
        MODAL_LAYERS[layer],
        "isolate overflow-hidden",
        PLACEMENT_CLASSES[placement],
        wrapperClassName
      ]
        .filter(Boolean)
        .join(" ")}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        data-modal-backdrop="true"
        tabIndex={-1}
        aria-label={backdropAriaLabel ?? `Close ${ariaLabel}`}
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
