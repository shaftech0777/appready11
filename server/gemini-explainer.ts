import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { APPREADY_DISCLAIMER } from '../shared/policies.ts';
import type { AiExplanationReport, AssessmentRecord } from '../shared/types.ts';
import { aiExplanationOutputSchema } from '../shared/validation.ts';
import { getConfig } from './config.ts';
import { logger } from './logger.ts';

export const PROMPT_VERSION = '2026.1.0';

export interface GeminiInvokerInput {
  model: string;
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
  timeoutMs: number;
}

export type GeminiInvoker = (input: GeminiInvokerInput) => Promise<string | undefined>;

export interface GenerateExplanationOptions {
  focus?: 'all' | 'action_required';
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseMs?: number;
  bypassCache?: boolean;
  /** Injectable test hook to avoid calling paid APIs during automated tests */
  invoker?: GeminiInvoker;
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
      }),
    )
    .digest('hex')
    .slice(0, 24);
  return `${assessment.id}:${hash}`;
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
  const status = typeof err === 'object' && err !== null && 'status' in err
    ? Number((err as { status?: unknown }).status)
    : undefined;

  if (lower.includes('timeout') || lower.includes('aborted')) {
    return { category: 'timeout', retryable: true, safeMessage: 'Explanation request timed out.' };
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('rate limit')) {
    return { category: 'rate_limited', retryable: true, safeMessage: 'AI provider rate limit reached.' };
  }
  if ((status && status >= 500) || lower.includes('econnreset') || lower.includes('network') || lower.includes('503')) {
    return { category: 'upstream_error', retryable: true, safeMessage: 'AI service is temporarily unavailable.' };
  }
  if (status === 404 || lower.includes('not_found') || lower.includes('model not found')) {
    return {
      category: 'invalid_response',
      retryable: false,
      safeMessage: 'Configured AI model is unavailable or unsupported for this API endpoint.',
    };
  }
  if (status === 400 || status === 401 || status === 403 || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return { category: 'upstream_error', retryable: false, safeMessage: 'AI service credentials rejected or invalid request.' };
  }
  return { category: 'upstream_error', retryable: false, safeMessage: 'AI explanation could not be generated.' };
}

function defaultInvoker(apiKey: string): GeminiInvoker {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  return async (input: GeminiInvokerInput) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Gemini request timeout')), input.timeoutMs);
    try {
      const callPromise = ai.interactions.create({
        model: input.model,
        store: false,
        system_instruction: input.systemInstruction,
        input: input.prompt,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: input.schema,
        },
      });
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        controller.signal.addEventListener('abort', () =>
          reject(new Error('Gemini request timeout')),
        );
      });
      const interaction = await Promise.race([callPromise, timeoutPromise]);
      return interaction.output_text;
    } finally {
      clearTimeout(timer);
    }
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
      },
    },
  },
  required: ['executiveSummary', 'uncertaintyNote', 'priorityActions', 'findingExplanations'],
};

const SYSTEM_INSTRUCTION = [
  'You are a careful mobile app readiness advisor explaining existing deterministic rule-engine results.',
  'STRICT RULES:',
  '1. Never change, override, or question a finding status or severity.',
  '2. Never invent official Google Play or Apple policy IDs, policy numbers, quotes, or effective dates.',
  '3. Never claim or imply the app is guaranteed to be approved.',
  '4. Never fabricate file paths or evidence not present in the input JSON.',
  '5. Clearly explain uncertainty when evidence is missing or marked NEEDS_REVIEW.',
  '6. Return concise, practical plain-English guidance matching the required JSON schema.',
].join('\n');

