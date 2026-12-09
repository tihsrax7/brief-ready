import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGeminiClient, extractItemsDetailed } from '../lib/ai/extract';
import { detectInMessageContradictions } from '../lib/conflicts';
import { buildVerifiedRequirementsReview } from '../lib/merge';
import { detectRequirements, findBudgetMentions } from '../lib/rules/decisions';
import { messageNotes, typoCorrections } from '../lib/rules/input-notes';
import { correctTypos } from '../lib/rules/typos';
import { applyClientReplyToWorkspace, createWorkspaceFromInitialReview } from '../lib/workspace';
import type { Requirement } from '../lib/types';

function found(text: string): Requirement[] {
  return detectRequirements(text, 'msg-1').filter((r) => r.status !== 'MISSING');
}

function review(text: string) {
  return buildVerifiedRequirementsReview(text, null, 'rules-only', [], 'msg-1');
}

describe('typo and shorthand understanding', () => {
  it('reads common typos and shorthand', () => {
    const c = correctTypos('need websit, 3 pgs, contct form, bugdet 25k, hostng u handle pls');
    expect(c.text).toBe('need website, 3 pages, contact form, budget 25k, hosting you handle please');
  });

  it('never "fixes" real words, emails or domains', () => {
    const text = 'We require a form from our team. Email a.b@shop.in or visit shop.in. Pricing page please.';
    expect(correctTypos(text).text).toBe(text);
  });

  it('keeps the exact client words as evidence quotes', () => {
    const text = 'need websit for my gym, 3 pgs, contct form, bugdet 25k';
    const reqs = found(text);
    const pages = reqs.find((r) => r.normalizedKey === 'deliverable.pages.count');
    const form = reqs.find((r) => r.normalizedKey === 'feature.contact_form');
    const budget = reqs.find((r) => r.decisionKey === 'budget');
    expect(pages?.evidence[0]?.quote).toBe('3 pgs');
    expect(form?.evidence[0]?.quote).toBe('contct form');
    expect(budget?.evidence[0]?.quote).toBe('bugdet 25k');
    for (const r of reqs) {
      for (const span of r.evidence) {
        expect(text.slice(span.start, span.end)).toBe(span.quote);
      }
    }
  });

  it('lists the corrections for the UI', () => {
    expect(typoCorrections('3 pgs, bugdet 20k')).toEqual([
      { from: 'pgs', to: 'pages' },
      { from: 'bugdet', to: 'budget' },
    ]);
  });
});

describe('"no X" exclusions', () => {
  it('marks "No payment gateway, no login, no blog" as exclusions, not wanted features', () => {
    const reqs = found('Simple brochure site for my clinic. No payment gateway, no login, no blog.');
    const features = reqs.filter((r) => r.decisionKey === 'features');
    expect(features.length).toBe(3);
    for (const f of features) {
      expect(f.intent).toBe('EXCLUDE');
      expect(f.status).toBe('CONFIRMED');
    }
  });

  it('does not ask how an excluded feature should work', () => {
    const out = review('Simple brochure site for my clinic. No payment gateway, no login.');
    expect(out.review.questions.some((q) => /payment gateway|login/i.test(q.text))).toBe(false);
  });

  it('only negates the item right after "no"', () => {
    const reqs = found('We need a login, no payment gateway.');
    expect(reqs.find((r) => r.normalizedKey === 'feature.authentication')?.intent).toBe('INCLUDE');
    expect(reqs.find((r) => r.normalizedKey === 'feature.online_payments')?.intent).toBe('EXCLUDE');
  });

  it('understands Hinglish "ki zarurat nahi hai"', () => {
    const reqs = found('Sirf WhatsApp pe order lenge. Payment gateway ki zarurat nahi hai.');
    expect(reqs.find((r) => r.normalizedKey === 'feature.online_payments')?.intent).toBe('EXCLUDE');
  });
});

