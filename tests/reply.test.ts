import { describe, expect, it } from 'vitest';
import { buildReview } from '@/lib/merge';
import { mergeClientReply, resolveReplyConflict } from '@/lib/reply';
import { quoteFound } from '@/lib/verify/quote';

describe('client reply loop', () => {
  it('1. resolves open fields in the bakery request and drops answered questions', () => {
    const request =
      'Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes. Can you get it done ASAP? Budget is flexible. We’ll send photos later.';
    const initial = buildReview(request, null, 'rules-only');
    expect(initial.clarity.confirmed).toBe(1);

    const reply =
      'We need 4 pages: Home page, About page, and Contact page. Target date is 25 April. Budget is $1,500. Hosted on Vercel.';
    const merged = mergeClientReply(initial, reply, null, 'rules-only');

    expect(merged.conflicts).toHaveLength(0);
    expect(merged.review.decisions.pages).toBe('CONFIRMED');
    expect(merged.review.decisions.deadline).toBe('CONFIRMED');
    expect(merged.review.decisions.budget).toBe('CONFIRMED');
    expect(merged.review.decisions.hosting_domain).toBe('CONFIRMED');
    expect(merged.review.clarity.confirmed).toBe(5);
    expect(merged.resolvedDecisions).toEqual(
      expect.arrayContaining(['pages', 'deadline', 'budget', 'hosting_domain']),
    );

    // Answered questions must disappear
    expect(merged.review.questions.some((q) => q.decision === 'deadline')).toBe(false);
    expect(merged.review.questions.some((q) => q.decision === 'budget')).toBe(false);
    expect(merged.review.questions.some((q) => q.decision === 'pages')).toBe(false);

    // Quotes from reply must be tagged and exist in reply text (not original request)
    const budgetItem = merged.review.items.find((i) => i.decision === 'budget');
    expect(budgetItem?.note).toContain('From client reply');
    expect(quoteFound(reply, budgetItem?.quote)).toBe(true);
  });

  it('2. keeps a still-vague reply as UNCLEAR', () => {
    const request = 'Need a website for our dental clinic. ASAP please.';
    const initial = buildReview(request, null, 'rules-only');
    const vagueReply = 'Just get it done next week or soon, budget is flexible.';
    const merged = mergeClientReply(initial, vagueReply, null, 'rules-only');

    expect(merged.review.decisions.deadline).toBe('UNCLEAR');
    expect(merged.review.decisions.budget).toBe('UNCLEAR');
  });

  it('3. surfaces a conflict instead of silently overwriting an already CONFIRMED decision', () => {
    const request = 'Need a website for our salon by 15 March with budget $2,000.';
    const initial = buildReview(request, null, 'rules-only');
    expect(initial.decisions.deadline).toBe('CONFIRMED');
    expect(initial.decisions.budget).toBe('CONFIRMED');

    const contradictingReply = 'Actually we need it by 2 April and budget is $1,200.';
    const merged = mergeClientReply(initial, contradictingReply, null, 'rules-only');

    // Original CONFIRMED values stay intact until user chooses
    expect(merged.review.items.find((i) => i.decision === 'deadline')?.quote).toBe('by 15 March');
    expect(merged.conflicts.some((c) => c.decision === 'deadline')).toBe(true);
    expect(merged.conflicts.some((c) => c.decision === 'budget')).toBe(true);

    // Resolving a conflict with 'use-reply' updates the item
    const deadlineConflict = merged.conflicts.find((c) => c.decision === 'deadline')!;
    const resolved = resolveReplyConflict(merged, deadlineConflict.id, 'use-reply');
    expect(resolved.conflicts.some((c) => c.decision === 'deadline')).toBe(false);
    expect(resolved.review.items.find((i) => i.decision === 'deadline')?.quote).toBe('by 2 April');
  });

  it('4. resolves content_owner and done_criteria from reply', () => {
    const request = 'Need a landing page for our workshop.';
    const initial = buildReview(request, null, 'rules-only');
    const reply = 'We will provide all copy and photos. Works on mobile and desktop once we approve.';
    const merged = mergeClientReply(initial, reply, null, 'rules-only');

    expect(merged.review.decisions.content_owner).toBe('CONFIRMED');
    expect(merged.review.decisions.done_criteria).toBe('CONFIRMED');
  });

  it('5. verifies AI quotes on reply against reply text, downgrading fabricated quotes', () => {
    const request = 'Need an event page for our music night.';
    const initial = buildReview(request, null, 'rules-only');
    const reply = 'We will host it on Netlify.';

    const merged = mergeClientReply(
      initial,
      reply,
      [
        {
          id: 'ai-fake-reply',
          decision: 'budget',
          status: 'CONFIRMED',
          label: 'Budget $3,000',
          quote: '$3,000',
          source: 'ai',
        },
      ],
      'ai+rules',
    );

    expect(merged.review.decisions.hosting_domain).toBe('CONFIRMED');
    expect(merged.review.decisions.budget).toBe('UNCLEAR');
    expect(merged.review.items.find((i) => i.decision === 'budget')?.note).toContain(
      'Quote not found',
    );
  });
});
