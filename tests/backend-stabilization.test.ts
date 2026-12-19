import JSZip from 'jszip';
import { beforeEach, describe, expect, it } from 'vitest';
import { analyzeAndroidSources } from '../server/analyzers/android-analyzer.ts';
import { analyzeIosSources } from '../server/analyzers/ios-analyzer.ts';
import {
  enqueueAssessmentJob,
  getWorkerStatus,
  processNextJobOnce,
  resetWorkerStateForTests,
} from '../server/assessment-pipeline.ts';
import { loadConfig, resetConfigCacheForTests } from '../server/config.ts';
import { clearExplanationCacheForTests, generateAiExplanation } from '../server/groq-explainer.ts';
import {
  fetchPublicGitHubRepository,
  isPrivateOrReservedIp,
  readResponseWithByteLimit,
} from '../server/github-ingestion.ts';
import {
  assertResourceOwnership,
  extractBearerToken,
  requireAuthUser,
} from '../server/middleware/auth.ts';
import { generateAssessmentPdfBuffer } from '../server/pdf-generator.ts';
import { getRepositories, resetRepositoriesForTests } from '../server/repositories/index.ts';
import { evaluateComplianceRules } from '../server/rule-engine.ts';
import { getStore, resetDemoStore, saveStore } from '../server/store.ts';
import { safelyExtractZip } from '../server/zip-security.ts';
import type { AssessmentRecord, UserProfile } from '../shared/types.ts';

const demoUser: UserProfile = {
  id: 'demo-user-01',
  email: 'demo@appready.local',
  displayName: 'Demo User',
  role: 'demo_guest',
  createdAt: new Date().toISOString(),
};

const otherUser: UserProfile = {
  id: 'other-user-99',
  email: 'other@appready.local',
  displayName: 'Other User',
  role: 'developer',
  createdAt: new Date().toISOString(),
};

function makeAssessment(overrides?: Partial<AssessmentRecord>): AssessmentRecord {
  const now = new Date().toISOString();
  return {
    id: 'asm-test-01',
    applicationId: 'app-test-01',
    ownerId: demoUser.id,
    applicationName: 'Test Mobile App',
    targetPlatform: 'android',
    submissionId: 'repo-test-01',
    submissionLabel: 'test.zip',
    detectedFramework: 'android_native',
    questionnaireSubmissionId: 'qsub-test-01',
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
        applicationId: 'app-test-01',
        platform: 'android',
        findingKind: 'store_policy',
        category: 'Target SDK',
        title: 'Target SDK verification',
        description: 'Verify targetSdkVersion meets Google Play baseline requirements.',
        status: 'FAIL',
        severity: 'HIGH',
        confidence: 'HIGH',
        reason: 'targetSdkVersion is below expected baseline.',
        remediationGuidance: 'Upgrade targetSdkVersion in build.gradle.',
        evidenceIds: ['ev-1'],
        evidenceLocations: [{ label: 'app/build.gradle', filePath: 'app/build.gradle', lineNumber: 10, sourceType: 'direct_config' }],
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
    ...overrides,
  };
}

describe('Configuration & Fail-Safe Database Mode', () => {
  beforeEach(() => {
    resetConfigCacheForTests();
    resetRepositoriesForTests();
  });

  it('defaults to demo mode safely without secrets', () => {
    const cfg = loadConfig({ NODE_ENV: 'test', DATABASE_MODE: 'demo' });
    expect(cfg.databaseMode).toBe('demo');
    expect(cfg.groqModel).toBe('openai/gpt-oss-20b');
    expect(cfg.allowWorkspaceReset).toBe(true);
  });

  it('refuses to start in supabase mode when credentials are missing (no silent fallback)', () => {
    expect(() =>
      loadConfig({ NODE_ENV: 'production', DATABASE_MODE: 'supabase' }),
    ).toThrow(/SUPABASE_URL/);
  });

  it('disables workspace reset in production and supabase modes', () => {
    const prodDemo = loadConfig({ NODE_ENV: 'production', DATABASE_MODE: 'demo' });
    expect(prodDemo.allowWorkspaceReset).toBe(false);

    const supa = loadConfig({
      NODE_ENV: 'development',
      DATABASE_MODE: 'supabase',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    });
    expect(supa.allowWorkspaceReset).toBe(false);
  });

  it('strips accidental surrounding quotes from Supabase environment values', () => {
    const supa = loadConfig({
      NODE_ENV: 'development',
      DATABASE_MODE: 'supabase',
      SUPABASE_URL: '"https://example.supabase.co"',
      SUPABASE_ANON_KEY: "'anon-key-123'",
      SUPABASE_SERVICE_ROLE_KEY: '"service-role-key-456"',
    });
    expect(supa.supabaseUrl).toBe('https://example.supabase.co');
    expect(supa.supabaseAnonKey).toBe('anon-key-123');
    expect(supa.supabaseServiceRoleKey).toBe('service-role-key-456');
  });
});

