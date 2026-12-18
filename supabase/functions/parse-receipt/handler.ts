// Main HTTP handler for the parse-receipt Supabase Edge Function.
//
// Zero-storage privacy flow:
// 1. Verify anonymous JWT via Supabase Auth (no PII, no DB write).
// 2. Enforce in-memory sliding-window rate limit keyed by salted subject hash.
// 3. Read multipart image bytes into memory, verify size (<= 5 MiB) & magic bytes.
// 4. Call active AI provider (Gemini or OpenAI) with server-side timeout.
// 5. Return normalized 6-field receipt JSON with Cache-Control: no-store.
//    Image bytes and extracted fields are never persisted or logged.

import { resolveAuthConfig, verifyAnonymousRequest, type AuthConfig } from './auth.ts';
import { errorResponse, jsonResponse, ParseApiError } from './errors.ts';
import { extractReceiptImage } from './image.ts';
import { resolveProviders, type ProviderRegistryConfig } from './providers/index.ts';
import { InMemoryRateLimiter, resolveRateLimitConfig } from './rateLimit.ts';
import { hasAnyExtractedField } from './validation.ts';

export const DEFAULT_PROVIDER_TIMEOUT_MS = 35_000;

export type HandlerDeps = {
  env: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  rateLimiter?: InMemoryRateLimiter;
  authConfig?: AuthConfig;
  providers?: ProviderRegistryConfig;
  providerTimeoutMs?: number;
  now?: () => number;
};

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, accept',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function runWithTimeout<T>(
  timeoutMs: number,
  task: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

export function createParseReceiptHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const rateLimiter = deps.rateLimiter ?? new InMemoryRateLimiter(resolveRateLimitConfig(deps.env));
  const timeoutMs = deps.providerTimeoutMs ?? (Number(deps.env.AI_TIMEOUT_MS) || DEFAULT_PROVIDER_TIMEOUT_MS);
  const now = deps.now ?? Date.now;

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const requestId = crypto.randomUUID();

    try {
      if (request.method !== 'POST') {
        throw new ParseApiError('METHOD_NOT_ALLOWED');
      }

      // 1. Anonymous authentication (no PII, no DB records).
      const authConfig = deps.authConfig ?? resolveAuthConfig(deps.env);
      const session = await verifyAnonymousRequest(request, authConfig, fetchImpl);

      // 2. Per-session in-memory rate limit.
      rateLimiter.check(session.subjectKey, now());

      // 3. Resolve AI provider(s) before parsing multipart payload.
      const providers = deps.providers ?? resolveProviders(deps.env, fetchImpl);

      // 4. Extract & validate image strictly in memory.
      const image = await extractReceiptImage(request);

      // 5. Run primary provider (Gemini or OpenAI), with optional fallback only
      //    when explicitly configured and primary fails with a transient outage.
      let output;
      try {
        output = await runWithTimeout(timeoutMs, (signal) =>
          providers.primary.parse({ image, requestId }, signal),
        );
      } catch (primaryError) {
        const shouldFallback =
          providers.fallback !== null &&
          primaryError instanceof ParseApiError &&
          (primaryError.code === 'SCANNING_UNAVAILABLE' || primaryError.code === 'PARSE_TIMEOUT');

        if (!shouldFallback || !providers.fallback) {
          throw primaryError;
        }

        output = await runWithTimeout(timeoutMs, (signal) =>
          providers.fallback!.parse({ image, requestId }, signal),
        );
      }

      if (!output.isReceipt || !hasAnyExtractedField(output.receipt)) {
        throw new ParseApiError('UNREADABLE_RECEIPT');
      }

      return withCors(
        jsonResponse(200, {
          requestId,
          receipt: output.receipt,
        }),
      );
    } catch (error) {
      if (error instanceof ParseApiError) {
        return withCors(errorResponse(requestId, error));
      }
      return withCors(errorResponse(requestId, new ParseApiError('PARSE_FAILED')));
    }
  };
}
