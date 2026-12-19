import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ProtectedRoute } from './components/ProtectedRoute.tsx';
import { AuthProvider } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';

// Public & Auth pages (eager for crisp first paint)
import { LandingPage } from './pages/LandingPage.tsx';
import { FeaturesPage } from './pages/FeaturesPage.tsx';
import { HowItWorksPage } from './pages/HowItWorksPage.tsx';
import { PlatformsPage } from './pages/PlatformsPage.tsx';
import { PoliciesPage } from './pages/PoliciesPage.tsx';
import { FaqPage } from './pages/FaqPage.tsx';
import { AboutPage } from './pages/AboutPage.tsx';
import { ContactPage } from './pages/ContactPage.tsx';
import { DocumentationPage } from './pages/DocumentationPage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { LoginPage } from './pages/auth/LoginPage.tsx';
import { RegisterPage } from './pages/auth/RegisterPage.tsx';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage.tsx';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage.tsx';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage.tsx';
import { AuthCallbackPage } from './pages/auth/AuthCallbackPage.tsx';

// Authenticated workspace pages (lazy-loaded chunks)
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage.tsx').then((m) => ({ default: m.DashboardPage })),
);
const ApplicationsPage = lazy(() =>
  import('./pages/ApplicationsPage.tsx').then((m) => ({ default: m.ApplicationsPage })),
);
const NewApplicationWizardPage = lazy(() =>
  import('./pages/NewApplicationWizardPage.tsx').then((m) => ({ default: m.NewApplicationWizardPage })),
);
const ApplicationDetailPage = lazy(() =>
  import('./pages/ApplicationDetailPage.tsx').then((m) => ({ default: m.ApplicationDetailPage })),
);
const QuestionnairePage = lazy(() =>
  import('./pages/QuestionnairePage.tsx').then((m) => ({ default: m.QuestionnairePage })),
);
const SourceSubmissionPage = lazy(() =>
  import('./pages/SourceSubmissionPage.tsx').then((m) => ({ default: m.SourceSubmissionPage })),
);
const AssessmentProgressPage = lazy(() =>
  import('./pages/AssessmentProgressPage.tsx').then((m) => ({ default: m.AssessmentProgressPage })),
);
const AssessmentResultsPage = lazy(() =>
  import('./pages/AssessmentResultsPage.tsx').then((m) => ({ default: m.AssessmentResultsPage })),
);
const AssessmentReportPage = lazy(() =>
  import('./pages/AssessmentReportPage.tsx').then((m) => ({ default: m.AssessmentReportPage })),
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage.tsx').then((m) => ({ default: m.ReportsPage })),
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage.tsx').then((m) => ({ default: m.HistoryPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.tsx').then((m) => ({ default: m.ProfilePage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage })),
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-[#060D20] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-slate-400 text-sm">
        <span className="w-8 h-8 rounded-full border-2 border-[#00E5FF]/25 border-t-[#00F0FF] animate-spin" />
        <span>Loading workspace...</span>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                {/* Public website routes */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/features" element={<FeaturesPage />} />
                <Route path="/how-it-works" element={<HowItWorksPage />} />
                <Route path="/platforms" element={<PlatformsPage />} />
                <Route path="/policies" element={<PoliciesPage />} />
                <Route path="/faq" element={<FaqPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/documentation" element={<DocumentationPage />} />

                {/* Supabase Authentication routes */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/auth/callback" element={<AuthCallbackPage />} />

                {/* Protected SaaS workspace routes */}
                <Route element={<ProtectedRoute />}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/applications" element={<ApplicationsPage />} />
                  <Route path="/applications/new" element={<NewApplicationWizardPage />} />
                  <Route path="/applications/:id" element={<ApplicationDetailPage />} />
                  <Route path="/applications/:id/questionnaire" element={<QuestionnairePage />} />
                  <Route path="/applications/:id/source" element={<SourceSubmissionPage />} />
                  <Route path="/assessments/:id/progress" element={<AssessmentProgressPage />} />
                  <Route path="/assessments/:id/results" element={<AssessmentResultsPage />} />
                  <Route path="/assessments/:id/report" element={<AssessmentReportPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/history" element={<HistoryPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                </Route>

                {/* Fallback */}
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
