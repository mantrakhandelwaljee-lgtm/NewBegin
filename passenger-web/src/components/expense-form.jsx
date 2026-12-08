import { useRef, useState } from 'react';
import { ReceiptText, Check } from 'lucide-react';
import { Modal, Field, Button, Notice, Avatar } from './ui';
import {
  CATEGORIES,
  amountInput,
  eligible,
  money,
  parseMoney,
} from '../../../supabase/functions/_shared/domain.js';
import { fromLocal, localInput, dateTime } from '../lib/time';
export default function ExpenseForm({ trip, member, expense, onSave, onClose, working }) {
  const [form, setForm] = useState(() => ({
    id: expense?.id || crypto.randomUUID(),
    title: expense?.title || '',
    amount: expense ? amountInput(expense.amount, trip.currency) : '',
    category: expense?.category || 'food',
    occurredAt: localInput(expense?.occurredAt || new Date().toISOString(), trip.timeZone),
    paidBy: expense?.paidBy || member.id,
    splitType: expense?.splitType || 'equal',
    fixed: expense?.fixed || false,
    notes: expense?.notes || '',
    stopId: expense?.stopId || '',
    allowOutsideWindow: Boolean(expense?.overrideReason),
    overrideReason: expense?.overrideReason || '',
  }));
  const initialTime = expense?.occurredAt || new Date().toISOString();
  const [selected, setSelected] = useState(() =>
    expense
      ? expense.shares.map((s) => s.memberId)
      : trip.members.filter((m) => eligible(m, initialTime)).map((m) => m.id),
  );
  const [exact, setExact] = useState(() =>
    Object.fromEntries(
      expense?.shares.map((s) => [s.memberId, amountInput(s.amount, trip.currency)]) || [],
    ),
  );
  const [error, setError] = useState('');
  const pending = useRef({});
  const update = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  let occurredAt;
  try {
    occurredAt = fromLocal(form.occurredAt, trip.timeZone);
  } catch {
    /* Render invalid dates with no eligible defaults. */
  }
  const ineligible = trip.members.filter((m) => !occurredAt || !eligible(m, occurredAt));
  const isAdmin = member.role === 'admin';
  let total = 0,
    allocated = 0;
  try {
    total = parseMoney(form.amount || '0', trip.currency);
    allocated = selected.reduce((n, id) => n + parseMoney(exact[id] || '0', trip.currency), 0);
  } catch {
    /* Validation is reported on submit. */
  }
  function toggle(id) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }
  async function submit(event) {
    event.preventDefault();
    setError('');
    try {
      const data = {
        ...form,
        occurredAt: fromLocal(form.occurredAt, trip.timeZone),
        amount: parseMoney(form.amount, trip.currency),
        participants: selected,
        shares: selected.map((memberId) => ({
          memberId,
          amount: parseMoney(exact[memberId] || '0', trip.currency),
        })),
        expectedRevision: expense?.revision,
      };
      if (!selected.length) throw new Error('Choose at least one person to split this expense.');
      if (!data.occurredAt) throw new Error('Choose the expense date and time.');
      const key = JSON.stringify(data);
      if (pending.current.key !== key) pending.current = { key, id: crypto.randomUUID() };
      await onSave('expense.save', data, pending.current.id);
      onClose();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Modal title={expense ? 'Edit expense' : 'Add an expense'} onClose={onClose} wide>
      <form onSubmit={submit} className="expense-form">
        <div className="amount-entry">
          <span>{trip.currency}</span>
          <input
            aria-label="Expense amount"
            inputMode="decimal"
            value={form.amount}
            onChange={(e) => update('amount', e.target.value)}
            placeholder="0.00"
            required
            autoFocus
          />
          <ReceiptText size={25} />
        </div>
        <Field label="What was it for?">
          <input
            value={form.title}
            onChange={(e) => update('title', e.target.value)}
            placeholder="Dinner, train tickets, a place to stay…"
            maxLength={150}
            required
          />
        </Field>
        <div className="form-grid">
          <Field label="Category">
            <select value={form.category} onChange={(e) => update('category', e.target.value)}>
              {CATEGORIES.map((c) => (
                <option value={c} key={c}>
                  {c[0].toUpperCase() + c.slice(1)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Paid by">
            <select value={form.paidBy} onChange={(e) => update('paidBy', e.target.value)}>
              {trip.members.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.name}
                  {m.id === member.id ? ' (you)' : ''}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field
          label="Expense date and time"
          hint={`All times in ${trip.timeZone}. Participants are suggested for this moment.`}
        >
          <input
            type="datetime-local"
            required
            value={form.occurredAt}
            onInput={(e) => {
              const value = e.target.value;
              update('occurredAt', value);
              if (!expense) {
                try {
                  const at = fromLocal(value, trip.timeZone);
                  setSelected(trip.members.filter((m) => eligible(m, at)).map((m) => m.id));
                } catch {
                  setSelected([]);
                }
              }
            }}
          />
        </Field>
        <div className="split-heading">
          <h3>Split between</h3>
          <div className="segmented" aria-label="Split type">
            {['equal', 'exact'].map((type) => (
              <button
                type="button"
                key={type}
                aria-pressed={form.splitType === type}
                className={form.splitType === type ? 'selected' : ''}
                onClick={() => update('splitType', type)}
              >
                {type === 'equal' ? 'Equally' : 'Exact amounts'}
              </button>
            ))}
          </div>
        </div>
        {ineligible.length > 0 && (
          <div className="participation-note">
            <p>People outside their participation dates are excluded by default.</p>
            {isAdmin && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={form.allowOutsideWindow}
                  onChange={(e) => {
                    update('allowOutsideWindow', e.target.checked);
                    if (!e.target.checked)
                      setSelected((s) => s.filter((id) => !ineligible.some((m) => m.id === id)));
                  }}
                />
                Allow an explicit admin override
              </label>
            )}
          </div>
        )}
        <div className="participant-list">
          {trip.members.map((m) => {
            const outside = ineligible.some((x) => x.id === m.id),
              checked = selected.includes(m.id),
              disabled = outside && (!isAdmin || !form.allowOutsideWindow);
            return (
              <div className={`participant ${disabled ? 'ineligible' : ''}`} key={m.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggle(m.id)}
                  />
                  <Avatar member={m} />
                  <span>
                    <strong>
                      {m.name}
                      {m.id === member.id ? ' (you)' : ''}
                    </strong>
                    <small>
                      {outside
                        ? `Outside participation · joined ${dateTime(m.joinedAt, trip.timeZone)}`
                        : 'On the trip at this time'}
                    </small>
                  </span>
                </label>
                {checked &&
                  (form.splitType === 'exact' ? (
                    <input
                      aria-label={`Exact share for ${m.name}`}
                      className="exact-input"
                      value={exact[m.id] || ''}
                      onChange={(e) => setExact((x) => ({ ...x, [m.id]: e.target.value }))}
                      placeholder="0.00"
                      inputMode="decimal"
                    />
                  ) : (
                    <span className="participant-share">
                      {selected.length
                        ? money(
                            Math.floor(total / selected.length) +
                              (selected.slice().sort().indexOf(m.id) < total % selected.length
                                ? 1
                                : 0),
                            trip.currency,
                          )
                        : '—'}
                    </span>
                  ))}
              </div>
            );
          })}
        </div>
        {form.splitType === 'exact' && (
          <div className={`allocation ${total === allocated ? 'complete' : ''}`}>
            {total === allocated ? <Check size={17} /> : null}
            {money(total - allocated, trip.currency)}{' '}
            {allocated > total ? 'over allocated' : 'left to allocate'}
          </div>
        )}
        {selected.some((id) => ineligible.some((m) => m.id === id)) && (
          <Field label="Why include someone outside their dates?">
            <input
              value={form.overrideReason}
              onChange={(e) => update('overrideReason', e.target.value)}
              required
              maxLength={500}
              placeholder="e.g. Their share of a pre-agreed booking"
            />
          </Field>
        )}
        <label className="checkbox-label fixed-check">
          <input
            type="checkbox"
            checked={form.fixed}
            onChange={(e) => update('fixed', e.target.checked)}
          />
          This is a fixed / prepaid cost<small>Counted once, with these participants saved.</small>
        </label>
        <details className="form-details">
          <summary>Stop and notes (optional)</summary>
          <Field label="Related stop">
            <select value={form.stopId} onChange={(e) => update('stopId', e.target.value)}>
              <option value="">Whole trip</option>
              {trip.stops.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Notes">
            <textarea
              value={form.notes}
              onChange={(e) => update('notes', e.target.value)}
              maxLength={2000}
              rows={2}
            />
          </Field>
        </details>
        {error && <Notice>{error}</Notice>}
        <div className="dialog-actions">
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={working}>
            {expense ? 'Save changes' : 'Add expense'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
