import { createClient } from 'npm:@supabase/supabase-js@2';
import { createService } from '../_shared/service.js';
import { AppError } from '../_shared/domain.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
function databaseError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}
const service = createService({
  async get(id: string) {
    const { data, error } = await db
      .from('tripsplit_trips')
      .select('document')
      .eq('id', id)
      .maybeSingle();
    databaseError(error);
    return data?.document || null;
  },
  async findPin(pin: string) {
    const { data, error } = await db
      .from('tripsplit_trips')
      .select('id')
      .eq('pin', pin)
      .maybeSingle();
    databaseError(error);
    return data;
  },
  async list(userId: string) {
    const { data, error } = await db
      .from('tripsplit_access')
      .select('trip_id,tripsplit_trips(document)')
      .eq('user_id', userId);
    databaseError(error);
    return (data || []).map((row: any) => {
      const t = row.tripsplit_trips.document;
      return {
        id: t.id,
        name: t.name,
        origin: t.origin,
        destination: t.destination,
        startDate: t.startDate,
        endDate: t.endDate,
        status: t.status,
        currency: t.currency,
        memberCount: t.members.length,
      };
    });
  },
  async create(trip: any) {
    const { data, error } = await db.rpc('tripsplit_commit', {
      p_document: trip,
      p_expected_version: 0,
    });
    databaseError(error);
    return data;
  },
  async commit(trip: any, expectedVersion: number) {
    const { data, error } = await db.rpc('tripsplit_commit', {
      p_document: trip,
      p_expected_version: expectedVersion,
    });
    databaseError(error);
    return data;
  },
  async checkJoinLimit(userId: string) {
    const { data, error } = await db.rpc('tripsplit_check_join_limit', { p_user_id: userId });
    databaseError(error);
    if (!data) throw new AppError('Too many code attempts. Please wait five minutes.', 429);
  },
});
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST')
    return Response.json({ error: 'Use POST.' }, { status: 405, headers: cors });
  try {
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) throw new AppError('Sign in to continue.', 401);
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user)
      throw new AppError('Your session expired. Reconnect and try again.', 401);
    const raw = await request.text();
    if (raw.length > 2_000_000) throw new AppError('Request is too large.', 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new AppError('Invalid request JSON.');
    }
    return Response.json(await service.handle(data.user.id, body), {
      headers: { ...cors, 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    const known = error instanceof AppError;
    if (!known) console.error('TripSplit request failed', error);
    return Response.json(
      {
        error: known ? error.message : 'Could not save this change. Please try again.',
        code: known ? error.code : 'SERVER_ERROR',
      },
      { status: known ? error.status : 500, headers: cors },
    );
  }
});
