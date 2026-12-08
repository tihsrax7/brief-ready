// In-memory limits for a single server instance (fine for a hackathon demo on Vercel).
// Three layers protect the free Gemini quota:
//   1. Per-IP limit: 20 requests per minute.
//   2. Global limit: 120 requests per minute across everyone, so faking IP headers
//      cannot get around the cap.
//   3. AI budget: a per-minute and per-day cap on Gemini calls. When it runs out the
//      app keeps working in rules-only mode.
// For several instances, move these counters to a shared store such as Upstash Redis.

type Bucket = {
  count: number;
  resetAt: number;
};

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 20;
const MAX_GLOBAL_REQUESTS_PER_WINDOW = 120;
const MAX_TRACKED_IPS = 5_000;

const buckets = new Map<string, Bucket>();
let globalBucket: Bucket = { count: 0, resetAt: 0 };

function readPositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function pruneExpired(now: number): void {
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) {
      buckets.delete(key);
    }
  }
}

export function checkRateLimit(
  ip: string,
  now = Date.now(),
  limit = MAX_REQUESTS_PER_WINDOW,
  windowMs = WINDOW_MS,
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const key = ip || 'unknown';

  if (buckets.size >= MAX_TRACKED_IPS) {
    pruneExpired(now);
  }

  const existing = buckets.get(key);

  if (!existing || now >= existing.resetAt) {
    // Still full after pruning means a flood of fresh IPs: treat as blocked.
    if (!existing && buckets.size >= MAX_TRACKED_IPS) {
      return { allowed: false, remaining: 0, retryAfterSeconds: Math.ceil(windowMs / 1000) };
    }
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

export function checkGlobalRateLimit(
  now = Date.now(),
  limit = MAX_GLOBAL_REQUESTS_PER_WINDOW,
  windowMs = WINDOW_MS,
): { allowed: boolean; retryAfterSeconds: number } {
  if (now >= globalBucket.resetAt) {
    globalBucket = { count: 0, resetAt: now + windowMs };
  }
  if (globalBucket.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((globalBucket.resetAt - now) / 1000)),
    };
  }
  globalBucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

// --- AI budget (protects the free Gemini quota) ---

let aiDay = '';
let aiDayCount = 0;
let aiMinute: Bucket = { count: 0, resetAt: 0 };

export function getAiLimits(): { perDay: number; perMinute: number } {
  return {
    perDay: readPositiveInt(process.env.AI_DAILY_LIMIT, 200),
    perMinute: readPositiveInt(process.env.AI_PER_MINUTE_LIMIT, 8),
  };
}

/** Reserves one AI call. Returns false when the daily or per-minute budget is used up. */
export function consumeAiBudget(now = Date.now()): boolean {
  const { perDay, perMinute } = getAiLimits();
  const today = new Date(now).toISOString().slice(0, 10);

  if (today !== aiDay) {
    aiDay = today;
    aiDayCount = 0;
  }
  if (now >= aiMinute.resetAt) {
    aiMinute = { count: 0, resetAt: now + WINDOW_MS };
  }
  if (aiDayCount >= perDay || aiMinute.count >= perMinute) {
    return false;
  }

  aiDayCount += 1;
  aiMinute.count += 1;
  return true;
}

export function resetRateLimiter(): void {
  buckets.clear();
  globalBucket = { count: 0, resetAt: 0 };
  aiDay = '';
  aiDayCount = 0;
  aiMinute = { count: 0, resetAt: 0 };
}
