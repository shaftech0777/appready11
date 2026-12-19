import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfigCacheForTests } from '../server/config.ts';
import {
  clearExplanationCacheForTests,
  DEFAULT_GROQ_MODEL,
  generateAiExplanation,
  PROMPT_VERSION,
  supportsStrictJsonSchema,
} from '../server/groq-explainer.ts';
import type { AssessmentRecord } from '../shared/types.ts';

function makeAssessment(overrides?: Partial<AssessmentRecord>): AssessmentRecord {
  const now = new Date().toISOString();
  return {
    id: 'asm-groq-01',
    applicationId: 'app-groq-01',
    ownerId: 'demo-user-01',
    applicationName: 'GroqTest Companion',
    targetPlatform: 'both',
    submissionId: 'sub-groq-01',
    submissionLabel: 'sample.zip',
    detectedFramework: 'flutter',
    questionnaireSubmissionId: 'qsub-groq-01',
    ruleEngineVersion: '1.0.0',
    policySnapshotVersion: '2026.1',
    jobStatus: 'COMPLETED',
    jobSteps: [],
    isDemoSample: false,
    evidence: [],
    findings: [
      {
        id: 'find-ios-1',
        ruleId: 'IOS-ATS-001',
        ruleVersion: '1.0.0',
        applicationId: 'app-groq-01',
        platform: 'ios',
        findingKind: 'technical_security',
        category: 'Network Security',
        title: 'App Transport Security allows arbitrary loads',
        description: 'NSAllowsArbitraryLoads is enabled in Info.plist.',
        status: 'FAIL',
        severity: 'HIGH',
        confidence: 'HIGH',
        reason: 'Detected NSAllowsArbitraryLoads set to true in ios/Runner/Info.plist.',
        remediationGuidance: 'Disable NSAllowsArbitraryLoads and enforce HTTPS endpoints.',
        evidenceIds: ['ev-1'],
        evidenceLocations: [
          {
            label: 'ios/Runner/Info.plist',
            filePath: 'ios/Runner/Info.plist',
            lineNumber: 18,
            sourceType: 'direct_config',
          },
        ],
        policyReference: {
          id: 'apple-ats',
          store: 'apple_app_store',
          title: 'Apple App Transport Security',
          category: 'Security',
          requirementSummary: 'Use secure HTTPS connections by default.',
          applicableConditions: 'All iOS apps',
          officialUrl: 'https://developer.apple.com/documentation/security/preventing_insecure_network_connections',
          verificationStatus: 'OFFICIAL_URL_MAPPED',
          lastVerifiedDate: null,
          policyVersionNote: 'Verify exceptions in App Store Connect review notes.',
        },
        evaluatedAt: now,
      },
    ],
    missingInformation: ['Runtime privacy consent dialog was not inspectable statically.'],
    riskSummary: {
      level: 'HIGH',
      counts: { PASS: 0, FAIL: 1, NEEDS_REVIEW: 0, NOT_APPLICABLE: 0 },
      severityBreakdown: { CRITICAL: 0, HIGH: 1, MEDIUM: 0, LOW: 0, INFORMATIONAL: 0 },
      coveragePercent: 82,
      reasons: ['One high-severity ATS configuration issue was detected.'],
      readinessLabel: 'High Risk',
      methodologyNote: 'Deterministic rule-based risk classification.',
    },
    aiExplanation: null,
    createdAt: now,
    completedAt: now,
    ...overrides,
  };
}

