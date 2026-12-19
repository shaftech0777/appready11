import type { NextFunction, Request, Response } from 'express';
import type { UserProfile } from '../../shared/types.ts';
import { getConfig } from '../config.ts';
import { EmailNotVerifiedError, ForbiddenError, UnauthorizedError } from '../errors.ts';
import { getRepositories } from '../repositories/index.ts';
import { getSupabaseAuthClient } from '../repositories/supabase-client.ts';

export interface AuthenticatedRequest extends Request {
  requestId?: string;
  authUser?: UserProfile;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function isSupabaseUserEmailVerified(user: {
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
}): boolean {
  return Boolean(user.email_confirmed_at || user.confirmed_at);
}

/**
 * Verifies user identity from Supabase JWT in production (`DATABASE_MODE=supabase`).
 * Enforces verified email when `REQUIRE_EMAIL_VERIFICATION` is enabled (default true).
 * Never trusts userId fields submitted in request body or query params.
 * In `demo` mode, explicitly scopes requests to the local demo workspace profile.
 */
export async function authenticateRequest(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const config = getConfig();

    if (config.databaseMode === 'demo') {
      const repos = getRepositories();
      const profile = await repos.users.getProfile('demo-user-01');
      if (!profile) {
        next(new UnauthorizedError('Demo workspace profile is unavailable.'));
        return;
      }
      req.authUser = profile;
      next();
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      next(new UnauthorizedError('Missing Authorization Bearer token.'));
      return;
    }

    const supabase = getSupabaseAuthClient();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      next(new UnauthorizedError('Invalid or expired session token.'));
      return;
    }

    if (config.requireEmailVerification && !isSupabaseUserEmailVerified(data.user)) {
      next(
        new EmailNotVerifiedError(
          'Your email address has not been verified yet. Confirm your email before accessing protected features.',
        ),
      );
      return;
    }

    const repos = getRepositories();
    let profile = await repos.users.getProfile(data.user.id);
    if (!profile) {
      profile = await repos.users.upsertProfile({
        id: data.user.id,
        email: data.user.email || '',
        displayName:
          String(
            data.user.user_metadata?.display_name ||
              data.user.user_metadata?.full_name ||
              data.user.email?.split('@')[0] ||
              'Developer',
          ),
        role: 'developer',
      });
    }

    req.authUser = profile;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuthUser(req: AuthenticatedRequest): UserProfile {
  if (!req.authUser) {
    throw new UnauthorizedError('Authentication required.');
  }
  return req.authUser;
}

export function assertResourceOwnership(
  resourceOwnerId: string | undefined,
  user: UserProfile,
): void {
  // In demo mode, seeded records without ownerId belong to demo-user-01
  const effectiveOwner = resourceOwnerId || (getConfig().databaseMode === 'demo' ? 'demo-user-01' : '');
  if (!effectiveOwner || effectiveOwner !== user.id) {
    throw new ForbiddenError('You do not have permission to access this resource.');
  }
}
