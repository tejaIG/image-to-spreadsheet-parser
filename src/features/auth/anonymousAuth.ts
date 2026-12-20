// Anonymous authentication uses app-private encrypted credential storage.
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

export type AnonymousAuthConfig = {
  supabaseUrl: string;
  publishableKey: string;
};

export type AnonymousSession = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
};

type MaybePromise<T> = T | Promise<T>;

export type SessionStorage = {
  read(): MaybePromise<AnonymousSession | null>;
  write(session: AnonymousSession): MaybePromise<void>;
  clear(): MaybePromise<void>;
};

export type AnonymousAuthErrorCode = 'AUTH_FAILED' | 'AUTH_NETWORK_ERROR' | 'CANCELED' | 'RATE_LIMITED';

export class AnonymousAuthError extends Error {
  constructor(public readonly code: AnonymousAuthErrorCode) {
    super(code);
    this.name = 'AnonymousAuthError';
  }
}

const REFRESH_BUFFER_MS = 60_000;
const AUTH_TIMEOUT_MS = 10_000;
const SESSION_KEY = 'receiptsheet.anonymous-session.v2';
const LEGACY_FILENAME = 'anonymous-session-v1.json';
const STORE_OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

function parseSessionPayload(body: unknown, nowMs: number): AnonymousSession | null {
  if (!body || typeof body !== 'object') return null;
  const data = body as Record<string, unknown>;
  if (typeof data.access_token !== 'string' || !data.access_token.trim()) return null;
  const refreshToken = typeof data.refresh_token === 'string' && data.refresh_token.trim() ? data.refresh_token : null;
  let expiresAt = nowMs + 3_600_000;
  if (typeof data.expires_at === 'number' && Number.isFinite(data.expires_at)) {
    expiresAt = data.expires_at > 1e12 ? data.expires_at : data.expires_at * 1000;
  } else if (typeof data.expires_in === 'number' && Number.isFinite(data.expires_in) && data.expires_in > 0) {
    expiresAt = nowMs + data.expires_in * 1000;
  }
  return { accessToken: data.access_token, refreshToken, expiresAt };
}

function decodeStoredSession(text: string | null): AnonymousSession | null {
  if (!text) return null;
  const parsed = JSON.parse(text) as Partial<AnonymousSession> | null;
  if (!parsed || typeof parsed.accessToken !== 'string' || !parsed.accessToken ||
      typeof parsed.expiresAt !== 'number' || !Number.isFinite(parsed.expiresAt)) return null;
  return {
    accessToken: parsed.accessToken,
    refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
    expiresAt: parsed.expiresAt,
  };
}

export function createSecureSessionStorage(): SessionStorage {
  const legacy = () => new File(Paths.document, LEGACY_FILENAME);
  const removeLegacy = () => {
    const file = legacy();
    if (file.exists) file.delete();
  };
  return {
    async read() {
      try {
        const secure = decodeStoredSession(await SecureStore.getItemAsync(SESSION_KEY, STORE_OPTIONS));
        if (secure) {
          removeLegacy();
          return secure;
        }
        // Migrate an existing development/older install without retaining plaintext tokens.
        const file = legacy();
        const old = file.exists ? decodeStoredSession(file.textSync()) : null;
        if (old) await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(old), STORE_OPTIONS);
        removeLegacy();
        return old;
      } catch {
        // Scans can still use an in-memory session if the secure store is unavailable.
        try { removeLegacy(); } catch { /* Retried on next launch. */ }
        return null;
      }
    },
    async write(session) {
      await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session), STORE_OPTIONS);
      removeLegacy();
    },
    async clear() {
      await SecureStore.deleteItemAsync(SESSION_KEY, STORE_OPTIONS);
      removeLegacy();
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
  clearSession(): Promise<void>;
  deleteAccount(config: AnonymousAuthConfig, parseUrl: string): Promise<boolean>;
};

/** Let callers cancel independently while keeping a single shared authentication request. */
function waitForSession(promise: Promise<AnonymousSession>, signal?: AbortSignal): Promise<AnonymousSession> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new AnonymousAuthError('CANCELED'));
  return new Promise((resolve, reject) => {
    const cancel = () => reject(new AnonymousAuthError('CANCELED'));
    signal.addEventListener('abort', cancel, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel)).catch(() => {});
  });
}

