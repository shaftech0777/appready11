import crypto from 'node:crypto';
import { getConfig } from './config.ts';

/**
 * Generates PostgreSQL-compatible UUIDs in Supabase mode and readable prefixed IDs in demo mode.
 * All public APIs accept both formats via safeIdParamSchema.
 */
export function generateEntityId(prefix: string): string {
  if (getConfig().databaseMode === 'supabase') {
    return crypto.randomUUID();
  }
  return `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
}
