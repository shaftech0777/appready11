import type {
  AiExplanationReport,
  ApplicationRecord,
  AssessmentRecord,
  ComplianceRuleMetadata,
  DashboardSummary,
  PolicyReference,
  QuestionnaireAnswers,
  QuestionnaireQuestion,
  QuestionnaireSubmission,
  RepositorySubmission,
  SampleProjectOption,
  TargetPlatform,
  UserProfile,
} from '../../shared/types.ts';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    const err = new Error(errMsg) as Error & { details?: unknown; status?: number };
    err.details = data;
    err.status = res.status;
    throw err;
  }
  return data as T;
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

export interface AssessmentListItem {
  id: string;
  applicationId: string;
  applicationName: string;
  targetPlatform: TargetPlatform;
  submissionLabel: string;
  detectedFramework: string;
  ruleEngineVersion: string;
  jobStatus: AssessmentRecord['jobStatus'];
  riskSummary: AssessmentRecord['riskSummary'];
  isDemoSample: boolean;
  hasAiExplanation: boolean;
  createdAt: string;
  completedAt?: string;
}

export const api = {
  getDashboard: () => request<DashboardSummary>('/api/v1/dashboard'),
  getProfile: () => request<{ profile: UserProfile; storageMode: string }>('/api/v1/profile'),
  updateProfile: (payload: { displayName: string; email: string }) =>
    request<{ profile: UserProfile }>('/api/v1/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  resetWorkspace: () =>
    request<{ reset: boolean; applicationCount: number; assessmentCount: number }>(
      '/api/v1/workspace/reset',
      { method: 'POST' },
    ),

  listApplications: () =>
    request<{ applications: ApplicationRecord[]; total: number }>('/api/v1/applications'),
  createApplication: (payload: {
    name: string;
    bundleId?: string;
    description: string;
    category: string;
    targetPlatform: TargetPlatform;
  }) =>
    request<{ application: ApplicationRecord }>('/api/v1/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getApplication: (id: string) =>
    request<ApplicationDetailResponse>(`/api/v1/applications/${encodeURIComponent(id)}`),
  deleteApplication: (id: string) =>
    request<{ deleted: boolean }>(`/api/v1/applications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getQuestionnaire: (platform: TargetPlatform) =>
    request<{ version: string; questions: QuestionnaireQuestion[]; total: number }>(
      `/api/v1/questionnaires?platform=${encodeURIComponent(platform)}`,
    ),
  submitQuestionnaire: (applicationId: string, answers: QuestionnaireAnswers) =>
    request<{ submission: QuestionnaireSubmission }>('/api/v1/questionnaires/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationId, answers }),
    }),

  listSamples: () => request<{ samples: SampleProjectOption[] }>('/api/v1/samples'),
  loadSampleProject: (applicationId: string, sampleId: string) =>
    request<{ repository: RepositorySubmission; suggestedAnswers: QuestionnaireAnswers }>(
      '/api/v1/repositories/sample',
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
    return request<{ repository: RepositorySubmission }>('/api/v1/repositories/upload', {
      method: 'POST',
      body: form,
    });
  },
  submitGitHub: (applicationId: string, githubUrl: string, branch?: string) =>
    request<{ repository: RepositorySubmission }>('/api/v1/repositories/github', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationId, githubUrl, branch }),
    }),
  overrideRepoPlatform: (repoId: string, platform: TargetPlatform) =>
    request<{ repository: RepositorySubmission }>(
      `/api/v1/repositories/${encodeURIComponent(repoId)}/platform`,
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
    request<{ assessmentId: string; status: AssessmentRecord['jobStatus']; assessment: AssessmentRecord }>(
      '/api/v1/assessments',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    ),
  listAssessments: (applicationId?: string) =>
    request<{ assessments: AssessmentListItem[]; total: number }>(
      applicationId
        ? `/api/v1/assessments?applicationId=${encodeURIComponent(applicationId)}`
        : '/api/v1/assessments',
    ),
  getAssessmentStatus: (id: string) =>
    request<{
      id: string;
      jobStatus: AssessmentRecord['jobStatus'];
      jobSteps: AssessmentRecord['jobSteps'];
      errorMessage?: string;
      completedAt?: string;
    }>(`/api/v1/assessments/${encodeURIComponent(id)}/status`),
  getAssessmentResults: (id: string) =>
    request<{ assessment: AssessmentRecord }>(
      `/api/v1/assessments/${encodeURIComponent(id)}/results`,
    ),
  requestAiExplanation: (id: string, focus: 'all' | 'action_required' = 'all') =>
    request<{ aiExplanation: AiExplanationReport }>(
      `/api/v1/assessments/${encodeURIComponent(id)}/explain`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focus }),
      },
    ),

  listPolicies: (store?: string) =>
    request<{ policies: PolicyReference[]; total: number }>(
      store ? `/api/v1/policies?store=${encodeURIComponent(store)}` : '/api/v1/policies',
    ),
  listRules: () => request<{ version: string; rules: ComplianceRuleMetadata[] }>('/api/v1/rules'),
  getSchemaSql: () => request<string>('/api/v1/docs/schema'),
  getOpenApiYaml: () => request<string>('/api/v1/docs/openapi'),
};
