import { Link } from 'react-router-dom';
import { BrandMark, BrandWordmark } from '../components/BrandMark.tsx';
import { AppBackdrop } from '../components/ui/AppBackdrop.tsx';

export function NotFoundPage() {
  return (
    <div className="relative min-h-screen flex items-center justify-center p-6">
      <AppBackdrop intensity="full" />
      <div className="surface-card-glow rounded-3xl p-8 sm:p-10 max-w-md w-full text-center animate-surface">
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <BrandMark className="w-9 h-9" />
          <BrandWordmark size="lg" />
        </div>
        <div className="font-mono text-sm font-semibold text-[#00E5FF]">404</div>
        <h1 className="font-display text-2xl font-bold text-white mt-2">Page not found</h1>
        <p className="text-sm text-slate-400 mt-2 leading-relaxed">
          The page you requested does not exist or may have moved.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn-brand rounded-full px-6 py-2.5 text-sm font-bold">
            Home
          </Link>
          <Link to="/dashboard" className="btn-outline-brand rounded-full px-6 py-2.5 text-sm font-semibold">
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
