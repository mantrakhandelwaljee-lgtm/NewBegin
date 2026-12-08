"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatPaise } from "@/lib/money";
import Icon, { type IconName } from "./icons";

export function Money({
  paise,
  signed = false,
  className = "",
  currency = "INR",
}: {
  paise: number;
  signed?: boolean;
  className?: string;
  currency?: string;
}) {
  const prefix = signed && paise > 0 ? "+" : "";
  return (
    <span className={`money ${className}`}>
      {prefix}
      {formatPaise(paise, currency)}
    </span>
  );
}

/** Counts a balance into view. Skipped entirely for reduced-motion visitors. */
export function CountUp({
  paise,
  className = "",
  currency = "INR",
}: {
  paise: number;
  className?: string;
  currency?: string;
}) {
  const [shown, setShown] = useState(paise);
  const from = useRef(paise);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(paise);
      from.current = paise;
      return;
    }
    const start = performance.now();
    const origin = from.current;
    const delta = paise - origin;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 620);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(origin + delta * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    from.current = paise;
    return () => cancelAnimationFrame(frame);
  }, [paise]);

  return <span className={`money ${className}`}>{formatPaise(shown, currency)}</span>;
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
  group = false,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  htmlFor?: string;
  group?: boolean;
}) {
  const labelId = useId();
  const hintId = `${htmlFor ?? labelId}-hint`;
  const isGroup = group || !htmlFor;
  return (
    <div
      className="col"
      style={{ gap: 5 }}
      role={isGroup ? "group" : undefined}
      aria-labelledby={isGroup ? labelId : undefined}
      aria-describedby={!htmlFor && hint ? hintId : undefined}
    >
      <div className="field">
        {htmlFor ? (
          <label className="label" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <span id={labelId} className="label">
            {label}
          </span>
        )}
        {children}
      </div>
      {hint ? (
        <p id={hintId} className="tiny muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onDone, 4200);
    return () => clearTimeout(timer);
  }, [message, onDone]);

  if (!message) return null;
  return (
    <div className="toast" role="status">
      {message}
    </div>
  );
}

export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const headingId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open || !mounted || !dialog.current) return;
    const pane = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const controls = () => Array.from(pane.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])"))
      .filter((element) => element.getClientRects().length && !element.hidden);
    // Focus the first field where possible; keep keyboard navigation inside the sheet.
    (pane.querySelector<HTMLElement>("input:not(:disabled), select:not(:disabled), textarea:not(:disabled)") ?? controls()[0] ?? pane).focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); close.current(); }
      if (event.key !== "Tab") return;
      const items = controls(), first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); pane.focus(); return; }
      if (!pane.contains(document.activeElement) || (!event.shiftKey && document.activeElement === last)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [open, mounted]);

  if (!open || !mounted) return null;
  // Portalled to <body>: an animated ancestor must never become the containing block
  // for a fixed sheet, or it silently loses the phone's full width.
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <div
        className="sheet"
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-head">
          <h2 id={headingId}>{title}</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const CONFETTI_COLOURS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

/** Fires once when a trip closes. Pure CSS pieces, no canvas, no dependency. */
export function Confetti({ show, onDone }: { show: boolean; onDone: () => void }) {
  const pieces = useMemo(() => {
    if (!show) return [];
    return Array.from({ length: 26 }, (_, index) => ({
      left: `${4 + Math.random() * 92}%`,
      delay: `${Math.random() * 0.5}s`,
      drift: `${(Math.random() - 0.5) * 150}px`,
      spin: `${180 + Math.random() * 720}deg`,
      colour: CONFETTI_COLOURS[index % CONFETTI_COLOURS.length],
      height: `${10 + Math.random() * 10}px`,
      width: `${6 + Math.random() * 5}px`,
    }));
  }, [show]);

  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(onDone, 2600);
    return () => clearTimeout(timer);
  }, [show, onDone]);

  if (!show) return null;
  return (
    <div className="confetti" aria-hidden>
      {pieces.map((piece, index) => (
        <i
          key={index}
          style={
            {
              left: piece.left,
              width: piece.width,
              height: piece.height,
              "--delay": piece.delay,
              "--drift": piece.drift,
              "--spin": piece.spin,
              "--colour": piece.colour,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function Empty({
  title,
  body,
  icon = "spark",
}: {
  title: string;
  body: string;
  icon?: IconName;
}) {
  return (
    <div className="empty">
      <p aria-hidden style={{ marginBottom: 10, opacity: 0.7 }}>
        <Icon name={icon} size={26} />
      </p>
      <p style={{ fontWeight: 650, color: "var(--ink)", marginBottom: 4 }}>{title}</p>
      <p className="small">{body}</p>
    </div>
  );
}