function validGroqPayload(overrides?: Record<string, unknown>): string {
  return JSON.stringify({
    executiveSummary: 'GroqTest Companion has one high-severity iOS ATS finding that should be addressed before submission.',
    uncertaintyNote: 'Static inspection could not confirm runtime privacy consent dialogs.',
    priorityActions: ['Remove NSAllowsArbitraryLoads from ios/Runner/Info.plist.'],
    platformAdvice: 'Verify App Privacy labels in App Store Connect and Data Safety in Google Play Console.',
    conclusion: 'Resolve the ATS failure and verify missing runtime items prior to store submission.',
    findingExplanations: [
      {
        findingId: 'find-ios-1',
        plainLanguageSummary: 'Info.plist permits unencrypted HTTP connections.',
        whyItMatters: 'Apple requires HTTPS connections by default unless justified.',
        practicalNextSteps: ['Remove NSAllowsArbitraryLoads and re-test networking over HTTPS.'],
      },
      {
        findingId: 'fake-hallucinated-id',
        plainLanguageSummary: 'Should be stripped out.',
        whyItMatters: 'Does not exist in deterministic findings.',
        practicalNextSteps: ['Ignore.'],
      },
    ],
    ...overrides,
  });
}

describe('Groq Explainer — Complete Coverage', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    clearExplanationCacheForTests();
    process.env.GROQ_ENABLED = 'true';
    process.env.GROQ_API_KEY = 'gsk_test_fake_secret_value_123456';
    process.env.GROQ_MODEL = DEFAULT_GROQ_MODEL;
    resetConfigCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    resetConfigCacheForTests();
    clearExplanationCacheForTests();
  });

  it('detects strict json_schema support accurately by model name', () => {
    expect(supportsStrictJsonSchema('openai/gpt-oss-20b')).toBe(true);
    expect(supportsStrictJsonSchema('openai/gpt-oss-120b')).toBe(true);
    expect(supportsStrictJsonSchema('openai/gpt-oss-safeguard-20b')).toBe(true);
    expect(supportsStrictJsonSchema('llama-3.3-70b-versatile')).toBe(false);
    expect(supportsStrictJsonSchema('mixtral-8x7b-32768')).toBe(false);
  });

  it('returns structured Groq report with usage, platformAdvice, conclusion and strips hallucinated IDs', async () => {
    const assessment = makeAssessment();
    let seenStrictFlag = false;

    const report = await generateAiExplanation(assessment, {
      invoker: async (input) => {
        seenStrictFlag = input.useStrictSchema;
        return {
          content: validGroqPayload(),
          usage: { promptTokens: 210, completionTokens: 140, totalTokens: 350 },
        };
      },
    });

    expect(seenStrictFlag).toBe(true);
    expect(report.source).toBe('groq');
    expect(report.modelUsed).toBe(DEFAULT_GROQ_MODEL);
    expect(report.promptVersion).toBe(PROMPT_VERSION);
    expect(report.usage).toEqual({ promptTokens: 210, completionTokens: 140, totalTokens: 350 });
    expect(report.platformAdvice).toContain('App Store Connect');
    expect(report.conclusion).toContain('ATS failure');
    expect(report.findingExplanations.map((f) => f.findingId)).toEqual(['find-ios-1']);
    // Deterministic verdict remains untouched
    expect(assessment.findings[0].status).toBe('FAIL');
  });

  it('extracts JSON wrapped in markdown code fences', async () => {
    const report = await generateAiExplanation(makeAssessment(), {
      invoker: async () => ({
        content: `\`\`\`json\n${validGroqPayload()}\n\`\`\``,
      }),
    });
    expect(report.source).toBe('groq');
    expect(report.findingExplanations).toHaveLength(1);
  });

  it('falls back without calling Groq when findings array is empty', async () => {
    const invoker = vi.fn(async () => ({ content: validGroqPayload() }));
    const report = await generateAiExplanation(makeAssessment({ findings: [] }), { invoker });
    expect(invoker).not.toHaveBeenCalled();
    expect(report.source).toBe('deterministic_fallback');
    expect(report.errorCategory).toBe('invalid_response');
  });

  it('retries malformed JSON and falls back with parse_error when exhausted', async () => {
    let calls = 0;
    const report = await generateAiExplanation(makeAssessment(), {
      maxRetries: 1,
      retryBaseMs: 5,
      invoker: async () => {
        calls += 1;
        return { content: 'not valid json {' };
      },
    });
    expect(calls).toBe(2);
    expect(report.source).toBe('deterministic_fallback');
    expect(report.errorCategory).toBe('parse_error');
  });

  it('falls back with invalid_response on schema mismatch', async () => {
    const report = await generateAiExplanation(makeAssessment(), {
      invoker: async () => ({ content: JSON.stringify({ executiveSummary: 'too short' }) }),
    });
    expect(report.source).toBe('deterministic_fallback');
    expect(report.errorCategory).toBe('invalid_response');
  });

  it('does not retry invalid API key (401) and never leaks the API key', async () => {
    let calls = 0;
    const report = await generateAiExplanation(makeAssessment(), {
      maxRetries: 2,
      retryBaseMs: 5,
      invoker: async () => {
        calls += 1;
        throw Object.assign(new Error(`Invalid API Key: ${process.env.GROQ_API_KEY}`), { status: 401 });
      },
    });
    expect(calls).toBe(1);
    expect(report.source).toBe('deterministic_fallback');
    expect(report.errorCategory).toBe('upstream_error');
    expect(report.fallbackReason).toContain('GROQ_API_KEY');
    expect(report.fallbackReason).not.toContain('gsk_test_fake_secret_value_123456');
  });

  it('retries 503 upstream errors and recovers or falls back cleanly', async () => {
    let calls = 0;
    const recovered = await generateAiExplanation(makeAssessment(), {
      maxRetries: 2,
      retryBaseMs: 5,
      invoker: async () => {
        calls += 1;
        if (calls === 1) throw Object.assign(new Error('Service Unavailable'), { status: 503 });
        return { content: validGroqPayload() };
      },
    });
    expect(calls).toBe(2);
    expect(recovered.source).toBe('groq');

    let failedCalls = 0;
    const failed = await generateAiExplanation(makeAssessment(), {
      maxRetries: 1,
      retryBaseMs: 5,
      invoker: async () => {
        failedCalls += 1;
        throw Object.assign(new Error('Service Unavailable'), { status: 503 });
      },
    });
    expect(failedCalls).toBe(2);
    expect(failed.source).toBe('deterministic_fallback');
    expect(failed.errorCategory).toBe('upstream_error');
  });

  it('handles 429 rate-limit exhaustion with rate_limited category', async () => {
    let calls = 0;
    const report = await generateAiExplanation(makeAssessment(), {
      maxRetries: 1,
      retryBaseMs: 5,
      invoker: async () => {
        calls += 1;
        throw Object.assign(new Error('Rate limit reached'), { status: 429 });
      },
    });
    expect(calls).toBe(2);
    expect(report.source).toBe('deterministic_fallback');
    expect(report.errorCategory).toBe('rate_limited');
  });

  it('handles timeout fallback cleanly', async () => {
    const report = await generateAiExplanation(makeAssessment(), {
      maxRetries: 0,
      invoker: async () => {
        throw new Error('Groq request timeout');
      },
    });
    expect(report.source).toBe('deterministic_fallback');
    expect(report.errorCategory).toBe('timeout');
  });

  it('uses fetch against api.groq.com with json_object mode for non-strict models and caches result', async () => {
    process.env.GROQ_MODEL = 'llama-3.3-70b-versatile';
    resetConfigCacheForTests();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: validGroqPayload() } }],
          usage: { prompt_tokens: 100, completion_tokens: 90, total_tokens: 190 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const first = await generateAiExplanation(makeAssessment());
    expect(first.source).toBe('groq');
    expect(first.cacheHit).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe('https://api.groq.com/openai/v1/chat/completions');
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe('llama-3.3-70b-versatile');
    expect(body.response_format).toEqual({ type: 'json_object' });

    const second = await generateAiExplanation(makeAssessment());
    expect(second.cacheHit).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
