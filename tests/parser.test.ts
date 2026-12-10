import {
  coerceParseResult,
  errorCodeFor,
  MOCK_RECEIPT,
  ParseError,
  parseReceipt,
  resolveParserConfig,
  type ParserConfig,
} from '@/features/receipts/parser';

const image = { uri: 'file:///cache/receipt-drafts/x.jpg', width: 1000, height: 2000, bytes: 1234 };
const live: ParserConfig = { mode: 'live', url: 'https://example.test/functions/v1/parse-receipt', publishableKey: null };

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (e) {
    return e instanceof ParseError ? e.code : `not ParseError: ${String(e)}`;
  }
  return 'resolved';
}

describe('resolveParserConfig', () => {
  it('defaults to mock in development only', () => {
    expect(resolveParserConfig({}, true)).toEqual({ mode: 'mock' });
    expect(() => resolveParserConfig({}, false)).toThrow(ParseError);
  });
  it('requires a URL for live mode', () => {
    expect(() => resolveParserConfig({ mode: 'live' }, true)).toThrow(ParseError);
    expect(() => resolveParserConfig({ mode: 'live', url: 'not a url' }, true)).toThrow(ParseError);
    expect(resolveParserConfig({ mode: 'LIVE', url: ' https://x.test/f ', publishableKey: '' }, false)).toEqual({
      mode: 'live',
      url: 'https://x.test/f',
      publishableKey: null,
    });
  });
  it('rejects unknown modes', () => {
    expect(() => resolveParserConfig({ mode: 'magic' }, true)).toThrow(ParseError);
  });
});

describe('coerceParseResult', () => {
  const ok = { requestId: 'r1', receipt: { ...MOCK_RECEIPT, currency: 'usd' } };
  it('accepts a valid body and normalizes values', () => {
    expect(coerceParseResult(ok)).toEqual({ requestId: 'r1', receipt: { ...MOCK_RECEIPT, currency: 'USD' } });
  });
  it('keeps a partial result reviewable', () => {
    const partial = { requestId: 'r', receipt: { merchant: null, date: null, subtotal: null, tax: null, total: '5', currency: null } };
    expect(coerceParseResult(partial)?.receipt.total).toBe('5');
  });
  it('replaces individually invalid fields with null', () => {
    const body = { requestId: 'r', receipt: { ...MOCK_RECEIPT, date: '2026-02-30', total: '1e5', currency: 'XYZ' } };
    const result = coerceParseResult(body)!;
    expect(result.receipt.date).toBeNull();
    expect(result.receipt.total).toBeNull();
    expect(result.receipt.currency).toBeNull();
    expect(result.receipt.merchant).toBe(MOCK_RECEIPT.merchant);
  });
  it('rejects structurally invalid bodies', () => {
    expect(coerceParseResult(null)).toBeNull();
    expect(coerceParseResult('text')).toBeNull();
    expect(coerceParseResult({ requestId: 'r' })).toBeNull();
    expect(coerceParseResult({ receipt: { ...MOCK_RECEIPT, total: 10.8 } })).toBeNull();
    const { currency: _omit, ...missingKey } = MOCK_RECEIPT;
    expect(coerceParseResult({ receipt: missingKey })).toBeNull();
  });
});

describe('errorCodeFor', () => {
  it('uses a known error code from the body', () => {
    expect(errorCodeFor(422, { error: { code: 'UNREADABLE_RECEIPT' } })).toBe('UNREADABLE_RECEIPT');
  });
  it('falls back to the HTTP status for unknown codes or non-JSON', () => {
    expect(errorCodeFor(429, { error: { code: 'SOMETHING_NEW' } })).toBe('RATE_LIMITED');
    expect(errorCodeFor(503, null)).toBe('SCANNING_UNAVAILABLE');
    expect(errorCodeFor(500, null)).toBe('UNKNOWN');
  });
});

describe('parseReceipt (mock)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('returns the synthetic receipt without any network call', async () => {
    const fetchImpl = jest.fn();
    const promise = parseReceipt(image, { signal: new AbortController().signal, config: { mode: 'mock' }, fetchImpl });
    jest.runAllTimers();
    await expect(promise).resolves.toEqual({ requestId: 'mock', receipt: MOCK_RECEIPT });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects with CANCELED when aborted', async () => {
    const abort = new AbortController();
    const promise = parseReceipt(image, { signal: abort.signal, config: { mode: 'mock' } });
    abort.abort();
    expect(await codeOf(promise)).toBe('CANCELED');
  });
});

describe('parseReceipt (live client)', () => {
  const signal = () => new AbortController().signal;

  it('posts one multipart request and returns validated fields', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, { requestId: 'abc', receipt: MOCK_RECEIPT }));
    const result = await parseReceipt(image, { signal: signal(), config: { ...live, publishableKey: 'pk' }, fetchImpl });
    expect(result).toEqual({ requestId: 'abc', receipt: MOCK_RECEIPT });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(live.url);
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.headers['Content-Type']).toBeUndefined(); // boundary set by fetch
    expect(init.headers.apikey).toBe('pk');
  });

  it('maps error responses and Retry-After without retrying', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(jsonResponse(429, { requestId: 'x', error: { code: 'RATE_LIMITED', message: '…' } }, { 'Retry-After': '30' }));
    const error = await parseReceipt(image, { signal: signal(), config: live, fetchImpl }).catch((e) => e);
    expect(error).toBeInstanceOf(ParseError);
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfterSeconds).toBe(30);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('treats non-JSON errors as generic recoverable failures', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response('<html>oops</html>', { status: 500 }));
    expect(await codeOf(parseReceipt(image, { signal: signal(), config: live, fetchImpl }))).toBe('UNKNOWN');
  });

  it('rejects a malformed success body as PARSE_FAILED', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse(200, '{not json'));
    expect(await codeOf(parseReceipt(image, { signal: signal(), config: live, fetchImpl }))).toBe('PARSE_FAILED');
  });

  it('reports network failures', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    expect(await codeOf(parseReceipt(image, { signal: signal(), config: live, fetchImpl }))).toBe('NETWORK_ERROR');
  });

  function hangingFetch(_url: string, init: RequestInit) {
    return new Promise<Response>((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
  }

  it('times out with PARSE_TIMEOUT', async () => {
    const promise = parseReceipt(image, { signal: signal(), config: live, fetchImpl: hangingFetch as typeof fetch, timeoutMs: 10 });
    expect(await codeOf(promise)).toBe('PARSE_TIMEOUT');
  });

  it('reports user cancellation as CANCELED', async () => {
    const abort = new AbortController();
    const promise = parseReceipt(image, { signal: abort.signal, config: live, fetchImpl: hangingFetch as typeof fetch });
    abort.abort();
    expect(await codeOf(promise)).toBe('CANCELED');
  });
});
