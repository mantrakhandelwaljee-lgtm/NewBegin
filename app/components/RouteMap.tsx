"use client";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { MODES, type Stop } from "@/lib/types";
import { directionsUrl, flagGroups, mapSearchUrl, mapSegments, type LocatedStop } from "@/lib/route-map";
import { locateStop } from "@/lib/map-geocoding";
import { roadRoute } from "@/lib/map-routing";
import { stopPlace } from "@/lib/photo-url";
import Icon from "./icons";
import { PhotoImage } from "./PhotoField";
import PlacePreviewCard from "./PlacePreviewCard";
import { usePlacePreview } from "./usePlacePreview";

function createFlagIcon(L: typeof import("leaflet"), group: LocatedStop[], totalStops: number) {
  const flag = document.createElement("span");
  const classes = ["route-flag"];
  if (group[0].number % 2 === 0) classes.push("route-flag-left");
  if (group.some((row) => row.number === totalStops)) classes.push("route-flag-finish");
  flag.className = classes.join(" ");
  flag.textContent = group.map((row) => row.number).join(" / ");
  return L.divIcon({
    html: flag,
    className: "route-map-marker",
    iconSize: [44, 46],
    iconAnchor: [3, 45],
    popupAnchor: [14, -32],
  });
}

function createPlacePopup(
  group: LocatedStop[],
  currentStops: Stop[],
  code: string,
  matched: Record<string, string>,
  demo?: boolean,
) {
  const popup = document.createElement("div");
  popup.className = "map-place-popup";
  for (const row of group) {
    const stop = currentStops.find((item) => item.id === row.stop.id) ?? row.stop;
    const place = stopPlace(code, stop, demo);
    const card = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = `${row.number}. ${stop.name}`;
    card.append(heading);
    if (place.src) {
      const image = document.createElement("img");
      image.src = place.src;
      image.alt = place.alt;
      image.decoding = "async";
      image.addEventListener("error", () => image.remove(), { once: true });
      card.append(image);
    }
    const text = document.createElement("p");
    text.textContent = place.description || matched[stop.id] || "No notes for this stop yet.";
    card.append(text);
    popup.append(card);
  }
  return popup;
}

