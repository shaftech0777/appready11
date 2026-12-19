import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import type { AssessmentRecord } from '../../shared/types.ts';
import {
  ComplianceStatusLabel,
  formatFramework,
  formatPlatform,
  RiskLevelLabel,
  SeverityText,
} from '../components/StatusBadge.tsx';
import {
  ErrorBanner,
  GhostButton,
  PrimaryButton,
  SkeletonBlock,
} from '../components/ui/Primitives.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api } from '../lib/api.ts';

export function AssessmentReportPage() {
  const { id } = useParams<{ id: string }>();
  const { notify } = useToast();

  const [report, setReport] = useState<AssessmentRecord | null>(null);
  const [generatedReports, setGeneratedReports] = useState<
    Array<{ id: string; format: string; sizeBytes: number; generatedAt: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getReport(id);
      setReport(res.report);
      setGeneratedReports(res.generatedReports || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assessment report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport();
  }, [id]);

  const handleDownloadPdf = async () => {
    if (!id) return;
    setDownloading(true);
    try {
      await api.downloadReportPdf(id, report?.applicationName?.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
      notify('PDF report downloaded.', 'success');
      void loadReport();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to download PDF report.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <WorkspaceLayout breadcrumb={report ? `${report.applicationName} / Report` : 'Report Preview'}>
      <div className="max-w-4xl mx-auto space-y-6 animate-surface">
        <div className="flex flex-wrap items-center justify-between gap-4 no-print">
          <Link
            to={id ? `/assessments/${encodeURIComponent(id)}/results` : '/history'}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-[#00E5FF]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to results
          </Link>
          <div className="flex items-center gap-2.5">
            <GhostButton type="button" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              Print
            </GhostButton>
            <PrimaryButton type="button" loading={downloading} onClick={() => void handleDownloadPdf()}>
              <Download className="w-4 h-4" />
              Download PDF
            </PrimaryButton>
          </div>
        </div>

        {loading ? (
          <SkeletonBlock className="h-[520px]" />
        ) : error || !report ? (
          <ErrorBanner message={error || 'Report not found.'} onRetry={() => void loadReport()} />
        ) : (
          <article className="surface-card-glow rounded-3xl p-7 sm:p-10 space-y-8">
            <header className="border-b border-slate-500/20 pb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="text-xs font-semibold tracking-wider uppercase text-[#00E5FF]">
                  AppReady AI · Readiness Assessment Report
                </div>
                <h1 className="font-display text-3xl font-bold text-white mt-2">
                  {report.applicationName}
                </h1>
                <p className="text-sm text-slate-400 mt-1.5">
                  {formatPlatform(report.targetPlatform)} · {formatFramework(report.detectedFramework)} · Engine v{report.ruleEngineVersion}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Generated {new Date(report.completedAt || report.createdAt).toLocaleString()}
                </p>
              </div>
              <RiskLevelLabel level={report.riskSummary?.level} />
            </header>

            {report.riskSummary && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-white">Executive Summary</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="surface-inset rounded-xl p-4">
                    <div className="text-xs text-slate-400">Pass</div>
                    <div className="font-display text-2xl font-bold text-[#00E676] tabular-nums">{report.riskSummary.counts.PASS}</div>
                  </div>
                  <div className="surface-inset rounded-xl p-4">
                    <div className="text-xs text-slate-400">Fail</div>
                    <div className="font-display text-2xl font-bold text-rose-400 tabular-nums">{report.riskSummary.counts.FAIL}</div>
                  </div>
                  <div className="surface-inset rounded-xl p-4">
                    <div className="text-xs text-slate-400">Needs review</div>
                    <div className="font-display text-2xl font-bold text-amber-300 tabular-nums">{report.riskSummary.counts.NEEDS_REVIEW}</div>
                  </div>
                  <div className="surface-inset rounded-xl p-4">
                    <div className="text-xs text-slate-400">Coverage</div>
                    <div className="font-display text-2xl font-bold text-white tabular-nums">{report.riskSummary.coveragePercent}%</div>
                  </div>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{report.riskSummary.methodologyNote}</p>
              </section>
            )}

            {report.aiExplanation && (
              <section className="space-y-3 border-t border-slate-500/15 pt-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-white">Narrative Overview</h2>
                  <span className="text-xs text-slate-400">
                    {report.aiExplanation.source === 'groq'
                      ? `Groq (${report.aiExplanation.modelUsed || 'server model'})`
                      : 'Deterministic rule-engine summary'}
                  </span>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">{report.aiExplanation.executiveSummary}</p>
                {report.aiExplanation.priorityActions.length > 0 && (
                  <ul className="list-disc list-inside space-y-1 text-xs text-slate-300">
                    {report.aiExplanation.priorityActions.map((act, i) => (
                      <li key={i}>{act}</li>
                    ))}
                  </ul>
                )}
                {report.aiExplanation.platformAdvice && (
                  <p className="text-xs text-slate-300">
                    <span className="font-semibold text-white">Platform preparation: </span>
                    {report.aiExplanation.platformAdvice}
                  </p>
                )}
                {report.aiExplanation.conclusion && (
                  <p className="text-xs text-slate-200">
                    <span className="font-semibold text-white">Conclusion: </span>
                    {report.aiExplanation.conclusion}
                  </p>
                )}
                <p className="text-xs text-slate-400 italic">{report.aiExplanation.uncertaintyNote}</p>
              </section>
            )}

            {report.missingInformation.length > 0 && (
              <section className="space-y-2 border-t border-slate-500/15 pt-6">
                <h2 className="font-display text-sm font-semibold text-amber-300">
                  Unresolved or Missing Evidence ({report.missingInformation.length})
                </h2>
                <ul className="list-disc list-inside space-y-1 text-xs text-slate-300">
                  {report.missingInformation.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            )}

            <section className="space-y-3 border-t border-slate-500/15 pt-6">
              <h2 className="font-display text-lg font-semibold text-white">
                Findings Breakdown ({report.findings.length})
              </h2>

              <div className="space-y-3 md:hidden print:hidden">
                {report.findings.map((f) => (
                  <div key={f.id} className="surface-inset rounded-xl p-4 space-y-2 text-xs">
                    <div className="font-medium text-white text-sm">{f.title}</div>
                    <p className="text-slate-400 leading-relaxed">{f.reason}</p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                      <ComplianceStatusLabel status={f.status} />
                      <SeverityText severity={f.severity} />
                      <span className="text-slate-300">{formatPlatform(f.platform)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block print:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-500/20 text-slate-400">
                    <tr>
                      <th className="py-2.5 pr-4 font-medium">Finding</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium">Severity</th>
                      <th className="py-2.5 pl-3 font-medium">Platform</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-500/10">
                    {report.findings.map((f) => (
                      <tr key={f.id}>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-white">{f.title}</div>
                          <div className="text-slate-400 mt-0.5">{f.reason}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <ComplianceStatusLabel status={f.status} />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <SeverityText severity={f.severity} />
                        </td>
                        <td className="py-3 pl-3 text-slate-300 whitespace-nowrap">
                          {formatPlatform(f.platform)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {generatedReports.length > 0 && (
              <section className="space-y-2 border-t border-slate-500/15 pt-6 no-print">
                <h2 className="font-display text-sm font-semibold text-white">PDF Export History</h2>
                <div className="space-y-1.5 text-xs text-slate-400">
                  {generatedReports.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2">
                      <span className="uppercase">{item.format} · {(item.sizeBytes / 1024).toFixed(1)} KB</span>
                      <span>{new Date(item.generatedAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <footer className="border-t border-slate-500/20 pt-5 text-xs text-slate-400 leading-relaxed">
              Disclaimer: AppReady AI provides automated readiness assessments based on declared answers and static source evidence. It does not guarantee official approval by Google Play Store or Apple App Store.
            </footer>
          </article>
        )}
      </div>
    </WorkspaceLayout>
  );
}
