import AsyncStorage from '@react-native-async-storage/async-storage';
import {createClient} from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) console.warn('Supabase anonymous analysis is not configured');

export const supabase = createClient(url || 'https://invalid.local', key || 'missing-publishable-key', {
  auth: {storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false},
});

let accessTokenRequest: Promise<string> | undefined;
let authGeneration = 0;

async function tokenForActiveGeneration(token: string, generation: number) {
  if (generation === authGeneration) return token;
  await supabase.auth.signOut({scope: 'local'}).catch(() => undefined);
  throw new Error('Supabase sign-in was canceled because local data was cleared.');
}

async function resolveAnonymousAccessToken(generation: number) {
  const current = await supabase.auth.getSession();
  if (current.error) throw new Error(`Could not read the Supabase session: ${current.error.message}`);
  const session = current.data.session;
  const validForAnotherMinute = session?.access_token && (!session.expires_at || session.expires_at > Math.floor(Date.now() / 1000) + 60);
  if (validForAnotherMinute) return tokenForActiveGeneration(session.access_token, generation);

  if (session?.refresh_token) {
    const refreshed = await supabase.auth.refreshSession();
    if (!refreshed.error && refreshed.data.session?.access_token) return tokenForActiveGeneration(refreshed.data.session.access_token, generation);
    await supabase.auth.signOut({scope: 'local'});
  }

  if (generation !== authGeneration) throw new Error('Supabase sign-in was canceled because local data was cleared.');

  const created = await supabase.auth.signInAnonymously();
  if (created.error || !created.data.session) {
    throw new Error(created.error?.message || 'Anonymous sign-in did not return a session. Check that Anonymous Sign-Ins are enabled in Supabase Auth.');
  }
  return tokenForActiveGeneration(created.data.session.access_token, generation);
}

export function getAnonymousAccessToken() {
  if (!accessTokenRequest) {
    const generation = authGeneration;
    const tracked = resolveAnonymousAccessToken(generation).finally(() => {
      if (accessTokenRequest === tracked) accessTokenRequest = undefined;
    });
    accessTokenRequest = tracked;
  }
  return accessTokenRequest;
}

/** Remove the persisted anonymous identity from this device only. */
export async function clearSupabaseLocalSession(): Promise<boolean> {
  authGeneration += 1;
  accessTokenRequest = undefined;
  try {
    const current = await supabase.auth.getSession();
    if (current.error) return false;
    if (!current.data.session) return true;
    const signedOut = await supabase.auth.signOut({scope: 'local'});
    return !signedOut.error;
  } catch {
    return false;
  }
}
