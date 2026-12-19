import { useEffect, useState } from 'react';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import type { ApplicationRecord, DashboardSummary } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { RiskLevelLabel, formatFramework, formatPlatform } from './StatusBadge.tsx';

interface DashboardViewProps {
  onNewApp: () => void;
  onOpenApp: (appId: string) => void;
  onOpenAssessment: (assessmentId: string) => void;
}

export function DashboardView({ onNewApp, onOpenApp, onOpenAssessment }: DashboardViewProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, appRes] = await Promise.all([api.getDashboard(), api.listApplications()]);
      setSummary(dash);
      setApps(appRes.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-[#0D1320] p-8 text-center">
        <p className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>
        <button
          type="button"
          onClick={() => void loadData()}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Readiness Dashboard
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Local demo workspace &middot; Sample apps are clearly labeled and evaluated by real static analyzers.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewApp}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Create Application
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#0D1320] divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total applications</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white mt-2 tabular-nums">
            {summary?.totalApplications ?? 0}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Completed assessments</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white mt-2 tabular-nums">
            {summary?.completedAssessments ?? 0}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Requiring review</p>
          <p className="font-mono text-2xl font-semibold text-amber-700 dark:text-amber-400 mt-2 tabular-nums">
            {summary?.requiringReviewCount ?? 0}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">High / critical risk</p>
          <p className="font-mono text-2xl font-semibold text-red-700 dark:text-red-400 mt-2 tabular-nums">
            {summary?.highOrCriticalRiskCount ?? 0}
          </p>
        </div>
      </div>

      {/* Applications Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Applications
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {apps.length} total
          </span>
        </div>

        {apps.length === 0 ? (
          <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center bg-white dark:bg-[#0D1320]">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              No applications registered yet
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Register a mobile application to complete its compliance questionnaire and run a source scan.
            </p>
            <button
              type="button"
              onClick={onNewApp}
              className="mt-4 px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 cursor-pointer"
            >
              Add First Application
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {apps.map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => onOpenApp(app.id)}
                className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] hover:border-blue-400 dark:hover:border-blue-600 transition-colors flex flex-col justify-between gap-4 cursor-pointer"
              >
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatPlatform(app.targetPlatform)}
                    <span aria-hidden="true"> &middot; </span>
                    {app.category}
                    {app.isDemoSample && (
                      <>
                        <span aria-hidden="true"> &middot; </span>
                        <span>Sample project</span>
                      </>
                    )}
                  </p>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mt-1.5">
                    {app.name}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                    {app.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                  <RiskLevelLabel level={app.latestRiskLevel} />
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400">
                    Open
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Recent Assessments Table */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Recent Assessments
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Deterministic engine v1.2.0
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320]">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Application</th>
                <th className="py-3 px-4">Platform</th>
                <th className="py-3 px-4">Framework</th>
                <th className="py-3 px-4">Risk level</th>
                <th className="py-3 px-4 text-right">Pass</th>
                <th className="py-3 px-4 text-right">Fail</th>
                <th className="py-3 px-4 text-right">Review</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {(summary?.recentAssessments ?? []).map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                    {item.applicationName}
                    {item.isDemoSample && (
                      <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
                        (Sample)
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {formatPlatform(item.targetPlatform)}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {formatFramework(item.detectedFramework)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <RiskLevelLabel level={item.riskLevel} />
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {item.counts?.PASS ?? '-'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                    {item.counts?.FAIL ?? '-'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {item.counts?.NEEDS_REVIEW ?? '-'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenAssessment(item.id)}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      View report
                    </button>
                  </td>
                </tr>
              ))}
              {(summary?.recentAssessments?.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                    No assessments executed yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
