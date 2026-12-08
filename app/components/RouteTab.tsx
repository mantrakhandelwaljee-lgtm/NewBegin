"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { MODES, type Mode, type Stop } from "@/lib/types";
import { stopPlace } from "@/lib/photo-url";
import Icon from "./icons";
import { PhotoImage } from "./PhotoField";
import PlacePreviewCard from "./PlacePreviewCard";
import StopSheet from "./StopSheet";
import { Sheet } from "./ui";
import { usePlacePreview } from "./usePlacePreview";
import type { TabProps } from "./types";

const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => (
    <p className="tiny muted" role="status">
      Preparing the route map…
    </p>
  ),
});

function modeOf(stop: Stop): Mode {
  return stop.modeToNext ?? "car";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "3 Dec 06:00" reads in half the width of "12-03 · 06:00", which matters at 320px. */
function humanTime(value: string | null): string {
  if (!value) return "";
  const [date, time] = value.split("T");
  const [, month, day] = date.split("-").map(Number);
  const label = month && day ? `${day} ${MONTHS[month - 1]}` : date;
  return time ? `${label} ${time.slice(0, 5)}` : label;
}

/** "Duration of stay" is derived from arrival to departure, and shown only when both exist. */
function stayLabel(stop: Stop): string {
  if (!stop.arriveOn || !stop.departOn) return "";
  const from = new Date(stop.arriveOn).getTime();
  const to = new Date(stop.departOn).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return "";
  const minutes = Math.round((to - from) / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${rest}m`;
  return `${Math.max(rest, 1)}m`;
}

export default function RouteTab({ data, mutate, onToast }: TabProps) {
  const [view, setView] = useState<"itinerary" | "map">("itinerary");
  const [editing, setEditing] = useState<Stop | null>(null);
  const [modeStop, setModeStop] = useState<Stop | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const closed = data.trip.status === "closed";
  const stops = data.stops;
  const editedPlace = editing ? stopPlace(data.trip.code, editing, data.trip.isDemo) : null;
  const {
    previewTarget,
    showPreview,
    showPreviewOnFocus,
    markPointerDown,
    scheduleClose,
    keepPreviewOpen,
    hidePreview,
  } = usePlacePreview();

  useEffect(() => {
    if (editing || adding || modeStop || view !== "itinerary") hidePreview();
  }, [editing, adding, modeStop, view, hidePreview]);

  // How far through the trip the group is, drawn as a gradient fill on the rail.
  const progress = useMemo(() => {
    const start = Date.parse(`${data.trip.startDay}T00:00:00Z`);
    const end = Date.parse(`${data.trip.endDay}T23:59:59Z`);
    const now = Date.parse(`${data.serverToday}T12:00:00Z`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
    return Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
  }, [data.trip.startDay, data.trip.endDay, data.serverToday]);

  async function move(index: number, delta: number) {
    const next = [...stops];
    const target = index + delta;
    if (index < 0 || target < 0 || target >= next.length) return false;
    [next[index], next[target]] = [next[target], next[index]];
    setBusy(true);
    const ok = await mutate("/stops", {
      method: "PUT",
      body: {
        order: next.map((stop) => stop.id),
        versions: Object.fromEntries(stops.map((stop) => [stop.id, stop.version])),
      },
    });
    setBusy(false);
    return ok;
  }

  async function setMode(stop: Stop, mode: Mode) {
    setBusy(true);
    const ok = await mutate(`/stops/${stop.id}`, {
      method: "PATCH",
      body: { modeToNext: mode, version: stop.version },
    });
    setBusy(false);
    if (ok) {
      setModeStop(null);
      onToast("Travel mode updated");
    }
  }

  return (
    <div className="stack">
      <div className="card rise">
        <div className="row-between" style={{ marginBottom: 16 }}>
          <div>
            <p className="eyebrow">Itinerary</p>
            <h2 style={{ marginTop: 6 }}>The route</h2>
            <p className="tiny muted">
              {stops.length} stops · {Math.max(stops.length - 1, 0)} {stops.length === 2 ? "journey" : "journeys"} ·{" "}
              {Math.round(progress)}% elapsed
            </p>
          </div>
          {!closed ? (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
              <Icon name="plus" size={14} />
              Add stop
            </button>
          ) : null}
        </div>

        <div className="chips route-view-switch" role="group" aria-label="Route view">
          <button
            type="button"
            className="chip"
            aria-pressed={view === "itinerary"}
            onClick={() => setView("itinerary")}
          >
            <Icon name="route" size={15} />
            Itinerary
          </button>
          <button
            type="button"
            className="chip"
            aria-pressed={view === "map"}
            onClick={() => setView("map")}
          >
            <Icon name="pin" size={15} />
            Map view
          </button>
        </div>

        {view === "map" ? (
          <RouteMap stops={stops} code={data.trip.code} demo={data.trip.isDemo} />
        ) : stops.length === 0 ? (
          <p className="muted small">No stops yet. Add the first one.</p>
        ) : (
          <div className="route-line stagger">
            <span
              className="rail-fill"
              aria-hidden
              style={{ height: `calc((100% - 50px) * ${(progress / 100).toFixed(3)})` }}
            />
            {stops.map((stop, index) => {
              const last = index === stops.length - 1;
              const nextStop = stops[index + 1];
              const mode = MODES.find((option) => option.id === modeOf(stop));
              const times = [humanTime(stop.arriveOn), humanTime(stop.departOn)].filter(Boolean).join(" → ");
              const stay = stayLabel(stop);
              const place = stopPlace(data.trip.code, stop, data.trip.isDemo);
              const canOpen = !closed || Boolean(place.src);
              const meta = [times, stay].filter(Boolean).join(" · ") || undefined;

              return (
                <div key={stop.id}>
                  <div
                    className={`stop ${canOpen ? "stop-tap" : ""}`}
                    role={canOpen ? "button" : undefined}
                    tabIndex={0}
                    aria-label={canOpen ? `${closed ? "View" : "Edit"} ${stop.name}` : `${stop.name} stop details`}
                    onPointerDown={markPointerDown}
                    onPointerEnter={(event) => {
                      if (event.pointerType !== "touch") {
                        showPreview(stop, index, stops.length, event.currentTarget, meta);
                      }
                    }}
                    onPointerLeave={(event) => {
                      if (event.pointerType !== "touch") scheduleClose();
                    }}
                    onFocus={(event) => {
                      showPreviewOnFocus(stop, index, stops.length, event.currentTarget, meta);
                    }}
                    onBlur={scheduleClose}
                    onClick={() => {
                      hidePreview();
                      if (canOpen) setEditing(stop);
                    }}
                    onKeyDown={(event) => {
                      if (!canOpen) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        hidePreview();
                        setEditing(stop);
                      }
                    }}
                  >
                    <span className={`stop-dot ${last ? "last" : ""}`} aria-hidden />
                    <div className="stop-body">
                      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                        <span className="stop-name">{stop.name}</span>
                        {index === 0 ? <span className="badge">Start</span> : null}
                        {last ? <span className="badge">End</span> : null}
                      </div>
                      <p className="stop-meta">{meta || "No times yet"}</p>
                      {stop.note ? <p className="stop-note">{stop.note}</p> : null}
                    </div>
                    {place.src ? <PhotoImage src={place.src} alt={place.alt} className="place-thumbnail" /> : null}
                    {!closed ? <Icon name="right" size={15} className="stop-chevron" /> : null}
                  </div>

                  {!last ? (
                    <div className="mode-link">
                      <Icon name="down" size={14} />
                      <button
                        type="button"
                        className="mode-btn"
                        disabled={closed}
                        onClick={() => !closed && setModeStop(stop)}
                        aria-label={`Travel mode from ${stop.name} to ${nextStop?.name ?? "next stop"}: ${mode?.label ?? "Car / cab"}`}
                        title={closed ? "Trip closed" : "Change travel mode"}
                      >
                        <Icon name={mode?.icon ?? "car"} size={15} />
                        {mode?.label}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <p className="tiny muted" style={{ textAlign: "center" }}>
        Route changes reach everyone on the next refresh — usually within three seconds.
      </p>

      <Sheet open={modeStop !== null} title="How are you getting there?" onClose={() => setModeStop(null)}>
        <div className="chips" role="group" aria-label="Travel mode options">
          {MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              className="chip"
              aria-pressed={modeStop ? modeOf(modeStop) === mode.id : false}
              disabled={busy}
              onClick={() => modeStop && setMode(modeStop, mode.id)}
            >
              <Icon name={mode.icon} size={16} />
              {mode.label}
            </button>
          ))}
        </div>
      </Sheet>

      {editing && closed && editedPlace?.src ? (
        <Sheet open title={editing.name} onClose={() => setEditing(null)}>
          <PhotoImage src={editedPlace.src} alt={editedPlace.alt} className="photo-edit-preview" />
          {editedPlace.description ? <p className="small">{editedPlace.description}</p> : null}
        </Sheet>
      ) : editing && !closed ? (
        <StopSheet
          key={editing.id}
          stop={editing}
          code={data.trip.code}
          demo={data.trip.isDemo}
          stops={stops}
          index={stops.findIndex((row) => row.id === editing.id)}
          onMove={async (delta) => {
            const index = stops.findIndex((row) => row.id === editing.id);
            const ok = await move(index, delta);
            if (ok) {
              setEditing(null);
              onToast("Stop moved");
            }
            return ok;
          }}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            onToast("Stop updated");
          }}
          onDeleted={async () => {
            setEditing(null);
            onToast("Stop removed");
          }}
          mutate={mutate}
        />
      ) : null}

      {adding ? (
        <StopSheet
          key="new-stop"
          stop={null}
          code={data.trip.code}
          demo={data.trip.isDemo}
          stops={stops}
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            onToast("Stop added");
          }}
          onDeleted={async () => undefined}
          mutate={mutate}
        />
      ) : null}

      <PlacePreviewCard
        target={previewTarget}
        place={previewTarget ? stopPlace(data.trip.code, previewTarget.stop, data.trip.isDemo) : undefined}
        onKeepOpen={keepPreviewOpen}
        onClose={scheduleClose}
      />
    </div>
  );
}
