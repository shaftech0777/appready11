import crypto from 'node:crypto';
import type {
  AssessmentRecord,
  JobStatus,
  QuestionnaireAnswers,
} from '../shared/types.ts';
import { runSourceAnalysis } from './analyzers/cross-platform-analyzer.ts';
import { generateAiExplanation } from './gemini-explainer.ts';
import {
  calculateRiskSummary,
  evaluateComplianceRules,
  RULE_ENGINE_VERSION,
} from './rule-engine.ts';
import { getStore, saveStore } from './store.ts';

function appendStep(assessment: AssessmentRecord, status: JobStatus, label: string, detail?: string) {
  assessment.jobStatus = status;
  assessment.jobSteps.push({
    status,
    label,
    timestamp: new Date().toISOString(),
    detail,
  });
  saveStore();
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface CreateAssessmentOptions {
  applicationId: string;
  submissionId?: string | null;
  includeAiExplanation?: boolean;
}

/**
 * Lightweight background job processor abstraction.
 * Keeps HTTP POST /assessments non-blocking while recording every explicit job state.
 * Can be replaced with a distributed queue (BullMQ / Supabase Queue) in production.
 */
export function enqueueAssessmentJob(options: CreateAssessmentOptions): AssessmentRecord {
  const store = getStore();
  const app = store.applications.find((a) => a.id === options.applicationId);
  if (!app) {
    throw new Error('Application not found.');
  }

  const latestQuestionnaire = [...store.questionnaireSubmissions]
    .filter((q) => q.applicationId === app.id)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];

  const submission = options.submissionId
    ? store.repositorySubmissions.find(
        (s) => s.id === options.submissionId && s.applicationId === app.id,
      )
    : [...store.repositorySubmissions]
        .filter((s) => s.applicationId === app.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  const id = `asm-${crypto.randomBytes(5).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const assessment: AssessmentRecord = {
    id,
    applicationId: app.id,
    applicationName: app.name,
    targetPlatform: app.targetPlatform,
    submissionId: submission?.id ?? null,
    submissionLabel: submission?.label ?? 'Questionnaire only (no source uploaded)',
    detectedFramework: submission?.platformDetection.detectedFramework ?? 'unknown',
    questionnaireSubmissionId: latestQuestionnaire?.id ?? null,
    ruleEngineVersion: RULE_ENGINE_VERSION,
    jobStatus: 'PENDING',
    jobSteps: [{ status: 'PENDING', label: 'Submission received', timestamp: createdAt }],
    isDemoSample: app.isDemoSample || submission?.sourceType === 'sample_project',
    evidence: [],
    findings: [],
    missingInformation: [],
    riskSummary: null,
    aiExplanation: null,
    createdAt,
  };

  store.assessments.unshift(assessment);
  saveStore();

  // Execute pipeline asynchronously so POST returns 202 Accepted immediately
  void runPipeline(assessment.id, latestQuestionnaire?.answers ?? {}, options.includeAiExplanation === true);

  return assessment;
}

async function runPipeline(
  assessmentId: string,
  answers: QuestionnaireAnswers,
  includeAiExplanation: boolean,
): Promise<void> {
  const store = getStore();
  const assessment = store.assessments.find((a) => a.id === assessmentId);
  if (!assessment) return;

  try {
    await delay(180);
    appendStep(assessment, 'VALIDATING', 'Validating application profile, answers, and submission metadata');

    const submission = assessment.submissionId
      ? store.repositorySubmissions.find((s) => s.id === assessment.submissionId)
      : undefined;

    await delay(180);
    appendStep(assessment, 'QUEUED', 'Queued for static source inspection and deterministic evaluation');

    await delay(260);
    appendStep(
      assessment,
      'ANALYZING',
      submission
        ? `Inspecting ${submission.extractedFiles.length} source/configuration file(s)`
        : 'No source archive attached — recording missing file evidence',
    );

    const evidence = submission
      ? runSourceAnalysis(
          assessment.applicationId,
          submission.id,
          assessment.targetPlatform,
          submission.extractedFiles,
        )
      : [
          {
            id: `ev-miss-${crypto.randomBytes(4).toString('hex')}`,
            applicationId: assessment.applicationId,
            submissionId: 'none',
            platform: 'cross_platform' as const,
            category: 'missing_file' as const,
            key: 'no_source_archive',
            value: 'No source-code archive or GitHub repository submitted',
            sourceType: 'missing_information' as const,
            confidence: 'HIGH' as const,
            context: 'Static manifest and dependency rules require manual review until source code is uploaded.',
            collectedAt: new Date().toISOString(),
          },
        ];

    // Also record missing platform files if platform is android/ios/both without source
    if (!submission) {
      if (assessment.targetPlatform === 'android' || assessment.targetPlatform === 'both') {
        evidence.push({
          id: `ev-miss-and-${crypto.randomBytes(3).toString('hex')}`,
          applicationId: assessment.applicationId,
          submissionId: 'none',
          platform: 'android',
          category: 'missing_file',
          key: 'android_manifest_missing',
          value: 'AndroidManifest.xml not available (no source uploaded)',
          sourceType: 'missing_information',
          confidence: 'HIGH',
          collectedAt: new Date().toISOString(),
        });
      }
      if (assessment.targetPlatform === 'ios' || assessment.targetPlatform === 'both') {
        evidence.push({
          id: `ev-miss-ios-${crypto.randomBytes(3).toString('hex')}`,
          applicationId: assessment.applicationId,
          submissionId: 'none',
          platform: 'ios',
          category: 'missing_file',
          key: 'ios_info_plist_missing',
          value: 'Info.plist not available (no source uploaded)',
          sourceType: 'missing_information',
          confidence: 'HIGH',
          collectedAt: new Date().toISOString(),
        });
      }
    }

    assessment.evidence = evidence;
    assessment.missingInformation = evidence
      .filter((e) => e.sourceType === 'missing_information')
      .map((e) => e.value);

    await delay(260);
    appendStep(assessment, 'EVALUATING', 'Running deterministic TypeScript compliance rule engine');

    const findings = evaluateComplianceRules({
      applicationId: assessment.applicationId,
      targetPlatform: assessment.targetPlatform,
      answers,
      evidence,
      hasSourceCode: Boolean(submission),
    });

    assessment.findings = findings;
    assessment.riskSummary = calculateRiskSummary(findings, Boolean(submission));

    await delay(220);
    appendStep(
      assessment,
      'GENERATING_REPORT',
      includeAiExplanation
        ? 'Generating readiness report and optional Gemini explanation'
        : 'Generating structured readiness report',
    );

    if (includeAiExplanation) {
      assessment.aiExplanation = await generateAiExplanation(assessment, 'all');
    }

    const completedAt = new Date().toISOString();
    assessment.completedAt = completedAt;
    appendStep(assessment, 'COMPLETED', 'Assessment completed and persisted to workspace');

    const app = store.applications.find((a) => a.id === assessment.applicationId);
    if (app) {
      app.latestRiskLevel = assessment.riskSummary.level;
      app.latestAssessmentId = assessment.id;
      app.updatedAt = completedAt;
    }
    saveStore();
  } catch (err) {
    assessment.errorMessage = err instanceof Error ? err.message : 'Unexpected analysis pipeline failure.';
    appendStep(assessment, 'FAILED', 'Assessment failed', assessment.errorMessage);
  }
}
