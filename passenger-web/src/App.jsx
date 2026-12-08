import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Route,
  MapPin,
  Users,
  Plus,
  ArrowRight,
  ArrowUpRight,
  ReceiptText,
  Wallet,
  ChartNoAxesCombined,
  LayoutDashboard,
  Share2,
  Settings2,
  TrainFront,
  BusFront,
  CarFront,
  Bike,
  Footprints,
  Plane,
  Check,
  Copy,
  LogOut,
  RefreshCw,
  Navigation,
  Pencil,
  Trash2,
  LockKeyhole,
  CircleCheck,
  Sparkles,
  Download,
  X,
  Clock3,
  ChevronRight,
  MessageSquarePlus,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import Entry from './components/entry';
import ExpenseForm from './components/expense-form';
import RouteEditor from './components/route-editor';
import { MODE_LABELS } from './lib/constants';
import { Avatar, Button, Empty, Field, Modal, Notice } from './components/ui';
import { CategoryChart, DayChart } from './components/charts';
import { useTrip } from './lib/use-trip';
import { backendMode } from './lib/api';
import { dateTime, fromLocal, localInput, shortDate } from './lib/time';
import { analysis, eligible, money } from '../../supabase/functions/_shared/domain.js';
import './App.css';
const OptionalMap = lazy(() => import('./components/optional-map'));
const PlacesInput = lazy(() =>
  import('./components/optional-map').then((m) => ({ default: m.PlacesInput })),
);
const hasMaps = Boolean(
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY || import.meta.env.VITE_GOOGLE_PLACES_API_KEY,
);
const modeIcons = {
  car: CarFront,
  bus: BusFront,
  train: TrainFront,
  flight: Plane,
  bike: Bike,
  walking: Footprints,
};
const tabs = [
  ['overview', 'Overview', LayoutDashboard],
  ['route', 'Route', Route],
  ['expenses', 'Expenses', ReceiptText],
  ['balances', 'Balances', Wallet],
  ['summary', 'Summary', ChartNoAxesCombined],
];
function ModeIcon({ mode, ...props }) {
  const Icon = modeIcons[mode] || CarFront;
  return <Icon {...props} />;
}
function PersonName({ trip, id }) {
  return trip.members.find((m) => m.id === id)?.name || 'Member';
}
function Status({ status }) {
  return (
    <span className={`status ${status}`}>
      <span />
      {status === 'active' ? 'Trip in progress' : status[0].toUpperCase() + status.slice(1)}
    </span>
  );
}
function navigateLeg(from, to, mode) {
  const supported = {
    car: 'driving',
    bike: 'two-wheeler',
    walking: 'walking',
    train: 'transit',
    bus: 'transit',
  };
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from.name)}&destination=${encodeURIComponent(to.name)}${supported[mode] ? `&travelmode=${supported[mode]}` : ''}`;
}
function downloadCSV(trip) {
  const escape = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replaceAll('"', '""')}"`;
  };
  const rows = [
    [
      'Title',
      'Category',
      'Date/time',
      'Paid by',
      'Participant',
      'Share (' + trip.currency + ')',
      'Fixed cost',
      'Notes',
    ],
  ];
  for (const e of trip.expenses)
    for (const s of e.shares)
      rows.push([
        e.title,
        e.category,
        dateTime(e.occurredAt, trip.timeZone),
        trip.members.find((m) => m.id === e.paidBy)?.name,
        trip.members.find((m) => m.id === s.memberId)?.name,
        money(s.amount, trip.currency),
        e.fixed ? 'Yes' : 'No',
        e.notes,
      ]);
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(escape).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
    url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = 'tripsplit-expenses.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function App() {
  const api = useTrip(),
    [tab, setTab] = useState('overview'),
    [modal, setModal] = useState(null),
    [toast, setToast] = useState('');
  const initial = useRef(new URLSearchParams(location.search).get('trip'));
  const openTrip = api.open;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, api.state?.trip.id]);
  useEffect(() => {
    if (initial.current) openTrip({ action: 'get', tripId: initial.current }).catch(() => {});
  }, [openTrip]);
  const notification = useRef(null);
  useEffect(() => () => clearTimeout(notification.current), []);
  function notify(message) {
    setToast(message);
    clearTimeout(notification.current);
    notification.current = setTimeout(() => setToast(''), 4000);
  }
  const a = useMemo(() => (api.state ? analysis(api.state.trip) : null), [api.state]);
  async function open(body) {
    const result = await api.open(body);
    history.replaceState(null, '', `?trip=${result.trip.id}`);
    setTab('overview');
    return result;
  }
  function goHome() {
    api.leave();
    history.replaceState(null, '', location.pathname);
    setModal(null);
  }
  if (!api.state) return <Entry onOpen={open} working={api.working} error={api.error} />;
  const { trip, memberId } = api.state,
    member = trip.members.find((m) => m.id === memberId),
    own = a.rows.find((m) => m.id === memberId),
    admin = member.role === 'admin';
  const editable =
    trip.status === 'active' &&
    (admin || !member.leftAt || Date.parse(member.leftAt) > (api.syncedAt?.getTime() || 0));
  const invite = `${location.origin}${location.pathname}?room=${trip.pin}`;
  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      notify(`${label} copied`);
    } catch {
      notify('Copy is unavailable. Select and copy the invitation link below.');
    }
  }
  async function mutate(type, data, id) {
    const result = await api.mutate(type, data, id);
    notify(
      type === 'expense.save'
        ? 'Expense saved'
        : type === 'route.save'
          ? 'Route updated'
          : 'Change saved',
    );
    return result;
  }
  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="wordmark" onClick={goHome} aria-label="TripSplit home">
          <span className="brand-mark">
            <Route size={23} />
          </span>
          TripSplit<span className="wordmark-dot">.</span>
        </button>
        <div className="workspace-label">
          <span className="topbar-divider" />
          <span>{trip.name}</span>
          <ChevronRight size={14} />
        </div>
        <div className="topbar-actions">
          <button
            className="quiet-button members-trigger"
            onClick={() => setModal({ type: 'members' })}
          >
            <Users size={17} />
            <span>{trip.members.length} friends</span>
          </button>
          <button
            className="quiet-button"
            aria-label="Invite friends"
            onClick={() => setModal({ type: 'invite' })}
          >
            <Share2 size={17} />
            <span>Invite friends</span>
          </button>
          <button
            className="icon-button mobile-settings"
            aria-label="Trip settings"
            onClick={() => setModal({ type: 'settings' })}
            hidden={!admin}
          >
            <Settings2 size={18} />
          </button>
          <button
            className="profile-button"
            aria-label={`Signed in as ${member.name}`}
            onClick={() => setModal({ type: 'members' })}
          >
            <Avatar member={member} size="small" />
          </button>
        </div>
      </header>
      <div className="workspace">
        <aside className="sidebar">
          <div className="trip-menu">
            <span className="trip-menu-icon">
              <Route size={23} />
            </span>
            <div>
              <strong>{trip.name}</strong>
              <small>
                {shortDate(trip.startDate)} – {shortDate(trip.endDate)}
              </small>
            </div>
          </div>
          <nav aria-label="Trip navigation">
            {tabs.map(([id, label, Icon]) => (
              <button
                key={id}
                className={tab === id ? 'active' : ''}
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => setTab(id)}
              >
                <Icon size={19} />
                <span>{label}</span>
                {id === 'route' && trip.suggestions.some((s) => s.status === 'pending') && (
                  <span className="nav-count">
                    {trip.suggestions.filter((s) => s.status === 'pending').length}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="group-avatars">
              {trip.members.slice(0, 4).map((m) => (
                <Avatar member={m} key={m.id} size="small" />
              ))}
            </div>
            <p>Better with your people.</p>
            <button className="quiet-button" onClick={() => setModal({ type: 'members' })}>
              <Users size={17} />
              Manage group
            </button>
            {admin && (
              <button className="quiet-button" onClick={() => setModal({ type: 'settings' })}>
                <Settings2 size={17} />
                Trip settings
              </button>
            )}
            <button className="quiet-button" onClick={goHome}>
              <LogOut size={17} />
              Your trips
            </button>
            <span className="sync-status">
              <span className={api.syncError ? 'offline-dot' : 'online-dot'} />
              {api.syncError
                ? 'Reconnecting…'
                : backendMode === 'local'
                  ? 'Local database connected'
                  : 'Shared trip connected'}
              <button className="icon-button" aria-label="Refresh trip" onClick={api.refresh}>
                <RefreshCw size={13} />
              </button>
            </span>
          </div>
        </aside>
        <main className="main-content" id="main-content">
          <div className="page-heading">
            <div>
              <div className="trip-context">
                <span>
                  {shortDate(trip.startDate)} – {shortDate(trip.endDate)} · {trip.currency}
                </span>
                <Status status={trip.status} />
              </div>
              <h1>{tab === 'overview' ? trip.name : tabs.find((t) => t[0] === tab)[1]}</h1>
              <p>
                {tab === 'overview'
                  ? 'A little less planning. A little more being there.'
                  : tab === 'route'
                    ? 'Every stop, in the right order. Everyone on the same page.'
                    : tab === 'expenses'
                      ? 'The big bookings and the little things in between.'
                      : tab === 'balances'
                        ? 'What everyone paid, what everyone shared, and where things stand.'
                        : 'The whole journey, down to the last fair share.'}
              </p>
            </div>
            {editable && (
              <Button onClick={() => setModal({ type: tab === 'route' ? 'route' : 'expense' })}>
                <Plus size={18} />
                {tab === 'route' ? 'Edit route' : 'Add expense'}
              </Button>
            )}
          </div>
          {api.error && (
            <div className="dismissible">
              <Notice>{api.error}</Notice>
              <button
                className="icon-button"
                aria-label="Dismiss error"
                onClick={() => api.setError('')}
              >
                <X size={18} />
              </button>
            </div>
          )}
          {api.syncError && (
            <Notice>
              {api.syncError}{' '}
              <button className="inline-link" onClick={api.refresh}>
                Retry sync
              </button>
            </Notice>
          )}
          {trip.status === 'closed' && (
            <div className="closed-banner">
              <LockKeyhole size={18} />
              <span>
                Trip closed. The ledger is frozen as of {dateTime(trip.closedAt, trip.timeZone)}.
              </span>
              {admin && (
                <Button
                  variant="text"
                  busy={api.working}
                  onClick={() => mutate('trip.reopen', {}).catch(() => {})}
                >
                  Reopen for corrections
                </Button>
              )}
            </div>
          )}
          {tab === 'overview' && (
            <>
              <RouteBanner trip={trip} onRoute={() => setTab('route')} />
              <div className="metric-strip">
                <div>
                  <span>Total trip spend</span>
                  <strong>{money(a.total, trip.currency)}</strong>
                  <small>{trip.expenses.length} shared expenses</small>
                </div>
                <div>
                  <span>Your share</span>
                  <strong>{money(own.consumed, trip.currency)}</strong>
                  <small>From your saved expense allocations</small>
                </div>
                <div className="your-balance">
                  <span>
                    {own.net > 0 ? 'You are owed' : own.net < 0 ? 'You owe' : 'Your balance'}
                  </span>
                  <strong>{money(Math.abs(own.net), trip.currency)}</strong>
                  <small>
                    {own.net === 0 ? 'All square for now.' : 'We’ll make settling up simple.'}
                  </small>
                </div>
              </div>
              <div className="overview-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Along the way</h2>
                    <button className="inline-link" onClick={() => setTab('route')}>
                      View route
                      <ArrowRight size={15} />
                    </button>
                  </div>
                  <RouteList trip={trip} compact />
                  <div className="panel-bottom">
                    <span>
                      <Users size={16} />
                      {trip.members.length} people, one shared plan
                    </span>
                    <button className="inline-link" onClick={() => setModal({ type: 'invite' })}>
                      Invite a friend
                    </button>
                  </div>
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Recent expenses</h2>
                    <button className="inline-link" onClick={() => setTab('expenses')}>
                      View all
                      <ArrowRight size={15} />
                    </button>
                  </div>
                  {trip.expenses.length ? (
                    <ExpenseList
                      trip={trip}
                      expenses={[...trip.expenses]
                        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
                        .slice(0, 4)}
                      onDetail={(expense) => setModal({ type: 'expense-detail', expense })}
                    />
                  ) : (
                    <Empty
                      title="Start with the first shared cost"
                      icon={ReceiptText}
                      action={
                        editable && (
                          <Button variant="text" onClick={() => setModal({ type: 'expense' })}>
                            Add an expense
                          </Button>
                        )
                      }
                    >
                      A meal, a booking, a little detour. Keep it all together.
                    </Empty>
                  )}
                  <div className="panel-bottom">
                    <span>
                      <CircleCheck size={16} />
                      Every share adds up. Exactly.
                    </span>
                  </div>
                </section>
              </div>
              <div className="overview-grid lower-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Spending by category</h2>
                    <span className="subtle">{trip.currency}</span>
                  </div>
                  <CategoryChart rows={a.category} currency={trip.currency} total={a.total} />
                </section>
                <section className="panel activity-panel">
                  <div className="panel-heading">
                    <h2>Trip activity</h2>
                    <span className="subtle">Shared with the group</span>
                  </div>
                  <Activity trip={trip} />
                </section>
              </div>
            </>
          )}
          {tab === 'route' && (
            <>
              <RouteBanner
                trip={trip}
                onRoute={editable ? () => setModal({ type: 'route' }) : null}
              />
              <div className="route-columns">
                <section className="panel">
                  <div className="panel-heading">
                    <h2>The itinerary</h2>
                    <span className="subtle">
                      {trip.stops.length} stops · {trip.legs.length} journeys
                    </span>
                  </div>
                  <RouteList trip={trip} />
                  {hasMaps && (
                    <details className="map-details">
                      <summary>Show optional Google Maps preview</summary>
                      <Suspense fallback={<p>Loading optional map…</p>}>
                        <OptionalMap key={trip.routeVersion} trip={trip} />
                      </Suspense>
                    </details>
                  )}
                </section>
                <section className="panel suggestions-panel">
                  <div className="panel-heading">
                    <h2>Suggested stops</h2>
                    {editable && (
                      <button
                        className="icon-button"
                        aria-label="Suggest a stop"
                        onClick={() => setModal({ type: 'suggest' })}
                      >
                        <Plus size={20} />
                      </button>
                    )}
                  </div>
                  <p className="panel-description">
                    A great coffee stop? A spontaneous detour? Suggest it. Your admin has the final
                    say.
                  </p>
                  {trip.suggestions.length ? (
                    <div className="suggestions">
                      {[...trip.suggestions].reverse().map((s) => (
                        <article className="suggestion" key={s.id}>
                          <div>
                            <MapPin size={19} />
                            <strong>{s.name}</strong>
                            <Status status={s.status} />
                          </div>
                          <p>
                            by <PersonName trip={trip} id={s.suggestedBy} />
                          </p>
                          {s.notes && <p>{s.notes}</p>}
                          {admin && editable && s.status === 'pending' && (
                            <div className="suggestion-actions">
                              <Button
                                variant="approve"
                                busy={api.working}
                                onClick={() =>
                                  mutate('suggestion.resolve', {
                                    id: s.id,
                                    expectedRevision: s.revision,
                                    status: 'approved',
                                  }).catch(() => {})
                                }
                              >
                                <Check size={16} />
                                Approve
                              </Button>
                              <Button
                                variant="reject"
                                busy={api.working}
                                onClick={() =>
                                  mutate('suggestion.resolve', {
                                    id: s.id,
                                    expectedRevision: s.revision,
                                    status: 'rejected',
                                  }).catch(() => {})
                                }
                              >
                                Reject
                              </Button>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <Empty title="Room for a little spontaneity" icon={MapPin}>
                      Your group’s suggestions will appear here, with live approval updates.
                    </Empty>
                  )}
                  {editable && (
                    <Button variant="secondary" onClick={() => setModal({ type: 'suggest' })}>
                      <MessageSquarePlus size={17} />
                      Suggest a stop
                    </Button>
                  )}
                </section>
              </div>
            </>
          )}
          {tab === 'expenses' && (
            <ExpensesView
              trip={trip}
              editable={editable}
              onAdd={() => setModal({ type: 'expense' })}
              onDetail={(expense) => setModal({ type: 'expense-detail', expense })}
            />
          )}
          {tab === 'balances' && (
            <>
              <div className="balance-intro">
                <Wallet size={28} />
                <div>
                  <h2>A fair share for everyone.</h2>
                  <p>Balance = paid − consumed. Your own share is already accounted for.</p>
                </div>
                <strong>
                  {money(a.total, trip.currency)}
                  <small>total shared cost</small>
                </strong>
              </div>
              <BalanceTable trip={trip} rows={a.rows} memberId={memberId} />
              <Settlement trip={trip} result={a.settlement} />
            </>
          )}
          {tab === 'summary' && (
            <>
              <div className="summary-top">
                <div>
                  <span>Total trip cost</span>
                  <strong>{money(a.total, trip.currency)}</strong>
                  <p>
                    {trip.expenses.length} expenses · {trip.members.length} people ·{' '}
                    {trip.stops.length} stops
                  </p>
                </div>
                <div className="summary-actions">
                  <Button variant="secondary" onClick={() => downloadCSV(trip)}>
                    <Download size={17} />
                    Export expenses
                  </Button>
                  {admin && trip.status === 'active' && (
                    <Button variant="secondary" onClick={() => setModal({ type: 'close' })}>
                      <LockKeyhole size={17} />
                      Close trip & settle
                    </Button>
                  )}
                </div>
              </div>
              <div className="overview-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Category breakdown</h2>
                    <span className="subtle">{trip.currency}</span>
                  </div>
                  <CategoryChart rows={a.category} currency={trip.currency} total={a.total} />
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Day-wise spending</h2>
                    <span className="subtle">{trip.timeZone}</span>
                  </div>
                  {a.days.length ? (
                    <DayChart rows={a.days} currency={trip.currency} />
                  ) : (
                    <Empty title="Your spending story starts here" icon={ChartNoAxesCombined}>
                      Daily totals will appear after your first expense.
                    </Empty>
                  )}
                  <details className="data-details">
                    <summary>View daily amounts</summary>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Spend ({trip.currency})</th>
                        </tr>
                      </thead>
                      <tbody>
                        {a.days.map((d) => (
                          <tr key={d.date}>
                            <td>{d.date}</td>
                            <td>{money(d.amount, trip.currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                </section>
              </div>
              <BalanceTable trip={trip} rows={a.rows} memberId={memberId} />
              <Settlement trip={trip} result={a.settlement} />
            </>
          )}
          <footer className="workspace-footer">
            <span>TripSplit · Good trips. Fair shares.</span>
            <span>
              {api.syncedAt
                ? `Updated ${api.syncedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`
                : ''}{' '}
              · {trip.timeZone}
            </span>
          </footer>
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CircleCheck size={18} />
          {toast}
        </div>
      )}
      {modal?.type === 'expense' && (
        <ExpenseForm
          trip={trip}
          member={member}
          expense={modal.expense}
          onSave={mutate}
          onClose={() => setModal(null)}
          working={api.working}
        />
      )}
      {modal?.type === 'route' && (
        <RouteEditor
          trip={trip}
          onSave={mutate}
          onClose={() => setModal(null)}
          working={api.working}
        />
      )}
      {modal?.type === 'suggest' && (
        <SuggestForm onClose={() => setModal(null)} onSave={mutate} working={api.working} />
      )}
      {modal?.type === 'members' && (
        <Members
          trip={trip}
          current={member}
          working={api.working}
          onSave={mutate}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'settings' && (
        <Settings
          trip={trip}
          working={api.working}
          onSave={mutate}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'invite' && (
        <Modal title="Bring your people along" onClose={() => setModal(null)}>
          <p className="dialog-description">
            Scan the QR code or share this link. Every friend gets their own identity and recorded
            join time.
          </p>
          <div className="invite-qr">
            <QRCodeSVG
              value={invite}
              size={180}
              bgColor="#ffffff"
              fgColor="#134e4a"
              marginSize={3}
            />
          </div>
          <div className="invite-code">
            <span>Trip join code</span>
            <strong>{trip.pin}</strong>
            <button
              className="icon-button"
              aria-label="Copy join code"
              onClick={() => copy(trip.pin, 'Join code')}
            >
              <Copy size={19} />
            </button>
          </div>
          <Field label="Shareable invitation">
            <input readOnly value={invite} onFocus={(e) => e.target.select()} />
          </Field>
          <div className="dialog-actions">
            <Button variant="secondary" onClick={() => copy(invite, 'Invitation link')}>
              <Copy size={17} />
              Copy link
            </Button>
            <Button
              onClick={async () => {
                try {
                  if (navigator.share)
                    await navigator.share({
                      title: trip.name,
                      text: 'Join our trip on TripSplit',
                      url: invite,
                    });
                  else await copy(invite, 'Invitation link');
                } catch {
                  /* User cancelled the share sheet. */
                }
              }}
            >
              <Share2 size={17} />
              Share invite
            </Button>
          </div>
          <p className="form-hint">
            Share with trusted friends. The code grants trip membership, not admin rights.
          </p>
        </Modal>
      )}
      {modal?.type === 'expense-detail' && (
        <ExpenseDetail
          trip={trip}
          member={member}
          expense={trip.expenses.find((e) => e.id === modal.expense.id)}
          editable={editable}
          working={api.working}
          onClose={() => setModal(null)}
          onEdit={(expense) => setModal({ type: 'expense', expense })}
          onDelete={async (expense) => {
            await mutate('expense.delete', { id: expense.id, expectedRevision: expense.revision });
            setModal(null);
          }}
        />
      )}
      {modal?.type === 'close' && (
        <Modal title="Ready to settle up?" onClose={() => setModal(null)}>
          <p className="dialog-description">
            Closing the trip freezes its expense ledger and generates the final analysis. All{' '}
            {trip.members.length} members can still view the summary. You can reopen it for
            corrections.
          </p>
          <div className="close-total">
            <span>Final trip cost</span>
            <strong>{money(a.total, trip.currency)}</strong>
          </div>
          <div className="dialog-actions">
            <Button variant="secondary" onClick={() => setModal(null)}>
              Keep trip open
            </Button>
            <Button
              busy={api.working}
              onClick={async () => {
                try {
                  await mutate('trip.close', {});
                  setModal(null);
                  setTab('summary');
                } catch {
                  /* Error remains visible. */
                }
              }}
            >
              Close trip & settle
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function RouteBanner({ trip, onRoute }) {
  return (
    <section className="route-banner">
      <div className="banner-content">
        <span className="banner-icon">
          <Route size={22} />
        </span>
        <h2>
          {trip.origin}
          <span className="banner-route-line" />
          <span>{trip.destination}</span>
        </h2>
        <p>{trip.stops.length} stops. A shared plan. Plenty of room for the unexpected.</p>
        {onRoute && (
          <button className="banner-button" onClick={onRoute}>
            Explore your route
            <ArrowUpRight size={17} />
          </button>
        )}
      </div>
      <div className="banner-map" aria-hidden="true">
        <svg viewBox="0 0 440 200" fill="none">
          <path
            className="map-road secondary-road"
            d="M-20 155C70 155 75 40 180 62S300 220 465 85"
          />
          <path className="map-road" d="M-20 65C65 20 120 183 209 125S360 18 460 62" />
          <path
            className="map-road secondary-road"
            d="M95-20C90 55 244 39 249 118S219 205 320 225"
          />
          <path
            d="M49 67C93 71 113 136 167 140S235 96 295 61S364 39 393 46"
            stroke="#239b8b"
            strokeWidth="3"
            strokeDasharray="5 6"
          />
          {[
            [49, 67],
            [167, 140],
            [295, 61],
            [393, 46],
          ].map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r="10" fill="#eaf8ed" stroke="#0f766e" strokeWidth="2" />
              <circle cx={x} cy={y} r="3" fill="#0f766e" />
            </g>
          ))}
        </svg>
        <span className="map-label map-label-a">{trip.origin}</span>
        <span className="map-label map-label-b">{trip.destination}</span>
        <span className="map-schematic">Route illustration</span>
      </div>
    </section>
  );
}
function RouteList({ trip, compact = false }) {
  const stops =
    compact && trip.stops.length > 4 ? [...trip.stops.slice(0, 3), trip.stops.at(-1)] : trip.stops;
  return (
    <ol className={`itinerary ${compact ? 'compact' : ''}`}>
      {stops.map((s, index) => {
        const realIndex = trip.stops.findIndex((x) => x.id === s.id),
          leg = trip.legs[realIndex];
        return (
          <li key={s.id}>
            <div
              className={`route-dot ${index === 0 ? 'start' : index === stops.length - 1 ? 'end' : ''}`}
            >
              {index === stops.length - 1 ? <MapPin size={14} /> : null}
            </div>
            <div className="itinerary-stop">
              <div className="stop-title">
                <h3>{s.name}</h3>
                <span>
                  {realIndex === 0
                    ? 'Start'
                    : realIndex === trip.stops.length - 1
                      ? 'Finish'
                      : `Stop ${realIndex}`}
                </span>
              </div>
              {!compact && (
                <>
                  <div className="stop-times">
                    <span>
                      <Clock3 size={14} />
                      Arrival: {dateTime(s.arrivalAt, trip.timeZone)}
                    </span>
                    <span>Departure: {dateTime(s.departureAt, trip.timeZone)}</span>
                    {s.arrivalAt && s.departureAt && (
                      <span>
                        Stay:{' '}
                        {Math.round((Date.parse(s.departureAt) - Date.parse(s.arrivalAt)) / 60000)}{' '}
                        min
                      </span>
                    )}
                  </div>
                  {s.notes && <p className="stop-note">{s.notes}</p>}
                </>
              )}
              {leg && index < stops.length - 1 && (
                <div className="travel-leg">
                  <ModeIcon mode={leg.mode} size={15} />
                  <span>
                    {MODE_LABELS[leg.mode]}
                    {compact && trip.stops.length > 4 && index === 2
                      ? ` · ${trip.stops.length - 4} more ${trip.stops.length - 4 === 1 ? 'stop' : 'stops'}`
                      : ''}
                  </span>
                  {!compact && leg.mode !== 'flight' && (
                    <a
                      href={navigateLeg(s, trip.stops[realIndex + 1], leg.mode)}
                      target="_blank"
                      rel="noreferrer"
                      className="navigate-link"
                    >
                      <Navigation size={13} />
                      Navigate
                    </a>
                  )}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
function ExpenseList({ trip, expenses, onDetail }) {
  return (
    <div className="expense-list">
      {expenses.map((e) => (
        <button className="expense-row" key={e.id} onClick={() => onDetail(e)}>
          <span className={`expense-symbol ${e.category}`}>
            <ReceiptText size={19} />
          </span>
          <span className="expense-identity">
            <strong>{e.title}</strong>
            <small>
              <PersonName trip={trip} id={e.paidBy} /> paid · {e.shares.length} people
              {e.fixed ? ' · Fixed cost' : ''}
            </small>
          </span>
          <span className="expense-value">
            <strong>{money(e.amount, trip.currency)}</strong>
            <small>
              {dateTime(e.occurredAt, trip.timeZone, { hour: undefined, minute: undefined })}
            </small>
          </span>
          <ChevronRight size={15} />
        </button>
      ))}
    </div>
  );
}
function ExpensesView({ trip, editable, onAdd, onDetail }) {
  const [query, setQuery] = useState(''),
    [category, setCategory] = useState('all');
  const rows = [...trip.expenses]
    .filter(
      (e) =>
        e.title.toLowerCase().includes(query.toLowerCase()) &&
        (category === 'all' || e.category === category),
    )
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  return (
    <section className="panel expenses-panel">
      <div className="expenses-toolbar">
        <input
          aria-label="Search expenses"
          placeholder="Search expenses…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Filter by category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="all">All categories</option>
          {['stay', 'food', 'transport', 'activities', 'shopping', 'other'].map((c) => (
            <option key={c} value={c}>
              {c[0].toUpperCase() + c.slice(1)}
            </option>
          ))}
        </select>
        <span>{rows.length} expenses</span>
      </div>
      {rows.length ? (
        <ExpenseList trip={trip} expenses={rows} onDetail={onDetail} />
      ) : (
        <Empty
          title={trip.expenses.length ? 'No matching expenses' : 'Nothing to split just yet'}
          icon={ReceiptText}
          action={
            editable && (
              <Button onClick={onAdd}>
                <Plus size={17} />
                Add an expense
              </Button>
            )
          }
        >
          {trip.expenses.length
            ? 'Try a different search or category.'
            : 'Add the first shared expense. The right people are included based on when they joined.'}
        </Empty>
      )}
      <div className="expense-total">
        <span>{category !== 'all' || query ? 'Filtered total' : 'Total shared spend'}</span>
        <strong>
          {money(
            rows.reduce((n, e) => n + e.amount, 0),
            trip.currency,
          )}
        </strong>
      </div>
    </section>
  );
}
function BalanceTable({ trip, rows, memberId }) {
  return (
    <section className="panel balance-panel">
      <div className="panel-heading">
        <h2>Paid vs. consumed</h2>
        <span className="subtle">Per-person spend · {trip.currency}</span>
      </div>
      <div className="table-wrap">
        <table className="balance-table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Paid</th>
              <th>Consumed</th>
              <th>Net balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td>
                  <span className="table-person">
                    <Avatar member={m} />
                    <span>
                      <strong>
                        {m.name}
                        {m.id === memberId ? ' (you)' : ''}
                      </strong>
                      <small>
                        {m.leftAt
                          ? 'Left ' +
                            dateTime(m.leftAt, trip.timeZone, {
                              hour: undefined,
                              minute: undefined,
                            })
                          : m.role === 'admin'
                            ? 'Trip admin'
                            : 'Member'}
                      </small>
                    </span>
                  </span>
                </td>
                <td>{money(m.paid, trip.currency)}</td>
                <td>{money(m.consumed, trip.currency)}</td>
                <td>
                  <span className={m.net > 0 ? 'owed' : m.net < 0 ? 'owes' : 'settled'}>
                    {money(Math.abs(m.net), trip.currency)}
                    <small>{m.net > 0 ? 'is owed' : m.net < 0 ? 'owes' : 'all square'}</small>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel-bottom">
        <span>
          <CircleCheck size={16} />
          Total paid equals total consumed. Net balances add up to zero.
        </span>
      </div>
    </section>
  );
}
function Settlement({ trip, result }) {
  return (
    <section className="panel settlement-panel">
      <div className="panel-heading">
        <div>
          <h2>{trip.status === 'closed' ? 'Final settlement' : 'If you settled up now'}</h2>
          <p>
            {result.payments.length
              ? `${result.payments.length} ${result.payments.length === 1 ? 'payment' : 'payments'} to make everyone square.`
              : 'No payments needed. Everyone is square.'}
          </p>
        </div>
        <span className="settlement-badge">
          <Sparkles size={15} />
          {result.optimal ? 'Minimum payments' : 'Simplified payments'}
        </span>
      </div>
      {!result.optimal && (
        <Notice kind="info">
          A valid simplified plan is shown. This group exceeded the exact-search budget, so minimum
          payment count is not proven.
        </Notice>
      )}
      <div className="settlement-list">
        {result.payments.map((p, i) => {
          const from = trip.members.find((m) => m.id === p.from),
            to = trip.members.find((m) => m.id === p.to);
          return (
            <div className="settlement-row" key={i}>
              <Avatar member={from} />
              <strong>{from.name}</strong>
              <span className="payment-direction">
                pays
                <ArrowRight size={18} />
              </span>
              <Avatar member={to} />
              <strong>{to.name}</strong>
              <span className="payment-amount">{money(p.amount, trip.currency)}</span>
            </div>
          );
        })}
      </div>
      <p className="settlement-note">
        These are settlement instructions. No money is transferred by TripSplit.
      </p>
    </section>
  );
}
function Activity({ trip }) {
  return (
    <ol className="activity-list">
      {trip.activity
        .slice(-4)
        .reverse()
        .map((event) => (
          <li key={event.id}>
            <span className="activity-dot" />
            <div>
              <p>
                <strong>{event.actor}</strong> {event.message}
              </p>
              <small>{dateTime(event.at, trip.timeZone)}</small>
            </div>
          </li>
        ))}
    </ol>
  );
}
function SuggestForm({ onClose, onSave, working }) {
  const [form, setForm] = useState({ name: '', notes: '', lat: null, lng: null }),
    [error, setError] = useState('');
  const id = useRef(crypto.randomUUID());
  const input = (
    <input
      value={form.name}
      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value, lat: null, lng: null }))}
      required
      maxLength={200}
      placeholder="Food, a viewpoint, a rest stop…"
    />
  );
  return (
    <Modal title="Suggest a stop" onClose={onClose}>
      <p className="dialog-description">
        Good detours are a group effort. Your admin can approve this and add it to the shared route.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await onSave('suggestion.add', form, id.current);
            onClose();
          } catch (e) {
            setError(e.message);
          }
        }}
      >
        <Field label="Place or stop">
          {hasMaps ? (
            <Suspense fallback={input}>
              <PlacesInput
                value={form.name}
                onChange={(name) => setForm((f) => ({ ...f, name, lat: null, lng: null }))}
                onPlace={(place) => setForm((f) => ({ ...f, ...place }))}
              />
            </Suspense>
          ) : (
            input
          )}
        </Field>
        <Field label="Why stop here? (optional)">
          <textarea
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            rows={3}
            maxLength={1000}
          />
        </Field>
        {error && <Notice>{error}</Notice>}
        <div className="dialog-actions">
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={working}>
            Send suggestion
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function Members({ trip, current, onSave, onClose, working }) {
  const [editing, setEditing] = useState(null),
    [error, setError] = useState('');
  return (
    <Modal title="Your travel people" onClose={onClose} wide>
      <p className="dialog-description">
        Participation dates control the default split for new expenses. Existing expense shares stay
        exactly as saved.
      </p>
      <div className="members-list">
        {trip.members.map((m) => (
          <div className="member-row" key={m.id}>
            <Avatar member={m} />
            <div>
              <strong>
                {m.name}
                {m.id === current.id ? ' (you)' : ''}
              </strong>
              <small>
                {m.role === 'admin' ? 'Trip admin' : 'Member'}
                {m.demoParticipant ? ' · Illustrative demo participant' : ''}
              </small>
              <small>
                From {dateTime(m.joinedAt, trip.timeZone)}
                {m.leftAt ? ` until ${dateTime(m.leftAt, trip.timeZone)}` : ''}
              </small>
            </div>
            {current.role === 'admin' && trip.status === 'active' && (
              <button
                className="icon-button"
                aria-label={`Edit participation for ${m.name}`}
                onClick={() => {
                  setEditing({
                    ...m,
                    joinedInput: localInput(m.joinedAt, trip.timeZone),
                    leftInput: localInput(m.leftAt, trip.timeZone),
                  });
                  setError('');
                }}
              >
                <Pencil size={17} />
              </button>
            )}
          </div>
        ))}
      </div>
      {editing && (
        <form
          className="participation-editor"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await onSave('member.update', {
                id: editing.id,
                expectedRevision: editing.revision,
                name: editing.name,
                joinedAt: fromLocal(editing.joinedInput, trip.timeZone),
                leftAt: fromLocal(editing.leftInput, trip.timeZone),
              });
              setEditing(null);
            } catch (e) {
              setError(e.message);
            }
          }}
        >
          <h3>Participation · {editing.name}</h3>
          <div className="form-grid">
            <Field label="Participating from">
              <input
                type="datetime-local"
                required
                value={editing.joinedInput}
                onInput={(e) => setEditing((m) => ({ ...m, joinedInput: e.target.value }))}
              />
            </Field>
            <Field label="Left / inactive from" hint="Leave blank for an active member.">
              <input
                type="datetime-local"
                value={editing.leftInput}
                onInput={(e) => setEditing((m) => ({ ...m, leftInput: e.target.value }))}
              />
            </Field>
          </div>
          <p className="form-hint">
            Times in {trip.timeZone}. Recorded account join:{' '}
            {dateTime(editing.recordedJoinAt, trip.timeZone)}.
          </p>
          {error && <Notice>{error}</Notice>}
          <div className="dialog-actions">
            <Button variant="secondary" type="button" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" busy={working}>
              Save participation
            </Button>
          </div>
        </form>
      )}
      <p className="form-hint">
        Joining from another device creates a separate guest identity. Keep this browser’s site data
        to retain your access.
      </p>
    </Modal>
  );
}
function Settings({ trip, onSave, onClose, working }) {
  const [form, setForm] = useState({
      name: trip.name,
      startDate: trip.startDate,
      endDate: trip.endDate,
    }),
    [error, setError] = useState('');
  const revision = useRef(trip.version);
  return (
    <Modal title="Trip settings" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await onSave('trip.update', { ...form, expectedVersion: revision.current });
            onClose();
          } catch (e) {
            setError(e.message);
          }
        }}
      >
        <Field label="Trip name">
          <input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            required
            maxLength={100}
          />
        </Field>
        <div className="form-grid">
          <Field label="Start date">
            <input
              type="date"
              value={form.startDate}
              onInput={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
              required
            />
          </Field>
          <Field label="End date">
            <input
              type="date"
              min={form.startDate}
              value={form.endDate}
              onInput={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
              required
            />
          </Field>
        </div>
        <p className="form-hint">
          Base currency: {trip.currency}. Timezone: {trip.timeZone}. These stay fixed so saved
          expenses remain consistent.
        </p>
        {error && <Notice>{error}</Notice>}
        <div className="dialog-actions">
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={working}>
            Save settings
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function ExpenseDetail({ trip, member, expense, editable, onClose, onEdit, onDelete, working }) {
  const [confirmDelete, setConfirmDelete] = useState(false),
    [error, setError] = useState('');
  if (!expense)
    return (
      <Modal title="Expense removed" onClose={onClose}>
        <p>Someone removed this expense. The ledger has updated.</p>
      </Modal>
    );
  const canEdit = editable && (member.role === 'admin' || expense.createdBy === member.id);
  return (
    <Modal title={expense.title} onClose={onClose}>
      <div className="expense-detail-total">
        <strong>{money(expense.amount, trip.currency)}</strong>
        <span className="capitalize">
          {expense.category}
          {expense.fixed ? ' · Fixed cost' : ''}
        </span>
      </div>
      <p className="dialog-description">
        <PersonName trip={trip} id={expense.paidBy} /> paid on{' '}
        {dateTime(expense.occurredAt, trip.timeZone)}. Split{' '}
        {expense.splitType === 'equal' ? 'equally' : 'by exact amounts'} between{' '}
        {expense.shares.length} people.
      </p>
      <h3>Why this split?</h3>
      <p className="form-hint">
        These are the allocations saved with the expense. Later joins and participation changes do
        not rewrite them.
      </p>
      <div className="saved-shares">
        {trip.members.map((m) => {
          const share = expense.shares.find((s) => s.memberId === m.id);
          return (
            <div key={m.id}>
              <Avatar member={m} size="small" />
              <span>
                {m.name}
                <small>
                  {share
                    ? 'Included in this expense'
                    : eligible(m, expense.occurredAt)
                      ? 'Not selected for this expense'
                      : 'Outside participation dates'}
                </small>
              </span>
              <strong>{money(share?.amount || 0, trip.currency)}</strong>
            </div>
          );
        })}
      </div>
      {expense.overrideReason && (
        <Notice kind="info">Admin override: {expense.overrideReason}</Notice>
      )}
      {expense.notes && <p>{expense.notes}</p>}
      {canEdit && (
        <div className="dialog-actions">
          <Button variant="text" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={16} />
            Delete
          </Button>
          <Button onClick={() => onEdit(expense)}>
            <Pencil size={16} />
            Edit expense
          </Button>
        </div>
      )}
      {confirmDelete && (
        <div className="delete-confirm">
          <p>Delete this expense and recalculate the group’s balances?</p>
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
            Keep expense
          </Button>
          <Button
            variant="reject"
            busy={working}
            onClick={async () => {
              try {
                await onDelete(expense);
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            Delete expense
          </Button>
        </div>
      )}
      {error && <Notice>{error}</Notice>}
    </Modal>
  );
}
