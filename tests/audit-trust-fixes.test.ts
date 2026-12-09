import { describe, expect, it } from 'vitest';
import { checkClaimAgainstQuote, claimSubjectWords } from '../lib/evidence/claim';
import { buildVerifiedRequirementsReview } from '../lib/merge';
import { describesCurrentSetup } from '../lib/rules/corrections';
import { createAnalysisTrace } from '../lib/trace';
import type { Item, Requirement } from '../lib/types';
import { createWorkspaceFromInitialReview } from '../lib/workspace';

// Cases from the 9 Dec judge audit, run live on the deployed app. The AI items below are
// the ones Gemini actually returned for these messages.
const A = 'Need a simple modern website asap, budget flexible.';
const B =
  'Bakery ki site chahiye. Abhi WhatsApp pe orders lete hain. Online payment baad mein dekhte hain. Friday tak possible hai kya?';
const C = 'Initially I said no checkout. Actually we need checkout at launch. Payments can wait.';
const D =
  'Our competitor has customer accounts and delivery tracking. I like the look of their site. We only need a menu and WhatsApp ordering for now.';
const E = '₹30k max for phase 1. Ideally launch by 15 Jan, but the date depends on whether the photos are ready.';

let n = 0;
const ai = (decision: Item['decision'], status: Item['status'], label: string, quote: string): Item => ({
  id: `ai-${(n += 1)}`,
  decision,
  status,
  label,
  quote,
  source: 'ai',
});

function run(text: string, items: Item[] | null) {
  const out = buildVerifiedRequirementsReview(text, items, items ? 'ai+rules' : 'rules-only');
  const trace = createAnalysisTrace({
    mode: items ? 'HYBRID' : 'RULES_ONLY',
    model: 'test',
    startedAtMs: Date.now(),
    candidateCount: items?.length ?? 0,
    evidenceMatchedCount: 0,
    unsupportedCount: 0,
    downgradedCount: out.downgradedCount,
    rulesMatchedCount: out.rulesMatchedCount,
    conflictCount: 0,
    stages: [],
  });
  const ws = createWorkspaceFromInitialReview({
    requestText: text,
    requirements: out.requirements,
    trace,
    replaced: out.replaced,
  });
  return { out, ws };
}

const features = (reqs: Requirement[]) => reqs.filter((r) => r.decisionKey === 'features' && r.status !== 'MISSING');

const C_AI = [
  ai('features', 'CONFIRMED', 'Excluded: no checkout', 'no checkout'),
  ai('features', 'UNCLEAR', 'Deferred: payments', 'we need checkout at launch'),
];