describe('number ranges are not budgets', () => {
  it('"4-5 pages" is pages only', () => {
    const reqs = found('I need a portfolio site with 4-5 pages. Budget is 10000 rupees.');
    const budgets = reqs.filter((r) => r.decisionKey === 'budget');
    expect(budgets).toHaveLength(1);
    expect(budgets[0]?.evidence[0]?.quote).toBe('Budget is 10000 rupees');
  });

  it('keeps "25-30k" whole and does not confirm "Budget 25"', () => {
    const reqs = found('Around 4-5 pages, maybe 6. Deadline 2-3 weeks. Budget 25-30k.');
    const budgets = reqs.filter((r) => r.decisionKey === 'budget');
    expect(budgets).toHaveLength(1);
    expect(budgets[0]?.status).toBe('UNCLEAR');
    expect(budgets[0]?.numericConstraint).toMatchObject({ min: 25000, max: 30000 });
    expect(reqs.find((r) => r.decisionKey === 'deadline')?.evidence[0]?.quote).toBe('2-3 weeks');
  });

  it('ignores product counts, durations and dates', () => {
    expect(findBudgetMentions('10-12 products, 3 weeks, launch 15 January 2027, 6 pages')).toEqual([]);
  });

  it('understands lakh as rupees', () => {
    const budget = found('Our budget is 1.5 lakh.').find((r) => r.decisionKey === 'budget');
    expect(budget?.numericConstraint).toMatchObject({ exact: 150000, currency: 'INR' });
    expect(budget?.status).toBe('CONFIRMED');
  });
});

describe('contradictions inside one message', () => {
  const tensionTypes = (text: string) => review(text).tensions.map((t) => t.type);

  it('flags two budgets that cannot both be true', () => {
    expect(tensionTypes("Budget is 20k. We can't go above 15k.")).toContain('BUDGET_CONTRADICTION');
  });

  it('follows a correction instead of flagging it ("Actually" replaces the earlier budget)', () => {
    const out = review("Budget is 20k. Actually we can't go above 15k.");
    expect(out.tensions.map((t) => t.type)).not.toContain('BUDGET_CONTRADICTION');
    expect(out.replaced.map((r) => r.quote).join(' ')).toMatch(/20k/);
  });

  it('does not flag a budget that fits under the ceiling', () => {
    expect(tensionTypes('Budget around 15k, max 18k.')).not.toContain('BUDGET_CONTRADICTION');
  });

  it('flags wanting and not wanting login', () => {
    expect(tensionTypes('Users must log in to see prices. Also no login, keep it open for everyone.')).toContain(
      'INCLUSION_VS_EXCLUSION',
    );
  });

  it('flags Hinglish yes and no on the payment gateway', () => {
    expect(
      tensionTypes('Payment gateway chahiye. Waise payment gateway ki zarurat nahi hai, sirf WhatsApp pe order lenge.'),
    ).toContain('INCLUSION_VS_EXCLUSION');
  });

  it('flags a single-page site with several named pages', () => {
    expect(tensionTypes('Just a single-page site. Pages: Home, About, Services, Contact.')).toContain(
      'NUMERIC_CONTRADICTION',
    );
  });

  it('flags two different deadlines', () => {
    expect(tensionTypes('We need it by 10 December. Launch date is 5 January, no rush.')).toContain(
      'DATE_CONTRADICTION',
    );
  });

  it('does not treat a kickoff call date as a second deadline', () => {
    expect(tensionTypes('Kickoff call on 2 January. Launch by 20 February.')).not.toContain('DATE_CONTRADICTION');
  });

  it('returns nothing for a clean message', () => {
    expect(detectInMessageContradictions(found('Website for my salon with 4 pages. Budget Rs 30,000.'))).toEqual([]);
  });
});

