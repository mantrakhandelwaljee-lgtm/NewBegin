import { useRef, useState } from 'react';
import { ArrowUp, ArrowDown, Plus, Trash2, GripVertical } from 'lucide-react';
import { Button, Field, Modal, Notice } from './ui';
import { MODES, reconcileLegs } from '../../../supabase/functions/_shared/domain.js';
import { fromLocal, localInput } from '../lib/time';
import { MODE_LABELS } from '../lib/constants';
export default function RouteEditor({ trip, onSave, onClose, working }) {
  const [stops, setStops] = useState(() => structuredClone(trip.stops)),
    [legs, setLegs] = useState(() => structuredClone(trip.legs)),
    [error, setError] = useState('');
  const revision = useRef(trip.routeVersion),
    dragId = useRef(null),
    requestId = useRef(crypto.randomUUID());
  function replace(next) {
    setStops(next);
    setLegs((previous) => reconcileLegs(next, previous));
  }
  function update(id, key, value) {
    setStops((items) => items.map((s) => (s.id === id ? { ...s, [key]: value } : s)));
  }
  function move(index, delta) {
    const next = [...stops],
      target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    replace(next);
  }
  function add(after) {
    const next = [...stops];
    next.splice(after + 1, 0, {
      id: crypto.randomUUID(),
      name: '',
      notes: '',
      arrivalAt: null,
      departureAt: null,
      lat: null,
      lng: null,
    });
    replace(next);
  }
  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      await onSave(
        'route.save',
        { stops, legs, expectedVersion: revision.current },
        requestId.current,
      );
      onClose();
    } catch (e) {
      setError(e.message);
    }
  }
  function changeTime(id, key, value) {
    try {
      update(id, key, fromLocal(value, trip.timeZone));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Modal title="Edit the shared route" onClose={onClose} wide>
      <p className="dialog-description">
        Add a stop anywhere. Reorder with the arrows or drag handle. New journeys start as car /
        cab; choose their modes below.
      </p>
      <form onSubmit={submit}>
        <div className="route-edit-list">
          {stops.map((s, index) => (
            <div
              key={s.id}
              className="route-edit-item"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const from = stops.findIndex((s) => s.id === dragId.current);
                if (from < 0 || from === index) return;
                const next = [...stops];
                const [item] = next.splice(from, 1);
                next.splice(index, 0, item);
                replace(next);
              }}
            >
              <div className="stop-edit-header">
                <button
                  type="button"
                  className="drag-handle"
                  draggable
                  onDragStart={() => {
                    dragId.current = s.id;
                  }}
                  aria-label={`Drag ${s.name || 'stop'}`}
                >
                  <GripVertical size={18} />
                </button>
                <span className="stop-number">{index + 1}</span>
                <strong>
                  {index === 0 ? 'Origin' : index === stops.length - 1 ? 'Destination' : 'Stop'}
                </strong>
                <div className="stop-reorder">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${s.name || 'stop'} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${s.name || 'stop'} down`}
                    disabled={index === stops.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-button danger-text"
                    aria-label={`Remove ${s.name || 'stop'}`}
                    disabled={stops.length <= 2}
                    onClick={() => replace(stops.filter((x) => x.id !== s.id))}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
              <Field label={`Stop ${index + 1} name`}>
                <input
                  value={s.name}
                  required
                  maxLength={200}
                  placeholder="City, station, hotel…"
                  onChange={(e) => {
                    update(s.id, 'name', e.target.value);
                    update(s.id, 'lat', null);
                    update(s.id, 'lng', null);
                  }}
                />
              </Field>
              <div className="form-grid">
                <Field label="Planned arrival">
                  <input
                    type="datetime-local"
                    value={localInput(s.arrivalAt, trip.timeZone)}
                    onInput={(e) => changeTime(s.id, 'arrivalAt', e.target.value)}
                  />
                </Field>
                <Field label="Planned departure">
                  <input
                    type="datetime-local"
                    value={localInput(s.departureAt, trip.timeZone)}
                    onInput={(e) => changeTime(s.id, 'departureAt', e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Stop notes">
                <textarea
                  rows={2}
                  value={s.notes}
                  maxLength={2000}
                  onChange={(e) => update(s.id, 'notes', e.target.value)}
                  placeholder="Check-in details, plans, things to remember…"
                />
              </Field>
              {s.arrivalAt && s.departureAt && (
                <p className="stay-duration">
                  Stay:{' '}
                  {Math.max(
                    0,
                    Math.round((Date.parse(s.departureAt) - Date.parse(s.arrivalAt)) / 60000),
                  )}{' '}
                  minutes
                </p>
              )}
              {index < stops.length - 1 && (
                <div className="edit-leg">
                  <Field
                    label={`Travel from ${s.name || 'this stop'} to ${stops[index + 1].name || 'next stop'}`}
                  >
                    <select
                      value={legs[index]?.mode || 'car'}
                      onChange={(e) =>
                        setLegs((items) =>
                          items.map((l, i) => (i === index ? { ...l, mode: e.target.value } : l)),
                        )
                      }
                    >
                      {MODES.map((m) => (
                        <option key={m} value={m}>
                          {MODE_LABELS[m]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Button variant="text" type="button" onClick={() => add(index)}>
                    <Plus size={16} />
                    Insert stop here
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="form-hint">
          Times are in {trip.timeZone}. The first and last stops become the trip’s origin and
          destination.
        </p>
        {error && <Notice>{error}</Notice>}
        <div className="dialog-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={working}>
            Save route
          </Button>
        </div>
      </form>
    </Modal>
  );
}
