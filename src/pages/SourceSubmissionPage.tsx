import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  FileArchive,
  GitBranch,
  Layers,
  Play,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  ApplicationRecord,
  RepositorySubmission,
  SampleProjectOption,
  TargetPlatform,
} from '../../shared/types.ts';
import {
  ErrorBanner,
  InfoBanner,
  PrimaryButton,
  SecondaryButton,
  SkeletonBlock,
  TextField,
} from '../components/ui/Primitives.tsx';
import { formatFramework, formatPlatform } from '../components/StatusBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api } from '../lib/api.ts';

const MAX_ZIP_BYTES = 15 * 1024 * 1024; // 15 MB matches backend limit

export function SourceSubmissionPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { authMode } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [application, setApplication] = useState<ApplicationRecord | null>(null);
  const [repositories, setRepositories] = useState<RepositorySubmission[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<RepositorySubmission | null>(null);
  const [samples, setSamples] = useState<SampleProjectOption[]>([]);
  const [hasQuestionnaire, setHasQuestionnaire] = useState(false);

  const [mode, setMode] = useState<'zip' | 'github' | 'sample'>('zip');
  const [dragOver, setDragOver] = useState(false);
  const [githubUrl, setGithubUrl] = useState('');
  const [githubBranch, setGithubBranch] = useState('');
  const [includeAi, setIncludeAi] = useState(true);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [overriding, setOverriding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [appRes, sampleRes] = await Promise.all([
        api.getApplication(id),
        api.listSamples().catch(() => ({ samples: [] as SampleProjectOption[] })),
      ]);
      setApplication(appRes.application);
      setRepositories(appRes.repositories);
      setSelectedRepo(appRes.repositories[0] || null);
      setHasQuestionnaire(Boolean(appRes.questionnaire));
      setSamples(sampleRes.samples);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load source submission workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [id]);

  const handleZipFile = async (file: File | undefined) => {
    if (!id || !file) return;
    setError(null);
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setError('Upload a .zip source archive containing your mobile project.');
      return;
    }
    if (file.size > MAX_ZIP_BYTES) {
      setError('ZIP archive exceeds the 15 MB upload limit. Remove build artifacts (node_modules, build/, Pods/) and try again.');
      return;
    }
    setUploading(true);
    try {
      const res = await api.uploadZip(id, file);
      setRepositories((prev) => [res.repository, ...prev]);
      setSelectedRepo(res.repository);
      notify(`Uploaded ${res.repository.fileCount} files (${res.repository.inspectedFileCount} inspected).`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload ZIP archive.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    void handleZipFile(e.dataTransfer.files?.[0]);
  };

  const handleGitHubSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    const trimmed = githubUrl.trim();
    if (!/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+/i.test(trimmed)) {
      setError('Enter a valid public GitHub repository URL (e.g., https://github.com/org/repo).');
      return;
    }
    setUploading(true);
    try {
      const res = await api.submitGitHub(id, trimmed, githubBranch.trim() || undefined);
      setRepositories((prev) => [res.repository, ...prev]);
      setSelectedRepo(res.repository);
      setGithubUrl('');
      setGithubBranch('');
      notify(`Ingested public repository (${res.repository.inspectedFileCount} files inspected).`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch public GitHub repository.');
    } finally {
      setUploading(false);
    }
  };

  const handleLoadSample = async (sampleId: string) => {
    if (!id) return;
    setError(null);
    setUploading(true);
    try {
      const res = await api.loadSampleProject(id, sampleId);
      setRepositories((prev) => [res.repository, ...prev]);
      setSelectedRepo(res.repository);
      notify('Sample fixture loaded for testing.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample project.');
    } finally {
      setUploading(false);
    }
  };

  const handlePlatformOverride = async (platform: TargetPlatform) => {
    if (!selectedRepo) return;
    setOverriding(true);
    setError(null);
    try {
      const res = await api.overrideRepoPlatform(selectedRepo.id, platform);
      setSelectedRepo(res.repository);
      setRepositories((prev) => prev.map((r) => (r.id === res.repository.id ? res.repository : r)));
      notify(`Platform override set to ${formatPlatform(platform)}.`, 'info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update platform override.');
    } finally {
      setOverriding(false);
    }
  };

  const handleStartAssessment = async () => {
    if (!id) return;
    setStarting(true);
    setError(null);
    try {
      const res = await api.startAssessment({
        applicationId: id,
        submissionId: selectedRepo?.id ?? null,
        includeAiExplanation: includeAi,
      });
      notify(res.deduplicated ? 'Opened existing active assessment job.' : 'Assessment started.', 'success');
      navigate(`/assessments/${encodeURIComponent(res.assessmentId)}/progress`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start compliance assessment.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <WorkspaceLayout breadcrumb={application ? `${application.name} / Source Code` : 'Source Code'}>
      <div className="max-w-4xl mx-auto space-y-6 animate-surface">
        <div>
          <Link
            to={id ? `/applications/${encodeURIComponent(id)}` : '/applications'}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-[#00E5FF] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to application
          </Link>
          <h1 className="font-display text-3xl font-bold text-white tracking-tight">
            Source Code &amp; Launch
          </h1>
          {application && (
            <p className="mt-1.5 text-sm text-slate-400">
              {application.name} · {formatPlatform(application.targetPlatform)} · Uploaded source files are inspected statically and never executed.
            </p>
          )}
        </div>

        {error && <ErrorBanner message={error} onRetry={loading ? () => void loadData() : undefined} />}

        {!loading && application && !hasQuestionnaire && (
          <InfoBanner tone="amber">
            You haven&apos;t completed the compliance questionnaire yet. You can still run a source-only assessment, though unanswered declarations will be marked <strong>Needs review</strong>.{' '}
            <Link to={`/applications/${encodeURIComponent(application.id)}/questionnaire`} className="underline font-semibold text-white">
              Complete questionnaire
            </Link>
          </InfoBanner>
        )}

        {loading ? (
          <SkeletonBlock className="h-64" />
        ) : !application ? (
          <ErrorBanner message="Application not found." />
        ) : (
          <>
            <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap gap-2 p-1 rounded-xl surface-inset w-full sm:w-fit">
                {[
                  { id: 'zip', label: 'ZIP Archive', icon: FileArchive },
                  { id: 'github', label: 'Public GitHub', icon: GitBranch },
                  ...(samples.length > 0 && authMode === 'demo'
                    ? [{ id: 'sample', label: 'Sample Fixture', icon: Layers }]
                    : []),
                ].map((item) => {
                  const Icon = item.icon;
                  const active = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMode(item.id as typeof mode)}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-[#00E5FF]/15 text-[#00F0FF]' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {mode === 'zip' && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  className={`rounded-2xl border-2 border-dashed p-6 sm:p-10 text-center transition-colors ${
                    dragOver
                      ? 'border-[#00F0FF] bg-[#00E5FF]/10'
                      : 'border-slate-500/30 bg-[#0A1628]/50 hover:border-[#00E5FF]/45'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".zip,application/zip"
                    className="sr-only"
                    id="zip-upload-input"
                    onChange={(e) => void handleZipFile(e.target.files?.[0])}
                  />
                  <div className="mx-auto w-12 h-12 rounded-2xl bg-[#00E5FF]/12 border border-[#00E5FF]/25 flex items-center justify-center text-[#00E5FF] mb-4">
                    <Upload className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-white">
                    Drop your mobile project `.zip` archive here
                  </p>
                  <p className="text-xs text-slate-400 mt-1.5">
                    Max 15 MB · Safe static extraction (AndroidManifest.xml, Gradle, Info.plist, PrivacyInfo.xcprivacy, package.json, pubspec.yaml)
                  </p>
                  <div className="mt-5">
                    <SecondaryButton
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {uploading ? 'Uploading & inspecting...' : 'Choose ZIP File'}
                    </SecondaryButton>
                  </div>
                </div>
              )}

              {mode === 'github' && (
                <form onSubmit={handleGitHubSubmit} className="space-y-4">
                  <TextField
                    id="github-url"
                    label="Public GitHub Repository URL"
                    placeholder="https://github.com/organization/mobile-app"
                    icon={<GitBranch className="w-4 h-4" />}
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    required
                  />
                  <TextField
                    id="github-branch"
                    label="Branch (optional — defaults to repository default branch)"
                    placeholder="main"
                    value={githubBranch}
                    onChange={(e) => setGithubBranch(e.target.value)}
                  />
                  <PrimaryButton type="submit" loading={uploading}>
                    Fetch &amp; Inspect Repository
                  </PrimaryButton>
                </form>
              )}

              {mode === 'sample' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {samples.map((sample) => (
                    <div key={sample.id} className="surface-inset rounded-xl p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-xs text-slate-400">
                          {formatPlatform(sample.platform)} · {formatFramework(sample.framework)} · {sample.fileCount} files
                        </div>
                        <h3 className="font-semibold text-white mt-1">{sample.name}</h3>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">{sample.description}</p>
                      </div>
                      <SecondaryButton
                        type="button"
                        disabled={uploading}
                        onClick={() => void handleLoadSample(sample.id)}
                        className="self-start py-2 text-xs"
                      >
                        Load Sample
                      </SecondaryButton>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Submission list & detected metadata */}
            {repositories.length > 0 && (
              <section className="surface-card rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold text-white">Submitted Sources</h2>
                  <button
                    type="button"
                    onClick={() => setSelectedRepo(null)}
                    className={`text-xs font-medium cursor-pointer ${
                      selectedRepo === null ? 'text-[#00F0FF]' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Run without source
                  </button>
                </div>

                <div className="space-y-2.5">
                  {repositories.map((repo) => {
                    const isSelected = selectedRepo?.id === repo.id;
                    return (
                      <button
                        key={repo.id}
                        type="button"
                        onClick={() => setSelectedRepo(repo)}
                        className={`w-full text-left rounded-xl p-4 border transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#00E5FF] bg-[#00E5FF]/10'
                            : 'border-slate-500/20 bg-[#0A1628]/55 hover:border-slate-400/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-semibold text-white">
                            {isSelected && <CheckCircle2 className="w-4 h-4 text-[#00E676] shrink-0" />}
                            <span>{repo.label}</span>
                          </div>
                          <span className="text-xs text-slate-400 tabular-nums">
                            {repo.inspectedFileCount} / {repo.fileCount} inspected
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-1.5 flex flex-wrap gap-x-2 gap-y-1">
                          <span>{formatFramework(repo.platformDetection.detectedFramework)}</span>
                          <span aria-hidden="true">·</span>
                          <span>Confidence: {repo.platformDetection.confidence.toLowerCase()}</span>
                          <span aria-hidden="true">·</span>
                          <span>{new Date(repo.createdAt).toLocaleString()}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedRepo && (
                  <div className="surface-inset rounded-xl p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-slate-300 font-medium">
                        Detected summary: <span className="text-white">{selectedRepo.platformDetection.summary}</span>
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-400">Override platform:</span>
                        {(['android', 'ios', 'both'] as TargetPlatform[]).map((plat) => (
                          <button
                            key={plat}
                            type="button"
                            disabled={overriding}
                            onClick={() => void handlePlatformOverride(plat)}
                            className={`px-2.5 py-1 rounded-lg font-medium border cursor-pointer transition-colors ${
                              selectedRepo.platformDetection.userOverridePlatform === plat
                                ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                                : 'border-slate-500/25 text-slate-300 hover:text-white'
                            }`}
                          >
                            {plat === 'both' ? 'Both' : plat === 'ios' ? 'iOS' : 'Android'}
                          </button>
                        ))}
                      </div>
                    </div>
                    {selectedRepo.warnings.length > 0 && (
                      <ul className="list-disc list-inside text-amber-200/90 space-y-1">
                        {selectedRepo.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Launch panel */}
            <section className="surface-card-glow rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-white">Ready to Evaluate</h2>
                <p className="text-xs text-slate-400">
                  Selected source:{' '}
                  <span className="text-slate-200 font-medium">
                    {selectedRepo ? selectedRepo.label : 'Questionnaire only (no source attached)'}
                  </span>
                </p>
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={includeAi}
                    onChange={(e) => setIncludeAi(e.target.checked)}
                    className="accent-[#00E676] w-3.5 h-3.5"
                  />
                  <Sparkles className="w-3.5 h-3.5 text-[#00E5FF]" />
                  Request Groq AI plain-language explanations (never overrides rule verdicts)
                </label>
              </div>
              <PrimaryButton type="button" loading={starting} onClick={() => void handleStartAssessment()}>
                <Play className="w-4 h-4" />
                Start Assessment
              </PrimaryButton>
            </section>
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
}
