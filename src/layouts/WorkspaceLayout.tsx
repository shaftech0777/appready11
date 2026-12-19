import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  FileText,
  FolderKanban,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { BrandMark, BrandWordmark } from '../components/BrandMark.tsx';
import { AppBackdrop } from '../components/ui/AppBackdrop.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

const SIDEBAR_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/applications', label: 'Applications', icon: FolderKanban },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/history', label: 'History', icon: History },
  { to: '/policies', label: 'Policies', icon: ShieldCheck },
  { to: '/documentation', label: 'Documentation', icon: BookOpen },
  { to: '/profile', label: 'Profile', icon: User },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function WorkspaceLayout({
  children,
  breadcrumb,
}: {
  children: ReactNode;
  breadcrumb?: string;
}) {
  const { profile, authMode, signOut } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    setMenuOpen(false);
    await signOut();
    notify('You have been signed out.', 'info');
    navigate('/login', { replace: true });
  };

  const displayName = profile?.displayName || 'Developer';
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="relative min-h-screen flex">
      <AppBackdrop intensity="subtle" />

      {/* Mobile sidebar scrim */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Persistent Desktop + Slide-Out Mobile Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 border-r border-slate-500/15 bg-[#060F24]/92 backdrop-blur-xl flex flex-col transition-transform duration-200 lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-500/15 shrink-0">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <BrandMark className="w-7 h-7" />
            <BrandWordmark size="md" />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4">
          <Link
            to="/applications/new"
            onClick={() => setSidebarOpen(false)}
            className="btn-brand w-full rounded-full py-2.5 px-4 text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            New Assessment
          </Link>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.to === '/dashboard'
                ? location.pathname === '/dashboard'
                : location.pathname.startsWith(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-gradient-to-r from-[#00E5FF]/15 to-[#00E676]/10 text-[#00F0FF] border border-[#00E5FF]/25'
                    : 'text-slate-300 hover:bg-slate-800/45 hover:text-white border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-500/15 space-y-3 shrink-0">
          {authMode === 'demo' && (
            <div className="text-[11px] text-amber-200/90 surface-inset rounded-xl px-3 py-2 leading-snug">
              Demo Workspace mode — local JSON persistence active.
            </div>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 border-b border-slate-500/15 bg-[#060F24]/75 backdrop-blur-xl flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-300 truncate font-medium">
              {breadcrumb || 'Workspace'}
            </div>
          </div>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              className="inline-flex items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-3 border border-slate-500/25 bg-slate-900/50 hover:border-[#00E5FF]/40 transition-colors cursor-pointer"
            >
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#00F0FF] to-[#00E676] text-[#061420] text-xs font-extrabold flex items-center justify-center">
                {initial}
              </span>
              <span className="hidden sm:inline text-sm font-medium text-white max-w-[140px] truncate">
                {displayName}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                <div className="absolute right-0 mt-2 w-56 surface-card-glow rounded-2xl p-2 z-20 animate-surface">
                  <div className="px-3 py-2 border-b border-slate-500/15 mb-1">
                    <div className="text-sm font-semibold text-white truncate">{displayName}</div>
                    <div className="text-xs text-slate-400 truncate">{profile?.email || ''}</div>
                  </div>
                  <Link
                    to="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-slate-200 hover:bg-slate-800/60"
                  >
                    <User className="w-4 h-4 text-[#00E5FF]" />
                    Profile
                  </Link>
                  <Link
                    to="/settings"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-slate-200 hover:bg-slate-800/60"
                  >
                    <Settings className="w-4 h-4 text-[#00E5FF]" />
                    Settings
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-rose-300 hover:bg-rose-500/10 cursor-pointer mt-1"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-5 sm:py-7 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