export function createAnonymousAuthClient(options: AnonymousAuthClientOptions = {}): AnonymousAuthClient {
  const storage = options.storage ?? createSecureSessionStorage();
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  let cached: AnonymousSession | null = null;
  let inFlight: { controller: AbortController; promise: Promise<AnonymousSession> } | null = null;
  let clearing: Promise<void> | null = null;

  const isFresh = (session: AnonymousSession | null): boolean =>
    session !== null && session.expiresAt - now() > REFRESH_BUFFER_MS;

  async function requestSession(
    url: string, config: AnonymousAuthConfig, payload: Record<string, unknown>, signal: AbortSignal,
  ): Promise<AnonymousSession | null> {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', apikey: config.publishableKey },
        body: JSON.stringify(payload),
        signal,
      });
    } catch {
      if (signal.aborted) throw new AnonymousAuthError('CANCELED');
      throw new AnonymousAuthError('AUTH_NETWORK_ERROR');
    }
    if (response.status === 429) throw new AnonymousAuthError('RATE_LIMITED');
    // Only revoked/invalid refresh tokens justify creating a new anonymous user.
    if (response.status === 400 || response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new AnonymousAuthError('AUTH_FAILED');
    try {
      return parseSessionPayload(await response.json(), now());
    } catch {
      throw new AnonymousAuthError('AUTH_FAILED');
    }
  }

  async function acquireSession(config: AnonymousAuthConfig, signal: AbortSignal, allowSignup = true): Promise<AnonymousSession> {
    const baseUrl = config.supabaseUrl.replace(/\/+$/, '');
    const existing = cached ?? await storage.read();
    if (signal.aborted) throw new AnonymousAuthError('CANCELED');
    if (existing && isFresh(existing)) return (cached = existing);

    let session: AnonymousSession | null = null;
    if (existing?.refreshToken) {
      session = await requestSession(
        `${baseUrl}/auth/v1/token?grant_type=refresh_token`, config,
        { refresh_token: existing.refreshToken }, signal,
      );
    }
    if (!session && allowSignup) {
      session = await requestSession(`${baseUrl}/auth/v1/signup`, config, { data: { receiptsheet_guest: true } }, signal);
    }
    if (signal.aborted) throw new AnonymousAuthError('CANCELED');
    if (!session) throw new AnonymousAuthError('AUTH_FAILED');
    cached = session;
    try { await storage.write(session); } catch { /* Remains in memory for this launch. */ }
    return session;
  }

  function clearSession(): Promise<void> {
    if (clearing) return clearing;
    const active = inFlight;
    active?.controller.abort();
    clearing = (async () => {
      try { await active?.promise; } catch { /* Canceled or failed auth. */ }
      cached = null;
      await storage.clear();
    })().finally(() => { clearing = null; });
    return clearing;
  }

  return {
    async getAccessToken(config, signal) {
      if (clearing) await clearing;
      if (signal?.aborted) throw new AnonymousAuthError('CANCELED');
      if (cached && isFresh(cached)) return cached.accessToken;
      if (!inFlight) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
        const promise = acquireSession(config, controller.signal)
          .catch((error: unknown) => {
            if (controller.signal.aborted) throw new AnonymousAuthError('AUTH_NETWORK_ERROR');
            throw error;
          })
          .finally(() => {
            clearTimeout(timer);
            inFlight = null;
          });
        inFlight = { controller, promise };
      }
      return (await waitForSession(inFlight.promise, signal)).accessToken;
    },
    clearSession,
    async deleteAccount(config, parseUrl) {
      if (clearing) await clearing;
      if (inFlight) await inFlight.promise;
      if (!cached && !(await storage.read())) return false;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
      try {
        const session = await acquireSession(config, controller.signal, false);
        const response = await fetchImpl(parseUrl, {
          method: 'DELETE',
          headers: { apikey: config.publishableKey, Authorization: `Bearer ${session.accessToken}` },
          signal: controller.signal,
        });
        if (!response.ok) throw new AnonymousAuthError('AUTH_FAILED');
        await clearSession();
        return true;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

const defaultClient = createAnonymousAuthClient();

export const getAnonymousAccessToken = defaultClient.getAccessToken;
export const clearAnonymousSession = defaultClient.clearSession;
export const deleteAnonymousAccount = defaultClient.deleteAccount;