export async function generateAiExplanation(
  assessment: AssessmentRecord,
  focusOrOptions: 'all' | 'action_required' | GenerateExplanationOptions = 'all',
): Promise<AiExplanationReport> {
  const options: GenerateExplanationOptions =
    typeof focusOrOptions === 'string' ? { focus: focusOrOptions } : focusOrOptions;

  const focus = options.focus ?? 'all';
  const timeoutMs = options.timeoutMs ?? 15000;
  const maxRetries = options.maxRetries ?? 2;
  const retryBaseMs = options.retryBaseMs ?? 250;

  const config = getConfig();
  const model = config.geminiModel || 'gemini-helium';

  if (!config.geminiEnabled && !options.invoker) {
    return buildDeterministicFallback(
      assessment,
      'disabled',
      'AI explanations are disabled via server configuration. Showing deterministic rule-engine explanations.',
    );
  }

  const apiKey = config.geminiApiKey;
  if (!apiKey && !options.invoker) {
    return buildDeterministicFallback(
      assessment,
      'missing_key',
      'Gemini API key is not configured on the server. Showing deterministic rule-engine explanations.',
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

  const compactContext = {
    applicationName: assessment.applicationName,
    targetPlatform: assessment.targetPlatform,
    detectedFramework: assessment.detectedFramework,
    riskLevel: assessment.riskSummary?.level,
    counts: assessment.riskSummary?.counts,
    missingInformation: assessment.missingInformation,
    findings: targetFindings.map((f) => ({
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
  const prompt = `Explain these deterministic AppReady AI compliance findings:\n${JSON.stringify(compactContext)}`;

  let lastErrorCategory: NonNullable<AiExplanationReport['errorCategory']> = 'upstream_error';
  let lastSafeMessage = 'Gemini explanation unavailable.';

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const rawText = (
        await invoke({
          model,
          systemInstruction: SYSTEM_INSTRUCTION,
          prompt,
          schema: OUTPUT_JSON_SCHEMA,
          timeoutMs,
        })
      )?.trim();

      if (!rawText) {
        logger.warn('gemini.empty_response', { assessmentId: assessment.id, model, promptVersion: PROMPT_VERSION });
        return buildDeterministicFallback(
          assessment,
          'invalid_response',
          'AI provider returned an empty response; showing deterministic summary.',
        );
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        logger.warn('gemini.malformed_json', { assessmentId: assessment.id, model, promptVersion: PROMPT_VERSION });
        return buildDeterministicFallback(
          assessment,
          'parse_error',
          'AI response was not valid JSON; showing deterministic summary.',
        );
      }

      const validated = aiExplanationOutputSchema.safeParse(parsedJson);
      if (!validated.success) {
        logger.warn('gemini.schema_mismatch', { assessmentId: assessment.id, model, promptVersion: PROMPT_VERSION });
        return buildDeterministicFallback(
          assessment,
          'invalid_response',
          'AI response did not match the expected schema; showing deterministic summary.',
        );
      }

      // Strictly discard any finding IDs that do not exist in this deterministic assessment
      const validFindingIds = new Set(assessment.findings.map((f) => f.id));
      const matchedExplanations = validated.data.findingExplanations.filter((item) =>
        validFindingIds.has(item.findingId),
      );
      if (validated.data.findingExplanations.length > 0 && matchedExplanations.length === 0) {
        logger.warn('gemini.finding_id_mismatch', { assessmentId: assessment.id, model });
      }

      const report: AiExplanationReport = {
        source: 'gemini',
        modelUsed: model,
        promptVersion: PROMPT_VERSION,
        cacheHit: false,
        generatedAt: new Date().toISOString(),
        executiveSummary: validated.data.executiveSummary,
        uncertaintyNote: validated.data.uncertaintyNote,
        priorityActions: validated.data.priorityActions,
        findingExplanations: matchedExplanations,
        disclaimer: APPREADY_DISCLAIMER,
      };

      if (!options.invoker) {
        explanationCache.set(cacheKey, report);
      }
      logger.info('gemini.explanation_succeeded', {
        assessmentId: assessment.id,
        model,
        promptVersion: PROMPT_VERSION,
        attempt: attempt + 1,
        matchedExplanations: matchedExplanations.length,
      });
      return report;
    } catch (err) {
      const classified = classifyError(err);
      lastErrorCategory = classified.category;
      lastSafeMessage = classified.safeMessage;
      logger.warn('gemini.explanation_attempt_failed', {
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
