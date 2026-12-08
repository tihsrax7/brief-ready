import Anthropic from '@anthropic-ai/sdk';
import { AiExtractionSchema } from '../schema';
import type { Item } from '../types';
import { SYSTEM_PROMPT, buildUserMessage } from './prompt';

const DEFAULT_MODEL = 'claude-3-5-haiku-latest';
const DEFAULT_TIMEOUT_MS = 15_000;

export type AnthropicMessagesClient = {
  messages: {
    create: (
      params: Record<string, unknown>,
      options?: { signal?: AbortSignal },
    ) => Promise<{
      content: Array<{
        type: string;
        name?: string;
        input?: unknown;
      }>;
    }>;
  };
};

export type ExtractOptions = {
  client?: AnthropicMessagesClient;
  timeoutMs?: number;
  model?: string;
};

const EXTRACTION_TOOL = {
  name: 'record_extracted_items',
  description: 'Record factual items extracted from the client request, each tied to an exact quote.',
  input_schema: {
    type: 'object' as const,
    properties: {
      items: {
        type: 'array' as const,
        items: {
          type: 'object' as const,
          properties: {
            id: { type: 'string' as const },
            decision: {
              type: 'string' as const,
              enum: [
                'purpose',
                'pages',
                'features',
                'content_owner',
                'deadline',
                'budget',
                'hosting_domain',
                'done_criteria',
                'other',
              ],
            },
            status: {
              type: 'string' as const,
              enum: ['CONFIRMED', 'UNCLEAR'],
            },
            label: { type: 'string' as const },
            quote: { type: 'string' as const },
            note: { type: 'string' as const },
          },
          required: ['id', 'decision', 'status', 'label', 'quote'],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  },
};

export function getConfiguredModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
}

export function isAiDisabled(): boolean {
  return process.env.AI_DISABLED?.trim().toLowerCase() === 'true';
}

export async function extractItems(
  request: string,
  options: ExtractOptions = {},
): Promise<Item[] | null> {
  if (!request.trim() || isAiDisabled()) {
    return null;
  }

  let client = options.client;
  if (!client) {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      return null;
    }
    client = new Anthropic({ apiKey }) as unknown as AnthropicMessagesClient;
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const model = options.model ?? getConfiguredModel();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('AI extraction timeout'));
      }, timeoutMs);
    });

    const apiPromise = client.messages.create(
      {
        model,
        max_tokens: 1500,
        temperature: 0.2,
        system: SYSTEM_PROMPT,
        tools: [EXTRACTION_TOOL],
        tool_choice: { type: 'tool', name: EXTRACTION_TOOL.name },
        messages: [
          {
            role: 'user',
            content: buildUserMessage(request),
          },
        ],
      },
      { signal: controller.signal },
    );

    const response = await Promise.race([apiPromise, timeoutPromise]);
    const toolUse = response.content.find(
      (block) => block.type === 'tool_use' && block.name === EXTRACTION_TOOL.name,
    );

    if (!toolUse || !toolUse.input) {
      return null;
    }

    const parsed = AiExtractionSchema.safeParse(toolUse.input);
    if (!parsed.success) {
      return null;
    }

    return parsed.data.items;
  } catch {
    return null;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
