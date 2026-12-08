"use client";

import { useEffect, useRef } from "react";

/**
 * Pointer-only 3D tilt. It is deliberately disabled for touch and for reduced motion:
 * on a phone a card that leans under your thumb just fights the scroll.
 */
export default function Tilt({
  children,
  className = "",
  strength = 6,
}: {
  children: React.ReactNode;
  className?: string;
  strength?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const enabled = useRef(false);

  useEffect(() => {
    enabled.current =
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  function onMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!enabled.current || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    ref.current.style.setProperty("--ry", `${(x * strength * 2).toFixed(2)}deg`);
    ref.current.style.setProperty("--rx", `${(-y * strength * 2).toFixed(2)}deg`);
  }

  function onLeave() {
    ref.current?.style.setProperty("--rx", "0deg");
    ref.current?.style.setProperty("--ry", "0deg");
  }

  return (
    <div ref={ref} className={`tilt ${className}`} onPointerMove={onMove} onPointerLeave={onLeave}>
      {children}
    </div>
  );
}
