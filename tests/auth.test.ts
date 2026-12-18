import {
  AnonymousAuthError,
  createAnonymousAuthClient,
  type AnonymousAuthConfig,
  type AnonymousSession,
  type SessionStorage,
} from '@/features/auth/anonymousAuth';

const authConfig: AnonymousAuthConfig = {
  supabaseUrl: 'https://example.test',
  publishableKey: 'pub-key-123',
};

function memoryStorage(initial: AnonymousSession | null = null): SessionStorage & { current: AnonymousSession | null } {
  const store = {
    current: initial,
    read() {
      return store.current;
    },
    write(session: AnonymousSession) {
      store.current = session;
    },
    clear() {
      store.current = null;
    },
  };
  return store;
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('createAnonymousAuthClient', () => {
  it('signs in anonymously with zero PII and caches the session', async () => {
    const storage = memoryStorage();
    let nowMs = 1_000_000;
    const fetchImpl = jest.fn().mockResolvedValue(
      jsonResponse(200, {
        access_token: 'anon-jwt-1',
        refresh_token: 'refresh-1',
        expires_in: 3600,
      }),
    );

    const client = createAnonymousAuthClient({ storage, fetchImpl, now: () => nowMs });
    const first = await client.getAccessToken(authConfig);
    const second = await client.getAccessToken(authConfig);

    expect(first).toBe('anon-jwt-1');
    expect(second).toBe('anon-jwt-1');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://example.test/auth/v1/signup');
    expect(init.body).toBe('{}');
    expect(init.headers.apikey).toBe('pub-key-123');
    expect(storage.current?.accessToken).toBe('anon-jwt-1');
  });

  it('silently refreshes an expiring session using refresh_token', async () => {
    let nowMs = 1_000_000;
    const storage = memoryStorage({
      accessToken: 'old-jwt',
      refreshToken: 'refresh-old',
      expiresAt: nowMs + 10_000, // within 60s refresh buffer
    });
    const fetchImpl = jest.fn().mockResolvedValue(
      jsonResponse(200, {
        access_token: 'refreshed-jwt',
        refresh_token: 'refresh-new',
        expires_in: 3600,
      }),
    );

    const client = createAnonymousAuthClient({ storage, fetchImpl, now: () => nowMs });
    const token = await client.getAccessToken(authConfig);

    expect(token).toBe('refreshed-jwt');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://example.test/auth/v1/token?grant_type=refresh_token');
  });

  it('falls back to a fresh anonymous signup when refresh token is rejected', async () => {
    const nowMs = 1_000_000;
    const storage = memoryStorage({
      accessToken: 'expired-jwt',
      refreshToken: 'revoked-refresh',
      expiresAt: nowMs - 1000,
    });
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(400, { error: 'invalid_grant' }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          access_token: 'brand-new-anon-jwt',
          refresh_token: 'new-refresh',
          expires_in: 3600,
        }),
      );

    const client = createAnonymousAuthClient({ storage, fetchImpl, now: () => nowMs });
    const token = await client.getAccessToken(authConfig);

    expect(token).toBe('brand-new-anon-jwt');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1][0]).toBe('https://example.test/auth/v1/signup');
  });

  it('clears cached and stored session on clearSession()', async () => {
    const storage = memoryStorage({
      accessToken: 'anon-jwt',
      refreshToken: 'refresh-1',
      expiresAt: Date.now() + 3_600_000,
    });
    const client = createAnonymousAuthClient({ storage, fetchImpl: jest.fn() });
    client.clearSession();
    expect(storage.current).toBeNull();
  });

  it('throws AUTH_FAILED when Supabase anonymous signup fails', async () => {
    const storage = memoryStorage();
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(500, { error: 'down' }));
    const client = createAnonymousAuthClient({ storage, fetchImpl });

    await expect(client.getAccessToken(authConfig)).rejects.toThrow(AnonymousAuthError);
  });
});
