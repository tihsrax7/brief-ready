import { describe, expect, it } from 'vitest';
import { AiExtractionSchema, ItemSchema } from '@/lib/schema';

describe('schema quote rules', () => {
  it('rejects a CONFIRMED item with a null quote', () => {
    const result = ItemSchema.safeParse({
      id: 'item-1',
      decision: 'purpose',
      status: 'CONFIRMED',
      label: 'Website for bakery',
      quote: null,
      source: 'ai',
    });

    expect(result.success).toBe(false);
  });

  it('rejects an UNCLEAR item with an empty quote', () => {
    const result = ItemSchema.safeParse({
      id: 'item-2',
      decision: 'deadline',
      status: 'UNCLEAR',
      label: 'ASAP',
      quote: '   ',
      source: 'rules',
    });

    expect(result.success).toBe(false);
  });

  it('rejects a MISSING item with a non-null quote', () => {
    const result = ItemSchema.safeParse({
      id: 'item-3',
      decision: 'pages',
      status: 'MISSING',
      label: 'Pages not specified',
      quote: '5 pages',
      source: 'rules',
    });

    expect(result.success).toBe(false);
  });

  it('forces source to ai in AiExtractionSchema', () => {
    const result = AiExtractionSchema.parse({
      items: [
        {
          id: 'ai-1',
          decision: 'purpose',
          status: 'CONFIRMED',
          label: 'Bakery website',
          quote: 'website for our bakery',
          source: 'user',
        },
      ],
    });

    expect(result.items[0]?.source).toBe('ai');
  });
});
