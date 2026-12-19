import { OFFICIAL_POLICY_REFERENCES } from '../../shared/policies.ts';
import type {
  AiExplanationReport,
  ApplicationRecord,
  AssessmentJobRecord,
  AssessmentRecord,
  JobStatus,
  QuestionnaireSubmission,
  RepositorySubmission,
  TargetPlatform,
  UserProfile,
} from '../../shared/types.ts';
import { DependencyUnavailableError } from '../errors.ts';
import { logger } from '../logger.ts';
import { getSupabaseAdminClient } from './supabase-client.ts';
import type {
  PaginatedResult,
  PaginationParams,
  ReportMetadataRecord,
  RepositoryBundle,
  StoredRepositorySubmission,
} from './interfaces.ts';

let rpcClaimMissingWarned = false;

function isMissingRpcError(err: { code?: string; message: string }): boolean {
  return (
    err.code === 'PGRST202' ||
    /could not find the function .*claim_next_assessment_job/i.test(err.message)
  );
}

function isMissingSchemaError(err: { code?: string; message: string }): boolean {
  return (
    err.code === 'PGRST205' ||
    err.code === 'PGRST204' ||
    err.code === '42P01' ||
    err.code === '42703' ||
    /could not find the table|could not find the .* column|relation .* does not exist|column .* does not exist|schema cache/i.test(
      err.message,
    )
  );
}

function isAuthError(err: { code?: string; message: string }): boolean {
  return /invalid api key|jwt|unauthorized|401|403/i.test(err.message);
}

function isInvalidUuidError(err: { code?: string; message: string }): boolean {
  return err.code === '22P02' || /invalid input syntax for type uuid/i.test(err.message);
}

function sanitizeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function toDatabaseError(
  context: string,
  err: { code?: string; message: string },
): Error {
  if (isMissingSchemaError(err)) {
    return new DependencyUnavailableError(
      `Supabase schema is not initialized (${err.message}). Run docs/supabase-complete-setup.sql (or docs/supabase-schema.sql followed by docs/migrations/001_backend_stabilization.sql) in the Supabase SQL Editor.`,
    );
  }
  return new Error(`Database error ${context}: ${err.message}`);
}

