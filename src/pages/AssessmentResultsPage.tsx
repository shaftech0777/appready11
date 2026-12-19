import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  Sparkles,
} from 'lucide-react';
import type {
  AssessmentFinding,
  AssessmentRecord,
  ComplianceStatus,
  FindingKind,
  SeverityLevel,
} from '../../shared/types.ts';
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
  InfoBanner,
  PrimaryButton,
  SecondaryButton,
  SkeletonBlock,
} from '../components/ui/Primitives.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api } from '../lib/api.ts';

const PAGE_SIZE = 10;

export function AssessmentResultsPage() {
  const { id } = useParams<{ id: string }>();
  const { notify } = useToast();

  const [assessment, setAssessment] = useState<AssessmentRecord | null>(null);
  const [findings, setFindings] = useState<AssessmentFinding[]>([]);
  const [totalFindings, setTotalFindings] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [statusFilter, setStatusFilter] = useState<ComplianceStatus | ''>('');
  const [severityFilter, setSeverityFilter] = useState<SeverityLevel | ''>('');
  const [kindFilter, setKindFilter] = useState<FindingKind | ''>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [findingsLoading, setFindingsLoading] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAssessment = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAssessmentResults(id);
      setAssessment(res.assessment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assessment results.');
    } finally {
      setLoading(false);
    }
  };

  const loadFindings = async () => {
    if (!id) return;
    setFindingsLoading(true);
    try {
      const res = await api.getAssessmentFindings(id, {
        status: statusFilter || undefined,
        severity: severityFilter || undefined,
        findingKind: kindFilter || undefined,
        page,
        limit: PAGE_SIZE,
      });
      setFindings(res.findings);
      setTotalFindings(res.total);
      setTotalPages(Math.max(1, res.meta?.totalPages || Math.ceil(res.total / PAGE_SIZE)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load filtered findings.', 'error');
    } finally {
      setFindingsLoading(false);
    }
  };

  useEffect(() => {
    void loadAssessment();
  }, [id]);

  useEffect(() => {
    if (!id || !assessment) return;
    void loadFindings();
  }, [id, assessment, statusFilter, severityFilter, kindFilter, page]);

  const handleExplain = async () => {
    if (!id) return;
    setExplaining(true);
    try {
      const res = await api.requestAiExplanation(id, 'all');
      setAssessment((prev) => (prev ? { ...prev, aiExplanation: res.aiExplanation } : prev));
      notify(
        res.aiExplanation.source === 'groq'
          ? 'Groq AI explanation generated.'
          : 'Deterministic summary generated (AI unavailable).',
        'info',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to generate explanation.', 'error');
    } finally {
      setExplaining(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!id) return;
    setDownloading(true);
    try {
      await api.downloadReportPdf(id, assessment?.applicationName?.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
      notify('PDF report downloaded.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to download PDF report.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const summary = assessment?.riskSummary;

  return (
    <WorkspaceLayout breadcrumb={assessment ? `${assessment.applicationName} / Results` : 'Assessment Results'}>
      <div className="space-y-6 animate-surface">
        {loading ? (
          <div className="space-y-4">
            <SkeletonBlock className="h-24" />
            <SkeletonBlock className="h-44" />
            <SkeletonBlock className="h-64" />
          </div>
        ) : error || !assessment ? (
          <ErrorBanner message={error || 'Assessment not found.'} onRetry={() => void loadAssessment()} />
        ) : (
          <>
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <Link
                  to={`/applications/${encodeURIComponent(assessment.applicationId)}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-[#00E5FF] mb-2"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {assessment.applicationName}
                </Link>
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    Readiness Assessment Results
                  </h1>
                  <RiskLevelLabel level={summary?.level} />
                </div>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-400">
                  {formatPlatform(assessment.targetPlatform)} · {formatFramework(assessment.detectedFramework)} · Engine v{assessment.ruleEngineVersion} · {new Date(assessment.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Link to={`/assessments/${encodeURIComponent(assessment.id)}/report`}>
                  <GhostButton type="button">
                    <FileText className="w-4 h-4" />
                    Preview Report
                  </GhostButton>
                </Link>
                <PrimaryButton type="button" loading={downloading} onClick={() => void handleDownloadPdf()}>
                  <Download className="w-4 h-4" />
                  Download PDF
                </PrimaryButton>
              </div>
            </div>

            {summary && (
              <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="surface-card rounded-2xl p-5">
                  <div className="text-xs text-slate-400">Coverage</div>
                  <div className="font-display text-2xl font-bold text-white mt-1 tabular-nums">
                    {summary.coveragePercent}%
                  </div>
                </div>
                <div className="surface-card rounded-2xl p-5">
                  <div className="text-xs text-slate-400">Pass</div>
                  <div className="font-display text-2xl font-bold text-[#00E676] mt-1 tabular-nums">
                    {summary.counts.PASS}
                  </div>
                </div>
                <div className="surface-card rounded-2xl p-5">
                  <div className="text-xs text-slate-400">Fail</div>
                  <div className="font-display text-2xl font-bold text-rose-400 mt-1 tabular-nums">
                    {summary.counts.FAIL}
                  </div>
                </div>
                <div className="surface-card rounded-2xl p-5">
                  <div className="text-xs text-slate-400">Needs review</div>
                  <div className="font-display text-2xl font-bold text-amber-300 mt-1 tabular-nums">
                    {summary.counts.NEEDS_REVIEW}
                  </div>
                </div>
                <div className="surface-card rounded-2xl p-5 col-span-2 lg:col-span-1">
                  <div className="text-xs text-slate-400">Not applicable</div>
                  <div className="font-display text-2xl font-bold text-slate-300 mt-1 tabular-nums">
                    {summary.counts.NOT_APPLICABLE}
                  </div>
                </div>
              </section>
            )}

            <InfoBanner tone="cyan">
              This is an evidence-based readiness assessment, not an official Google Play or Apple App Store approval guarantee. Missing evidence is reported as <strong>Needs review</strong>.
            </InfoBanner>

            {/* Separate Groq AI Advisory Card */}
            <section className="surface-card-glow rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-5 h-5 text-[#00E5FF]" />
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">
                      AI Advisory Explanation
                    </h2>
                    <p className="text-xs text-slate-400">
                      Separate narrative summary — deterministic compliance verdicts remain unchanged.
                    </p>
                  </div>
                </div>
                <SecondaryButton
                  type="button"
                  disabled={explaining}
                  onClick={() => void handleExplain()}
                  className="py-2 text-xs"
                >
                  {explaining
                    ? 'Generating...'
                    : assessment.aiExplanation
                      ? 'Regenerate Explanation'
                      : 'Generate Explanation'}
                </SecondaryButton>
              </div>

              {assessment.aiExplanation ? (
                <div className="space-y-3 text-sm text-slate-200 leading-relaxed">
                  <div className="text-xs text-slate-400">
                    Source:{' '}
                    {assessment.aiExplanation.source === 'groq'
                      ? `Groq (${assessment.aiExplanation.modelUsed || 'server model'})`
                      : assessment.aiExplanation.source === 'gemini'
                        ? `Legacy AI (${assessment.aiExplanation.modelUsed || 'server model'})`
                        : 'Deterministic rule-engine summary'}{' '}
                    · {new Date(assessment.aiExplanation.generatedAt).toLocaleString()}
                    {assessment.aiExplanation.cacheHit ? ' · Cached' : ''}
                  </div>
                  {assessment.aiExplanation.fallbackReason && (
                    <p className="text-xs text-amber-300">{assessment.aiExplanation.fallbackReason}</p>
                  )}
                  <p>{assessment.aiExplanation.executiveSummary}</p>
                  {assessment.aiExplanation.priorityActions.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold text-[#00E5FF] mb-1.5">Priority Actions</div>
                      <ul className="list-disc list-inside space-y-1 text-slate-300">
                        {assessment.aiExplanation.priorityActions.map((act, i) => (
                          <li key={i}>{act}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {assessment.aiExplanation.platformAdvice && (
                    <p className="text-xs text-slate-300">
                      <span className="font-semibold text-white">Platform preparation: </span>
                      {assessment.aiExplanation.platformAdvice}
                    </p>
                  )}
                  {assessment.aiExplanation.conclusion && (
                    <p className="text-xs text-slate-200">
                      <span className="font-semibold text-white">Conclusion: </span>
                      {assessment.aiExplanation.conclusion}
                    </p>
                  )}
                  <p className="text-xs text-slate-400 italic">{assessment.aiExplanation.uncertaintyNote}</p>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  No narrative explanation has been generated for this assessment yet.
                </p>
              )}
            </section>

            {/* Server-filtered & paginated findings */}
            <section className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold text-white">
                  Findings ({totalFindings})
                </h2>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2 w-full md:w-auto">
                  <select
                    aria-label="Filter by compliance status"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as ComplianceStatus | '');
                      setPage(1);
                    }}
                    className="field-input w-full sm:w-auto rounded-xl px-3 py-2 text-xs"
                  >
                    <option value="">All statuses</option>
                    <option value="FAIL">Fail</option>
                    <option value="NEEDS_REVIEW">Needs review</option>
                    <option value="PASS">Pass</option>
                    <option value="NOT_APPLICABLE">Not applicable</option>
                  </select>
                  <select
                    aria-label="Filter by severity"
                    value={severityFilter}
                    onChange={(e) => {
                      setSeverityFilter(e.target.value as SeverityLevel | '');
                      setPage(1);
                    }}
                    className="field-input w-full sm:w-auto rounded-xl px-3 py-2 text-xs"
                  >
                    <option value="">All severities</option>
                    <option value="CRITICAL">Critical</option>
                    <option value="HIGH">High</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LOW">Low</option>
                    <option value="INFORMATIONAL">Informational</option>
                  </select>
                  <select
                    aria-label="Filter by finding category"
                    value={kindFilter}
                    onChange={(e) => {
                      setKindFilter(e.target.value as FindingKind | '');
                      setPage(1);
                    }}
                    className="field-input w-full sm:w-auto rounded-xl px-3 py-2 text-xs"
                  >
                    <option value="">All kinds</option>
                    <option value="store_policy">Store policy</option>
                    <option value="technical_security">Technical security</option>
                    <option value="informational">Informational</option>
                  </select>
                </div>
              </div>

              {findingsLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((n) => (
                    <SkeletonBlock key={n} className="h-20" />
                  ))}
                </div>
              ) : findings.length === 0 ? (
                <div className="surface-card rounded-2xl p-8 text-center text-sm text-slate-400">
                  No findings match the selected filters.
                </div>
              ) : (
                <div className="space-y-3">
                  {findings.map((finding) => {
                    const expanded = expandedId === finding.id;
                    return (
                      <article key={finding.id} className="surface-card rounded-2xl overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : finding.id)}
                          className="w-full text-left p-5 flex items-start justify-between gap-4 hover:bg-slate-800/20 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <ComplianceStatusLabel status={finding.status} />
                              <SeverityText severity={finding.severity} />
                              <span className="text-xs text-slate-400">{formatPlatform(finding.platform)}</span>
                              <span className="text-xs font-mono text-slate-500">{finding.ruleId}</span>
                            </div>
                            <h3 className="font-semibold text-white">{finding.title}</h3>
                            <p className="text-xs text-slate-400 line-clamp-2">{finding.reason}</p>
                          </div>
                          {expanded ? (
                            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                          )}
                        </button>

                        {expanded && (
                          <div className="px-5 pb-5 pt-2 border-t border-slate-500/15 space-y-4 text-sm">
                            <p className="text-slate-300 leading-relaxed">{finding.description}</p>
                            <div className="surface-inset rounded-xl p-4 space-y-2 text-xs">
                              <div>
                                <span className="font-semibold text-[#00E5FF]">Remediation guidance: </span>
                                <span className="text-slate-200">{finding.remediationGuidance}</span>
                              </div>
                              <div>
                                <span className="font-semibold text-slate-300">Confidence: </span>
                                <span className="text-slate-200">{finding.confidence.toLowerCase()}</span>
                              </div>
                              {finding.evidenceLocations.length > 0 && (
                                <div>
                                  <span className="font-semibold text-slate-300">Evidence locations:</span>
                                  <ul className="mt-1 space-y-1 font-mono text-[11px] text-slate-300">
                                    {finding.evidenceLocations.map((loc, idx) => (
                                      <li key={idx}>
                                        {loc.filePath || loc.sourceType}
                                        {loc.lineNumber ? `:${loc.lineNumber}` : ''} — {loc.label}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="text-slate-400">
                                Policy: {finding.policyReference.title}
                              </span>
                              <a
                                href={finding.policyReference.officialUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#00E5FF] hover:text-[#00E676]"
                              >
                                Official reference
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs text-slate-400">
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
            </section>
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
}
