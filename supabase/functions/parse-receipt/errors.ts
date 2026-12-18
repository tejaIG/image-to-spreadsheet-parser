// Structured error contract matching src/features/receipts/parser.ts.
// Provider-specific details are never exposed to clients.

export type ApiErrorCode =
  | 'INVALID_IMAGE'
  | 'UNAUTHORIZED'
  | 'METHOD_NOT_ALLOWED'
  | 'IMAGE_TOO_LARGE'
  | 'UNSUPPORTED_IMAGE'
  | 'UNREADABLE_RECEIPT'
  | 'RATE_LIMITED'
  | 'PARSE_FAILED'
  | 'SCANNING_UNAVAILABLE'
  | 'PARSE_TIMEOUT';

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  INVALID_IMAGE: 400,
  UNAUTHORIZED: 401,
  METHOD_NOT_ALLOWED: 405,
  IMAGE_TOO_LARGE: 413,
  UNSUPPORTED_IMAGE: 415,
  UNREADABLE_RECEIPT: 422,
  RATE_LIMITED: 429,
  PARSE_FAILED: 502,
  SCANNING_UNAVAILABLE: 503,
  PARSE_TIMEOUT: 504,
};

const DEFAULT_MESSAGE: Record<ApiErrorCode, string> = {
  INVALID_IMAGE: 'The uploaded image is missing or invalid.',
  UNAUTHORIZED: 'A valid anonymous session token is required.',
  METHOD_NOT_ALLOWED: 'Only POST requests are supported.',
  IMAGE_TOO_LARGE: 'The image exceeds the maximum allowed size.',
  UNSUPPORTED_IMAGE: 'Unsupported image format.',
  UNREADABLE_RECEIPT: 'Could not read receipt details from this image.',
  RATE_LIMITED: 'Too many scan requests. Please try again later.',
  PARSE_FAILED: 'Failed to parse receipt details.',
  SCANNING_UNAVAILABLE: 'Receipt scanning is temporarily unavailable.',
  PARSE_TIMEOUT: 'Receipt scanning timed out.',
};

export class ParseApiError extends Error {
  public readonly status: number;

  constructor(
    public readonly code: ApiErrorCode,
    public readonly publicMessage: string = DEFAULT_MESSAGE[code],
    public readonly retryAfterSeconds: number | null = null,
  ) {
    super(publicMessage);
    this.name = 'ParseApiError';
    this.status = STATUS_BY_CODE[code];
  }
}

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

export function jsonResponse(
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...SECURITY_HEADERS, ...extraHeaders },
  });
}

export function errorResponse(requestId: string, error: ParseApiError): Response {
  const headers: Record<string, string> = {};
  if (error.retryAfterSeconds != null && error.retryAfterSeconds > 0) {
    headers['Retry-After'] = String(Math.ceil(error.retryAfterSeconds));
  }
  return jsonResponse(
    error.status,
    {
      requestId,
      error: {
        code: error.code,
        message: error.publicMessage,
      },
    },
    headers,
  );
}
