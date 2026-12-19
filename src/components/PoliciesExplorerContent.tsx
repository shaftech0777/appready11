import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Search, ShieldCheck } from 'lucide-react';
import type { ComplianceRuleMetadata, PolicyReference } from '../../shared/types.ts';
import { ErrorBanner, SkeletonBlock } from '../components/ui/Primitives.tsx';
import { api } from '../lib/api.ts';
import { formatPlatform } from '../components/StatusBadge.tsx';

export function PoliciesExplorerContent() {
  const [policies, setPolicies] = useState<PolicyReference[]>([]);
  const [rules, setRules] = useState<ComplianceRuleMetadata[]>([]);
  const [ruleVersion, setRuleVersion] = useState('');
  const [selectedPolicy, setSelectedPolicy] = useState<PolicyReference | null>(null);
  const [tab, setTab] = useState<'policies' | 'rules'>('policies');
  const [storeFilter, setStoreFilter] = useState<'all' | 'google_play' | 'apple_app_store' | 'appready_internal'>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [polRes, ruleRes] = await Promise.all([api.listPolicies(), api.listRules()]);
      setPolicies(polRes.policies);
      setRules(ruleRes.rules);
      setRuleVersion(ruleRes.version);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load policy registry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const filteredPolicies = useMemo(() => {
    const q = query.trim().toLowerCase();
    return policies.filter((p) => {
      if (storeFilter !== 'all' && p.store !== storeFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.requirementSummary.toLowerCase().includes(q)
      );
    });
  }, [policies, storeFilter, query]);

  const filteredRules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rules.filter((r) => {
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [rules, query]);

  const openPolicyDetail = async (policyId: string) => {
    try {
      const res = await api.getPolicy(policyId);
      setSelectedPolicy(res.policy);
    } catch {
      const fallback = policies.find((p) => p.id === policyId) ?? null;
      setSelectedPolicy(fallback);
    }
  };

  const storeLabel = (store: PolicyReference['store']) => {
    if (store === 'google_play') return 'Google Play';
    if (store === 'apple_app_store') return 'Apple App Store';
    return 'AppReady Internal';
  };

  return (
    <div className="space-y-6 animate-surface">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">Policy &amp; Rule Explorer</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Live references and deterministic rules served directly from the backend registry
            {ruleVersion ? ` · Rule engine v${ruleVersion}` : ''}.
          </p>
        </div>

        <div className="inline-flex rounded-xl p-1 surface-inset self-start">
          <button
            type="button"
            onClick={() => setTab('policies')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              tab === 'policies' ? 'bg-[#00E5FF]/15 text-[#00F0FF]' : 'text-slate-400 hover:text-white'
            }`}
          >
            Policies ({policies.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              tab === 'rules' ? 'bg-[#00E5FF]/15 text-[#00F0FF]' : 'text-slate-400 hover:text-white'
            }`}
          >
            Rules ({rules.length})
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tab === 'policies' ? 'Search policy title or category...' : 'Search rule ID, name, or category...'}
            aria-label="Search policies and rules"
            className="field-input w-full rounded-xl py-2.5 pl-10 pr-4 text-sm"
          />
        </div>
        {tab === 'policies' && (
          <div className="flex flex-wrap gap-1.5 p-1 rounded-xl surface-inset">
            {[
              { id: 'all', label: 'All' },
              { id: 'google_play', label: 'Google Play' },
              { id: 'apple_app_store', label: 'Apple' },
              { id: 'appready_internal', label: 'Internal' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStoreFilter(item.id as typeof storeFilter)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  storeFilter === item.id ? 'bg-[#00E676]/15 text-[#00E676]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <SkeletonBlock key={n} className="h-36" />
          ))}
        </div>
      ) : tab === 'policies' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredPolicies.map((policy) => (
            <article key={policy.id} className="surface-card rounded-2xl p-6 flex flex-col justify-between gap-4 hover:border-[#00E5FF]/35 transition-colors">
              <div>
                <div className="text-xs text-slate-400 flex items-center gap-2">
                  <span>{storeLabel(policy.store)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{policy.category}</span>
                </div>
                <h2 className="font-display text-lg font-semibold text-white mt-1.5">{policy.title}</h2>
                <p className="text-sm text-slate-300 mt-2 leading-relaxed">{policy.requirementSummary}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-500/15 text-xs">
                <button
                  type="button"
                  onClick={() => void openPolicyDetail(policy.id)}
                  className="font-semibold text-[#00E5FF] hover:text-[#00E676] cursor-pointer"
                >
                  View conditions
                </button>
                <a
                  href={policy.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                >
                  Official reference
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </article>
          ))}
          {filteredPolicies.length === 0 && (
            <p className="text-sm text-slate-400 col-span-full py-8 text-center">No policy references match your search.</p>
          )}
        </div>
      ) : (
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="divide-y divide-slate-500/10 md:hidden">
            {filteredRules.map((rule) => (
              <div key={rule.id} className="p-4 space-y-2">
                <div className="font-medium text-white text-sm">{rule.name}</div>
                <div className="text-xs font-mono text-slate-400 break-all">{rule.id}</div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300 pt-1">
                  <span>{formatPlatform(rule.platform)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{rule.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{rule.defaultSeverity.toLowerCase()}</span>
                </div>
              </div>
            ))}
            {filteredRules.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-400">No rules match your search.</div>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-500/15 text-xs text-slate-400">
                <tr>
                  <th className="py-3.5 px-5 font-medium">Rule</th>
                  <th className="py-3.5 px-4 font-medium">Platform</th>
                  <th className="py-3.5 px-4 font-medium">Category</th>
                  <th className="py-3.5 px-4 font-medium">Severity</th>
                  <th className="py-3.5 px-5 font-medium">Kind</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-500/10">
                {filteredRules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-slate-800/25 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-white">{rule.name}</div>
                      <div className="text-xs font-mono text-slate-400 mt-0.5">{rule.id}</div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 whitespace-nowrap">{formatPlatform(rule.platform)}</td>
                    <td className="py-3.5 px-4 text-slate-300">{rule.category}</td>
                    <td className="py-3.5 px-4 text-slate-300 capitalize">{rule.defaultSeverity.toLowerCase()}</td>
                    <td className="py-3.5 px-5 text-slate-400 whitespace-nowrap">
                      {(rule.findingKind || 'store_policy').replace('_', ' ')}
                    </td>
                  </tr>
                ))}
                {filteredRules.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">No rules match your search.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedPolicy && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="policy-modal-title"
        >
          <div className="surface-card-glow rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-4 animate-surface">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#00E5FF]/12 border border-[#00E5FF]/25 flex items-center justify-center text-[#00E5FF] shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-400">
                  {storeLabel(selectedPolicy.store)} · {selectedPolicy.category}
                </div>
                <h2 id="policy-modal-title" className="font-display text-xl font-bold text-white mt-0.5">
                  {selectedPolicy.title}
                </h2>
              </div>
            </div>

            <div className="space-y-3 text-sm text-slate-300 leading-relaxed">
              <p>{selectedPolicy.requirementSummary}</p>
              <div className="surface-inset rounded-xl p-4 space-y-2 text-xs">
                <div>
                  <span className="text-slate-400">Applicable conditions: </span>
                  <span className="text-slate-200">{selectedPolicy.applicableConditions}</span>
                </div>
                <div>
                  <span className="text-slate-400">Verification status: </span>
                  <span className="text-slate-200">{selectedPolicy.verificationStatus.replace(/_/g, ' ')}</span>
                </div>
                <div>
                  <span className="text-slate-400">Note: </span>
                  <span className="text-slate-200">{selectedPolicy.policyVersionNote}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <a
                href={selectedPolicy.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-brand rounded-full px-5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                Open Official Documentation
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setSelectedPolicy(null)}
                className="text-sm font-medium text-slate-300 hover:text-white px-4 py-2 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
