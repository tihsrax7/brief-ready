import { AiExtractionSchema } from '../schema';
import type { Item } from '../types';
import { SYSTEM_PROMPT, buildUserMessage } from './prompt';

// Google Gemini (free tier friendly). The key is read on the server only and is
// never sent to the browser. Do not prefix these variables with NEXT_PUBLIC_.
const DEFAULT_MODEL = 'gemini-2.5-flash';
const DEFAULT_TIMEOUT_MS = 15_000;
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
  | { ok: false; failure: ExtractFailure };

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
  return {
    async generate(request, options) {
      const generationConfig: Record<string, unknown> = {
        temperature: request.temperature,
        maxOutputTokens: request.maxOutputTokens,
        responseMimeType: 'application/json',
        responseSchema: request.responseSchema,
      };
      // Gemini 2.5 Flash "thinks" by default; turning it off keeps answers fast and cheap.
      if (/2\.5-flash/.test(request.model)) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const response = await fetch(
        `${GEMINI_ENDPOINT}/${encodeURIComponent(request.model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: request.system }] },
            contents: [{ role: 'user', parts: [{ text: request.user }] }],
            generationConfig,
          }),
          signal: options?.signal,
        },
      );

      if (response.status === 429) {
        throw new QuotaError('Gemini quota reached');
      }
      if (!response.ok) {
        throw new Error(`Gemini request failed with status ${response.status}`);
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? '')
        .join('')
        .trim();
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
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
        reject(new Error('AI extraction timeout'));
      }, timeoutMs);
    });

    const apiPromise = client.generate(
      {
        model,
        system: SYSTEM_PROMPT,
        user: buildUserMessage(request),
        responseSchema: EXTRACTION_RESPONSE_SCHEMA,
        temperature: 0.2,
        maxOutputTokens: 1500,
      },
      { signal: controller.signal },
    );

    const output = await Promise.race([apiPromise, timeoutPromise]);
    const parsed = AiExtractionSchema.safeParse(output);
    if (!parsed.success) {
      return { ok: false, failure: 'invalid' };
    }
    return { ok: true, items: parsed.data.items };
  } catch (error) {
    if (error instanceof QuotaError) return { ok: false, failure: 'quota' };
    if (timedOut) return { ok: false, failure: 'timeout' };
    return { ok: false, failure: 'error' };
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
