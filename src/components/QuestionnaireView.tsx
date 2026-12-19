import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2 } from 'lucide-react';
import {
  getVisibleQuestions,
  validateQuestionnaireAnswers,
} from '../../shared/questionnaire.ts';
import type {
  ApplicationRecord,
  QuestionnaireAnswers,
  QuestionnaireQuestion,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';

interface QuestionnaireViewProps {
  application: ApplicationRecord;
  initialAnswers?: QuestionnaireAnswers;
  onBack: () => void;
  onSaved: (answers: QuestionnaireAnswers) => void;
}

export function QuestionnaireView({
  application,
  initialAnswers,
  onBack,
  onSaved,
}: QuestionnaireViewProps) {
  const [answers, setAnswers] = useState<QuestionnaireAnswers>(initialAnswers ?? {});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [reviewMode, setReviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleQuestions = useMemo(
    () => getVisibleQuestions(application.targetPlatform, answers),
    [application.targetPlatform, answers],
  );

  const safeIndex = Math.min(currentIndex, Math.max(0, visibleQuestions.length - 1));
  const current: QuestionnaireQuestion | undefined = visibleQuestions[safeIndex];
  const progressPct =
    visibleQuestions.length > 0
      ? Math.round(((reviewMode ? visibleQuestions.length : safeIndex + 1) / visibleQuestions.length) * 100)
      : 0;

  const setAnswer = (questionId: string, val: string | string[]) => {
    setAnswers((prev) => ({ ...prev, [questionId]: val }));
    setError(null);
  };

  const toggleMultiOption = (questionId: string, value: string) => {
    setAnswers((prev) => {
      const existing = Array.isArray(prev[questionId]) ? (prev[questionId] as string[]) : [];
      // Exclusive options like 'none' or 'free_no_payments'
      if (value === 'none' || value === 'free_no_payments') {
        return { ...prev, [questionId]: [value] };
      }
      const cleaned = existing.filter((v) => v !== 'none' && v !== 'free_no_payments');
      const next = cleaned.includes(value)
        ? cleaned.filter((v) => v !== value)
        : [...cleaned, value];
      return { ...prev, [questionId]: next };
    });
    setError(null);
  };

  const isCurrentAnswered = (q: QuestionnaireQuestion): boolean => {
    if (!q.required) return true;
    const val = answers[q.id];
    if (val === undefined || val === null) return false;
    if (typeof val === 'string') return val.trim().length > 0;
    if (Array.isArray(val)) return val.length > 0;
    return true;
  };

  const handleNext = () => {
    if (!current) return;
    if (!isCurrentAnswered(current)) {
      setError('Please answer this required question before continuing.');
      return;
    }
    setError(null);
    if (safeIndex + 1 >= visibleQuestions.length) {
      setReviewMode(true);
    } else {
      setCurrentIndex(safeIndex + 1);
    }
  };

  const handleSubmit = async () => {
    const check = validateQuestionnaireAnswers(application.targetPlatform, answers);
    if (!check.valid) {
      setError('One or more required questions still need an answer.');
      const firstMissingIdx = visibleQuestions.findIndex((q) => check.missingQuestionIds.includes(q.id));
      if (firstMissingIdx >= 0) {
        setReviewMode(false);
        setCurrentIndex(firstMissingIdx);
      }
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await api.submitQuestionnaire(application.id, answers);
      onSaved(answers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save questionnaire answers.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {application.name}
        </button>
        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          {reviewMode ? 'Review' : `Question ${safeIndex + 1} of ${visibleQuestions.length}`}
        </span>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Step 2 of 3 &middot; Dynamic Compliance Questionnaire</span>
          <span className="font-mono tabular-nums">{progressPct}%</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-blue-700 dark:bg-blue-500 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Conversational Bubble Card */}
      {!reviewMode && current && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 sm:p-8 space-y-6">
          {/* AppReady prompt bubble */}
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              {current.stepGroup}
              {current.required ? ' · Required' : ' · Optional'}
            </p>
            <div className="inline-block rounded-2xl rounded-tl-sm bg-slate-100 dark:bg-slate-800/80 px-5 py-4">
              <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-white leading-snug">
                {current.prompt}
              </h2>
              {current.helpText && (
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                  {current.helpText}
                </p>
              )}
            </div>
          </div>

          {/* Dynamic answer bubbles */}
          <div className="space-y-2.5">
            {current.type === 'yes_no' && (
              <div className="flex flex-wrap gap-3">
                {[
                  { value: 'yes', label: 'Yes' },
                  { value: 'no', label: 'No' },
                ].map((opt) => {
                  const active = answers[current.id] === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAnswer(current.id, opt.value)}
                      className={`inline-flex items-center gap-2 px-6 py-3 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-700 border-blue-700 text-white dark:bg-blue-600 dark:border-blue-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-500 bg-white dark:bg-[#090D16]'
                      }`}
                    >
                      {active && <Check className="w-4 h-4" />}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            {current.type === 'single_choice' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(current.options ?? []).map((opt) => {
                  const active = answers[current.id] === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAnswer(current.id, opt.value)}
                      className={`text-left px-4 py-3.5 rounded-xl border text-sm font-medium transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:border-blue-500 dark:text-blue-200'
                          : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-500 bg-white dark:bg-[#090D16]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active && <Check className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {current.type === 'multiple_choice' && (
              <div className="space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">Select all that apply</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(current.options ?? []).map((opt) => {
                    const selectedList = Array.isArray(answers[current.id])
                      ? (answers[current.id] as string[])
                      : [];
                    const active = selectedList.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleMultiOption(current.id, opt.value)}
                        className={`text-left px-4 py-3.5 rounded-xl border text-sm font-medium transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:border-blue-500 dark:text-blue-200'
                            : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-500 bg-white dark:bg-[#090D16]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {current.type === 'text' && (
              <textarea
                rows={3}
                value={typeof answers[current.id] === 'string' ? (answers[current.id] as string) : ''}
                onChange={(e) => setAnswer(current.id, e.target.value)}
                placeholder={current.placeholder || 'Enter details...'}
                className="w-full px-4 py-3 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D16] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            )}
          </div>

          {error && (
            <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => {
                setError(null);
                setCurrentIndex((i) => Math.max(0, i - 1));
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Previous
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setReviewMode(true)}
                className="px-3.5 py-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Review all
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white cursor-pointer"
              >
                {safeIndex + 1 >= visibleQuestions.length ? 'Review Answers' : 'Next'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Mode */}
      {reviewMode && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 sm:p-8 space-y-6">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Review your answers
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Click any item to edit it before saving. Conditional questions adjust automatically based on your declarations.
            </p>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
            {visibleQuestions.map((q, idx) => {
              const val = answers[q.id];
              const display = Array.isArray(val)
                ? val.map((v) => q.options?.find((o) => o.value === v)?.label ?? v).join(', ')
                : typeof val === 'string'
                  ? (q.options?.find((o) => o.value === val)?.label ?? (val === 'yes' ? 'Yes' : val === 'no' ? 'No' : val))
                  : 'Unanswered';
              const missing = q.required && !isCurrentAnswered(q);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setCurrentIndex(idx);
                    setReviewMode(false);
                  }}
                  className="w-full py-3.5 text-left flex items-start justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded-lg cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{q.prompt}</p>
                    <p
                      className={`text-xs mt-1 ${
                        missing
                          ? 'text-red-700 dark:text-red-400 font-medium'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {missing ? 'Required — click to answer' : display}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-blue-700 dark:text-blue-400 shrink-0">
                    Edit
                  </span>
                </button>
              );
            })}
          </div>

          {error && (
            <p className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setReviewMode(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Back to Questions
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Answers & Submit Source Code'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
