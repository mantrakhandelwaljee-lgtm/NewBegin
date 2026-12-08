"use client";

import type { IconName } from "@/lib/types";

export type { IconName };

type Props = { name: IconName; size?: number; className?: string; strokeWidth?: number };

const PATHS: Record<IconName, React.ReactNode> = {
  car: (
    <>
      <path d="M4 15.5V12l1.8-3.6A2 2 0 0 1 7.6 7h8.8a2 2 0 0 1 1.8 1.4L20 12v3.5" />
      <path d="M4 12h16" />
      <circle cx="7.5" cy="16.6" r="1.9" />
      <circle cx="16.5" cy="16.6" r="1.9" />
    </>
  ),
  bus: (
    <>
      <rect x="5" y="4" width="14" height="13" rx="2.6" />
      <path d="M5 10.5h14" />
      <path d="M8 7.4h8" />
      <circle cx="8.6" cy="18.4" r="1.5" />
      <circle cx="15.4" cy="18.4" r="1.5" />
    </>
  ),
  train: (
    <>
      <rect x="6" y="3.6" width="12" height="13" rx="3" />
      <path d="M6 10.4h12" />
      <path d="M9.4 13.4h.01M14.6 13.4h.01" />
      <path d="M8.6 20l2-3.4M15.4 20l-2-3.4" />
      <path d="M7 20h10" />
    </>
  ),
  plane: (
    <>
      <path d="M20.8 3.2 3.6 10.4l5.9 2.3L12 19.1l3.2-4.9 5.6-11Z" />
      <path d="M9.5 12.7 20.8 3.2" />
    </>
  ),
  bike: (
    <>
      <circle cx="6" cy="16.8" r="3.2" />
      <circle cx="18" cy="16.8" r="3.2" />
      <path d="M6 16.8 10 10h4.6l3.4 6.8" />
      <path d="M10 10h4" />
    </>
  ),
  walk: (
    <>
      <circle cx="13" cy="4.6" r="1.9" />
      <path d="M13 7.6 10.8 12l2.4 2.4.8 5.2" />
      <path d="M10.9 11.8 7.4 13.7" />
      <path d="M13.3 14.2 17 12.3" />
    </>
  ),
  bed: (
    <>
      <path d="M3 18.5v-8" />
      <path d="M21 18.5v-4.2a2 2 0 0 0-2-2H3" />
      <path d="M6.6 12.3V9.6A1.6 1.6 0 0 1 8.2 8h2.6a1.6 1.6 0 0 1 1.6 1.6v2.7" />
    </>
  ),
  food: (
    <>
      <path d="M7 3.4v6.6a2 2 0 0 0 4 0V3.4" />
      <path d="M9 12v8.6" />
      <path d="M17 3.4c1.6 1.6 2.2 3.2 2.2 5.2s-.6 3-2.2 4v8" />
    </>
  ),
  ticket: (
    <>
      <path d="M4 8.6A2.6 2.6 0 0 1 6.6 6h10.8A2.6 2.6 0 0 1 20 8.6v.9a2.1 2.1 0 0 0 0 5v.9a2.6 2.6 0 0 1-2.6 2.6H6.6A2.6 2.6 0 0 1 4 15.4v-.9a2.1 2.1 0 0 0 0-5v-.9Z" />
      <path d="M13.4 8v8" strokeDasharray="2 2.4" />
    </>
  ),
  bag: (
    <>
      <path d="M5.6 8h12.8l-1 10.6a2 2 0 0 1-2 1.8h-6.8a2 2 0 0 1-2-1.8L5.6 8Z" />
      <path d="M9.2 8V6.6a2.8 2.8 0 0 1 5.6 0V8" />
    </>
  ),
  box: (
    <>
      <path d="M12 3.4 20 7.6v8.8L12 20.6 4 16.4V7.6l8-4.2Z" />
      <path d="M4 7.6 12 12l8-4.4" />
      <path d="M12 12v8.6" />
    </>
  ),
  up: (
    <>
      <path d="M12 19.2V4.8" />
      <path d="M6.2 10.6 12 4.8l5.8 5.8" />
    </>
  ),
  down: (
    <>
      <path d="M12 4.8v14.4" />
      <path d="M17.8 13.4 12 19.2l-5.8-5.8" />
    </>
  ),
  left: (
    <>
      <path d="M19.2 12H4.8" />
      <path d="M10.6 6.2 4.8 12l5.8 5.8" />
    </>
  ),
  right: (
    <>
      <path d="M4.8 12h14.4" />
      <path d="M13.4 17.8 19.2 12l-5.8-5.8" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11.4" height="11.4" rx="2.6" />
      <path d="M6.6 15H6a2.6 2.6 0 0 1-2.6-2.6V6A2.6 2.6 0 0 1 6 3.4h6.4A2.6 2.6 0 0 1 15 6v.6" />
    </>
  ),
  check: <path d="M4.8 12.4 9.6 17.2 19.2 6.4" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4.1" />
      <path d="M12 2.6v2M12 19.4v2M2.6 12h2M19.4 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
    </>
  ),
  moon: <path d="M20.2 14.6A8.6 8.6 0 0 1 9.4 3.8a8.6 8.6 0 1 0 10.8 10.8Z" />,
  close: <path d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3.3" />
      <path d="M3.4 19.2a5.6 5.6 0 0 1 11.2 0" />
      <path d="M16.2 5.4a3.3 3.3 0 0 1 0 6.4" />
      <path d="M17.8 13.6a5.6 5.6 0 0 1 2.9 5.6" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.6" />
    </>
  ),
  spark: <path d="M12 3.2 13.9 8.4 19.2 10.3 13.9 12.2 12 17.4 10.1 12.2 4.8 10.3 10.1 8.4 12 3.2Z" />,
  download: (
    <>
      <path d="M12 3.4v10.8" />
      <path d="M7.6 10.2 12 14.6l4.4-4.4" />
      <path d="M4.4 19.4h15.2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.6" y="5" width="16.8" height="15.4" rx="3" />
      <path d="M3.6 10h16.8" />
      <path d="M8.2 3.2v3.4M15.8 3.2v3.4" />
    </>
  ),
  route: (
    <>
      <circle cx="6" cy="18" r="2.3" />
      <circle cx="18" cy="6" r="2.3" />
      <path d="M7.9 16.4 16.1 7.6" strokeDasharray="2.4 3" />
    </>
  ),
  qr: (
    <>
      <rect x="3.6" y="3.6" width="6.4" height="6.4" rx="1.6" />
      <rect x="14" y="3.6" width="6.4" height="6.4" rx="1.6" />
      <rect x="3.6" y="14" width="6.4" height="6.4" rx="1.6" />
      <path d="M14 14h2.6v2.6H14zM18.2 18.2h2.2V20h-2.2zM14 18.6v1.8M18.4 14h1.9" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20h4.2L19 9.2a2.1 2.1 0 0 0 0-3L17.8 5a2.1 2.1 0 0 0-3 0L4 15.8V20Z" />
      <path d="M13.6 6.4l4 4" />
    </>
  ),
  arrowUpRight: (
    <>
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </>
  ),
};

/** One stroke-icon family, 24px grid, currentColor, so nothing renders as an emoji. */
export default function Icon({ name, size = 18, className = "", strokeWidth = 1.7 }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
