import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getConfig } from '../config.ts';

let adminClient: SupabaseClient | null = null;
let authClient: SupabaseClient | null = null;

export function getSupabaseAdminClient(): SupabaseClient {
  if (adminClient) return adminClient;
  const config = getConfig();
  if (config.databaseMode !== 'supabase') {
    throw new Error('Supabase admin client requested while DATABASE_MODE is not supabase.');
  }
  adminClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return adminClient;
}

export function getSupabaseAuthClient(): SupabaseClient {
  if (authClient) return authClient;
  const config = getConfig();
  if (config.databaseMode !== 'supabase') {
    throw new Error('Supabase auth client requested while DATABASE_MODE is not supabase.');
  }
  authClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return authClient;
}
