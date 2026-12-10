// Live / mock parser adapter (README §8, §12).
import type { PreparedImage } from './image';
import type { ParseResult, ReceiptFields } from './types';
import { normalizeFields } from './validation';

export type ParserConfig =
  | { mode: 'mock' }
  | { mode: 'live'; url: string; publishableKey: string | null };

export type ParseErrorCode =
  | 'INVALID_IMAGE'
  | 'UNAUTHORIZED'
  | 'METHOD_NOT_ALLOWED'
  | 'IMAGE_TOO_LARGE'
  | 'UNSUPPORTED_IMAGE'
  | 'UNREADABLE_RECEIPT'
  | 'RATE_LIMITED'
  | 'PARSE_FAILED'
  | 'SCANNING_UNAVAILABLE'
  | 'PARSE_TIMEOUT'
  | 'NETWORK_ERROR'
  | 'CONFIG_ERROR'
  | 'CANCELED'
  | 'UNKNOWN';

export class ParseError extends Error {
  constructor(
    public code: ParseErrorCode,
    public retryAfterSeconds: number | null = null,
  ) {
    super(code);
    this.name = 'ParseError';
  }
}

const STATUS_CODES: Record<number, ParseErrorCode> = {
  400: 'INVALID_IMAGE',
  401: 'UNAUTHORIZED',
  403: 'UNAUTHORIZED',
  405: 'METHOD_NOT_ALLOWED',
  413: 'IMAGE_TOO_LARGE',
  415: 'UNSUPPORTED_IMAGE',
  422: 'UNREADABLE_RECEIPT',
  429: 'RATE_LIMITED',
  502: 'PARSE_FAILED',
  503: 'SCANNING_UNAVAILABLE',
  504: 'PARSE_TIMEOUT',
};

const KNOWN_CODES = new Set<string>(Object.values(STATUS_CODES));

/** User-facing copy for each failure. Never includes provider details. */
export function errorMessage(code: ParseErrorCode): string {
  switch (code) {
    case 'INVALID_IMAGE':
    case 'UNSUPPORTED_IMAGE':
      return "This image can't be used. Choose another photo.";
    case 'IMAGE_TOO_LARGE':
      return 'This image is too large. Choose a smaller photo.';
    case 'UNREADABLE_RECEIPT':
      return "We couldn't read this receipt. Try a clearer photo or enter the details manually.";
    case 'RATE_LIMITED':
      return "You've scanned a lot recently. Try again later or enter the details manually.";
    case 'SCANNING_UNAVAILABLE':
      return 'Scanning is temporarily unavailable. Your saved receipts still work.';
    case 'PARSE_TIMEOUT':
      return 'Reading the receipt took too long. Try again or enter the details manually.';
    case 'NETWORK_ERROR':
      return "Couldn't reach the scanning service. Check your connection and try again.";
    case 'CONFIG_ERROR':
    case 'METHOD_NOT_ALLOWED':
      return "Scanning isn't set up in this build. You can still enter the details manually.";
    case 'CANCELED':
      return 'Scan canceled.';
    default:
      return 'Something went wrong while reading the receipt. Try again or enter the details manually.';
  }
}

/**
 * Resolves parser configuration. Pass values read from `process.env.EXPO_PUBLIC_*`
 * directly (Expo only inlines direct property access).
 * Unset mode means mock in development and a configuration error in production,
 * so production builds never silently fall back to mock output.
 */
