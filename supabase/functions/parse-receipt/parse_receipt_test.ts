// Deno tests for parse-receipt Edge Function (Gemini module, OpenAI module,
// provider migration switch, anonymous auth verification, rate limiting, and handler).
// Run with: cd supabase/functions/parse-receipt && deno test --allow-env

import { resolveAuthConfig, verifyAnonymousRequest } from './auth.ts';
import { ParseApiError } from './errors.ts';
import { createParseReceiptHandler } from './handler.ts';
import { createGeminiProvider } from './providers/gemini.ts';
import { resolveProviders } from './providers/index.ts';
import { createOpenAIProvider } from './providers/openai.ts';
import { extractReceiptImage, MAX_IMAGE_BYTES } from './image.ts';
import { parseModelJsonText } from './providers/prompt.ts';
import { DatabaseRateLimiter, InMemoryRateLimiter } from './rateLimit.ts';

declare const Deno: {
  test(name: string, fn: () => void | Promise<void>): void;
};

function assertEquals<T>(actual: T, expected: T, msg?: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`${msg ?? 'Assertion failed'}\nActual:   ${a}\nExpected: ${b}`);
  }
}

const TEST_BASE = 'https://example.test';

const VALID_JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);

function makeMultipartRequest(
  bytes: Uint8Array = VALID_JPEG,
  token = 'anon-jwt-123',
  filename = 'receipt.jpg',
): Request {
  const form = new FormData();
  form.append('image', new File([new Uint8Array(bytes)], filename, { type: 'image/jpeg' }));
  return new Request(`${TEST_BASE}/functions/v1/parse-receipt`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
}

function jsonRes(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

Deno.test('verifyAnonymousRequest accepts valid anonymous Supabase JWT and hashes subject', async () => {
  const config = resolveAuthConfig({
    SUPABASE_URL: TEST_BASE,
    SUPABASE_ANON_KEY: 'public-anon-key',
  });
  const fetchMock: typeof fetch = async (url, init) => {
    assertEquals(String(url), `${TEST_BASE}/auth/v1/user`);
    const h = init?.headers as Record<string, string>;
    assertEquals(h.apikey, 'public-anon-key');
    assertEquals(h.Authorization, 'Bearer anon-jwt-123');
    return jsonRes(200, { id: 'user-uuid-1', is_anonymous: true });
  };

  const session = await verifyAnonymousRequest(makeMultipartRequest(), config, fetchMock);
  assertEquals(session.isAnonymous, true);
  assertEquals(session.subjectKey.length, 64);
  if (session.subjectKey.includes('user-uuid-1')) {
    throw new Error('Raw user ID must never appear in subjectKey');
  }
});

Deno.test('verifyAnonymousRequest rejects non-anonymous accounts when AUTH_REQUIRE_ANONYMOUS=true', async () => {
  const config = resolveAuthConfig({
    SUPABASE_URL: TEST_BASE,
    SUPABASE_ANON_KEY: 'public-anon-key',
    AUTH_REQUIRE_ANONYMOUS: 'true',
  });
  const fetchMock: typeof fetch = async () => jsonRes(200, { id: 'user-1', is_anonymous: false });

  let caught: unknown;
  try {
    await verifyAnonymousRequest(makeMultipartRequest(), config, fetchMock);
  } catch (e) {
    caught = e;
  }
  assertEquals(caught instanceof ParseApiError ? caught.code : null, 'UNAUTHORIZED');
});

Deno.test('Gemini provider sends x-goog-api-key header and parses structured JSON', async () => {
  const fetchMock: typeof fetch = async (url, init) => {
    if (!String(url).includes('/models/gemini-2.5-flash:generateContent')) {
      throw new Error(`Unexpected Gemini URL: ${String(url)}`);
    }
    const headers = init?.headers as Record<string, string>;
    assertEquals(headers['x-goog-api-key'], 'gem-secret');
    return jsonRes(200, {
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              {
                text: JSON.stringify({
                  isReceipt: true,
                  merchant: 'Blue Bottle Coffee',
                  date: '2026-12-18',
                  subtotal: '10.00',
                  tax: '0.80',
                  total: '10.80',
                  currency: 'usd',
                }),
              },
            ],
          },
        },
      ],
    });
  };

  const provider = createGeminiProvider(
    { apiKey: 'gem-secret', model: 'gemini-2.5-flash', baseUrl: `${TEST_BASE}/v1beta` },
    fetchMock,
  );
  const result = await provider.parse(
    { image: { mimeType: 'image/jpeg', base64: 'AAAA', bytes: 4 }, requestId: 'r1' },
    new AbortController().signal,
  );
  assertEquals(result.provider, 'gemini');
  assertEquals(result.isReceipt, true);
  assertEquals(result.receipt, {
    merchant: 'Blue Bottle Coffee',
    date: '2026-12-18',
    subtotal: '10.00',
    tax: '0.80',
    total: '10.80',
    currency: 'USD',
  });
});

Deno.test('OpenAI provider sends store:false and strict json_schema and parses response', async () => {
  const fetchMock: typeof fetch = async (url, init) => {
    assertEquals(String(url), `${TEST_BASE}/v1/chat/completions`);
    const headers = init?.headers as Record<string, string>;
    assertEquals(headers.Authorization, 'Bearer openai-secret');
    const body = JSON.parse(String(init?.body));
    assertEquals(body.store, false);
    assertEquals(body.response_format.json_schema.strict, true);
    return jsonRes(200, {
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({
              isReceipt: true,
              merchant: 'Corner Bakery',
              date: '2026-12-18',
              subtotal: '12.50',
              tax: '1.00',
              total: '13.50',
              currency: null,
            }),
          },
        },
      ],
    });
  };

  const provider = createOpenAIProvider(
    { apiKey: 'openai-secret', model: 'gpt-4.1-mini', baseUrl: `${TEST_BASE}/v1` },
    fetchMock,
  );
  const result = await provider.parse(
    { image: { mimeType: 'image/jpeg', base64: 'AAAA', bytes: 4 }, requestId: 'r2' },
    new AbortController().signal,
  );
  assertEquals(result.provider, 'openai');
  assertEquals(result.receipt.merchant, 'Corner Bakery');
  assertEquals(result.receipt.currency, null);
});

