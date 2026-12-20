// Live / mock parser adapter (README §8, §12).
import { File } from 'expo-file-system';
import {
  AnonymousAuthError,
  clearAnonymousSession,
  getAnonymousAccessToken,
  type AnonymousAuthConfig,
} from '@/features/auth/anonymousAuth';
import type { PreparedImage } from './image';
import type { ParseResult, ReceiptFields } from './types';
import { normalizeFields } from './validation';

export type ParserConfig =
  | { mode: 'mock' }
  | { mode: 'live'; url: string; publishableKey: string | null; supabaseUrl?: string | null };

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
      return "Scanning limits are temporarily reached. Try again later or enter the details manually.";
    case 'UNAUTHORIZED':
      return 'Your anonymous scanning session expired. Try again or enter the details manually.';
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
function isAllowedEndpoint(value: string, isDev: boolean): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    return url.protocol === 'https:' ||
      (isDev && url.protocol === 'http:' && ['localhost', '127.0.0.1', '10.0.2.2', '[::1]'].includes(url.hostname));
  } catch {
    return false;
  }
}

export function resolveParserConfig(
  env: { mode?: string; url?: string; publishableKey?: string; supabaseUrl?: string },
  isDev: boolean,
): ParserConfig {
  const mode = env.mode?.trim().toLowerCase() || (isDev ? 'mock' : '');
  if (mode === 'mock' && isDev) return { mode: 'mock' };
  if (mode === 'live') {
    const url = env.url?.trim();
    if (!url || !isAllowedEndpoint(url, isDev)) throw new ParseError('CONFIG_ERROR');
    const supabaseUrlRaw = env.supabaseUrl?.trim() || null;
    if (supabaseUrlRaw && !isAllowedEndpoint(supabaseUrlRaw, isDev)) {
      throw new ParseError('CONFIG_ERROR');
    }
    const config: ParserConfig = {
      mode: 'live',
      url,
      publishableKey: env.publishableKey?.trim() || null,
    };
    if (!isDev && (!supabaseUrlRaw || !config.publishableKey ||
        new URL(url).origin !== new URL(supabaseUrlRaw).origin)) {
      throw new ParseError('CONFIG_ERROR');
    }
    if (supabaseUrlRaw) config.supabaseUrl = supabaseUrlRaw;
    return config;
  }
  throw new ParseError('CONFIG_ERROR');
}

export function parserConfigFromEnv(): ParserConfig {
  return resolveParserConfig(
    {
      mode: process.env.EXPO_PUBLIC_PARSER_MODE,
      url: process.env.EXPO_PUBLIC_PARSE_RECEIPT_URL,
      publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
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

export const CLIENT_TIMEOUT_MS = 60_000;

type ParseOptions = {
  signal: AbortSignal;
  timeoutMs?: number;
  config?: ParserConfig;
  fetchImpl?: typeof fetch;
  getAccessToken?: (authConfig: AnonymousAuthConfig, signal?: AbortSignal) => Promise<string>;
  clearSession?: () => void | Promise<void>;
};

function buildImageForm(image: PreparedImage): FormData {
  const form = new FormData();
  // Expo's fetch encodes the native File as a multipart attachment.
  form.append('image', new File(image.uri), 'receipt.jpg');
  return form;
}

/** One parse request per call. No automatic retries on billable errors. */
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

  const authConfig: AnonymousAuthConfig | null =
    config.supabaseUrl && config.publishableKey
      ? { supabaseUrl: config.supabaseUrl, publishableKey: config.publishableKey }
      : null;

  const acquireToken = options.getAccessToken ?? getAnonymousAccessToken;
  const resetSession = options.clearSession ?? clearAnonymousSession;

  const resolveHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (authConfig) {
      let token: string;
      try {
        token = await acquireToken(authConfig, controller.signal);
      } catch (error) {
        if (error instanceof AnonymousAuthError) {
          if (error.code === 'CANCELED') {
            throw new ParseError(options.signal.aborted ? 'CANCELED' : 'PARSE_TIMEOUT');
          }
          if (error.code === 'RATE_LIMITED') throw new ParseError('RATE_LIMITED');
          if (error.code === 'AUTH_NETWORK_ERROR') throw new ParseError('NETWORK_ERROR');
        }
        throw new ParseError('UNAUTHORIZED');
      }
      headers.apikey = authConfig.publishableKey;
      headers.Authorization = `Bearer ${token}`;
    } else if (config.publishableKey) {
      headers.apikey = config.publishableKey;
      headers.Authorization = `Bearer ${config.publishableKey}`;
    }
    return headers;
  };

  const postImage = async (headers: Record<string, string>): Promise<Response> => {
    if (controller.signal.aborted) {
      throw new ParseError(timedOut ? 'PARSE_TIMEOUT' : 'CANCELED');
    }
    try {
      return await (options.fetchImpl ?? fetch)(config.url, {
        method: 'POST',
        headers,
        body: buildImageForm(image),
        signal: controller.signal,
      });
    } catch {
      if (options.signal.aborted) throw new ParseError('CANCELED');
      throw new ParseError(timedOut ? 'PARSE_TIMEOUT' : 'NETWORK_ERROR');
    }
  };

  try {
    let response = await postImage(await resolveHeaders());

    // A 401 is rejected in auth.ts before any AI provider call (never billable).
    // If using anonymous auth, refresh once with a clean session.
    if (response.status === 401 && authConfig) {
      await resetSession();
      response = await postImage(await resolveHeaders());
    }

    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (!response.ok) {
      const retryAfter = Number(response.headers.get('Retry-After'));
      throw new ParseError(
        errorCodeFor(response.status, body),
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
      );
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
