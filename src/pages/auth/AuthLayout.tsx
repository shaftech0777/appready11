import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { BrandMark, BrandWordmark } from '../../components/BrandMark.tsx';
import { AppBackdrop } from '../../components/ui/AppBackdrop.tsx';
import { InfoBanner } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  backTo = '/',
  activeDot,
  showWordmark = false,
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  backTo?: string;
  activeDot?: 0 | 1 | 2;
  showWordmark?: boolean;
}) {
  const { authMode, isSupabaseConfigured } = useAuth();

  return (
    <div className="relative min-h-screen flex flex-col justify-between px-5 py-6 sm:px-8">
      <AppBackdrop intensity="full" />

      {/* Top minimal back chevron matching reference screen */}
      <div className="w-full max-w-5xl mx-auto flex items-center justify-between">
        <Link
          to={backTo}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-300 hover:text-white transition-colors p-2 -ml-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
          aria-label="Go back"
        >
          <ChevronLeft className="w-5 h-5" />
          <span className="hidden sm:inline">Back</span>
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] rounded-lg"
        >
          <BrandMark className="w-6 h-6" />
          <BrandWordmark size="sm" />
        </Link>
      </div>

      {/* Centered auth focal column matching reference */}
      <main className="w-full max-w-[440px] mx-auto my-8 animate-surface">
        <div className="flex flex-col items-center text-center mb-6">
          <BrandMark className="w-24 h-22 sm:w-28 sm:h-25 drop-shadow-[0_12px_28px_rgba(0,229,255,0.28)]" />
          {showWordmark && <BrandWordmark size="xl" className="mt-3" />}
          {title && (
            <h1 className="font-display text-3xl sm:text-[32px] font-bold tracking-tight text-white mt-3">
              {title}
            </h1>
          )}
          {subtitle && (
            <p className="mt-2 text-sm text-slate-300/90 max-w-xs leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>

        {/* Honest mode/config indicator when Supabase frontend keys are absent */}
        {authMode === 'supabase' && !isSupabaseConfigured && (
          <div className="mb-4">
            <InfoBanner tone="amber">
              Supabase authentication is enabled on the backend, but{' '}
              <span className="font-mono text-xs">VITE_SUPABASE_URL</span> and{' '}
              <span className="font-mono text-xs">VITE_SUPABASE_ANON_KEY</span> are not set in this browser build yet.
            </InfoBanner>
          </div>
        )}

        {authMode === 'demo' && (
          <div className="mb-4">
            <InfoBanner tone="cyan">
              Backend is currently running in <strong>demo mode</strong>. You can explore the{' '}
              <Link to="/dashboard" className="font-semibold text-[#00E676] underline underline-offset-2">
                Demo Workspace
              </Link>{' '}
              directly without signing in.
            </InfoBanner>
          </div>
        )}

        {/* Signature translucent glassy card */}
        <div className="surface-card-glow rounded-[26px] p-6 sm:p-8">{children}</div>

        {footer && <div className="mt-6 text-center text-sm text-slate-300">{footer}</div>}

        {activeDot !== undefined && (
          <div className="mt-7 flex items-center justify-center gap-3" aria-hidden="true">
            {[0, 1, 2].map((dot) => (
              <span
                key={dot}
                className={`h-2.5 w-2.5 rounded-full transition-colors ${
                  dot === activeDot ? 'bg-[#00E676] shadow-[0_0_12px_rgba(0,230,118,0.65)]' : 'bg-[#647D9E]/65'
                }`}
              />
            ))}
          </div>
        )}
      </main>

      <footer className="w-full max-w-5xl mx-auto text-center text-xs text-slate-400/80 py-2">
        AppReady AI provides pre-submission readiness guidance — not guaranteed store approval.
      </footer>
    </div>
  );
}
