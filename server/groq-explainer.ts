import crypto from 'node:crypto';
import { APPREADY_DISCLAIMER } from '../shared/policies.ts';
import type { AiExplanationReport, AssessmentRecord } from '../shared/types.ts';
import { aiExplanationOutputSchema } from '../shared/validation.ts';
import { getConfig } from './config.ts';
import { logger } from './logger.ts';

export const PROMPT_VERSION = '2026.2.0';
export const GROQ_API_BASE_URL = 'https://api.groq.com/openai/v1';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';

/**
 * Models verified to support Groq strict json_schema constrained decoding.
 * Other valid Groq models automatically use json_object mode with Zod validation.
 */
const STRICT_JSON_SCHEMA_MODELS = new Set([
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-safeguard-20b',
]);

export function supportsStrictJsonSchema(model: string): boolean {
  return STRICT_JSON_SCHEMA_MODELS.has(model.trim().toLowerCase());
}

export interface GroqInvokerInput {
  model: string;
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
  timeoutMs: number;
  useStrictSchema: boolean;
}

export interface GroqInvokerResult {
  content?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export type GroqInvoker = (input: GroqInvokerInput) => Promise<GroqInvokerResult>;

export interface GenerateExplanationOptions {
  focus?: 'all' | 'action_required';
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseMs?: number;
  bypassCache?: boolean;
  /** Injectable test hook to avoid calling external APIs during automated tests */
  invoker?: GroqInvoker;
}

const explanationCache = new Map<string, AiExplanationReport>();

export function clearExplanationCacheForTests(): void {
  explanationCache.clear();
}

function buildCacheKey(
  assessment: AssessmentRecord,
  focus: 'all' | 'action_required',
  model: string,
): string {
  const hash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        id: assessment.id,
        ruleEngineVersion: assessment.ruleEngineVersion,
        focus,
        model,
        promptVersion: PROMPT_VERSION,
        findings: assessment.findings.map((f) => `${f.id}:${f.status}:${f.severity}:${f.reason}`),
        missing: assessment.missingInformation,
      }),
    )
    .digest('hex')
    .slice(0, 24);
  return `${assessment.id}:${hash}`;
}

