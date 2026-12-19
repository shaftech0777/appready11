import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { ErrorBanner } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { AuthLayout } from './AuthLayout.tsx';

export function AuthCallbackPage() {
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Completing authentication...');

  useEffect(() => {
    let active = true;

    async function handleCallback() {
      const params = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const errorDesc = params.get('error_description') || hashParams.get('error_description');
      if (errorDesc) {
        if (active) {
          setStatus('error');
          setMessage(errorDesc);
        }
        return;
      }

      const supabase = getSupabaseClient();
      if (!supabase) {
        if (active) {
          setStatus('error');
          setMessage('Supabase frontend credentials are not configured.');
        }
        return;
      }

      const code = params.get('code');
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          if (active) {
            setStatus('error');
            setMessage(error.message || 'Verification link is invalid or expired.');
          }
          return;
        }
      }

      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        if (active) {
          setStatus('error');
          setMessage('No active session was returned. This verification link may have expired — request a new link or sign in manually.');
        }
        return;
      }

      const confirmed = Boolean(data.session.user?.email_confirmed_at || data.session.user?.confirmed_at);
      if (!confirmed) {
        if (active) {
          setStatus('error');
          setMessage('Your email address is not yet verified. Request a new verification link below.');
        }
        return;
      }

      await refreshProfile();
      if (active) {
        setStatus('success');
        setMessage('Email verified! Redirecting to your dashboard...');
        setTimeout(() => navigate('/dashboard', { replace: true }), 1200);
      }
    }

    void handleCallback();
    return () => {
      active = false;
    };
  }, [navigate, refreshProfile]);

  return (
    <AuthLayout title="Account Verification" backTo="/login">
      <div className="text-center space-y-4 py-4">
        {status === 'loading' && (
          <>
            <Loader2 className="w-8 h-8 animate-spin text-[#00E5FF] mx-auto" />
            <p className="text-sm text-slate-300">{message}</p>
          </>
        )}
        {status === 'success' && (
          <>
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#00E676]/15 border border-[#00E676]/30 flex items-center justify-center text-[#00E676]">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <p className="text-sm text-slate-100">{message}</p>
          </>
        )}
        {status === 'error' && (
          <div className="space-y-4">
            <ErrorBanner message={message} />
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link to="/verify-email" className="btn-brand inline-flex rounded-full px-6 py-3 text-sm font-bold">
                Resend Verification Link
              </Link>
              <Link to="/login" className="btn-brand-outline inline-flex rounded-full px-6 py-3 text-sm font-bold">
                Go to Login
              </Link>
            </div>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
