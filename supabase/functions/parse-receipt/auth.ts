// Anonymous JWT authentication module for the parse-receipt Edge Function.
//
// Privacy guarantees:
// - Verifies Supabase Anonymous Auth JWTs directly against Supabase Auth
//   (/auth/v1/user) without storing any user profile, PII, or request history.
// - Derives an ephemeral one-way SHA-256 subject key (salted per runtime
//   instance) for in-memory rate limiting so raw user IDs are never persisted
//   or logged.

import { ParseApiError } from './errors.ts';

export type AuthConfig = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  /** When true (default), rejects non-anonymous user accounts to enforce strict anonymity. */
  requireAnonymous: boolean;
  /** Timeout for the Supabase Auth verification request. */
  timeoutMs?: number;
};

export type VerifiedAnonymousSession = {
  /** Ephemeral salted hash used only for in-memory rate limiting. */
  subjectKey: string;
  isAnonymous: boolean;
};

type SupabaseUserPayload = {
  id?: unknown;
  is_anonymous?: unknown;
  app_metadata?: { provider?: unknown } | null;
};

const DEFAULT_AUTH_TIMEOUT_MS = 5_000;

// Ephemeral per-isolate salt so subject hashes cannot be correlated across restarts.
const RUNTIME_SALT = crypto.randomUUID();

function extractBearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? request.headers.get('Authorization');
  if (!header) {
    throw new ParseApiError('UNAUTHORIZED', 'Missing Authorization header.');
  }
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match || !match[1]) {
    throw new ParseApiError('UNAUTHORIZED', 'Invalid Authorization header format.');
  }
  return match[1];
}

async function hashSubject(rawUserId: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${RUNTIME_SALT}:${rawUserId}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function resolveAuthConfig(env: Record<string, string | undefined>): AuthConfig {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const supabaseAnonKey =
    env.SUPABASE_ANON_KEY?.trim() || env.SUPABASE_PUBLISHABLE_KEY?.trim() || '';

  if (!supabaseUrl || !/^https?:\/\//.test(supabaseUrl) || !supabaseAnonKey) {
    throw new ParseApiError('SCANNING_UNAVAILABLE', 'Authentication service is not configured.');
  }

  const requireAnonRaw = env.AUTH_REQUIRE_ANONYMOUS?.trim().toLowerCase();
  const requireAnonymous = requireAnonRaw === undefined || requireAnonRaw === ''
    ? true
    : requireAnonRaw === 'true' || requireAnonRaw === '1';

  return { supabaseUrl, supabaseAnonKey, requireAnonymous };
}

/**
 * Verifies the caller's Bearer JWT against Supabase Auth.
 * Never logs or persists the token or user ID.
 */
export async function verifyAnonymousRequest(
  request: Request,
  config: AuthConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifiedAnonymousSession> {
  const token = extractBearerToken(request);

  // Reject the public anon/publishable key itself if sent as a Bearer token:
  // callers must obtain an anonymous session JWT from /auth/v1/signup.
  if (token === config.supabaseAnonKey) {
    throw new ParseApiError('UNAUTHORIZED', 'An anonymous session token is required.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? DEFAULT_AUTH_TIMEOUT_MS);

  try {
    const response = await fetchImpl(`${config.supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) {
      throw new ParseApiError('UNAUTHORIZED');
    }
    if (!response.ok) {
      throw new ParseApiError('SCANNING_UNAVAILABLE');
    }

    let user: SupabaseUserPayload | null = null;
    try {
      user = (await response.json()) as SupabaseUserPayload;
    } catch {
      throw new ParseApiError('SCANNING_UNAVAILABLE');
    }

    if (!user || typeof user.id !== 'string' || user.id.trim() === '') {
      throw new ParseApiError('UNAUTHORIZED');
    }

    const isAnonymous =
      user.is_anonymous === true || user.app_metadata?.provider === 'anonymous';

    if (config.requireAnonymous && !isAnonymous) {
      throw new ParseApiError('UNAUTHORIZED', 'Only anonymous sessions are accepted.');
    }

    return {
      subjectKey: await hashSubject(user.id),
      isAnonymous,
    };
  } catch (error) {
    if (error instanceof ParseApiError) throw error;
    throw new ParseApiError('SCANNING_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
}