Deno.test('resolveProviders switches cleanly between gemini and openai via AI_PROVIDER', () => {
  const geminiReg = resolveProviders({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'g-key' });
  assertEquals(geminiReg.primary.name, 'gemini');

  const openaiReg = resolveProviders({ AI_PROVIDER: 'openai', OPENAI_API_KEY: 'o-key' });
  assertEquals(openaiReg.primary.name, 'openai');
});

Deno.test('handler enforces anonymous auth, rate limit, and returns 200 receipt JSON', async () => {
  const fetchMock: typeof fetch = async (url) => {
    if (String(url).endsWith('/auth/v1/user')) {
      return jsonRes(200, { id: 'anon-user-99', is_anonymous: true });
    }
    return jsonRes(200, {
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              {
                text: JSON.stringify({
                  isReceipt: true,
                  merchant: 'Metro Market',
                  date: '2026-12-18',
                  subtotal: '20.00',
                  tax: '1.60',
                  total: '21.60',
                  currency: 'USD',
                }),
              },
            ],
          },
        },
      ],
    });
  };

  const handler = createParseReceiptHandler({
    env: {
      SUPABASE_URL: TEST_BASE,
      SUPABASE_ANON_KEY: 'anon-key',
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'g-key',
      GEMINI_BASE_URL: `${TEST_BASE}/v1beta`,
    },
    fetchImpl: fetchMock,
    rateLimiter: new InMemoryRateLimiter({ maxRequests: 1, windowMs: 60_000 }),
  });

  const first = await handler(makeMultipartRequest());
  assertEquals(first.status, 200);
  const body = await first.json();
  assertEquals(body.receipt.merchant, 'Metro Market');

  const second = await handler(makeMultipartRequest());
  assertEquals(second.status, 429);
});


Deno.test('persistent quotas fail closed when the database is unavailable', async () => {
  const limiter = new DatabaseRateLimiter({
    SUPABASE_URL: TEST_BASE, SUPABASE_SERVICE_ROLE_KEY: 'server-key',
  }, async (url, init) => {
    assertEquals(String(url), TEST_BASE + '/rest/v1/rpc/reserve_receipt_scan');
    assertEquals(JSON.parse(String(init?.body)).project_day, 1000);
    return jsonRes(500, {});
  });
  let caught: unknown;
  try { await limiter.check('a'.repeat(64)); } catch (error) { caught = error; }
  assertEquals(caught instanceof ParseApiError ? caught.code : null, 'SCANNING_UNAVAILABLE');
});

Deno.test('persistent quota returns the retry interval', async () => {
  const limiter = new DatabaseRateLimiter({
    SUPABASE_URL: TEST_BASE, SUPABASE_SERVICE_ROLE_KEY: 'server-key',
  }, async () => jsonRes(200, 123));
  let caught: unknown;
  try { await limiter.check('a'.repeat(64)); } catch (error) { caught = error; }
  assertEquals(caught instanceof ParseApiError ? caught.code : null, 'RATE_LIMITED');
  assertEquals(caught instanceof ParseApiError ? caught.retryAfterSeconds : null, 123);
});

Deno.test('DELETE uses authenticated anonymous identity instead of body input', async () => {
  const seen: string[] = [];
  const handler = createParseReceiptHandler({
    env: {
      SUPABASE_URL: TEST_BASE, SUPABASE_ANON_KEY: 'anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'server-key',
    },
    fetchImpl: async (url, init) => {
      seen.push(String(url));
      if (String(url).endsWith('/auth/v1/user')) return jsonRes(200, { id: 'verified-user', is_anonymous: true });
      assertEquals(init?.method, 'DELETE');
      return jsonRes(200, {});
    },
  });
  const response = await handler(new Request(TEST_BASE, {
    method: 'DELETE', headers: { Authorization: 'Bearer anon-jwt' },
    body: JSON.stringify({ userId: 'other-user' }),
  }));
  assertEquals(response.status, 200);
  assertEquals(seen[1], TEST_BASE + '/auth/v1/admin/users/verified-user');
});

Deno.test('multipart reader rejects unbounded upload even without Content-Length', async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(MAX_IMAGE_BYTES + 64 * 1024 + 1));
    },
    cancel: () => new Promise<void>(() => {}),
  });
  let caught: unknown;
  try {
    await extractReceiptImage(new Request(TEST_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data; boundary=receipt' },
      body: stream,
    }));
  } catch (error) { caught = error; }
  assertEquals(caught instanceof ParseApiError ? caught.code : null, 'IMAGE_TOO_LARGE');
});

Deno.test('multipart reader times out a stalled upload', async () => {
  const stream = new ReadableStream<Uint8Array>({});
  let caught: unknown;
  try {
    await extractReceiptImage(new Request(TEST_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data; boundary=receipt' },
      body: stream,
    }), 5);
  } catch (error) { caught = error; }
  assertEquals(caught instanceof ParseApiError ? caught.code : null, 'PARSE_TIMEOUT');
});

Deno.test('malformed model JSON must include explicit isReceipt classification', () => {
  let caught: unknown;
  try { parseModelJsonText('{"merchant":"Store","total":"10.00"}'); } catch (error) { caught = error; }
  assertEquals(caught instanceof ParseApiError ? caught.code : null, 'PARSE_FAILED');
});
