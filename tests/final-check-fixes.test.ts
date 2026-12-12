import { describe, expect, it } from 'vitest';
import { inspectClauseContext } from '../lib/evidence/context';
import { verifyCandidateToRequirement } from '../lib/evidence/verify';

describe('final live check fixes', () => {
  it('reads a quote that ends in "nahi" as an exclusion', () => {
    const text = 'Booking form on the site, WhatsApp pe confirmation aayega. Payment nahi.';
    const start = text.indexOf('Payment nahi');
    const ctx = inspectClauseContext(text, start, start + 'Payment nahi'.length);
    expect(ctx.isNegative).toBe(true);
    expect(ctx.intent).toBe('EXCLUDE');
  });

  it('does not treat "nahi" in the middle of a quote as an exclusion of the whole quote', () => {
    const text = 'Abhi decide nahi kiya, but booking chahiye.';
    const start = text.indexOf('booking chahiye');
    const ctx = inspectClauseContext(text, start, start + 'booking chahiye'.length);
    expect(ctx.isNegative).toBe(false);
  });

  it('keeps an AI "Excluded: Payment" from a reply as a clear exclusion', () => {
    const text = 'Features: Booking form on the site, WhatsApp pe confirmation aayega. Payment nahi.';
    const req = verifyCandidateToRequirement(
      { id: 'item_3', decision: 'features', status: 'CONFIRMED', label: 'Excluded: Payment', quote: 'Payment nahi', source: 'ai' },
      { messageId: 'msg-2', messageText: text },
    );
    expect(req.intent).toBe('EXCLUDE');
    expect(req.status).toBe('CONFIRMED');
  });
});

import { detectRequirements } from '../lib/rules/decisions';

describe('page lists that end in "page"', () => {
  it('does not also list a page name as a separate feature', () => {
    const reqs = detectRequirements('Home, services, gallery aur booking page. Online booking hona chahiye.', 'msg-1');
    expect(reqs.some((r) => r.decisionKey === 'features' && /gallery/i.test(r.statement))).toBe(false);
  });

  it('still finds a gallery asked for as a feature', () => {
    const reqs = detectRequirements('Need a photo gallery for our work.', 'msg-1');
    expect(reqs.some((r) => r.decisionKey === 'features' && /gallery/i.test(r.statement))).toBe(true);
  });
});

import { formatStructuredAnswerLine } from '../lib/collab/reconcile';
import type { ClarificationQuestion } from '../lib/types';

function q(type: ClarificationQuestion['type'], decision: ClarificationQuestion['decisionKeys'][number]): ClarificationQuestion {
  return {
    id: 'q1', projectId: 'p', revisionId: 'r', text: 'x', type, required: false,
    requirementIds: [], decisionKeys: [decision], priority: 'HIGH', priorityRank: 1,
    status: 'OPEN', language: 'hinglish',
  };
}

describe('client answers sent through the secure link', () => {
  it('does not repeat a typed answer twice', () => {
    const text = 'Nahi, online payment nahi chahiye.';
    const { line } = formatStructuredAnswerLine(q('TEXT', 'features'), text, { text });
    expect(line).toBe('Features: Nahi, online payment nahi chahiye.');
  });

  it('keeps budget type and currency when the amount is typed in the text box', () => {
    const { line } = formatStructuredAnswerLine(q('CURRENCY', 'budget'), '30000', {
      text: '30000', budgetMode: 'MAX', currency: '₹',
    });
    expect(line).toBe('Budget: max ₹30000.');
  });

  it('reads "25k" typed in the text box as 25000', () => {
    const { line } = formatStructuredAnswerLine(q('CURRENCY', 'budget'), '25k', {
      text: '25k', budgetMode: 'FIXED', currency: '₹',
    });
    expect(line).toBe('Budget: ₹25000 fixed.');
  });
});

describe('paying offline is not a website feature', () => {
  it('ignores "Salon pe hi payment hoga"', () => {
    const reqs = detectRequirements('Nahi, online payment nahi chahiye. Salon pe hi payment hoga.', 'msg-1');
    const pay = reqs.filter((r) => r.decisionKey === 'features' && /payment/i.test(r.statement));
    expect(pay).toHaveLength(1);
    expect(pay[0]?.intent).toBe('EXCLUDE');
  });

  it('still asks about "payment" on the site', () => {
    const reqs = detectRequirements('Website pe payment chahiye.', 'msg-1');
    expect(reqs.some((r) => r.decisionKey === 'features' && r.intent === 'INCLUDE' && /payment/i.test(r.statement))).toBe(true);
  });
});

import { cleanTitle } from '../lib/proposal';

describe('proposal terms read cleanly', () => {
  it('drops repeated label prefixes', () => {
    expect(cleanTitle('Hosting/domain: Domain aur hosting aap setup kar dijiye')).toBe('Domain aur hosting aap setup kar dijiye');
    expect(cleanTitle('Done criteria: Mobile aur desktop pe sahi chale')).toBe('Mobile aur desktop pe sahi chale');
    expect(
      cleanTitle('Hosting/domain mentioned (ownership/setup unclear): Hosting and domain: Domain aur hosting dono freelancer arrange karega'),
    ).toBe('Domain aur hosting dono freelancer arrange karega');
  });
});

describe('rules-only page lists', () => {
  it('reads the whole list in "Home, services, gallery aur booking page"', () => {
    const pages = detectRequirements('Home, services, gallery aur booking page. Online booking chahiye.', 'msg-1').filter(
      (r) => r.decisionKey === 'pages' && r.status !== 'MISSING',
    );
    expect(pages).toHaveLength(1);
    expect(pages[0]?.evidence[0]?.quote).toBe('Home, services, gallery aur booking page');
  });
});

import { EXTRACTION_RESPONSE_SCHEMA } from '../lib/ai/extract';

describe('Gemini response schema', () => {
  it('uses no maxItems (live Gemini answered 400 INVALID_ARGUMENT with it); the parser caps items instead', () => {
    expect(JSON.stringify(EXTRACTION_RESPONSE_SCHEMA)).not.toContain('maxItems');
  });
});
