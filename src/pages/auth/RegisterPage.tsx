import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Mail, User } from 'lucide-react';
import {
  ErrorBanner,
  PasswordField,
  PasswordStrengthMeter,
  PrimaryButton,
  TextField,
} from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { AuthLayout } from './AuthLayout.tsx';

export function RegisterPage() {
  const { signUp } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the terms and readiness disclaimer to create your account.');
      return;
    }

    setSubmitting(true);
    const result = await signUp({ fullName, email, password });
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error || 'Could not create your account.');
      return;
    }

    if (result.needsEmailVerification) {
      notify('Account created! Please verify your email address.', 'success');
      navigate('/verify-email', { replace: true });
      return;
    }

    notify('Welcome to AppReady AI!', 'success');
    navigate('/dashboard', { replace: true });
  };

  return (
    <AuthLayout
      title="Create Account"
      activeDot={2}
      backTo="/login"
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#00E676] hover:text-[#00F0FF] transition-colors">
            Login
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        {error && <ErrorBanner message={error} />}

        <TextField
          id="reg-name"
          type="text"
          autoComplete="name"
          placeholder="Full Name"
          aria-label="Full Name"
          icon={<User className="w-4 h-4" />}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          required
        />

        <TextField
          id="reg-email"
          type="email"
          autoComplete="email"
          placeholder="Email Address"
          aria-label="Email Address"
          icon={<Mail className="w-4 h-4" />}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <div>
          <PasswordField
            id="reg-password"
            autoComplete="new-password"
            placeholder="Password"
            aria-label="Password"
            icon={<Lock className="w-4 h-4" />}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <PasswordStrengthMeter password={password} />
        </div>

        <PasswordField
          id="reg-confirm"
          autoComplete="new-password"
          placeholder="Confirm Password"
          aria-label="Confirm Password"
          icon={<Lock className="w-4 h-4" />}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />

        <label className="flex items-start gap-2.5 pt-1 text-xs text-slate-300 leading-relaxed cursor-pointer">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-0.5 rounded border-slate-500 bg-slate-900 accent-[#00E676] focus:ring-[#00E5FF]"
          />
          <span>
            I accept the terms of service and understand that AppReady AI provides pre-submission readiness guidance rather than guaranteed store approval.
          </span>
        </label>

        <PrimaryButton type="submit" loading={submitting} className="w-full py-3.5 text-base mt-2">
          Register
        </PrimaryButton>
      </form>
    </AuthLayout>
  );
}
