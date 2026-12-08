import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newTrip,
  joinTrip,
  applyCommand,
  splitEqual,
  parseMoney,
  balances,
  analysis,
  settle,
  eligible,
  demoTrip,
  reconcileLegs,
} from '../supabase/functions/_shared/domain.js';
const now = '2026-12-01T00:00:00.000Z';
const input = {
  name: 'A trip',
  origin: 'Delhi',
  destination: 'Udaipur',
  startDate: '2026-12-01',
  endDate: '2026-12-06',
  currency: 'INR',
  memberName: 'Aman',
  timeZone: 'Asia/Kolkata',
};
let seq = 0;
function base() {
  let t = newTrip(input, 'a', { id: 'trip', pin: '123456', now });
  t = joinTrip(t, 'b', 'Riya', { now, commandId: 'b' });
  t = joinTrip(t, 'c', 'Karan', { now, commandId: 'c' });
  return t;
}
function run(t, type, data, user = 'a', time = now) {
  return applyCommand(t, user, { id: `cmd-${++seq}`, type, data }, time);
}
function expense(t, overrides = {}) {
  return run(t, 'expense.save', {
    title: 'Dinner',
    amount: 10000,
    category: 'food',
    occurredAt: '2026-12-02T12:00:00Z',
    paidBy: t.members[0].id,
    splitType: 'equal',
    ...overrides,
  });
}

