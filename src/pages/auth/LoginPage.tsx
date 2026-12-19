import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail } from 'lucide-react';
import { ErrorBanner, PasswordField, PrimaryButton, TextField } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { AuthLayout } from './AuthLayout.tsx';

export function LoginPage() {
  const { signIn, isAuthenticated, authMode, setPendingVerificationEmail } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (authMode === 'supabase' && isAuthenticated) {
    return <Navigate to={from} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsVerify(false);

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }

    setSubmitting(true);
    const result = await signIn(email, password);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error || 'Unable to sign in.');
      if (result.needsVerification) {
        setNeedsVerify(true);
        setPendingVerificationEmail(email.trim());
      }
      return;
    }

    notify('Signed in successfully.', 'success');
    navigate(from, { replace: true });
  };

  return (
    <AuthLayout
      title="Welcome Back"
      subtitle="Sign in to manage apps and run store readiness assessments."
      activeDot={1}
      footer={
        <>
          New to AppReady AI?{' '}
          <Link to="/register" className="font-semibold text-[#00E676] hover:text-[#00F0FF] transition-colors">
            Create Account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <ErrorBanner message={error} />}
        {needsVerify && (
          <div className="text-center">
            <Link
              to="/verify-email"
              className="text-xs font-semibold text-[#00E5FF] hover:text-[#00E676] underline underline-offset-2"
            >
              Go to email verification &amp; resend link
            </Link>
          </div>
        )}

        <TextField
          id="login-email"
          type="email"
          autoComplete="email"
          placeholder="Email Address"
          aria-label="Email Address"
          icon={<Mail className="w-4 h-4" />}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <PasswordField
          id="login-password"
          autoComplete="current-password"
          placeholder="Password"
          aria-label="Password"
          icon={<Lock className="w-4 h-4" />}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        <div className="flex items-center justify-end">
          <Link
            to="/forgot-password"
            className="text-xs font-medium text-[#00E5FF] hover:text-[#00E676] transition-colors"
          >
            Forgot password?
          </Link>
        </div>

        <PrimaryButton type="submit" loading={submitting} className="w-full py-3.5 text-base">
          Login
        </PrimaryButton>
      </form>
    </AuthLayout>
  );
}
