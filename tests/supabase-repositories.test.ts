import http from 'node:http';
import type { AddressInfo } from 'node:net';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server.ts';
import { processNextJobOnce, resetWorkerStateForTests } from '../server/assessment-pipeline.ts';
import { loadConfig, resetConfigCacheForTests } from '../server/config.ts';
import * as repositoriesModule from '../server/repositories/index.ts';
import type { RepositoryBundle } from '../server/repositories/interfaces.ts';
import * as supabaseClientModule from '../server/repositories/supabase-client.ts';
import { createSupabaseRepositories } from '../server/repositories/supabase-repositories.ts';
import { createDemoRepositories } from '../server/repositories/demo-repositories.ts';
import { resetDemoStore } from '../server/store.ts';
import type { ApplicationRecord, AssessmentJobRecord, AssessmentRecord, UserProfile } from '../shared/types.ts';

async function withServer(run: (baseUrl: string) => Promise<void>): Promise<void> {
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

describe('Supabase Config & Safe Host Diagnostics', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetConfigCacheForTests();
    repositoriesModule.resetRepositoriesForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    resetConfigCacheForTests();
    repositoriesModule.resetRepositoriesForTests();
  });

  it('extracts supabaseHost cleanly without exposing keys in config', () => {
    const cfg = loadConfig({
      NODE_ENV: 'production',
      DATABASE_MODE: 'supabase',
      SUPABASE_URL: 'https://kyagwwnqsiigknxavmnw.supabase.co/',
      SUPABASE_ANON_KEY: 'super-secret-anon-key-value',
      SUPABASE_SERVICE_ROLE_KEY: 'super-secret-service-role-key-value',
    });
    expect(cfg.supabaseHost).toBe('kyagwwnqsiigknxavmnw.supabase.co');
  });

  it('exposes supabaseHost on /api/v1/health and /api/v1/ready without leaking any keys', async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_MODE = 'supabase';
    process.env.SUPABASE_URL = 'https://kyagwwnqsiigknxavmnw.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-secret-never-exposed';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-secret-never-exposed';
    resetConfigCacheForTests();

    vi.spyOn(supabaseClientModule, 'getSupabaseAdminClient').mockReturnValue({
      from: () => ({
        select: () => ({
          limit: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }),
    } as never);

    await withServer(async (baseUrl) => {
      const healthRes = await fetch(`${baseUrl}/api/v1/health`);
      expect(healthRes.status).toBe(200);
      const healthText = await healthRes.text();
      expect(healthText).not.toContain('anon-secret-never-exposed');
      expect(healthText).not.toContain('service-role-secret-never-exposed');
      const health = JSON.parse(healthText);
      expect(health.supabaseHost).toBe('kyagwwnqsiigknxavmnw.supabase.co');

      const readyRes = await fetch(`${baseUrl}/api/v1/ready`);
      expect(readyRes.status).toBe(200);
      const readyText = await readyRes.text();
      expect(readyText).not.toContain('anon-secret-never-exposed');
      expect(readyText).not.toContain('service-role-secret-never-exposed');
      const ready = JSON.parse(readyText);
      expect(ready.supabaseHost).toBe('kyagwwnqsiigknxavmnw.supabase.co');
      expect(ready.status).toBe('ready');
    });
  });
});

