import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';

export function PrimaryButton({
  children,
  loading = false,
  className = '',
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={`btn-brand inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00F0FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#060D20] ${className}`}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`btn-outline-brand inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00F0FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#060D20] disabled:opacity-55 disabled:cursor-not-allowed ${className}`}
    >
      {children}
    </button>
  );
}

export function GhostButton({
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-slate-300 border border-slate-500/25 bg-slate-900/40 hover:bg-slate-800/70 hover:text-white hover:border-[#00E5FF]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00F0FF] disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    >
      {children}
    </button>
  );
}

export function TextField({
  label,
  icon,
  error,
  id,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  icon?: ReactNode;
  error?: string;
}) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-slate-300">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {icon && (
          <span className="pointer-events-none absolute left-3.5 text-slate-400" aria-hidden="true">
            {icon}
          </span>
        )}
        <input
          id={id}
          {...props}
          className={`field-input w-full rounded-xl py-3 text-sm ${icon ? 'pl-11 pr-4' : 'px-4'} ${error ? 'border-rose-400/70 focus:border-rose-400 focus:shadow-[0_0_0_3px_rgba(251,113,133,0.16)]' : ''} ${className}`}
        />
      </div>
      {error && (
        <p className="text-xs text-rose-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function PasswordField({
  label,
  icon,
  error,
  id,
  className = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label?: string;
  icon?: ReactNode;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-slate-300">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {icon && (
          <span className="pointer-events-none absolute left-3.5 text-slate-400" aria-hidden="true">
            {icon}
          </span>
        )}
        <input
          id={id}
          {...props}
          type={visible ? 'text' : 'password'}
          className={`field-input w-full rounded-xl py-3 pr-11 text-sm ${icon ? 'pl-11' : 'pl-4'} ${error ? 'border-rose-400/70 focus:border-rose-400 focus:shadow-[0_0_0_3px_rgba(251,113,133,0.16)]' : ''} ${className}`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-3 p-1 rounded-md text-slate-400 hover:text-[#00E5FF] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {error && (
        <p className="text-xs text-rose-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-skeleton rounded-xl bg-slate-700/35 ${className}`}
      aria-hidden="true"
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="surface-card rounded-2xl p-10 text-center max-w-lg mx-auto">
      <div className="mx-auto mb-4 w-12 h-12 rounded-2xl bg-[#00E5FF]/10 border border-[#00E5FF]/20 flex items-center justify-center text-[#00E5FF]">
        {icon}
      </div>
      <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
      <p className="mt-2 text-sm text-slate-400 leading-relaxed">{description}</p>
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200 flex flex-wrap items-center justify-between gap-3"
    >
      <span>{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="text-xs font-semibold text-white underline underline-offset-2 hover:text-[#00E5FF] cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function InfoBanner({
  children,
  tone = 'cyan',
}: {
  children: ReactNode;
  tone?: 'cyan' | 'amber' | 'emerald';
}) {
  const styles = {
    cyan: 'border-[#00E5FF]/25 bg-[#00E5FF]/8 text-cyan-100',
    amber: 'border-amber-400/30 bg-amber-400/10 text-amber-100',
    emerald: 'border-[#00E676]/25 bg-[#00E676]/10 text-emerald-100',
  };
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${styles[tone]}`}>
      {children}
    </div>
  );
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  const normalized = Math.min(4, Math.max(1, score - (score > 4 ? 1 : 0)));
  const labels = ['Weak', 'Fair', 'Good', 'Strong'];
  const colors = ['bg-rose-400', 'bg-amber-400', 'bg-[#00E5FF]', 'bg-[#00E676]'];
  const textColors = ['text-rose-300', 'text-amber-300', 'text-[#00E5FF]', 'text-[#00E676]'];

  return (
    <div className="space-y-1.5 pt-1">
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className={`h-1.5 rounded-full transition-colors ${idx <= normalized ? colors[normalized - 1] : 'bg-slate-700/60'}`}
          />
        ))}
      </div>
      <p className={`text-xs ${textColors[normalized - 1]}`}>
        Password strength: {labels[normalized - 1]}
      </p>
    </div>
  );
}
