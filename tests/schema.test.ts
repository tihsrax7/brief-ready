import { describe, expect, it } from 'vitest';
import { AiExtractionSchema, ItemSchema, parseAiExtractionLenient } from '@/lib/schema';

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

describe('long AI answers (3999-character message fell back to rules-only, 12 Dec)', () => {
  const good = (i: number) => ({ id: `i${i}`, decision: 'features', status: 'CONFIRMED', label: `Feature ${i}`, quote: `thing ${i}` });

  it('keeps the first 40 good items when the model returns more', () => {
    const out = parseAiExtractionLenient({ items: Array.from({ length: 55 }, (_, i) => good(i)) });
    expect(out?.items).toHaveLength(40);
    expect(out?.truncated).toBe(15);
  });

  it('skips one bad item instead of throwing the whole answer away', () => {
    const out = parseAiExtractionLenient({
      items: [good(1), { ...good(2), quote: '' }, { ...good(3), label: 'x'.repeat(400) }, good(4)],
    });
    expect(out?.items.map((i) => i.id)).toEqual(['i1', 'i4']);
    expect(out?.dropped).toBe(2);
  });

  it('returns null when there is no items list', () => {
    expect(parseAiExtractionLenient({ nope: [] })).toBeNull();
    expect(parseAiExtractionLenient(null)).toBeNull();
  });
});
