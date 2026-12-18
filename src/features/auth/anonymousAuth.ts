// Privacy-first anonymous authentication client (Supabase Anonymous Sign-Ins).
//
// Zero personal data is collected or stored: no email, phone, name, or profile.
// The client obtains a short-lived anonymous JWT from Supabase Auth, refreshes
// it silently before expiry, and lets the user wipe the local session at any
// time from the Privacy screen.

import { File, Paths } from 'expo-file-system';

export type AnonymousAuthConfig = {
  supabaseUrl: string;
  publishableKey: string;
};

export type AnonymousSession = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number; // epoch milliseconds
};

export type SessionStorage = {
  read(): AnonymousSession | null;
  write(session: AnonymousSession): void;
  clear(): void;
};

export type AnonymousAuthErrorCode = 'AUTH_FAILED' | 'AUTH_NETWORK_ERROR' | 'CANCELED';

export class AnonymousAuthError extends Error {
  constructor(public readonly code: AnonymousAuthErrorCode) {
    super(code);
    this.name = 'AnonymousAuthError';
  }
}

type SupabaseTokenResponse = {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  expires_at?: unknown;
};

const REFRESH_BUFFER_MS = 60_000;
const DEFAULT_TTL_SECONDS = 3600;
const SESSION_FILENAME = 'anonymous-session-v1.json';

function parseSessionPayload(body: unknown, nowMs: number): AnonymousSession | null {
  if (!body || typeof body !== 'object') return null;
  const data = body as SupabaseTokenResponse;
  if (typeof data.access_token !== 'string' || data.access_token.trim() === '') return null;

  const refreshToken =
    typeof data.refresh_token === 'string' && data.refresh_token.trim() !== ''
      ? data.refresh_token
      : null;

  let expiresAt: number;
  if (typeof data.expires_at === 'number' && Number.isFinite(data.expires_at)) {
    // Supabase returns expires_at in Unix seconds.
    expiresAt = data.expires_at > 1e12 ? data.expires_at : data.expires_at * 1000;
  } else if (typeof data.expires_in === 'number' && Number.isFinite(data.expires_in) && data.expires_in > 0) {
    expiresAt = nowMs + data.expires_in * 1000;
  } else {
    expiresAt = nowMs + DEFAULT_TTL_SECONDS * 1000;
  }

  return {
    accessToken: data.access_token,
    refreshToken,
    expiresAt,
  };
}

/**
 * Default on-device storage for the ephemeral anonymous session token.
 * Uses app-private document storage so it works in Expo Go without extra native
 * modules; can be swapped for expo-secure-store via the SessionStorage interface.
 */
export function createFileSessionStorage(): SessionStorage {
  const sessionFile = () => new File(Paths.document, SESSION_FILENAME);
  return {
    read() {
      try {
        const file = sessionFile();
        if (!file.exists) return null;
        const parsed = JSON.parse(file.textSync()) as Partial<AnonymousSession>;
        if (
          typeof parsed.accessToken === 'string' &&
          typeof parsed.expiresAt === 'number' &&
          Number.isFinite(parsed.expiresAt)
        ) {
          return {
            accessToken: parsed.accessToken,
            refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
            expiresAt: parsed.expiresAt,
          };
        }
        return null;
      } catch {
        return null;
      }
    },
    write(session) {
      try {
        const file = sessionFile();
        file.create({ overwrite: true });
        file.write(JSON.stringify(session));
      } catch {
        // Non-fatal: the session stays cached in memory for the current launch.
      }
    },
    clear() {
      try {
        const file = sessionFile();
        if (file.exists) file.delete();
      } catch {
        // Best-effort cleanup.
      }
    },
  };
}

export type AnonymousAuthClientOptions = {
  storage?: SessionStorage;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

export type AnonymousAuthClient = {
  getAccessToken(config: AnonymousAuthConfig, signal?: AbortSignal): Promise<string>;
  clearSession(): void;
};

export function createAnonymousAuthClient(
  options: AnonymousAuthClientOptions = {},
): AnonymousAuthClient {
  const storage = options.storage ?? createFileSessionStorage();
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;

  let cached: AnonymousSession | null = null;
  let inFlight: Promise<AnonymousSession> | null = null;

  function isFresh(session: AnonymousSession | null): session is AnonymousSession {
    return session !== null && session.expiresAt - now() > REFRESH_BUFFER_MS;
  }

  async function requestSession(
    url: string,
    publishableKey: string,
    payload: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<AnonymousSession | null> {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          apikey: publishableKey,
        },
        body: JSON.stringify(payload),
        signal,
      });
    } catch {
      if (signal?.aborted) throw new AnonymousAuthError('CANCELED');
      throw new AnonymousAuthError('AUTH_NETWORK_ERROR');
    }

    if (!response.ok) return null;
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      return null;
    }
    return parseSessionPayload(body, now());
  }

  async function acquireSession(
    config: AnonymousAuthConfig,
    signal?: AbortSignal,
  ): Promise<AnonymousSession> {
    const baseUrl = config.supabaseUrl.trim().replace(/\/+$/, '');
    const existing = cached ?? storage.read();

    // 1. Try silent refresh if we have a refresh token.
    if (existing?.refreshToken) {
      const refreshed = await requestSession(
        `${baseUrl}/auth/v1/token?grant_type=refresh_token`,
        config.publishableKey,
        { refresh_token: existing.refreshToken },
        signal,
      );
      if (refreshed) {
        cached = refreshed;
        storage.write(refreshed);
        return refreshed;
      }
    }

    // 2. Otherwise create a brand-new zero-PII anonymous session.
    const created = await requestSession(
      `${baseUrl}/auth/v1/signup`,
      config.publishableKey,
      {},
      signal,
    );
    if (!created) {
      throw new AnonymousAuthError('AUTH_FAILED');
    }

    cached = created;
    storage.write(created);
    return created;
  }

  return {
    async getAccessToken(config, signal) {
      if (signal?.aborted) throw new AnonymousAuthError('CANCELED');

      if (!cached) {
        cached = storage.read();
      }
      if (isFresh(cached)) {
        return cached.accessToken;
      }

      if (!inFlight) {
        inFlight = acquireSession(config, signal).finally(() => {
          inFlight = null;
        });
      }

      const session = await inFlight;
      return session.accessToken;
    },

    clearSession() {
      cached = null;
      storage.clear();
    },
  };
}

const defaultClient = createAnonymousAuthClient();

export function getAnonymousAccessToken(
  config: AnonymousAuthConfig,
  signal?: AbortSignal,
): Promise<string> {
  return defaultClient.getAccessToken(config, signal);
}

export function clearAnonymousSession(): void {
  defaultClient.clearSession();
}