describe('case C: a correction replaces the earlier statement', () => {
  for (const [mode, items] of [
    ['AI + rules', C_AI],
    ['rules only', null],
  ] as const) {
    it(`${mode}: drops "no checkout", keeps checkout, defers payments`, () => {
      const { out, ws } = run(C, items ? [...items] : null);
      const feats = features(out.requirements);
      expect(feats.some((r) => r.intent === 'EXCLUDE')).toBe(false);
      expect(feats.some((r) => r.intent === 'INCLUDE' && /checkout/i.test(r.evidence[0]?.quote ?? ''))).toBe(true);
      expect(feats.find((r) => r.deferred)?.evidence[0]?.quote).toBe('Payments');
      expect(out.replaced).toHaveLength(1);
      expect(out.replaced[0]!.replacedBy).toMatch(/Actually we need checkout at launch/);
      expect(out.tensions).toHaveLength(0);
      expect(ws.questions.some((q) => /also said you don't need it/i.test(q.text))).toBe(false);
      expect(ws.questions.some((q) => /how should customers pay/i.test(q.text) && /Payments can wait/.test(q.text))).toBe(true);
    });
  }

  it('the AI "Deferred: payments" label never survives on the checkout quote', () => {
    const { out } = run(C, [...C_AI]);
    expect(out.requirements.some((r) => /payments/i.test(r.statement) && /checkout/i.test(r.evidence[0]?.quote ?? ''))).toBe(false);
    expect(out.downgradedCount).toBeGreaterThanOrEqual(1);
  });

  it('still flags a real contradiction that has no correction wording', () => {
    const { out } = run('Users must log in. Also no login.', null);
    expect(out.replaced).toHaveLength(0);
    expect(out.tensions.map((t) => t.type)).toContain('INCLUSION_VS_EXCLUSION');
  });

  it('"Actually, also add a blog" adds, it does not replace anything', () => {
    const { out } = run('We need a gallery. Actually, also add a blog.', null);
    expect(out.replaced).toHaveLength(0);
  });

  it('follows a Hinglish correction ("pehle maine kaha tha")', () => {
    const { out } = run('Pehle maine kaha tha login nahi chahiye. Ab login chahiye.', null);
    expect(features(out.requirements).some((r) => r.intent === 'EXCLUDE')).toBe(false);
    expect(out.replaced.length).toBe(1);
  });
});

describe('claim must match its own quote', () => {
  it('reads the subject of a label', () => {
    expect(claimSubjectWords('Deferred: Online payment (gateway tbd)')).toEqual(['online', 'payment']);
  });

  it('rejects a claim about payments pinned to a quote about checkout', () => {
    const r = checkClaimAgainstQuote('Deferred: payments', 'we need checkout at launch', 'Actually we need checkout at launch');
    expect(r.ok).toBe(false);
  });

  it('rejects "Deferred" when the sentence defers nothing', () => {
    const r = checkClaimAgainstQuote('Deferred: checkout', 'checkout', 'Actually we need checkout at launch');
    expect(r.ok).toBe(false);
  });

  it('accepts typos, synonyms and plurals', () => {
    expect(checkClaimAgainstQuote('Contact form', 'contct form', 'need a contct form').ok).toBe(true);
    expect(checkClaimAgainstQuote('Online payments', 'UPI', 'UPI chahiye').ok).toBe(true);
    expect(checkClaimAgainstQuote('Take orders on WhatsApp', 'WhatsApp pe orders', 'x').ok).toBe(true);
    expect(checkClaimAgainstQuote('Deferred: Login', 'Login baad mein dekhenge', 'Login baad mein dekhenge').ok).toBe(true);
  });
});

describe('case B: today’s setup is not a request', () => {
  const B_AI = [
    ai('purpose', 'CONFIRMED', 'Bakery website', 'Bakery ki site chahiye'),
    ai('features', 'UNCLEAR', 'Deferred: Online payment', 'Online payment baad mein dekhte hain'),
    ai('deadline', 'UNCLEAR', 'Target by Friday', 'Friday tak possible hai kya?'),
    ai('features', 'CONFIRMED', 'Take orders on WhatsApp', 'Abhi WhatsApp pe orders lete hain'),
  ];

  it('marks "Abhi WhatsApp pe orders lete hain" as current setup, Unclear', () => {
    const { out, ws } = run(B, B_AI);
    const wa = features(out.requirements).find((r) => /WhatsApp/.test(r.evidence[0]?.quote ?? ''));
    expect(wa?.status).toBe('UNCLEAR');
    expect(wa?.currentSetup).toBe(true);
    expect(wa?.evidence[0]?.quote).toBe('Abhi WhatsApp pe orders lete hain');
    expect(ws.questions[0]?.text).toMatch(/Abhi WhatsApp pe orders lete hain/);
  });

  it('asks which Friday instead of asking for a date again', () => {
    const { ws } = run(B, B_AI);
    const q = ws.questions.find((x) => x.decision === 'deadline');
    expect(q?.text).toMatch(/Kaunsa Friday/);
  });

  it('keeps wishes apart from habits', () => {
    expect(describesCurrentSetup('Abhi WhatsApp pe orders lete hain')).toBe(true);
    expect(describesCurrentSetup('Currently we take bookings by phone')).toBe(true);
    expect(describesCurrentSetup('Abhi hum chahte hain ki online booking ho')).toBe(false);
    expect(describesCurrentSetup('Abhi jaldi chahiye')).toBe(false);
    expect(describesCurrentSetup('We need WhatsApp ordering')).toBe(false);
  });
});

describe('cases D and E', () => {
  it('D: asks for the competitor link, adds none of their features', () => {
    const { out, ws } = run(D, [ai('features', 'CONFIRMED', 'WhatsApp ordering', 'WhatsApp ordering'), ai('features', 'CONFIRMED', 'Menu', 'menu')]);
    expect(features(out.requirements).map((r) => r.evidence[0]?.quote)).toEqual(['WhatsApp ordering', 'menu']);
    expect(ws.questions.some((q) => /share the link/i.test(q.text))).toBe(true);
  });

  it('E: keeps "phase 1" on the budget and asks what phase 1 holds', () => {
    const { out, ws } = run(E, null);
    const budget = out.requirements.find((r) => r.decisionKey === 'budget');
    expect(budget?.statement).toMatch(/phase 1 only/);
    expect(ws.questions.find((q) => q.decision === 'features')?.text).toMatch(/phase 1 include/);
  });

  it('E: photos being ready makes content Unclear, not Missing', () => {
    const { out } = run(E, null);
    const content = out.requirements.find((r) => r.decisionKey === 'content_owner');
    expect(content?.status).toBe('UNCLEAR');
    expect(content?.evidence[0]?.quote).toBe('the photos are ready');
  });

  it('E: the deadline question keeps the condition', () => {
    const { ws } = run(E, null);
    const q = ws.questions.find((x) => x.decision === 'deadline');
    expect(q?.text).toMatch(/depends on “whether the photos are ready”/);
  });
});

describe('case A stays as it was', () => {
  it('nothing Confirmed, three Unclear, quotes exact', () => {
    const { out } = run(A, null);
    const live = out.requirements.filter((r) => r.status !== 'MISSING');
    expect(live.every((r) => r.status === 'UNCLEAR')).toBe(true);
    expect(live.map((r) => r.evidence[0]?.quote).sort()).toEqual(['Need a simple modern website', 'asap', 'budget flexible']);
  });
});

describe('live re-test after merge (AI followed the new prompt in new ways)', () => {
  it('B: "Current setup" filed under hosting moves to features and gets the keep-or-change question', () => {
    const { out, ws } = run(B, [
      ai('purpose', 'CONFIRMED', 'Bakery website', 'Bakery ki site chahiye'),
      ai('hosting_domain', 'UNCLEAR', 'Current setup: WhatsApp orders', 'Abhi WhatsApp pe orders lete hain'),
    ]);
    expect(out.requirements.some((r) => r.decisionKey === 'hosting_domain' && r.status !== 'MISSING')).toBe(false);
    const wa = features(out.requirements).find((r) => r.currentSetup);
    expect(wa?.evidence[0]?.quote).toBe('Abhi WhatsApp pe orders lete hain');
    expect(ws.questions.some((q) => q.id === 'sq-features-current-setup')).toBe(true);
  });

  it('D: competitor features stay visible as "seen elsewhere", with a now/later/never question', () => {
    const { out, ws } = run(D, [
      ai('features', 'CONFIRMED', 'WhatsApp ordering', 'WhatsApp ordering'),
      ai('features', 'CONFIRMED', 'Menu', 'menu'),
      ai('features', 'UNCLEAR', 'Competitor features mentioned: customer accounts', 'customer accounts'),
      ai('features', 'UNCLEAR', 'Competitor features mentioned: delivery tracking', 'delivery tracking'),
    ]);
    const seen = features(out.requirements).filter((r) => r.referenceOnly);
    expect(seen.map((r) => r.evidence[0]?.quote).sort()).toEqual(['customer accounts', 'delivery tracking']);
    expect(ws.questions.some((q) => /how that should work/i.test(q.text))).toBe(false);
    expect(ws.questions.find((q) => q.id === 'sq-features-reference-only')?.text).toMatch(/now, later, or not at all/);
  });
});
