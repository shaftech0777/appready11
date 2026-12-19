import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, FileCode2, Github, Package, Upload } from 'lucide-react';
import { getVisibleQuestions } from '../../shared/questionnaire.ts';
import type {
  ApplicationRecord,
  QuestionnaireAnswers,
  QuestionnaireQuestion,
  RepositorySubmission,
  SampleProjectOption,
  TargetPlatform,
} from '../../shared/types.ts';
import { formatFramework, formatPlatform } from '../components/StatusBadge.tsx';
import { ErrorBanner, GhostButton, PrimaryButton, TextField } from '../components/ui/Primitives.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api } from '../lib/api.ts';

const CATEGORIES = [
  'Productivity & Utilities',
  'Finance & Banking',
  'Health & Fitness',
  'Social & Communication',
  'E-Commerce & Retail',
  'Education',
  'Media & Entertainment',
  'Developer Tools',
];

const STEPS = [
  'App Details',
  'Platform',
  'Questionnaire',
  'Source Code',
  'Review',
  'Start',
];

export function NewApplicationWizardPage() {
  const navigate = useNavigate();
  const { notify } = useToast();

  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [bundleId, setBundleId] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [targetPlatform, setTargetPlatform] = useState<TargetPlatform>('both');

  const [createdApp, setCreatedApp] = useState<ApplicationRecord | null>(null);
  const [questions, setQuestions] = useState<QuestionnaireQuestion[]>([]);
  const [answers, setAnswers] = useState<QuestionnaireAnswers>({});

  const [sourceTab, setSourceTab] = useState<'zip' | 'github' | 'sample'>('zip');
  const [samples, setSamples] = useState<SampleProjectOption[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [githubUrl, setGithubUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [repository, setRepository] = useState<RepositorySubmission | null>(null);
  const [includeAi, setIncludeAi] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.listSamples().then((r) => setSamples(r.samples)).catch(() => {});
  }, []);

  useEffect(() => {
    void api.getQuestionnaire(targetPlatform).then((r) => setQuestions(r.questions)).catch(() => {});
  }, [targetPlatform]);

  const visibleQuestions = getVisibleQuestions(targetPlatform, answers);

  const handleStepNext = async () => {
    setError(null);

    if (step === 0) {
      if (name.trim().length < 2) {
        setError('Application name must be at least 2 characters.');
        return;
      }
      if (description.trim().length < 5) {
        setError('Provide a short description of your app.');
        return;
      }
      setStep(1);
      return;
    }

    if (step === 1) {
      setBusy(true);
      try {
        if (!createdApp) {
          const res = await api.createApplication({
            name: name.trim(),
            bundleId: bundleId.trim() || undefined,
            category,
            description: description.trim(),
            targetPlatform,
          });
          setCreatedApp(res.application);
        } else {
          const res = await api.updateApplication(createdApp.id, { targetPlatform });
          setCreatedApp(res.application);
        }
        setStep(2);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save application.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (step === 2) {
      if (!createdApp) return;
      setBusy(true);
      try {
        await api.submitQuestionnaire(createdApp.id, answers);
        notify('Questionnaire saved.', 'success');
        setStep(3);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Please answer all required questions.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (step === 3) {
      setStep(4);
      return;
    }

    if (step === 4) {
      setStep(5);
    }
  };

  const handleUploadZip = async () => {
    if (!createdApp || !selectedFile) return;
    if (selectedFile.size > 15 * 1024 * 1024) {
      setError('Archive exceeds the 15 MB safety limit.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.uploadZip(createdApp.id, selectedFile);
      setRepository(res.repository);
      notify('ZIP archive inspected and attached.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ZIP upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitGitHub = async () => {
    if (!createdApp || !githubUrl.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.submitGitHub(createdApp.id, githubUrl.trim(), branch.trim() || undefined);
      setRepository(res.repository);
      notify('GitHub repository inspected and attached.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not inspect GitHub repository.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSample = async (sampleId: string) => {
    if (!createdApp) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.loadSampleProject(createdApp.id, sampleId);
      setRepository(res.repository);
      notify(`Loaded sample "${res.repository.label}".`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sample project.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartAssessment = async () => {
    if (!createdApp) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.startAssessment({
        applicationId: createdApp.id,
        submissionId: repository?.id ?? null,
        includeAiExplanation: includeAi,
      });
      notify('Assessment job started.', 'success');
      navigate(`/assessments/${encodeURIComponent(res.assessmentId)}/progress`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start assessment.');
    } finally {
      setBusy(false);
    }
  };

  const setAnswer = (id: string, value: string | boolean | string[]) => {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  };

  const toggleMulti = (id: string, option: string) => {
    const current = Array.isArray(answers[id]) ? (answers[id] as string[]) : [];
    const next = current.includes(option)
      ? current.filter((v) => v !== option)
      : [...current, option];
    setAnswer(id, next);
  };

  return (
    <WorkspaceLayout breadcrumb="Applications / New Assessment Wizard">
      <div className="max-w-4xl mx-auto space-y-6 animate-surface">
        <div>
          <h1 className="font-display text-3xl font-bold text-white tracking-tight">New Assessment</h1>
          <p className="mt-1 text-sm text-slate-400">
            Follow the six guided steps to evaluate your mobile app before store submission.
          </p>
        </div>

        {/* Stepper */}
        <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2" aria-label="Wizard steps">
          {STEPS.map((label, idx) => (
            <li
              key={label}
              className={`rounded-xl px-3 py-2 text-xs font-medium flex items-center gap-1.5 border ${
                idx === step
                  ? 'border-[#00E5FF]/50 bg-[#00E5FF]/12 text-[#00F0FF]'
                  : idx < step
                    ? 'border-[#00E676]/30 bg-[#00E676]/10 text-[#00E676]'
                    : 'border-slate-500/15 bg-slate-900/35 text-slate-400'
              }`}
            >
              <span className="tabular-nums shrink-0">
                {idx < step ? <Check className="w-3.5 h-3.5" /> : idx + 1}
              </span>
              <span className="truncate">{label}</span>
            </li>
          ))}
        </ol>

        {error && <ErrorBanner message={error} />}

        <div className="surface-card-glow rounded-3xl p-6 sm:p-8 space-y-6">
          {step === 0 && (
            <div className="space-y-4">
              <h2 className="font-display text-xl font-bold text-white">1. Application Details</h2>
              <TextField
                id="wiz-name"
                label="Application Name"
                placeholder="e.g., FieldPulse Mobile"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextField
                  id="wiz-bundle"
                  label="Bundle / Package ID (optional)"
                  placeholder="com.example.myapp"
                  value={bundleId}
                  onChange={(e) => setBundleId(e.target.value)}
                />
                <div className="space-y-1.5">
                  <label htmlFor="wiz-cat" className="block text-xs font-medium text-slate-300">Category</label>
                  <select
                    id="wiz-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="field-input w-full rounded-xl px-4 py-3 text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="wiz-desc" className="block text-xs font-medium text-slate-300">Short Description</label>
                <textarea
                  id="wiz-desc"
                  rows={3}
                  placeholder="Describe what your app does and who uses it..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="field-input w-full rounded-xl px-4 py-3 text-sm"
                  required
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="font-display text-xl font-bold text-white">2. Select Target Store</h2>
              <p className="text-sm text-slate-400">
                Questions and compliance rules automatically adapt to your selected platform.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                {[
                  { id: 'android' as const, title: 'Google Play', sub: 'Android Manifest, Gradle & Play checks' },
                  { id: 'ios' as const, title: 'Apple App Store', sub: 'Info.plist, PrivacyInfo & App Store checks' },
                  { id: 'both' as const, title: 'Both Stores', sub: 'Full cross-platform readiness evaluation' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTargetPlatform(opt.id)}
                    className={`rounded-2xl p-5 text-left border transition-colors cursor-pointer ${
                      targetPlatform === opt.id
                        ? 'border-[#00E5FF] bg-[#00E5FF]/12 text-white'
                        : 'border-slate-500/20 bg-slate-900/40 text-slate-300 hover:border-slate-400/40'
                    }`}
                  >
                    <div className="font-display font-semibold text-base text-white">{opt.title}</div>
                    <div className="text-xs text-slate-400 mt-1.5 leading-relaxed">{opt.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-white">3. Dynamic Questionnaire</h2>
                <p className="text-sm text-slate-400 mt-1">
                  Showing {visibleQuestions.length} relevant question{visibleQuestions.length === 1 ? '' : 's'} for {formatPlatform(targetPlatform)}. Unanswered questions are never assumed compliant.
                </p>
              </div>
              <div className="space-y-5 max-h-[54vh] overflow-y-auto pr-1">
                {visibleQuestions.map((q) => (
                  <fieldset key={q.id} className="surface-inset rounded-2xl p-5 space-y-3">
                    <legend className="text-sm font-semibold text-white">
                      {q.prompt} {q.required && <span className="text-rose-400">*</span>}
                    </legend>
                    {q.helpText && <p className="text-xs text-slate-400">{q.helpText}</p>}

                    {q.type === 'yes_no' && (
                      <div className="flex flex-wrap gap-2">
                        {[
                          { label: 'Yes', value: true },
                          { label: 'No', value: false },
                        ].map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => setAnswer(q.id, opt.value)}
                            className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                              answers[q.id] === opt.value
                                ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                                : 'border-slate-500/25 text-slate-300 hover:border-slate-400/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {q.type === 'single_choice' && (
                      <div className="flex flex-wrap gap-2">
                        {(q.options ?? []).map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setAnswer(q.id, opt.value)}
                            className={`px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer ${
                              answers[q.id] === opt.value
                                ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00F0FF]'
                                : 'border-slate-500/25 text-slate-300 hover:border-slate-400/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {q.type === 'multiple_choice' && (
                      <div className="flex flex-wrap gap-2">
                        {(q.options ?? []).map((opt) => {
                          const selected = Array.isArray(answers[q.id]) && (answers[q.id] as string[]).includes(opt.value);
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => toggleMulti(q.id, opt.value)}
                              className={`px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer ${
                                selected
                                  ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00F0FF]'
                                  : 'border-slate-500/25 text-slate-300 hover:border-slate-400/50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {q.type === 'text' && (
                      <input
                        type="text"
                        value={typeof answers[q.id] === 'string' ? (answers[q.id] as string) : ''}
                        onChange={(e) => setAnswer(q.id, e.target.value)}
                        className="field-input w-full rounded-xl px-4 py-2.5 text-sm"
                        placeholder="Enter details..."
                      />
                    )}
                  </fieldset>
                ))}
                {questions.length === 0 && (
                  <p className="text-sm text-slate-400">Loading dynamic questionnaire from backend...</p>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-white">4. Submit Source Code (Optional)</h2>
                <p className="text-sm text-slate-400 mt-1">
                  Uploaded archives are inspected statically and never executed. Skipping source code marks manifest checks as Needs Review.
                </p>
              </div>

              <div className="flex flex-wrap sm:inline-flex gap-1 rounded-xl p-1 surface-inset w-full sm:w-fit">
                {[
                  { id: 'zip' as const, label: 'ZIP Upload', icon: Upload },
                  { id: 'github' as const, label: 'Public GitHub', icon: Github },
                  { id: 'sample' as const, label: 'Sample Project', icon: Package },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSourceTab(t.id)}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        sourceTab === t.id ? 'bg-[#00E5FF]/15 text-[#00F0FF]' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {sourceTab === 'zip' && (
                <div className="surface-inset rounded-2xl p-6 text-center space-y-4 border-dashed border border-slate-500/35">
                  <FileCode2 className="w-8 h-8 text-[#00E5FF] mx-auto" />
                  <div className="text-sm text-slate-200">
                    {selectedFile ? selectedFile.name : 'Select a .zip source archive (max 15 MB)'}
                  </div>
                  <input
                    type="file"
                    accept=".zip,application/zip"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="block mx-auto text-xs text-slate-300 file:mr-3 file:rounded-full file:border-0 file:bg-slate-700 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-600 cursor-pointer"
                  />
                  <PrimaryButton
                    type="button"
                    loading={busy}
                    disabled={!selectedFile}
                    onClick={() => void handleUploadZip()}
                  >
                    Upload &amp; Inspect ZIP
                  </PrimaryButton>
                </div>
              )}

              {sourceTab === 'github' && (
                <div className="surface-inset rounded-2xl p-5 space-y-4">
                  <TextField
                    label="Public GitHub Repository URL"
                    placeholder="https://github.com/owner/repository"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                  />
                  <TextField
                    label="Branch (optional)"
                    placeholder="main"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  />
                  <PrimaryButton
                    type="button"
                    loading={busy}
                    disabled={!githubUrl.trim()}
                    onClick={() => void handleSubmitGitHub()}
                  >
                    Inspect Repository
                  </PrimaryButton>
                </div>
              )}

              {sourceTab === 'sample' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {samples.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleLoadSample(s.id)}
                      className="surface-inset rounded-2xl p-4 text-left hover:border-[#00E5FF]/40 transition-colors cursor-pointer"
                    >
                      <div className="font-semibold text-sm text-white">{s.name}</div>
                      <div className="text-xs text-[#00E676] mt-1">{formatPlatform(s.platform)}</div>
                      <p className="text-xs text-slate-400 mt-2 leading-relaxed">{s.description}</p>
                    </button>
                  ))}
                </div>
              )}

              {repository && (
                <div className="rounded-xl border border-[#00E676]/30 bg-[#00E676]/10 p-4 text-sm text-emerald-100">
                  Attached: <strong>{repository.label}</strong> ·{' '}
                  {formatFramework(repository.platformDetection.detectedFramework)} ·{' '}
                  {repository.inspectedFileCount} file(s) inspected
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="font-display text-xl font-bold text-white">5. Review Submission</h2>
              <div className="surface-inset rounded-2xl p-5 space-y-3 text-sm">
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                  <span className="text-slate-400">Application</span>
                  <span className="text-white font-medium break-words">{name}</span>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                  <span className="text-slate-400">Target Store</span>
                  <span className="text-white">{formatPlatform(targetPlatform)}</span>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                  <span className="text-slate-400">Category</span>
                  <span className="text-white">{category}</span>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                  <span className="text-slate-400">Questionnaire</span>
                  <span className="text-[#00E676]">Saved ({Object.keys(answers).length} answers)</span>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                  <span className="text-slate-400">Source Code</span>
                  <span className="text-white break-words">
                    {repository ? `${repository.label} (${formatFramework(repository.platformDetection.detectedFramework)})` : 'Questionnaire only'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <h2 className="font-display text-xl font-bold text-white">6. Start Assessment</h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Launch the deterministic compliance engine against your saved answers and submitted source code. You can optionally generate separate plain-language Groq AI explanations during the run.
              </p>
              <label className="surface-inset rounded-2xl p-4 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAi}
                  onChange={(e) => setIncludeAi(e.target.checked)}
                  className="mt-1 accent-[#00E676]"
                />
                <div>
                  <div className="text-sm font-semibold text-white">Include Groq AI explanations</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Explains findings in plain English without changing rule statuses, severities, or evidence.
                  </div>
                </div>
              </label>
              <PrimaryButton loading={busy} onClick={() => void handleStartAssessment()} className="w-full py-3.5 text-base">
                Run Compliance Assessment
              </PrimaryButton>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-500/15">
            <GhostButton
              type="button"
              onClick={() => (step === 0 ? navigate('/applications') : setStep((s) => s - 1))}
            >
              <ArrowLeft className="w-4 h-4" />
              {step === 0 ? 'Cancel' : 'Previous'}
            </GhostButton>
            {step < 5 && (
              <PrimaryButton type="button" loading={busy} onClick={() => void handleStepNext()}>
                {step === 3 && !repository ? 'Continue without source' : 'Continue'}
                <ArrowRight className="w-4 h-4" />
              </PrimaryButton>
            )}
          </div>
        </div>
      </div>
    </WorkspaceLayout>
  );
}
