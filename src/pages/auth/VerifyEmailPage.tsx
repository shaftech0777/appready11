import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { ErrorBanner, InfoBanner, PrimaryButton, TextField } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { AuthLayout } from './AuthLayout.tsx';

const RESEND_COOLDOWN_SECONDS = 60;

export function VerifyEmailPage() {
  const { pendingVerificationEmail, resendVerificationEmail } = useAuth();
  const { notify } = useToast();
  const [email, setEmail] = useState(pendingVerificationEmail || '');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (cooldown > 0) return;
    setError(null);
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter the email address you registered with.');
      return;
    }
    setSubmitting(true);
    const res = await resendVerificationEmail(email);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not resend verification email.');
      return;
    }
    setSent(true);
    setCooldown(RESEND_COOLDOWN_SECONDS);
    notify('Verification email sent.', 'success');
  };

  return (
    <AuthLayout
      title="Verify Your Email"
      subtitle="We sent a confirmation link to activate your account."
      backTo="/login"
      footer={
        <>
          Already verified?{' '}
          <Link to="/login" className="font-semibold text-[#00E676] hover:text-[#00F0FF]">
            Login
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#00E5FF]/12 border border-[#00E5FF]/25 flex items-center justify-center text-[#00E5FF]">
          <MailCheck className="w-7 h-7" />
        </div>

        <p className="text-sm text-center text-slate-300 leading-relaxed">
          Check your inbox and open the confirmation link to verify your address before signing in to AppReady AI.
        </p>

        {error && <ErrorBanner message={error} />}
        {sent && (
          <InfoBanner tone="emerald">
            A new verification link has been sent to <strong>{email.trim()}</strong>. Check your spam folder if it does not arrive within a minute.
          </InfoBanner>
        )}

        <TextField
          id="verify-email-input"
          type="email"
          placeholder="Email Address"
          aria-label="Email Address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <PrimaryButton
          type="button"
          loading={submitting}
          disabled={cooldown > 0}
          onClick={() => void handleResend()}
          className="w-full py-3.5 text-base"
        >
          {cooldown > 0 ? `Resend Available in ${cooldown}s` : 'Resend Verification Email'}
        </PrimaryButton>
      </div>
    </AuthLayout>
  );
}
