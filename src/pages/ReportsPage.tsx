import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Eye, FileText, Plus } from 'lucide-react';
import {
  formatFramework,
  formatPlatform,
  RiskLevelLabel,
} from '../components/StatusBadge.tsx';
import {
  EmptyState,
  ErrorBanner,
  GhostButton,
  SkeletonBlock,
} from '../components/ui/Primitives.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api, type AssessmentListItem } from '../lib/api.ts';

export function ReportsPage() {
  const { notify } = useToast();
  const [items, setItems] = useState<AssessmentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listAssessments({ page: 1, limit: 50 });
      setItems(res.assessments.filter((a) => a.jobStatus === 'COMPLETED'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleDownload = async (item: AssessmentListItem) => {
    setDownloadingId(item.id);
    try {
      await api.downloadReportPdf(
        item.id,
        item.applicationName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      );
      notify('PDF report downloaded.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to download PDF report.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <WorkspaceLayout breadcrumb="Workspace / Reports">
      <div className="space-y-6 animate-surface">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-white tracking-tight">Reports</h1>
            <p className="mt-1 text-sm text-slate-400">
              Preview and export PDF compliance readiness reports from completed assessments.
            </p>
          </div>
          <Link
            to="/applications/new"
            className="btn-brand rounded-full px-6 py-2.5 text-sm font-bold inline-flex items-center gap-2 self-start"
          >
            <Plus className="w-4 h-4" />
            New Assessment
          </Link>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void load()} />}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <SkeletonBlock key={n} className="h-20" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="surface-card rounded-2xl p-8">
            <EmptyState
              icon={<FileText className="w-6 h-6" />}
              title="No completed reports yet"
              description="Once an assessment finishes running, its shareable preview and PDF export will appear here."
              action={
                <Link to="/applications/new" className="btn-brand rounded-full px-5 py-2 text-xs font-bold">
                  Start Assessment
                </Link>
              }
            />
          </div>
        ) : (
          <div className="surface-card rounded-2xl overflow-hidden">
            {/* Mobile card layout */}
            <div className="md:hidden divide-y divide-slate-500/15">
              {items.map((item) => (
                <article key={item.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-white text-sm truncate">{item.applicationName}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {formatPlatform(item.targetPlatform)} · {formatFramework(item.detectedFramework)}
                      </div>
                    </div>
                    <RiskLevelLabel level={item.riskSummary?.level} />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400 tabular-nums">
                    <span>
                      {item.riskSummary
                        ? `${item.riskSummary.counts.PASS} pass · ${item.riskSummary.counts.FAIL} fail · ${item.riskSummary.counts.NEEDS_REVIEW} review`
                        : '—'}
                    </span>
                    <span>{new Date(item.completedAt || item.createdAt).toLocaleDateString()}</span>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <Link
                      to={`/assessments/${encodeURIComponent(item.id)}/report`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00E5FF] hover:text-[#00E676]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview
                    </Link>
                    <GhostButton
                      type="button"
                      disabled={downloadingId === item.id}
                      onClick={() => void handleDownload(item)}
                      className="py-1.5 px-3 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {downloadingId === item.id ? 'Saving...' : 'PDF'}
                    </GhostButton>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop table layout */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-500/20 text-xs text-slate-400">
                  <tr>
                    <th className="py-3.5 px-5 font-medium">Application</th>
                    <th className="py-3.5 px-4 font-medium">Platform</th>
                    <th className="py-3.5 px-4 font-medium">Risk</th>
                    <th className="py-3.5 px-4 font-medium">Summary</th>
                    <th className="py-3.5 px-4 font-medium">Completed</th>
                    <th className="py-3.5 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-500/12">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-800/25 transition-colors">
                      <td className="py-4 px-5">
                        <div className="font-medium text-white">{item.applicationName}</div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {formatFramework(item.detectedFramework)}
                        </div>
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-300 whitespace-nowrap">
                        {formatPlatform(item.targetPlatform)}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <RiskLevelLabel level={item.riskSummary?.level} />
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {item.riskSummary
                          ? `${item.riskSummary.counts.PASS} pass · ${item.riskSummary.counts.FAIL} fail · ${item.riskSummary.counts.NEEDS_REVIEW} review`
                          : '—'}
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {new Date(item.completedAt || item.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={`/assessments/${encodeURIComponent(item.id)}/report`}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00E5FF] hover:text-[#00E676] px-2.5 py-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </Link>
                          <GhostButton
                            type="button"
                            disabled={downloadingId === item.id}
                            onClick={() => void handleDownload(item)}
                            className="py-1.5 px-3 text-xs"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {downloadingId === item.id ? 'Saving...' : 'PDF'}
                          </GhostButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
