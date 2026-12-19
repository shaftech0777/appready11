import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

function stripWrappingQuotes(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1).trim();
  }
  return value;
}

export const SUPABASE_URL = stripWrappingQuotes(rawUrl);
export const SUPABASE_ANON_KEY = stripWrappingQuotes(rawAnonKey);

export const isSupabaseFrontendConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_URL.startsWith('https://') &&
    SUPABASE_ANON_KEY.length > 20,
);

let client: SupabaseClient | null = null;

/**
 * Browser Supabase client using strictly public anon credentials.
 * Never pass SUPABASE_SERVICE_ROLE_KEY to frontend code.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseFrontendConfigured) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}
