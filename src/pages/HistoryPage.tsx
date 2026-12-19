import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, GitCompare, History as HistoryIcon, Search, X } from 'lucide-react';
import type { ApplicationRecord } from '../../shared/types.ts';
import { formatFramework, formatPlatform, RiskLevelLabel } from '../components/StatusBadge.tsx';
import {
  EmptyState,
  ErrorBanner,
  GhostButton,
  SkeletonBlock,
} from '../components/ui/Primitives.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api, type AssessmentListItem } from '../lib/api.ts';

const PAGE_SIZE = 12;

export function HistoryPage() {
  const [items, setItems] = useState<AssessmentListItem[]>([]);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [applicationFilter, setApplicationFilter] = useState('');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, appsRes] = await Promise.all([
        api.listAssessments({
          applicationId: applicationFilter || undefined,
          search: search.trim() || undefined,
          page,
          limit: PAGE_SIZE,
          order: 'desc',
        }),
        applications.length === 0 ? api.listApplications({ limit: 100 }) : Promise.resolve(null),
      ]);
      setItems(listRes.assessments);
      setTotal(listRes.total);
      setTotalPages(Math.max(1, listRes.meta?.totalPages || Math.ceil(listRes.total / PAGE_SIZE)));
      if (appsRes) setApplications(appsRes.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assessment history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [page, applicationFilter, search]);

  const toggleCompare = (assessmentId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(assessmentId)) return prev.filter((id) => id !== assessmentId);
      if (prev.length >= 2) return [prev[1], assessmentId];
      return [...prev, assessmentId];
    });
  };

  const comparedItems = compareIds
    .map((id) => items.find((item) => item.id === id))
    .filter((x): x is AssessmentListItem => Boolean(x));

  return (
    <WorkspaceLayout breadcrumb="Assessment History">
      <div className="space-y-6 animate-surface">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-white tracking-tight">Assessment History</h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Review past compliance runs and compare any two completed assessments side by side.
            </p>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">{total} total record{total === 1 ? '' : 's'}</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by application or source label..."
              aria-label="Search assessment history"
              className="field-input w-full rounded-xl py-2.5 pl-10 pr-4 text-sm"
            />
          </div>
          <select
            aria-label="Filter by application"
            value={applicationFilter}
            onChange={(e) => {
              setApplicationFilter(e.target.value);
              setPage(1);
            }}
            className="field-input rounded-xl px-4 py-2.5 text-sm sm:w-64"
          >
            <option value="">All applications</option>
            {applications.map((app) => (
              <option key={app.id} value={app.id}>
                {app.name}
              </option>
            ))}
          </select>
        </div>

        {comparedItems.length === 2 && (
          <section className="surface-card-glow rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <GitCompare className="w-4 h-4 text-[#00E5FF]" />
                Side-by-Side Comparison
              </div>
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {comparedItems.map((item) => (
                <div key={item.id} className="surface-inset rounded-xl p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white text-sm">{item.applicationName}</div>
                      <div className="text-slate-400 mt-0.5">{new Date(item.createdAt).toLocaleString()}</div>
                    </div>
                    <RiskLevelLabel level={item.riskSummary?.level} />
                  </div>
                  <div className="text-slate-300">
                    {formatPlatform(item.targetPlatform)} · {formatFramework(item.detectedFramework)} · Engine v{item.ruleEngineVersion}
                  </div>
                  {item.riskSummary && (
                    <div className="grid grid-cols-4 gap-2 pt-1 tabular-nums">
                      <div>
                        <span className="text-slate-400 block">Pass</span>
                        <span className="text-[#00E676] font-semibold">{item.riskSummary.counts.PASS}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Fail</span>
                        <span className="text-rose-400 font-semibold">{item.riskSummary.counts.FAIL}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Review</span>
                        <span className="text-amber-300 font-semibold">{item.riskSummary.counts.NEEDS_REVIEW}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Coverage</span>
                        <span className="text-white font-semibold">{item.riskSummary.coveragePercent}%</span>
                      </div>
                    </div>
                  )}
                  <Link
                    to={`/assessments/${encodeURIComponent(item.id)}/results`}
                    className="inline-flex items-center gap-1 text-[#00E5FF] hover:text-[#00E676] font-semibold pt-1"
                  >
                    Open results
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          </section>
        )}

        {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <SkeletonBlock key={n} className="h-20" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon className="w-5 h-5" />}
            title="No assessments found"
            description="Run your first store readiness assessment from an application workspace to populate your history."
            action={
              <Link to="/applications/new" className="btn-brand rounded-full px-6 py-2.5 text-sm font-bold">
                Start New Assessment
              </Link>
            }
          />
        ) : (
          <div className="surface-card rounded-2xl overflow-hidden">
            {/* Mobile card layout */}
            <div className="md:hidden divide-y divide-slate-500/15">
              {items.map((item) => {
                const selected = compareIds.includes(item.id);
                const dest =
                  item.jobStatus === 'COMPLETED'
                    ? `/assessments/${encodeURIComponent(item.id)}/results`
                    : `/assessments/${encodeURIComponent(item.id)}/progress`;
                return (
                  <article key={item.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium text-white text-sm truncate">{item.applicationName}</div>
                        <div className="text-xs text-slate-400 truncate">{item.submissionLabel}</div>
                      </div>
                      <RiskLevelLabel level={item.riskSummary?.level} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400 tabular-nums">
                      <span>{formatPlatform(item.targetPlatform)}</span>
                      <span>
                        {item.riskSummary ? (
                          <>
                            <span className="text-[#00E676]">{item.riskSummary.counts.PASS}P</span>
                            {' · '}
                            <span className="text-rose-400">{item.riskSummary.counts.FAIL}F</span>
                            {' · '}
                            <span className="text-amber-300">{item.riskSummary.counts.NEEDS_REVIEW}R</span>
                          </>
                        ) : (
                          item.jobStatus
                        )}
                      </span>
                      <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => toggleCompare(item.id)}
                        aria-pressed={selected}
                        className={`text-xs font-medium px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                          selected
                            ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00F0FF]'
                            : 'border-slate-500/25 text-slate-400 hover:text-white'
                        }`}
                      >
                        {selected ? 'Selected' : 'Compare'}
                      </button>
                      <Link
                        to={dest}
                        className="text-xs font-semibold text-[#00E5FF] hover:text-[#00E676]"
                      >
                        {item.jobStatus === 'COMPLETED' ? 'View Results' : 'View Progress'}
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop table layout */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-500/15 text-xs text-slate-400">
                  <tr>
                    <th className="py-3.5 px-4 font-medium">Compare</th>
                    <th className="py-3.5 px-4 font-medium">Application</th>
                    <th className="py-3.5 px-4 font-medium">Platform</th>
                    <th className="py-3.5 px-4 font-medium">Risk</th>
                    <th className="py-3.5 px-4 font-medium">Counts</th>
                    <th className="py-3.5 px-4 font-medium">Date</th>
                    <th className="py-3.5 px-5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-500/10">
                  {items.map((item) => {
                    const selected = compareIds.includes(item.id);
                    const dest =
                      item.jobStatus === 'COMPLETED'
                        ? `/assessments/${encodeURIComponent(item.id)}/results`
                        : `/assessments/${encodeURIComponent(item.id)}/progress`;
                    return (
                      <tr key={item.id} className="hover:bg-slate-800/25 transition-colors">
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => toggleCompare(item.id)}
                            aria-pressed={selected}
                            className={`text-xs font-medium px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                              selected
                                ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00F0FF]'
                                : 'border-slate-500/25 text-slate-400 hover:text-white'
                            }`}
                          >
                            {selected ? 'Selected' : 'Select'}
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-white">{item.applicationName}</div>
                          <div className="text-xs text-slate-400 truncate max-w-[200px]">{item.submissionLabel}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                          {formatPlatform(item.targetPlatform)}
                        </td>
                        <td className="py-3.5 px-4">
                          <RiskLevelLabel level={item.riskSummary?.level} />
                        </td>
                        <td className="py-3.5 px-4 text-xs tabular-nums whitespace-nowrap">
                          {item.riskSummary ? (
                            <span className="text-slate-300">
                              <span className="text-[#00E676]">{item.riskSummary.counts.PASS}P</span>
                              {' · '}
                              <span className="text-rose-400">{item.riskSummary.counts.FAIL}F</span>
                              {' · '}
                              <span className="text-amber-300">{item.riskSummary.counts.NEEDS_REVIEW}R</span>
                            </span>
                          ) : (
                            <span className="text-slate-500">{item.jobStatus}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-400 whitespace-nowrap tabular-nums">
                          {new Date(item.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <Link
                            to={dest}
                            className="text-xs font-semibold text-[#00E5FF] hover:text-[#00E676]"
                          >
                            {item.jobStatus === 'COMPLETED' ? 'Results' : 'Progress'}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-1 text-xs text-slate-400">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <GhostButton
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="py-1.5 px-3 text-xs"
              >
                Previous
              </GhostButton>
              <GhostButton
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="py-1.5 px-3 text-xs"
              >
                Next
              </GhostButton>
            </div>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
