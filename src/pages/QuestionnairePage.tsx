import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck } from 'lucide-react';
import type { ApplicationRecord, QuestionnaireAnswers, QuestionnaireQuestion } from '../../shared/types.ts';
import { getVisibleQuestions, validateQuestionnaireAnswers } from '../../shared/questionnaire.ts';
import {
  ErrorBanner,
  GhostButton,
  InfoBanner,
  PrimaryButton,
  SkeletonBlock,
} from '../components/ui/Primitives.tsx';
import { formatPlatform } from '../components/StatusBadge.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api } from '../lib/api.ts';

export function QuestionnairePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [application, setApplication] = useState<ApplicationRecord | null>(null);
  const [answers, setAnswers] = useState<QuestionnaireAnswers>({});
  const [version, setVersion] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [missingIds, setMissingIds] = useState<string[]>([]);
  const [reviewMode, setReviewMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadData = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [appRes, qRes] = await Promise.all([
        api.getApplication(id),
        api.getApplicationQuestionnaire(id),
      ]);
      setApplication(appRes.application);
      setVersion(qRes.version);
      if (qRes.latestSubmission?.answers) {
        setAnswers({ ...qRes.latestSubmission.answers });
        setSavedNotice(
          `Loaded your previous responses from ${new Date(qRes.latestSubmission.submittedAt).toLocaleString()}.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load questionnaire.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [id]);

  const visibleQuestions = useMemo<QuestionnaireQuestion[]>(() => {
    if (!application) return [];
    return getVisibleQuestions(application.targetPlatform, answers);
  }, [application, answers]);

  const groupedQuestions = useMemo(() => {
    const groups: Array<{ name: string; items: QuestionnaireQuestion[] }> = [];
    for (const q of visibleQuestions) {
      let existing = groups.find((g) => g.name === q.stepGroup);
      if (!existing) {
        existing = { name: q.stepGroup, items: [] };
        groups.push(existing);
      }
      existing.items.push(q);
    }
    return groups;
  }, [visibleQuestions]);

  const answeredCount = useMemo(() => {
    return visibleQuestions.filter((q) => {
      const v = answers[q.id];
      if (v === undefined || v === null) return false;
      if (typeof v === 'string') return v.trim().length > 0;
      if (Array.isArray(v)) return v.length > 0;
      return true;
    }).length;
  }, [visibleQuestions, answers]);

  const setAnswer = (questionId: string, value: string | string[]) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    setMissingIds((prev) => prev.filter((item) => item !== questionId));
  };

  const toggleMultiOption = (questionId: string, optionValue: string) => {
    const current = Array.isArray(answers[questionId]) ? (answers[questionId] as string[]) : [];
    const exclusiveNone = optionValue === 'none' || optionValue === 'free_no_payments';
    let next: string[];
    if (current.includes(optionValue)) {
      next = current.filter((item) => item !== optionValue);
    } else if (exclusiveNone) {
      next = [optionValue];
    } else {
      next = [...current.filter((item) => item !== 'none' && item !== 'free_no_payments'), optionValue];
    }
    setAnswer(questionId, next);
  };

  const handleReview = () => {
    if (!application) return;
    const result = validateQuestionnaireAnswers(application.targetPlatform, answers);
    if (!result.valid) {
      setMissingIds(result.missingQuestionIds);
      setError(`Please answer the ${result.missingQuestionIds.length} required highlighted question(s) before reviewing.`);
      const firstId = result.missingQuestionIds[0];
      if (firstId) {
        document.getElementById(`question-${firstId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    setError(null);
    setMissingIds([]);
    setReviewMode(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async () => {
    if (!id || !application) return;
    const result = validateQuestionnaireAnswers(application.targetPlatform, answers);
    if (!result.valid) {
      setReviewMode(false);
      setMissingIds(result.missingQuestionIds);
      setError('Some required questions are unanswered.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const visibleSet = new Set(visibleQuestions.map((q) => q.id));
      const filteredAnswers: QuestionnaireAnswers = {};
      for (const [k, v] of Object.entries(answers)) {
        if (visibleSet.has(k)) filteredAnswers[k] = v;
      }
      await api.submitQuestionnaire(id, filteredAnswers);
      notify('Questionnaire saved. Continue by submitting source code.', 'success');
      navigate(`/applications/${encodeURIComponent(id)}/source`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save questionnaire.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatAnswerSummary = (q: QuestionnaireQuestion): string => {
    const val = answers[q.id];
    if (val === undefined || val === null || val === '') return 'Not answered';
    if (Array.isArray(val)) {
      return val
        .map((item) => q.options?.find((o) => o.value === item)?.label || item)
        .join(', ');
    }
    if (q.type === 'yes_no') return val === 'yes' || val === true ? 'Yes' : 'No';
    if (q.options) return q.options.find((o) => o.value === String(val))?.label || String(val);
    return String(val);
  };

  const progressPct = visibleQuestions.length > 0 ? Math.round((answeredCount / visibleQuestions.length) * 100) : 0;

  return (
    <WorkspaceLayout breadcrumb={application ? `${application.name} / Questionnaire` : 'Questionnaire'}>
      <div className="max-w-4xl mx-auto space-y-6 animate-surface">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              to={id ? `/applications/${encodeURIComponent(id)}` : '/applications'}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-[#00E5FF] mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to application
            </Link>
            <h1 className="font-display text-3xl font-bold text-white tracking-tight">
              Compliance Questionnaire
            </h1>
            {application && (
              <p className="mt-1.5 text-sm text-slate-400">
                {application.name} · {formatPlatform(application.targetPlatform)}
                {version ? ` · v${version}` : ''}
              </p>
            )}
          </div>
          {!loading && visibleQuestions.length > 0 && (
            <div className="text-right tabular-nums">
              <div className="text-sm font-semibold text-white">
                {answeredCount} / {visibleQuestions.length} answered
              </div>
              <div className="text-xs text-slate-400">{progressPct}% complete</div>
            </div>
          )}
        </div>

        {!loading && visibleQuestions.length > 0 && (
          <div className="h-1.5 rounded-full bg-slate-800/80 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#00F0FF] to-[#00E676] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {savedNotice && <InfoBanner tone="cyan">{savedNotice}</InfoBanner>}
        {error && <ErrorBanner message={error} onRetry={loading ? () => void loadData() : undefined} />}

        {loading ? (
          <div className="space-y-4">
            <SkeletonBlock className="h-32" />
            <SkeletonBlock className="h-44" />
            <SkeletonBlock className="h-36" />
          </div>
        ) : !application ? (
          <ErrorBanner message="Application not found." />
        ) : reviewMode ? (
          <div className="surface-card-glow rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#00E676]/15 border border-[#00E676]/25 flex items-center justify-center text-[#00E676] shrink-0">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-white">Review Your Responses</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Confirm these declarations before saving. You can update them anytime before running a new assessment.
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-500/15 border-y border-slate-500/15">
              {visibleQuestions.map((q) => (
                <div key={q.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-sm">
                  <span className="text-slate-300 sm:max-w-[60%]">{q.prompt}</span>
                  <span className="font-medium text-white sm:text-right">{formatAnswerSummary(q)}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <GhostButton type="button" onClick={() => setReviewMode(false)}>
                <ArrowLeft className="w-4 h-4" />
                Edit responses
              </GhostButton>
              <PrimaryButton type="button" loading={submitting} onClick={() => void handleSubmit()}>
                <CheckCircle2 className="w-4 h-4" />
                Save &amp; Continue to Source Code
              </PrimaryButton>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedQuestions.map((group) => (
              <section key={group.name} className="surface-card rounded-2xl p-6 sm:p-7 space-y-6">
                <h2 className="font-display text-lg font-semibold text-white border-b border-slate-500/15 pb-3">
                  {group.name}
                </h2>
                <div className="space-y-6">
                  {group.items.map((q) => {
                    const isMissing = missingIds.includes(q.id);
                    const value = answers[q.id];

                    return (
                      <div
                        key={q.id}
                        id={`question-${q.id}`}
                        className={`rounded-xl p-4 transition-colors ${
                          isMissing
                            ? 'bg-rose-500/8 border border-rose-400/45'
                            : 'border border-transparent'
                        }`}
                      >
                        <div className="text-sm font-medium text-white leading-snug">
                          {q.prompt}
                          {q.required && <span className="text-[#00E5FF] ml-1" aria-hidden="true">*</span>}
                        </div>
                        {q.helpText && (
                          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{q.helpText}</p>
                        )}

                        <div className="mt-3">
                          {q.type === 'yes_no' && (
                            <div className="flex flex-wrap gap-2.5">
                              {[
                                { val: 'yes', label: 'Yes' },
                                { val: 'no', label: 'No' },
                              ].map((opt) => {
                                const selected = String(value) === opt.val;
                                return (
                                  <button
                                    key={opt.val}
                                    type="button"
                                    onClick={() => setAnswer(q.id, opt.val)}
                                    className={`px-5 py-2.5 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                                      selected
                                        ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00F0FF]'
                                        : 'border-slate-500/25 bg-[#0A1628]/70 text-slate-300 hover:border-slate-400/45 hover:text-white'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {q.type === 'single_choice' && q.options && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {q.options.map((opt) => {
                                const selected = String(value) === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setAnswer(q.id, opt.value)}
                                    className={`text-left px-4 py-3 rounded-xl text-sm border transition-colors cursor-pointer ${
                                      selected
                                        ? 'border-[#00E5FF] bg-[#00E5FF]/14 text-white'
                                        : 'border-slate-500/25 bg-[#0A1628]/65 text-slate-300 hover:border-slate-400/45 hover:text-white'
                                    }`}
                                  >
                                    <div className="font-medium">{opt.label}</div>
                                    {opt.description && (
                                      <div className="text-xs text-slate-400 mt-0.5">{opt.description}</div>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {q.type === 'multiple_choice' && q.options && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {q.options.map((opt) => {
                                const arr = Array.isArray(value) ? value : [];
                                const selected = arr.includes(opt.value);
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => toggleMultiOption(q.id, opt.value)}
                                    className={`text-left px-4 py-3 rounded-xl text-sm border flex items-center gap-3 transition-colors cursor-pointer ${
                                      selected
                                        ? 'border-[#00E676] bg-[#00E676]/12 text-white'
                                        : 'border-slate-500/25 bg-[#0A1628]/65 text-slate-300 hover:border-slate-400/45 hover:text-white'
                                    }`}
                                  >
                                    <span
                                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 text-[10px] font-bold ${
                                        selected
                                          ? 'border-[#00E676] bg-[#00E676] text-[#061420]'
                                          : 'border-slate-500'
                                      }`}
                                      aria-hidden="true"
                                    >
                                      {selected ? '✓' : ''}
                                    </span>
                                    <span>{opt.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {q.type === 'text' && (
                            <textarea
                              rows={3}
                              value={typeof value === 'string' ? value : ''}
                              onChange={(e) => setAnswer(q.id, e.target.value)}
                              placeholder={q.placeholder || 'Provide details...'}
                              className="field-input w-full rounded-xl p-3.5 text-sm resize-y"
                            />
                          )}
                        </div>

                        {isMissing && (
                          <p className="mt-2 text-xs text-rose-300" role="alert">
                            This question is required.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <Link
                to={`/applications/${encodeURIComponent(application.id)}/source`}
                className="text-sm text-slate-400 hover:text-white"
              >
                Skip to source submission for now
              </Link>
              <PrimaryButton type="button" onClick={handleReview}>
                Review Responses
                <ArrowRight className="w-4 h-4" />
              </PrimaryButton>
            </div>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
