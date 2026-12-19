import { z } from 'zod';

const cleanEnvString = () =>
  z
    .string()
    .optional()
    .default('')
    .transform((v) => {
      const trimmed = v.trim();
      if (
        (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ) {
        return trimmed.slice(1, -1).trim();
      }
      return trimmed;
    });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_MODE: z.enum(['demo', 'supabase']).default('demo'),
  SUPABASE_URL: cleanEnvString(),
  SUPABASE_ANON_KEY: cleanEnvString(),
  SUPABASE_SERVICE_ROLE_KEY: cleanEnvString(),
  GROQ_API_KEY: cleanEnvString(),
  GROQ_MODEL: z.string().trim().min(1).default('openai/gpt-oss-20b'),
  GROQ_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === undefined || v === '' || v.toLowerCase() === 'true' || v === '1'),
  GITHUB_TOKEN: cleanEnvString(),
  STORAGE_BUCKET: z.string().trim().min(1).default('appready-private'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  CORS_ORIGINS: z.string().trim().optional().default(''),
  REQUIRE_EMAIL_VERIFICATION: z
    .string()
    .optional()
    .transform((v) => v === undefined || v === '' || (v.toLowerCase() !== 'false' && v !== '0')),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseMode: 'demo' | 'supabase';
  supabaseUrl: string;
  supabaseHost: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  groqApiKey: string;
  groqModel: string;
  groqEnabled: boolean;
  groqConfigured: boolean;
  groqStatus: 'configured' | 'missing_key' | 'disabled';
  githubToken: string;
  storageBucket: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  corsOrigins: string[];
  allowWorkspaceReset: boolean;
  requireEmailVerification: boolean;
}

const PLACEHOLDER_KEY_RE = /^(MY_GROQ_API_KEY|MY_GEMINI_API_KEY|gsk_your.*|YOUR_.*|<.*>|CHANGEME|REPLACE_ME|NONE)$/i;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.map(String).join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid server environment configuration: ${details}`);
  }

  const raw = parsed.data;
  const groqKeyValid =
    Boolean(raw.GROQ_API_KEY) &&
    raw.GROQ_API_KEY.length >= 10 &&
    !PLACEHOLDER_KEY_RE.test(raw.GROQ_API_KEY);
  const groqStatus: AppConfig['groqStatus'] = !raw.GROQ_ENABLED
    ? 'disabled'
    : groqKeyValid
      ? 'configured'
      : 'missing_key';

  let supabaseHost = '';
  // Fail safely in supabase mode: never silently fall back to local JSON persistence
  if (raw.DATABASE_MODE === 'supabase') {
    const missing: string[] = [];
    if (!raw.SUPABASE_URL) missing.push('SUPABASE_URL');
    if (!raw.SUPABASE_ANON_KEY) missing.push('SUPABASE_ANON_KEY');
    if (!raw.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    if (missing.length > 0) {
      throw new Error(
        `DATABASE_MODE=supabase requires missing environment variable(s): ${missing.join(', ')}. Refusing to fall back to local JSON storage.`,
      );
    }
    try {
      const u = new URL(raw.SUPABASE_URL);
      if (u.protocol !== 'https:' && raw.NODE_ENV === 'production') {
        throw new Error('SUPABASE_URL must use HTTPS in production.');
      }
      supabaseHost = u.host;
    } catch (err) {
      throw new Error(
        err instanceof Error && err.message.includes('HTTPS')
          ? err.message
          : 'SUPABASE_URL must be a valid URL.',
      );
    }
  }

  const corsOrigins = raw.CORS_ORIGINS
    ? raw.CORS_ORIGINS.split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    : [];

  if (raw.NODE_ENV === 'production' && corsOrigins.includes('*')) {
    throw new Error('CORS_ORIGINS must not contain wildcard "*" in production.');
  }

  return {
    nodeEnv: raw.NODE_ENV,
    port: raw.PORT,
    databaseMode: raw.DATABASE_MODE,
    supabaseUrl: raw.SUPABASE_URL,
    supabaseHost,
    supabaseAnonKey: raw.SUPABASE_ANON_KEY,
    supabaseServiceRoleKey: raw.SUPABASE_SERVICE_ROLE_KEY,
    groqApiKey: groqKeyValid ? raw.GROQ_API_KEY : '',
    groqModel: raw.GROQ_MODEL,
    groqEnabled: raw.GROQ_ENABLED,
    groqConfigured: groqStatus === 'configured',
    groqStatus,
    githubToken: raw.GITHUB_TOKEN,
    storageBucket: raw.STORAGE_BUCKET,
    logLevel: raw.LOG_LEVEL,
    corsOrigins,
    allowWorkspaceReset: raw.DATABASE_MODE === 'demo' && raw.NODE_ENV !== 'production',
    requireEmailVerification: raw.REQUIRE_EMAIL_VERIFICATION,
  };
}

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}

export function resetConfigCacheForTests(): void {
  cachedConfig = null;
}
