import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server.ts';
import { loadConfig, resetConfigCacheForTests } from '../server/config.ts';
import { DependencyUnavailableError, EmailNotVerifiedError } from '../server/errors.ts';
import { clearExplanationCacheForTests, generateAiExplanation } from '../server/groq-explainer.ts';
import { generateEntityId } from '../server/ids.ts';
import { authenticateRequest, isSupabaseUserEmailVerified } from '../server/middleware/auth.ts';
import { resetRepositoriesForTests } from '../server/repositories/index.ts';
import * as supabaseClientModule from '../server/repositories/supabase-client.ts';
import { createSupabaseRepositories } from '../server/repositories/supabase-repositories.ts';
import type { AssessmentRecord } from '../shared/types.ts';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function makeMinimalAssessment(): AssessmentRecord {
  const now = new Date().toISOString();
  return {
    id: 'asm-hardening-01',
    applicationId: 'app-hardening-01',
    ownerId: 'demo-user-01',
    applicationName: 'Hardening Test App',
    targetPlatform: 'android',
    submissionId: 'repo-hardening-01',
    submissionLabel: 'sample.zip',
    detectedFramework: 'android_native',
    questionnaireSubmissionId: 'qsub-hardening-01',
    ruleEngineVersion: '1.0.0',
    policySnapshotVersion: '2026.1',
    jobStatus: 'COMPLETED',
    jobSteps: [],
    isDemoSample: false,
    evidence: [],
    findings: [
      {
        id: 'find-1',
        ruleId: 'AND-001',
        ruleVersion: '1.0.0',
        applicationId: 'app-hardening-01',
        platform: 'android',
        findingKind: 'store_policy',
        category: 'Target SDK',
        title: 'Target SDK verification',
        description: 'Verify targetSdkVersion meets Google Play requirements.',
        status: 'FAIL',
        severity: 'HIGH',
        confidence: 'HIGH',
        reason: 'targetSdkVersion is below baseline.',
        remediationGuidance: 'Upgrade targetSdkVersion in build.gradle.',
        evidenceIds: [],
        evidenceLocations: [],
        policyReference: {
          id: 'gp-target-api',
          store: 'google_play',
          title: 'Google Play Target API Level Requirements',
          category: 'Platform',
          requirementSummary: 'Keep target API up to date.',
          applicableConditions: 'Android apps',
          officialUrl: 'https://developer.android.com/google/play/requirements/target-sdk',
          verificationStatus: 'OFFICIAL_URL_MAPPED',
          lastVerifiedDate: null,
          policyVersionNote: 'Verify current effective level in Play Console.',
        },
        evaluatedAt: now,
      },
    ],
    missingInformation: [],
    riskSummary: {
      level: 'HIGH',
      counts: { PASS: 0, FAIL: 1, NEEDS_REVIEW: 0, NOT_APPLICABLE: 0 },
      severityBreakdown: { CRITICAL: 0, HIGH: 1, MEDIUM: 0, LOW: 0, INFORMATIONAL: 0 },
      coveragePercent: 80,
      reasons: ['One high-severity finding requires remediation.'],
      readinessLabel: 'High Risk',
      methodologyNote: 'Deterministic rule-based risk classification.',
    },
    aiExplanation: null,
    createdAt: now,
    completedAt: now,
  };
}

