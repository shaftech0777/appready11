import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FolderPlus, Plus, ShieldAlert } from 'lucide-react';
import type { ApplicationRecord, DashboardSummary } from '../../shared/types.ts';
import {
  formatFramework,
  formatPlatform,
  RiskLevelLabel,
} from '../components/StatusBadge.tsx';
import { EmptyState, ErrorBanner, SkeletonBlock } from '../components/ui/Primitives.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api } from '../lib/api.ts';

export function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, appsRes] = await Promise.all([
        api.getDashboard(),
        api.listApplications({ page: 1, limit: 6, sort: 'updatedAt', order: 'desc' }),
      ]);
      setSummary(dash);
      setApps(appsRes.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <WorkspaceLayout breadcrumb="Workspace / Dashboard">
      <div className="space-y-8 animate-surface">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-white tracking-tight">Dashboard</h1>
            <p className="mt-1 text-sm text-slate-400">
              Overview of your mobile applications, readiness assessments, and items needing review.
            </p>
          </div>
          <Link to="/applications/new" className="btn-brand rounded-full px-6 py-2.5 text-sm font-bold inline-flex items-center gap-2 self-start">
            <Plus className="w-4 h-4" />
            New Assessment
          </Link>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void load()} />}

        {loading ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <SkeletonBlock key={n} className="h-28" />
              ))}
            </div>
            <SkeletonBlock className="h-64" />
          </div>
        ) : (
          <>
            {/* Real backend KPI metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
              <div className="surface-card rounded-2xl p-4 sm:p-5">
                <div className="text-xs text-slate-400">Applications</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-white mt-1.5 sm:mt-2 tabular-nums">
                  {summary?.totalApplications ?? 0}
                </div>
              </div>
              <div className="surface-card rounded-2xl p-4 sm:p-5">
                <div className="text-xs text-slate-400">Completed</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[#00E676] mt-1.5 sm:mt-2 tabular-nums">
                  {summary?.completedAssessments ?? 0}
                </div>
              </div>
              <div className="surface-card rounded-2xl p-4 sm:p-5">
                <div className="text-xs text-slate-400">Pending</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[#00E5FF] mt-1.5 sm:mt-2 tabular-nums">
                  {summary?.pendingAssessments ?? 0}
                </div>
              </div>
              <div className="surface-card rounded-2xl p-4 sm:p-5">
                <div className="text-xs text-slate-400">Requiring Review</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-amber-300 mt-1.5 sm:mt-2 tabular-nums">
                  {summary?.requiringReviewCount ?? 0}
                </div>
              </div>
              <div className="surface-card rounded-2xl p-4 sm:p-5 col-span-2 lg:col-span-1">
                <div className="text-xs text-slate-400">High or Critical</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-rose-400 mt-1.5 sm:mt-2 tabular-nums">
                  {summary?.highOrCriticalRiskCount ?? 0}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
              {/* Recent Assessments */}
              <section className="lg:col-span-7 surface-card rounded-2xl overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-slate-500/15 flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-white">Recent Assessments</h2>
                  <Link to="/history" className="text-xs font-semibold text-[#00E5FF] hover:text-[#00E676]">
                    View all
                  </Link>
                </div>

                {summary && summary.recentAssessments.length > 0 ? (
                  <div className="divide-y divide-slate-500/10">
                    {summary.recentAssessments.map((item) => (
                      <Link
                        key={item.id}
                        to={
                          item.jobStatus === 'COMPLETED'
                            ? `/assessments/${encodeURIComponent(item.id)}/results`
                            : `/assessments/${encodeURIComponent(item.id)}/progress`
                        }
                        className="px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-white text-sm truncate">{item.applicationName}</div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            {formatPlatform(item.targetPlatform)} · {formatFramework(item.detectedFramework)} ·{' '}
                            {new Date(item.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <RiskLevelLabel level={item.riskLevel} />
                          <ArrowRight className="w-4 h-4 text-slate-500" />
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 text-center text-sm text-slate-400">
                    No assessments run yet. Start by creating an application profile.
                  </div>
                )}
              </section>

              {/* Applications Quick List */}
              <section className="lg:col-span-5 surface-card rounded-2xl overflow-hidden flex flex-col">
                <div className="px-6 py-4 border-b border-slate-500/15 flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-white">Your Applications</h2>
                  <Link to="/applications" className="text-xs font-semibold text-[#00E5FF] hover:text-[#00E676]">
                    Manage
                  </Link>
                </div>

                {apps.length > 0 ? (
                  <div className="divide-y divide-slate-500/10 flex-1">
                    {apps.map((app) => (
                      <Link
                        key={app.id}
                        to={`/applications/${encodeURIComponent(app.id)}`}
                        className="px-6 py-4 flex items-center justify-between gap-3 hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-white text-sm truncate">{app.name}</div>
                          <div className="text-xs text-slate-400 mt-0.5 truncate">
                            {formatPlatform(app.targetPlatform)} · {app.category}
                          </div>
                        </div>
                        <RiskLevelLabel level={app.latestRiskLevel} />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 flex-1 flex items-center">
                    <EmptyState
                      icon={<FolderPlus className="w-6 h-6" />}
                      title="No applications yet"
                      description="Add your first Android, iOS, or cross-platform app to begin checking store readiness."
                      action={
                        <Link to="/applications/new" className="btn-brand rounded-full px-5 py-2 text-xs font-bold">
                          Create Application
                        </Link>
                      }
                    />
                  </div>
                )}
              </section>
            </div>

            <div className="surface-inset rounded-2xl px-5 py-4 flex items-start gap-3 text-xs text-slate-400 leading-relaxed">
              <ShieldAlert className="w-4 h-4 text-[#00E5FF] shrink-0 mt-0.5" />
              <span>
                AppReady AI highlights potential compliance and security risks prior to store submission. Assessments do not guarantee approval by Google Play or Apple App Store.
              </span>
            </div>
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
}
