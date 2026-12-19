import { getConfig } from '../config.ts';
import { createDemoRepositories } from './demo-repositories.ts';
import type { RepositoryBundle } from './interfaces.ts';
import { createSupabaseRepositories } from './supabase-repositories.ts';

let bundle: RepositoryBundle | null = null;

export function getRepositories(): RepositoryBundle {
  if (bundle) return bundle;
  const config = getConfig();
  if (config.databaseMode === 'supabase') {
    bundle = createSupabaseRepositories();
  } else {
    bundle = createDemoRepositories();
  }
  return bundle;
}

export function resetRepositoriesForTests(): void {
  bundle = null;
}