function mapAppRow(row: Record<string, unknown>): ApplicationRecord {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    name: String(row.name),
    bundleId: row.bundle_id ? String(row.bundle_id) : undefined,
    description: String(row.description),
    category: String(row.category),
    targetPlatform: String(row.target_platform) as TargetPlatform,
    isDemoSample: Boolean(row.is_demo_sample),
    latestRiskLevel: row.latest_risk_level
      ? (String(row.latest_risk_level) as ApplicationRecord['latestRiskLevel'])
      : undefined,
    latestAssessmentId: row.latest_assessment_id ? String(row.latest_assessment_id) : undefined,
    questionnaireCompletedAt: row.questionnaire_completed_at
      ? String(row.questionnaire_completed_at)
      : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapRepoRow(row: Record<string, unknown>): StoredRepositorySubmission {
  const detection = {
    detectedFramework: String(row.detected_framework || 'unknown') as RepositorySubmission['platformDetection']['detectedFramework'],
    detectedPlatforms: Array.isArray(row.detected_platforms)
      ? (row.detected_platforms as Array<'android' | 'ios'>)
      : [],
    confidence: String(row.detection_confidence || 'LOW') as RepositorySubmission['platformDetection']['confidence'],
    signals: Array.isArray(row.detection_signals) ? (row.detection_signals as string[]) : [],
    summary: String(row.detection_summary || ''),
    userOverridePlatform: row.user_override_platform
      ? (String(row.user_override_platform) as TargetPlatform)
      : undefined,
  };
  return {
    id: String(row.id),
    applicationId: String(row.application_id),
    ownerId: row.owner_id ? String(row.owner_id) : undefined,
    sourceType: String(row.source_type) as RepositorySubmission['sourceType'],
    label: String(row.label),
    originalFileName: row.original_file_name ? String(row.original_file_name) : undefined,
    archiveSizeBytes: typeof row.archive_size_bytes === 'number' ? row.archive_size_bytes : undefined,
    storagePath: row.storage_path ? String(row.storage_path) : undefined,
    githubUrl: row.github_url ? String(row.github_url) : undefined,
    defaultBranch: row.default_branch ? String(row.default_branch) : undefined,
    commitSha: row.commit_sha ? String(row.commit_sha) : undefined,
    fileCount: Number(row.file_count || 0),
    inspectedFileCount: Number(row.inspected_file_count || 0),
    skippedFileCount: Number(row.skipped_file_count || 0),
    inventory: Array.isArray(row.inventory_json) ? (row.inventory_json as RepositorySubmission['inventory']) : [],
    platformDetection: detection,
    warnings: Array.isArray(row.warnings_json) ? (row.warnings_json as string[]) : [],
    extractedFiles: Array.isArray(row.extracted_files_json)
      ? (row.extracted_files_json as StoredRepositorySubmission['extractedFiles'])
      : [],
    createdAt: String(row.created_at),
  };
}

function mapAssessmentRow(row: Record<string, unknown>): AssessmentRecord {
  return {
    id: String(row.id),
    applicationId: String(row.application_id),
    ownerId: row.owner_id ? String(row.owner_id) : undefined,
    applicationName: String(row.application_name || ''),
    targetPlatform: String(row.target_platform || 'both') as TargetPlatform,
    submissionId: row.submission_id ? String(row.submission_id) : null,
    submissionLabel: String(row.submission_label || ''),
    detectedFramework: String(row.detected_framework || 'unknown') as AssessmentRecord['detectedFramework'],
    questionnaireSubmissionId: row.questionnaire_answer_id ? String(row.questionnaire_answer_id) : null,
    ruleEngineVersion: String(row.rule_engine_version),
    policySnapshotVersion: row.policy_snapshot_version ? String(row.policy_snapshot_version) : undefined,
    jobStatus: String(row.job_status || 'PENDING') as JobStatus,
    jobSteps: Array.isArray(row.job_steps_json) ? (row.job_steps_json as AssessmentRecord['jobSteps']) : [],
    errorMessage: row.error_message ? String(row.error_message) : undefined,
    isDemoSample: Boolean(row.is_demo_sample),
    evidence: Array.isArray(row.evidence_json) ? (row.evidence_json as AssessmentRecord['evidence']) : [],
    findings: Array.isArray(row.findings_json) ? (row.findings_json as AssessmentRecord['findings']) : [],
    missingInformation: Array.isArray(row.missing_information) ? (row.missing_information as string[]) : [],
    riskSummary: (row.risk_summary_json as AssessmentRecord['riskSummary']) ?? null,
    aiExplanation: (row.ai_explanation_json as AiExplanationReport) ?? null,
    createdAt: String(row.created_at),
    completedAt: row.completed_at ? String(row.completed_at) : undefined,
  };
}

function mapJobRow(row: Record<string, unknown>): AssessmentJobRecord {
  return {
    id: String(row.id),
    assessmentId: String(row.assessment_id),
    applicationId: String(row.application_id),
    ownerId: String(row.owner_id),
    idempotencyKey: String(row.idempotency_key),
    includeAiExplanation: Boolean(row.include_ai_explanation),
    status: String(row.status) as JobStatus,
    attempts: Number(row.attempts || 0),
    maxAttempts: Number(row.max_attempts || 3),
    lockedBy: row.locked_by ? String(row.locked_by) : null,
    lockedUntil: row.locked_until ? String(row.locked_until) : null,
    nextRunAt: String(row.next_run_at),
    lastError: row.last_error ? String(row.last_error) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function createSupabaseRepositories(): RepositoryBundle {
  return {
    mode: 'supabase',
    users: {
      async getProfile(userId: string): Promise<UserProfile | null> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('profiles')
          .select('id, email, display_name, role, created_at')
          .eq('id', userId)
          .maybeSingle();
        if (error) throw toDatabaseError('loading profile', error);
        if (!data) return null;
        return {
          id: String(data.id),
          email: String(data.email),
          displayName: String(data.display_name),
          role: String(data.role) as UserProfile['role'],
          createdAt: String(data.created_at),
        };
      },
      async upsertProfile(profile): Promise<UserProfile> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('profiles')
          .upsert(
            {
              id: profile.id,
              email: profile.email,
              display_name: profile.displayName,
              role: profile.role === 'reviewer' ? 'reviewer' : 'developer',
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'id' },
          )
          .select('id, email, display_name, role, created_at')
          .single();
        if (error) throw toDatabaseError('saving profile', error);
        return {
          id: String(data.id),
          email: String(data.email),
          displayName: String(data.display_name),
          role: String(data.role) as UserProfile['role'],
          createdAt: String(data.created_at),
        };
      },
    },
    applications: {
      async listByOwner(ownerId: string, params?: PaginationParams): Promise<PaginatedResult<ApplicationRecord>> {
        const db = getSupabaseAdminClient();
        const page = params?.page ?? 1;
        const limit = params?.limit ?? 25;
        const from = (page - 1) * limit;
        const to = from + limit - 1;
        const col = params?.sort === 'name' ? 'name' : params?.sort === 'updatedAt' ? 'updated_at' : 'created_at';
        let query = db
          .from('applications')
          .select('*', { count: 'exact' })
          .eq('owner_id', ownerId)
          .order(col, { ascending: params?.order === 'asc' })
          .range(from, to);
        if (params?.search) {
          query = query.ilike('name', `%${sanitizeLikePattern(params.search)}%`);
        }
        const { data, error, count } = await query;
        if (error) throw toDatabaseError('listing applications', error);
        const total = count ?? 0;
        return {
          items: (data ?? []).map((row) => mapAppRow(row as Record<string, unknown>)),
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        };
      },
      async findById(id: string): Promise<ApplicationRecord | null> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db.from('applications').select('*').eq('id', id).maybeSingle();
        if (error) {
          if (isInvalidUuidError(error)) return null;
          throw toDatabaseError('loading application', error);
        }
        return data ? mapAppRow(data as Record<string, unknown>) : null;
      },
      async create(record: ApplicationRecord): Promise<ApplicationRecord> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('applications')
          .insert({
            id: record.id,
            owner_id: record.ownerId,
            name: record.name,
            bundle_id: record.bundleId ?? null,
            description: record.description,
            category: record.category,
            target_platform: record.targetPlatform,
            is_demo_sample: false,
            created_at: record.createdAt,
            updated_at: record.updatedAt,
          })
          .select('*')
          .single();
        if (error) throw toDatabaseError('creating application', error);
        return mapAppRow(data as Record<string, unknown>);
      },
      async update(id: string, patch: Partial<ApplicationRecord>): Promise<ApplicationRecord | null> {
        const db = getSupabaseAdminClient();
        const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (patch.name !== undefined) payload.name = patch.name;
        if (patch.bundleId !== undefined) payload.bundle_id = patch.bundleId || null;
        if (patch.description !== undefined) payload.description = patch.description;
        if (patch.category !== undefined) payload.category = patch.category;
        if (patch.targetPlatform !== undefined) payload.target_platform = patch.targetPlatform;
        if (patch.latestRiskLevel !== undefined) payload.latest_risk_level = patch.latestRiskLevel;
        if (patch.latestAssessmentId !== undefined) payload.latest_assessment_id = patch.latestAssessmentId;
        if (patch.questionnaireCompletedAt !== undefined) payload.questionnaire_completed_at = patch.questionnaireCompletedAt;
        const { data, error } = await db.from('applications').update(payload).eq('id', id).select('*').maybeSingle();
        if (error) {
          if (isInvalidUuidError(error)) return null;
          throw toDatabaseError('updating application', error);
        }
        return data ? mapAppRow(data as Record<string, unknown>) : null;
      },
      async delete(id: string): Promise<boolean> {
        const db = getSupabaseAdminClient();
        const { error, count } = await db.from('applications').delete({ count: 'exact' }).eq('id', id);
        if (error) {
          if (isInvalidUuidError(error)) return false;
          throw toDatabaseError('deleting application', error);
        }
        return (count ?? 0) > 0;
      },
    },
    questionnaires: {
      async listByApplication(applicationId: string): Promise<QuestionnaireSubmission[]> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('questionnaire_answers')
          .select('*')
          .eq('application_id', applicationId)
          .order('submitted_at', { ascending: false });
        if (error) {
          if (isInvalidUuidError(error)) return [];
          throw toDatabaseError('listing questionnaire answers', error);
        }
        return (data ?? []).map((r) => ({
          id: String(r.id),
          applicationId: String(r.application_id),
          ownerId: r.owner_id ? String(r.owner_id) : undefined,
          version: String(r.questionnaire_version),
          answers: r.answers_json as QuestionnaireSubmission['answers'],
          submittedAt: String(r.submitted_at),
        }));
      },
      async getLatestByApplication(applicationId: string): Promise<QuestionnaireSubmission | null> {
        const list = await this.listByApplication(applicationId);
        return list[0] ?? null;
      },
      async saveSubmission(submission: QuestionnaireSubmission): Promise<QuestionnaireSubmission> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('questionnaire_answers')
          .insert({
            id: submission.id,
            application_id: submission.applicationId,
            owner_id: submission.ownerId ?? null,
            questionnaire_version: submission.version,
            answers_json: submission.answers,
            submitted_at: submission.submittedAt,
          })
          .select('*')
          .single();
        if (error) throw toDatabaseError('saving questionnaire', error);
        return {
          id: String(data.id),
          applicationId: String(data.application_id),
          ownerId: data.owner_id ? String(data.owner_id) : undefined,
          version: String(data.questionnaire_version),
          answers: data.answers_json as QuestionnaireSubmission['answers'],
          submittedAt: String(data.submitted_at),
        };
      },
    },
    repositories: {
      async listByApplication(applicationId: string): Promise<RepositorySubmission[]> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('repository_submissions')
          .select('*')
          .eq('application_id', applicationId)
          .order('created_at', { ascending: false });
        if (error) {
          if (isInvalidUuidError(error)) return [];
          throw toDatabaseError('listing repositories', error);
        }
        return (data ?? []).map((row) => {
          const { extractedFiles: _omitted, ...pub } = mapRepoRow(row as Record<string, unknown>);
          return pub;
        });
      },
      async findById(id: string): Promise<StoredRepositorySubmission | null> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db.from('repository_submissions').select('*').eq('id', id).maybeSingle();
        if (error) {
          if (isInvalidUuidError(error)) return null;
          throw toDatabaseError('loading repository', error);
        }
        return data ? mapRepoRow(data as Record<string, unknown>) : null;
      },
      async getLatestByApplication(applicationId: string): Promise<StoredRepositorySubmission | null> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('repository_submissions')
          .select('*')
          .eq('application_id', applicationId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) {
          if (isInvalidUuidError(error)) return null;
          throw toDatabaseError('loading latest repository', error);
        }
        return data ? mapRepoRow(data as Record<string, unknown>) : null;
      },
      async create(submission: StoredRepositorySubmission): Promise<RepositorySubmission> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('repository_submissions')
          .insert({
            id: submission.id,
            application_id: submission.applicationId,
            owner_id: submission.ownerId ?? null,
            source_type: submission.sourceType,
            label: submission.label,
            original_file_name: submission.originalFileName ?? null,
            archive_size_bytes: submission.archiveSizeBytes ?? null,
            storage_path: submission.storagePath ?? null,
            github_url: submission.githubUrl ?? null,
            default_branch: submission.defaultBranch ?? null,
            commit_sha: submission.commitSha ?? null,
            file_count: submission.fileCount,
            inspected_file_count: submission.inspectedFileCount,
            skipped_file_count: submission.skippedFileCount,
            detected_framework: submission.platformDetection.detectedFramework,
            detected_platforms: submission.platformDetection.detectedPlatforms,
            detection_confidence: submission.platformDetection.confidence,
            detection_signals: submission.platformDetection.signals,
            detection_summary: submission.platformDetection.summary,
            inventory_json: submission.inventory,
            warnings_json: submission.warnings,
            extracted_files_json: submission.extractedFiles,
            created_at: submission.createdAt,
          })
          .select('*')
          .single();
        if (error) throw toDatabaseError('creating repository submission', error);
        const { extractedFiles: _omitted, ...pub } = mapRepoRow(data as Record<string, unknown>);
        return pub;
      },
      async updatePlatformOverride(id: string, platform: TargetPlatform): Promise<RepositorySubmission | null> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('repository_submissions')
          .update({ user_override_platform: platform })
          .eq('id', id)
          .select('*')
          .maybeSingle();
        if (error) {
          if (isInvalidUuidError(error)) return null;
          throw toDatabaseError('updating platform override', error);
        }
        if (!data) return null;
        const { extractedFiles: _omitted, ...pub } = mapRepoRow(data as Record<string, unknown>);
        return pub;
      },
    },
    assessments: {
      async listByOwner(
        ownerId: string,
        applicationId?: string,
        params?: PaginationParams,
      ): Promise<PaginatedResult<AssessmentRecord>> {
        const db = getSupabaseAdminClient();
        const page = params?.page ?? 1;
        const limit = params?.limit ?? 25;
        const from = (page - 1) * limit;
        const to = from + limit - 1;
        let query = db
          .from('assessments')
          .select('*', { count: 'exact' })
          .eq('owner_id', ownerId)
          .order('created_at', { ascending: params?.order === 'asc' })
          .range(from, to);
        if (applicationId) query = query.eq('application_id', applicationId);
        const { data, error, count } = await query;
        if (error) throw toDatabaseError('listing assessments', error);
        const total = count ?? 0;
        return {
          items: (data ?? []).map((row) => mapAssessmentRow(row as Record<string, unknown>)),
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        };
      },
      async findById(id: string): Promise<AssessmentRecord | null> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db.from('assessments').select('*').eq('id', id).maybeSingle();
        if (error) {
          if (isInvalidUuidError(error)) return null;
          throw toDatabaseError('loading assessment', error);
        }
        return data ? mapAssessmentRow(data as Record<string, unknown>) : null;
      },
      async create(assessment: AssessmentRecord): Promise<AssessmentRecord> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('assessments')
          .insert({
            id: assessment.id,
            application_id: assessment.applicationId,
            owner_id: assessment.ownerId ?? null,
            application_name: assessment.applicationName,
            target_platform: assessment.targetPlatform,
            submission_id: assessment.submissionId,
            submission_label: assessment.submissionLabel,
            detected_framework: assessment.detectedFramework,
            questionnaire_answer_id: assessment.questionnaireSubmissionId,
            rule_engine_version: assessment.ruleEngineVersion,
            policy_snapshot_version: assessment.policySnapshotVersion ?? null,
            job_status: assessment.jobStatus,
            job_steps_json: assessment.jobSteps,
            is_demo_sample: false,
            evidence_json: assessment.evidence,
            findings_json: assessment.findings,
            missing_information: assessment.missingInformation,
            risk_level: assessment.riskSummary?.level ?? null,
            risk_summary_json: assessment.riskSummary,
            ai_explanation_json: assessment.aiExplanation,
            created_at: assessment.createdAt,
            completed_at: assessment.completedAt ?? null,
          })
          .select('*')
          .single();
        if (error) throw toDatabaseError('creating assessment', error);
        return mapAssessmentRow(data as Record<string, unknown>);
      },
      async update(id: string, patch: Partial<AssessmentRecord>): Promise<AssessmentRecord | null> {
        const db = getSupabaseAdminClient();
        const payload: Record<string, unknown> = {};
        if (patch.jobStatus !== undefined) payload.job_status = patch.jobStatus;
        if (patch.jobSteps !== undefined) payload.job_steps_json = patch.jobSteps;
        if (patch.errorMessage !== undefined) payload.error_message = patch.errorMessage;
        if (patch.evidence !== undefined) payload.evidence_json = patch.evidence;
        if (patch.findings !== undefined) payload.findings_json = patch.findings;
        if (patch.missingInformation !== undefined) payload.missing_information = patch.missingInformation;
        if (patch.riskSummary !== undefined) {
          payload.risk_summary_json = patch.riskSummary;
          payload.risk_level = patch.riskSummary?.level ?? null;
        }
        if (patch.aiExplanation !== undefined) payload.ai_explanation_json = patch.aiExplanation;
        if (patch.completedAt !== undefined) payload.completed_at = patch.completedAt;
        const { data, error } = await db.from('assessments').update(payload).eq('id', id).select('*').maybeSingle();
        if (error) {
          if (isInvalidUuidError(error)) return null;
          throw toDatabaseError('updating assessment', error);
        }
        return data ? mapAssessmentRow(data as Record<string, unknown>) : null;
      },
      async saveExplanation(assessmentId: string, explanation: AiExplanationReport): Promise<void> {
        const db = getSupabaseAdminClient();
        const { error: updErr } = await db
          .from('assessments')
          .update({ ai_explanation_json: explanation })
          .eq('id', assessmentId);
        if (updErr) throw toDatabaseError('saving explanation', updErr);
        const { error: logErr } = await db.from('assessment_explanations').insert({
          assessment_id: assessmentId,
          source: explanation.source,
          model_used: explanation.modelUsed ?? null,
          prompt_version: explanation.promptVersion ?? null,
          payload_json: explanation,
          generated_at: explanation.generatedAt,
        });
        if (logErr) {
          logger.warn('supabase.explanation_audit_insert_failed', {
            assessmentId,
            message: logErr.message,
          });
        }
      },
    },
    policies: {
      async list(store?: string) {
        return store
          ? OFFICIAL_POLICY_REFERENCES.filter((p) => p.store === store)
          : OFFICIAL_POLICY_REFERENCES;
      },
      async findById(id: string) {
        return OFFICIAL_POLICY_REFERENCES.find((p) => p.id === id) ?? null;
      },
    },
    reports: {
      async recordGenerated(report: ReportMetadataRecord): Promise<ReportMetadataRecord> {
        const db = getSupabaseAdminClient();
        const { error } = await db.from('assessment_reports').insert({
          id: report.id,
          assessment_id: report.assessmentId,
          owner_id: report.ownerId,
          format: report.format,
          storage_path: report.storagePath ?? null,
          size_bytes: report.sizeBytes,
          generated_at: report.generatedAt,
        });
        if (error) {
          logger.warn('supabase.report_metadata_insert_failed', {
            assessmentId: report.assessmentId,
            message: error.message,
          });
        }
        return report;
      },
      async listByAssessment(assessmentId: string): Promise<ReportMetadataRecord[]> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('assessment_reports')
          .select('*')
          .eq('assessment_id', assessmentId)
          .order('generated_at', { ascending: false });
        if (error) return [];
        return (data ?? []).map((r) => ({
          id: String(r.id),
          assessmentId: String(r.assessment_id),
          ownerId: String(r.owner_id),
          format: 'pdf',
          storagePath: r.storage_path ? String(r.storage_path) : undefined,
          sizeBytes: Number(r.size_bytes || 0),
          generatedAt: String(r.generated_at),
        }));
      },
    },
    jobs: {
      async findActiveByIdempotencyKey(idempotencyKey: string): Promise<AssessmentJobRecord | null> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('assessment_jobs')
          .select('*')
          .eq('idempotency_key', idempotencyKey)
          .not('status', 'in', '("COMPLETED","FAILED")')
          .maybeSingle();
        if (error) throw toDatabaseError('checking duplicate job', error);
        return data ? mapJobRow(data as Record<string, unknown>) : null;
      },
      async enqueue(job: AssessmentJobRecord): Promise<AssessmentJobRecord> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('assessment_jobs')
          .insert({
            id: job.id,
            assessment_id: job.assessmentId,
            application_id: job.applicationId,
            owner_id: job.ownerId,
            idempotency_key: job.idempotencyKey,
            include_ai_explanation: job.includeAiExplanation,
            status: job.status,
            attempts: job.attempts,
            max_attempts: job.maxAttempts,
            next_run_at: job.nextRunAt,
            created_at: job.createdAt,
            updated_at: job.updatedAt,
          })
          .select('*')
          .single();
        if (error) throw toDatabaseError('enqueuing job', error);
        return mapJobRow(data as Record<string, unknown>);
      },
      async claimNext(workerId: string, leaseSeconds: number): Promise<AssessmentJobRecord | null> {
        const db = getSupabaseAdminClient();
        // Preferred atomic RPC defined in migration 001_backend_stabilization.sql
        const { data, error } = await db.rpc('claim_next_assessment_job', {
          p_worker_id: workerId,
          p_lease_seconds: leaseSeconds,
        });
        if (!error) {
          if (!data || (Array.isArray(data) && data.length === 0)) return null;
          const row = Array.isArray(data) ? data[0] : data;
          return mapJobRow(row as Record<string, unknown>);
        }

        if (isAuthError(error)) {
          throw new Error(
            `Database error claiming job: ${error.message}. Verify SUPABASE_SERVICE_ROLE_KEY matches SUPABASE_URL, or set DATABASE_MODE=demo.`,
          );
        }

        // If migration RPC isn't installed yet (or PostgREST schema cache hasn't reloaded),
        // fall back to optimistic-lock claiming directly on public.assessment_jobs.
        if (isMissingRpcError(error)) {
          if (!rpcClaimMissingWarned) {
            rpcClaimMissingWarned = true;
            logger.warn('job.claim_rpc_missing_using_fallback', {
              hint: 'Run docs/migrations/001_backend_stabilization.sql (and NOTIFY pgrst, \'reload schema\') in Supabase SQL Editor to enable atomic FOR UPDATE SKIP LOCKED claiming.',
            });
          }
          const nowIso = new Date().toISOString();
          const leaseUntilIso = new Date(Date.now() + Math.max(10, leaseSeconds) * 1000).toISOString();
          const { data: candidates, error: selErr } = await db
            .from('assessment_jobs')
            .select('*')
            .not('status', 'in', '("COMPLETED","FAILED")')
            .lte('next_run_at', nowIso)
            .or(`locked_until.is.null,locked_until.lte.${nowIso}`)
            .order('next_run_at', { ascending: true })
            .order('created_at', { ascending: true })
            .limit(5);

          if (selErr) {
            if (isMissingSchemaError(selErr)) {
              throw new DependencyUnavailableError(
                'Supabase schema is not initialized (missing table public.assessment_jobs). Run docs/supabase-schema.sql and docs/migrations/001_backend_stabilization.sql in the Supabase SQL Editor, or set DATABASE_MODE=demo.',
              );
            }
            if (isAuthError(selErr)) {
              throw new Error(
                `Database error claiming job: ${selErr.message}. Verify SUPABASE_SERVICE_ROLE_KEY matches SUPABASE_URL, or set DATABASE_MODE=demo.`,
              );
            }
            throw toDatabaseError('claiming job', selErr);
          }

          for (const candidate of candidates ?? []) {
            const c = candidate as Record<string, unknown>;
            const attempts = Number(c.attempts || 0);
            const maxAttempts = Number(c.max_attempts || 3);
            if (attempts >= maxAttempts) continue;

            const { data: claimed, error: updErr } = await db
              .from('assessment_jobs')
              .update({
                locked_by: workerId,
                locked_until: leaseUntilIso,
                attempts: attempts + 1,
                updated_at: nowIso,
              })
              .eq('id', String(c.id))
              .eq('attempts', attempts)
              .select('*')
              .maybeSingle();

            if (!updErr && claimed) {
              return mapJobRow(claimed as Record<string, unknown>);
            }
          }
          return null;
        }

        if (isMissingSchemaError(error)) {
          throw new DependencyUnavailableError(
            `Supabase schema is not initialized: ${error.message}. Run docs/supabase-complete-setup.sql (or docs/supabase-schema.sql and docs/migrations/001_backend_stabilization.sql) in the Supabase SQL Editor, or set DATABASE_MODE=demo.`,
          );
        }

        throw toDatabaseError('claiming job', error);
      },
      async updateStatus(jobId, status, patch): Promise<AssessmentJobRecord | null> {
        const db = getSupabaseAdminClient();
        const payload: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
        if (patch?.lastError !== undefined) payload.last_error = patch.lastError;
        if (patch?.nextRunAt !== undefined) payload.next_run_at = patch.nextRunAt;
        if (patch?.lockedBy !== undefined) payload.locked_by = patch.lockedBy;
        if (patch?.lockedUntil !== undefined) payload.locked_until = patch.lockedUntil;
        if (patch?.attempts !== undefined) payload.attempts = patch.attempts;
        const { data, error } = await db
          .from('assessment_jobs')
          .update(payload)
          .eq('id', jobId)
          .select('*')
          .maybeSingle();
        if (error) {
          if (isInvalidUuidError(error)) return null;
          throw toDatabaseError('updating job', error);
        }
        return data ? mapJobRow(data as Record<string, unknown>) : null;
      },
      async releaseExpiredLocks(): Promise<number> {
        const db = getSupabaseAdminClient();
        const { data, error } = await db
          .from('assessment_jobs')
          .update({ locked_by: null, locked_until: null, updated_at: new Date().toISOString() })
          .not('status', 'in', '("COMPLETED","FAILED")')
          .lt('locked_until', new Date().toISOString())
          .select('id');
        if (error) return 0;
        return (data ?? []).length;
      },
    },
    async checkReadiness() {
      try {
        const db = getSupabaseAdminClient();
        const schemaChecks: Array<{ table: string; columns: string }> = [
          { table: 'policies', columns: 'id,store,title' },
          { table: 'profiles', columns: 'id,email,display_name,role' },
          { table: 'applications', columns: 'id,owner_id,latest_risk_level,latest_assessment_id' },
          { table: 'questionnaire_answers', columns: 'id,application_id,owner_id' },
          { table: 'repository_submissions', columns: 'id,application_id,owner_id,extracted_files_json' },
          { table: 'assessments', columns: 'id,application_id,owner_id,job_status,evidence_json,findings_json' },
          { table: 'assessment_jobs', columns: 'id,assessment_id,owner_id,idempotency_key,locked_until' },
          { table: 'assessment_explanations', columns: 'id,assessment_id,source' },
          { table: 'assessment_reports', columns: 'id,assessment_id,owner_id' },
        ];
        const missingTables: string[] = [];
        const columnIssues: string[] = [];

        for (const check of schemaChecks) {
          const { error } = await db.from(check.table).select(check.columns).limit(1);
          if (error) {
            if (isAuthError(error)) {
              return {
                ok: false,
                detail:
                  'Supabase rejected the API key. Verify SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or set DATABASE_MODE=demo.',
              };
            }
            if (
              error.code === 'PGRST204' ||
              error.code === '42703' ||
              /could not find the .* column|column .* does not exist/i.test(error.message)
            ) {
              columnIssues.push(`public.${check.table} (${error.message})`);
              continue;
            }
            if (isMissingSchemaError(error)) {
              missingTables.push(`public.${check.table}`);
              continue;
            }
            return {
              ok: false,
              detail: `Supabase query check failed on public.${check.table}: ${error.message}`,
            };
          }
        }

        if (missingTables.length > 0 || columnIssues.length > 0) {
          const parts: string[] = [];
          if (missingTables.length > 0) {
            parts.push(`missing table${missingTables.length === 1 ? '' : 's'}: ${missingTables.join(', ')}`);
          }
          if (columnIssues.length > 0) {
            parts.push(`column mismatch: ${columnIssues.join('; ')}`);
          }
          return {
            ok: false,
            detail: `Supabase schema is not initialized (${parts.join(' | ')}). Run docs/supabase-complete-setup.sql (or docs/supabase-schema.sql followed by docs/migrations/001_backend_stabilization.sql) in the Supabase SQL Editor.`,
          };
        }

        return { ok: true, detail: 'Supabase PostgreSQL connection, tables, and required columns healthy.' };
      } catch {
        return { ok: false, detail: 'Unable to reach Supabase PostgreSQL.' };
      }
    },
  };
}
