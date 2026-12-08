import { createServer } from 'node:http';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { createService } from '../supabase/functions/_shared/service.js';
import { AppError } from '../supabase/functions/_shared/domain.js';

export async function createLocalDatabase(directory) {
  if (directory) await mkdir(directory, { recursive: true });
  const db = new PGlite(directory);
  await db.waitReady;
  const existing = await db.query("select to_regclass('public.tripsplit_trips') as name");
  if (!existing.rows[0].name) {
    await db.exec(`create schema auth; create table auth.users(id uuid primary key);
      create role anon; create role authenticated; create role service_role;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;`);
    await db.exec(
      await readFile(
        new URL('../supabase/migrations/202612080001_tripsplit.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.exec(
      `create table local_sessions(token_hash text primary key, user_id uuid not null references auth.users(id));`,
    );
  }
  return db;
}
export function localRepository(db) {
  return {
    async get(id) {
      return (
        (await db.query('select document from tripsplit_trips where id = $1', [id])).rows[0]
          ?.document || null
      );
    },
    async findPin(pin) {
      return (
        (await db.query('select id from tripsplit_trips where pin = $1', [pin])).rows[0] || null
      );
    },
    async list(userId) {
      const { rows } = await db.query(
        'select t.document from tripsplit_trips t join tripsplit_access a on a.trip_id = t.id where a.user_id = $1 order by t.updated_at desc',
        [userId],
      );
      return rows.map(({ document: t }) => ({
        id: t.id,
        name: t.name,
        origin: t.origin,
        destination: t.destination,
        startDate: t.startDate,
        endDate: t.endDate,
        status: t.status,
        currency: t.currency,
        memberCount: t.members.length,
      }));
    },
    async create(trip) {
      return (await db.query('select tripsplit_commit($1::jsonb, 0) as ok', [JSON.stringify(trip)]))
        .rows[0].ok;
    },
    async commit(trip, expected) {
      return (
        await db.query('select tripsplit_commit($1::jsonb, $2) as ok', [
          JSON.stringify(trip),
          expected,
        ])
      ).rows[0].ok;
    },
    async checkJoinLimit(userId) {
      if (!(await db.query('select tripsplit_check_join_limit($1) as ok', [userId])).rows[0].ok)
        throw new AppError('Too many code attempts. Please wait five minutes.', 429);
    },
  };
}
export async function startLocal({
  port = Number(process.env.PORT || 8787),
  directory = '.local/database',
} = {}) {
  const db = await createLocalDatabase(directory),
    service = createService(localRepository(db));
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST' || req.url !== '/api') {
      res.writeHead(404);
      res.end(JSON.stringify({ error: 'Not found' }));
      return;
    }
    try {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 2_000_000) throw new AppError('Request too large.', 413);
      }
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        throw new AppError('Invalid JSON.');
      }
      if (body.action === 'identity') {
        const id = randomUUID(),
          token = randomBytes(32).toString('hex');
        await db.query('insert into auth.users(id) values($1)', [id]);
        await db.query('insert into local_sessions(token_hash, user_id) values($1, $2)', [
          createHash('sha256').update(token).digest('hex'),
          id,
        ]);
        res.end(JSON.stringify({ token, userId: id }));
        return;
      }
      const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') || '';
      const userId = (
        await db.query('select user_id from local_sessions where token_hash = $1', [
          createHash('sha256').update(token).digest('hex'),
        ])
      ).rows[0]?.user_id;
      if (!userId) throw new AppError('Your local session expired. Reconnect to continue.', 401);
      res.end(JSON.stringify(await service.handle(userId, body)));
    } catch (error) {
      const known = error instanceof AppError;
      if (!known) console.error(error);
      res.writeHead(known ? error.status : 500);
      res.end(
        JSON.stringify({
          error: known ? error.message : 'Could not complete this request.',
          code: known ? error.code : 'SERVER_ERROR',
        }),
      );
    }
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    server,
    db,
    port: server.address().port,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await db.close();
    },
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = await startLocal();
  console.log(`TripSplit local Postgres API: http://127.0.0.1:${app.port}/api`);
  process.on('SIGINT', async () => {
    await app.close();
    process.exit(0);
  });
}
