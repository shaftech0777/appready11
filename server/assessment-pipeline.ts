import crypto from 'node:crypto';
import type {
  AssessmentJobRecord,
  AssessmentRecord,
  JobStatus,
  QuestionnaireAnswers,
} from '../shared/types.ts';
import { runSourceAnalysis } from './analyzers/cross-platform-analyzer.ts';
import { generateAiExplanation } from './gemini-explainer.ts';
import { logger } from './logger.ts';
import { getRepositories } from './repositories/index.ts';
import {
  calculateRiskSummary,
  evaluateComplianceRules,
  RULE_ENGINE_VERSION,
} from './rule-engine.ts';

const WORKER_ID = `worker-${crypto.randomBytes(3).toString('hex')}`;
const LEASE_SECONDS = 120;
const MAX_JOB_ATTEMPTS = 3;

let workerRunning = false;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let workerPausedReason: string | null = null;
let consecutiveClaimErrors = 0;
let workerBackoffUntilMs = 0;

function isFatalWorkerConfigError(message: string): boolean {
  return /invalid api key|rejected the api key|pgrst301|pgrst202|pgrst205|could not find the (function|table)|schema is not initialized|does not exist|missing environment variable/i.test(
    message,
  );
}

function buildIdempotencyKey(
  ownerId: string,
  applicationId: string,
  submissionId: string | null,
  questionnaireSubmissionId: string | null,
  includeAiExplanation: boolean,
): string {
  return crypto
    .createHash('sha256')
    .update(
      `${ownerId}:${applicationId}:${submissionId || 'none'}:${questionnaireSubmissionId || 'none'}:${includeAiExplanation ? 'ai' : 'det'}`,
    )
    .digest('hex')
    .slice(0, 32);
}

async function appendAssessmentStep(
  assessment: AssessmentRecord,
  jobId: string,
  status: JobStatus,
  label: string,
  detail?: string,
) {
  const repos = getRepositories();
  assessment.jobStatus = status;
  assessment.jobSteps.push({
    status,
    label,
    timestamp: new Date().toISOString(),
    detail,
  });
  await repos.assessments.update(assessment.id, {
    jobStatus: assessment.jobStatus,
    jobSteps: assessment.jobSteps,
  });
  await repos.jobs.updateStatus(jobId, status);
}

export interface CreateAssessmentOptions {
  ownerId: string;
  applicationId: string;
  submissionId?: string | null;
  includeAiExplanation?: boolean;
}

export interface EnqueueResult {
  assessment: AssessmentRecord;
  job: AssessmentJobRecord;
  deduplicated: boolean;
}

/**
 * Durable assessment job enqueue with idempotency deduplication.
 * Persists job & assessment rows before returning HTTP 202 Accepted.
 */
