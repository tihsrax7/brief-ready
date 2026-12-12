import { AI_MAX_ITEMS, parseAiExtractionLenient } from '../schema';
import type { Item } from '../types';
import { SYSTEM_PROMPT, buildUserMessage } from './prompt';

// Google Gemini (free tier friendly). The key is read on the server only and is
// never sent to the browser. Do not prefix these variables with NEXT_PUBLIC_.
// Flash-Lite is the fastest free-tier model and thinks minimally by default.
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
// Must stay below the route's maxDuration (30 s) so the rules fallback can still answer.
const DEFAULT_TIMEOUT_MS = 22_000;
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export type AiGenerateRequest = {
  model: string;
  system: string;
  user: string;
  responseSchema: Record<string, unknown>;
  temperature: number;
  maxOutputTokens: number;
};

/**
 * Minimal AI client contract. `generate` returns the parsed JSON object the model
 * produced (or throws). Tests inject a mock; production uses the Gemini REST client.
 */
export type AiClient = {
  generate: (request: AiGenerateRequest, options?: { signal?: AbortSignal }) => Promise<unknown>;
};

export type ExtractOptions = {
  client?: AiClient;
  timeoutMs?: number;
  model?: string;
};

export type ExtractFailure = 'disabled' | 'no-key' | 'quota' | 'timeout' | 'invalid' | 'error';

export type ExtractResult =
  | { ok: true; items: Item[] }
  | { ok: false; failure: ExtractFailure; code?: string };

const DECISION_ENUM = [
  'purpose',
  'pages',
  'features',
  'content_owner',
  'deadline',
  'budget',
  'hosting_domain',
  'done_criteria',
  'other',
];

// Gemini structured output schema (OpenAPI subset). Zod re-validates the result.
export const EXTRACTION_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      maxItems: AI_MAX_ITEMS,
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          decision: { type: 'STRING', enum: DECISION_ENUM },
          status: { type: 'STRING', enum: ['CONFIRMED', 'UNCLEAR'] },
          label: { type: 'STRING' },
          quote: { type: 'STRING' },
          note: { type: 'STRING' },
        },
        required: ['id', 'decision', 'status', 'label', 'quote'],
        propertyOrdering: ['id', 'decision', 'status', 'label', 'quote', 'note'],
      },
    },
  },
  required: ['items'],
};

class QuotaError extends Error {}

/** HTTP error from Gemini. `code` is a short, secret-free label such as "401 API_KEY_INVALID". */
export class GeminiHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`Gemini request failed: ${code}`);
  }
}

const FALLBACK_MODEL = 'gemini-flash-latest';

function safeCode(value: unknown): string {
  return String(value ?? '')
    .replace(/[^A-Za-z0-9_.\- ]/g, '')
    .slice(0, 60);
}

async function readGeminiError(response: Response): Promise<GeminiHttpError> {
  let reason = '';
  try {
    const body = (await response.json()) as {
      error?: { status?: string; details?: Array<{ reason?: string }> };
    };
    reason = body.error?.details?.find((d) => d.reason)?.reason ?? body.error?.status ?? '';
  } catch {
    // Body was not JSON; the status code alone is enough.
  }
  return new GeminiHttpError(response.status, safeCode(`${response.status} ${reason}`.trim()));
}

export function getConfiguredModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

export function isAiDisabled(): boolean {
  return process.env.AI_DISABLED?.trim().toLowerCase() === 'true';
}

