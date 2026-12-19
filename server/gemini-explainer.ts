import { GoogleGenAI } from '@google/genai';
import { APPREADY_DISCLAIMER } from '../shared/policies.ts';
import type { AiExplanationReport, AssessmentRecord } from '../shared/types.ts';
import { aiExplanationOutputSchema } from '../shared/validation.ts';

function buildDeterministicFallback(assessment: AssessmentRecord, reason?: string): AiExplanationReport {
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

export async function generateAiExplanation(
  assessment: AssessmentRecord,
  focus: 'all' | 'action_required' = 'all',
): Promise<AiExplanationReport> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return buildDeterministicFallback(
      assessment,
      'Gemini API key is not configured on the server. Showing deterministic rule-engine explanations.',
    );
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

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction: [
        'You are a careful mobile app readiness advisor explaining existing deterministic rule-engine results.',
        'STRICT RULES:',
        '1. Never change, override, or question a finding status or severity.',
        '2. Never invent official Google Play or Apple policy IDs, policy numbers, quotes, or effective dates.',
        '3. Never claim or imply the app is guaranteed to be approved.',
        '4. Never fabricate file paths or evidence not present in the input JSON.',
        '5. Clearly explain uncertainty when evidence is missing or marked NEEDS_REVIEW.',
        '6. Return concise, practical plain-English guidance matching the required JSON schema.',
      ].join('\n'),
      input: `Explain these deterministic AppReady AI compliance findings:\n${JSON.stringify(compactContext)}`,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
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
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return buildDeterministicFallback(assessment, 'Gemini returned an empty response; showing deterministic summary.');
    }

    const parsedJson: unknown = JSON.parse(rawText);
    const validated = aiExplanationOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      return buildDeterministicFallback(
        assessment,
        'Gemini response did not match the expected schema; showing deterministic summary.',
      );
    }

    // Keep only finding IDs that actually belong to this assessment
    const validFindingIds = new Set(assessment.findings.map((f) => f.id));
    return {
      source: 'gemini',
      modelUsed: 'gemini-helium',
      generatedAt: new Date().toISOString(),
      executiveSummary: validated.data.executiveSummary,
      uncertaintyNote: validated.data.uncertaintyNote,
      priorityActions: validated.data.priorityActions,
      findingExplanations: validated.data.findingExplanations.filter((item) =>
        validFindingIds.has(item.findingId),
      ),
      disclaimer: APPREADY_DISCLAIMER,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected Gemini API error';
    return buildDeterministicFallback(
      assessment,
      `Gemini explanation unavailable (${msg.slice(0, 120)}). Showing deterministic explanations.`,
    );
  }
}