test('decimal parsing uses currency precision and rejects malformed or unsafe input', () => {
  assert.equal(parseMoney('0.29'), 29);
  assert.equal(parseMoney('1.005', 'KWD'), 1005);
  assert.equal(parseMoney('12', 'JPY'), 12);
  for (const x of ['1.001', '-1', 'Infinity', '1e3', '', '12abc', '999999999999999'])
    assert.throws(() => parseMoney(x));
  assert.throws(() => parseMoney('1.0', 'JPY'));
});
test('equal split distributes remainder in stable member order', () => {
  assert.deepEqual(splitEqual(10000, ['c', 'a', 'b']), [
    { memberId: 'a', amount: 3334 },
    { memberId: 'b', amount: 3333 },
    { memberId: 'c', amount: 3333 },
  ]);
  assert.deepEqual(
    splitEqual(1, ['a', 'b', 'c']).map((s) => s.amount),
    [1, 0, 0],
  );
  assert.throws(() => splitEqual(1, []));
  assert.throws(() => splitEqual(1, ['a', 'a']));
});
test('payer participates without owing themselves; selected people only', () => {
  const t = expense(base(), { participants: ['trip-owner', 'b'] });
  const rows = balances(t);
  assert.deepEqual(
    rows.map((r) => r.net),
    [5000, -5000, 0],
  );
  assert.deepEqual(settle(rows).payments, [{ from: 'b', to: 'trip-owner', amount: 5000 }]);
});
test('late joiner excluded from backdated expenses and historical shares stay frozen', () => {
  const before = expense(base());
  const t = joinTrip(before, 'd', 'Neha', { now: '2026-12-04T08:00:00Z', commandId: 'd' });
  assert.deepEqual(t.expenses, before.expenses);
  const backdated = expense(t, { occurredAt: '2026-12-02T20:00:00Z' });
  assert.equal(
    backdated.expenses.at(-1).shares.some((s) => s.memberId === 'd'),
    false,
  );
  const later = expense(t, { occurredAt: '2026-12-04T08:00:00Z' });
  assert.equal(later.expenses.at(-1).shares.length, 4);
});
test('early departure excludes later expenses, boundary is exclusive', () => {
  let t = base();
  t = run(t, 'member.update', { id: 'c', expectedRevision: 1, leftAt: '2026-12-03T12:00:00Z' });
  assert.equal(expense(t, { occurredAt: '2026-12-03T11:59:59Z' }).expenses.at(-1).shares.length, 3);
  assert.equal(expense(t, { occurredAt: '2026-12-03T12:00:00Z' }).expenses.at(-1).shares.length, 2);
  assert.equal(eligible(t.members[2], '2026-12-04T12:00:00Z'), false);
});
test('out-of-window inclusion requires admin, explicit override, and reason', () => {
  const t = joinTrip(base(), 'd', 'Neha', { now: '2026-12-04T08:00:00Z', commandId: 'd' });
  assert.throws(() => expense(t, { participants: ['d'] }), /override/);
  assert.throws(() => expense(t, { participants: ['d'], allowOutsideWindow: true }), /reason/);
  const included = expense(t, {
    participants: ['d'],
    allowOutsideWindow: true,
    overrideReason: 'Pre-agreed reservation',
  });
  assert.equal(included.expenses[0].shares[0].amount, 10000);
  assert.throws(
    () =>
      run(
        t,
        'expense.save',
        { ...included.expenses[0], participants: ['d'], allowOutsideWindow: true },
        'b',
      ),
    /admin/,
  );
});
test('fixed booking keeps explicit participant allocation after someone joins', () => {
  const t = expense(base(), {
    fixed: true,
    amount: 900000,
    participants: ['trip-owner', 'b', 'c'],
  });
  const joined = joinTrip(t, 'd', 'Neha', { now: '2026-12-04T00:00:00Z', commandId: 'd' });
  assert.equal(joined.expenses[0].fixed, true);
  assert.deepEqual(joined.expenses[0].shares, t.expenses[0].shares);
});
test('exact shares validate sum, signs, duplicates and trip membership', () => {
  const t = base(),
    shares = [
      { memberId: 'b', amount: 4000 },
      { memberId: 'c', amount: 6000 },
    ];
  assert.equal(expense(t, { splitType: 'exact', shares }).expenses[0].shares.length, 2);
  for (const invalid of [
    [],
    [{ memberId: 'b', amount: 9999 }],
    [
      { memberId: 'b', amount: -1 },
      { memberId: 'c', amount: 10001 },
    ],
    [
      { memberId: 'b', amount: 5000 },
      { memberId: 'b', amount: 5000 },
    ],
    [{ memberId: 'stranger', amount: 10000 }],
  ])
    assert.throws(() => expense(t, { splitType: 'exact', shares: invalid }));
});
test('invalid expenses fail without mutating original data', () => {
  const t = base(),
    copy = structuredClone(t);
  for (const invalid of [
    { amount: 0 },
    { amount: -100 },
    { amount: 0.1 },
    { category: 'bad' },
    { paidBy: 'outside' },
    { occurredAt: 'bad' },
    { title: '' },
    { stopId: 'outside' },
  ])
    assert.throws(() => expense(t, invalid));
  assert.deepEqual(t, copy);
});
test('duplicate command retries do not insert duplicate expenses', () => {
  const t = base(),
    c = {
      id: 'same',
      type: 'expense.save',
      data: {
        title: 'Lunch',
        amount: 900,
        category: 'food',
        occurredAt: now,
        paidBy: t.members[0].id,
        splitType: 'equal',
      },
    };
  const once = applyCommand(t, 'a', c, now);
  assert.deepEqual(applyCommand(once, 'a', c, now), once);
});
test('edits and deletes check author and revision', () => {
  const t = expense(base()),
    e = t.expenses[0];
  assert.throws(
    () => run(t, 'expense.save', { ...e, participants: ['b'], expectedRevision: 0 }),
    /another device/,
  );
  assert.throws(() => run(t, 'expense.delete', { id: e.id, expectedRevision: 1 }, 'b'), /author/);
  const updated = run(t, 'expense.save', {
    ...e,
    amount: 20000,
    participants: ['b'],
    expectedRevision: 1,
  });
  assert.equal(updated.expenses[0].revision, 2);
  assert.equal(
    run(updated, 'expense.delete', { id: e.id, expectedRevision: 2 }).expenses.length,
    0,
  );
});
test('middle insertion, mode change, reorder, and deletion preserve unaffected legs', () => {
  const t = base(),
    mid = { id: 'jaipur', name: 'Jaipur' };
  const stops = [t.stops[0], mid, t.stops[1]];
  let legs = reconcileLegs(stops);
  legs[0].mode = 'train';
  legs[1].mode = 'bus';
  const updated = run(t, 'route.save', { expectedVersion: 1, stops, legs });
  const more = [...updated.stops];
  more.splice(2, 0, { id: 'ajmer', name: 'Ajmer' });
  legs = reconcileLegs(more, updated.legs);
  assert.equal(legs[0].mode, 'train');
  assert.equal(legs.length, 3);
  const inserted = run(updated, 'route.save', { expectedVersion: 2, stops: more, legs });
  assert.deepEqual(
    inserted.stops.map((s) => s.name),
    ['Delhi', 'Jaipur', 'Ajmer', 'Udaipur'],
  );
  assert.throws(
    () => run(inserted, 'route.save', { expectedVersion: 2, stops: more, legs }),
    /another device/,
  );
  const reorder = [more[0], more[2], more[1], more[3]];
  const reordered = run(inserted, 'route.save', {
    expectedVersion: 3,
    stops: reorder,
    legs: reconcileLegs(reorder, legs),
  });
  assert.deepEqual(
    reordered.stops.map((s) => s.name),
    ['Delhi', 'Ajmer', 'Jaipur', 'Udaipur'],
  );
  const fewer = [reorder[0], reorder[2], reorder[3]];
  assert.equal(
    run(reordered, 'route.save', {
      expectedVersion: 4,
      stops: fewer,
      legs: reconcileLegs(fewer, reordered.legs),
    }).stops.length,
    3,
  );
});
test('all six modes and stop arrival/departure validation', () => {
  const t = base();
  for (const mode of ['car', 'bus', 'train', 'flight', 'bike', 'walking'])
    assert.equal(
      run(t, 'route.save', { expectedVersion: 1, stops: t.stops, legs: [{ ...t.legs[0], mode }] })
        .legs[0].mode,
      mode,
    );
  assert.throws(
    () =>
      run(t, 'route.save', {
        expectedVersion: 1,
        stops: [{ ...t.stops[0], arrivalAt: '2026-12-02T00:00:00Z', departureAt: now }, t.stops[1]],
        legs: t.legs,
      }),
    /Departure/,
  );
});
test('suggestion approval/rejection preserves veto and inserts only once', () => {
  let t = run(base(), 'suggestion.add', { name: 'Ajmer' }, 'b');
  const s = t.suggestions[0];
  assert.throws(
    () => run(t, 'suggestion.resolve', { id: s.id, status: 'approved', expectedRevision: 1 }, 'b'),
    /admin/,
  );
  t = run(t, 'suggestion.resolve', { id: s.id, status: 'approved', expectedRevision: 1 });
  assert.equal(t.stops[1].name, 'Ajmer');
  assert.equal(t.suggestions[0].status, 'approved');
  assert.throws(
    () => run(t, 'suggestion.resolve', { id: s.id, status: 'approved', expectedRevision: 1 }),
    /another device/,
  );
});
test('closed ledger rejects writes and joining, admin may reopen', () => {
  let t = run(expense(base()), 'trip.close', {});
  assert.equal(t.status, 'closed');
  assert.throws(() => expense(t), /closed/);
  assert.throws(() => joinTrip(t, 'd', 'Neha', { now, commandId: 'd' }), /closed/);
  assert.throws(() => run(t, 'trip.reopen', {}, 'b'), /admin/);
  t = run(t, 'trip.reopen', {});
  assert.equal(expense(t).expenses.length, 2);
});
test('membership corrections do not rewrite saved shares; returning user does not duplicate membership', () => {
  const t = expense(base());
  const updated = run(t, 'member.update', {
    id: 'b',
    expectedRevision: 1,
    joinedAt: '2026-12-04T00:00:00Z',
  });
  assert.deepEqual(t.expenses, updated.expenses);
  assert.deepEqual(
    joinTrip(t, 'b', 'New name', { now: '2026-12-06T00:00:00Z', commandId: 'other' }),
    t,
  );
});
test('nonmembers and members cannot perform admin operations', () => {
  assert.throws(() => run(base(), 'trip.close', {}, 'outsider'), /not a member/);
  for (const type of ['trip.close', 'member.update', 'trip.update'])
    assert.throws(() => run(base(), type, {}, 'b'), /admin/);
});
test('Rajasthan scenario totals and settlement match the brief', () => {
  const t = demoTrip('a', { id: 'demo', pin: '123456', now }),
    a = analysis(t);
  assert.equal(a.total, 1260000);
  assert.deepEqual(
    a.rows.map((r) => [r.paid, r.consumed, r.net]),
    [
      [900000, 410000, 490000],
      [240000, 410000, -170000],
      [120000, 410000, -290000],
      [0, 30000, -30000],
    ],
  );
  assert.equal(a.settlement.payments.length, 3);
  assert.equal(a.settlement.optimal, true);
  assert.equal(
    a.category.reduce((n, c) => n + c.amount, 0),
    a.total,
  );
  assert.equal(
    a.days.reduce((n, d) => n + d.amount, 0),
    a.total,
  );
});
test('day breakdown respects trip timezone across midnight', () => {
  const t = expense(base(), { occurredAt: '2026-12-01T20:00:00Z' });
  assert.equal(analysis(t).days.find((d) => d.date === '2026-12-02').amount, 10000);
  assert.equal(analysis(t).days.find((d) => d.date === '2026-12-03').amount, 0);
});
test('circular debts cancel; all-zero balances need no payments', () => {
  let t = base();
  const ids = t.members.map((m) => m.id);
  for (let i = 0; i < 3; i++)
    t = expense(t, { amount: 1000, paidBy: ids[i], participants: [ids[(i + 1) % 3]] });
  assert.deepEqual(
    balances(t).map((r) => r.net),
    [0, 0, 0],
  );
  assert.deepEqual(analysis(t).settlement.payments, []);
});
test('settlement finds four payments for a case where largest-first greedy needs five', () => {
  const rows = [8, 7, 5, -10, -8, -2].map((net, i) => ({ id: String(i), net }));
  assert.equal(settle(rows).payments.length, 4);
});
function optimalCount(values) {
  // Independent subset-partition oracle: n minus maximum disjoint zero-sum groups.
  const nonzero = values.filter(Boolean),
    n = nonzero.length,
    dp = Array(1 << n).fill(-Infinity);
  dp[0] = 0;
  const sums = Array(1 << n).fill(0);
  for (let mask = 1; mask < 1 << n; mask++) {
    const bit = mask & -mask,
      i = Math.log2(bit);
    sums[mask] = sums[mask ^ bit] + nonzero[i];
    for (let j = 0; j < n; j++)
      if (mask & (1 << j))
        dp[mask] = Math.max(dp[mask], dp[mask ^ (1 << j)] + (sums[mask] === 0 ? 1 : 0));
  }
  return n - dp.at(-1);
}
test('200 generated ledgers conserve money and exact solver matches independent minimum oracle', () => {
  let seed = 9321;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let sample = 0; sample < 200; sample++) {
    const v = Array.from({ length: 6 }, () => Math.floor(random() * 21) - 10);
    v.push(-v.reduce((n, x) => n + x, 0));
    const rows = v.map((net, i) => ({ id: String(i), net })),
      result = settle(rows);
    assert.equal(result.optimal, true);
    assert.equal(result.payments.length, optimalCount(v));
    const net = new Map(rows.map((r) => [r.id, r.net]));
    for (const p of result.payments) {
      assert(p.amount > 0);
      assert.notEqual(p.from, p.to);
      net.set(p.from, net.get(p.from) + p.amount);
      net.set(p.to, net.get(p.to) - p.amount);
    }
    assert([...net.values()].every((n) => n === 0));
  }
});
test('bounded settlement remains valid and clearly reports non-proven optimality', () => {
  const r = settle(
    [8, 7, 5, -10, -8, -2].map((net, i) => ({ id: String(i), net })),
    0,
  );
  assert.equal(r.optimal, false);
  assert(r.payments.length > 0);
});

test('admin may leave early without being charged later, retaining group administration', () => {
  let t = base();
  t = run(t, 'member.update', {
    id: 'trip-owner',
    expectedRevision: 1,
    leftAt: '2026-12-03T12:00:00Z',
  });
  const after = run(
    t,
    'expense.save',
    {
      title: 'Later lunch',
      amount: 1200,
      category: 'food',
      occurredAt: '2026-12-04T12:00:00Z',
      paidBy: 'b',
      splitType: 'equal',
    },
    'a',
    '2026-12-04T12:00:00Z',
  );
  assert.equal(
    after.expenses[0].shares.some((s) => s.memberId === 'trip-owner'),
    false,
  );
  assert.equal(run(after, 'trip.close', {}, 'a', '2026-12-06T00:00:00Z').status, 'closed');
});
