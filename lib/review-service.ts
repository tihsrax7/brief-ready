import { z } from 'zod';
import {
  extractItemsDetailed,
  getConfiguredModel,
  hasAiKey,
  isAiDisabled,
  type ExtractFailure,
  type ExtractOptions,
} from '@/lib/ai/extract';
import { buildVerifiedRequirementsReview } from '@/lib/merge';
import { consumeAiBudget } from '@/lib/rate-limit';
import { maskPii, unmask } from '@/lib/rules/pii';
import { suggestProjectCategory } from '@/lib/templates';
import { createAnalysisTrace } from '@/lib/trace';
import type { AnalysisStage, Item } from '@/lib/types';

export const MAX_REQUEST_LENGTH = 4000;

const ReviewRequestSchema = z.object({
  request: z.string({ required_error: 'Request text is required.' }),
  mask: z.boolean().optional(),
  // Short, simple ids only: this value is copied into every item id in the response.
  messageId: z
    .string()
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
});

// Friendly, user-facing reasons. They never name env variables or keys.
const FALLBACK_REASONS: Record<ExtractFailure | 'budget', string> = {
  disabled: 'AI is switched off. Showing the rules-only review.',
  'no-key': 'AI is not set up on this server yet. Showing the rules-only review.',
  quota: 'The free AI quota is used up for now. Showing the rules-only review.',
  budget: 'The daily AI limit for this app is reached. Showing the rules-only review.',
  timeout: 'AI took too long to answer. Showing the rules-only review.',
  invalid: 'AI returned an answer that failed our checks. Showing the rules-only review.',
  error: 'AI is not reachable right now. Showing the rules-only review.',
};

function unmaskAiItems(items: Item[], map: Record<string, string>): Item[] {
  if (Object.keys(map).length === 0) {
    return items;
  }
  return items.map((item) => ({
    ...item,
    label: unmask(item.label, map),
    quote: item.quote !== null ? unmask(item.quote, map) : null,
    ...(item.note !== undefined ? { note: unmask(item.note, map) } : {}),
  }));
}

