import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FolderKanban, Plus, Search, Trash2 } from 'lucide-react';
import type { ApplicationRecord } from '../../shared/types.ts';
import { formatPlatform, RiskLevelLabel } from '../components/StatusBadge.tsx';
import { EmptyState, ErrorBanner, SkeletonBlock } from '../components/ui/Primitives.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api } from '../lib/api.ts';

export function ApplicationsPage() {
  const { notify } = useToast();
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'createdAt' | 'updatedAt' | 'name'>('createdAt');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ApplicationRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listApplications({
        page,
        limit: 12,
        sort,
        order: sort === 'name' ? 'asc' : 'desc',
        search: search.trim() || undefined,
      });
      setApps(res.applications);
      setTotal(res.total);
      setTotalPages(res.meta?.totalPages ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load applications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => void load(), 150);
    return () => clearTimeout(timer);
  }, [page, sort, search]);

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await api.deleteApplication(confirmDelete.id);
      notify(`Deleted "${confirmDelete.name}".`, 'success');
      setConfirmDelete(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete application.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <WorkspaceLayout breadcrumb="Workspace / Applications">
      <div className="space-y-6 animate-surface">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-white tracking-tight">Applications</h1>
            <p className="mt-1 text-sm text-slate-400">
              {total} application profile{total === 1 ? '' : 's'} in your workspace.
            </p>
          </div>
          <Link to="/applications/new" className="btn-brand rounded-full px-6 py-2.5 text-sm font-bold inline-flex items-center gap-2 self-start">
            <Plus className="w-4 h-4" />
            Create Application
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search applications by name..."
              aria-label="Search applications"
              className="field-input w-full rounded-xl py-2.5 pl-10 pr-4 text-sm"
            />
          </div>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as typeof sort);
              setPage(1);
            }}
            aria-label="Sort applications"
            className="field-input rounded-xl px-4 py-2.5 text-sm"
          >
            <option value="createdAt">Newest created</option>
            <option value="updatedAt">Recently updated</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void load()} />}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((n) => (
              <SkeletonBlock key={n} className="h-44" />
            ))}
          </div>
        ) : apps.length === 0 ? (
          <EmptyState
            icon={<FolderKanban className="w-6 h-6" />}
            title={search ? 'No matching applications' : 'Create your first application'}
            description={
              search
                ? 'Try clearing your search query to see all applications.'
                : 'Register an Android, iOS, or cross-platform mobile app to begin assessing store readiness.'
            }
            action={
              !search ? (
                <Link to="/applications/new" className="btn-brand rounded-full px-6 py-2.5 text-sm font-bold">
                  New Assessment
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {apps.map((app) => (
                <article
                  key={app.id}
                  className="surface-card rounded-2xl p-6 flex flex-col justify-between gap-4 hover:border-[#00E5FF]/35 transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/applications/${encodeURIComponent(app.id)}`}
                        className="font-display text-lg font-semibold text-white hover:text-[#00E5FF] transition-colors truncate"
                      >
                        {app.name}
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(app)}
                        aria-label={`Delete ${app.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {formatPlatform(app.targetPlatform)} · {app.category}
                      {app.bundleId ? ` · ${app.bundleId}` : ''}
                    </div>
                    <p className="text-sm text-slate-300 mt-3 line-clamp-2 leading-relaxed">{app.description}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-500/15 flex items-center justify-between gap-3">
                    <RiskLevelLabel level={app.latestRiskLevel} />
                    <Link
                      to={`/applications/${encodeURIComponent(app.id)}`}
                      className="text-xs font-semibold text-[#00E5FF] hover:text-[#00E676]"
                    >
                      Open app
                    </Link>
                  </div>
                </article>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-sm text-slate-400">
                <span className="tabular-nums">
                  Page {page} of {totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="p-2 rounded-lg border border-slate-500/25 disabled:opacity-40 hover:border-[#00E5FF]/50 text-slate-200 cursor-pointer"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="p-2 rounded-lg border border-slate-500/25 disabled:opacity-40 hover:border-[#00E5FF]/50 text-slate-200 cursor-pointer"
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {confirmDelete && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="surface-card-glow rounded-3xl p-6 max-w-md w-full space-y-4">
              <h2 className="font-display text-xl font-bold text-white">Delete application?</h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                This permanently deletes <strong>{confirmDelete.name}</strong> along with its questionnaire history, repository submissions, and assessment reports.
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="px-4 py-2 text-sm text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="rounded-full px-5 py-2 text-sm font-bold bg-rose-500 hover:bg-rose-400 text-white cursor-pointer disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
