import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Lock } from 'lucide-react';
import {
  ErrorBanner,
  PasswordField,
  PasswordStrengthMeter,
  PrimaryButton,
} from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import { AuthLayout } from './AuthLayout.tsx';

export function ResetPasswordPage() {
  const { updatePassword } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [linkInvalid, setLinkInvalid] = useState(false);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const hash = window.location.hash;
    const search = window.location.search;
    if (hash.includes('error=') || search.includes('error=')) {
      setLinkInvalid(true);
      setError('This password reset link is invalid or has expired. Please request a new one.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      if (!data.session && !hash.includes('access_token') && !search.includes('code=')) {
        setLinkInvalid(true);
        setError('Open this page from the password reset link sent to your email.');
      }
    });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const res = await updatePassword(password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not update password.');
      return;
    }
    setDone(true);
    setTimeout(() => navigate('/dashboard', { replace: true }), 1800);
  };

  return (
    <AuthLayout
      title="Set New Password"
      subtitle="Choose a strong new password for your AppReady AI account."
      backTo="/login"
    >
      {done ? (
        <div className="text-center space-y-4 py-2">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#00E676]/15 border border-[#00E676]/30 flex items-center justify-center text-[#00E676]">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <p className="text-sm text-slate-100">Password updated successfully. Redirecting to your workspace...</p>
        </div>
      ) : linkInvalid ? (
        <div className="space-y-4 text-center">
          {error && <ErrorBanner message={error} />}
          <Link to="/forgot-password" className="btn-brand inline-flex rounded-full px-6 py-3 text-sm font-bold">
            Request New Reset Link
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <ErrorBanner message={error} />}
          <div>
            <PasswordField
              id="new-password"
              autoComplete="new-password"
              placeholder="New Password"
              aria-label="New Password"
              icon={<Lock className="w-4 h-4" />}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <PasswordStrengthMeter password={password} />
          </div>
          <PasswordField
            id="confirm-new-password"
            autoComplete="new-password"
            placeholder="Confirm New Password"
            aria-label="Confirm New Password"
            icon={<Lock className="w-4 h-4" />}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
          <PrimaryButton type="submit" loading={submitting} className="w-full py-3.5 text-base">
            Update Password
          </PrimaryButton>
        </form>
      )}
    </AuthLayout>
  );
}
