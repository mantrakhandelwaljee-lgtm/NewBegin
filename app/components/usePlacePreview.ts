"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { Stop } from "@/lib/types";
import type { PreviewTarget } from "./PlacePreviewCard";

export function usePlacePreview() {
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimers = useCallback(() => {
    if (openTimer.current) { clearTimeout(openTimer.current); openTimer.current = null; }
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
  }, []);

  const hidePreview = useCallback(() => {
    clearTimers();
    setPreviewTarget(null);
  }, [clearTimers]);

  const scheduleClose = useCallback(() => {
    if (openTimer.current) { clearTimeout(openTimer.current); openTimer.current = null; }
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setPreviewTarget(null), 140);
  }, []);

  const keepPreviewOpen = useCallback(() => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
  }, []);

  const showPreview = useCallback((stop: Stop, index: number, total: number, element: HTMLElement | null | undefined, meta?: string) => {
    if (!element) return;
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    if (openTimer.current) clearTimeout(openTimer.current);
    const rect = element.getBoundingClientRect();
    openTimer.current = setTimeout(() => {
      setPreviewTarget({
        stop,
        index,
        total,
        meta,
        rect: { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
      });
    }, 80);
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    if (!previewTarget) return;
    const onScroll = () => hidePreview();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") hidePreview(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [previewTarget, hidePreview]);

  return { previewTarget, showPreview, scheduleClose, keepPreviewOpen, hidePreview };
}
