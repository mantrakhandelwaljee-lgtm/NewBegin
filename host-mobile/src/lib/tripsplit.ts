import { supabase } from './supabase';
export type NativeTrip = {
  id: string; pin: string; name: string; origin: string; destination: string; status: string; version: number;
  stops: { id: string; name: string; lat: number | null; lng: number | null }[];
  legs: { from: string; to: string; mode: string }[];
  suggestions: { id: string; name: string; lat: number | null; lng: number | null; status: string; revision: number }[];
};
let signingIn: Promise<void> | null = null;
export async function tripRequest(body: Record<string, unknown>): Promise<{ trip: NativeTrip; memberId: string }> {
  if (!signingIn) signingIn = (async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { const { error } = await supabase.auth.signInAnonymously(); if (error) throw new Error('Guest sign-in failed. Enable anonymous sign-ins in the new Supabase project.'); }
  })().catch(error => { signingIn = null; throw error; });
  await signingIn;
  const { data, error } = await supabase.functions.invoke('tripsplit', { body });
  if (error) {
    let message = error.message;
    try { const response = await error.context?.json(); message = response?.error || message; } catch { /* Network errors have no response body. */ }
    throw new Error(message || 'Could not reach TripSplit. Please try again.');
  }
  return data;
}
export function commandId() { return `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
