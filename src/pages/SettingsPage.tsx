import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Database, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  ErrorBanner,
  InfoBanner,
  SecondaryButton,
  SkeletonBlock,
} from '../components/ui/Primitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api, type HealthResponse } from '../lib/api.ts';

export function SettingsPage() {
  const { authMode } = useAuth();
  const { notify } = useToast();

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getHealth();
      setHealth(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHealth();
  }, []);

  const handleResetDemo = async () => {
    setResetting(true);
    setError(null);
    try {
      const res = await api.resetWorkspace();
      setConfirmReset(false);
      notify(`Demo workspace reset (${res.applicationCount} sample apps, ${res.assessmentCount} assessments).`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset demo workspace.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <WorkspaceLayout breadcrumb="Settings">
      <div className="max-w-3xl mx-auto space-y-6 animate-surface">
        <div>
          <h1 className="font-display text-3xl font-bold text-white tracking-tight">Settings</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Workspace configuration overview, security shortcuts, and compliance disclaimer.
          </p>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void loadHealth()} />}

        {loading ? (
          <SkeletonBlock className="h-44" />
        ) : (
          <>
            <section className="surface-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-500/15 pb-3">
                <Database className="w-4 h-4 text-[#00E5FF]" />
                <h2 className="font-display text-lg font-semibold text-white">Environment Summary</h2>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-400">Database mode</dt>
                  <dd className="font-medium text-white mt-0.5 capitalize">{health?.databaseMode || authMode}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Rule engine version</dt>
                  <dd className="font-mono text-white mt-0.5">{health?.ruleEngineVersion || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Questionnaire version</dt>
                  <dd className="font-mono text-white mt-0.5">{health?.questionnaireVersion || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">AI report explanations (Groq)</dt>
                  <dd className="font-medium text-white mt-0.5">
                    {health?.groqConfigured
                      ? `Configured (${health.groqModel || 'server model'})`
                      : health?.groqStatus === 'disabled'
                        ? 'Disabled on server'
                        : 'Deterministic summary only'}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="surface-card rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00E676]" />
                <h2 className="font-display text-lg font-semibold text-white">Account &amp; Documentation</h2>
              </div>
              <p className="text-sm text-slate-400">
                Manage your display name, password, and active session from your profile page, or review API contracts and Supabase setup guides in documentation.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link to="/profile" className="text-sm font-semibold text-[#00E5FF] hover:text-[#00E676]">
                  Open Profile &amp; Security
                </Link>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <Link to="/documentation" className="text-sm font-semibold text-[#00E5FF] hover:text-[#00E676]">
                  Open Documentation
                </Link>
              </div>
            </section>

            {authMode === 'demo' && (
              <section className="surface-card rounded-2xl p-6 border border-amber-400/25 space-y-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">Reset Demo Workspace</h2>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      Restores the local JSON demo workspace to its default seeded sample applications and assessments. This action is only available in Demo Workspace mode.
                    </p>
                  </div>
                </div>
                {!confirmReset ? (
                  <SecondaryButton type="button" onClick={() => setConfirmReset(true)}>
                    <RefreshCw className="w-4 h-4" />
                    Reset Demo Data
                  </SecondaryButton>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={() => void handleResetDemo()}
                      className="rounded-full px-5 py-2.5 text-sm font-bold bg-rose-500 text-white hover:bg-rose-400 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {resetting ? 'Resetting...' : 'Confirm Reset'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="text-sm text-slate-300 hover:text-white px-3 py-2 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </section>
            )}

            <InfoBanner tone="cyan">
              AppReady AI provides evidence-based readiness assessments for Google Play Store and Apple App Store submissions. Results do not guarantee official store approval.
            </InfoBanner>
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
}
