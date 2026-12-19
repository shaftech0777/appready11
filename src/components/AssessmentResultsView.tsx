import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Printer,
  Search,
  Sparkles,
} from 'lucide-react';
import { APPREADY_DISCLAIMER } from '../../shared/policies.ts';
import type { AssessmentRecord, ComplianceStatus } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import {
  ComplianceStatusLabel,
  RiskLevelLabel,
  SeverityText,
  formatFramework,
  formatPlatform,
} from './StatusBadge.tsx';

interface AssessmentResultsViewProps {
  assessmentId: string;
  onBack: () => void;
  onOpenApp: (appId: string) => void;
}

export function AssessmentResultsView({
  assessmentId,
  onBack,
  onOpenApp,
}: AssessmentResultsViewProps) {
  const [assessment, setAssessment] = useState<AssessmentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ComplianceStatus>('ALL');
  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [explaining, setExplaining] = useState(false);

  const loadAssessment = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAssessmentResults(assessmentId);
      setAssessment(res.assessment);
      // Automatically expand Fail and Critical/High Needs Review items on first load
      const autoOpen = new Set(
        res.assessment.findings
          .filter((f) => f.status === 'FAIL')
          .map((f) => f.id),
      );
      setExpandedIds(autoOpen);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assessment report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAssessment();
  }, [assessmentId]);

  const filteredFindings = useMemo(() => {
    if (!assessment) return [];
    const q = query.trim().toLowerCase();
    return assessment.findings.filter((f) => {
      if (statusFilter !== 'ALL' && f.status !== statusFilter) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.ruleId.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.reason.toLowerCase().includes(q)
      );
    });
  }, [assessment, statusFilter, query]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleGenerateAi = async () => {
    if (!assessment) return;
    setExplaining(true);
    setError(null);
    try {
      const res = await api.requestAiExplanation(assessment.id, 'all');
      setAssessment({ ...assessment, aiExplanation: res.aiExplanation });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate explanation.');
    } finally {
      setExplaining(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-40 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        <div className="h-80 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
      </div>
    );
  }

  if (error && !assessment) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-[#0D1320] p-8 text-center">
        <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
        >
          Go Back
        </button>
      </div>
    );
  }

  if (!assessment) return null;

  const risk = assessment.riskSummary;
  const aiMap = new Map(
    (assessment.aiExplanation?.findingExplanations ?? []).map((item) => [item.findingId, item]),
  );

  return (
    <div className="space-y-8">
      {/* Actions bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenApp(assessment.applicationId)}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            App Details
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print View
          </button>
          <a
            href={`/api/v1/reports/${encodeURIComponent(assessment.id)}/pdf`}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF Report
          </a>
        </div>
      </div>

      {/* Report Header */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 sm:p-8 space-y-6 print-break-inside-avoid">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatPlatform(assessment.targetPlatform)}
              <span aria-hidden="true"> &middot; </span>
              {formatFramework(assessment.detectedFramework)}
              <span aria-hidden="true"> &middot; </span>
              Rule engine v{assessment.ruleEngineVersion}
              {assessment.isDemoSample && ' · Synthetic sample project'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1.5">
              {assessment.applicationName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Assessed {new Date(assessment.completedAt || assessment.createdAt).toLocaleString()}
              <span aria-hidden="true"> &middot; </span>
              Source: {assessment.submissionLabel}
            </p>
          </div>
          <div className="md:text-right shrink-0">
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">Overall classification</p>
            <div className="inline-block">
              <RiskLevelLabel level={risk?.level} />
            </div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-1">
              {risk?.readinessLabel}
            </p>
          </div>
        </div>

        {/* Counts Strip */}
        {risk && (
          <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-[#F8FAFC] dark:bg-[#090D16]">
            <div className="p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Pass</p>
              <p className="font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                {risk.counts.PASS}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Fail</p>
              <p className="font-mono text-2xl font-semibold text-red-700 dark:text-red-400 tabular-nums mt-1">
                {risk.counts.FAIL}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Needs review</p>
              <p className="font-mono text-2xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
                {risk.counts.NEEDS_REVIEW}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Not applicable</p>
              <p className="font-mono text-2xl font-semibold text-slate-600 dark:text-slate-300 tabular-nums mt-1">
                {risk.counts.NOT_APPLICABLE}
              </p>
            </div>
          </div>
        )}

        {/* Deterministic rationale */}
        {risk && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
            <div className="lg:col-span-7 space-y-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Risk Classification Rationale
              </h2>
              <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                {risk.reasons.map((reason) => (
                  <li key={reason}>- {reason}</li>
                ))}
              </ul>
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                {risk.methodologyNote}
              </p>
            </div>

            <div className="lg:col-span-5 space-y-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Open Findings by Severity
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((sev) => (
                  <div key={sev} className="py-1.5 flex items-center justify-between">
                    <SeverityText severity={sev} />
                    <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {risk.severityBreakdown[sev]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Optional Gemini Explanation Card */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 space-y-4 print-break-inside-avoid">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Plain-Language Explanation Summary
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Optional Gemini assistance explains rule-engine outputs only. It cannot alter statuses or invent policies.
            </p>
          </div>
          <button
            type="button"
            disabled={explaining}
            onClick={() => void handleGenerateAi()}
            className="no-print inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-blue-700/30 dark:border-blue-400/30 text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {explaining
              ? 'Generating...'
              : assessment.aiExplanation
                ? 'Regenerate Explanation'
                : 'Explain Findings'}
          </button>
        </div>

        {assessment.aiExplanation ? (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {assessment.aiExplanation.source === 'groq'
                ? `Generated by Groq (${assessment.aiExplanation.modelUsed})`
                : assessment.aiExplanation.source === 'gemini'
                  ? `Generated by legacy AI (${assessment.aiExplanation.modelUsed})`
                  : 'Deterministic rule-engine summary'}
              <span aria-hidden="true"> &middot; </span>
              {new Date(assessment.aiExplanation.generatedAt).toLocaleTimeString()}
            </p>
            {assessment.aiExplanation.fallbackReason && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {assessment.aiExplanation.fallbackReason}
              </p>
            )}
            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {assessment.aiExplanation.executiveSummary}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Uncertainty note: {assessment.aiExplanation.uncertaintyNote}
            </p>
            {assessment.aiExplanation.priorityActions.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                  Priority Next Steps
                </h3>
                <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
                  {assessment.aiExplanation.priorityActions.map((act) => (
                    <li key={act}>- {act}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400 pt-1">
            Click &ldquo;Explain Findings&rdquo; to generate a concise plain-language summary of these deterministic results. If Groq AI is unavailable, a clear deterministic summary is generated automatically.
          </p>
        )}
      </section>

      {/* Missing Information */}
      {assessment.missingInformation.length > 0 && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/20 p-5 space-y-2 print-break-inside-avoid">
          <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-300">
            Missing Evidence / Uninspected Files
          </h2>
          <ul className="space-y-1 text-xs text-amber-800 dark:text-amber-200/90">
            {assessment.missingInformation.map((item) => (
              <li key={item}>- {item}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Findings Filter & List */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
            {(['ALL', 'FAIL', 'NEEDS_REVIEW', 'PASS', 'NOT_APPLICABLE'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-[#0D1320] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st === 'ALL'
                  ? `All (${assessment.findings.length})`
                  : st === 'NEEDS_REVIEW'
                    ? `Needs review (${risk?.counts.NEEDS_REVIEW ?? 0})`
                    : st === 'NOT_APPLICABLE'
                      ? `N/A (${risk?.counts.NOT_APPLICABLE ?? 0})`
                      : `${st.charAt(0) + st.slice(1).toLowerCase()} (${risk?.counts[st] ?? 0})`}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter rules or categories..."
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1320] text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] divide-y divide-slate-200 dark:divide-slate-800">
          {filteredFindings.map((finding) => {
            const expanded = expandedIds.has(finding.id);
            const aiNote = aiMap.get(finding.id);
            return (
              <div key={finding.id} className="print-break-inside-avoid">
                <button
                  type="button"
                  onClick={() => toggleExpand(finding.id)}
                  className="w-full p-5 text-left flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors cursor-pointer"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {expanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <ComplianceStatusLabel status={finding.status} />
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
                        <SeverityText severity={finding.severity} />
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">&middot;</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {formatPlatform(finding.platform)} &middot; {finding.category}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mt-1">
                        {finding.title}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                        {finding.reason}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-slate-400 shrink-0 hidden sm:inline">
                    {finding.ruleId}
                  </span>
                </button>

                {expanded && (
                  <div className="px-5 pb-5 pl-12 space-y-4 text-sm">
                    <div>
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Recommended Action
                      </p>
                      <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                        {finding.remediationGuidance}
                      </p>
                    </div>

                    {aiNote && (
                      <div className="p-3.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/60 space-y-1.5">
                        <p className="text-xs font-semibold text-blue-800 dark:text-blue-300">
                          Plain-language note ({assessment.aiExplanation?.source === 'groq' ? 'Groq' : assessment.aiExplanation?.source === 'gemini' ? 'Legacy AI' : 'Fallback'})
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300">{aiNote.whyItMatters}</p>
                        {aiNote.practicalNextSteps.length > 0 && (
                          <ul className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5 pt-1">
                            {aiNote.practicalNextSteps.map((step) => (
                              <li key={step}>- {step}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {finding.evidenceLocations.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Evidence Trace ({finding.evidenceLocations.length})
                        </p>
                        <ul className="space-y-1 font-mono text-xs text-slate-600 dark:text-slate-400">
                          {finding.evidenceLocations.map((loc, idx) => (
                            <li key={`${finding.id}-loc-${idx}`} className="break-all">
                              {loc.filePath ? (
                                <>
                                  <span className="text-slate-900 dark:text-slate-200">
                                    {loc.filePath}
                                    {loc.lineNumber ? `:${loc.lineNumber}` : ''}
                                  </span>
                                  {' — '}
                                </>
                              ) : null}
                              <span>{loc.label}</span>
                              <span className="text-slate-400"> ({loc.sourceType.replace(/_/g, ' ')})</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        Policy: {finding.policyReference.title} &middot;{' '}
                        {finding.policyReference.verificationStatus.replace(/_/g, ' ')}
                      </span>
                      <a
                        href={finding.policyReference.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        Official source
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {filteredFindings.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No findings match the current filter.
            </div>
          )}
        </div>
      </section>

      {/* Disclaimer Footer */}
      <footer className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1320] p-5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        {APPREADY_DISCLAIMER}
      </footer>
    </div>
  );
}
