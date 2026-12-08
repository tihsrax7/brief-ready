import { NextRequest, NextResponse } from 'next/server';
import { checkGlobalRateLimit, checkRateLimit } from '@/lib/rate-limit';
import { handleReviewPost } from '@/lib/review-service';

// 4,000 characters of text plus JSON overhead fits easily; anything bigger is rejected
// before it is read into memory or parsed.
const MAX_BODY_BYTES = 16 * 1024;

// Give the Gemini call room to finish on Vercel (Hobby allows up to 60 s).
export const maxDuration = 30;

/**
 * Client IP for rate limiting. On Vercel, `x-vercel-forwarded-for` and `x-real-ip`
 * are set by the platform and cannot be faked by the caller, so they win. Headers a
 * caller can fake are only a last resort; the global limit still caps total traffic.
 */
function getClientIp(req: NextRequest): string {
  const platformIp =
    req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim();
  if (platformIp) return platformIp;

  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'unknown';
}

function tooMany(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: 'Too many requests. Please wait a minute and try again.' },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
  );
}

async function readLimitedBody(req: NextRequest): Promise<string | null> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return null;
  }
  if (!req.body) return '';

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export async function POST(req: NextRequest) {
  const global = checkGlobalRateLimit();
  if (!global.allowed) {
    return tooMany(global.retryAfterSeconds);
  }

  const rate = checkRateLimit(getClientIp(req));
  if (!rate.allowed) {
    return tooMany(rate.retryAfterSeconds);
  }

  const raw = await readLimitedBody(req);
  if (raw === null) {
    return NextResponse.json({ error: 'Request is too large.' }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const result = await handleReviewPost(body);
  return NextResponse.json(result.json, { status: result.status });
}