async function withServer(
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

describe('Production Hardening — Entity IDs', () => {
  const originalDbMode = process.env.DATABASE_MODE;
  const originalUrl = process.env.SUPABASE_URL;
  const originalAnon = process.env.SUPABASE_ANON_KEY;
  const originalService = process.env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(() => {
    resetConfigCacheForTests();
    resetRepositoriesForTests();
  });

  afterEach(() => {
    process.env.DATABASE_MODE = originalDbMode;
    process.env.SUPABASE_URL = originalUrl;
    process.env.SUPABASE_ANON_KEY = originalAnon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = originalService;
    resetConfigCacheForTests();
    resetRepositoriesForTests();
  });

  it('generates prefixed IDs in demo mode', () => {
    process.env.DATABASE_MODE = 'demo';
    resetConfigCacheForTests();
    expect(generateEntityId('app')).toMatch(/^app-[0-9a-f]{10}$/);
  });

  it('generates valid UUID v4 IDs in supabase mode', () => {
    process.env.DATABASE_MODE = 'supabase';
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key-placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-placeholder';
    resetConfigCacheForTests();
    expect(generateEntityId('app')).toMatch(UUID_V4_RE);
    expect(generateEntityId('asm')).toMatch(UUID_V4_RE);
    expect(generateEntityId('job')).toMatch(UUID_V4_RE);
    expect(generateEntityId('rpt')).toMatch(UUID_V4_RE);
  });
});

describe('Production Hardening — Configuration & CORS', () => {
  it('rejects wildcard "*" in CORS_ORIGINS in production', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_MODE: 'demo',
        CORS_ORIGINS: 'https://appready1.vercel.app,*',
      }),
    ).toThrow(/wildcard/i);
  });

  it('rejects non-HTTPS SUPABASE_URL in production', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_MODE: 'supabase',
        SUPABASE_URL: 'http://insecure.supabase.co',
        SUPABASE_ANON_KEY: 'anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'service-key',
      }),
    ).toThrow(/HTTPS/i);
  });

  it('strips trailing slashes from CORS_ORIGINS and defaults requireEmailVerification to true', () => {
    const cfg = loadConfig({
      NODE_ENV: 'production',
      DATABASE_MODE: 'demo',
      CORS_ORIGINS: 'https://appready1.vercel.app/ , https://preview.example.com///',
    });
    expect(cfg.corsOrigins).toEqual(['https://appready1.vercel.app', 'https://preview.example.com']);
    expect(cfg.requireEmailVerification).toBe(true);
  });

  it('treats placeholder GROQ_API_KEY values as missing_key', () => {
    const cfg = loadConfig({
      NODE_ENV: 'test',
      DATABASE_MODE: 'demo',
      GROQ_ENABLED: 'true',
      GROQ_API_KEY: 'MY_GROQ_API_KEY',
    });
    expect(cfg.groqConfigured).toBe(false);
    expect(cfg.groqStatus).toBe('missing_key');
    expect(cfg.groqApiKey).toBe('');
  });

  it('reports disabled groqStatus when GROQ_ENABLED=false', () => {
    const cfg = loadConfig({
      NODE_ENV: 'test',
      DATABASE_MODE: 'demo',
      GROQ_ENABLED: 'false',
      GROQ_API_KEY: 'gsk_valid_looking_key_1234567890',
    });
    expect(cfg.groqConfigured).toBe(false);
    expect(cfg.groqStatus).toBe('disabled');
  });
});

describe('Production Hardening — Email Verification Enforcement', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetConfigCacheForTests();
    resetRepositoriesForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    resetConfigCacheForTests();
    resetRepositoriesForTests();
  });

  it('correctly detects confirmed vs unconfirmed Supabase users', () => {
    expect(isSupabaseUserEmailVerified({})).toBe(false);
    expect(isSupabaseUserEmailVerified({ email_confirmed_at: null, confirmed_at: null })).toBe(false);
    expect(isSupabaseUserEmailVerified({ email_confirmed_at: '2026-12-01T00:00:00Z' })).toBe(true);
    expect(isSupabaseUserEmailVerified({ confirmed_at: '2026-12-01T00:00:00Z' })).toBe(true);
  });

  it('rejects unverified Supabase JWTs with 403 EmailNotVerifiedError', async () => {
    process.env.DATABASE_MODE = 'supabase';
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key-placeholder';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-placeholder';
    process.env.REQUIRE_EMAIL_VERIFICATION = 'true';
    resetConfigCacheForTests();

    vi.spyOn(supabaseClientModule, 'getSupabaseAuthClient').mockReturnValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              email: 'unverified@example.com',
              email_confirmed_at: null,
              confirmed_at: null,
              user_metadata: {},
            },
          },
          error: null,
        }),
      },
    } as never);

    const req = { headers: { authorization: 'Bearer test-jwt-token' } } as never;
    const next = vi.fn();

    await authenticateRequest(req, {} as never, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(EmailNotVerifiedError);
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('EMAIL_NOT_VERIFIED');
  });
});

describe('Production Hardening — Groq 404 Model Fallback', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    clearExplanationCacheForTests();
    process.env.GROQ_ENABLED = 'true';
    process.env.GROQ_API_KEY = 'test-fake-key-for-unit-test';
    process.env.GROQ_MODEL = 'non-existent-model';
    resetConfigCacheForTests();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetConfigCacheForTests();
    clearExplanationCacheForTests();
  });

  it('classifies 404/model_not_found errors safely without mutating deterministic findings', async () => {
    const assessment = makeMinimalAssessment();
    const originalStatus = assessment.findings[0].status;

    const result = await generateAiExplanation(assessment, {
      bypassCache: true,
      maxRetries: 0,
      invoker: async () => {
        const err = Object.assign(new Error('model_not_found: model does not exist'), { status: 404 });
        throw err;
      },
    });

    expect(result.source).toBe('deterministic_fallback');
    expect(result.errorCategory).toBe('invalid_response');
    expect(result.fallbackReason).toMatch(/unavailable|unsupported/i);
    expect(assessment.findings[0].status).toBe(originalStatus);
  });
});

