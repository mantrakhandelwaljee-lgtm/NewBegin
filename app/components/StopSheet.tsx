"use client";

import { useState } from "react";
import { MODES, type Mode, type Stop } from "@/lib/types";
import { photoUrl, stopPlace } from "@/lib/photo-url";
import Icon from "./icons";
import PhotoField from "./PhotoField";
import { Field, Sheet } from "./ui";
import type { TabProps } from "./types";

/** Modal sheet for creating, editing, reordering, or deleting a route stop. */
export default function StopSheet({
  stop,
  code,
  demo,
  stops,
  index = 0,
  onMove,
  onClose,
  onSaved,
  onDeleted,
  mutate,
}: {
  stop: Stop | null;
  code: string;
  demo?: boolean;
  stops: Stop[];
  index?: number;
  onMove?: (delta: number) => Promise<boolean>;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDeleted: () => Promise<void>;
  mutate: TabProps["mutate"];
}) {
  const destination = Boolean(stop && stops.at(-1)?.id === stop.id);
  const [name, setName] = useState(stop?.name ?? "");
  const [mode, setMode] = useState<Mode>(stop?.modeToNext ?? "car");
  const [arriveOn, setArriveOn] = useState(stop?.arriveOn ?? "");
  const [departOn, setDepartOn] = useState(stop?.departOn ?? "");
  const [note, setNote] = useState(stop?.note ?? "");
  const [photo, setPhoto] = useState<string | null>();
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [afterId, setAfterId] = useState(stops[stops.length - 2]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Sheet open title={stop ? "Edit stop" : "Add a stop"} onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (preparingPhoto) return;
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
                  photo,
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
                  photo,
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
            aria-invalid={Boolean(error)}
            required
          />
        </Field>

        {!stop ? (
          <Field
            label="Insert after"
            htmlFor="after-stop"
            hint="Pick a stop to place this one in the middle of the route."
          >
            <select
              id="after-stop"
              aria-describedby="after-stop-hint"
              className="select"
              value={afterId}
              onChange={(event) => setAfterId(event.target.value)}
            >
              <option value="">At the end, before the destination</option>
              {stops.slice(0, -1).map((row) => (
                <option key={row.id} value={row.id}>
                  After {row.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        {destination ? (
          <p className="tiny muted">This is the destination, so there is no onward journey.</p>
        ) : (
          <Field label="Travel mode onwards" group>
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
          </Field>
        )}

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

        <Field
          label="Notes"
          htmlFor="stop-note"
          hint="Where you are staying, what to see, anything the group needs."
        >
          <textarea
            id="stop-note"
            aria-describedby="stop-note-hint"
            className="textarea"
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>

        <PhotoField
          id="stop-photo"
          label="Place photo (optional)"
          value={photo}
          onChange={setPhoto}
          current={stop ? photoUrl(code, "stops", stop) : undefined}
          sample={stop ? stopPlace(code, { ...stop, hasPhoto: false }, demo).src : undefined}
          preparing={preparingPhoto}
          onPreparing={setPreparingPhoto}
          disabled={busy}
        />

        {error ? (
          <p className="small" role="alert" style={{ color: "var(--warn)" }}>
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
                setBusy(true);
                setError(null);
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
                setBusy(true);
                setError(null);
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
                const ok = await mutate(`/stops/${stop.id}`, {
                  method: "DELETE",
                  body: { version: stop.version },
                });
                setBusy(false);
                if (ok) await onDeleted();
              }}
            >
              Delete
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="btn btn-primary" disabled={busy || preparingPhoto}>
            {busy ? "Saving…" : stop ? "Save stop" : "Add stop"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
