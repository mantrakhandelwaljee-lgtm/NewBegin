import test from 'node:test';
import assert from 'node:assert/strict';
import { fromLocal, localInput } from '../passenger-web/src/lib/time.js';
import { newTrip } from '../supabase/functions/_shared/domain.js';
test('trip-local times round-trip across timezones and fractional offsets', () => {
  for (const zone of [
    'Asia/Kolkata',
    'Europe/London',
    'America/New_York',
    'Asia/Tokyo',
    'Australia/Sydney',
    'Asia/Kathmandu',
  ]) {
    const value = '2026-12-02T12:00';
    assert.equal(localInput(fromLocal(value, zone), zone), value);
  }
  assert.equal(fromLocal('2026-12-02T12:00', 'Asia/Kolkata'), '2026-12-02T06:30:00.000Z');
});
test('nonexistent daylight-saving local times are rejected', () => {
  assert.throws(() => fromLocal('2026-03-08T02:30', 'America/New_York'), /does not exist/);
  assert.equal(fromLocal('', 'UTC'), null);
});
test('invalid calendar dates return validation errors', () => {
  const input = {
    name: 'Trip',
    origin: 'A',
    destination: 'B',
    startDate: '2026-99-99',
    endDate: '2026-12-06',
    currency: 'INR',
    memberName: 'A',
  };
  assert.throws(
    () => newTrip(input, 'a', { id: 't', pin: '123456', now: new Date().toISOString() }),
    /Start date is invalid/,
  );
});