describe('contradictions across a client reply', () => {
  it('flags budget, login and page changes and asks clear questions', () => {
    const first = review('Budget is 20k. Need 5 pages and a login for members.');
    let ws = createWorkspaceFromInitialReview({
      requestText: 'Budget is 20k. Need 5 pages and a login for members.',
      requirements: first.requirements,
      trace: { mode: 'RULES_ONLY', model: 'x', durationMs: 1, candidateCount: 0, evidenceMatchedCount: 0, unsupportedCount: 0, downgradedCount: 0, rulesMatchedCount: 0, conflictCount: 0, stages: [] } as never,
    });
    const replyText = 'Sorry, budget max 15k. No login needed. 3 pages is enough.';
    const reply = buildVerifiedRequirementsReview(replyText, null, 'rules-only', [], 'msg-2');
    ws = applyClientReplyToWorkspace({
      state: ws,
      replyText,
      replyRequirements: reply.requirements,
      replyTrace: ws.trace,
      replyMessageId: 'msg-2',
    });
    const types = ws.conflicts.map((c) => c.type);
    expect(types).toContain('BUDGET_CONTRADICTION');
    expect(types).toContain('SCOPE_REDUCTION');
    expect(types).toContain('NUMERIC_CONTRADICTION');
    expect(ws.questions[0]?.questionType).toBe('CONFLICT_RESOLUTION');
  });
});

describe('rules-only gaps', () => {
  it('reads a Hinglish request', () => {
    const reqs = found(
      'Bhai mujhe apni bakery ke liye website chahiye. 4-5 pages chahiye, menu bhi. Budget 20k ke aas paas hai. Diwali se pehle chahiye. Content main de dunga.',
    );
    const by = (k: string) => reqs.filter((r) => r.decisionKey === k);
    expect(by('purpose')).toHaveLength(1);
    expect(by('deadline')[0]?.evidence[0]?.quote).toBe('Diwali se pehle');
    expect(by('features').some((r) => /diwali/i.test(r.statement))).toBe(false);
    expect(by('content_owner')[0]?.status).toBe('CONFIRMED');
    expect(by('budget')).toHaveLength(1);
  });

  it('finds done criteria and existing hosting', () => {
    const reqs = found(
      'Host it on our existing domain sharmaca.in. The site is done when the contact form sends enquiries to our email.',
    );
    expect(reqs.find((r) => r.decisionKey === 'done_criteria')?.status).toBe('CONFIRMED');
    const hosting = reqs.find((r) => r.decisionKey === 'hosting_domain');
    expect(hosting?.status).toBe('CONFIRMED');
    expect(hosting?.evidence[0]?.quote).toContain('sharmaca.in');
  });

  it('finds page lists after "pages for"', () => {
    const reqs = found('We need pages for Home, About Us, Products, Gallery and Contact.');
    expect(reqs.filter((r) => r.normalizedKey.startsWith('deliverable.page.')).length).toBe(5);
  });

  it('finds durations as unclear deadlines', () => {
    const d = found('can u do it in like 2 weeks?').find((r) => r.decisionKey === 'deadline');
    expect(d?.status).toBe('UNCLEAR');
  });
});

describe('message notes', () => {
  it('warns about very short messages', () => {
    expect(messageNotes('hi')[0]).toMatch(/very short/);
  });
  it('warns about cut-off messages', () => {
    expect(messageNotes('We need a website for our NGO that shows our')[0]).toMatch(/cut off/);
  });
  it('stays quiet for a normal message', () => {
    expect(messageNotes('We need a 5 page website for our NGO by 10 March.')).toEqual([]);
  });
});

describe('Gemini retry', () => {
  afterEach(() => vi.unstubAllGlobals());

  const ok = {
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify({
                items: [{ id: 'a', decision: 'purpose', status: 'CONFIRMED', label: 'Bakery', quote: 'bakery' }],
              }),
            },
          ],
        },
      },
    ],
  };
  const res = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  it('retries once after a server error and succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(res(500, { error: { status: 'INTERNAL' } }))
      .mockResolvedValueOnce(res(200, ok));
    vi.stubGlobal('fetch', fetchMock);
    const result = await extractItemsDetailed('Need a bakery website', { client: createGeminiClient('k') });
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries once after a dropped connection', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(res(200, ok));
    vi.stubGlobal('fetch', fetchMock);
    const result = await extractItemsDetailed('Need a bakery website', { client: createGeminiClient('k') });
    expect(result.ok).toBe(true);
  });

  it('does not retry when the free quota is used up', async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(429, { error: { status: 'RESOURCE_EXHAUSTED' } }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await extractItemsDetailed('Need a bakery website', { client: createGeminiClient('k') });
    expect(result).toMatchObject({ ok: false, failure: 'quota' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
