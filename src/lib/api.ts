import type {
  AiExplanationReport,
  ApplicationRecord,
  AssessmentFinding,
  AssessmentRecord,
  ComplianceRuleMetadata,
  ComplianceStatus,
  DashboardSummary,
  FindingKind,
  PolicyReference,
  QuestionnaireAnswers,
  QuestionnaireQuestion,
  QuestionnaireSubmission,
  RepositorySubmission,
  SampleProjectOption,
  SeverityLevel,
  TargetPlatform,
  UserProfile,
} from '../../shared/types.ts';

const rawBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';
const normalizedBase = rawBase.replace(/\/+$/, '');
export const API_BASE_URL = normalizedBase
  ? normalizedBase.endsWith('/api/v1')
    ? normalizedBase
    : `${normalizedBase}/api/v1`
  : '/api/v1';

let accessTokenProvider: (() => Promise<string | null> | string | null) | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAccessTokenProvider(
  provider: (() => Promise<string | null> | string | null) | null,
): void {
  accessTokenProvider = provider;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  errorCode?: string;
  details?: unknown;

  constructor(message: string, status: number, errorCode?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.details = details;
  }
}

async function buildAuthHeaders(extra?: HeadersInit): Promise<Headers> {
  const headers = new Headers(extra);
  if (accessTokenProvider) {
    const token = await accessTokenProvider();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  return headers;
}

async function request<T>(path: string, init?: RequestInit, options?: { skipAuthRedirect?: boolean }): Promise<T> {
  const headers = await buildAuthHeaders(init?.headers);
  const url = path.startsWith('http') ? path : `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const res = await fetch(url, { ...init, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    const errorCode =
      typeof data === 'object' && data && 'errorCode' in data
        ? String((data as { errorCode: unknown }).errorCode)
        : undefined;
    if (res.status === 401 && !options?.skipAuthRedirect && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError(errMsg, res.status, errorCode, data);
  }

  return data as T;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalPages: number;
  requestId?: string;
}

export interface HealthResponse {
  status: string;
  databaseMode: 'demo' | 'supabase';
  storageMode: string;
  ruleEngineVersion: string;
  policySnapshotVersion?: string;
  questionnaireVersion: string;
  geminiConfigured: boolean;
  geminiEnabled?: boolean;
  geminiStatus?: 'configured' | 'missing_key' | 'disabled';
  geminiModel?: string;
  requireEmailVerification?: boolean;
  githubTokenConfigured: boolean;
}

export interface AuthMeResponse {
  user: UserProfile;
  databaseMode: 'demo' | 'supabase';
  storageMode: string;
}

export interface ApplicationDetailResponse {
  application: ApplicationRecord;
  questionnaire: QuestionnaireSubmission | null;
  repositories: RepositorySubmission[];
  assessments: Array<
    Omit<AssessmentRecord, 'evidence' | 'findings'> & {
      findingCount: number;
      evidenceCount: number;
    }
  >;
}

export interface ApplicationQuestionnaireResponse {
  version: string;
  applicationId: string;
  targetPlatform: TargetPlatform;
  questions: QuestionnaireQuestion[];
  latestSubmission: QuestionnaireSubmission | null;
  submissions: QuestionnaireSubmission[];
}

export interface AssessmentListItem {
  id: string;
  applicationId: string;
  applicationName: string;
  targetPlatform: TargetPlatform;
  submissionLabel: string;
  detectedFramework: string;
  ruleEngineVersion: string;
  policySnapshotVersion?: string;
  jobStatus: AssessmentRecord['jobStatus'];
  riskSummary: AssessmentRecord['riskSummary'];
  isDemoSample: boolean;
  hasAiExplanation: boolean;
  createdAt: string;
  completedAt?: string;
}

export interface ListQueryParams {
  page?: number;
  limit?: number;
  sort?: 'createdAt' | 'updatedAt' | 'name';
  order?: 'asc' | 'desc';
  search?: string;
}

export interface FindingsFilterParams {
  status?: ComplianceStatus;
  severity?: SeverityLevel;
  platform?: 'android' | 'ios' | 'cross_platform';
  findingKind?: FindingKind;
  page?: number;
  limit?: number;
}

function toQueryString(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const api = {
  getHealth: () => request<HealthResponse>('/health', undefined, { skipAuthRedirect: true }),
  getAuthMe: () => request<AuthMeResponse>('/auth/me', undefined, { skipAuthRedirect: true }),
  logout: () =>
    request<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' }, { skipAuthRedirect: true }),

  getDashboard: () => request<DashboardSummary & { databaseMode?: 'demo' | 'supabase' }>('/dashboard'),
  getProfile: () => request<{ profile: UserProfile; storageMode: string; databaseMode?: string }>('/profile'),
  updateProfile: (payload: { displayName: string; email: string }) =>
    request<{ profile: UserProfile }>('/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  resetWorkspace: () =>
    request<{ reset: boolean; applicationCount: number; assessmentCount: number }>(
      '/workspace/reset',
      { method: 'POST' },
    ),

  listApplications: (params?: ListQueryParams) =>
    request<{ applications: ApplicationRecord[]; total: number; meta?: PaginationMeta }>(
      `/applications${toQueryString({
        page: params?.page,
        limit: params?.limit,
        sort: params?.sort,
        order: params?.order,
        search: params?.search,
      })}`,
    ),
  createApplication: (payload: {
    name: string;
    bundleId?: string;
    description: string;
    category: string;
    targetPlatform: TargetPlatform;
  }) =>
    request<{ application: ApplicationRecord }>('/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  updateApplication: (
    id: string,
    payload: Partial<{
      name: string;
      bundleId: string;
      description: string;
      category: string;
      targetPlatform: TargetPlatform;
    }>,
  ) =>
    request<{ application: ApplicationRecord }>(`/applications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getApplication: (id: string) =>
    request<ApplicationDetailResponse>(`/applications/${encodeURIComponent(id)}`),
  getApplicationQuestionnaire: (id: string) =>
    request<ApplicationQuestionnaireResponse>(`/applications/${encodeURIComponent(id)}/questionnaire`),
  deleteApplication: (id: string) =>
    request<{ deleted: boolean }>(`/applications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getQuestionnaire: (platform: TargetPlatform) =>
    request<{ version: string; questions: QuestionnaireQuestion[]; total: number }>(
      `/questionnaires?platform=${encodeURIComponent(platform)}`,
    ),
  submitQuestionnaire: (applicationId: string, answers: QuestionnaireAnswers) =>
    request<{ submission: QuestionnaireSubmission }>('/questionnaires/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationId, answers }),
    }),

  listSamples: () => request<{ samples: SampleProjectOption[] }>('/samples'),
  loadSampleProject: (applicationId: string, sampleId: string) =>
    request<{ repository: RepositorySubmission; suggestedAnswers: QuestionnaireAnswers }>(
      '/repositories/sample',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationId, sampleId }),
      },
    ),
  uploadZip: async (applicationId: string, file: File) => {
    const form = new FormData();
    form.append('applicationId', applicationId);
    form.append('archive', file);
    return request<{ repository: RepositorySubmission }>('/repositories/upload', {
      method: 'POST',
      body: form,
    });
  },
  submitGitHub: (applicationId: string, githubUrl: string, branch?: string) =>
    request<{ repository: RepositorySubmission }>('/repositories/github', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationId, githubUrl, branch }),
    }),
  getRepository: (repoId: string) =>
    request<{ repository: RepositorySubmission }>(`/repositories/${encodeURIComponent(repoId)}`),
  overrideRepoPlatform: (repoId: string, platform: TargetPlatform) =>
    request<{ repository: RepositorySubmission }>(
      `/repositories/${encodeURIComponent(repoId)}/platform`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform }),
      },
    ),

  startAssessment: (payload: {
    applicationId: string;
    submissionId?: string | null;
    includeAiExplanation?: boolean;
  }) =>
    request<{
      assessmentId: string;
      jobId?: string;
      deduplicated?: boolean;
      status: AssessmentRecord['jobStatus'];
      assessment: AssessmentRecord;
    }>('/assessments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  listAssessments: (params?: { applicationId?: string } & ListQueryParams) =>
    request<{ assessments: AssessmentListItem[]; total: number; meta?: PaginationMeta }>(
      `/assessments${toQueryString({
        applicationId: params?.applicationId,
        page: params?.page,
        limit: params?.limit,
        order: params?.order,
        search: params?.search,
      })}`,
    ),
  getAssessment: (id: string) =>
    request<{ assessment: AssessmentRecord }>(`/assessments/${encodeURIComponent(id)}`),
  getAssessmentStatus: (id: string) =>
    request<{
      id: string;
      jobStatus: AssessmentRecord['jobStatus'];
      jobSteps: AssessmentRecord['jobSteps'];
      errorMessage?: string;
      completedAt?: string;
    }>(`/assessments/${encodeURIComponent(id)}/status`),
  getAssessmentResults: (id: string) =>
    request<{ assessment: AssessmentRecord }>(
      `/assessments/${encodeURIComponent(id)}/results`,
    ),
  getAssessmentFindings: (id: string, filters?: FindingsFilterParams) =>
    request<{
      assessmentId: string;
      findings: AssessmentFinding[];
      total: number;
      meta?: PaginationMeta;
    }>(
      `/assessments/${encodeURIComponent(id)}/findings${toQueryString({
        status: filters?.status,
        severity: filters?.severity,
        platform: filters?.platform,
        findingKind: filters?.findingKind,
        page: filters?.page,
        limit: filters?.limit,
      })}`,
    ),
  requestAiExplanation: (id: string, focus: 'all' | 'action_required' = 'all') =>
    request<{ aiExplanation: AiExplanationReport }>(
      `/assessments/${encodeURIComponent(id)}/explain`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focus }),
      },
    ),

  getReport: (id: string) =>
    request<{
      report: AssessmentRecord;
      generatedReports?: Array<{ id: string; format: string; sizeBytes: number; generatedAt: string }>;
    }>(`/reports/${encodeURIComponent(id)}`),
  downloadReportPdf: async (id: string, fallbackName?: string): Promise<void> => {
    const headers = await buildAuthHeaders();
    const res = await fetch(`${API_BASE_URL}/reports/${encodeURIComponent(id)}/pdf`, {
      method: 'GET',
      headers,
    });
    if (!res.ok) {
      let message = `Unable to download PDF report (${res.status}).`;
      try {
        const json = (await res.json()) as { error?: string };
        if (json.error) message = json.error;
      } catch {
        // Keep default status message
      }
      if (res.status === 401 && unauthorizedHandler) unauthorizedHandler();
      throw new ApiError(message, res.status);
    }
    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') || '';
    const match = /filename="([^"]+)"/i.exec(disposition);
    const filename = match?.[1] || `appready-report-${fallbackName || id}.pdf`;
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  },

  listPolicies: (store?: string) =>
    request<{ policies: PolicyReference[]; total: number }>(
      store ? `/policies?store=${encodeURIComponent(store)}` : '/policies',
    ),
  getPolicy: (id: string) =>
    request<{ policy: PolicyReference }>(`/policies/${encodeURIComponent(id)}`),
  listRules: () => request<{ version: string; policySnapshotVersion?: string; rules: ComplianceRuleMetadata[] }>('/rules'),
  getSchemaSql: () => request<string>('/docs/schema'),
  getOpenApiYaml: () => request<string>('/docs/openapi'),
};
