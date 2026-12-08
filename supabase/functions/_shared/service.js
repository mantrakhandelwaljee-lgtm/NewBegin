import {
  AppError,
  applyCommand,
  check,
  demoTrip,
  joinTrip,
  memberFor,
  newTrip,
  text,
} from './domain.js';

export function publicTrip(trip) {
  // Auth mappings and idempotency bookkeeping never leave the trusted backend.
  const { processedCommands: _commands, ...copy } = trip;
  void _commands;
  return {
    ...copy,
    members: copy.members.map(({ userId: _userId, ...m }) => {
      void _userId;
      return m;
    }),
  };
}
export function createService(repository, options = {}) {
  const clock = options.clock || (() => new Date().toISOString());
  const makeId = options.makeId || (() => crypto.randomUUID());
  const makePin =
    options.makePin ||
    (() => {
      const values = new Uint32Array(1);
      crypto.getRandomValues(values);
      // Rejection sampling avoids modulo bias in six-digit codes.
      const limit = Math.floor(0x100000000 / 900000) * 900000;
      while (values[0] >= limit) crypto.getRandomValues(values);
      return String(100000 + (values[0] % 900000));
    });
  function envelope(trip, userId) {
    return { trip: publicTrip(trip), memberId: memberFor(trip, userId).id };
  }
  async function change(id, transform) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const current = await repository.get(id);
      check(current, 'Trip not found.', 404, 'NOT_FOUND');
      const next = transform(current);
      if (next === current) return current;
      if (await repository.commit(next, current.version)) return next;
    }
    throw new AppError(
      'This trip is busy. Your change was not saved; please try again.',
      409,
      'CONFLICT',
    );
  }
  return {
    async handle(userId, body) {
      check(userId, 'Please reconnect to your account.', 401);
      const action = body?.action;
      switch (action) {
        case 'list':
          return { trips: await repository.list(userId) };
        case 'create':
        case 'demo': {
          for (let i = 0; i < 10; i++) {
            const context = { id: makeId(), pin: makePin(), now: clock() };
            const trip =
              action === 'demo'
                ? demoTrip(userId, context)
                : newTrip(body.data || {}, userId, context);
            if (await repository.create(trip)) return envelope(trip, userId);
          }
          throw new AppError('Could not allocate a join code. Please try again.', 503);
        }
        case 'join': {
          const pin = text(body.pin, 'Join code', 6);
          check(/^\d{6}$/.test(pin), 'Enter a six-digit join code.');
          if (repository.checkJoinLimit) await repository.checkJoinLimit(userId);
          const found = await repository.findPin(pin);
          check(found, 'No trip matches that code. Check the invitation and try again.', 404);
          const commandId = makeId();
          const trip = await change(found.id, (current) =>
            joinTrip(current, userId, body.name, { now: clock(), commandId }),
          );
          return envelope(trip, userId);
        }
        case 'get': {
          const trip = await repository.get(body.tripId);
          check(trip, 'Trip not found.', 404);
          memberFor(trip, userId);
          return envelope(trip, userId);
        }
        case 'command': {
          const trip = await change(body.tripId, (current) =>
            applyCommand(current, userId, body.command, clock()),
          );
          return envelope(trip, userId);
        }
        default:
          throw new AppError('Unknown API action.');
      }
    },
  };
}
