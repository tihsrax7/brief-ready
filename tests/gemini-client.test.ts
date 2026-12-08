import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGeminiClient, extractItemsDetailed } from '../lib/ai/extract';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const okBody = {
  candidates: [
    {
      content: {
        parts: [
          {
            text: JSON.stringify({
              items: [
                { id: 'a', decision: 'purpose', status: 'CONFIRMED', label: 'Bakery site', quote: 'bakery' },
              ],
            }),
          },
        ],
      },
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Gemini REST client', () => {
  it('sends the key in the x-goog-api-key header, never in the URL', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, okBody));
    vi.stubGlobal('fetch', fetchMock);
    const result = await extractItemsDetailed('Need a bakery website', {
      client: createGeminiClient('AQ.test-key'),
    });
    expect(result.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('AQ.test-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('AQ.test-key');
  });

  it('retries with plain settings after a 400', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(400, { error: { status: 'INVALID_ARGUMENT' } }))
      .mockResolvedValueOnce(jsonResponse(200, okBody));
    vi.stubGlobal('fetch', fetchMock);
    const result = await extractItemsDetailed('Need a bakery website', {
      client: createGeminiClient('k'),
    });
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls back to the Flash alias when the model is not found', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(404, { error: { status: 'NOT_FOUND' } }))
      .mockResolvedValueOnce(jsonResponse(200, okBody));
    vi.stubGlobal('fetch', fetchMock);
    const result = await extractItemsDetailed('Need a bakery website', {
      client: createGeminiClient('k'),
    });
    expect(result.ok).toBe(true);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('gemini-flash-latest');
  });

  it('reports a safe error code for auth failures', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(401, {
          error: { status: 'UNAUTHENTICATED', details: [{ reason: 'API_KEY_INVALID' }] },
        }),
      ),
    );
    const result = await extractItemsDetailed('Need a bakery website', {
      client: createGeminiClient('secret-key'),
    });
    expect(result).toEqual({ ok: false, failure: 'error', code: '401 API_KEY_INVALID' });
  });
});
