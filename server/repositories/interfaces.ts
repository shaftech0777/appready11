import type {
  AiExplanationReport,
  ApplicationRecord,
  AssessmentJobRecord,
  AssessmentRecord,
  JobStatus,
  PolicyReference,
  QuestionnaireSubmission,
  RepositorySubmission,
  SourceFileRecord,
  TargetPlatform,
  UserProfile,
} from '../../shared/types.ts';

export interface PaginationParams {
  page: number;
  limit: number;
  sort?: 'createdAt' | 'updatedAt' | 'name';
  order?: 'asc' | 'desc';
  search?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface StoredRepositorySubmission extends RepositorySubmission {
  extractedFiles: SourceFileRecord[];
}

export interface UserRepository {
  getProfile(userId: string): Promise<UserProfile | null>;
  upsertProfile(profile: Partial<UserProfile> & { id: string; email: string; displayName: string }): Promise<UserProfile>;
}

export interface ApplicationRepository {
  listByOwner(ownerId: string, params?: PaginationParams): Promise<PaginatedResult<ApplicationRecord>>;
  findById(id: string): Promise<ApplicationRecord | null>;
  create(record: ApplicationRecord): Promise<ApplicationRecord>;
  update(id: string, patch: Partial<ApplicationRecord>): Promise<ApplicationRecord | null>;
  delete(id: string): Promise<boolean>;
}

export interface QuestionnaireRepository {
  listByApplication(applicationId: string): Promise<QuestionnaireSubmission[]>;
  getLatestByApplication(applicationId: string): Promise<QuestionnaireSubmission | null>;
  saveSubmission(submission: QuestionnaireSubmission): Promise<QuestionnaireSubmission>;
}

export interface RepositorySubmissionRepository {
  listByApplication(applicationId: string): Promise<RepositorySubmission[]>;
  findById(id: string): Promise<StoredRepositorySubmission | null>;
  getLatestByApplication(applicationId: string): Promise<StoredRepositorySubmission | null>;
  create(submission: StoredRepositorySubmission): Promise<RepositorySubmission>;
  updatePlatformOverride(id: string, platform: TargetPlatform): Promise<RepositorySubmission | null>;
}

export interface AssessmentRepository {
  listByOwner(ownerId: string, applicationId?: string, params?: PaginationParams): Promise<PaginatedResult<AssessmentRecord>>;
  findById(id: string): Promise<AssessmentRecord | null>;
  create(assessment: AssessmentRecord): Promise<AssessmentRecord>;
  update(id: string, patch: Partial<AssessmentRecord>): Promise<AssessmentRecord | null>;
  saveExplanation(assessmentId: string, explanation: AiExplanationReport): Promise<void>;
}

export interface PolicyRepository {
  list(store?: string): Promise<PolicyReference[]>;
  findById(id: string): Promise<PolicyReference | null>;
}

export interface ReportMetadataRecord {
  id: string;
  assessmentId: string;
  ownerId: string;
  format: 'pdf';
  storagePath?: string;
  sizeBytes: number;
  generatedAt: string;
}

export interface ReportRepository {
  recordGenerated(report: ReportMetadataRecord): Promise<ReportMetadataRecord>;
  listByAssessment(assessmentId: string): Promise<ReportMetadataRecord[]>;
}

export interface JobQueueRepository {
  findActiveByIdempotencyKey(idempotencyKey: string): Promise<AssessmentJobRecord | null>;
  enqueue(job: AssessmentJobRecord): Promise<AssessmentJobRecord>;
  claimNext(workerId: string, leaseSeconds: number): Promise<AssessmentJobRecord | null>;
  updateStatus(
    jobId: string,
    status: JobStatus,
    patch?: { lastError?: string | null; nextRunAt?: string; lockedBy?: string | null; lockedUntil?: string | null; attempts?: number },
  ): Promise<AssessmentJobRecord | null>;
  releaseExpiredLocks(): Promise<number>;
}

export interface RepositoryBundle {
  mode: 'demo' | 'supabase';
  users: UserRepository;
  applications: ApplicationRepository;
  questionnaires: QuestionnaireRepository;
  repositories: RepositorySubmissionRepository;
  assessments: AssessmentRepository;
  policies: PolicyRepository;
  reports: ReportRepository;
  jobs: JobQueueRepository;
  checkReadiness(): Promise<{ ok: boolean; detail: string }>;
}
