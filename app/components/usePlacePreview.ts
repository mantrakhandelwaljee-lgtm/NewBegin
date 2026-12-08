"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Stop } from "@/lib/types";
import type { PreviewTarget } from "./PlacePreviewCard";

const OPEN_DELAY_MS = 80;
const CLOSE_DELAY_MS = 140;

/**
 * Coordinates hover and keyboard-focus place previews for route stops,
 * keeping timers, scroll dismissal, and Escape handling in one place.
 */
export function usePlacePreview() {
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerInteracting = useRef(false);

  const clearTimers = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const hidePreview = useCallback(() => {
    clearTimers();
    setPreviewTarget(null);
  }, [clearTimers]);

  const scheduleClose = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setPreviewTarget(null), CLOSE_DELAY_MS);
  }, []);

  const keepPreviewOpen = useCallback(() => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const showPreview = useCallback(
    (stop: Stop, index: number, total: number, element: HTMLElement | null | undefined, meta?: string) => {
      if (!element) return;
      if (closeTimer.current) {
        clearTimeout(closeTimer.current);
        closeTimer.current = null;
      }
      if (openTimer.current) clearTimeout(openTimer.current);
      const rect = element.getBoundingClientRect();
      openTimer.current = setTimeout(() => {
        setPreviewTarget({
          stop,
          index,
          total,
          meta,
          rect: {
            top: rect.top,
            left: rect.left,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          },
        });
      }, OPEN_DELAY_MS);
    },
    [],
  );

  const markPointerDown = useCallback(() => {
    pointerInteracting.current = true;
    setTimeout(() => {
      pointerInteracting.current = false;
    }, 0);
  }, []);

  const showPreviewOnFocus = useCallback(
    (stop: Stop, index: number, total: number, element: HTMLElement, meta?: string) => {
      if (pointerInteracting.current) return;
      showPreview(stop, index, total, element, meta);
    },
    [showPreview],
  );

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    if (!previewTarget) return;
    const onScroll = () => hidePreview();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") hidePreview();
    };
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [previewTarget, hidePreview]);

  return {
    previewTarget,
    showPreview,
    showPreviewOnFocus,
    markPointerDown,
    scheduleClose,
    keepPreviewOpen,
    hidePreview,
  };
}

