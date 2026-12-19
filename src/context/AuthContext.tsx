import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { UserProfile } from '../../shared/types.ts';
import { api, ApiError, setAccessTokenProvider, setUnauthorizedHandler } from '../lib/api.ts';
import { getSupabaseClient, isSupabaseFrontendConfigured } from '../lib/supabase.ts';

export type AuthMode = 'supabase' | 'demo' | 'loading';

function isUserEmailVerified(user: User | null): boolean {
  if (!user) return false;
  return Boolean(user.email_confirmed_at || user.confirmed_at);
}

export interface AuthContextValue {
  authMode: AuthMode;
  loading: boolean;
  isSupabaseConfigured: boolean;
  requireEmailVerification: boolean;
  session: Session | null;
  supabaseUser: User | null;
  profile: UserProfile | null;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  authError: string | null;
  pendingVerificationEmail: string | null;
  setPendingVerificationEmail: (email: string | null) => void;
  refreshProfile: () => Promise<UserProfile | null>;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string; needsVerification?: boolean }>;
  signUp: (params: {
    fullName: string;
    email: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string; needsEmailVerification?: boolean }>;
  resendVerificationEmail: (email: string) => Promise<{ ok: boolean; error?: string }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  updatePassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  setProfileState: (profile: UserProfile) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authMode, setAuthMode] = useState<AuthMode>('loading');
  const [loading, setLoading] = useState(true);
  const [requireEmailVerification, setRequireEmailVerification] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);

  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;
  const requireEmailVerificationRef = useRef(true);
  requireEmailVerificationRef.current = requireEmailVerification;

  // Wire centralized Bearer token provider for every protected API request
  useEffect(() => {
    setAccessTokenProvider(async () => {
      if (sessionRef.current?.access_token) {
        return sessionRef.current.access_token;
      }
      const supabase = getSupabaseClient();
      if (!supabase) return null;
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    });

    setUnauthorizedHandler(() => {
      if (authMode === 'supabase') {
        setSession(null);
        setProfile(null);
        setAuthError('Your session expired. Please sign in again.');
      }
    });

    return () => {
      setAccessTokenProvider(null);
      setUnauthorizedHandler(null);
    };
  }, [authMode]);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const me = await api.getAuthMe();
      setProfile(me.user);
      setAuthError(null);
      return me.user;
    } catch (err) {
      if (authMode === 'supabase') {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify account profile.');
      }
      return null;
    }
  }, [authMode]);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseClient();
    let subscription: { unsubscribe: () => void } | null = null;

    async function bootstrapAuth() {
      try {
        const health = await api.getHealth();
        if (!active) return;
        const mode: AuthMode = health.databaseMode === 'supabase' ? 'supabase' : 'demo';
        const enforceVerification = health.requireEmailVerification ?? true;
        setAuthMode(mode);
        setRequireEmailVerification(enforceVerification);
        requireEmailVerificationRef.current = enforceVerification;

        if (mode === 'demo') {
          try {
            const me = await api.getAuthMe();
            if (active) setProfile(me.user);
          } catch {
            // Backend unreachable will surface on workspace pages
          }
          if (active) setLoading(false);
          return;
        }

        // Supabase mode: never silently fall back to demo user
        if (!supabase) {
          if (active) {
            setSession(null);
            setProfile(null);
            setLoading(false);
          }
          return;
        }

        const { data } = await supabase.auth.getSession();
        if (!active) return;
        const initialSession = data.session;
        setSession(initialSession);
        sessionRef.current = initialSession;

        if (initialSession?.access_token) {
          if (enforceVerification && !isUserEmailVerified(initialSession.user)) {
            setPendingVerificationEmail(initialSession.user.email || null);
            setProfile(null);
          } else {
            try {
              const me = await api.getAuthMe();
              if (active) setProfile(me.user);
            } catch (err) {
              if (active) {
                setProfile(null);
                if (err instanceof ApiError && err.errorCode === 'EMAIL_NOT_VERIFIED') {
                  setPendingVerificationEmail(initialSession.user.email || null);
                  setAuthError(err.message);
                } else if (err instanceof ApiError && (err.status === 503 || err.errorCode === 'DEPENDENCY_UNAVAILABLE')) {
                  setAuthError(err.message);
                }
              }
            }
          }
        }

        const listener = supabase.auth.onAuthStateChange((_event, nextSession) => {
          if (!active) return;
          setSession(nextSession);
          sessionRef.current = nextSession;
          if (nextSession?.access_token) {
            if (requireEmailVerificationRef.current && !isUserEmailVerified(nextSession.user)) {
              setPendingVerificationEmail(nextSession.user.email || null);
              setProfile(null);
              return;
            }
            void api
              .getAuthMe()
              .then((me) => {
                if (active) {
                  setProfile(me.user);
                  setAuthError(null);
                  setPendingVerificationEmail(null);
                }
              })
              .catch((err) => {
                if (!active) return;
                setProfile(null);
                if (err instanceof ApiError && err.errorCode === 'EMAIL_NOT_VERIFIED') {
                  setPendingVerificationEmail(nextSession.user.email || null);
                  setAuthError(err.message);
                } else if (err instanceof ApiError && (err.status === 503 || err.errorCode === 'DEPENDENCY_UNAVAILABLE')) {
                  setAuthError(err.message);
                }
              });
          } else {
            setProfile(null);
          }
        });
        subscription = listener.data.subscription;
      } catch {
        // Never silently fall back to demo mode in production builds or when Supabase is configured
        if (active) {
          setAuthMode(import.meta.env.PROD || isSupabaseFrontendConfigured ? 'supabase' : 'demo');
          setAuthError('Unable to reach the AppReady AI backend API. Verify server connectivity.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void bootstrapAuth();

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        ok: false,
        error: 'Supabase frontend keys (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are not configured.',
      };
    }

    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      const lower = error.message.toLowerCase();
      if (lower.includes('email not confirmed')) {
        setPendingVerificationEmail(email.trim());
        return {
          ok: false,
          needsVerification: true,
          error: 'Please verify your email address before signing in.',
        };
      }
      return {
        ok: false,
        error: lower.includes('invalid login credentials')
          ? 'Invalid email or password. Please check your credentials and try again.'
          : error.message,
      };
    }

    if (requireEmailVerificationRef.current && data.session?.user && !isUserEmailVerified(data.session.user)) {
      await supabase.auth.signOut().catch(() => {});
      setSession(null);
      sessionRef.current = null;
      setProfile(null);
      setPendingVerificationEmail(email.trim());
      return {
        ok: false,
        needsVerification: true,
        error: 'Please verify your email address before signing in.',
      };
    }

    setSession(data.session);
    sessionRef.current = data.session;
    try {
      const me = await api.getAuthMe();
      setProfile(me.user);
      setPendingVerificationEmail(null);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.errorCode === 'EMAIL_NOT_VERIFIED' ||
          (err.status === 403 && err.message.toLowerCase().includes('verify')))
      ) {
        await supabase.auth.signOut().catch(() => {});
        setSession(null);
        sessionRef.current = null;
        setProfile(null);
        setPendingVerificationEmail(email.trim());
        return {
          ok: false,
          needsVerification: true,
          error: err.message || 'Please verify your email address before signing in.',
        };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Signed in, but could not verify profile with backend API.',
      };
    }
    return { ok: true };
  }, []);

  const signUp = useCallback(
    async ({ fullName, email, password }: { fullName: string; email: string; password: string }) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return {
          ok: false,
          error: 'Supabase frontend keys (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are not configured.',
        };
      }

      setAuthError(null);
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            display_name: fullName.trim(),
          },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        const lower = error.message.toLowerCase();
        return {
          ok: false,
          error: lower.includes('already registered')
            ? 'An account with this email already exists. Try signing in instead.'
            : error.message,
        };
      }

      // Supabase returns empty identities array if email is already registered under confirmation mode
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          ok: false,
          error: 'An account with this email already exists. Try signing in or resetting your password.',
        };
      }

      const needsVerification =
        !data.session ||
        (requireEmailVerificationRef.current && Boolean(data.user) && !isUserEmailVerified(data.user));

      if (needsVerification) {
        if (data.session) {
          // Ensure an unverified session is not retained if Supabase confirmation toggle is off
          await supabase.auth.signOut().catch(() => {});
          setSession(null);
          sessionRef.current = null;
          setProfile(null);
        }
        setPendingVerificationEmail(email.trim());
        return { ok: true, needsEmailVerification: true };
      }

      setSession(data.session);
      sessionRef.current = data.session;
      try {
        const me = await api.getAuthMe();
        setProfile(me.user);
      } catch {
        // Profile sync will retry on next authenticated route load
      }
      return { ok: true, needsEmailVerification: false };
    },
    [],
  );

  const resendVerificationEmail = useCallback(async (email: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Supabase frontend keys are not configured.' };
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Supabase frontend keys are not configured.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Supabase frontend keys are not configured.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    try {
      await api.logout();
    } catch {
      // Clear local session regardless of upstream logout status
    }
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setSession(null);
    sessionRef.current = null;
    if (authMode === 'supabase') {
      setProfile(null);
    }
    setPendingVerificationEmail(null);
  }, [authMode]);

  const isEmailVerified = useMemo(() => {
    if (authMode === 'demo') return true;
    if (!requireEmailVerification) return true;
    return isUserEmailVerified(session?.user ?? null);
  }, [authMode, requireEmailVerification, session]);

  const isAuthenticated = useMemo(() => {
    if (authMode === 'demo') return true;
    return Boolean(session?.access_token && isEmailVerified);
  }, [authMode, session, isEmailVerified]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authMode,
      loading,
      isSupabaseConfigured: isSupabaseFrontendConfigured,
      requireEmailVerification,
      session,
      supabaseUser: session?.user ?? null,
      profile,
      isAuthenticated,
      isEmailVerified,
      authError,
      pendingVerificationEmail,
      setPendingVerificationEmail,
      refreshProfile,
      signIn,
      signUp,
      resendVerificationEmail,
      requestPasswordReset,
      updatePassword,
      signOut,
      setProfileState: setProfile,
    }),
    [
      authMode,
      loading,
      requireEmailVerification,
      session,
      profile,
      isAuthenticated,
      isEmailVerified,
      authError,
      pendingVerificationEmail,
      refreshProfile,
      signIn,
      signUp,
      resendVerificationEmail,
      requestPasswordReset,
      updatePassword,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
