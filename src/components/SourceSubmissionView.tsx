import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileArchive,
  Github,
  Play,
  Upload,
} from 'lucide-react';
import type {
  ApplicationRecord,
  RepositorySubmission,
  SampleProjectOption,
  TargetPlatform,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatFramework } from './StatusBadge.tsx';

interface SourceSubmissionViewProps {
  application: ApplicationRecord;
  onBack: () => void;
  onRunAssessment: (submissionId: string | null, includeAi: boolean) => void;
}

type TabId = 'sample' | 'zip' | 'github';

export function SourceSubmissionView({
  application,
  onBack,
  onRunAssessment,
}: SourceSubmissionViewProps) {
  const [tab, setTab] = useState<TabId>('sample');
  const [samples, setSamples] = useState<SampleProjectOption[]>([]);
  const [githubUrl, setGithubUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [includeAi, setIncludeAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repo, setRepo] = useState<RepositorySubmission | null>(null);

  useEffect(() => {
    void api.listSamples().then((res) => setSamples(res.samples)).catch(() => {});
  }, []);

  const handleLoadSample = async (sampleId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.loadSampleProject(application.id, sampleId);
      setRepo(res.repository);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sample project.');
    } finally {
      setBusy(false);
    }
  };

  const handleZipChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.uploadZip(application.id, file);
      setRepo(res.repository);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ZIP validation failed.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleGitHubSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.submitGitHub(application.id, githubUrl.trim(), branch.trim() || undefined);
      setRepo(res.repository);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to retrieve GitHub repository.');
    } finally {
      setBusy(false);
    }
  };

  const handleOverridePlatform = async (platform: TargetPlatform) => {
    if (!repo) return;
    try {
      const res = await api.overrideRepoPlatform(repo.id, platform);
      setRepo(res.repository);
    } catch {
      // Non-fatal
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to {application.name}
      </button>

      <div>
        <p className="text-xs font-medium text-blue-700 dark:text-blue-400">Step 3 of 3</p>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
          Submit Source Code for Inspection
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          AppReady AI inspects manifests, build configurations, and source indicators statically without executing uploaded code.
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
        {(
          [
            { id: 'sample', label: 'Sample Projects' },
            { id: 'zip', label: 'Upload ZIP Archive' },
            { id: 'github', label: 'Public GitHub URL' },
          ] as Array<{ id: TabId; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setError(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === item.id
                ? 'bg-white dark:bg-[#0D1320] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Panel */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6">
        {tab === 'sample' && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Load a synthetic sample project to run the full parser and deterministic rule engine immediately, or download its ZIP archive to test the upload flow.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {samples.map((sample) => (
                <div
                  key={sample.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-4 bg-[#F8FAFC] dark:bg-[#090D16]"
                >
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatFramework(sample.framework)} &middot; {sample.fileCount} files
                    </p>
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mt-1">
                      {sample.name}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                      {sample.description}
                    </p>
                    <ul className="mt-3 space-y-1 text-xs font-mono text-slate-500 dark:text-slate-400">
                      {sample.expectedHighlights.map((h) => (
                        <li key={h} className="truncate">- {h}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleLoadSample(sample.id)}
                      className="w-full py-2 px-3 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white disabled:opacity-60 cursor-pointer"
                    >
                      Load Sample
                    </button>
                    <a
                      href={`/api/v1/samples/${encodeURIComponent(sample.id)}/zip`}
                      className="w-full py-1.5 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .zip
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'zip' && (
          <div className="space-y-4">
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center cursor-pointer hover:border-blue-500 transition-colors bg-[#F8FAFC] dark:bg-[#090D16]">
              <FileArchive className="w-8 h-8 text-blue-700 dark:text-blue-400 mb-3" />
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {busy ? 'Validating archive...' : 'Select a .zip source archive'}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">
                Maximum 15 MB compressed &middot; Blocks path traversal, symlinks, and excessive decompression ratios &middot; Uploaded code is never executed.
              </span>
              <span className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900">
                <Upload className="w-3.5 h-3.5" />
                Choose ZIP File
              </span>
              <input
                type="file"
                accept=".zip,application/zip"
                disabled={busy}
                onChange={handleZipChange}
                className="sr-only"
              />
            </label>
          </div>
        )}

        {tab === 'github' && (
          <form onSubmit={handleGitHubSubmit} className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Only public <span className="font-mono text-xs">https://github.com/owner/repo</span> URLs are accepted. Private repositories require OAuth and are not requested via plaintext tokens.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="gh-url" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  Public GitHub Repository URL
                </label>
                <input
                  id="gh-url"
                  type="url"
                  required
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/owner/mobile-app"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D16] text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="gh-branch" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  Branch (optional)
                </label>
                <input
                  id="gh-branch"
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="default branch"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D16] text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <Github className="w-4 h-4" />
              {busy ? 'Inspecting Repository...' : 'Fetch & Inspect Repository'}
            </button>
          </form>
        )}

        {error && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
            {error}
          </p>
        )}
      </div>

      {/* Detection Confirmation */}
      {repo && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-[#0D1320] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {repo.label} ready for evaluation
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {formatFramework(repo.platformDetection.detectedFramework)}
                  <span aria-hidden="true"> &middot; </span>
                  Confidence: {repo.platformDetection.confidence}
                  <span aria-hidden="true"> &middot; </span>
                  {repo.inspectedFileCount} of {repo.fileCount} files inspected
                  {repo.commitSha ? ` · SHA ${repo.commitSha}` : ''}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
              <p className="font-semibold text-slate-700 dark:text-slate-300 mb-2">Detection signals</p>
              <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                {repo.platformDetection.signals.length > 0 ? (
                  repo.platformDetection.signals.map((sig) => <li key={sig}>- {sig}</li>)
                ) : (
                  <li>No clear framework indicators found.</li>
                )}
              </ul>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
              <p className="font-semibold text-slate-700 dark:text-slate-300 mb-2">Inspected files (sample)</p>
              <ul className="space-y-1 font-mono text-slate-600 dark:text-slate-400 max-h-28 overflow-y-auto">
                {repo.inventory.slice(0, 8).map((f) => (
                  <li key={f.path} className="truncate">{f.path}</li>
                ))}
              </ul>
            </div>
          </div>

          {repo.platformDetection.confidence !== 'HIGH' && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
              <span>Override platform classification:</span>
              {(['android', 'ios', 'both'] as TargetPlatform[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void handleOverridePlatform(p)}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {p === 'both' ? 'Both' : p.toUpperCase()}
                </button>
              ))}
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAi}
                onChange={(e) => setIncludeAi(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Also generate optional Gemini plain-language summary (if configured)
            </label>

            <button
              type="button"
              onClick={() => onRunAssessment(repo.id, includeAi)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Run Compliance Assessment
            </button>
          </div>
        </div>
      )}

      {/* Questionnaire-only fallback */}
      {!repo && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No source archive ready? You can run an assessment from questionnaire answers alone (missing file checks will return Needs review).
          </p>
          <button
            type="button"
            onClick={() => onRunAssessment(null, includeAi)}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Run Questionnaire-Only Assessment
          </button>
        </div>
      )}
    </div>
  );
}
