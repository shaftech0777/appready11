import { useEffect, useState } from 'react';
import type {
  ApplicationRecord,
  QuestionnaireAnswers,
  UserProfile,
} from '../shared/types.ts';
import { AppDetailsView } from './components/AppDetailsView.tsx';
import { AppShell, type WorkspaceView } from './components/AppShell.tsx';
import { AssessmentProgressView } from './components/AssessmentProgressView.tsx';
import { AssessmentResultsView } from './components/AssessmentResultsView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { DocsView } from './components/DocsView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { LandingView } from './components/LandingView.tsx';
import { NewAppWizard } from './components/NewAppWizard.tsx';
import { PoliciesView } from './components/PoliciesView.tsx';
import { QuestionnaireView } from './components/QuestionnaireView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SourceSubmissionView } from './components/SourceSubmissionView.tsx';
import { api } from './lib/api.ts';

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('appready_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [view, setView] = useState<WorkspaceView>('landing');
  const [activeApp, setActiveApp] = useState<ApplicationRecord | null>(null);
  const [activeAnswers, setActiveAnswers] = useState<QuestionnaireAnswers>({});
  const [activeAssessmentId, setActiveAssessmentId] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile>({
    id: 'demo-user-01',
    email: 'developer@appready.local',
    displayName: 'Demo Developer',
    role: 'demo_guest',
    createdAt: '',
  });
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('appready_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage restrictions
    }
  }, [isDark]);

  useEffect(() => {
    void api
      .getProfile()
      .then((res) => setProfile(res.profile))
      .catch(() => {});
  }, []);

  const openAppDetail = async (appId: string) => {
    try {
      const detail = await api.getApplication(appId);
      setActiveApp(detail.application);
      setActiveAnswers(detail.questionnaire?.answers ?? {});
      setView('app_detail');
    } catch {
      setView('dashboard');
    }
  };

  const triggerAssessment = async (
    appId: string,
    submissionId: string | null,
    includeAi = false,
  ) => {
    const res = await api.startAssessment({
      applicationId: appId,
      submissionId,
      includeAiExplanation: includeAi,
    });
    setActiveAssessmentId(res.assessmentId);
    setView('assessment_progress');
  };

  const toggleTheme = () => setIsDark((prev) => !prev);

  if (view === 'landing') {
    return (
      <LandingView
        onOpenWorkspace={() => setView('dashboard')}
        onStartNewApp={() => setView('new_app')}
        onViewPolicies={() => setView('policies')}
        onViewDocs={() => setView('docs')}
      />
    );
  }

  const breadcrumbs: Record<WorkspaceView, string> = {
    landing: 'Home',
    dashboard: 'Workspace / Dashboard',
    new_app: 'Workspace / New Application',
    app_detail: activeApp ? `Workspace / ${activeApp.name}` : 'Workspace / Application',
    questionnaire: activeApp ? `${activeApp.name} / Questionnaire` : 'Questionnaire',
    source_upload: activeApp ? `${activeApp.name} / Source Code` : 'Source Code',
    assessment_progress: 'Assessment / Processing',
    assessment_results: 'Assessment / Readiness Report',
    history: 'Workspace / Assessment History',
    policies: 'Workspace / Policy Registry',
    docs: 'Workspace / API & Schema Docs',
    settings: 'Workspace / Settings',
  };

  return (
    <AppShell
      activeView={view}
      breadcrumb={breadcrumbs[view]}
      isDark={isDark}
      onToggleTheme={toggleTheme}
      onNavigate={(next) => {
        setView(next);
        setRefreshTick((t) => t + 1);
      }}
      onNewAssessment={() => setView('new_app')}
      onOpenProfile={() => setView('settings')}
      profileName={profile.displayName}
    >
      {view === 'dashboard' && (
        <DashboardView
          key={`dash-${refreshTick}`}
          onNewApp={() => setView('new_app')}
          onOpenApp={(id) => void openAppDetail(id)}
          onOpenAssessment={(id) => {
            setActiveAssessmentId(id);
            setView('assessment_results');
          }}
        />
      )}

      {view === 'new_app' && (
        <NewAppWizard
          onCancel={() => setView('dashboard')}
          onCreated={(app) => {
            setActiveApp(app);
            setActiveAnswers({});
            setView('questionnaire');
          }}
        />
      )}

      {view === 'app_detail' && activeApp && (
        <AppDetailsView
          key={`app-${activeApp.id}-${refreshTick}`}
          applicationId={activeApp.id}
          onBack={() => setView('dashboard')}
          onOpenQuestionnaire={(detail) => {
            setActiveApp(detail.application);
            setActiveAnswers(detail.questionnaire?.answers ?? {});
            setView('questionnaire');
          }}
          onOpenSourceUpload={(detail) => {
            setActiveApp(detail.application);
            setView('source_upload');
          }}
          onRunAssessment={(appId, submissionId) => void triggerAssessment(appId, submissionId, false)}
          onOpenAssessment={(id) => {
            setActiveAssessmentId(id);
            setView('assessment_results');
          }}
          onDeleted={() => {
            setActiveApp(null);
            setView('dashboard');
          }}
        />
      )}

      {view === 'questionnaire' && activeApp && (
        <QuestionnaireView
          application={activeApp}
          initialAnswers={activeAnswers}
          onBack={() => void openAppDetail(activeApp.id)}
          onSaved={(savedAnswers) => {
            setActiveAnswers(savedAnswers);
            setView('source_upload');
          }}
        />
      )}

      {view === 'source_upload' && activeApp && (
        <SourceSubmissionView
          application={activeApp}
          onBack={() => void openAppDetail(activeApp.id)}
          onRunAssessment={(submissionId, includeAi) =>
            void triggerAssessment(activeApp.id, submissionId, includeAi)
          }
        />
      )}

      {view === 'assessment_progress' && activeAssessmentId && (
        <AssessmentProgressView
          assessmentId={activeAssessmentId}
          onComplete={(id) => {
            setActiveAssessmentId(id);
            setView('assessment_results');
          }}
          onBack={() => setView('dashboard')}
        />
      )}

      {view === 'assessment_results' && activeAssessmentId && (
        <AssessmentResultsView
          assessmentId={activeAssessmentId}
          onBack={() => setView('history')}
          onOpenApp={(appId) => void openAppDetail(appId)}
        />
      )}

      {view === 'history' && (
        <HistoryView
          onOpenAssessment={(id) => {
            setActiveAssessmentId(id);
            setView('assessment_results');
          }}
        />
      )}

      {view === 'policies' && <PoliciesView />}

      {view === 'docs' && <DocsView />}

      {view === 'settings' && (
        <SettingsView
          isDark={isDark}
          onToggleTheme={toggleTheme}
          onProfileUpdated={setProfile}
          onWorkspaceReset={() => setRefreshTick((t) => t + 1)}
        />
      )}
    </AppShell>
  );
}
