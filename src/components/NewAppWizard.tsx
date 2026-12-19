import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { ApplicationRecord, TargetPlatform } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

interface NewAppWizardProps {
  onCancel: () => void;
  onCreated: (app: ApplicationRecord) => void;
}

const CATEGORIES = [
  'Productivity & Utilities',
  'Health & Fitness',
  'Finance & Banking',
  'Social & Community',
  'Shopping & Commerce',
  'Education & Kids',
  'Media & Entertainment',
  'Other',
];

export function NewAppWizard({ onCancel, onCreated }: NewAppWizardProps) {
  const [name, setName] = useState('');
  const [bundleId, setBundleId] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [targetPlatform, setTargetPlatform] = useState<TargetPlatform>('both');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createApplication({
        name: name.trim(),
        bundleId: bundleId.trim(),
        category,
        targetPlatform,
        description: description.trim(),
      });
      onCreated(res.application);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </button>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 sm:p-8">
        <p className="text-xs font-medium text-blue-700 dark:text-blue-400">Step 1 of 3</p>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
          Register a Mobile Application
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
          Next, you will complete the conditional compliance questionnaire and optionally submit a ZIP archive or public GitHub repository.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label htmlFor="app-name" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Application name
            </label>
            <input
              id="app-name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., PulseTrack Mobile"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D16] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="app-bundle" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                Package / Bundle ID (optional)
              </label>
              <input
                id="app-bundle"
                type="text"
                value={bundleId}
                onChange={(e) => setBundleId(e.target.value)}
                placeholder="com.company.appname"
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D16] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="app-category" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                Primary category
              </label>
              <select
                id="app-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D16] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-2">
              Target store platform
            </span>
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  { id: 'android', label: 'Android', desc: 'Google Play' },
                  { id: 'ios', label: 'iOS', desc: 'App Store' },
                  { id: 'both', label: 'Both', desc: 'Play & App Store' },
                ] as Array<{ id: TargetPlatform; label: string; desc: string }>
              ).map((opt) => {
                const selected = targetPlatform === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTargetPlatform(opt.id)}
                    className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 dark:border-blue-500'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{opt.label}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="app-desc" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Short description
            </label>
            <textarea
              id="app-desc"
              required
              minLength={5}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summarize what the app does and who uses it..."
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D16] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </div>

          {error && (
            <p className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Save & Continue to Questionnaire'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
