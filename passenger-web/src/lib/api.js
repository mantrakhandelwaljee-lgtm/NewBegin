import { supabase } from '../supabaseClient';
const local = import.meta.env.VITE_LOCAL_API;
let identityPromise;
const localKey = 'tripsplit.local.identity.v1';
export const backendMode = local ? 'local' : supabase ? 'cloud' : 'unconfigured';
export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
async function raw(url, body, headers = {}) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new ApiError(
      'Could not reach TripSplit. Check your connection and retry; your draft is still here.',
      0,
      'NETWORK',
    );
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new ApiError(
      'The server returned an unexpected response. Please retry.',
      response.status,
    );
  }
  if (!response.ok)
    throw new ApiError(
      result.error || 'Could not complete this request.',
      response.status,
      result.code,
    );
  return result;
}
export async function identity() {
  if (!identityPromise)
    identityPromise = (async () => {
      if (local) {
        const saved = localStorage.getItem(localKey);
        if (saved) {
          try {
            return JSON.parse(saved);
          } catch {
            localStorage.removeItem(localKey);
          }
        }
        const result = await raw(local, { action: 'identity' });
        localStorage.setItem(localKey, JSON.stringify(result));
        return result;
      }
      if (!supabase)
        throw new ApiError(
          'Shared database is not configured yet. Follow the deployment setup in the README, or run npm run dev locally.',
          503,
          'SETUP',
        );
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session) return { userId: session.user.id };
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error)
        throw new ApiError(
          'Guest sign-in is unavailable. Enable anonymous sign-ins in Supabase Authentication, then retry.',
          503,
          'SETUP',
        );
      return { userId: data.user.id };
    })().catch((error) => {
      identityPromise = null;
      throw error;
    });
  return identityPromise;
}
export async function request(body) {
  const user = await identity();
  if (local) return raw(local, body, { Authorization: `Bearer ${user.token}` });
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return raw(
    `${import.meta.env.VITE_SUPABASE_URL.replace(/\/$/, '')}/functions/v1/tripsplit`,
    body,
    {
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
  );
}
export function subscribeTrip(tripId, onUpdate) {
  if (local || !supabase) return () => {};
  const channel = supabase
    .channel(`tripsplit:${tripId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'tripsplit_trips', filter: `id=eq.${tripId}` },
      onUpdate,
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') onUpdate();
    });
  return () => {
    supabase.removeChannel(channel);
  };
}