export async function enqueueAssessmentJob(
  options: CreateAssessmentOptions,
): Promise<EnqueueResult> {
  const repos = getRepositories();
  const app = await repos.applications.findById(options.applicationId);
  if (!app) {
    throw new Error('Application not found.');
  }

  const latestQuestionnaire = await repos.questionnaires.getLatestByApplication(app.id);
  const submission = options.submissionId
    ? await repos.repositories.findById(options.submissionId)
    : await repos.repositories.getLatestByApplication(app.id);

  if (options.submissionId && (!submission || submission.applicationId !== app.id)) {
    throw new Error('Repository submission not found for this application.');
  }

  const includeAi = options.includeAiExplanation === true;
  const idempotencyKey = buildIdempotencyKey(
    options.ownerId,
    app.id,
    submission?.id ?? null,
    latestQuestionnaire?.id ?? null,
    includeAi,
  );

  // Prevent duplicate active jobs for identical inputs
  const existingJob = await repos.jobs.findActiveByIdempotencyKey(idempotencyKey);
  if (existingJob) {
    const existingAssessment = await repos.assessments.findById(existingJob.assessmentId);
    if (existingAssessment) {
      logger.info('job.deduplicated', {
        jobId: existingJob.id,
        assessmentId: existingAssessment.id,
        applicationId: app.id,
      });
      return { assessment: existingAssessment, job: existingJob, deduplicated: true };
    }
  }

  const now = new Date().toISOString();
  const assessmentId = `asm-${crypto.randomBytes(5).toString('hex')}`;
  const jobId = `job-${crypto.randomBytes(5).toString('hex')}`;

  const assessment: AssessmentRecord = {
    id: assessmentId,
    applicationId: app.id,
    ownerId: options.ownerId,
    applicationName: app.name,
    targetPlatform: app.targetPlatform,
    submissionId: submission?.id ?? null,
    submissionLabel: submission?.label ?? 'Questionnaire only (no source uploaded)',
    detectedFramework: submission?.platformDetection.detectedFramework ?? 'unknown',
    questionnaireSubmissionId: latestQuestionnaire?.id ?? null,
    ruleEngineVersion: RULE_ENGINE_VERSION,
    policySnapshotVersion: '2026.1',
    jobStatus: 'PENDING',
    jobSteps: [{ status: 'PENDING', label: 'Submission received', timestamp: now }],
    isDemoSample: app.isDemoSample || submission?.sourceType === 'sample_project',
    evidence: [],
    findings: [],
    missingInformation: [],
    riskSummary: null,
    aiExplanation: null,
    createdAt: now,
  };

  await repos.assessments.create(assessment);

  const job = await repos.jobs.enqueue({
    id: jobId,
    assessmentId,
    applicationId: app.id,
    ownerId: options.ownerId,
    idempotencyKey,
    includeAiExplanation: includeAi,
    status: 'QUEUED',
    attempts: 0,
    maxAttempts: MAX_JOB_ATTEMPTS,
    lockedBy: null,
    lockedUntil: null,
    nextRunAt: now,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  });

  logger.info('job.enqueued', {
    jobId: job.id,
    assessmentId,
    applicationId: app.id,
    ownerId: options.ownerId,
    includeAi,
  });

  // Trigger worker loop without blocking the HTTP request
  setImmediate(() => void processNextJobOnce());

  return { assessment, job, deduplicated: false };
}

export async function processNextJobOnce(workerId = WORKER_ID): Promise<boolean> {
  if (workerRunning || workerPausedReason) return false;
  if (Date.now() < workerBackoffUntilMs) return false;
  workerRunning = true;
  try {
    const repos = getRepositories();
    const job = await repos.jobs.claimNext(workerId, LEASE_SECONDS);
    consecutiveClaimErrors = 0;
    workerBackoffUntilMs = 0;
    if (!job) return false;
    await executeClaimedJob(job);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isFatalWorkerConfigError(msg)) {
      workerPausedReason = msg;
      stopDurableJobWorker();
      logger.error('job.worker_paused_config_error', {
        message: msg,
        hint: 'Check SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY and migration 001_backend_stabilization.sql, or set DATABASE_MODE=demo.',
      });
      return false;
    }
    consecutiveClaimErrors += 1;
    const backoffMs = Math.min(60_000, 2000 * Math.pow(2, consecutiveClaimErrors - 1));
    workerBackoffUntilMs = Date.now() + backoffMs;
    logger.warn('job.claim_failed', {
      message: msg,
      consecutiveClaimErrors,
      nextRetryInMs: backoffMs,
    });
    return false;
  } finally {
    workerRunning = false;
  }
}

