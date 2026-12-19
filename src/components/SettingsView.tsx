import { useEffect, useState, type FormEvent } from 'react';
import { Moon, RotateCcw, Sun } from 'lucide-react';
import type { UserProfile } from '../../shared/types.ts';
import { api } from '../lib/api.ts';

interface SettingsViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onProfileUpdated: (profile: UserProfile) => void;
  onWorkspaceReset: () => void;
}

export function SettingsView({
  isDark,
  onToggleTheme,
  onProfileUpdated,
  onWorkspaceReset,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  useEffect(() => {
    void api.getProfile().then((res) => {
      setDisplayName(res.profile.displayName);
      setEmail(res.profile.email);
    });
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    const res = await api.updateProfile({ displayName, email });
    onProfileUpdated(res.profile);
    setSavedMsg('Local demo profile updated.');
  };

  const handleReset = async () => {
    await api.resetWorkspace();
    setResetMsg('Workspace restored to the three synthetic sample projects.');
    onWorkspaceReset();
  };

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Workspace Settings
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Configure appearance and local demo profile details. External secrets (such as Gemini or GitHub tokens) are managed strictly server-side.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Appearance</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Currently using {isDark ? 'dark' : 'light'} theme.
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          Switch to {isDark ? 'Light' : 'Dark'}
        </button>
      </section>

      {/* Local Demo Profile */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Local Demo Profile
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Running without external Supabase Auth credentials. Profile changes are saved in the local server store only.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Display name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D16] text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="prof-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Contact email
              </label>
              <input
                id="prof-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090D16] text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 text-white cursor-pointer"
            >
              Save Profile
            </button>
            {savedMsg && <span className="text-xs text-emerald-700 dark:text-emerald-400">{savedMsg}</span>}
          </div>
        </form>
      </section>

      {/* Reset Workspace */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-6 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Reset Demo Workspace
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Restores the initial three synthetic sample applications and re-runs deterministic analysis from scratch.
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Sample Projects
          </button>
          {resetMsg && <span className="text-xs text-emerald-700 dark:text-emerald-400">{resetMsg}</span>}
        </div>
      </section>
    </div>
  );
}
