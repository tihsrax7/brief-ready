import { describe, expect, it } from 'vitest';
import { buildReview } from '@/lib/merge';
import { DECISION_KEYS } from '@/lib/schema';
import type { Item } from '@/lib/types';
import { quoteFound, verifyItems } from '@/lib/verify/quote';

const BAKERY_REQUEST =
  'Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes. Can you get it done ASAP? Budget is flexible. We’ll send photos later.';

describe('quote verification and merge pipeline', () => {
  it('(i) downgrades an AI item with an invented quote rather than deleting it', () => {
    const aiItems: Item[] = [
      {
        id: 'ai-pages',
        decision: 'pages',
        status: 'CONFIRMED',
        label: '5 pages total',
        quote: 'we need 5 pages',
        source: 'ai',
      },
    ];

    const review = buildReview(BAKERY_REQUEST, aiItems, 'ai+rules');
    const pageItems = review.items.filter((i) => i.decision === 'pages');

    expect(pageItems).toHaveLength(1);
    expect(pageItems[0]?.status).toBe('UNCLEAR');
    expect(pageItems[0]?.note).toBe('Quote not found');
    expect(review.decisions.pages).toBe('UNCLEAR');
  });

  it('(ii) matches curly vs straight quotes and double spaces', () => {
    expect(quoteFound('We’ll   send   photos later.', "We'll send photos later.")).toBe(true);
    expect(quoteFound('Say “ASAP” please', 'Say "ASAP" please')).toBe(true);

    const verified = verifyItems('We’ll   send   photos later.', [
      {
        id: 'test-1',
        decision: 'content_owner',
        status: 'UNCLEAR',
        label: 'Photos later',
        quote: "We'll send photos later",
        source: 'ai',
      },
    ]);
    expect(verified[0]?.note).toBeUndefined();
  });

  it('(iii) downgrades an AI item marked CONFIRMED on "ASAP" to UNCLEAR via vague override', () => {
    const aiItems: Item[] = [
      {
        id: 'ai-deadline',
        decision: 'deadline',
        status: 'CONFIRMED',
        label: 'ASAP delivery',
        quote: 'get it done ASAP',
        source: 'ai',
      },
    ];

    const review = buildReview(BAKERY_REQUEST, aiItems, 'ai+rules');
    const deadlineItems = review.items.filter((i) => i.decision === 'deadline');

    expect(deadlineItems.every((i) => i.status === 'UNCLEAR')).toBe(true);
    expect(review.decisions.deadline).toBe('UNCLEAR');
  });

  it('(iv) returns clarity 1 / 8 for the bakery request in rules-only mode', () => {
    const review = buildReview(BAKERY_REQUEST, [], 'rules-only');

    expect(review.mode).toBe('rules-only');
    expect(review.clarity).toEqual({ confirmed: 1, total: 8 });
    expect(review.decisions.purpose).toBe('CONFIRMED');
  });

  it('(v) invariant: across 20 mutated inputs, every item is MISSING or has its quote found in request', () => {
    const fragments = [
      'Need a website for our dental clinic.',
      'We want 5 pages including Home page and Contact page.',
      'Include online booking and a photo gallery.',
      'We will provide all copy and photos.',
      'Launch by 15 March 2026.',
      'Budget is $2,500.',
      'Already have domain on GoDaddy.',
      'Should work on mobile.',
      'Make it modern, simple, and ASAP!',
      'Budget is flexible.',
      'We’ll send photos later.',
      'Need a few pages.',
    ];

    // Deterministic pseudo-random generator for reproducible test runs
    let seed = 42;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let run = 0; run < 20; run++) {
      const picked = fragments.filter(() => nextRand() > 0.45);
      const request = picked.join('  ');

      const fakeAiItems: Item[] = [
        {
          id: `fake-confirmed-${run}`,
          decision: DECISION_KEYS[run % DECISION_KEYS.length]!,
          status: 'CONFIRMED',
          label: 'AI hallucinated fact',
          quote: run % 2 === 0 ? 'totally invented quote xyz' : (picked[0]?.slice(0, 12) ?? 'missing'),
          source: 'ai',
        },
      ];

      const review = buildReview(request, fakeAiItems, 'ai+rules');

      for (const item of review.items) {
        if (item.status === 'MISSING') {
          expect(item.quote).toBeNull();
        } else if (item.note === 'Quote not found') {
          expect(item.status).toBe('UNCLEAR');
        } else {
          expect(quoteFound(request, item.quote)).toBe(true);
        }
      }
    }
  });
});