async function executeClaimedJob(job: AssessmentJobRecord): Promise<void> {
  const repos = getRepositories();
  const assessment = await repos.assessments.findById(job.assessmentId);
  if (!assessment) {
    await repos.jobs.updateStatus(job.id, 'FAILED', {
      lastError: 'Associated assessment record not found.',
      lockedBy: null,
      lockedUntil: null,
    });
    return;
  }

  try {
    await appendAssessmentStep(
      assessment,
      job.id,
      'VALIDATING',
      'Validating application profile, answers, and submission metadata',
    );

    const latestQ = await repos.questionnaires.getLatestByApplication(assessment.applicationId);
    const answers: QuestionnaireAnswers = latestQ?.answers ?? {};
    const submission = assessment.submissionId
      ? await repos.repositories.findById(assessment.submissionId)
      : null;

    await appendAssessmentStep(
      assessment,
      job.id,
      'QUEUED',
      'Queued for static source inspection and deterministic evaluation',
    );

    await appendAssessmentStep(
      assessment,
      job.id,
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

    await appendAssessmentStep(
      assessment,
      job.id,
      'EVALUATING',
      'Running deterministic TypeScript compliance rule engine',
    );

    const findings = evaluateComplianceRules({
      applicationId: assessment.applicationId,
      targetPlatform: assessment.targetPlatform,
      answers,
      evidence,
      hasSourceCode: Boolean(submission),
    });

    assessment.findings = findings;
    assessment.riskSummary = calculateRiskSummary(findings, Boolean(submission));

    await repos.assessments.update(assessment.id, {
      evidence: assessment.evidence,
      findings: assessment.findings,
      missingInformation: assessment.missingInformation,
      riskSummary: assessment.riskSummary,
    });

    if (job.includeAiExplanation) {
      await appendAssessmentStep(
        assessment,
        job.id,
        'GENERATING_EXPLANATIONS',
        'Generating plain-language explanations for deterministic findings',
      );
      assessment.aiExplanation = await generateAiExplanation(assessment, 'all');
      await repos.assessments.saveExplanation(assessment.id, assessment.aiExplanation);
    }

    await appendAssessmentStep(
      assessment,
      job.id,
      'GENERATING_REPORT',
      'Compiling readiness summary and evidence trace',
    );

    const completedAt = new Date().toISOString();
    assessment.completedAt = completedAt;
    await repos.assessments.update(assessment.id, { completedAt });
    await appendAssessmentStep(
      assessment,
      job.id,
      'COMPLETED',
      'Assessment completed and persisted',
    );

    await repos.jobs.updateStatus(job.id, 'COMPLETED', {
      lockedBy: null,
      lockedUntil: null,
      lastError: null,
    });

    await repos.applications.update(assessment.applicationId, {
      latestRiskLevel: assessment.riskSummary.level,
      latestAssessmentId: assessment.id,
      updatedAt: completedAt,
    });

    logger.info('job.completed', {
      jobId: job.id,
      assessmentId: assessment.id,
      riskLevel: assessment.riskSummary.level,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected analysis pipeline failure.';
    const shouldRetry = job.attempts < job.maxAttempts;
    if (shouldRetry) {
      const backoffMs = Math.min(30_000, 1500 * Math.pow(2, job.attempts - 1));
      const nextRunAt = new Date(Date.now() + backoffMs).toISOString();
      await repos.jobs.updateStatus(job.id, 'QUEUED', {
        lastError: msg,
        nextRunAt,
        lockedBy: null,
        lockedUntil: null,
      });
      logger.warn('job.retry_scheduled', {
        jobId: job.id,
        assessmentId: assessment.id,
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
        nextRunAt,
      });
    } else {
      assessment.errorMessage = msg;
      await repos.assessments.update(assessment.id, { errorMessage: msg });
      await appendAssessmentStep(assessment, job.id, 'FAILED', 'Assessment failed', msg);
      await repos.jobs.updateStatus(job.id, 'FAILED', {
        lastError: msg,
        lockedBy: null,
        lockedUntil: null,
      });
      logger.error('job.failed', {
        jobId: job.id,
        assessmentId: assessment.id,
        attempts: job.attempts,
      });
    }
  }
}

/**
 * Releases expired worker locks on boot and resumes any pending jobs cleanly.
 */
export async function startDurableJobWorker(pollIntervalMs = 2000): Promise<void> {
  if (pollTimer) return;
  workerPausedReason = null;
  consecutiveClaimErrors = 0;
  workerBackoffUntilMs = 0;

  try {
    const repos = getRepositories();
    const readiness = await repos.checkReadiness();
    if (!readiness.ok && isFatalWorkerConfigError(readiness.detail)) {
      workerPausedReason = readiness.detail;
      logger.error('job.worker_not_started_config_error', {
        databaseMode: repos.mode,
        detail: readiness.detail,
      });
      return;
    }

    const released = await repos.jobs.releaseExpiredLocks();
    if (released > 0) {
      logger.info('job.recovered_locks', { count: released });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isFatalWorkerConfigError(msg)) {
      workerPausedReason = msg;
      logger.error('job.worker_not_started_config_error', { message: msg });
      return;
    }
    logger.warn('job.recovery_check_failed', { message: msg });
  }

  pollTimer = setInterval(() => {
    void processNextJobOnce();
  }, pollIntervalMs);
  pollTimer.unref?.();
}

export function stopDurableJobWorker(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export function resetWorkerStateForTests(): void {
  stopDurableJobWorker();
  workerRunning = false;
  workerPausedReason = null;
  consecutiveClaimErrors = 0;
  workerBackoffUntilMs = 0;
}

export function getWorkerStatus(): { paused: boolean; reason: string | null } {
  return { paused: Boolean(workerPausedReason), reason: workerPausedReason };
}
