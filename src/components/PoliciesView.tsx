import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { ComplianceRuleMetadata, PolicyReference } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { SeverityText, formatPlatform } from './StatusBadge.tsx';

export function PoliciesView() {
  const [policies, setPolicies] = useState<PolicyReference[]>([]);
  const [rules, setRules] = useState<ComplianceRuleMetadata[]>([]);
  const [storeFilter, setStoreFilter] = useState<'all' | 'google_play' | 'apple_app_store' | 'appready_internal'>('all');

  useEffect(() => {
    void Promise.all([api.listPolicies(), api.listRules()]).then(([p, r]) => {
      setPolicies(p.policies);
      setRules(r.rules);
    });
  }, []);

  const visiblePolicies =
    storeFilter === 'all' ? policies : policies.filter((p) => p.store === storeFilter);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Policy Registry &amp; Rule Inventory
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
          Official Google Play and Apple App Store references are kept strictly separate from AppReady AI internal governance notices. Unverified mappings are labeled explicitly and policy IDs are never fabricated.
        </p>
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
        {(
          [
            { id: 'all', label: 'All Sources' },
            { id: 'google_play', label: 'Google Play' },
            { id: 'apple_app_store', label: 'Apple App Store' },
            { id: 'appready_internal', label: 'AppReady Internal' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStoreFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              storeFilter === tab.id
                ? 'bg-white dark:bg-[#0D1320] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visiblePolicies.map((p) => (
          <div
            key={p.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] p-5 space-y-2.5"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {p.category}
              <span aria-hidden="true"> &middot; </span>
              {p.verificationStatus.replace(/_/g, ' ')}
            </p>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {p.title}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {p.requirementSummary}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Note: {p.policyVersionNote}
            </p>
            <div className="pt-2">
              <a
                href={p.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                Open official portal
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        ))}
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          Deterministic Rule Engine Inventory ({rules.length} rules)
        </h2>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Rule ID</th>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Platform</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Default Severity</th>
                <th className="py-3 px-4">Version</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {r.id}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                    {r.name}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {formatPlatform(r.platform)}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {r.category}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <SeverityText severity={r.defaultSeverity} />
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                    v{r.version}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
