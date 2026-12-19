import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail } from 'lucide-react';
import { ErrorBanner, PrimaryButton, TextField } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { AuthLayout } from './AuthLayout.tsx';

export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    const res = await requestPasswordReset(email);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not send reset email.');
      return;
    }
    setSent(true);
  };

  return (
    <AuthLayout
      title="Reset Password"
      subtitle="Enter your account email and we will send a secure password reset link."
      backTo="/login"
      footer={
        <>
          Remembered your password?{' '}
          <Link to="/login" className="font-semibold text-[#00E676] hover:text-[#00F0FF]">
            Login
          </Link>
        </>
      }
    >
      {sent ? (
        <div className="text-center space-y-4 py-2">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#00E676]/15 border border-[#00E676]/30 flex items-center justify-center text-[#00E676]">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <p className="text-sm text-slate-200 leading-relaxed">
            If an account exists for <strong className="text-white">{email.trim()}</strong>, a password reset link has been sent to your inbox.
          </p>
          <p className="text-xs text-slate-400">
            Check your spam folder if you do not see it within a few minutes.
          </p>
          <Link to="/login" className="btn-outline-brand inline-flex rounded-full px-6 py-2.5 text-sm font-semibold">
            Return to Login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <ErrorBanner message={error} />}
          <TextField
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="Email Address"
            aria-label="Email Address"
            icon={<Mail className="w-4 h-4" />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <PrimaryButton type="submit" loading={submitting} className="w-full py-3.5 text-base">
            Send Reset Link
          </PrimaryButton>
        </form>
      )}
    </AuthLayout>
  );
}
