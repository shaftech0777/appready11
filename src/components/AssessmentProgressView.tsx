import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import type { JobStatus, JobStepLog } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

interface AssessmentProgressViewProps {
  assessmentId: string;
  onComplete: (assessmentId: string) => void;
  onBack: () => void;
}

const ORDERED_STAGES: Array<{ status: JobStatus; label: string }> = [
  { status: 'PENDING', label: 'Submission received' },
  { status: 'VALIDATING', label: 'Input validation' },
  { status: 'QUEUED', label: 'Queued for analysis' },
  { status: 'ANALYZING', label: 'Source inspection & evidence extraction' },
  { status: 'EVALUATING', label: 'Deterministic policy evaluation' },
  { status: 'GENERATING_REPORT', label: 'Report & risk compilation' },
  { status: 'COMPLETED', label: 'Assessment complete' },
];

export function AssessmentProgressView({
  assessmentId,
  onComplete,
  onBack,
}: AssessmentProgressViewProps) {
  const [status, setStatus] = useState<JobStatus>('PENDING');
  const [steps, setSteps] = useState<JobStepLog[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      try {
        const res = await api.getAssessmentStatus(assessmentId);
        if (!active) return;
        setStatus(res.jobStatus);
        setSteps(res.jobSteps);
        if (res.jobStatus === 'COMPLETED') {
          timer = setTimeout(() => {
            if (active) onComplete(assessmentId);
          }, 450);
          return;
        }
        if (res.jobStatus === 'FAILED') {
          setError(res.errorMessage || 'Assessment pipeline failed.');
          return;
        }
        timer = setTimeout(() => void poll(), 400);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to check assessment status.');
      }
    };

    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [assessmentId, onComplete]);

  const completedStatuses = new Set(steps.map((s) => s.status));

  return (
    <div className="max-w-2xl mx-auto py-8 space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Running Compliance Assessment
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Job ID: <span className="font-mono text-xs">{assessmentId}</span>
            </p>
          </div>
          {status !== 'COMPLETED' && status !== 'FAILED' && (
            <Loader2 className="w-5 h-5 text-blue-700 dark:text-blue-400 animate-spin shrink-0 mt-1" />
          )}
          {status === 'COMPLETED' && (
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-1" />
          )}
          {status === 'FAILED' && (
            <AlertCircle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-1" />
          )}
        </div>

        <ol className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
          {ORDERED_STAGES.map((stage) => {
            const log = steps.find((s) => s.status === stage.status);
            const isCurrent = status === stage.status && status !== 'COMPLETED' && status !== 'FAILED';
            const isDone = completedStatuses.has(stage.status) && !isCurrent;
            return (
              <li key={stage.status} className="py-3.5 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                  ) : isCurrent ? (
                    <Loader2 className="w-4 h-4 text-blue-700 dark:text-blue-400 animate-spin mt-0.5 shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 text-slate-300 dark:text-slate-600 mt-0.5 shrink-0" />
                  )}
                  <div>
                    <p
                      className={`text-sm font-medium ${
                        isDone || isCurrent
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {log?.label || stage.label}
                    </p>
                  </div>
                </div>
                {log && (
                  <span className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        {error && (
          <div className="space-y-3">
            <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Return to Application
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