describe('Supabase Repositories — UUID Handling, Worker Claiming & Explanations', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handles PostgreSQL 22P02 invalid UUID errors safely across queries and updates', async () => {
    const uuidErr = { code: '22P02', message: 'invalid input syntax for type uuid: "bad-id"' };
    const queryStub = {
      select: () => queryStub,
      update: () => queryStub,
      delete: () => queryStub,
      eq: () => queryStub,
      order: () => queryStub,
      limit: () => queryStub,
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: uuidErr }),
      then: (resolve: (val: unknown) => void) => resolve({ data: null, error: uuidErr, count: 0 }),
    };

    vi.spyOn(supabaseClientModule, 'getSupabaseAdminClient').mockReturnValue({
      from: () => queryStub,
    } as never);

    const repos = createSupabaseRepositories();
    await expect(repos.applications.findById('bad-id')).resolves.toBeNull();
    await expect(repos.applications.update('bad-id', { name: 'Updated' })).resolves.toBeNull();
    await expect(repos.applications.delete('bad-id')).resolves.toBe(false);
    await expect(repos.questionnaires.listByApplication('bad-id')).resolves.toEqual([]);
    await expect(repos.repositories.listByApplication('bad-id')).resolves.toEqual([]);
    await expect(repos.repositories.getLatestByApplication('bad-id')).resolves.toBeNull();
    await expect(repos.repositories.updatePlatformOverride('bad-id', 'ios')).resolves.toBeNull();
    await expect(repos.assessments.update('bad-id', { jobStatus: 'FAILED' })).resolves.toBeNull();
    await expect(repos.jobs.updateStatus('bad-id', 'FAILED')).resolves.toBeNull();
  });

  it('claims jobs via RPC when installed and falls back cleanly on PGRST202', async () => {
    const now = new Date().toISOString();
    const jobRow = {
      id: '11111111-1111-4111-8111-111111111111',
      assessment_id: '22222222-2222-4222-8222-222222222222',
      application_id: '33333333-3333-4333-8333-333333333333',
      owner_id: '44444444-4444-4444-8444-444444444444',
      idempotency_key: 'idem-1',
      include_ai_explanation: false,
      status: 'QUEUED',
      attempts: 1,
      max_attempts: 3,
      locked_by: 'worker-1',
      locked_until: now,
      next_run_at: now,
      last_error: null,
      created_at: now,
      updated_at: now,
    };

    const rpcMock = vi
      .fn()
      .mockResolvedValueOnce({ data: [jobRow], error: null })
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'PGRST202',
          message: 'Could not find the function public.claim_next_assessment_job',
        },
      });

    const updateChain = {
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { ...jobRow, locked_by: 'worker-fallback', attempts: 2 }, error: null }),
    };

    const selectChain = {
      not: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [{ ...jobRow, attempts: 1, max_attempts: 3 }],
        error: null,
      }),
    };

    vi.spyOn(supabaseClientModule, 'getSupabaseAdminClient').mockReturnValue({
      rpc: rpcMock,
      from: () => ({
        select: () => selectChain,
        update: () => updateChain,
      }),
    } as never);

    const repos = createSupabaseRepositories();
    const rpcClaimed = await repos.jobs.claimNext('worker-1', 120);
    expect(rpcClaimed?.id).toBe(jobRow.id);
    expect(rpcClaimed?.lockedBy).toBe('worker-1');

    const fallbackClaimed = await repos.jobs.claimNext('worker-fallback', 120);
    expect(fallbackClaimed?.id).toBe(jobRow.id);
    expect(fallbackClaimed?.lockedBy).toBe('worker-fallback');
  });
});

