// Simple in-memory per-IP rate limiter for hackathon demo / single-instance protection.
// Not shared across multiple serverless instances; use Redis/Upstash for multi-instance production.

type Bucket = {
  count: number;
  resetAt: number;
};

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 20;
const buckets = new Map<string, Bucket>();

export function checkRateLimit(
  ip: string,
  now = Date.now(),
  limit = MAX_REQUESTS_PER_WINDOW,
  windowMs = WINDOW_MS,
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const key = ip || 'unknown';
  const existing = buckets.get(key);

  if (!existing || now >= existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function resetRateLimiter(): void {
  buckets.clear();
}
