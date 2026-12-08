"use client";

import { useEffect, useRef } from "react";

/**
 * Scroll-driven 3D backdrop for the landing page: a perspective grid that slides
 * away as you scroll, two parallax orbs and a wireframe ring that turns with the
 * page. Transform-only, rAF-throttled, and silent for reduced-motion visitors.
 */
export default function ScrollScene() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;

    const paint = () => {
      frame = 0;
      const node = ref.current;
      if (!node) return;
      const max = Math.max(document.body.scrollHeight - window.innerHeight, 1);
      node.style.setProperty("--sy", String(window.scrollY));
      node.style.setProperty("--p", String(Math.min(window.scrollY / max, 1)));
    };

    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(paint);
    };

    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="scene" ref={ref} aria-hidden>
      <div className="scene-grid" />
      <div className="scene-ring" />
      <div className="scene-orb orb-a" />
      <div className="scene-orb orb-b" />
    </div>
  );
}
