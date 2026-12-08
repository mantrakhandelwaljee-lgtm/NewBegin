import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createLocalDatabase, localRepository } from '../server/local.mjs';
import { createService } from '../supabase/functions/_shared/service.js';
import { analysis, reconcileLegs } from '../supabase/functions/_shared/domain.js';
const admin = randomUUID(),
  member = randomUUID(),
  outsider = randomUUID();
const setup = {
  name: 'Integration trip',
  origin: 'Delhi',
  destination: 'Jaipur',
  startDate: '2026-12-01',
  endDate: '2026-12-06',
  currency: 'INR',
  timeZone: 'Asia/Kolkata',
  memberName: 'Aman',
};
const now = '2026-12-01T00:00:00.000Z';
async function environment() {
  const db = await createLocalDatabase();
  await db.query('insert into auth.users(id) values($1),($2),($3)', [admin, member, outsider]);
  return {
    db,
    repo: localRepository(db),
    service: createService(localRepository(db), { clock: () => now }),
  };
}
function command(tripId, type, data, id = randomUUID()) {
  return { action: 'command', tripId, command: { id, type, data } };
}
function expense(trip, payer, title = 'Lunch') {
  return {
    title,
    amount: 10000,
    category: 'food',
    occurredAt: '2026-12-02T12:00:00Z',
    paidBy: payer,
    splitType: 'equal',
  };
}
test('migration installs real database tables and guest membership persists', async () => {
  const { db, service, repo } = await environment();
  try {
    const created = await service.handle(admin, { action: 'create', data: setup });
    assert.equal(created.trip.name, setup.name);
    assert.equal('processedCommands' in created.trip, false);
    assert.equal('userId' in created.trip.members[0], false);
    const joined = await service.handle(member, {
      action: 'join',
      pin: created.trip.pin,
      name: 'Riya',
    });
    assert.equal(joined.trip.members.length, 2);
    assert.equal((await repo.list(member)).length, 1);
    assert.equal(
      (await service.handle(admin, { action: 'get', tripId: created.trip.id })).trip.members.length,
      2,
    );
    assert.equal((await db.query('select count(*)::int as n from tripsplit_access')).rows[0].n, 2);
    await assert.rejects(
      service.handle(outsider, { action: 'get', tripId: created.trip.id }),
      /not a member/,
    );
  } finally {
    await db.close();
  }
});
test('concurrent independent expense additions are retried and neither is lost', async () => {
  const { db, service } = await environment();
  try {
    const { trip, memberId } = await service.handle(admin, { action: 'create', data: setup });
    await service.handle(member, { action: 'join', pin: trip.pin, name: 'Riya' });
    const commands = [
      command(trip.id, 'expense.save', expense(trip, memberId, 'Lunch')),
      command(trip.id, 'expense.save', expense(trip, memberId, 'Dinner')),
    ];
    await Promise.all(commands.map((c) => service.handle(admin, c)));
    const result = await service.handle(admin, { action: 'get', tripId: trip.id });
    assert.equal(result.trip.expenses.length, 2);
    assert.equal(analysis(result.trip).total, 20000);
    await service.handle(admin, commands[0]);
    assert.equal(
      (await service.handle(admin, { action: 'get', tripId: trip.id })).trip.expenses.length,
      2,
    );
  } finally {
    await db.close();
  }
});
test('same-expense concurrent edits conflict instead of overwriting', async () => {
  const { db, service } = await environment();
  try {
    const { trip, memberId } = await service.handle(admin, { action: 'create', data: setup });
    const saved = await service.handle(
      admin,
      command(trip.id, 'expense.save', expense(trip, memberId)),
    );
    const e = saved.trip.expenses[0];
    const results = await Promise.allSettled(
      [11000, 12000].map((amount) =>
        service.handle(
          admin,
          command(trip.id, 'expense.save', {
            ...e,
            participants: e.shares.map((s) => s.memberId),
            amount,
            expectedRevision: 1,
          }),
        ),
      ),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(
      results.filter((r) => r.status === 'rejected' && r.reason.status === 409).length,
      1,
    );
  } finally {
    await db.close();
  }
});
test('route edits are atomic, mode persists, and concurrent reorder rejects stale version', async () => {
  const { db, service } = await environment();
  try {
    const { trip } = await service.handle(admin, { action: 'create', data: setup });
    await service.handle(member, { action: 'join', pin: trip.pin, name: 'Riya' });
    const stops = [trip.stops[0], { id: 'ajmer', name: 'Ajmer' }, trip.stops[1]],
      legs = reconcileLegs(stops);
    legs[0].mode = 'train';
    const results = await Promise.allSettled(
      [admin, member].map((u) =>
        service.handle(u, command(trip.id, 'route.save', { stops, legs, expectedVersion: 1 })),
      ),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const updated = (await service.handle(member, { action: 'get', tripId: trip.id })).trip;
    assert.equal(updated.stops[1].name, 'Ajmer');
    assert.equal(updated.legs[0].mode, 'train');
    assert.equal(updated.legs.length, updated.stops.length - 1);
  } finally {
    await db.close();
  }
});
test('closure racing a write serializes to an included expense or an explicit rejection', async () => {
  const { db, service } = await environment();
  try {
    const { trip, memberId } = await service.handle(admin, { action: 'create', data: setup });
    const results = await Promise.allSettled([
      service.handle(admin, command(trip.id, 'trip.close', {})),
      service.handle(admin, command(trip.id, 'expense.save', expense(trip, memberId))),
    ]);
    const final = (await service.handle(admin, { action: 'get', tripId: trip.id })).trip;
    assert.equal(final.status, 'closed');
    assert.equal(final.expenses.length, results[1].status === 'fulfilled' ? 1 : 0);
  } finally {
    await db.close();
  }
});
test('database compare-and-swap rejects stale document and commits membership atomically', async () => {
  const { db, service, repo } = await environment();
  try {
    const { trip } = await service.handle(admin, { action: 'create', data: setup });
    const first = await repo.get(trip.id);
    await service.handle(member, { action: 'join', pin: trip.pin, name: 'Riya' });
    const stale = { ...first, version: first.version + 1, name: 'Lost update' };
    assert.equal(await repo.commit(stale, first.version), false);
    assert.equal((await repo.get(trip.id)).members.length, 2);
  } finally {
    await db.close();
  }
});
test('database RLS blocks outsiders and client mutation, even without UI checks', async () => {
  const { db, service } = await environment();
  try {
    const { trip } = await service.handle(admin, { action: 'create', data: setup });
    await db.exec('grant usage on schema auth to authenticated;');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [outsider]);
    await db.exec('set role authenticated');
    assert.equal((await db.query('select * from tripsplit_trips')).rows.length, 0);
    await assert.rejects(
      db.query("update tripsplit_trips set pin = '999999' where id = $1", [trip.id]),
      /permission denied/,
    );
    await assert.rejects(
      db.query('select tripsplit_commit($1::jsonb,0)', [JSON.stringify(trip)]),
      /permission denied/,
    );
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [admin]);
    await db.exec('set role authenticated');
    assert.equal((await db.query('select * from tripsplit_trips')).rows.length, 1);
    await db.exec('reset role');
  } finally {
    await db.close();
  }
});
test('join code enumeration is rate limited and demo clones are independent', async () => {
  const { db, service } = await environment();
  try {
    const first = await service.handle(admin, { action: 'demo' }),
      second = await service.handle(member, { action: 'demo' });
    assert.notEqual(first.trip.id, second.trip.id);
    assert.notEqual(first.trip.pin, second.trip.pin);
    assert.equal(analysis(first.trip).total, 1260000);
    for (let i = 0; i < 30; i++)
      await assert.rejects(
        service.handle(outsider, { action: 'join', pin: '000000', name: 'A' }),
        /No trip matches/,
      );
    await assert.rejects(
      service.handle(outsider, { action: 'join', pin: first.trip.pin, name: 'A' }),
      /Too many code/,
    );
  } finally {
    await db.close();
  }
});
