// Ephemeral in-memory sliding-window rate limiter.
// Keyed strictly by the salted one-way subject hash from auth.ts — zero DB
// writes, zero PII, automatically pruned to bound memory usage.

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
