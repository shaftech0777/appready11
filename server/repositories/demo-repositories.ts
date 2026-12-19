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
import { getStore, saveStore, stripExtractedFiles } from '../store.ts';
import type {
  PaginatedResult,
  PaginationParams,
  ReportMetadataRecord,
  RepositoryBundle,
  StoredRepositorySubmission,
} from './interfaces.ts';

function paginate<T>(items: T[], params?: PaginationParams): PaginatedResult<T> {
  const page = params?.page ?? 1;
  const limit = params?.limit ?? 50;
  const total = items.length;
  const start = (page - 1) * limit;
  const sliced = items.slice(start, start + limit);
  return {
    items: sliced,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

function getDemoExtraArrays() {
  const store = getStore() as ReturnType<typeof getStore> & {
    jobs?: AssessmentJobRecord[];
    reportMetadata?: ReportMetadataRecord[];
  };
  if (!Array.isArray(store.jobs)) store.jobs = [];
  if (!Array.isArray(store.reportMetadata)) store.reportMetadata = [];
  return { jobs: store.jobs, reportMetadata: store.reportMetadata };
}

export function createDemoRepositories(): RepositoryBundle {
  return {
    mode: 'demo',
    users: {
      async getProfile(userId: string): Promise<UserProfile | null> {
        const store = getStore();
        return store.profile.id === userId ? store.profile : null;
      },
      async upsertProfile(profile): Promise<UserProfile> {
        const store = getStore();
        store.profile = {
          ...store.profile,
          ...profile,
          role: profile.role ?? store.profile.role,
        };
        saveStore();
        return store.profile;
      },
    },
    applications: {
      async listByOwner(ownerId: string, params?: PaginationParams): Promise<PaginatedResult<ApplicationRecord>> {
        const store = getStore();
        let rows = store.applications.filter((a) => !a.ownerId || a.ownerId === ownerId);
        if (params?.search) {
          const q = params.search.toLowerCase();
          rows = rows.filter(
            (a) =>
              a.name.toLowerCase().includes(q) ||
              a.description.toLowerCase().includes(q) ||
              a.category.toLowerCase().includes(q),
          );
        }
        const sortKey = params?.sort ?? 'createdAt';
        const dir = params?.order === 'asc' ? 1 : -1;
        rows = [...rows].sort((a, b) => {
          const av = sortKey === 'name' ? a.name : sortKey === 'updatedAt' ? a.updatedAt : a.createdAt;
          const bv = sortKey === 'name' ? b.name : sortKey === 'updatedAt' ? b.updatedAt : b.createdAt;
          return av.localeCompare(bv) * dir;
        });
        return paginate(rows, params);
      },
      async findById(id: string): Promise<ApplicationRecord | null> {
        return getStore().applications.find((a) => a.id === id) ?? null;
      },
      async create(record: ApplicationRecord): Promise<ApplicationRecord> {
        const store = getStore();
        store.applications.unshift(record);
        saveStore();
        return record;
      },
      async update(id: string, patch: Partial<ApplicationRecord>): Promise<ApplicationRecord | null> {
        const store = getStore();
        const idx = store.applications.findIndex((a) => a.id === id);
        if (idx < 0) return null;
        store.applications[idx] = {
          ...store.applications[idx],
          ...patch,
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        };
        saveStore();
        return store.applications[idx];
      },
      async delete(id: string): Promise<boolean> {
        const store = getStore();
        const before = store.applications.length;
        store.applications = store.applications.filter((a) => a.id !== id);
        if (store.applications.length === before) return false;
        store.questionnaireSubmissions = store.questionnaireSubmissions.filter((q) => q.applicationId !== id);
        store.repositorySubmissions = store.repositorySubmissions.filter((r) => r.applicationId !== id);
        store.assessments = store.assessments.filter((a) => a.applicationId !== id);
        const extras = getDemoExtraArrays();
        extras.jobs.splice(0, extras.jobs.length, ...extras.jobs.filter((j) => j.applicationId !== id));
        saveStore();
        return true;
      },
    },
    questionnaires: {
      async listByApplication(applicationId: string): Promise<QuestionnaireSubmission[]> {
        return [...getStore().questionnaireSubmissions]
          .filter((q) => q.applicationId === applicationId)
          .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      },
      async getLatestByApplication(applicationId: string): Promise<QuestionnaireSubmission | null> {
        const list = [...getStore().questionnaireSubmissions]
          .filter((q) => q.applicationId === applicationId)
          .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
        return list[0] ?? null;
      },
      async saveSubmission(submission: QuestionnaireSubmission): Promise<QuestionnaireSubmission> {
        const store = getStore();
        store.questionnaireSubmissions.unshift(submission);
        saveStore();
        return submission;
      },
    },
    repositories: {
      async listByApplication(applicationId: string): Promise<RepositorySubmission[]> {
        return getStore()
          .repositorySubmissions.filter((r) => r.applicationId === applicationId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(stripExtractedFiles);
      },
      async findById(id: string): Promise<StoredRepositorySubmission | null> {
        return getStore().repositorySubmissions.find((r) => r.id === id) ?? null;
      },
      async getLatestByApplication(applicationId: string): Promise<StoredRepositorySubmission | null> {
        const list = [...getStore().repositorySubmissions]
          .filter((r) => r.applicationId === applicationId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return list[0] ?? null;
      },
      async create(submission: StoredRepositorySubmission): Promise<RepositorySubmission> {
        const store = getStore();
        store.repositorySubmissions.unshift(submission);
        saveStore();
        return stripExtractedFiles(submission);
      },
      async updatePlatformOverride(id: string, platform: TargetPlatform): Promise<RepositorySubmission | null> {
        const store = getStore();
        const sub = store.repositorySubmissions.find((r) => r.id === id);
        if (!sub) return null;
        sub.platformDetection.userOverridePlatform = platform;
        saveStore();
        return stripExtractedFiles(sub);
      },
    },
    assessments: {
      async listByOwner(
        ownerId: string,
        applicationId?: string,
        params?: PaginationParams,
      ): Promise<PaginatedResult<AssessmentRecord>> {
        const store = getStore();
        let rows = store.assessments.filter((a) => !a.ownerId || a.ownerId === ownerId);
        if (applicationId) {
          rows = rows.filter((a) => a.applicationId === applicationId);
        }
        if (params?.search) {
          const q = params.search.toLowerCase();
          rows = rows.filter(
            (a) =>
              a.applicationName.toLowerCase().includes(q) ||
              a.submissionLabel.toLowerCase().includes(q),
          );
        }
        const dir = params?.order === 'asc' ? 1 : -1;
        rows = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt) * dir);
        return paginate(rows, params);
      },
      async findById(id: string): Promise<AssessmentRecord | null> {
        return getStore().assessments.find((a) => a.id === id) ?? null;
      },
      async create(assessment: AssessmentRecord): Promise<AssessmentRecord> {
        const store = getStore();
        store.assessments.unshift(assessment);
        saveStore();
        return assessment;
      },
      async update(id: string, patch: Partial<AssessmentRecord>): Promise<AssessmentRecord | null> {
        const store = getStore();
        const idx = store.assessments.findIndex((a) => a.id === id);
        if (idx < 0) return null;
        store.assessments[idx] = { ...store.assessments[idx], ...patch };
        saveStore();
        return store.assessments[idx];
      },
      async saveExplanation(assessmentId: string, explanation: AiExplanationReport): Promise<void> {
        const store = getStore();
        const found = store.assessments.find((a) => a.id === assessmentId);
        if (found) {
          found.aiExplanation = explanation;
          saveStore();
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
        const { reportMetadata } = getDemoExtraArrays();
        reportMetadata.unshift(report);
        saveStore();
        return report;
      },
      async listByAssessment(assessmentId: string): Promise<ReportMetadataRecord[]> {
        return getDemoExtraArrays().reportMetadata.filter((r) => r.assessmentId === assessmentId);
      },
    },
    jobs: {
      async findActiveByIdempotencyKey(idempotencyKey: string): Promise<AssessmentJobRecord | null> {
        const { jobs } = getDemoExtraArrays();
        const terminal = new Set<JobStatus>(['COMPLETED', 'FAILED']);
        return (
          jobs.find((j) => j.idempotencyKey === idempotencyKey && !terminal.has(j.status)) ?? null
        );
      },
      async enqueue(job: AssessmentJobRecord): Promise<AssessmentJobRecord> {
        const { jobs } = getDemoExtraArrays();
        jobs.unshift(job);
        saveStore();
        return job;
      },
      async claimNext(workerId: string, leaseSeconds: number): Promise<AssessmentJobRecord | null> {
        const { jobs } = getDemoExtraArrays();
        const now = Date.now();
        const terminal = new Set<JobStatus>(['COMPLETED', 'FAILED']);
        const candidate = jobs.find((j) => {
          if (terminal.has(j.status)) return false;
          if (new Date(j.nextRunAt).getTime() > now) return false;
          if (j.lockedBy && j.lockedUntil && new Date(j.lockedUntil).getTime() > now) return false;
          return j.attempts < j.maxAttempts;
        });
        if (!candidate) return null;
        candidate.lockedBy = workerId;
        candidate.lockedUntil = new Date(now + leaseSeconds * 1000).toISOString();
        candidate.attempts += 1;
        candidate.updatedAt = new Date(now).toISOString();
        saveStore();
        return { ...candidate };
      },
      async updateStatus(jobId, status, patch): Promise<AssessmentJobRecord | null> {
        const { jobs } = getDemoExtraArrays();
        const job = jobs.find((j) => j.id === jobId);
        if (!job) return null;
        job.status = status;
        if (patch?.lastError !== undefined) job.lastError = patch.lastError;
        if (patch?.nextRunAt !== undefined) job.nextRunAt = patch.nextRunAt;
        if (patch?.lockedBy !== undefined) job.lockedBy = patch.lockedBy;
        if (patch?.lockedUntil !== undefined) job.lockedUntil = patch.lockedUntil;
        if (patch?.attempts !== undefined) job.attempts = patch.attempts;
        job.updatedAt = new Date().toISOString();
        saveStore();
        return { ...job };
      },
      async releaseExpiredLocks(): Promise<number> {
        const { jobs } = getDemoExtraArrays();
        const now = Date.now();
        let released = 0;
        for (const job of jobs) {
          if (
            job.status !== 'COMPLETED' &&
            job.status !== 'FAILED' &&
            job.lockedBy &&
            job.lockedUntil &&
            new Date(job.lockedUntil).getTime() <= now
          ) {
            job.lockedBy = null;
            job.lockedUntil = null;
            released += 1;
          }
        }
        if (released > 0) saveStore();
        return released;
      },
    },
    async checkReadiness() {
      return { ok: true, detail: 'Local demo workspace store ready (not Supabase PostgreSQL).' };
    },
  };
}
