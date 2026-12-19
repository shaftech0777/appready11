export type TargetPlatform = 'android' | 'ios' | 'both';

export type DetectedFramework =
  | 'android_native'
  | 'ios_native'
  | 'flutter'
  | 'react_native'
  | 'multi_platform'
  | 'unknown';

export type EvidenceSourceType =
  | 'direct_config'
  | 'detected_dependency'
  | 'inferred_indicator'
  | 'user_declared'
  | 'missing_information';

export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export type ComplianceStatus = 'PASS' | 'FAIL' | 'NEEDS_REVIEW' | 'NOT_APPLICABLE';

export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';

export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' | 'INSUFFICIENT_EVIDENCE';

export type JobStatus =
  | 'PENDING'
  | 'VALIDATING'
  | 'QUEUED'
  | 'ANALYZING'
  | 'EVALUATING'
  | 'GENERATING_EXPLANATIONS'
  | 'GENERATING_REPORT'
  | 'COMPLETED'
  | 'FAILED';

export type FindingKind = 'store_policy' | 'technical_security' | 'informational';

export type QuestionType = 'single_choice' | 'multiple_choice' | 'yes_no' | 'text';

export interface QuestionnaireOption {
  value: string;
  label: string;
  description?: string;
}

export interface QuestionCondition {
  questionId: string;
  operator: 'equals' | 'not_equals' | 'includes' | 'in';
  value: string | string[];
}

export interface QuestionnaireQuestion {
  id: string;
  version: string;
  stepGroup: string;
  prompt: string;
  helpText?: string;
  type: QuestionType;
  required: boolean;
  platforms: TargetPlatform[];
  options?: QuestionnaireOption[];
  placeholder?: string;
  condition?: QuestionCondition;
}

export type AnswerValue = string | string[] | boolean;

export type QuestionnaireAnswers = Record<string, AnswerValue>;

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: 'developer' | 'reviewer' | 'demo_guest';
  createdAt: string;
}

