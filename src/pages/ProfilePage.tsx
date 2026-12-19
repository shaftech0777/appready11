import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, LogOut, Mail, Shield, User } from 'lucide-react';
import {
  ErrorBanner,
  InfoBanner,
  PasswordField,
  PasswordStrengthMeter,
  PrimaryButton,
  SecondaryButton,
  SkeletonBlock,
  TextField,
} from '../components/ui/Primitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout.tsx';
import { api } from '../lib/api.ts';

export function ProfilePage() {
  const { authMode, refreshProfile, updatePassword, signOut } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('');
  const [createdAt, setCreatedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getProfile();
      setDisplayName(res.profile.displayName);
      setEmail(res.profile.email);
      setRole(res.profile.role);
      setCreatedAt(res.profile.createdAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProfile();
  }, []);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!displayName.trim()) {
      setError('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      await api.updateProfile({ displayName: displayName.trim(), email: email.trim() });
      await refreshProfile();
      notify('Profile updated.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Passwords do not match.');
      return;
    }
    setPwSaving(true);
    const result = await updatePassword(newPassword);
    setPwSaving(false);
    if (!result.ok) {
      setPwError(result.error || 'Unable to update password.');
      return;
    }
    setNewPassword('');
    setConfirmPassword('');
    notify('Password updated successfully.', 'success');
  };

  const handleSignOut = async () => {
    await signOut();
    notify('You have been signed out.', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <WorkspaceLayout breadcrumb="Profile">
      <div className="max-w-3xl mx-auto space-y-6 animate-surface">
        <div>
          <h1 className="font-display text-3xl font-bold text-white tracking-tight">Profile</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Manage your workspace identity and account security credentials.
          </p>
        </div>

        {error && <ErrorBanner message={error} onRetry={loading ? () => void loadProfile() : undefined} />}

        {loading ? (
          <SkeletonBlock className="h-64" />
        ) : (
          <>
            <form onSubmit={handleSaveProfile} className="surface-card rounded-2xl p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-500/15 pb-3">
                <h2 className="font-display text-lg font-semibold text-white">Account Information</h2>
                <span className="text-xs text-slate-400 capitalize">
                  {role.replace(/_/g, ' ')} {createdAt ? `· Joined ${new Date(createdAt).toLocaleDateString()}` : ''}
                </span>
              </div>

              <TextField
                id="profile-name"
                label="Display Name"
                icon={<User className="w-4 h-4" />}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />

              <TextField
                id="profile-email"
                label="Email Address"
                type="email"
                icon={<Mail className="w-4 h-4" />}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={authMode === 'supabase'}
                required
              />
              {authMode === 'supabase' && (
                <p className="text-xs text-slate-400 -mt-2">
                  Email is managed by Supabase Authentication.
                </p>
              )}

              <div className="pt-1">
                <PrimaryButton type="submit" loading={saving}>
                  Save Profile
                </PrimaryButton>
              </div>
            </form>

            {authMode === 'supabase' ? (
              <form onSubmit={handlePasswordChange} className="surface-card rounded-2xl p-6 sm:p-7 space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-500/15 pb-3">
                  <Shield className="w-4 h-4 text-[#00E5FF]" />
                  <h2 className="font-display text-lg font-semibold text-white">Update Password</h2>
                </div>
                {pwError && <ErrorBanner message={pwError} />}
                <PasswordField
                  id="new-password"
                  label="New Password"
                  icon={<Lock className="w-4 h-4" />}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <PasswordStrengthMeter password={newPassword} />
                <PasswordField
                  id="confirm-new-password"
                  label="Confirm New Password"
                  icon={<Lock className="w-4 h-4" />}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <div className="pt-1">
                  <SecondaryButton type="submit" disabled={pwSaving}>
                    {pwSaving ? 'Updating...' : 'Change Password'}
                  </SecondaryButton>
                </div>
              </form>
            ) : (
              <InfoBanner tone="amber">
                Password management is disabled in Demo Workspace mode. Configure Supabase Authentication in your environment to enable personal accounts.
              </InfoBanner>
            )}

            <section className="surface-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">Session</h2>
                <p className="text-xs text-slate-400 mt-0.5">Sign out of your current workspace session on this browser.</p>
              </div>
              <SecondaryButton type="button" onClick={() => void handleSignOut()}>
                <LogOut className="w-4 h-4" />
                Sign out
              </SecondaryButton>
            </section>
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
}