describe('Production Hardening — Express HTTP API Smoke Checks', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_MODE = 'demo';
    process.env.CORS_ORIGINS = 'https://appready1.vercel.app';
    process.env.GROQ_API_KEY = '';
    resetConfigCacheForTests();
    resetRepositoriesForTests();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetConfigCacheForTests();
    resetRepositoriesForTests();
  });

  it('exposes groqStatus and requireEmailVerification on /api/v1/health', async () => {
    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.groqStatus).toBe('missing_key');
      expect(data.groqModel).toBe('openai/gpt-oss-20b');
      expect(data.requireEmailVerification).toBe(true);
    });
  });

  it('serves /api/v1/dashboard with pendingAssessments and paginated /api/v1/applications', async () => {
    await withServer(async (baseUrl) => {
      const dashRes = await fetch(`${baseUrl}/api/v1/dashboard`);
      expect(dashRes.status).toBe(200);
      const dash = await dashRes.json();
      expect(dash.success).toBe(true);
      expect(dash.storageMode).toBe('local_workspace');
      expect(typeof dash.totalApplications).toBe('number');
      expect(typeof dash.pendingAssessments).toBe('number');

      const appsRes = await fetch(
        `${baseUrl}/api/v1/applications?page=1&limit=6&sort=updatedAt&order=desc`,
      );
      expect(appsRes.status).toBe(200);
      const apps = await appsRes.json();
      expect(apps.success).toBe(true);
      expect(Array.isArray(apps.applications)).toBe(true);
      expect(apps.meta.page).toBe(1);
      expect(apps.meta.limit).toBe(6);
    });
  });

  it('enforces strict CORS allowlist on OPTIONS preflight requests', async () => {
    await withServer(async (baseUrl) => {
      const allowedRes = await fetch(`${baseUrl}/api/v1/dashboard`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://appready1.vercel.app' },
      });
      expect(allowedRes.status).toBe(204);
      expect(allowedRes.headers.get('access-control-allow-origin')).toBe(
        'https://appready1.vercel.app',
      );

      const deniedRes = await fetch(`${baseUrl}/api/v1/dashboard`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example.com' },
      });
      expect(deniedRes.status).toBe(403);
      expect(deniedRes.headers.get('access-control-allow-origin')).toBeNull();
    });
  });

  it('maps missing public.profiles schema-cache error to 503 DependencyUnavailableError', async () => {
    vi.spyOn(supabaseClientModule, 'getSupabaseAdminClient').mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: null,
              error: {
                code: 'PGRST205',
                message: "Could not find the table 'public.profiles' in the schema cache",
              },
            }),
          }),
        }),
      }),
    } as never);

    const repos = createSupabaseRepositories();
    await expect(repos.users.getProfile('11111111-1111-4111-8111-111111111111')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof DependencyUnavailableError &&
        err.statusCode === 503 &&
        err.code === 'DEPENDENCY_UNAVAILABLE' &&
        /docs\/supabase-schema\.sql/.test(err.message),
    );
    vi.restoreAllMocks();
  });

  it('checkReadiness reports both missing tables and column mismatches clearly', async () => {
    vi.spyOn(supabaseClientModule, 'getSupabaseAdminClient').mockReturnValue({
      from: (table: string) => ({
        select: () => ({
          limit: vi.fn().mockResolvedValue(
            table === 'policies'
              ? { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.policies' in the schema cache" } }
              : table === 'assessments'
                ? { data: null, error: { code: 'PGRST204', message: "Could not find the 'job_status' column of 'assessments' in the schema cache" } }
                : { data: [], error: null },
          ),
        }),
      }),
    } as never);

    const repos = createSupabaseRepositories();
    const res = await repos.checkReadiness();
    expect(res.ok).toBe(false);
    expect(res.detail).toContain('public.policies');
    expect(res.detail).toContain('column mismatch');
    expect(res.detail).toContain('job_status');
    expect(res.detail).toContain('docs/supabase-complete-setup.sql');
    vi.restoreAllMocks();
  });

  it('checkReadiness returns ok when all required tables and columns resolve', async () => {
    vi.spyOn(supabaseClientModule, 'getSupabaseAdminClient').mockReturnValue({
      from: () => ({
        select: () => ({
          limit: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }),
    } as never);

    const repos = createSupabaseRepositories();
    const res = await repos.checkReadiness();
    expect(res.ok).toBe(true);
    vi.restoreAllMocks();
  });
});
