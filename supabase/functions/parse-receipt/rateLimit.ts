// Scan quota enforcement. Production uses the shared database reservation.
// The in-memory limiter is retained for isolated tests.

import { ParseApiError } from './errors.ts';

export type RateLimitConfig = {
  maxRequests: number;
  windowMs: number;
};

export const DEFAULT_RATE_LIMIT: RateLimitConfig = {
  maxRequests: 20,
  windowMs: 60 * 60 * 1000, // 20 scans per hour per anonymous session
};

export class InMemoryRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(private readonly config: RateLimitConfig = DEFAULT_RATE_LIMIT) {}

  /** Records a request or throws ParseApiError('RATE_LIMITED') with Retry-After. */
  check(subjectKey: string, nowMs: number = Date.now()): void {
    const cutoff = nowMs - this.config.windowMs;
    const timestamps = (this.buckets.get(subjectKey) ?? []).filter((t) => t > cutoff);

    if (timestamps.length >= this.config.maxRequests) {
      const oldest = timestamps[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.config.windowMs - nowMs) / 1000));
      this.buckets.set(subjectKey, timestamps);
      throw new ParseApiError(
        'RATE_LIMITED',
        'Too many scan requests. Please try again later.',
        retryAfterSeconds,
      );
    }

    timestamps.push(nowMs);
    this.buckets.set(subjectKey, timestamps);
    this.prune(cutoff);
  }

  private prune(cutoff: number): void {
    if (this.buckets.size < 500) return;
    for (const [key, list] of this.buckets.entries()) {
      const active = list.filter((t) => t > cutoff);
      if (active.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, active);
      }
    }
  }
}

export function resolveRateLimitConfig(env: Record<string, string | undefined>): RateLimitConfig {
  const max = Number(env.RATE_LIMIT_MAX_REQUESTS);
  const windowSec = Number(env.RATE_LIMIT_WINDOW_SECONDS);
  return {
    maxRequests: Number.isFinite(max) && max > 0 ? Math.floor(max) : DEFAULT_RATE_LIMIT.maxRequests,
    windowMs:
      Number.isFinite(windowSec) && windowSec > 0
        ? Math.floor(windowSec * 1000)
        : DEFAULT_RATE_LIMIT.windowMs,
  };
}

export interface ScanRateLimiter {
  check(subjectKey: string, nowMs?: number): void | Promise<void>;
}

function positiveInteger(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

/** A database reservation is required before every provider call, including fallback calls. */
export class DatabaseRateLimiter implements ScanRateLimiter {
  constructor(
    private readonly env: Record<string, string | undefined>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async check(subjectKey: string): Promise<void> {
    const url = this.env.SUPABASE_URL?.replace(/\/+$/, '');
    const serviceKey = this.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) throw new ParseApiError('SCANNING_UNAVAILABLE');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const response = await this.fetchImpl(`${url}/rest/v1/rpc/reserve_receipt_scan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        body: JSON.stringify({
          subject_hash: subjectKey,
          per_subject_hour: positiveInteger(this.env.RATE_LIMIT_MAX_REQUESTS, 20),
          project_day: positiveInteger(this.env.RATE_LIMIT_PROJECT_DAILY, 1000),
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new ParseApiError('SCANNING_UNAVAILABLE');
      const retryAfter: unknown = await response.json();
      if (typeof retryAfter !== 'number' || !Number.isSafeInteger(retryAfter) || retryAfter < 0) {
        throw new ParseApiError('SCANNING_UNAVAILABLE');
      }
      if (retryAfter > 0) throw new ParseApiError('RATE_LIMITED', undefined, retryAfter);
    } catch (error) {
      if (error instanceof ParseApiError) throw error;
      // Fail closed when the quota database cannot be reached.
      throw new ParseApiError('SCANNING_UNAVAILABLE');
    } finally {
      clearTimeout(timer);
    }
  }
}