describe('Supabase Auth Flow, Empty Dashboard & Ownership Isolation', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetDemoStore();
    resetConfigCacheForTests();
    repositoriesModule.resetRepositoriesForTests();
    resetWorkerStateForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    resetConfigCacheForTests();
    repositoriesModule.resetRepositoriesForTests();
    resetWorkerStateForTests();
  });

  it('auto-creates profile for new verified user, serves valid empty dashboard, and isolates cross-user access with 403', async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_MODE = 'supabase';
    process.env.SUPABASE_URL = 'https://kyagwwnqsiigknxavmnw.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key-test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key-test';
    resetConfigCacheForTests();

    const userAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const userBId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const appAId = '11111111-1111-4111-8111-111111111111';

    const profiles = new Map<string, UserProfile>();
    const applications = new Map<string, ApplicationRecord>();

    const baseRepos = createDemoRepositories();
    const testRepos: RepositoryBundle = {
      ...baseRepos,
      mode: 'supabase',
      users: {
        async getProfile(userId) {
          return profiles.get(userId) ?? null;
        },
        async upsertProfile(profile) {
          const saved: UserProfile = {
            id: profile.id,
            email: profile.email,
            displayName: profile.displayName,
            role: profile.role === 'reviewer' ? 'reviewer' : 'developer',
            createdAt: profiles.get(profile.id)?.createdAt ?? new Date().toISOString(),
          };
          profiles.set(profile.id, saved);
          return saved;
        },
      },
      applications: {
        async listByOwner(ownerId, params) {
          const items = Array.from(applications.values()).filter((a) => a.ownerId === ownerId);
          return {
            items,
            total: items.length,
            page: params?.page ?? 1,
            limit: params?.limit ?? 25,
            totalPages: 1,
          };
        },
        async findById(id) {
          return applications.get(id) ?? null;
        },
        async create(record) {
          const fixed: ApplicationRecord = { ...record, id: appAId };
          applications.set(fixed.id, fixed);
          return fixed;
        },
        async update(id, patch) {
          const cur = applications.get(id);
          if (!cur) return null;
          const next = { ...cur, ...patch };
          applications.set(id, next);
          return next;
        },
        async delete(id) {
          return applications.delete(id);
        },
      },
      assessments: {
        ...baseRepos.assessments,
        async listByOwner(ownerId, applicationId, params) {
          return { items: [], total: 0, page: params?.page ?? 1, limit: params?.limit ?? 25, totalPages: 1 };
        },
      },
      checkReadiness: async () => ({ ok: true, detail: 'Mock Supabase healthy.' }),
    };
    vi.spyOn(repositoriesModule, 'getRepositories').mockReturnValue(testRepos);

    vi.spyOn(supabaseClientModule, 'getSupabaseAuthClient').mockReturnValue({
      auth: {
        getUser: vi.fn().mockImplementation(async (jwt: string) => {
          if (jwt === 'token-user-a') {
            return {
              data: {
                user: {
                  id: userAId,
                  email: 'newuser@example.com',
                  email_confirmed_at: '2026-12-10T00:00:00Z',
                  user_metadata: { display_name: 'New Developer' },
                },
              },
              error: null,
            };
          }
          if (jwt === 'token-user-b') {
            return {
              data: {
                user: {
                  id: userBId,
                  email: 'otheruser@example.com',
                  email_confirmed_at: '2026-12-10T00:00:00Z',
                  user_metadata: { display_name: 'Other Developer' },
                },
              },
              error: null,
            };
          }
          return { data: { user: null }, error: { message: 'Invalid JWT' } };
        }),
      },
    } as never);

    await withServer(async (baseUrl) => {
      // 1. Unauthenticated request is rejected with 401
      const anonRes = await fetch(`${baseUrl}/api/v1/dashboard`);
      expect(anonRes.status).toBe(401);

      // 2. Brand-new verified user gets profile auto-created and empty dashboard (200)
      const dashRes = await fetch(`${baseUrl}/api/v1/dashboard`, {
        headers: { Authorization: 'Bearer token-user-a' },
      });
      expect(dashRes.status).toBe(200);
      const dash = await dashRes.json();
      expect(dash.totalApplications).toBe(0);
      expect(dash.recentAssessments).toEqual([]);
      expect(profiles.get(userAId)?.email).toBe('newuser@example.com');

      // 3. Profile endpoint returns auto-created profile
      const profileRes = await fetch(`${baseUrl}/api/v1/profile`, {
        headers: { Authorization: 'Bearer token-user-a' },
      });
      expect(profileRes.status).toBe(200);
      const profileJson = await profileRes.json();
      expect(profileJson.profile.displayName).toBe('New Developer');

      // 4. User A creates an application
      const createRes = await fetch(`${baseUrl}/api/v1/applications`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-user-a',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Private User App',
          description: 'End-to-end ownership test mobile app.',
          category: 'Productivity',
          targetPlatform: 'both',
        }),
      });
      expect(createRes.status).toBe(201);

      // 5. User B gets empty dashboard and 403 when accessing User A's application
      const dashBRes = await fetch(`${baseUrl}/api/v1/dashboard`, {
        headers: { Authorization: 'Bearer token-user-b' },
      });
      expect(dashBRes.status).toBe(200);
      expect((await dashBRes.json()).totalApplications).toBe(0);

      const forbiddenRes = await fetch(`${baseUrl}/api/v1/applications/${appAId}`, {
        headers: { Authorization: 'Bearer token-user-b' },
      });
      expect(forbiddenRes.status).toBe(403);
    });
  });
});

