import { useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BrandMark, BrandWordmark } from '../components/BrandMark.tsx';
import { AppBackdrop } from '../components/ui/AppBackdrop.tsx';
import { useAuth } from '../context/AuthContext.tsx';

const PUBLIC_NAV = [
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/policies', label: 'Policies' },
  { to: '/documentation', label: 'Documentation' },
];

export function PublicLayout({ children }: { children: ReactNode }) {
  const { isAuthenticated, authMode } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const primaryHref = authMode === 'demo' || isAuthenticated ? '/dashboard' : '/login';
  const primaryLabel = authMode === 'demo' || isAuthenticated ? 'Open Workspace' : 'Login';

  return (
    <div className="relative min-h-screen flex flex-col">
      <AppBackdrop intensity="full" />

      <header className="sticky top-0 z-40 border-b border-slate-500/15 bg-[#060D20]/75 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] rounded-lg"
          >
            <BrandMark className="w-7 h-7" />
            <BrandWordmark size="md" />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300" aria-label="Primary navigation">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                    isActive ? 'text-[#00E676]' : 'text-slate-300'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={primaryHref}
              className="btn-brand hidden sm:inline-flex items-center justify-center rounded-full px-5 py-2 text-sm font-bold whitespace-nowrap shrink-0"
            >
              {primaryLabel}
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-200 hover:bg-slate-800/60 cursor-pointer"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-500/15 bg-[#071329]/95 backdrop-blur-xl px-5 py-4 space-y-2 animate-surface">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `block py-2.5 px-3 rounded-xl text-sm font-medium ${
                    isActive ? 'bg-[#00E5FF]/10 text-[#00E676]' : 'text-slate-200 hover:bg-slate-800/50'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <div className="pt-2 flex flex-col gap-2">
              <Link
                to={primaryHref}
                onClick={() => setMobileOpen(false)}
                className="btn-brand text-center rounded-full py-2.5 text-sm font-bold"
              >
                {primaryLabel}
              </Link>
              {!isAuthenticated && authMode === 'supabase' && (
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="btn-outline-brand text-center rounded-full py-2.5 text-sm font-semibold"
                >
                  Create Account
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-500/15 bg-[#050B1B]/80 backdrop-blur-md mt-20">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="md:col-span-2 space-y-3">
              <Link to="/" className="inline-flex items-center gap-2.5">
                <BrandMark className="w-7 h-7" />
                <BrandWordmark size="md" />
              </Link>
              <p className="text-sm text-slate-400 max-w-md leading-relaxed">
                Build with Confidence. Publish with Preparation. AppReady AI delivers pre-submission
                readiness assessments for Google Play and Apple App Store using deterministic rules,
                static source inspection, and evidence-backed reports.
              </p>
            </div>
            <div className="space-y-2.5 text-sm">
              <h3 className="font-display font-semibold text-white">Product</h3>
              <ul className="space-y-2 text-slate-400">
                <li><Link to="/features" className="hover:text-[#00E5FF] transition-colors">Features</Link></li>
                <li><Link to="/how-it-works" className="hover:text-[#00E5FF] transition-colors">How It Works</Link></li>
                <li><Link to="/policies" className="hover:text-[#00E5FF] transition-colors">Policy Explorer</Link></li>
                <li><Link to="/documentation" className="hover:text-[#00E5FF] transition-colors">Documentation</Link></li>
              </ul>
            </div>
            <div className="space-y-2.5 text-sm">
              <h3 className="font-display font-semibold text-white">Account</h3>
              <ul className="space-y-2 text-slate-400">
                <li><Link to="/login" className="hover:text-[#00E5FF] transition-colors">Login</Link></li>
                <li><Link to="/register" className="hover:text-[#00E5FF] transition-colors">Create Account</Link></li>
                <li><Link to="/dashboard" className="hover:text-[#00E5FF] transition-colors">Workspace</Link></li>
                <li><Link to="/forgot-password" className="hover:text-[#00E5FF] transition-colors">Reset Password</Link></li>
              </ul>
            </div>
          </div>

          <div className="brand-hairline my-8 opacity-40" />

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-400">
            <p>© {new Date().getFullYear()} AppReady AI. All rights reserved.</p>
            <p className="max-w-xl sm:text-right">
              Disclaimer: AppReady AI evaluates readiness before submission. It is not affiliated with Google or Apple and does not guarantee store approval.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