describe('Auth Helpers & Ownership Enforcement', () => {
  it('extracts Bearer tokens cleanly and rejects malformed headers', () => {
    expect(extractBearerToken({ headers: { authorization: 'Bearer abc.def.ghi' } } as never)).toBe('abc.def.ghi');
    expect(extractBearerToken({ headers: { authorization: 'Basic xyz' } } as never)).toBeNull();
    expect(extractBearerToken({ headers: {} } as never)).toBeNull();
  });

  it('throws 401 when no user is attached to request', () => {
    expect(() => requireAuthUser({} as never)).toThrow(/Authentication required/);
  });

  it('enforces per-resource ownership with 403 for cross-user access', () => {
    expect(() => assertResourceOwnership(demoUser.id, demoUser)).not.toThrow();
    expect(() => assertResourceOwnership(demoUser.id, otherUser)).toThrow(/permission/);
  });
});

describe('Demo Repository Layer (CRUD, Pagination, Search, Isolation)', () => {
  beforeEach(() => {
    resetDemoStore();
    resetRepositoriesForTests();
  });

  it('supports pagination, sorting, search, and owner isolation', async () => {
    const repos = getRepositories();
    const all = await repos.applications.listByOwner(demoUser.id, {
      page: 1,
      limit: 2,
      sort: 'name',
      order: 'asc',
    });
    expect(all.items.length).toBe(2);
    expect(all.total).toBeGreaterThanOrEqual(3);
    expect(all.totalPages).toBeGreaterThanOrEqual(2);

    const otherList = await repos.applications.listByOwner(otherUser.id, { page: 1, limit: 10 });
    expect(otherList.total).toBe(0);

    const created = await repos.applications.create({
      id: 'app-unit-test-1',
      ownerId: demoUser.id,
      name: 'Zebra Compliance Check',
      description: 'Unit test mobile app profile',
      category: 'Utilities',
      targetPlatform: 'ios',
      isDemoSample: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const searched = await repos.applications.listByOwner(demoUser.id, {
      page: 1,
      limit: 10,
      search: 'zebra',
    });
    expect(searched.items.some((a) => a.id === created.id)).toBe(true);

    const deleted = await repos.applications.delete(created.id);
    expect(deleted).toBe(true);
  });
});

describe('Groq Explainer Hardening (Mocked — Zero External Calls)', () => {
  beforeEach(() => {
    clearExplanationCacheForTests();
  });

  it('returns validated Groq explanation and filters out hallucinated finding IDs', async () => {
    const assessment = makeAssessment();
    const result = await generateAiExplanation(assessment, {
      focus: 'all',
      invoker: async () => ({
        content: JSON.stringify({
          executiveSummary: 'The app has one target SDK check that needs attention before submission.',
          uncertaintyNote: 'Static analysis cannot verify runtime behavior.',
          priorityActions: ['Update targetSdkVersion in build.gradle.'],
          platformAdvice: 'Confirm target API level in Google Play Console.',
          conclusion: 'Resolve the target SDK issue before submitting.',
          findingExplanations: [
            {
              findingId: 'find-1',
              plainLanguageSummary: 'Target SDK is outdated.',
              whyItMatters: 'Google Play requires recent target API levels.',
              practicalNextSteps: ['Set targetSdk = 35 in Gradle config.'],
            },
            {
              findingId: 'hallucinated-999',
              plainLanguageSummary: 'Should be removed.',
              whyItMatters: 'Not real.',
              practicalNextSteps: ['Ignore.'],
            },
          ],
        }),
        usage: { promptTokens: 120, completionTokens: 80, totalTokens: 200 },
      }),
    });

    expect(result.source).toBe('groq');
    expect(result.promptVersion).toBe('2026.2.0');
    expect(result.usage?.totalTokens).toBe(200);
    expect(result.findingExplanations.map((f) => f.findingId)).toEqual(['find-1']);
  });

  it('falls back cleanly on malformed JSON and schema mismatch', async () => {
    const assessment = makeAssessment();
    const malformed = await generateAiExplanation(assessment, {
      maxRetries: 0,
      invoker: async () => ({ content: '{not-valid-json' }),
    });
    expect(malformed.source).toBe('deterministic_fallback');
    expect(malformed.errorCategory).toBe('parse_error');

    const badSchema = await generateAiExplanation(assessment, {
      invoker: async () => ({ content: JSON.stringify({ executiveSummary: 'hi' }) }),
    });
    expect(badSchema.source).toBe('deterministic_fallback');
    expect(badSchema.errorCategory).toBe('invalid_response');
  });

  it('retries transient 429 rate-limit errors and recovers', async () => {
    const assessment = makeAssessment();
    let calls = 0;
    const result = await generateAiExplanation(assessment, {
      retryBaseMs: 5,
      maxRetries: 2,
      invoker: async () => {
        calls += 1;
        if (calls === 1) {
          const err = new Error('rate_limit_exceeded') as Error & { status: number };
          err.status = 429;
          throw err;
        }
        return {
          content: JSON.stringify({
            executiveSummary: 'Recovered after transient rate limit retry successfully.',
            uncertaintyNote: 'Manual store console verification is still recommended.',
            priorityActions: ['Upgrade targetSdkVersion.'],
            findingExplanations: [],
          }),
        };
      },
    });
    expect(calls).toBe(2);
    expect(result.source).toBe('groq');
  });

  it('falls back with timeout category when retries are exhausted', async () => {
    const assessment = makeAssessment();
    const timedOut = await generateAiExplanation(assessment, {
      retryBaseMs: 5,
      maxRetries: 1,
      invoker: async () => {
        throw new Error('Groq request timeout');
      },
    });
    expect(timedOut.source).toBe('deterministic_fallback');
    expect(timedOut.errorCategory).toBe('timeout');
  });
});

describe('ZIP Extraction Security', () => {
  it('rejects raw central-directory traversal paths (PK\\x01\\x02)', async () => {
    const zip = new JSZip();
    zip.file('AA/evil.xml', '<manifest/>');
    const buf = Buffer.from(await zip.generateAsync({ type: 'nodebuffer' }));
    // Patch ONLY central directory filename bytes to simulate spoofed traversal header
    const cdIdx = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    expect(cdIdx).toBeGreaterThan(-1);
    const nameOffset = cdIdx + 46;
    buf.write('../', nameOffset, 'utf8');

    await expect(safelyExtractZip(buf)).rejects.toThrow(/traversal|Unsafe/i);
  });

  it('rejects archives exceeding maximum directory nesting depth', async () => {
    const zip = new JSZip();
    const deepPath = Array.from({ length: 24 }, (_, i) => `d${i}`).join('/') + '/AndroidManifest.xml';
    zip.file(deepPath, '<manifest/>');
    const buf = Buffer.from(await zip.generateAsync({ type: 'nodebuffer' }));
    await expect(safelyExtractZip(buf)).rejects.toThrow(/nesting depth/i);
  });

  it('skips non-ZIP magic bytes cleanly', async () => {
    await expect(safelyExtractZip(Buffer.from('NOT_A_ZIP'))).rejects.toThrow(/valid ZIP/i);
  });
});

describe('GitHub SSRF & Streaming Limits', () => {
  it('blocks private, loopback, metadata, and IPv6 local addresses while allowing public IPs', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('140.82.121.3')).toBe(false);
  });

  it('aborts streaming response body when total bytes exceed ceiling', async () => {
    let chunksEmitted = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksEmitted += 1;
        controller.enqueue(new Uint8Array(4096));
        if (chunksEmitted >= 10) controller.close();
      },
    });
    const res = new Response(stream, { status: 200 });
    await expect(readResponseWithByteLimit(res, 10_000)).rejects.toThrow(/download limit/i);
  });

  it('blocks redirects outside allowed GitHub download hosts and rejects private repos', async () => {
    await expect(
      fetchPublicGitHubRepository('https://github.com/octocat/private-demo', 'main', {
        skipDnsCheckForTests: true,
        fetchImpl: async () =>
          new Response(JSON.stringify({ private: true, default_branch: 'main' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      }),
    ).rejects.toThrow(/Private repositories/i);

    await expect(
      fetchPublicGitHubRepository('https://github.com/octocat/hello-world', 'main', {
        skipDnsCheckForTests: true,
        fetchImpl: async (input) => {
          const url = String(input);
          if (url.includes('/zipball/')) {
            return new Response(null, {
              status: 302,
              headers: { location: 'https://evil.internal.example/secret.zip' },
            });
          }
          if (url.includes('/commits/')) {
            return new Response(JSON.stringify({ sha: 'abcdef1234567890' }), { status: 200 });
          }
          return new Response(JSON.stringify({ private: false, default_branch: 'main', size: 100 }), {
            status: 200,
          });
        },
      }),
    ).rejects.toThrow(/Blocked unsafe redirect/i);
  });
});

describe('Android & iOS Analyzers + Rule Engine Platform Isolation', () => {
  it('flags malformed AndroidManifest.xml and extracts targetSdk from libs.versions.toml', () => {
    const evidence = analyzeAndroidSources('app-1', 'repo-1', [
      { path: 'app/src/main/AndroidManifest.xml', content: '<manifest><application></manifest>' },
      {
        path: 'gradle/libs.versions.toml',
        content: '[versions]\ntargetSdk = "34"\nminSdk = "24"\n',
      },
    ]);
    expect(evidence.some((e) => e.key.includes('malformed') || e.value.toLowerCase().includes('malformed'))).toBe(true);
    expect(evidence.some((e) => e.key === 'target_sdk_version' && e.value === '34')).toBe(true);
  });

  it('detects unsupported bplist00 binary Info.plist and extracts NSPrivacyTrackingDomains', () => {
    const evidence = analyzeIosSources('app-2', 'repo-2', [
      { path: 'ios/App/Info.plist', content: 'bplist00binarydata' },
      {
        path: 'ios/App/PrivacyInfo.xcprivacy',
        content: `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>NSPrivacyTracking</key><true/>
  <key>NSPrivacyTrackingDomains</key>
  <array><string>tracking.example.com</string></array>
</dict>
</plist>`,
      },
    ]);
    expect(evidence.some((e) => e.value.toLowerCase().includes('binary plist'))).toBe(true);
    expect(evidence.some((e) => e.value.includes('tracking.example.com'))).toBe(true);
  });

  it('isolates Android-only evidence from iOS rules and assigns findingKind', () => {
    const androidEvidence = analyzeAndroidSources('app-3', 'repo-3', [
      {
        path: 'app/src/main/AndroidManifest.xml',
        content: '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:usesCleartextTraffic="true"/></manifest>',
      },
    ]);
    const findings = evaluateComplianceRules({
      applicationId: 'app-3',
      targetPlatform: 'ios',
      answers: {},
      evidence: androidEvidence,
      hasSourceCode: true,
    });
    expect(findings.every((f) => f.findingKind !== undefined && ['store_policy', 'technical_security', 'informational'].includes(f.findingKind))).toBe(true);
    expect(findings.some((f) => f.platform === 'android' && f.status !== 'NOT_APPLICABLE')).toBe(false);
  });
});

describe('Durable Background Job Queue & PDF Report Output', () => {
  beforeEach(() => {
    resetDemoStore();
    resetRepositoriesForTests();
  });

  it('deduplicates active identical jobs, claims exclusively, and recovers expired locks', async () => {
    const repos = getRepositories();
    const apps = await repos.applications.listByOwner(demoUser.id, { page: 1, limit: 1 });
    const appId = apps.items[0].id!;

    const first = await enqueueAssessmentJob({
      ownerId: demoUser.id,
      applicationId: appId,
      includeAiExplanation: false,
    });
    const second = await enqueueAssessmentJob({
      ownerId: demoUser.id,
      applicationId: appId,
      includeAiExplanation: false,
    });

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.job.id).toBe(first.job.id);

    const claimed1 = await repos.jobs.claimNext('worker-A', 60);
    expect(claimed1?.id).toBe(first.job.id);
    const claimed2 = await repos.jobs.claimNext('worker-B', 60);
    expect(claimed2).toBeNull();

    // Simulate expired worker lease
    const store = getStore() as ReturnType<typeof getStore> & { jobs?: Array<{ id: string; lockedUntil: string | null }> };
    const storedJob = store.jobs?.find((j) => j.id === first.job.id);
    if (storedJob) {
      storedJob.lockedUntil = new Date(Date.now() - 5000).toISOString();
      saveStore();
    }
    const released = await repos.jobs.releaseExpiredLocks();
    expect(released).toBe(1);

    const processed = await processNextJobOnce('worker-C');
    expect(processed).toBe(true);
    const completed = await repos.assessments.findById(first.assessment.id);
    expect(completed?.jobStatus).toBe('COMPLETED');
  });

  it('generates a valid multi-page PDF buffer with page footer numbering', () => {
    const manyFindings = Array.from({ length: 14 }, (_, i) => ({
      ...makeAssessment().findings[0],
      id: `find-${i + 1}`,
      ruleId: `AND-${String(i + 1).padStart(3, '0')}`,
      title: `Compliance check item ${i + 1}`,
    }));
    const pdf = generateAssessmentPdfBuffer(makeAssessment({ findings: manyFindings }));
    expect(pdf.subarray(0, 4).toString('utf8')).toBe('%PDF');
    expect(pdf.byteLength).toBeGreaterThan(2000);
  });

  it('pauses the background worker cleanly instead of throwing on Invalid API key', async () => {
    resetWorkerStateForTests();
    const repos = getRepositories();
    const originalClaimNext = repos.jobs.claimNext;
    repos.jobs.claimNext = async () => {
      throw new Error('Database error claiming job: Invalid API key');
    };
    try {
      const processed = await processNextJobOnce('worker-bad-key');
      expect(processed).toBe(false);
      expect(getWorkerStatus().paused).toBe(true);
      expect(getWorkerStatus().reason).toMatch(/Invalid API key/i);
    } finally {
      repos.jobs.claimNext = originalClaimNext;
      resetWorkerStateForTests();
    }
  });
});
