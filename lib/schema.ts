import { z } from 'zod';
import type { DecisionKey, Item } from './types';

export const DECISION_KEYS: readonly DecisionKey[] = [
  'purpose',
  'pages',
  'features',
  'content_owner',
  'deadline',
  'budget',
  'hosting_domain',
  'done_criteria',
] as const;

export const StatusSchema = z.enum(['CONFIRMED', 'UNCLEAR', 'MISSING']);

export const DecisionKeySchema = z.enum([
  'purpose',
  'pages',
  'features',
  'content_owner',
  'deadline',
  'budget',
  'hosting_domain',
  'done_criteria',
]);

export const ItemDecisionSchema = z.union([DecisionKeySchema, z.literal('other')]);

export const ItemSourceSchema = z.enum(['ai', 'rules', 'user']);

function enforceQuoteRule(
  item: { status: 'CONFIRMED' | 'UNCLEAR' | 'MISSING'; quote: string | null },
  ctx: z.RefinementCtx,
) {
  if (item.status === 'MISSING') {
    if (item.quote !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['quote'],
        message: 'MISSING items must have quote = null',
      });
    }
  } else {
    if (item.quote === null || item.quote.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['quote'],
        message: `${item.status} items must have a non-empty quote`,
      });
    }
  }
}

export const ItemSchema = z
  .object({
    id: z.string().min(1),
    decision: ItemDecisionSchema,
    status: StatusSchema,
    label: z.string().min(1),
    quote: z.string().nullable(),
    note: z.string().optional(),
    source: ItemSourceSchema,
  })
  .superRefine(enforceQuoteRule);

export const VagueSpanSchema = z.object({
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  word: z.string().min(1),
});

export const QuestionSchema = z.object({
  id: z.string().min(1),
  decision: DecisionKeySchema,
  text: z.string().min(1),
  priority: z.number(),
});

export const DecisionsRecordSchema = z.object({
  purpose: StatusSchema,
  pages: StatusSchema,
  features: StatusSchema,
  content_owner: StatusSchema,
  deadline: StatusSchema,
  budget: StatusSchema,
  hosting_domain: StatusSchema,
  done_criteria: StatusSchema,
});

export const ReviewSchema = z.object({
  items: z.array(ItemSchema),
  decisions: DecisionsRecordSchema,
  vague: z.array(VagueSpanSchema),
  clarity: z.object({
    confirmed: z.number().int().min(0).max(8),
    total: z.literal(8),
  }),
  questions: z.array(QuestionSchema),
  mode: z.enum(['ai+rules', 'rules-only']),
  warnings: z.array(z.string()),
});

export const AiRawItemSchema = z
  .object({
    id: z.string().min(1).max(80),
    decision: ItemDecisionSchema,
    status: StatusSchema,
    label: z.string().min(1).max(200),
    quote: z.string().max(600).nullable(),
    note: z.string().max(300).optional(),
    source: z.unknown().optional(),
  })
  .superRefine(enforceQuoteRule)
  .transform(
    (item): Item => ({
      id: item.id,
      decision: item.decision,
      status: item.status,
      label: item.label,
      quote: item.quote,
      ...(item.note !== undefined ? { note: item.note } : {}),
      source: 'ai',
    }),
  );

// Bounded so a misbehaving model cannot flood the UI with huge or endless items.
export const AiExtractionSchema = z.object({
  items: z.array(AiRawItemSchema).max(40),
});

export type AiExtraction = z.infer<typeof AiExtractionSchema>;

export const AI_MAX_ITEMS = 40;

/**
 * Reads the model's answer one item at a time. Long messages (near 4000 characters)
 * can produce more than 40 items, an over-long label, or one item with an empty quote.
 * Throwing the whole answer away for that dropped good reviews to rules-only, so a bad
 * item is skipped instead, and only the first 40 good items are kept.
 * Returns null when the answer has no items list at all.
 */
export function parseAiExtractionLenient(
  output: unknown,
): { items: Item[]; dropped: number; truncated: number } | null {
  if (!output || typeof output !== 'object' || !Array.isArray((output as { items?: unknown }).items)) {
    return null;
  }
  const raw = (output as { items: unknown[] }).items;
  const items: Item[] = [];
  let dropped = 0;
  let truncated = 0;
  for (const entry of raw) {
    const parsed = AiRawItemSchema.safeParse(entry);
    if (!parsed.success) {
      dropped += 1;
      continue;
    }
    if (items.length >= AI_MAX_ITEMS) {
      truncated += 1;
      continue;
    }
    items.push(parsed.data);
  }
  return { items, dropped, truncated };
}
