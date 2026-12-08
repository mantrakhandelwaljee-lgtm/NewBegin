"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cachedPlacePreview, fetchPlacePreview, type PlacePreview } from "@/lib/place-preview";
import type { Stop } from "@/lib/types";
import Icon from "./icons";

export interface PreviewTarget {
  stop: Stop;
  index: number;
  total: number;
  meta?: string;
  rect: { top: number; left: number; right: number; bottom: number; width: number; height: number };
}

const CARD_WIDTH = 304;
const VIEWPORT_PAD = 12;

export default function PlacePreviewCard({
  target,
  place,
  onKeepOpen,
  onClose,
}: {
  target: PreviewTarget | null;
  place?: { src?: string; alt: string; description: string };
  onKeepOpen: () => void;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [preview, setPreview] = useState<PlacePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 12, left: 12 });

  useEffect(() => {
    setMounted(true);
  }, []);

  const stopName = place?.src ? "" : target?.stop.name ?? "";

  useEffect(() => {
    setImageReady(false);
    setImageBroken(false);
    if (!stopName) {
      setPreview(null);
      setLoading(false);
      return;
    }

    const hit = cachedPlacePreview(stopName);
    if (hit !== undefined) {
      setPreview(hit);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setPreview(null);
    setLoading(true);
    fetchPlacePreview(stopName, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setPreview(result);
      setLoading(false);
    });
    return () => controller.abort();
  }, [stopName, place?.src]);

  useLayoutEffect(() => {
    if (!target || !mounted) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardHeight = cardRef.current?.offsetHeight ?? 290;
    const width = Math.min(CARD_WIDTH, vw - VIEWPORT_PAD * 2);
    const { rect } = target;

    let left: number;
    let top: number;

    if (vw - rect.right >= width + 16) {
      left = rect.right + 12;
      top = Math.min(Math.max(VIEWPORT_PAD, rect.top - 8), Math.max(VIEWPORT_PAD, vh - cardHeight - VIEWPORT_PAD));
    } else if (rect.left >= width + 16) {
      left = rect.left - width - 12;
      top = Math.min(Math.max(VIEWPORT_PAD, rect.top - 8), Math.max(VIEWPORT_PAD, vh - cardHeight - VIEWPORT_PAD));
    } else {
      left = Math.min(Math.max(VIEWPORT_PAD, rect.left), Math.max(VIEWPORT_PAD, vw - width - VIEWPORT_PAD));
      const fitsBelow = rect.bottom + 10 + cardHeight <= vh - VIEWPORT_PAD;
      top = fitsBelow
        ? rect.bottom + 10
        : Math.max(VIEWPORT_PAD, rect.top - cardHeight - 10);
    }

    setCoords({ top, left });
  }, [target, mounted, loading, preview, imageReady]);

  if (!target || !mounted) return null;

  const { stop, index, total, meta } = target;
  const roleLabel = index === 0 ? "Start" : index === total - 1 ? "Destination" : `Stop ${index + 1}`;
  const imageUrl = place?.src ?? preview?.imageUrl;

  return createPortal(
    <aside
      ref={cardRef}
      className="place-preview"
      role="region"
      aria-label={`Preview for ${stop.name}`}
      style={{ top: coords.top, left: coords.left }}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") onKeepOpen();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") onClose();
      }}
    >
      {loading ? (
        <div className="place-preview-media place-preview-skeleton" aria-hidden />
      ) : imageUrl && !imageBroken ? (
        <div className="place-preview-media">
          <img
            src={imageUrl}
            alt={place?.src ? place.alt : preview?.title ?? stop.name}
            className={imageReady ? "is-ready" : ""}
            loading="eager"
            referrerPolicy="no-referrer"
            onLoad={() => setImageReady(true)}
            onError={() => setImageBroken(true)}
          />
          <span className="place-preview-badge">{roleLabel}</span>
        </div>
      ) : (
        <div className="place-preview-media place-preview-fallback">
          <Icon name="pin" size={20} />
          <span className="place-preview-badge">{roleLabel}</span>
        </div>
      )}

      <div className="place-preview-body">
        <div className="place-preview-head">
          <div>
            <h3>{preview?.title || stop.name}</h3>
            {preview?.subtitle ? <p className="place-preview-sub">{preview.subtitle}</p> : null}
          </div>
          {preview?.pageUrl ? (
            <a
              href={preview.pageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="place-preview-link"
              aria-label={`Read about ${preview.title} on Wikipedia`}
              onClick={(event) => event.stopPropagation()}
            >
              Wiki
              <Icon name="arrowUpRight" size={12} />
            </a>
          ) : null}
        </div>

        {loading ? (
          <div className="place-preview-lines" aria-hidden>
            <span />
            <span />
          </div>
        ) : (
          <p className="place-preview-summary">
            {(place?.src && place.description) || preview?.summary || "No place summary found for this stop yet."}
          </p>
        )}

        {meta || (!place?.src && stop.note) ? (
          <div className="place-preview-trip">
            {meta ? <p className="tiny muted">{meta}</p> : null}
            {!place?.src && stop.note ? <p className="place-preview-note">{stop.note}</p> : null}
          </div>
        ) : null}
      </div>
    </aside>,
    document.body,
  );
}

