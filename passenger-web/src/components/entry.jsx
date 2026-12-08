import { useEffect, useState } from 'react';
import { Route, Users, Wallet, ArrowRight, MapPin, Ticket, Plus, Sparkles } from 'lucide-react';
import { Button, Field, Notice } from './ui';
import { backendMode, request } from '../lib/api';
import { shortDate } from '../lib/time';
import { CURRENCIES } from '../../../supabase/functions/_shared/domain.js';
export default function Entry({ onOpen, working, error }) {
  const params = new URLSearchParams(location.search);
  const [mode, setMode] = useState(params.get('room') ? 'join' : 'home'),
    [name, setName] = useState(localStorage.getItem('tripsplit.name') || ''),
    [pin, setPin] = useState(params.get('room') || ''),
    [trips, setTrips] = useState([]),
    [listError, setListError] = useState('');
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    name: '',
    origin: '',
    destination: '',
    startDate: today,
    endDate: today,
    currency: 'INR',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  });
  const update = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  useEffect(() => {
    request({ action: 'list' })
      .then((r) => setTrips(r.trips))
      .catch((e) => setListError(e.message));
  }, []);
  async function submit(e) {
    e.preventDefault();
    localStorage.setItem('tripsplit.name', name.trim());
    try {
      await onOpen(
        mode === 'join'
          ? { action: 'join', pin, name }
          : { action: 'create', data: { ...form, memberName: name } },
      );
    } catch {
      /* Parent retains the error and the form draft. */
    }
  }
  return (
    <div className="entry-page">
      <header className="entry-header">
        <a className="wordmark" href="/" aria-label="TripSplit home">
          <span className="brand-mark">
            <Route size={25} />
          </span>
          TripSplit<span className="wordmark-dot">.</span>
        </a>
        <span className="entry-header-note">Made for the whole journey</span>
      </header>
      <main className="entry-main">
        <div className="entry-copy">
          <h1>
            Good trips.
            <br />
            <span>Fair shares.</span>
          </h1>
          <p>
            Every stop, every friend, every little expense. One place to keep your group trip
            together.
          </p>
          <div className="entry-benefits">
            <span>
              <Route size={19} />
              Plan every stop
            </span>
            <span>
              <Users size={19} />
              Bring everyone along
            </span>
            <span>
              <Wallet size={19} />
              Settle up fairly
            </span>
          </div>
          <div className="journey-preview" aria-label="Illustrative Rajasthan trip route">
            <div className="preview-route">
              <span>Delhi</span>
              <i />
              <span>Jaipur</span>
              <i />
              <span>Udaipur</span>
            </div>
            <div className="preview-caption">
              <MapPin size={16} />
              <span>A little planning. A lot more exploring.</span>
            </div>
          </div>
        </div>
        <section className="entry-card" aria-labelledby="entry-title">
          {mode === 'home' ? (
            <>
              <div className="entry-card-icon">
                <Ticket size={26} />
              </div>
              <h2 id="entry-title">Your next trip starts here.</h2>
              <p>Create a trip or join your friends. No app install. No account forms.</p>
              <Button onClick={() => setMode('create')}>
                <Plus size={19} />
                Create a trip
                <ArrowRight size={18} />
              </Button>
              <Button variant="secondary" onClick={() => setMode('join')}>
                <Ticket size={18} />
                Join with a code
              </Button>
              <div className="demo-choice">
                <p>Just looking around?</p>
                <Button
                  variant="text"
                  busy={working}
                  onClick={() => onOpen({ action: 'demo' }).catch(() => {})}
                >
                  <Sparkles size={17} />
                  Try the Rajasthan demo
                </Button>
                <small>Your own editable trip, with a real shared ledger.</small>
              </div>
            </>
          ) : (
            <>
              <button className="back-link" onClick={() => setMode('home')}>
                Back to start
              </button>
              <h2 id="entry-title">
                {mode === 'create' ? 'Let’s make a trip.' : 'You’re invited.'}
              </h2>
              <p>
                {mode === 'create'
                  ? 'Start with the essentials. The group can fill in the rest.'
                  : 'Enter your name and the six-digit code from your group.'}
              </p>
              <form onSubmit={submit}>
                <Field label="Your name">
                  <input
                    name="memberName"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    maxLength={60}
                    placeholder="What should we call you?"
                    autoComplete="given-name"
                  />
                </Field>
                {mode === 'join' ? (
                  <Field label="Join code">
                    <input
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                      pattern="[0-9]{6}"
                      inputMode="numeric"
                      className="pin-input"
                      placeholder="000000"
                      autoComplete="off"
                    />
                  </Field>
                ) : (
                  <>
                    <Field label="Trip name">
                      <input
                        value={form.name}
                        onChange={(e) => update('name', e.target.value)}
                        required
                        maxLength={100}
                        placeholder="e.g. Rajasthan, together"
                      />
                    </Field>
                    <div className="form-grid">
                      <Field label="Starting from">
                        <input
                          value={form.origin}
                          onChange={(e) => update('origin', e.target.value)}
                          required
                          placeholder="City or place"
                        />
                      </Field>
                      <Field label="Heading to">
                        <input
                          value={form.destination}
                          onChange={(e) => update('destination', e.target.value)}
                          required
                          placeholder="Final destination"
                        />
                      </Field>
                      <Field label="Start date">
                        <input
                          type="date"
                          value={form.startDate}
                          onInput={(e) => update('startDate', e.target.value)}
                          required
                        />
                      </Field>
                      <Field label="End date">
                        <input
                          type="date"
                          value={form.endDate}
                          min={form.startDate}
                          onInput={(e) => update('endDate', e.target.value)}
                          required
                        />
                      </Field>
                    </div>
                    <div className="form-grid">
                      <Field label="Base currency">
                        <select
                          value={form.currency}
                          onChange={(e) => update('currency', e.target.value)}
                        >
                          {CURRENCIES.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Trip timezone">
                        <input
                          value={form.timeZone}
                          onChange={(e) => update('timeZone', e.target.value)}
                          required
                          list="timezones"
                        />
                        <datalist id="timezones">
                          {[
                            'Asia/Kolkata',
                            'Europe/London',
                            'Europe/Paris',
                            'America/New_York',
                            'America/Los_Angeles',
                            'Asia/Dubai',
                            'Asia/Tokyo',
                            'Australia/Sydney',
                            'UTC',
                          ].map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </datalist>
                      </Field>
                    </div>
                  </>
                )}
                <Button type="submit" busy={working}>
                  {mode === 'join' ? 'Join the trip' : 'Create your trip'}
                  <ArrowRight size={18} />
                </Button>
              </form>
            </>
          )}
          {error && <Notice>{error}</Notice>}
          {backendMode === 'local' && (
            <p className="local-note">Local development · Changes are saved in local PostgreSQL.</p>
          )}
          {backendMode === 'unconfigured' && (
            <Notice kind="info">
              Connect the fresh Supabase project to activate shared trips. See README setup
              instructions.
            </Notice>
          )}
        </section>
      </main>
      {trips.length > 0 && (
        <section className="saved-trips">
          <h2>Pick up where you left off</h2>
          <div className="saved-grid">
            {trips.map((t) => (
              <button
                className="saved-trip"
                key={t.id}
                onClick={() => onOpen({ action: 'get', tripId: t.id }).catch(() => {})}
              >
                <span className="saved-icon">
                  <Route size={23} />
                </span>
                <span>
                  <strong>{t.name}</strong>
                  <small>
                    {t.origin} to {t.destination} · {shortDate(t.startDate)}
                  </small>
                </span>
                <ArrowRight size={18} />
              </button>
            ))}
          </div>
        </section>
      )}
      {listError && backendMode !== 'unconfigured' && (
        <div className="entry-list-error">
          <Notice>{listError}</Notice>
          <Button
            variant="text"
            onClick={() =>
              request({ action: 'list' })
                .then((r) => {
                  setTrips(r.trips);
                  setListError('');
                })
                .catch((e) => setListError(e.message))
            }
          >
            Retry loading your trips
          </Button>
        </div>
      )}
      <footer className="entry-footer">
        <span>TripSplit · Built on RoadTrip</span>
        <span>Less keeping tabs. More making memories.</span>
      </footer>
    </div>
  );
}