export function resolveParserConfig(
  env: { mode?: string; url?: string; publishableKey?: string },
  isDev: boolean,
): ParserConfig {
  const mode = env.mode?.trim().toLowerCase() || (isDev ? 'mock' : '');
  if (mode === 'mock') return { mode: 'mock' };
  if (mode === 'live') {
    const url = env.url?.trim();
    if (!url || !/^https?:\/\//.test(url)) throw new ParseError('CONFIG_ERROR');
    return { mode: 'live', url, publishableKey: env.publishableKey?.trim() || null };
  }
  throw new ParseError('CONFIG_ERROR');
}

export function parserConfigFromEnv(): ParserConfig {
  return resolveParserConfig(
    {
      mode: process.env.EXPO_PUBLIC_PARSER_MODE,
      url: process.env.EXPO_PUBLIC_PARSE_RECEIPT_URL,
      publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    },
    typeof __DEV__ !== 'undefined' && __DEV__,
  );
}

const FIELD_NAMES: (keyof ReceiptFields)[] = ['merchant', 'date', 'subtotal', 'tax', 'total', 'currency'];

/**
 * Validates a success body. Structurally invalid → null.
 * Individually invalid field values are replaced with null (re-validated on save).
 */
export function coerceParseResult(body: unknown): ParseResult | null {
  if (!body || typeof body !== 'object') return null;
  const { requestId, receipt } = body as Record<string, unknown>;
  if (!receipt || typeof receipt !== 'object') return null;
  const raw = receipt as Record<string, unknown>;
  const fields = {} as ReceiptFields;
  for (const key of FIELD_NAMES) {
    const value = raw[key];
    if (value !== null && typeof value !== 'string') return null;
    fields[key] = value;
  }
  const { fields: normalized, errors } = normalizeFields(fields);
  for (const key of FIELD_NAMES) if (errors[key]) normalized[key] = null;
  return { requestId: typeof requestId === 'string' ? requestId : '', receipt: normalized };
}

/** Maps a non-2xx response to an error code. Unknown codes / non-JSON → generic. */
export function errorCodeFor(status: number, body: unknown): ParseErrorCode {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  if (typeof code === 'string' && KNOWN_CODES.has(code)) return code as ParseErrorCode;
  return STATUS_CODES[status] ?? 'UNKNOWN';
}

// Synthetic sample used in mock mode. Never derived from the photo.
export const MOCK_RECEIPT: ReceiptFields = {
  merchant: 'Sample Coffee Co.',
  date: '2026-12-10',
  subtotal: '10.00',
  tax: '0.80',
  total: '10.80',
  currency: null, // shows the "Not found" state; a bare "$" is not proof of USD
};
export const MOCK_DELAY_MS = 900;

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new ParseError('CANCELED'));
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new ParseError('CANCELED'));
    });
  });
}

export const CLIENT_TIMEOUT_MS = 45_000;

type ParseOptions = {
  signal: AbortSignal;
  timeoutMs?: number;
  config?: ParserConfig;
  fetchImpl?: typeof fetch;
};

/** One request per call. No automatic retries (they may be billable). */
export async function parseReceipt(image: PreparedImage, options: ParseOptions): Promise<ParseResult> {
  const config = options.config ?? parserConfigFromEnv();
  if (config.mode === 'mock') {
    await delay(MOCK_DELAY_MS, options.signal);
    return { requestId: 'mock', receipt: { ...MOCK_RECEIPT } };
  }

  // Combine caller cancellation with the overall client timeout.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? CLIENT_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (options.signal.aborted) controller.abort();
  options.signal.addEventListener('abort', onAbort);

  try {
    const form = new FormData();
    // React Native's FormData accepts a file descriptor object; the boundary is set by fetch.
    form.append('image', { uri: image.uri, name: 'receipt.jpg', type: 'image/jpeg' } as unknown as Blob);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (config.publishableKey) {
      headers.apikey = config.publishableKey;
      headers.Authorization = `Bearer ${config.publishableKey}`;
    }
    let response: Response;
    try {
      response = await (options.fetchImpl ?? fetch)(config.url, {
        method: 'POST',
        headers,
        body: form,
        signal: controller.signal,
      });
    } catch {
      if (options.signal.aborted) throw new ParseError('CANCELED');
      throw new ParseError(timedOut ? 'PARSE_TIMEOUT' : 'NETWORK_ERROR');
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (!response.ok) {
      const retryAfter = Number(response.headers.get('Retry-After'));
      throw new ParseError(errorCodeFor(response.status, body), Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
    }
    const result = coerceParseResult(body);
    if (!result) throw new ParseError('PARSE_FAILED');
    return result;
  } catch (error) {
    if (error instanceof ParseError) throw error;
    if (options.signal.aborted) throw new ParseError('CANCELED');
    throw new ParseError(timedOut ? 'PARSE_TIMEOUT' : 'UNKNOWN');
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener('abort', onAbort);
  }
}
