import { describe, expect, it } from 'vitest';
import { detectDecisions } from '@/lib/rules/decisions';

const BAKERY_REQUEST =
  'Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes. Can you get it done ASAP? Budget is flexible. We’ll send photos later.';

describe('detectDecisions', () => {
  it('evaluates the bakery request accurately', () => {
    const items = detectDecisions(BAKERY_REQUEST);

    const byDecision = (decision: string) => items.filter((i) => i.decision === decision);

    expect(byDecision('purpose')[0]?.status).toBe('CONFIRMED');
    expect(byDecision('purpose')[0]?.quote).toBe('website for our bakery');

    expect(byDecision('pages')[0]?.status).toBe('MISSING');
    expect(byDecision('pages')[0]?.quote).toBeNull();

    expect(byDecision('hosting_domain')[0]?.status).toBe('MISSING');
    expect(byDecision('hosting_domain')[0]?.quote).toBeNull();

    expect(byDecision('done_criteria')[0]?.status).toBe('MISSING');
    expect(byDecision('done_criteria')[0]?.quote).toBeNull();

    expect(byDecision('deadline').some((i) => i.status === 'UNCLEAR')).toBe(true);
    expect(byDecision('budget').some((i) => i.status === 'UNCLEAR')).toBe(true);
    expect(byDecision('content_owner').some((i) => i.status === 'UNCLEAR')).toBe(true);
  });

  it('handles curly apostrophes properly', () => {
    const items = detectDecisions('We’ll send photos later for our website for our clinic.');
    const content = items.find((i) => i.decision === 'content_owner');
    expect(content?.status).toBe('UNCLEAR');
    expect(content?.quote).toContain('We’ll send photos later');
  });

  it('handles ALL CAPS requests', () => {
    const items = detectDecisions('NEED A WEBSITE FOR OUR BAKERY BY 15 MARCH WITH 5 PAGES AND BUDGET $2,000');
    expect(items.find((i) => i.decision === 'purpose')?.status).toBe('CONFIRMED');
    expect(items.find((i) => i.decision === 'deadline')?.status).toBe('CONFIRMED');
    expect(items.find((i) => i.decision === 'pages')?.status).toBe('CONFIRMED');
    expect(items.find((i) => i.decision === 'budget')?.status).toBe('CONFIRMED');
  });

  it('handles a request with a real date and phone number', () => {
    const items = detectDecisions('Need a site for our salon by 15 March. Call +91 98765 43210.');
    const deadline = items.find((i) => i.decision === 'deadline');
    expect(deadline?.status).toBe('CONFIRMED');
    expect(deadline?.quote).toBe('by 15 March');
  });

  it('handles an empty string without crashing and returns 8 MISSING items', () => {
    const items = detectDecisions('');
    expect(items).toHaveLength(8);
    expect(items.every((i) => i.status === 'MISSING' && i.quote === null)).toBe(true);
  });
});