export function hasAiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function createGeminiClient(apiKey: string): AiClient {
  async function call(
    request: AiGenerateRequest,
    model: string,
    tuned: boolean,
    signal?: AbortSignal,
  ): Promise<Response> {
    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: request.maxOutputTokens,
      responseMimeType: 'application/json',
      responseSchema: request.responseSchema,
    };
    if (tuned) {
      // Keep thinking as low as each model family allows: thinking is what makes calls slow.
      if (/^gemini-2\./.test(model)) {
        generationConfig.temperature = request.temperature;
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      } else {
        // Gemini 3+ (and aliases): Google advises default sampling, and "minimal" thinking.
        generationConfig.thinkingConfig = { thinkingLevel: 'minimal' };
      }
    }
    return fetch(`${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Works for both key formats (AIza... and the newer AQ. auth keys).
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: 'user', parts: [{ text: request.user }] }],
        generationConfig,
      }),
      signal,
    });
  }

  return {
    async generate(request, options) {
      const signal = options?.signal;
      let response = await call(request, request.model, true, signal);
      // 400: a tuning option this model rejects. Retry with plain settings.
      if (response.status === 400) {
        response = await call(request, request.model, false, signal);
      }
      // 404: model id retired or unknown. 503: this model is overloaded right now.
      // Retry once on the current Flash alias.
      if ((response.status === 404 || response.status === 503) && request.model !== FALLBACK_MODEL) {
        response = await call(request, FALLBACK_MODEL, response.status === 503, signal);
      }

      if (response.status === 429) {
        throw new QuotaError('Gemini quota reached');
      }
      if (!response.ok) {
        throw await readGeminiError(response);
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought)
        .map((part) => part.text ?? '')
        .join('')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '');
      if (!text) {
        return null;
      }
      return JSON.parse(text) as unknown;
    },
  };
}

export async function extractItemsDetailed(
  request: string,
  options: ExtractOptions = {},
): Promise<ExtractResult> {
  if (!request.trim()) {
    return { ok: false, failure: 'invalid' };
  }
  if (isAiDisabled()) {
    return { ok: false, failure: 'disabled' };
  }

  let client = options.client;
  if (!client) {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return { ok: false, failure: 'no-key' };
    }
    client = createGeminiClient(apiKey);
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const model = options.model ?? getConfiguredModel();
  const controller = new AbortController();
  const startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new Error('AI extraction timeout'));
    }, timeoutMs);
  });
  // Avoid an unhandled rejection when the timer fires after we already returned.
  timeoutPromise.catch(() => undefined);

  const attempt = async (): Promise<ExtractResult> => {
    try {
      const apiPromise = client!.generate(
        {
          model,
          system: SYSTEM_PROMPT,
          user: buildUserMessage(request),
          responseSchema: EXTRACTION_RESPONSE_SCHEMA,
          temperature: 0.2,
          // Long messages produce many items; a small cap cut the JSON off mid-way (BAD_JSON).
          maxOutputTokens: 4096,
        },
        { signal: controller.signal },
      );
      const output = await Promise.race([apiPromise, timeoutPromise]);
      const parsed = parseAiExtractionLenient(output);
      // Fail only when nothing usable came back: no items list, or every item was bad.
      if (!parsed || (parsed.items.length === 0 && parsed.dropped > 0)) {
        console.error('[ai] Gemini answer failed schema validation');
        return { ok: false, failure: 'invalid', code: output === null ? 'EMPTY_ANSWER' : 'SCHEMA' };
      }
      if (parsed.dropped > 0 || parsed.truncated > 0) {
        // Counts only, never request text.
        console.warn(`[ai] kept ${parsed.items.length} items, skipped ${parsed.dropped} bad, ${parsed.truncated} over cap`);
      }
      return { ok: true, items: parsed.items };
    } catch (error) {
      if (error instanceof QuotaError) return { ok: false, failure: 'quota' };
      if (timedOut) return { ok: false, failure: 'timeout' };
      const code =
        error instanceof GeminiHttpError
          ? error.code
          : error instanceof SyntaxError
            ? 'BAD_JSON'
            : 'NETWORK';
      // Safe for server logs: status and Google's reason label only, never the key.
      console.error(`[ai] Gemini call failed: ${code}`);
      return { ok: false, failure: 'error', code };
    }
  };

  // Free-tier Gemini sometimes fails once (503 overloaded, a dropped connection on a cold
  // start, a cut-off or empty answer) and works on the next try. Retry once when there is
  // still time left, so one hiccup does not drop the whole review to rules-only.
  const isTransient = (r: ExtractResult) =>
    !r.ok &&
    (r.failure === 'invalid' ||
      (r.failure === 'error' && (!r.code || /^(?:5\d\d|NETWORK|BAD_JSON)/.test(r.code))));

  try {
    let result = await attempt();
    if (isTransient(result) && !timedOut && Date.now() - startedAt < timeoutMs - 8000) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      // Report the retry's outcome: it is the freshest answer either way.
      result = await attempt();
    }
    return result;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

/** Backwards-compatible helper: returns schema-valid items or null on any failure. */
export async function extractItems(
  request: string,
  options: ExtractOptions = {},
): Promise<Item[] | null> {
  const result = await extractItemsDetailed(request, options);
  return result.ok ? result.items : null;
}
