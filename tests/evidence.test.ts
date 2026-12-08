import { describe, expect, it } from 'vitest';
import { inspectClauseContext } from '@/lib/evidence/context';
import { parseBudgetConstraint, parsePageCountConstraint } from '@/lib/evidence/numeric';
import { verifyCandidateToRequirement } from '@/lib/evidence/verify';
import { detectRequirements } from '@/lib/rules/decisions';

describe('Phase 1: Evidence Integrity Engine', () => {
  it('treats negated features as EXCLUDE, not positive deliverables', () => {
    const text = 'We need a bakery website. We do not need online payments.';
    const reqs = detectRequirements(text, 'msg-1');
    const payments = reqs.find((r) => r.normalizedKey === 'feature.online_payments');

    expect(payments).toBeDefined();
    expect(payments?.intent).toBe('EXCLUDE');
    expect(payments?.status).toBe('CONFIRMED');
    expect(payments?.verification.reasons).toContain('NEGATION_DETECTED');
  });

  it('catches AI polarity reversal when source negates a feature', () => {
    const text = 'We do not need online payments.';
    const verified = verifyCandidateToRequirement(
      {
        id: 'ai-neg',
        decision: 'features',
        status: 'CONFIRMED',
        label: 'Online payments are required',
        quote: 'online payments',
        source: 'ai',
      },
      { messageId: 'msg-1', messageText: text },
    );

    expect(verified.intent).toBe('EXCLUDE');
    expect(verified.verification.reasons).toContain('CONTEXT_MISMATCH');
    expect(verified.verification.state).toBe('NEEDS_REVIEW');
  });

  it('isolates contrastive clauses ("contact form, not a booking system")', () => {
    const text = 'We need a contact form, not a booking system.';
    const reqs = detectRequirements(text, 'msg-1');
    const contact = reqs.find((r) => r.normalizedKey === 'feature.contact_form');
    const booking = reqs.find((r) => r.normalizedKey === 'feature.booking');

    expect(contact?.intent).toBe('INCLUDE');
    expect(contact?.status).toBe('CONFIRMED');
    expect(booking?.intent).toBe('EXCLUDE');
  });

  it('keeps tentative, conditional, preference, example, and question statements non-confirmed', () => {
    const samples = [
      { text: 'Maybe add login later', expectedReason: 'TENTATIVE_LANGUAGE' },
      { text: 'Add login if we have enough budget', expectedReason: 'CONDITIONAL_REQUIREMENT' },
      { text: 'Login would be nice', expectedReason: 'OPTIONAL_REQUIREMENT' },
      { text: 'Do we need login?', expectedReason: 'HUMAN_REVIEW_REQUIRED' },
      { text: 'For example, something with login', expectedReason: 'TENTATIVE_LANGUAGE' },
    ];

    for (const s of samples) {
      const idx = s.text.toLowerCase().indexOf('login');
      const ctx = inspectClauseContext(s.text, idx, idx + 5);
      expect(ctx.reasons).toContain(s.expectedReason);

      const req = verifyCandidateToRequirement(
        {
          id: 'ai-cand',
          decision: 'features',
          status: 'CONFIRMED',
          label: 'Login',
          quote: 'login',
          source: 'ai',
        },
        { messageId: 'msg-1', messageText: s.text },
      );
      expect(req.status).toBe('UNCLEAR');
    }
  });

  it('enforces numeric and currency consistency on budgets and page counts', () => {
    const approx = parseBudgetConstraint('Budget is around 20k');
    expect(approx.constraint?.approximate).toBe(true);
    expect(approx.reasons).toContain('CURRENCY_AMBIGUOUS');
    expect(approx.reasons).toContain('TENTATIVE_LANGUAGE');

    const maxBudget = parseBudgetConstraint('Maximum ₹20,000');
    expect(maxBudget.constraint?.max).toBe(20000);
    expect(maxBudget.constraint?.currency).toBe('INR');

    const aiOverreach = verifyCandidateToRequirement(
      {
        id: 'ai-budget',
        decision: 'budget',
        status: 'CONFIRMED',
        label: 'Confirmed budget ₹20,000',
        quote: 'around 20k',
        source: 'ai',
      },
      { messageId: 'msg-1', messageText: 'Budget is around 20k' },
    );
    expect(aiOverreach.status).toBe('UNCLEAR');
    expect(aiOverreach.verification.reasons).toContain('CURRENCY_AMBIGUOUS');
    expect(aiOverreach.verification.reasons).toContain('NUMERIC_MISMATCH');

    const pagesRange = parsePageCountConstraint('Three to five pages');
    expect(pagesRange.constraint?.min).toBe(3);
    expect(pagesRange.constraint?.max).toBe(5);
    expect(pagesRange.constraint?.approximate).toBe(true);
  });

  it('handles Hinglish negations, deferrals, and upper-bound budgets conservatively', () => {
    const text =
      'Ek website chahiye. Payment nahi chahiye. Login baad mein karenge. Budget 10k tak hai. Photos hum bhej denge. Content aapko banana hai.';
    const reqs = detectRequirements(text, 'msg-1');

    expect(reqs.find((r) => r.decisionKey === 'purpose')?.status).toBe('CONFIRMED');
    expect(reqs.find((r) => r.normalizedKey === 'feature.online_payments')?.intent).toBe('EXCLUDE');
    expect(reqs.find((r) => r.normalizedKey === 'feature.authentication')?.status).toBe('UNCLEAR');
    // Budget 10k tak hai has no explicit currency symbol -> remains UNCLEAR with CURRENCY_AMBIGUOUS
    const budget = reqs.find((r) => r.decisionKey === 'budget');
    expect(budget?.status).toBe('UNCLEAR');
    expect(budget?.verification.reasons).toContain('CURRENCY_AMBIGUOUS');
    expect(reqs.find((r) => r.normalizedKey === 'responsibility.content.photography')?.status).toBe('CONFIRMED');
    expect(reqs.find((r) => r.normalizedKey === 'responsibility.content.copywriting')?.status).toBe('CONFIRMED');
  });
});
