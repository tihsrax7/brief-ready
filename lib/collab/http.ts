import { NextRequest, NextResponse } from 'next/server';
import { checkGlobalRateLimit, checkRateLimit } from '../rate-limit';
import type { ServiceResponse } from './service';

const MAX_COLLAB_BODY_BYTES = 256 * 1024;
/** One shrunk picture (at most 300 KB, about 410 KB as text) plus a little JSON. */
export const MAX_IMAGE_BODY_BYTES = 450 * 1024;

export const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
};

export function getRequestIp(req: NextRequest): string {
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

export function enforceApiRateLimits(req: NextRequest): NextResponse | null {
  const global = checkGlobalRateLimit();
  if (!global.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a minute and try again.' },
      {
        status: 429,
        headers: { ...NO_STORE_HEADERS, 'Retry-After': String(global.retryAfterSeconds) },
      },
    );
  }
  const rate = checkRateLimit(`collab:${getRequestIp(req)}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a minute and try again.' },
      {
        status: 429,
        headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rate.retryAfterSeconds) },
      },
    );
  }
  return null;
}

export async function readCollabJsonBody(
  req: NextRequest,
  maxBytes: number = MAX_COLLAB_BODY_BYTES,
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Request payload is too large.' },
        { status: 413, headers: NO_STORE_HEADERS },
      ),
    };
  }
  if (!req.body) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Request body is required.' },
        { status: 400, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Request payload is too large.' },
          { status: 413, headers: NO_STORE_HEADERS },
        ),
      };
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(merged)) };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400, headers: NO_STORE_HEADERS },
      ),
    };
  }
}

export function jsonNoStore(result: ServiceResponse): NextResponse {
  return NextResponse.json(result.json, {
    status: result.status,
    headers: NO_STORE_HEADERS,
  });
}

type CollabService = typeof import('./service');

/** A short, secret-free description of a server error, so a live failure can be diagnosed. */
export function safeProblem(e: unknown): string {
  const raw = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  return raw
    .replace(/-----BEGIN[\s\S]*?-----END[^-]*-----/g, '[key]')
    .replace(/[A-Za-z0-9+/=_-]{40,}/g, '[…]')
    .slice(0, 240);
}

/**
 * Loads the cloud service only when a cloud route is called, and turns any failure
 * (a module that can't load, a Firebase start-up error) into a plain JSON answer
 * instead of a 500 error page.
 */
export async function withCollab(
  run: (svc: CollabService) => Promise<ServiceResponse>,
): Promise<NextResponse> {
  try {
    const svc = await import('./service');
    return jsonNoStore(await run(svc));
  } catch (e) {
    console.error('[collab] cloud route failed:', safeProblem(e));
    return NextResponse.json(
      {
        error: 'Cloud sync is not available right now. Your work is still saved in this browser.',
        code: 'CLOUD_UNAVAILABLE',
        problem: safeProblem(e),
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
