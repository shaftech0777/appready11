import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { BrandMark, BrandWordmark } from '../components/BrandMark.tsx';
import { AppBackdrop } from '../components/ui/AppBackdrop.tsx';
import { useAuth } from '../context/AuthContext.tsx';

export function ProtectedRoute() {
  const { loading, isAuthenticated, isEmailVerified, supabaseUser, authMode } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="relative min-h-screen flex flex-col items-center justify-center gap-4">
        <AppBackdrop intensity="subtle" />
        <div className="flex items-center gap-2.5">
          <BrandMark className="w-9 h-9" />
          <BrandWordmark size="lg" />
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-[#00E5FF]" />
          Restoring session...
        </div>
      </div>
    );
  }

  if (authMode === 'supabase') {
    if (supabaseUser && !isEmailVerified) {
      return <Navigate to="/verify-email" replace />;
    }
    if (!isAuthenticated) {
      return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
    }
  }

  return <Outlet />;
}
