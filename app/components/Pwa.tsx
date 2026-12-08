"use client";

import { useEffect } from "react";

/** Registers the service worker after first paint, so it never competes with the app. */
export default function Pwa() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const timer = setTimeout(() => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // offline support is a bonus; a failure here must not affect the app
      });
    }, 1800);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
