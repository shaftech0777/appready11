import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { api, type AssessmentListItem } from '../lib/api.ts';
import { RiskLevelLabel, formatFramework, formatPlatform } from './StatusBadge.tsx';

interface HistoryViewProps {
  onOpenAssessment: (id: string) => void;
}

export function HistoryView({ onOpenAssessment }: HistoryViewProps) {
  const [items, setItems] = useState<AssessmentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCompare, setSelectedCompare] = useState<string[]>([]);

  useEffect(() => {
    void api
      .listAssessments()
      .then((res) => setItems(res.assessments))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (!q) return true;
      return (
        i.applicationName.toLowerCase().includes(q) ||
        i.submissionLabel.toLowerCase().includes(q) ||
        (i.riskSummary?.level || '').toLowerCase().includes(q)
      );
    });
  }, [items, search]);

  const toggleCompare = (id: string) => {
    setSelectedCompare((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const comparedItems = selectedCompare
    .map((id) => items.find((i) => i.id === id))
    .filter((x): x is AssessmentListItem => Boolean(x));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Assessment History
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Historical assessments preserve their rule-engine snapshot. Select two rows to compare side by side.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search assessments..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1320] text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {comparedItems.length === 2 && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-[#0D1320] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Side-by-Side Comparison
            </h2>
            <button
              type="button"
              onClick={() => setSelectedCompare([])}
              className="text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Clear comparison
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            {comparedItems.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#090D16] space-y-2"
              >
                <p className="font-semibold text-slate-900 dark:text-white">{item.applicationName}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatPlatform(item.targetPlatform)} &middot; {formatFramework(item.detectedFramework)}
                </p>
                <RiskLevelLabel level={item.riskSummary?.level} />
                <p className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 pt-1">
                  Pass: {item.riskSummary?.counts.PASS ?? 0} &middot; Fail: {item.riskSummary?.counts.FAIL ?? 0} &middot; Review: {item.riskSummary?.counts.NEEDS_REVIEW ?? 0}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1320] overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading assessment history...</div>
        ) : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 w-10">Cmp</th>
                <th className="py-3 px-4">Application</th>
                <th className="py-3 px-4">Platform</th>
                <th className="py-3 px-4">Risk level</th>
                <th className="py-3 px-4 text-right">Pass</th>
                <th className="py-3 px-4 text-right">Fail</th>
                <th className="py-3 px-4 text-right">Review</th>
                <th className="py-3 px-4">Run Date</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <input
                      type="checkbox"
                      checked={selectedCompare.includes(item.id)}
                      onChange={() => toggleCompare(item.id)}
                      aria-label={`Compare ${item.applicationName}`}
                      className="rounded border-slate-300 text-blue-700"
                    />
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                    {item.applicationName}
                    {item.isDemoSample && (
                      <span className="ml-2 text-xs font-normal text-slate-500">(Sample)</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {formatPlatform(item.targetPlatform)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <RiskLevelLabel level={item.riskSummary?.level} />
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {item.riskSummary?.counts.PASS ?? '-'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                    {item.riskSummary?.counts.FAIL ?? '-'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {item.riskSummary?.counts.NEEDS_REVIEW ?? '-'}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenAssessment(item.id)}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Open report
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
