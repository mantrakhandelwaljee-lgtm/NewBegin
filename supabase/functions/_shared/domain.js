// The same deterministic rules run in the Edge Function, local API, and tests.
export class AppError extends Error {
  constructor(message, status = 400, code = 'VALIDATION') {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}
export const CATEGORIES = ['stay', 'food', 'transport', 'activities', 'shopping', 'other'];
export const MODES = ['car', 'bus', 'train', 'flight', 'bike', 'walking'];
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AED', 'CAD', 'AUD', 'KWD'];
export const MAX_MINOR = 1_000_000_000_000;
export function check(ok, message, status = 400, code) {
  if (!ok) throw new AppError(message, status, code);
}
export function text(value, label, max = 200) {
  const result = String(value ?? '').trim();
  check(result.length > 0 && result.length <= max, `${label} must contain 1–${max} characters.`);
  return result;
}
export function digits(currency) {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits;
}
export function parseMoney(value, currency = 'INR') {
  const places = digits(currency);
  const input = String(value).trim();
  check(
    new RegExp(`^\\d+(?:\\.\\d{1,${Math.max(places, 1)}})?$`).test(input) &&
      (places > 0 || !input.includes('.')),
    `Enter a valid amount with up to ${places} decimal places.`,
  );
  const [whole, fraction = ''] = input.split('.');
  const amount = Number(whole) * 10 ** places + Number(fraction.padEnd(places, '0'));
  check(
    Number.isSafeInteger(amount) && amount >= 0 && amount <= MAX_MINOR,
    'Amount is outside the supported range.',
  );
  return amount;
}
export function money(amount, currency = 'INR') {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits(currency),
    maximumFractionDigits: digits(currency),
  }).format(amount / 10 ** digits(currency));
}
export function amountInput(amount, currency = 'INR') {
  return (amount / 10 ** digits(currency)).toFixed(digits(currency));
}
export function timestamp(value, label = 'Date and time') {
  const time = Date.parse(value);
  check(Number.isFinite(time), `${label} is invalid.`);
  return new Date(time).toISOString();
}
function day(value, label) {
  const parsed = Date.parse(`${value}T00:00:00Z`);
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(value || '') &&
      Number.isFinite(parsed) &&
      new Date(parsed).toISOString().slice(0, 10) === value,
    `${label} is invalid.`,
  );
  return value;
}
export function eligible(member, occurredAt) {
  const t = Date.parse(occurredAt);
  return Date.parse(member.joinedAt) <= t && (!member.leftAt || t < Date.parse(member.leftAt));
}
export function splitEqual(amount, participants) {
  check(
    Number.isSafeInteger(amount) && amount > 0 && amount <= MAX_MINOR,
    'Expense amount must be positive.',
  );
  const ids = [...participants].sort();
  check(
    ids.length > 0 && new Set(ids).size === ids.length,
    'Choose at least one distinct participant.',
  );
  const share = Math.floor(amount / ids.length),
    remainder = amount % ids.length;
  return ids.map((memberId, i) => ({ memberId, amount: share + (i < remainder ? 1 : 0) }));
}
export function memberFor(trip, userId) {
  const member = trip.members.find((m) => m.userId === userId);
  check(member, 'You are not a member of this trip.', 403, 'FORBIDDEN');
  return member;
}
function admin(member) {
  check(member.role === 'admin', 'Only the trip admin can do this.', 403, 'FORBIDDEN');
}
function version(actual, expected, label) {
  check(
    actual === expected,
    `${label} changed on another device. Reload the latest version and review your changes.`,
    409,
    'CONFLICT',
  );
}
export function newTrip(input, userId, { id, pin, now }) {
  check(CURRENCIES.includes(input.currency), 'Choose a supported base currency.');
  const startDate = day(input.startDate, 'Start date'),
    endDate = day(input.endDate, 'End date');
  check(startDate <= endDate, 'End date must be on or after the start date.');
  const timeZone = input.timeZone || 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en', { timeZone }).format();
  } catch {
    throw new AppError('Choose a valid timezone.');
  }
  const origin = text(input.origin, 'Origin'),
    destination = text(input.destination, 'Destination');
  const originCoordinates = input.originCoordinates;
  check(
    !originCoordinates ||
      (Number.isFinite(originCoordinates.lat) &&
        Number.isFinite(originCoordinates.lng) &&
        Math.abs(originCoordinates.lat) <= 90 &&
        Math.abs(originCoordinates.lng) <= 180),
    'Origin coordinates are invalid.',
  );
  const memberId = `${id}-owner`;
  return {
    id,
    pin,
    name: text(input.name, 'Trip name', 100),
    origin,
    destination,
    startDate,
    endDate,
    currency: input.currency,
    timeZone,
    status: 'active',
    version: 1,
    routeVersion: 1,
    createdAt: now,
    closedAt: null,
    members: [
      {
        id: memberId,
        userId,
        name: text(input.memberName, 'Your name', 60),
        role: 'admin',
        joinedAt: now,
        recordedJoinAt: now,
        leftAt: null,
        revision: 1,
      },
    ],
    stops: [
      {
        id: `${id}-start`,
        name: origin,
        arrivalAt: null,
        departureAt: null,
        notes: '',
        lat: originCoordinates?.lat ?? null,
        lng: originCoordinates?.lng ?? null,
      },
      {
        id: `${id}-end`,
        name: destination,
        arrivalAt: null,
        departureAt: null,
        notes: '',
        lat: null,
        lng: null,
      },
    ],
    legs: [{ from: `${id}-start`, to: `${id}-end`, mode: 'car' }],
    suggestions: [],
    expenses: [],
    activity: [
      { id: `${id}-created`, actor: input.memberName, message: 'created the trip', at: now },
    ],
    processedCommands: [],
  };
}
function validateStops(stops, legs) {
  check(Array.isArray(stops) && stops.length >= 2, 'A route needs an origin and a destination.');
  check(new Set(stops.map((s) => s.id)).size === stops.length, 'Stop IDs must be unique.');
  const result = stops.map((s) => {
    const arrivalAt = s.arrivalAt ? timestamp(s.arrivalAt, 'Arrival') : null;
    const departureAt = s.departureAt ? timestamp(s.departureAt, 'Departure') : null;
    check(
      !arrivalAt || !departureAt || arrivalAt <= departureAt,
      'Departure must be on or after arrival.',
    );
    const hasCoordinates = s.lat != null || s.lng != null;
    check(
      !hasCoordinates ||
        (Number.isFinite(s.lat) &&
          Number.isFinite(s.lng) &&
          Math.abs(s.lat) <= 90 &&
          Math.abs(s.lng) <= 180),
      'Stop coordinates are invalid.',
    );
    return {
      id: text(s.id, 'Stop ID', 100),
      name: text(s.name, 'Stop name'),
      arrivalAt,
      departureAt,
      notes: String(s.notes || '').slice(0, 2000),
      lat: s.lat ?? null,
      lng: s.lng ?? null,
    };
  });
  check(
    Array.isArray(legs) && legs.length === result.length - 1,
    'Every pair of consecutive stops needs a travel mode.',
  );
  legs.forEach((leg, i) =>
    check(
      leg.from === result[i].id && leg.to === result[i + 1].id && MODES.includes(leg.mode),
      'Travel modes must match the ordered route.',
    ),
  );
  return result;
}
export function reconcileLegs(stops, previous = []) {
  return stops.slice(0, -1).map((s, i) => ({
    from: s.id,
    to: stops[i + 1].id,
    mode: previous.find((l) => l.from === s.id && l.to === stops[i + 1].id)?.mode || 'car',
  }));
}
export function joinTrip(current, userId, name, { now, commandId }) {
  if (current.members.some((m) => m.userId === userId)) return current;
  check(current.status === 'active', 'This trip is closed. Ask the admin to reopen it.', 409);
  const trip = structuredClone(current);
  trip.members.push({
    id: commandId,
    userId,
    name: text(name, 'Your name', 60),
    role: 'member',
    joinedAt: now,
    recordedJoinAt: now,
    leftAt: null,
    revision: 1,
  });
  trip.activity.push({ id: commandId, actor: name.trim(), message: 'joined the trip', at: now });
  trip.version++;
  return trip;
}
export function applyCommand(current, userId, command, now = new Date().toISOString()) {
  const actor = memberFor(current, userId);
  check(command && typeof command === 'object', 'Missing command.');
  const commandId = text(command.id, 'Request ID', 100);
  if (current.processedCommands.includes(commandId)) return current;
  const { type, data = {} } = command;
  if (type === 'trip.reopen') {
    admin(actor);
    check(current.status === 'closed', 'This trip is already open.');
  } else {
    check(
      current.status === 'active',
      'This trip is closed. The admin must reopen it before editing.',
      409,
      'CLOSED',
    );
    check(
      actor.role === 'admin' || !actor.leftAt || Date.parse(actor.leftAt) > Date.parse(now),
      'You have left this trip. Ask the admin to reactivate you.',
      403,
    );
  }
  const trip = structuredClone(current);
  let message;
  switch (type) {
    case 'route.save': {
      version(trip.routeVersion, data.expectedVersion, 'The route');
      trip.stops = validateStops(data.stops, data.legs);
      trip.legs = data.legs.map((l) => ({ from: l.from, to: l.to, mode: l.mode }));
      trip.origin = trip.stops[0].name;
      trip.destination = trip.stops.at(-1).name;
      trip.routeVersion++;
      message = 'updated the shared route';
      break;
    }
    case 'suggestion.add': {
      const s = data;
      if (s.lat != null || s.lng != null)
        check(
          Number.isFinite(s.lat) &&
            Number.isFinite(s.lng) &&
            Math.abs(s.lat) <= 90 &&
            Math.abs(s.lng) <= 180,
          'Coordinates are invalid.',
        );
      trip.suggestions.push({
        id: commandId,
        name: text(s.name, 'Stop name'),
        notes: String(s.notes || '').slice(0, 1000),
        lat: s.lat ?? null,
        lng: s.lng ?? null,
        status: 'pending',
        suggestedBy: actor.id,
        createdAt: now,
        revision: 1,
      });
      message = `suggested ${s.name.trim()}`;
      break;
    }
    case 'suggestion.resolve': {
      admin(actor);
      const s = trip.suggestions.find((s) => s.id === data.id);
      check(s, 'Suggestion not found.', 404);
      version(s.revision, data.expectedRevision, 'This suggestion');
      check(
        s.status === 'pending' && ['approved', 'rejected'].includes(data.status),
        'This suggestion has already been reviewed.',
        409,
      );
      s.status = data.status;
      s.revision++;
      if (s.status === 'approved') {
        const afterIndex = data.afterStopId
          ? trip.stops.findIndex((s) => s.id === data.afterStopId)
          : trip.stops.length - 2;
        check(
          afterIndex >= 0 && afterIndex < trip.stops.length - 1,
          'Choose an insertion point before the destination.',
        );
        const stop = {
          id: `approved-${s.id}`,
          name: s.name,
          lat: s.lat,
          lng: s.lng,
          notes: s.notes,
          arrivalAt: null,
          departureAt: null,
        };
        trip.stops.splice(afterIndex + 1, 0, stop);
        trip.legs = reconcileLegs(trip.stops, trip.legs);
        trip.routeVersion++;
      }
      message = `${data.status} ${s.name}`;
      break;
    }
    case 'expense.save': {
      const id = text(data.id || commandId, 'Expense ID', 100);
      const old = trip.expenses.find((e) => e.id === id);
      if (old) {
        check(
          actor.role === 'admin' || old.createdBy === actor.id,
          'Only the author or admin can edit this expense.',
          403,
        );
        version(old.revision, data.expectedRevision, 'This expense');
      }
      const amount = data.amount;
      check(
        Number.isSafeInteger(amount) && amount > 0 && amount <= MAX_MINOR,
        'Enter a positive expense amount.',
      );
      check(CATEGORIES.includes(data.category), 'Choose a valid category.');
      check(
        trip.members.some((m) => m.id === data.paidBy),
        'Choose a payer from this trip.',
      );
      const occurredAt = timestamp(data.occurredAt, 'Expense time');
      check(['equal', 'exact'].includes(data.splitType), 'Choose equal or exact splitting.');
      let shares;
      if (data.splitType === 'equal') {
        const participants =
          data.participants ?? trip.members.filter((m) => eligible(m, occurredAt)).map((m) => m.id);
        check(Array.isArray(participants), 'Choose participants.');
        shares = splitEqual(amount, participants);
      } else {
        check(Array.isArray(data.shares) && data.shares.length > 0, 'Enter exact shares.');
        shares = data.shares.map((s) => ({ memberId: s.memberId, amount: s.amount }));
        check(
          new Set(shares.map((s) => s.memberId)).size === shares.length,
          'Participants must be distinct.',
        );
        check(
          shares.every(
            (s) => Number.isSafeInteger(s.amount) && s.amount >= 0 && s.amount <= MAX_MINOR,
          ),
          'Exact shares must be non-negative amounts.',
        );
        check(
          shares.reduce((sum, s) => sum + s.amount, 0) === amount,
          'Exact shares must add up to the expense total.',
        );
      }
      check(
        shares.every((s) => trip.members.some((m) => m.id === s.memberId)),
        'Every participant must belong to this trip.',
      );
      const outside = shares.filter(
        (s) =>
          !eligible(
            trip.members.find((m) => m.id === s.memberId),
            occurredAt,
          ),
      );
      if (outside.length) {
        admin(actor);
        check(
          data.allowOutsideWindow === true,
          'Some participants were not on the trip at this time. Only an explicit admin override can include them.',
        );
        text(data.overrideReason, 'Override reason', 500);
      }
      check(
        !data.stopId || trip.stops.some((s) => s.id === data.stopId),
        'Choose a stop from this route.',
      );
      const expense = {
        id,
        title: text(data.title, 'Expense title', 150),
        amount,
        category: data.category,
        occurredAt,
        paidBy: data.paidBy,
        splitType: data.splitType,
        shares,
        fixed: Boolean(data.fixed),
        notes: String(data.notes || '').slice(0, 2000),
        stopId: data.stopId || null,
        overrideReason: outside.length ? data.overrideReason.trim() : null,
        createdBy: old?.createdBy || actor.id,
        createdAt: old?.createdAt || now,
        updatedAt: now,
        revision: (old?.revision || 0) + 1,
      };
      if (old) trip.expenses[trip.expenses.indexOf(old)] = expense;
      else trip.expenses.push(expense);
      message = `${old ? 'edited' : 'added'} ${expense.title}`;
      break;
    }
    case 'expense.delete': {
      const e = trip.expenses.find((e) => e.id === data.id);
      check(e, 'Expense not found.', 404);
      check(
        actor.role === 'admin' || e.createdBy === actor.id,
        'Only the author or admin can delete this expense.',
        403,
      );
      version(e.revision, data.expectedRevision, 'This expense');
      trip.expenses = trip.expenses.filter((x) => x.id !== e.id);
      message = `deleted ${e.title}`;
      break;
    }
    case 'member.update': {
      admin(actor);
      const m = trip.members.find((m) => m.id === data.id);
      check(m, 'Member not found.', 404);
      version(m.revision, data.expectedRevision, 'This member');
      const joinedAt = timestamp(data.joinedAt || m.joinedAt, 'Participation start');
      const leftAt = data.leftAt ? timestamp(data.leftAt, 'Participation end') : null;
      check(!leftAt || joinedAt < leftAt, 'Departure must be later than participation start.');
      m.name = data.name ? text(data.name, 'Member name', 60) : m.name;
      m.joinedAt = joinedAt;
      m.leftAt = leftAt;
      m.revision++;
      message = `updated participation for ${m.name}; existing expense shares are unchanged`;
      break;
    }
    case 'trip.update': {
      admin(actor);
      version(trip.version, data.expectedVersion, 'Trip settings');
      const start = day(data.startDate, 'Start date'),
        end = day(data.endDate, 'End date');
      check(start <= end, 'End date must follow start date.');
      trip.name = text(data.name, 'Trip name', 100);
      trip.startDate = start;
      trip.endDate = end;
      message = 'updated trip settings';
      break;
    }
    case 'trip.close':
      admin(actor);
      trip.status = 'closed';
      trip.closedAt = now;
      message = 'closed the trip and froze its expense ledger';
      break;
    case 'trip.reopen':
      trip.status = 'active';
      trip.closedAt = null;
      message = 'reopened the trip for corrections';
      break;
    default:
      throw new AppError('Unknown action.');
  }
  trip.version++;
  trip.processedCommands.push(commandId);
  trip.activity.push({ id: commandId, actor: actor.name, message, at: now });
  validateLedger(trip);
  return trip;
}
export function validateLedger(trip) {
  const ids = new Set(trip.members.map((m) => m.id));
  check(
    new Set(trip.expenses.map((e) => e.id)).size === trip.expenses.length,
    'Duplicate expense.',
  );
  for (const e of trip.expenses) {
    check(
      ids.has(e.paidBy) && e.shares.every((s) => ids.has(s.memberId)),
      'Invalid ledger member.',
    );
    check(
      e.shares.reduce((n, s) => n + s.amount, 0) === e.amount,
      'Expense shares do not reconcile.',
    );
  }
  const total = trip.expenses.reduce((n, e) => n + e.amount, 0);
  check(
    Number.isSafeInteger(total) && total <= MAX_MINOR,
    'Trip total exceeds the supported range.',
  );
  return true;
}
export function balances(trip) {
  const rows = trip.members.map((m) => ({ ...m, paid: 0, consumed: 0, net: 0 }));
  const byId = new Map(rows.map((m) => [m.id, m]));
  for (const e of trip.expenses) {
    byId.get(e.paidBy).paid += e.amount;
    for (const s of e.shares) byId.get(s.memberId).consumed += s.amount;
  }
  rows.forEach((m) => {
    m.net = m.paid - m.consumed;
  });
  return rows;
}
// Exact debt minimization. A deterministic upper bound is always feasible;
// bounded exhaustive search proves optimality for ordinary trip groups.
export function settle(rows, nodeBudget = 250_000) {
  const entries = rows
    .filter((r) => r.net !== 0)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((r) => ({ id: r.id, net: r.net }));
  check(
    entries.every((e) => Number.isSafeInteger(e.net)) &&
      entries.reduce((n, e) => n + e.net, 0) === 0,
    'Balances must sum to zero.',
  );
  const creditors = entries.filter((e) => e.net > 0).map((e) => ({ ...e }));
  const debtors = entries.filter((e) => e.net < 0).map((e) => ({ id: e.id, net: -e.net }));
  const greedy = [];
  let i = 0,
    j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].net, creditors[j].net);
    greedy.push({ from: debtors[i].id, to: creditors[j].id, amount });
    debtors[i].net -= amount;
    creditors[j].net -= amount;
    if (!debtors[i].net) i++;
    if (!creditors[j].net) j++;
  }
  let best = greedy,
    visited = 0,
    exhausted = false;
  const values = entries.map((e) => e.net),
    path = [];
  function search(start) {
    if (++visited > nodeBudget) {
      exhausted = true;
      return;
    }
    while (start < values.length && values[start] === 0) start++;
    if (start === values.length) {
      if (path.length < best.length) best = path.map((x) => ({ ...x }));
      return;
    }
    const remaining = values.slice(start).filter((v) => v !== 0);
    const lower = Math.max(
      remaining.filter((v) => v > 0).length,
      remaining.filter((v) => v < 0).length,
    );
    if (path.length + lower >= best.length) return;
    const seen = new Set();
    for (let k = start + 1; k < values.length; k++) {
      if (values[start] * values[k] >= 0 || seen.has(values[k])) continue;
      seen.add(values[k]);
      const previous = values[k],
        amount = Math.abs(values[start]);
      path.push(
        values[start] < 0
          ? { from: entries[start].id, to: entries[k].id, amount }
          : { from: entries[k].id, to: entries[start].id, amount },
      );
      values[k] += values[start];
      search(start + 1);
      values[k] = previous;
      path.pop();
      if (previous + values[start] === 0 || exhausted) break;
    }
  }
  search(0);
  return { payments: best, optimal: !exhausted, visited };
}
export function analysis(trip) {
  const rows = balances(trip),
    total = trip.expenses.reduce((n, e) => n + e.amount, 0);
  const category = CATEGORIES.map((name) => ({
    name,
    amount: trip.expenses.filter((e) => e.category === name).reduce((n, e) => n + e.amount, 0),
  }));
  const byDay = new Map();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: trip.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  for (const e of trip.expenses) {
    const key = formatter.format(new Date(e.occurredAt));
    byDay.set(key, (byDay.get(key) || 0) + e.amount);
  }
  // A day with no expense is zero, not missing; keep equal calendar spacing.
  const observed = [...byDay.keys()].sort();
  if (observed.length) {
    const start = observed[0] < trip.startDate ? observed[0] : trip.startDate;
    const end = observed.at(-1) > trip.endDate ? observed.at(-1) : trip.endDate;
    const count = Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
    // Long archival ranges render observed dates at true time positions in the chart.
    if (count <= 3660)
      for (let i = 0; i <= count; i++) {
        const date = new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10);
        if (!byDay.has(date)) byDay.set(date, 0);
      }
  }
  const days = [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, amount]) => ({ date, amount }));
  return { total, rows, category, days, settlement: settle(rows) };
}
export function demoTrip(userId, context) {
  const trip = newTrip(
    {
      name: 'Rajasthan, together',
      origin: 'Delhi',
      destination: 'Udaipur',
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      currency: 'INR',
      timeZone: 'Asia/Kolkata',
      memberName: 'Aman',
    },
    userId,
    context,
  );
  const base = '2026-12-01T00:00:00+05:30';
  trip.members[0].joinedAt = timestamp(base);
  for (const [index, name] of ['Riya', 'Karan', 'Neha'].entries())
    trip.members.push({
      id: `${trip.id}-${name.toLowerCase()}`,
      userId: null,
      name,
      role: 'member',
      joinedAt: timestamp(name === 'Neha' ? '2026-12-04T08:00:00+05:30' : base),
      recordedJoinAt: context.now,
      leftAt: null,
      revision: 1,
      demoParticipant: true,
    });
  const places = ['Delhi', 'Jaipur', 'Ajmer', 'Pushkar', 'Udaipur'];
  trip.stops = places.map((name, index) => ({
    id: `${trip.id}-stop-${index}`,
    name,
    arrivalAt: timestamp(`2026-12-0${Math.min(index + 1, 6)}T12:00:00+05:30`),
    departureAt: timestamp(`2026-12-0${Math.min(index + 1, 6)}T15:00:00+05:30`),
    notes: [
      'Meet at the railway station.',
      'Hotel check-in, then explore the old city.',
      'A spontaneous stop, added by the group.',
      'Sunset by the lake.',
      'One last dinner together.',
    ][index],
    lat: [28.6139, 26.9124, 26.4499, 26.4897, 24.5854][index],
    lng: [77.209, 75.7873, 74.6399, 74.5511, 73.7125][index],
  }));
  trip.legs = reconcileLegs(trip.stops).map((l, i) => ({
    ...l,
    mode: ['train', 'car', 'car', 'bus'][i],
  }));
  const ids = trip.members.map((m) => m.id);
  for (const [i, d] of [
    {
      title: 'Jaipur hotel booking',
      amount: 900000,
      paidBy: ids[0],
      participants: ids.slice(0, 3),
      category: 'stay',
      fixed: true,
      occurredAt: '2026-12-01T12:00:00+05:30',
    },
    {
      title: 'Dinner in the old city',
      amount: 240000,
      paidBy: ids[1],
      participants: ids.slice(0, 3),
      category: 'food',
      occurredAt: '2026-12-02T20:00:00+05:30',
    },
    {
      title: 'Scooters for the afternoon',
      amount: 120000,
      paidBy: ids[2],
      participants: ids,
      category: 'transport',
      occurredAt: '2026-12-04T14:00:00+05:30',
    },
  ].entries()) {
    const next = applyCommand(
      trip,
      userId,
      {
        id: `${trip.id}-demo-expense-${i}`,
        type: 'expense.save',
        data: { ...d, splitType: 'equal' },
      },
      context.now,
    );
    Object.assign(trip, next);
  }
  trip.activity.push({
    id: `${trip.id}-demo-ready`,
    actor: 'TripSplit',
    message: 'prepared an illustrative demo: Neha joined on Day 4 and owes only ₹300',
    at: context.now,
  });
  return trip;
}
