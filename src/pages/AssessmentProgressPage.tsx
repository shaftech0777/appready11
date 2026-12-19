import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import type { JobStatus, JobStepLog } from '../../shared/types.ts';
import { ErrorBanner, GhostButton, PrimaryButton } from '../components/ui/Primitives.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api } from '../lib/api.ts';

const PIPELINE_STAGES: Array<{ status: JobStatus; label: string }> = [
  { status: 'VALIDATING', label: 'Validating inputs & permissions' },
  { status: 'QUEUED', label: 'Queued for background worker' },
  { status: 'ANALYZING', label: 'Extracting static source evidence' },
  { status: 'EVALUATING', label: 'Running deterministic policy rule engine' },
  { status: 'GENERATING_EXPLANATIONS', label: 'Preparing optional AI explanations' },
  { status: 'GENERATING_REPORT', label: 'Compiling readiness summary & report' },
  { status: 'COMPLETED', label: 'Assessment completed' },
];

export function AssessmentProgressPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [status, setStatus] = useState<JobStatus>('PENDING');
  const [steps, setSteps] = useState<JobStepLog[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;

    const poll = async () => {
      try {
        const res = await api.getAssessmentStatus(id);
        if (!active) return;
        setPollError(null);
        setStatus(res.jobStatus);
        setSteps(res.jobSteps || []);
        if (res.jobStatus === 'FAILED') {
          setErrorMsg(res.errorMessage || 'The assessment job failed.');
          return;
        }
        if (res.jobStatus === 'COMPLETED') {
          return;
        }
        timerRef.current = window.setTimeout(() => void poll(), 1500);
      } catch (err) {
        if (!active) return;
        setPollError(err instanceof Error ? err.message : 'Unable to check assessment status.');
        timerRef.current = window.setTimeout(() => void poll(), 3000);
      }
    };

    void poll();
    return () => {
      active = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [id]);

  const activeStageIndex = Math.max(
    0,
    PIPELINE_STAGES.findIndex((s) => s.status === status),
  );
  const completedSet = new Set(steps.map((s) => s.status));

  return (
    <WorkspaceLayout breadcrumb="Assessment Progress">
      <div className="max-w-2xl mx-auto py-6 space-y-6 animate-surface">
        <div className="text-center space-y-2">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-[#00E5FF]/12 border border-[#00E5FF]/25 flex items-center justify-center">
            {status === 'COMPLETED' ? (
              <CheckCircle2 className="w-7 h-7 text-[#00E676]" />
            ) : status === 'FAILED' ? (
              <AlertCircle className="w-7 h-7 text-rose-400" />
            ) : (
              <Loader2 className="w-7 h-7 text-[#00F0FF] animate-spin" />
            )}
          </div>
          <h1 className="font-display text-3xl font-bold text-white tracking-tight">
            {status === 'COMPLETED'
              ? 'Assessment Ready'
              : status === 'FAILED'
                ? 'Assessment Interrupted'
                : 'Evaluating Readiness'}
          </h1>
          <p className="text-sm text-slate-400">
            {status === 'COMPLETED'
              ? 'Deterministic checks finished. Inspect evidence, findings, and recommendations.'
              : status === 'FAILED'
                ? 'Review the error details below and try running the assessment again.'
                : 'Static inspection and rule evaluation are running in the background.'}
          </p>
        </div>

        {pollError && <ErrorBanner message={pollError} />}
        {errorMsg && <ErrorBanner message={errorMsg} />}

        <div className="surface-card-glow rounded-3xl p-6 sm:p-8 space-y-4">
          {PIPELINE_STAGES.map((stage, idx) => {
            const logEntry = steps.find((s) => s.status === stage.status);
            const isDone = status === 'COMPLETED' || completedSet.has(stage.status) && stage.status !== status;
            const isCurrent = status !== 'COMPLETED' && status !== 'FAILED' && (stage.status === status || (status === 'PENDING' && idx === 0));
            const isFailed = status === 'FAILED' && idx === activeStageIndex;

            return (
              <div
                key={stage.status}
                className={`flex items-start gap-3.5 rounded-xl px-3.5 py-2.5 transition-colors ${
                  isCurrent ? 'bg-[#00E5FF]/10 border border-[#00E5FF]/25' : ''
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-[#00E676]" />
                  ) : isFailed ? (
                    <AlertCircle className="w-4 h-4 text-rose-400" />
                  ) : isCurrent ? (
                    <Loader2 className="w-4 h-4 text-[#00F0FF] animate-spin" />
                  ) : (
                    <span className="block w-4 h-4 rounded-full border border-slate-600" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className={`text-sm font-medium ${isDone || isCurrent ? 'text-white' : 'text-slate-500'}`}>
                    {stage.label}
                  </div>
                  {logEntry?.detail && (
                    <div className="text-xs text-slate-400 mt-0.5">{logEntry.detail}</div>
                  )}
                </div>
                {logEntry && (
                  <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                    {new Date(logEntry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {status === 'COMPLETED' && id && (
            <PrimaryButton type="button" onClick={() => navigate(`/assessments/${encodeURIComponent(id)}/results`)}>
              View Assessment Results
              <ArrowRight className="w-4 h-4" />
            </PrimaryButton>
          )}
          <Link to="/dashboard">
            <GhostButton type="button">Back to Dashboard</GhostButton>
          </Link>
        </div>
      </div>
    </WorkspaceLayout>
  );
}