export default function RouteMap({ stops, code, demo }: { stops: Stop[]; code: string; demo?: boolean }) {
  const currentStops = useRef(stops);
  useEffect(() => {
    currentStops.current = stops;
  }, [stops]);

  const host = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const bounds = useRef<Leaflet.LatLngBounds | null>(null);
  const markers = useRef(new Map<string, Leaflet.Marker>());

  const [located, setLocated] = useState<LocatedStop[]>([]);
  const [matches, setMatches] = useState<Record<string, string>>({});
  const [status, setStatus] = useState("Preparing the map…");
  const [error, setError] = useState<string | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [roads, setRoads] = useState<Record<string, number>>({});

  const {
    previewTarget,
    showPreview,
    showPreviewOnFocus,
    markPointerDown,
    scheduleClose,
    keepPreviewOpen,
    hidePreview,
  } = usePlacePreview();

  const signature = JSON.stringify(
    stops.map((stop) => ({
      id: stop.id,
      name: stop.name,
      position: stop.position,
      modeToNext: stop.modeToNext,
    })),
  );

  useEffect(() => {
    let cancelled = false;
    let current: Leaflet.Map | null = null;
    let observer: ResizeObserver | null = null;
    const controller = new AbortController();
    const dismissPopup = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) current?.closePopup();
    };
    document.addEventListener("keydown", dismissPopup);

    const ordered = JSON.parse(signature) as Stop[];
    setError(null);
    setTilesFailed(false);
    setMatches({});
    setLocated([]);
    setSelected(null);
    setMoving(false);
    setRoads({});
    setStatus("Preparing the map…");
    markers.current.clear();
    bounds.current = null;

    async function render() {
      const L = await import("leaflet");
      if (cancelled || !host.current) return;
      setMobile(L.Browser.mobile);

      current = L.map(host.current, {
        center: [22.9, 79.1],
        zoom: 5,
        scrollWheelZoom: false,
        dragging: !L.Browser.mobile,
        touchZoom: true,
      });
      map.current = current;
      current.on("movestart zoomstart", hidePreview);

      L.tileLayer(process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        keepBuffer: 0,
        updateWhenIdle: true,
        updateWhenZooming: false,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      })
        .on("tileerror", () => {
          if (!cancelled) setTilesFailed(true);
        })
        .addTo(current);

      observer = new ResizeObserver(() => {
        if (!cancelled) current?.invalidateSize({ pan: false });
      });
      observer.observe(host.current);

      const results: LocatedStop[] = [];
      const matched: Record<string, string> = {};
      let lookupFailed = false;

      for (const [index, stop] of ordered.entries()) {
        if (cancelled) return;
        setStatus(`Locating stop ${index + 1} of ${ordered.length}…`);
        try {
          const match = await locateStop(stop.name, controller.signal);
          if (cancelled) return;
          results.push({ stop, number: index + 1, coordinate: match?.coordinate ?? null });
          if (match) matched[stop.id] = match.label;
        } catch (reason) {
          if (cancelled) return;
          lookupFailed = true;
          setError(
            reason instanceof Error && reason.name !== "AbortError"
              ? reason.message
              : "Place search took too long. Your itinerary is still available.",
          );
          results.push(
            ...ordered.slice(index).map((remaining, offset) => ({
              stop: remaining,
              number: index + offset + 1,
              coordinate: null,
            })),
          );
          break;
        }
      }

      if (cancelled || !current) return;
      setLocated(results);
      setMatches(matched);

      const fitted = L.latLngBounds([]);
      for (const group of flagGroups(results)) {
        const position = group[0].coordinate!;
        fitted.extend([position.lat, position.lng]);
        const title = group.map((row) => `${row.number}. ${row.stop.name}`).join("; ");
        const marker = L.marker([position.lat, position.lng], {
          keyboard: true,
          icon: createFlagIcon(L, group, ordered.length),
        });

        marker
          .bindPopup(
            () => createPlacePopup(group, currentStops.current, code, matched, demo),
            { maxWidth: 240, minWidth: 170, autoPanPadding: [8, 8] },
          )
          .on("mouseover", () => {
            const first = group[0];
            const stop = currentStops.current.find((row) => row.id === first.stop.id) ?? first.stop;
            if (group.length === 1 && !stopPlace(code, stop, demo).src) {
              showPreview(stop, first.number - 1, ordered.length, marker.getElement(), matched[stop.id]);
            } else if (!marker.isPopupOpen()) {
              marker.openPopup();
            }
          })
          .on("mouseout", scheduleClose)
          .on("click", () => {
            hidePreview();
            setSelected(group[0].stop.id);
            if (!marker.isPopupOpen()) marker.openPopup();
          })
          .addTo(current);

        const pin = marker.getElement();
        pin?.setAttribute("aria-label", title);
        pin?.addEventListener("focus", () => {
          if (!marker.isPopupOpen()) marker.openPopup();
        });
        pin?.addEventListener("keydown", (event) => {
          if (event.key === " ") {
            event.preventDefault();
            marker.openPopup();
          }
        });

        for (const row of group) markers.current.set(row.stop.id, marker);
      }

      const lines = mapSegments(results).map((segment) => {
        const a = segment.from.coordinate!;
        const b = segment.to.coordinate!;
        const modeLabel = MODES.find((m) => m.id === segment.mode)?.label ?? "Car / cab";
        const line = L.polyline(
          [
            [a.lat, a.lng],
            [b.lat, b.lng],
          ],
          { color: "#b5179e", weight: 3, opacity: 0.8, dashArray: "6 8" },
        );
        line.bindTooltip(`${segment.from.number} → ${segment.to.number} · ${modeLabel} · connection`, { sticky: true }).addTo(current!);
        return { segment, line, modeLabel };
      });

      if (fitted.isValid()) {
        bounds.current = fitted;
        current.fitBounds(fitted, { padding: [40, 40], maxZoom: 13 });
      }

      const found = results.filter((row) => row.coordinate).length;
      const locationStatus =
        found === ordered.length
          ? "All stops are marked in itinerary order."
          : `${found} of ${ordered.length} stops located.${
              lookupFailed
                ? " Retry when place search is available."
                : " Use a city and country for unmatched places."
            }`;
      setStatus(locationStatus);

      const routed: Record<string, number> = {};
      for (const { segment, line, modeLabel } of lines) {
        if (cancelled) return;
        if (segment.mode !== "car" && segment.mode !== "walk") continue;
        setStatus(`${locationStatus} Finding path ${segment.from.number} → ${segment.to.number}…`);
        const route = await roadRoute(segment.from.coordinate!, segment.to.coordinate!, segment.mode, controller.signal);
        if (cancelled) return;
        if (route) {
          const points: Leaflet.LatLngTuple[] = route.points.map((point) => [point.lat, point.lng]);
          line.setLatLngs(points).setStyle({ dashArray: undefined });
          line.setTooltipContent(
            `${segment.from.number} → ${segment.to.number} · ${modeLabel} · ${(route.metres / 1000).toFixed(1)} km`,
          );
          routed[segment.from.stop.id] = route.metres;
          setRoads({ ...routed });
        }
      }
      setStatus(locationStatus);
    }

    render().catch((reason) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "Map unavailable. Your saved itinerary still works.");
    });

    return () => {
      cancelled = true;
      controller.abort();
      document.removeEventListener("keydown", dismissPopup);
      observer?.disconnect();
      current?.remove();
      map.current = null;
    };
  }, [signature, attempt, code, demo, hidePreview, scheduleClose, showPreview]);

  return (
    <section className="route-map-panel" aria-label="Route map">
      <div className="row-between map-toolbar">
        <p className="tiny muted" role="status">
          {status}
        </p>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (bounds.current && map.current) map.current.fitBounds(bounds.current, { padding: [40, 40], maxZoom: 13 });
            }}
          >
            Fit route
          </button>
          {mobile ? (
            <button
              type="button"
              className="chip"
              aria-pressed={moving}
              onClick={() => {
                const enabled = !moving;
                setMoving(enabled);
                if (enabled) map.current?.dragging.enable();
                else map.current?.dragging.disable();
              }}
            >
              Move map
            </button>
          ) : null}
        </div>
      </div>

      <div className="route-map-canvas" ref={host} role="region" aria-label="Map with numbered stop flags" />

      {error || tilesFailed ? (
        <div className="map-notice" role="status">
          <p className="small">{error ?? "Some map tiles could not load. The stop flags and itinerary remain available."}</p>
          <button type="button" className="btn btn-sm" onClick={() => setAttempt((n) => n + 1)}>
            Retry map
          </button>
        </div>
      ) : null}

      <p className="tiny muted">
        Hover, focus or tap a flag to preview a stop. Check the matched place names below. Solid lines follow car or walking paths; dashed lines are connections where a path is unavailable or for other transport. Open Maps for directions.
        {mobile ? " Pinch to zoom; enable Move map to pan." : ""}
      </p>

      <div className="map-stop-list">
        {stops.map((stop, index) => {
          const position = located.find((row) => row.stop.id === stop.id)?.coordinate;
          const mode = MODES.find((option) => option.id === stop.modeToNext);
          const next = stops[index + 1];
          const place = stopPlace(code, stop, demo);

          return (
            <div
              key={stop.id}
              className={`map-stop-row${selected === stop.id ? " selected" : ""}`}
              onPointerEnter={(event) => {
                if (event.pointerType !== "touch") {
                  showPreview(stop, index, stops.length, event.currentTarget, matches[stop.id]);
                }
              }}
              onPointerLeave={(event) => {
                if (event.pointerType !== "touch") scheduleClose();
              }}
            >
              <button
                type="button"
                className="map-stop-focus"
                aria-pressed={selected === stop.id}
                onPointerDown={markPointerDown}
                onFocus={(event) => {
                  showPreviewOnFocus(stop, index, stops.length, event.currentTarget, matches[stop.id]);
                }}
                onBlur={scheduleClose}
                onClick={() => {
                  hidePreview();
                  setSelected(stop.id);
                  if (position && map.current) {
                    map.current.setView([position.lat, position.lng], 12);
                    markers.current.get(stop.id)?.openPopup();
                  }
                }}
              >
                <span className="map-stop-number">{index + 1}</span>
                {place.src ? <PhotoImage src={place.src} alt={place.alt} className="map-place-thumbnail" /> : null}
                <span>
                  <strong>{stop.name}</strong>
                  <small>
                    {index === 0 ? "Start" : index === stops.length - 1 ? "Destination" : "Stop"}
                    {!position && located.length ? " · location not found" : ""}
                  </small>
                  {matches[stop.id] ? <small>{matches[stop.id]}</small> : null}
                  {place.description ? <small>{place.description}</small> : null}
                </span>
              </button>
              <a
                href={next ? directionsUrl(stop.name, next.name, stop.modeToNext ?? "car") : mapSearchUrl(stop.name)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost btn-sm"
                aria-label={`Open ${stop.name}${next ? ` to ${next.name}` : ""} in Google Maps`}
              >
                <Icon name="arrowUpRight" size={14} />
                Maps
              </a>
              {next ? (
                <p className="tiny muted map-leg-detail">
                  {mode?.label ?? "Car / cab"} to {next.name}
                  {roads[stop.id] !== undefined ? ` · ${(roads[stop.id] / 1000).toFixed(1)} km` : " · connection"}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      <p className="tiny muted">
        Paths by{" "}
        <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener noreferrer">
          OSRM / FOSSGIS
        </a>{" "}
        · Place search by{" "}
        {process.env.NEXT_PUBLIC_MAP_SEARCH_URL && !process.env.NEXT_PUBLIC_MAP_SEARCH_URL.includes("open-meteo.com") ? (
          <a href="https://photon.komoot.io/" target="_blank" rel="noopener noreferrer">
            Photon
          </a>
        ) : (
          <>
            <a href="https://open-meteo.com/en/docs/geocoding-api" target="_blank" rel="noopener noreferrer">
              Open-Meteo
            </a>{" "}
            /{" "}
            <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">
              GeoNames
            </a>
          </>
        )}{" "}
        ·{" "}
        <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">
          Report a map issue
        </a>
      </p>

      <PlacePreviewCard
        target={previewTarget}
        place={previewTarget ? stopPlace(code, previewTarget.stop, demo) : undefined}
        onKeepOpen={keepPreviewOpen}
        onClose={scheduleClose}
      />
    </section>
  );
}