function sanitizeText(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

function buildDeterministicFallback(
  assessment: AssessmentRecord,
  errorCategory: AiExplanationReport['errorCategory'],
  reason?: string,
): AiExplanationReport {
  const fails = assessment.findings.filter((f) => f.status === 'FAIL');
  const reviews = assessment.findings.filter((f) => f.status === 'NEEDS_REVIEW');
  const passes = assessment.findings.filter((f) => f.status === 'PASS');

  const priorityActions = [
    ...fails.slice(0, 3).map((f) => `Resolve "${f.title}": ${f.remediationGuidance}`),
    ...reviews.slice(0, 2).map((f) => `Verify "${f.title}": ${f.reason}`),
  ].slice(0, 5);

  if (priorityActions.length === 0) {
    priorityActions.push(
      'Run a final manual review inside Google Play Console and App Store Connect before submitting.',
    );
  }

  return {
    source: 'deterministic_fallback',
    promptVersion: PROMPT_VERSION,
    cacheHit: false,
    errorCategory,
    generatedAt: new Date().toISOString(),
    executiveSummary: `${assessment.applicationName} evaluated ${assessment.findings.length} deterministic checks: ${fails.length} failed, ${reviews.length} require manual review, and ${passes.length} passed. Overall classification is ${assessment.riskSummary?.level ?? 'INSUFFICIENT_EVIDENCE'}.`,
    uncertaintyNote:
      assessment.missingInformation.length > 0
        ? `Static analysis could not inspect ${assessment.missingInformation.length} item(s): ${assessment.missingInformation.slice(0, 2).join('; ')}. Items lacking evidence are kept as Needs Review rather than assumed compliant.`
        : 'Static configuration analysis cannot confirm server-side practices, runtime consent dialogs, or live privacy policy URLs.',
    priorityActions,
    platformAdvice:
      assessment.targetPlatform === 'ios'
        ? 'Confirm App Privacy nutrition labels, PrivacyInfo.xcprivacy reasons, and export compliance declarations in App Store Connect.'
        : assessment.targetPlatform === 'android'
          ? 'Confirm Data Safety disclosures, target API level, and permission declarations in Google Play Console.'
          : 'Confirm both Google Play Data Safety disclosures and App Store Connect App Privacy labels match your latest build.',
    conclusion:
      fails.length > 0
        ? `Address the ${fails.length} failed check(s) and verify the ${reviews.length} item(s) marked Needs Review before submitting.`
        : reviews.length > 0
          ? `No automated failures were detected, but ${reviews.length} item(s) require manual verification before submission.`
          : 'Automated checks detected no failures for the inspected files; perform a manual console review prior to submission.',
    findingExplanations: assessment.findings
      .filter((f) => f.status === 'FAIL' || f.status === 'NEEDS_REVIEW')
      .map((f) => ({
        findingId: f.id,
        plainLanguageSummary: f.reason,
        whyItMatters: `Categorized under ${f.category} (${f.severity} severity) based on ${f.policyReference.title}.`,
        practicalNextSteps: [f.remediationGuidance],
      })),
    disclaimer: APPREADY_DISCLAIMER,
    fallbackReason: reason,
  };
}

function classifyError(err: unknown): {
  category: NonNullable<AiExplanationReport['errorCategory']>;
  retryable: boolean;
  safeMessage: string;
} {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined;

  if (lower.includes('timeout') || lower.includes('aborted')) {
    return { category: 'timeout', retryable: true, safeMessage: 'AI explanation request timed out.' };
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('rate_limit')) {
    return { category: 'rate_limited', retryable: true, safeMessage: 'Groq API rate limit reached.' };
  }
  if ((status && status >= 500) || lower.includes('econnreset') || lower.includes('fetch failed') || lower.includes('network')) {
    return { category: 'upstream_error', retryable: true, safeMessage: 'Groq service is temporarily unavailable.' };
  }
  if (status === 404 || lower.includes('model_not_found') || lower.includes('does not exist')) {
    return {
      category: 'invalid_response',
      retryable: false,
      safeMessage: 'Configured GROQ_MODEL is unavailable or unsupported on Groq.',
    };
  }
  if (status === 401 || status === 403 || lower.includes('invalid api key') || lower.includes('invalid_api_key')) {
    return {
      category: 'upstream_error',
      retryable: false,
      safeMessage: 'Groq API key was rejected. Verify GROQ_API_KEY on the server.',
    };
  }
  if (status === 400 || lower.includes('json_validate_failed') || lower.includes('structured output')) {
    return {
      category: 'invalid_response',
      retryable: false,
      safeMessage: 'Groq rejected the structured output request for this model.',
    };
  }
  return { category: 'upstream_error', retryable: false, safeMessage: 'AI explanation could not be generated.' };
}

function defaultInvoker(apiKey: string): GroqInvoker {
  return async (input: GroqInvokerInput): Promise<GroqInvokerResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Groq request timeout')), input.timeoutMs);
    try {
      const responseFormat = input.useStrictSchema
        ? {
            type: 'json_schema',
            json_schema: {
              name: 'appready_readiness_report',
              strict: true,
              schema: input.schema,
            },
          }
        : { type: 'json_object' };

      const res = await fetch(`${GROQ_API_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: input.model,
          temperature: 0.2,
          max_tokens: 1800,
          messages: [
            { role: 'system', content: input.systemInstruction },
            { role: 'user', content: input.prompt },
          ],
          response_format: responseFormat,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        const providerMsg =
          errBody && typeof errBody === 'object' && 'error' in errBody && typeof (errBody as { error?: { message?: unknown } }).error?.message === 'string'
            ? String((errBody as { error: { message: string } }).error.message)
            : `HTTP ${res.status}`;
        const err = Object.assign(new Error(`Groq API error (${res.status}): ${providerMsg}`), {
          status: res.status,
        });
        throw err;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          total_tokens?: number;
        };
      };

      const content = data.choices?.[0]?.message?.content ?? undefined;
      const usage =
        data.usage && typeof data.usage.total_tokens === 'number'
          ? {
              promptTokens: Number(data.usage.prompt_tokens || 0),
              completionTokens: Number(data.usage.completion_tokens || 0),
              totalTokens: Number(data.usage.total_tokens || 0),
            }
          : undefined;

      return { content, usage };
    } finally {
      clearTimeout(timer);
    }
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced) return fenced[1].trim();
  return trimmed;
}

const OUTPUT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    executiveSummary: { type: 'string' },
    uncertaintyNote: { type: 'string' },
    priorityActions: {
      type: 'array',
      items: { type: 'string' },
    },
    platformAdvice: { type: 'string' },
    conclusion: { type: 'string' },
    findingExplanations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          findingId: { type: 'string' },
          plainLanguageSummary: { type: 'string' },
          whyItMatters: { type: 'string' },
          practicalNextSteps: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['findingId', 'plainLanguageSummary', 'whyItMatters', 'practicalNextSteps'],
        additionalProperties: false,
      },
    },
  },
  required: [
    'executiveSummary',
    'uncertaintyNote',
    'priorityActions',
    'platformAdvice',
    'conclusion',
    'findingExplanations',
  ],
  additionalProperties: false,
};

const SYSTEM_INSTRUCTION = [
  'You are a careful mobile app readiness advisor explaining existing deterministic rule-engine results for Google Play and Apple App Store submissions.',
  'STRICT RULES:',
  '1. Never change, override, or question a finding status (PASS, FAIL, NEEDS_REVIEW, NOT_APPLICABLE) or severity.',
  '2. Never invent findings, official Google Play or Apple policy IDs, policy numbers, quotes, or effective dates.',
  '3. Never mark missing evidence as compliant or claim the app is guaranteed to be approved.',
  '4. Never fabricate file paths or evidence not present in the input JSON.',
  '5. Clearly explain uncertainty whenever evidence is missing or marked NEEDS_REVIEW.',
  '6. Provide concise, practical plain-English guidance, platform-specific submission preparation advice, and a clear conclusion strictly grounded in the input JSON.',
  '7. Return ONLY valid JSON matching the required schema with keys: executiveSummary, uncertaintyNote, priorityActions, platformAdvice, conclusion, findingExplanations.',
].join('\n');

export async function generateAiExplanation(
  assessment: AssessmentRecord,
  focusOrOptions: 'all' | 'action_required' | GenerateExplanationOptions = 'all',
): Promise<AiExplanationReport> {
  const options: GenerateExplanationOptions =
    typeof focusOrOptions === 'string' ? { focus: focusOrOptions } : focusOrOptions;

  const focus = options.focus ?? 'all';
  const timeoutMs = options.timeoutMs ?? 20000;
  const maxRetries = options.maxRetries ?? 2;
  const retryBaseMs = options.retryBaseMs ?? 300;

  const config = getConfig();
  const model = config.groqModel || DEFAULT_GROQ_MODEL;

  if (!config.groqEnabled && !options.invoker) {
    return buildDeterministicFallback(
      assessment,
      'disabled',
      'AI explanations are disabled via server configuration. Showing deterministic rule-engine report.',
    );
  }

  const apiKey = config.groqApiKey;
  if (!apiKey && !options.invoker) {
    return buildDeterministicFallback(
      assessment,
      'missing_key',
      'GROQ_API_KEY is not configured on the server. Showing deterministic rule-engine report.',
    );
  }

  if (assessment.findings.length === 0) {
    return buildDeterministicFallback(
      assessment,
      'invalid_response',
      'No deterministic findings are available yet to explain. Showing basic evidence summary.',
    );
  }

  const cacheKey = buildCacheKey(assessment, focus, model);
  if (!options.bypassCache && !options.invoker) {
    const cached = explanationCache.get(cacheKey);
    if (cached) {
      return { ...cached, cacheHit: true };
    }
  }

  const targetFindings =
    focus === 'action_required'
      ? assessment.findings.filter((f) => f.status === 'FAIL' || f.status === 'NEEDS_REVIEW')
      : assessment.findings;

  if (targetFindings.length === 0) {
    return buildDeterministicFallback(
      assessment,
      undefined,
      'No action-required findings matched the requested focus. Showing deterministic summary.',
    );
  }

  const compactContext = {
    applicationName: assessment.applicationName,
    targetPlatform: assessment.targetPlatform,
    detectedFramework: assessment.detectedFramework,
    ruleEngineVersion: assessment.ruleEngineVersion,
    riskLevel: assessment.riskSummary?.level,
    counts: assessment.riskSummary?.counts,
    missingInformation: assessment.missingInformation,
    findings: targetFindings.slice(0, 40).map((f) => ({
      findingId: f.id,
      ruleId: f.ruleId,
      title: f.title,
      platform: f.platform,
      findingKind: f.findingKind,
      status: f.status,
      severity: f.severity,
      reason: f.reason,
      policyTitle: f.policyReference.title,
      remediationHint: f.remediationGuidance,
      evidenceLocations: f.evidenceLocations.map((e) =>
        e.filePath ? `${e.filePath}${e.lineNumber ? `:${e.lineNumber}` : ''} (${e.label})` : e.label,
      ),
    })),
  };

  const invoke = options.invoker ?? defaultInvoker(apiKey);
  const prompt = `Explain these deterministic AppReady AI compliance findings as strict JSON:\n${JSON.stringify(compactContext)}`;
  const useStrictSchema = supportsStrictJsonSchema(model);

  let lastErrorCategory: NonNullable<AiExplanationReport['errorCategory']> = 'upstream_error';
  let lastSafeMessage = 'Groq explanation unavailable.';

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await invoke({
        model,
        systemInstruction: SYSTEM_INSTRUCTION,
        prompt,
        schema: OUTPUT_JSON_SCHEMA,
        timeoutMs,
        useStrictSchema,
      });

      const rawText = response.content ? extractJsonObject(response.content) : '';
      if (!rawText) {
        logger.warn('groq.empty_response', { assessmentId: assessment.id, model, promptVersion: PROMPT_VERSION });
        return buildDeterministicFallback(
          assessment,
          'invalid_response',
          'Groq returned an empty response; showing deterministic summary.',
        );
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        logger.warn('groq.malformed_json', { assessmentId: assessment.id, model, promptVersion: PROMPT_VERSION });
        if (attempt < maxRetries) {
          lastErrorCategory = 'parse_error';
          lastSafeMessage = 'Groq response was not valid JSON.';
          await sleep(retryBaseMs * Math.pow(2, attempt));
          continue;
        }
        return buildDeterministicFallback(
          assessment,
          'parse_error',
          'Groq response was not valid JSON; showing deterministic summary.',
        );
      }

      const validated = aiExplanationOutputSchema.safeParse(parsedJson);
      if (!validated.success) {
        logger.warn('groq.schema_mismatch', {
          assessmentId: assessment.id,
          model,
          promptVersion: PROMPT_VERSION,
          issueCount: validated.error.issues.length,
        });
        return buildDeterministicFallback(
          assessment,
          'invalid_response',
          'Groq response did not match the expected report schema; showing deterministic summary.',
        );
      }

      // Strictly discard any finding IDs that do not exist in this deterministic assessment
      const validFindingIds = new Set(assessment.findings.map((f) => f.id));
      const matchedExplanations = validated.data.findingExplanations
        .filter((item) => validFindingIds.has(item.findingId))
        .map((item) => ({
          findingId: item.findingId,
          plainLanguageSummary: sanitizeText(item.plainLanguageSummary),
          whyItMatters: sanitizeText(item.whyItMatters),
          practicalNextSteps: item.practicalNextSteps.map(sanitizeText).filter(Boolean),
        }));

      if (validated.data.findingExplanations.length > 0 && matchedExplanations.length === 0) {
        logger.warn('groq.finding_id_mismatch', { assessmentId: assessment.id, model });
      }

      const report: AiExplanationReport = {
        source: 'groq',
        modelUsed: model,
        promptVersion: PROMPT_VERSION,
        cacheHit: false,
        usage: response.usage,
        generatedAt: new Date().toISOString(),
        executiveSummary: sanitizeText(validated.data.executiveSummary),
        uncertaintyNote: sanitizeText(validated.data.uncertaintyNote),
        priorityActions: validated.data.priorityActions.map(sanitizeText).filter(Boolean),
        platformAdvice: validated.data.platformAdvice ? sanitizeText(validated.data.platformAdvice) : undefined,
        conclusion: validated.data.conclusion ? sanitizeText(validated.data.conclusion) : undefined,
        findingExplanations: matchedExplanations,
        disclaimer: APPREADY_DISCLAIMER,
      };

      if (!options.invoker) {
        explanationCache.set(cacheKey, report);
      }
      logger.info('groq.explanation_succeeded', {
        assessmentId: assessment.id,
        model,
        promptVersion: PROMPT_VERSION,
        strictSchema: useStrictSchema,
        attempt: attempt + 1,
        matchedExplanations: matchedExplanations.length,
        totalTokens: response.usage?.totalTokens ?? 0,
      });
      return report;
    } catch (err) {
      const classified = classifyError(err);
      lastErrorCategory = classified.category;
      lastSafeMessage = classified.safeMessage;
      logger.warn('groq.explanation_attempt_failed', {
        assessmentId: assessment.id,
        model,
        attempt: attempt + 1,
        maxRetries: maxRetries + 1,
        errorCategory: classified.category,
        retryable: classified.retryable,
      });
      if (!classified.retryable || attempt >= maxRetries) break;
      await sleep(retryBaseMs * Math.pow(2, attempt));
    }
  }

  return buildDeterministicFallback(
    assessment,
    lastErrorCategory,
    `${lastSafeMessage} Showing deterministic explanations.`,
  );
}