export async function handleReviewPost(
  body: unknown,
  extractOptions?: ExtractOptions,
): Promise<{ status: number; json: unknown; model: string }> {
  const startedAtMs = Date.now();
  const model = extractOptions?.model ?? getConfiguredModel();
  const stages: AnalysisStage[] = [];

  const valStart = Date.now();
  const parsed = ReviewRequestSchema.safeParse(body);

  if (!parsed.success) {
    return {
      status: 400,
      json: { error: 'Request must be a JSON object with a "request" string.' },
      model,
    };
  }

  const rawRequest = parsed.data.request;
  if (rawRequest.trim().length === 0) {
    return {
      status: 400,
      json: { error: 'Request cannot be empty.' },
      model,
    };
  }

  if (rawRequest.length > MAX_REQUEST_LENGTH) {
    return {
      status: 400,
      json: { error: `Request exceeds the ${MAX_REQUEST_LENGTH}-character limit.` },
      model,
    };
  }

  stages.push({
    name: 'Input validation',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - valStart),
    detail: `Accepted ${rawRequest.length} characters (<= ${MAX_REQUEST_LENGTH}).`,
  });

  const messageId = parsed.data.messageId ?? 'msg-1';
  const shouldMask = parsed.data.mask === true;
  const piiStart = Date.now();
  const { masked, map } = shouldMask ? maskPii(rawRequest) : { masked: rawRequest, map: {} };
  const maskedCount = Object.keys(map).length;
  stages.push({
    name: 'Privacy masking',
    status: shouldMask ? 'completed' : 'skipped',
    durationMs: Math.max(1, Date.now() - piiStart),
    detail: shouldMask
      ? `Masked ${maskedCount} email/phone token(s) before the AI call.`
      : 'PII masking turned off by the user.',
  });

  const suggested = suggestProjectCategory(rawRequest);

  function rulesOnly(failure: ExtractFailure | 'budget', aiDurationMs: number, code?: string) {
    const reason = FALLBACK_REASONS[failure];
    const skipped = failure === 'disabled' || failure === 'no-key' || failure === 'budget';
    stages.push({
      name: 'AI candidate extraction',
      status: skipped ? 'skipped' : 'failed',
      durationMs: aiDurationMs,
      detail: code ? `${reason} (Gemini: ${code})` : reason,
    });

    const rulesStart = Date.now();
    const out = buildVerifiedRequirementsReview(
      rawRequest,
      null,
      'rules-only',
      [
        failure === 'disabled'
          ? 'AI disabled, showing rules-only review'
          : 'AI unavailable, showing rules-only review',
      ],
      messageId,
    );
    stages.push({
      name: 'Deterministic rules & evidence checks',
      status: 'completed',
      durationMs: Math.max(1, Date.now() - rulesStart),
      detail: `Matched ${out.rulesMatchedCount} rule requirement(s).`,
    });

    const trace = createAnalysisTrace({
      mode: 'RULES_ONLY',
      model,
      startedAtMs,
      candidateCount: 0,
      evidenceMatchedCount: 0,
      unsupportedCount: 0,
      downgradedCount: 0,
      rulesMatchedCount: out.rulesMatchedCount,
      conflictCount: out.tensions.length,
      fallbackReason: reason,
      stages,
    });

    return {
      status: 200,
      json: {
        ...out.review,
        requirements: out.requirements,
        tensions: out.tensions,
        corrections: out.corrections,
        replaced: out.replaced,
        suggestedCategory: suggested.category,
        categoryReason: suggested.reason,
        trace,
      },
      model,
    };
  }

  if (isAiDisabled()) {
    return rulesOnly('disabled', 0);
  }

  const usingInjectedClient = Boolean(extractOptions?.client);
  if (!usingInjectedClient) {
    if (!hasAiKey()) {
      return rulesOnly('no-key', 0);
    }
    // Only real Gemini calls count against the daily budget.
    if (!consumeAiBudget()) {
      return rulesOnly('budget', 0);
    }
  }

  const aiStart = Date.now();
  const aiResult = await extractItemsDetailed(masked, extractOptions);
  const aiDuration = Math.max(1, Date.now() - aiStart);

  if (!aiResult.ok) {
    return rulesOnly(aiResult.failure, aiDuration, aiResult.code);
  }

  const aiRaw = aiResult.items;
  stages.push({
    name: 'AI candidate extraction & Zod validation',
    status: 'completed',
    durationMs: aiDuration,
    detail: `Received ${aiRaw.length} schema-valid candidate(s).`,
  });

  const verifyStart = Date.now();
  const unmaskedAiItems = shouldMask ? unmaskAiItems(aiRaw, map) : aiRaw;
  const out = buildVerifiedRequirementsReview(
    rawRequest,
    unmaskedAiItems,
    'ai+rules',
    [],
    messageId,
  );
  stages.push({
    name: 'Evidence localization, context & rules reconciliation',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - verifyStart),
    detail: `Matched ${out.evidenceMatchedCount} AI quotes, unsupported ${out.unsupportedCount}, downgraded ${out.downgradedCount}, rules matched ${out.rulesMatchedCount}.`,
  });

  const trace = createAnalysisTrace({
    mode: 'HYBRID',
    model,
    startedAtMs,
    candidateCount: out.candidateCount,
    evidenceMatchedCount: out.evidenceMatchedCount,
    unsupportedCount: out.unsupportedCount,
    downgradedCount: out.downgradedCount,
    rulesMatchedCount: out.rulesMatchedCount,
    conflictCount: out.tensions.length,
    stages,
  });

  return {
    status: 200,
    json: {
      ...out.review,
      requirements: out.requirements,
      tensions: out.tensions,
      corrections: out.corrections,
      replaced: out.replaced,
      suggestedCategory: suggested.category,
      categoryReason: suggested.reason,
      trace,
    },
    model,
  };
}
