"use client";

import { useState } from "react";
import { Field, Sheet } from "./ui";
import type { TabProps } from "./types";

/** Modal sheet for updating a trip's name and planned date window. */
export default function TripSettingsSheet({
  data,
  mutate,
  onClose,
  onSaved,
}: {
  data: TabProps["data"];
  mutate: TabProps["mutate"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(data.trip.name);
  const [startDay, setStartDay] = useState(data.trip.startDay);
  const [endDay, setEndDay] = useState(data.trip.endDay);
  const [version] = useState(data.trip.version);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Sheet open title="Trip settings" onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          const ok = await mutate("", {
            method: "PATCH",
            body: { name, startDay, endDay, version },
          });
          setBusy(false);
          if (ok) onSaved();
          else setError("Could not save. Someone may have changed the trip a moment ago.");
        }}
      >
        <Field label="Trip name" htmlFor="settings-name">
          <input
            id="settings-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(error)}
            required
          />
        </Field>
        <div className="row" style={{ gap: 10 }}>
          <Field label="Starts" htmlFor="settings-start">
            <input
              id="settings-start"
              className="input"
              type="date"
              value={startDay}
              onChange={(event) => setStartDay(event.target.value)}
              required
            />
          </Field>
          <Field label="Ends" htmlFor="settings-end">
            <input
              id="settings-end"
              className="input"
              type="date"
              value={endDay}
              min={startDay}
              onChange={(event) => setEndDay(event.target.value)}
              required
            />
          </Field>
        </div>
        {error ? (
          <p className="small" role="alert" style={{ color: "var(--warn)" }}>
            {error}
          </p>
        ) : null}
        <p className="tiny muted">
          Changing dates does not move existing expenses; each one stays on the day it was booked.
        </p>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save trip"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

