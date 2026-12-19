import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  Edit3,
  FileCode2,
  Play,
  Trash2,
} from 'lucide-react';
import type { TargetPlatform } from '../../shared/types.ts';
import { formatFramework, formatPlatform, RiskLevelLabel } from '../components/StatusBadge.tsx';
import { ErrorBanner, GhostButton, PrimaryButton, SkeletonBlock, TextField } from '../components/ui/Primitives.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api, type ApplicationDetailResponse } from '../lib/api.ts';

export function ApplicationDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [detail, setDetail] = useState<ApplicationDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBundle, setEditBundle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPlatform, setEditPlatform] = useState<TargetPlatform>('both');
  const [savingEdit, setSavingEdit] = useState(false);
  const [starting, setStarting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getApplication(id);
      setDetail(res);
      setEditName(res.application.name);
      setEditBundle(res.application.bundleId || '');
      setEditCategory(res.application.category);
      setEditDescription(res.application.description);
      setEditPlatform(res.application.targetPlatform);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load application details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) void load();
  }, [id]);

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingEdit(true);
    try {
      await api.updateApplication(detail.application.id, {
        name: editName.trim(),
        bundleId: editBundle.trim(),
        category: editCategory.trim(),
        description: editDescription.trim(),
        targetPlatform: editPlatform,
      });
      notify('Application updated.', 'success');
      setEditing(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update application.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRunAssessment = async (submissionId: string | null, includeAi = false) => {
    if (!detail) return;
    setStarting(true);
    try {
      const res = await api.startAssessment({
        applicationId: detail.application.id,
        submissionId,
        includeAiExplanation: includeAi,
      });
      notify(res.deduplicated ? 'Opened active assessment job.' : 'Assessment started.', 'success');
      navigate(`/assessments/${encodeURIComponent(res.assessmentId)}/progress`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to start assessment.', 'error');
    } finally {
      setStarting(false);
    }
  };

  const handleDelete = async () => {
    if (!detail) return;
    try {
      await api.deleteApplication(detail.application.id);
      notify('Application deleted.', 'success');
      navigate('/applications', { replace: true });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete application.', 'error');
    }
  };

  const app = detail?.application;
  const latestRepo = detail?.repositories[0] ?? null;

  return (
    <WorkspaceLayout breadcrumb={app ? `Applications / ${app.name}` : 'Application'}>
      <div className="space-y-6 animate-surface">
        <Link to="/applications" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="w-4 h-4" />
          Back to applications
        </Link>

        {error && <ErrorBanner message={error} onRetry={() => void load()} />}

        {loading ? (
          <div className="space-y-4">
            <SkeletonBlock className="h-32" />
            <SkeletonBlock className="h-56" />
          </div>
        ) : app && detail ? (
          <>
            <div className="surface-card-glow rounded-3xl p-5 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl min-w-0">
                <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                  <span>{formatPlatform(app.targetPlatform)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{app.category}</span>
                  {app.bundleId && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono break-all sm:break-normal">{app.bundleId}</span>
                    </>
                  )}
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white break-words">{app.name}</h1>
                <p className="text-sm text-slate-300 leading-relaxed">{app.description}</p>
                <div className="pt-1">
                  <RiskLevelLabel level={app.latestRiskLevel} />
                </div>
              </div>

              <div className="flex flex-wrap gap-3 shrink-0">
                <PrimaryButton
                  loading={starting}
                  onClick={() => void handleRunAssessment(latestRepo?.id ?? null, true)}
                >
                  <Play className="w-4 h-4" />
                  Run Assessment
                </PrimaryButton>
                <GhostButton onClick={() => setEditing(true)}>
                  <Edit3 className="w-4 h-4" />
                  Edit
                </GhostButton>
                <GhostButton
                  onClick={() => setConfirmDelete(true)}
                  className="text-rose-300 hover:text-rose-200 hover:border-rose-400/40"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </GhostButton>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Link
                to={`/applications/${encodeURIComponent(app.id)}/questionnaire`}
                className="surface-card rounded-2xl p-6 hover:border-[#00E5FF]/40 transition-colors flex items-start justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="w-10 h-10 rounded-xl bg-[#00E5FF]/10 border border-[#00E5FF]/20 flex items-center justify-center text-[#00E5FF] mb-3">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <h2 className="font-display text-lg font-semibold text-white">Compliance Questionnaire</h2>
                  <p className="text-sm text-slate-400">
                    {detail.questionnaire
                      ? `Last submitted ${new Date(detail.questionnaire.submittedAt).toLocaleString()}`
                      : 'Not completed yet — answer required privacy and store declarations.'}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-500 mt-2" />
              </Link>

              <Link
                to={`/applications/${encodeURIComponent(app.id)}/source`}
                className="surface-card rounded-2xl p-6 hover:border-[#00E5FF]/40 transition-colors flex items-start justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="w-10 h-10 rounded-xl bg-[#00E676]/10 border border-[#00E676]/25 flex items-center justify-center text-[#00E676] mb-3">
                    <FileCode2 className="w-5 h-5" />
                  </div>
                  <h2 className="font-display text-lg font-semibold text-white">Source Code Submission</h2>
                  <p className="text-sm text-slate-400">
                    {latestRepo
                      ? `${latestRepo.label} · ${formatFramework(latestRepo.platformDetection.detectedFramework)} (${latestRepo.inspectedFileCount} files inspected)`
                      : 'Upload a .zip archive, link a public GitHub repo, or load a sample project.'}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-500 mt-2" />
              </Link>
            </div>

            {/* Assessment History for this Application */}
            <section className="surface-card rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-500/15">
                <h2 className="font-display text-base font-semibold text-white">
                  Assessment History ({detail.assessments.length})
                </h2>
              </div>
              {detail.assessments.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  No assessments have been run for this application yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-500/10">
                  {detail.assessments.map((asm) => (
                    <Link
                      key={asm.id}
                      to={
                        asm.jobStatus === 'COMPLETED'
                          ? `/assessments/${encodeURIComponent(asm.id)}/results`
                          : `/assessments/${encodeURIComponent(asm.id)}/progress`
                      }
                      className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors"
                    >
                      <div>
                        <div className="text-sm font-medium text-white">{asm.submissionLabel}</div>
                        <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                          {new Date(asm.createdAt).toLocaleString()} · {asm.findingCount} findings · {asm.evidenceCount} evidence items
                        </div>
                      </div>
                      <RiskLevelLabel level={asm.riskSummary?.level} />
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}

        {editing && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <form onSubmit={handleSaveEdit} className="surface-card-glow rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-4">
              <h2 className="font-display text-xl font-bold text-white">Edit Application</h2>
              <TextField label="Application Name" value={editName} onChange={(e) => setEditName(e.target.value)} required />
              <TextField label="Bundle / Package ID" value={editBundle} onChange={(e) => setEditBundle(e.target.value)} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TextField label="Category" value={editCategory} onChange={(e) => setEditCategory(e.target.value)} required />
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Target Platform</label>
                  <select
                    value={editPlatform}
                    onChange={(e) => setEditPlatform(e.target.value as TargetPlatform)}
                    className="field-input w-full rounded-xl px-4 py-3 text-sm"
                  >
                    <option value="android">Android (Google Play)</option>
                    <option value="ios">iOS (App Store)</option>
                    <option value="both">Both Stores</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Description</label>
                <textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={3}
                  required
                  className="field-input w-full rounded-xl px-4 py-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setEditing(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white cursor-pointer">
                  Cancel
                </button>
                <PrimaryButton type="submit" loading={savingEdit}>Save Changes</PrimaryButton>
              </div>
            </form>
          </div>
        )}

        {confirmDelete && app && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="surface-card-glow rounded-3xl p-6 max-w-md w-full space-y-4">
              <h2 className="font-display text-xl font-bold text-white">Delete {app.name}?</h2>
              <p className="text-sm text-slate-300">
                All questionnaire answers, repository submissions, and assessment reports for this application will be removed.
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setConfirmDelete(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="rounded-full px-5 py-2 text-sm font-bold bg-rose-500 hover:bg-rose-400 text-white cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
