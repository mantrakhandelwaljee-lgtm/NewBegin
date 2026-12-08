"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MODES, type Mode, type Stop } from "@/lib/types";
import Icon from "./icons";
import PlacePreviewCard, { type PreviewTarget } from "./PlacePreviewCard";
import { Field, Sheet } from "./ui";
import type { TabProps } from "./types";

const RouteMap = dynamic(() => import("./RouteMap"), { ssr: false, loading: () => <p className="tiny muted" role="status">Preparing the route map…</p> });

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

  const showPreview = useCallback((stop: Stop, index: number, element: HTMLElement, meta?: string) => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    if (openTimer.current) clearTimeout(openTimer.current);
    const rect = element.getBoundingClientRect();
    openTimer.current = setTimeout(() => {
      setPreviewTarget({
        stop,
        index,
        total: stops.length,
        meta,
        rect: { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
      });
    }, 80);
  }, [stops.length]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    if (editing || adding || modeStop || view !== "itinerary") hidePreview();
  }, [editing, adding, modeStop, view, hidePreview]);

  useEffect(() => {
    if (!previewTarget) return;
    const onScroll = () => hidePreview();
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", onScroll, { capture: true });
  }, [previewTarget, hidePreview]);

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
    const ok = await mutate("/stops", { method: "PUT", body: { order: next.map((stop) => stop.id), versions: Object.fromEntries(stops.map((stop) => [stop.id, stop.version])) } });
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
              {stops.length} stops · {Math.max(stops.length - 1, 0)} {stops.length === 2 ? "journey" : "journeys"} · {Math.round(progress)}%
              elapsed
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
          <button type="button" className="chip" aria-pressed={view === "itinerary"} onClick={() => setView("itinerary")}><Icon name="route" size={15} />Itinerary</button>
          <button type="button" className="chip" aria-pressed={view === "map"} onClick={() => setView("map")}><Icon name="pin" size={15} />Map view</button>
        </div>
        {view === "map" ? <RouteMap stops={stops} /> : stops.length === 0 ? (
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
              const mode = MODES.find((option) => option.id === modeOf(stop));
              const times = [humanTime(stop.arriveOn), humanTime(stop.departOn)].filter(Boolean).join(" → ");
              const stay = stayLabel(stop);
              const meta = [times, stay].filter(Boolean).join(" · ") || undefined;

              return (
                <div key={stop.id}>
                  <div
                    className={`stop ${closed ? "" : "stop-tap"}`}
                    role={closed ? undefined : "button"}
                    tabIndex={closed ? undefined : 0}
                    aria-label={closed ? undefined : `Edit ${stop.name}`}
                    onPointerEnter={(event) => {
                      if (event.pointerType !== "touch") showPreview(stop, index, event.currentTarget, meta);
                    }}
                    onPointerLeave={(event) => {
                      if (event.pointerType !== "touch") scheduleClose();
                    }}
                    onClick={() => {
                      hidePreview();
                      if (!closed) setEditing(stop);
                    }}
                    onKeyDown={(event) => {
                      if (closed) return;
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
                      <p className="stop-meta">
                        {[times, stay].filter(Boolean).join(" · ") || "No times yet"}
                      </p>
                      {stop.note ? <p className="stop-note">{stop.note}</p> : null}
                    </div>
                    {!closed ? <Icon name="right" size={15} className="stop-chevron" /> : null}
                  </div>

                  {!last ? (
                    <div className="mode-link">
                      <Icon name="down" size={14} />
                      <button
                        type="button"
                        className="mode-btn"
                        onClick={() => !closed && setModeStop(stop)}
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
        <div className="chips">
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

      {editing ? (
        <StopSheet
          key={editing.id}
          stop={editing}
          stops={stops}
          index={stops.findIndex((row) => row.id === editing.id)}
          onMove={async (delta) => {
            const index = stops.findIndex((row) => row.id === editing.id);
            const ok = await move(index, delta);
            if (ok) { setEditing(null); onToast("Stop moved"); }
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
          onToast={onToast}
        />
      ) : null}

      {adding ? (
        <StopSheet
          key="new-stop"
          stop={null}
          stops={stops}
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            onToast("Stop added");
          }}
          onDeleted={async () => undefined}
          mutate={mutate}
          onToast={onToast}
        />
      ) : null}

      <PlacePreviewCard
        target={previewTarget}
        onKeepOpen={keepPreviewOpen}
        onClose={scheduleClose}
      />
    </div>
  );
}

function StopSheet({
  stop,
  stops,
  index = 0,
  onMove,
  onClose,
  onSaved,
  onDeleted,
  mutate,
}: {
  stop: Stop | null;
  stops: Stop[];
  index?: number;
  onMove?: (delta: number) => Promise<boolean>;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDeleted: () => Promise<void>;
  mutate: TabProps["mutate"];
  onToast: (message: string | null) => void;
}) {
  const destination = Boolean(stop && stops.at(-1)?.id === stop.id);
  const [name, setName] = useState(stop?.name ?? "");
  const [mode, setMode] = useState<Mode>(stop?.modeToNext ?? "car");
  const [arriveOn, setArriveOn] = useState(stop?.arriveOn ?? "");
  const [departOn, setDepartOn] = useState(stop?.departOn ?? "");
  const [note, setNote] = useState(stop?.note ?? "");
  const [afterId, setAfterId] = useState(stops[stops.length - 2]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Sheet open title={stop ? "Edit stop" : "Add a stop"} onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          const ok = stop
            ? await mutate(`/stops/${stop.id}`, {
                method: "PATCH",
                body: {
                  name,
                  modeToNext: destination ? null : mode,
                  arriveOn: arriveOn || null,
                  departOn: departOn || null,
                  note,
                  version: stop.version,
                },
              })
            : await mutate("/stops", {
                method: "POST",
                body: {
                  name,
                  modeToNext: mode,
                  arriveOn: arriveOn || null,
                  departOn: departOn || null,
                  note,
                  afterStopId: afterId || null,
                },
              });
          setBusy(false);
          if (ok) await onSaved();
          else setError("Could not save that stop. Check the fields and try again.");
        }}
      >
        <Field label="Stop name" htmlFor="stop-name">
          <input
            id="stop-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </Field>

        {!stop ? (
          <Field
            label="Insert after"
            htmlFor="after-stop"
            hint="Pick a stop to place this one in the middle of the route."
          >
            <select id="after-stop" className="select" value={afterId} onChange={(event) => setAfterId(event.target.value)}>
              <option value="">At the end, before the destination</option>
              {stops.slice(0, -1).map((row) => (
                <option key={row.id} value={row.id}>
                  After {row.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        {destination ? <p className="tiny muted">This is the destination, so there is no onward journey.</p> : <Field label="Travel mode onwards">
          <div className="chips">
            {MODES.map((option) => (
              <button
                key={option.id}
                type="button"
                className="chip chip-soft"
                aria-pressed={mode === option.id}
                onClick={() => setMode(option.id)}
              >
                <Icon name={option.icon} size={16} />
                {option.label}
              </button>
            ))}
          </div>
        </Field>}

        <div className="row" style={{ gap: 10 }}>
          <Field label="Arrive" htmlFor="arrive-on">
            <input
              id="arrive-on"
              className="input"
              type="datetime-local"
              value={arriveOn}
              onInput={(event) => setArriveOn(event.currentTarget.value)}
            />
          </Field>
          <Field label="Depart" htmlFor="depart-on">
            <input
              id="depart-on"
              className="input"
              type="datetime-local"
              value={departOn}
              onInput={(event) => setDepartOn(event.currentTarget.value)}
            />
          </Field>
        </div>

        <Field label="Notes" htmlFor="stop-note" hint="Where you are staying, what to see, anything the group needs.">
          <textarea
            id="stop-note"
            className="textarea"
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>

        {error ? (
          <p className="small" style={{ color: "var(--warn)" }}>
            {error}
          </p>
        ) : null}

        {stop && onMove ? (
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy || index === 0}
              onClick={async () => {
                setBusy(true); setError(null);
                const ok = await onMove(-1);
                setBusy(false);
                if (!ok) setError("The stop did not move. Check your connection or retry with the refreshed route.");
              }}
            >
              <Icon name="up" size={14} />
              Move up
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy || index === stops.length - 1}
              onClick={async () => {
                setBusy(true); setError(null);
                const ok = await onMove(1);
                setBusy(false);
                if (!ok) setError("The stop did not move. Check your connection or retry with the refreshed route.");
              }}
            >
              <Icon name="down" size={14} />
              Move down
            </button>
          </div>
        ) : null}

        <div className="row-between">
          {stop ? (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(`Remove ${stop.name} from the route?`)) return;
                setBusy(true);
                const ok = await mutate(`/stops/${stop.id}`, { method: "DELETE", body: { version: stop.version } });
                setBusy(false);
                if (ok) await onDeleted();
              }}
            >
              Delete
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : stop ? "Save stop" : "Add stop"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