export interface ApplicationRecord {
  id: string;
  ownerId: string;
  name: string;
  bundleId?: string;
  description: string;
  category: string;
  targetPlatform: TargetPlatform;
  isDemoSample: boolean;
  latestRiskLevel?: RiskLevel;
  latestAssessmentId?: string;
  questionnaireCompletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionnaireSubmission {
  id: string;
  applicationId: string;
  ownerId?: string;
  version: string;
  answers: QuestionnaireAnswers;
  submittedAt: string;
}

export interface FileInventoryItem {
  path: string;
  sizeBytes: number;
  kind: 'config' | 'source' | 'manifest' | 'dependency' | 'other';
  platform: 'android' | 'ios' | 'shared';
}

export interface PlatformDetectionResult {
  detectedFramework: DetectedFramework;
  detectedPlatforms: Array<'android' | 'ios'>;
  confidence: ConfidenceLevel;
  signals: string[];
  summary: string;
  userOverridePlatform?: TargetPlatform;
}

export interface SourceFileRecord {
  path: string;
  content: string;
}

export interface RepositorySubmission {
  id: string;
  applicationId: string;
  ownerId?: string;
  sourceType: 'zip_upload' | 'github_public' | 'sample_project';
  label: string;
  originalFileName?: string;
  archiveSizeBytes?: number;
  storagePath?: string;
  githubUrl?: string;
  defaultBranch?: string;
  commitSha?: string;
  fileCount: number;
  inspectedFileCount: number;
  skippedFileCount: number;
  inventory: FileInventoryItem[];
  platformDetection: PlatformDetectionResult;
  /** Inspected text snippets kept server-side only; never returned raw in list APIs */
  warnings: string[];
  createdAt: string;
}

export interface EvidenceItem {
  id: string;
  applicationId: string;
  submissionId: string;
  platform: 'android' | 'ios' | 'cross_platform';
  category:
    | 'manifest'
    | 'permissions'
    | 'security'
    | 'sdk_dependency'
    | 'privacy_manifest'
    | 'entitlements'
    | 'questionnaire'
    | 'missing_file';
  filePath?: string;
  lineNumber?: number;
  key: string;
  value: string;
  sourceType: EvidenceSourceType;
  confidence: ConfidenceLevel;
  context?: string;
  collectedAt: string;
}

export type PolicyVerificationStatus =
  | 'OFFICIAL_URL_MAPPED'
  | 'UNVERIFIED_MAPPING'
  | 'INTERNAL_STANDARD';

export interface PolicyReference {
  id: string;
  store: 'google_play' | 'apple_app_store' | 'appready_internal';
  title: string;
  category: string;
  officialUrl: string;
  requirementSummary: string;
  applicableConditions: string;
  verificationStatus: PolicyVerificationStatus;
  lastVerifiedDate: string | null;
  policyVersionNote: string;
}

export interface ComplianceRuleMetadata {
  id: string;
  version: string;
  name: string;
  platform: 'android' | 'ios' | 'cross_platform';
  findingKind?: FindingKind;
  category: string;
  description: string;
  defaultSeverity: SeverityLevel;
  policyReferenceId: string;
  remediationGuidance: string;
  requiredEvidenceNote: string;
  lastReviewedDate: string | null;
}

export interface AssessmentFinding {
  id: string;
  ruleId: string;
  ruleVersion: string;
  applicationId: string;
  platform: 'android' | 'ios' | 'cross_platform';
  findingKind?: FindingKind;
  category: string;
  title: string;
  description: string;
  status: ComplianceStatus;
  severity: SeverityLevel;
  confidence: ConfidenceLevel;
  reason: string;
  evidenceIds: string[];
  evidenceLocations: Array<{
    filePath?: string;
    lineNumber?: number;
    label: string;
    sourceType: EvidenceSourceType;
  }>;
  policyReference: PolicyReference;
  remediationGuidance: string;
  evaluatedAt: string;
}

export interface RiskSummary {
  level: RiskLevel;
  counts: {
    PASS: number;
    FAIL: number;
    NEEDS_REVIEW: number;
    NOT_APPLICABLE: number;
  };
  severityBreakdown: {
    CRITICAL: number;
    HIGH: number;
    MEDIUM: number;
    LOW: number;
    INFORMATIONAL: number;
  };
  coveragePercent: number;
  reasons: string[];
  readinessLabel: string;
  methodologyNote: string;
}

export interface AiFindingExplanation {
  findingId: string;
  plainLanguageSummary: string;
  whyItMatters: string;
  practicalNextSteps: string[];
}

export interface AiExplanationReport {
  source: 'groq' | 'gemini' | 'deterministic_fallback';
  modelUsed?: string;
  promptVersion?: string;
  cacheHit?: boolean;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  errorCategory?: 'missing_key' | 'disabled' | 'timeout' | 'rate_limited' | 'invalid_response' | 'upstream_error' | 'parse_error';
  generatedAt: string;
  executiveSummary: string;
  uncertaintyNote: string;
  priorityActions: string[];
  platformAdvice?: string;
  conclusion?: string;
  findingExplanations: AiFindingExplanation[];
  disclaimer: string;
  fallbackReason?: string;
}

export interface JobStepLog {
  status: JobStatus;
  label: string;
  timestamp: string;
  detail?: string;
}

export interface AssessmentRecord {
  id: string;
  applicationId: string;
  ownerId?: string;
  applicationName: string;
  targetPlatform: TargetPlatform;
  submissionId: string | null;
  submissionLabel: string;
  detectedFramework: DetectedFramework;
  questionnaireSubmissionId: string | null;
  ruleEngineVersion: string;
  policySnapshotVersion?: string;
  jobStatus: JobStatus;
  jobSteps: JobStepLog[];
  errorMessage?: string;
  isDemoSample: boolean;
  evidence: EvidenceItem[];
  findings: AssessmentFinding[];
  missingInformation: string[];
  riskSummary: RiskSummary | null;
  aiExplanation: AiExplanationReport | null;
  createdAt: string;
  completedAt?: string;
}

export interface AssessmentJobRecord {
  id: string;
  assessmentId: string;
  applicationId: string;
  ownerId: string;
  idempotencyKey: string;
  includeAiExplanation: boolean;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  lockedBy?: string | null;
  lockedUntil?: string | null;
  nextRunAt: string;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  totalApplications: number;
  completedAssessments: number;
  pendingAssessments: number;
  requiringReviewCount: number;
  highOrCriticalRiskCount: number;
  recentAssessments: Array<{
    id: string;
    applicationId: string;
    applicationName: string;
    targetPlatform: TargetPlatform;
    detectedFramework: DetectedFramework;
    jobStatus: JobStatus;
    riskLevel: RiskLevel | null;
    counts: RiskSummary['counts'] | null;
    isDemoSample: boolean;
    createdAt: string;
    completedAt?: string;
  }>;
  storageMode: 'local_workspace' | 'supabase';
  groqConfigured: boolean;
  groqStatus?: 'configured' | 'missing_key' | 'disabled';
  githubTokenConfigured: boolean;
}

export interface SampleProjectOption {
  id: string;
  name: string;
  platform: TargetPlatform;
  framework: DetectedFramework;
  description: string;
  expectedHighlights: string[];
  fileCount: number;
}
