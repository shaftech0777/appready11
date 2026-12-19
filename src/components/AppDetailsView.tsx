import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ClipboardList,
  FileArchive,
  Play,
  Trash2,
} from 'lucide-react';
import { api, type ApplicationDetailResponse } from '../lib/api.ts';
import { RiskLevelLabel, formatFramework, formatPlatform } from './StatusBadge.tsx';

interface AppDetailsViewProps {
  applicationId: string;
  onBack: () => void;
  onOpenQuestionnaire: (detail: ApplicationDetailResponse) => void;
  onOpenSourceUpload: (detail: ApplicationDetailResponse) => void;
  onRunAssessment: (appId: string, submissionId: string | null) => void;
  onOpenAssessment: (assessmentId: string) => void;
  onDeleted: () => void;
}

export function AppDetailsView({
  applicationId,
  onBack,
  onOpenQuestionnaire,
  onOpenSourceUpload,
  onRunAssessment,
  onOpenAssessment,
  onDeleted,
}: AppDetailsViewProps) {
  const [detail, setDetail] = useState<ApplicationDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setLoading(true);
    void api
      .getApplication(applicationId)
      .then((res) => setDetail(res))
      .finally(() => setLoading(false));
  }, [applicationId]);

  if (loading || !detail) {
    return <div className="h-64 rounded-xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />;
  }

  const { application, questionnaire, repositories, assessments } = detail;
  const latestRepo = repositories[0] ?? null;

  const handleDelete = async () => {
    await api.deleteApplication(application.id);
    onDeleted();
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Dashboard
        </button>

        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Application
          </button>
        ) : (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-red-700 dark:text-red-400">Delete permanently?</span>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="px-2.5 py-1 rounded bg-red-600 text-white font-medium cursor-pointer"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* App Header */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 sm:p-8 flex flex-col md:flex-row md:items-start justify-between gap-6">
        <div className="space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {formatPlatform(application.targetPlatform)}
            <span aria-hidden="true"> &middot; </span>
            {application.category}
            {application.bundleId ? ` · ${application.bundleId}` : ''}
            {application.isDemoSample ? ' · Sample project' : ''}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {application.name}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {application.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onRunAssessment(application.id, latestRepo?.id ?? null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Run Assessment
          </button>
        </div>
      </div>

      {/* Workflow Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ClipboardList className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Dynamic Questionnaire
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
              {questionnaire
                ? `Completed ${new Date(questionnaire.submittedAt).toLocaleString()} (v${questionnaire.version}).`
                : 'Not submitted yet. Answer compliance questions to improve rule accuracy.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenQuestionnaire(detail)}
            className="self-start px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {questionnaire ? 'Update Answers' : 'Start Questionnaire'}
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <FileArchive className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Source Code Submissions
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
              {latestRepo
                ? `Latest: ${latestRepo.label} (${formatFramework(latestRepo.platformDetection.detectedFramework)}, ${latestRepo.inspectedFileCount} files inspected).`
                : 'No ZIP archive or public GitHub repository uploaded yet.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenSourceUpload(detail)}
            className="self-start px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {latestRepo ? 'Upload New Version / Sample' : 'Submit Source Code'}
          </button>
        </div>
      </div>

      {/* Assessment History */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          Assessment History ({assessments.length})
        </h2>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Risk level</th>
                <th className="py-3 px-4 text-right">Pass / Fail / Review</th>
                <th className="py-3 px-4 text-right">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {assessments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap font-mono text-xs tabular-nums">
                    {new Date(a.createdAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{a.submissionLabel}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <RiskLevelLabel level={a.riskSummary?.level} />
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {a.riskSummary
                      ? `${a.riskSummary.counts.PASS} / ${a.riskSummary.counts.FAIL} / ${a.riskSummary.counts.NEEDS_REVIEW}`
                      : '-'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenAssessment(a.id)}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Open report
                    </button>
                  </td>
                </tr>
              ))}
              {assessments.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No assessments executed for this app yet.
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