describe('Full User Journey — Create App -> Questionnaire -> ZIP -> Assessment -> Report PDF', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_MODE = 'demo';
    process.env.GROQ_API_KEY = '';
    resetDemoStore();
    resetConfigCacheForTests();
    repositoriesModule.resetRepositoriesForTests();
    resetWorkerStateForTests();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetConfigCacheForTests();
    repositoriesModule.resetRepositoriesForTests();
    resetWorkerStateForTests();
  });

  it('completes the full compliance assessment workflow and generates a valid PDF report', async () => {
    await withServer(async (baseUrl) => {
      // 1. Create application
      const appRes = await fetch(`${baseUrl}/api/v1/applications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Journey Smoke App',
          bundleId: 'com.example.journeysmoke',
          description: 'Mobile workflow verification test application.',
          category: 'Utilities',
          targetPlatform: 'android',
        }),
      });
      expect(appRes.status).toBe(201);
      const { application } = await appRes.json();

      // 2. Submit questionnaire
      const qRes = await fetch(`${baseUrl}/api/v1/questionnaires/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId: application.id,
          answers: {
            app_category: 'productivity',
            has_user_accounts: 'yes',
            supports_account_deletion: 'in_app_and_web',
            collects_personal_data: 'yes',
            personal_data_types: ['contact_info'],
            has_privacy_policy_url: 'both_store_and_app',
            shares_data_third_parties: 'no',
            uses_location: 'none',
            uses_camera_or_mic: ['none'],
            monetization_model: ['free_no_payments'],
            contains_ads: 'no',
            has_ugc: 'no',
            targets_children: 'no',
            uses_third_party_sdks: 'yes_documented',
            uses_https_only: 'yes',
          },
        }),
      });
      expect(qRes.status).toBe(201);

      // 3. Upload ZIP source archive
      const zip = new JSZip();
      zip.file(
        'app/src/main/AndroidManifest.xml',
        '<manifest package="com.example.journeysmoke" xmlns:android="http://schemas.android.com/apk/res/android"><application android:usesCleartextTraffic="false" /></manifest>',
      );
      zip.file('app/build.gradle', 'android { compileSdk 35 defaultConfig { minSdk 24 targetSdk 35 } }');
      const zipBuffer = Buffer.from(await zip.generateAsync({ type: 'nodebuffer' }));

      const formData = new FormData();
      formData.append('applicationId', application.id);
      formData.append('archive', new Blob([zipBuffer], { type: 'application/zip' }), 'journey-app.zip');

      const uploadRes = await fetch(`${baseUrl}/api/v1/repositories/upload`, {
        method: 'POST',
        body: formData,
      });
      expect(uploadRes.status).toBe(201);
      const { repository } = await uploadRes.json();
      expect(repository.platformDetection.detectedFramework).toBe('android_native');

      // 4. Enqueue assessment and wait for background worker execution to complete
      const startRes = await fetch(`${baseUrl}/api/v1/assessments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId: application.id,
          submissionId: repository.id,
          includeAiExplanation: true,
        }),
      });
      expect(startRes.status).toBe(202);
      const { assessmentId } = await startRes.json();

      let currentStatus = 'QUEUED';
      for (let i = 0; i < 30; i += 1) {
        await processNextJobOnce('journey-worker');
        const statusRes = await fetch(`${baseUrl}/api/v1/assessments/${assessmentId}/status`);
        expect(statusRes.status).toBe(200);
        const statusJson = await statusRes.json();
        currentStatus = statusJson.jobStatus;
        if (currentStatus === 'COMPLETED' || currentStatus === 'FAILED') break;
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(currentStatus).toBe('COMPLETED');

      // 5. Fetch results & findings
      const resultRes = await fetch(`${baseUrl}/api/v1/assessments/${assessmentId}/results`);
      expect(resultRes.status).toBe(200);
      const { assessment } = await resultRes.json();
      expect(assessment.jobStatus).toBe('COMPLETED');
      expect(assessment.riskSummary).toBeTruthy();
      expect(assessment.aiExplanation?.source).toBe('deterministic_fallback');

      // 6. Fetch JSON report & download PDF
      const reportRes = await fetch(`${baseUrl}/api/v1/reports/${assessmentId}`);
      expect(reportRes.status).toBe(200);

      const pdfRes = await fetch(`${baseUrl}/api/v1/reports/${assessmentId}/pdf`);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers.get('content-type')).toContain('application/pdf');
      const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
      expect(pdfBytes.subarray(0, 4).toString('utf8')).toBe('%PDF');

      // 7. History lists the completed assessment
      const histRes = await fetch(`${baseUrl}/api/v1/assessments`);
      expect(histRes.status).toBe(200);
      const hist = await histRes.json();
      expect(hist.assessments.some((a: AssessmentRecord) => a.id === assessmentId)).toBe(true);
    });
  });
});
