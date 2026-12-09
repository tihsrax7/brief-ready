import { describe, expect, it } from 'vitest';
import { buildVerifiedRequirementsReview } from '../lib/merge';
import { detectRequirements } from '../lib/rules/decisions';
import { messageNotes, typoCorrections } from '../lib/rules/input-notes';
import { correctTypos, looksHinglish } from '../lib/rules/typos';
import { createWorkspaceFromInitialReview } from '../lib/workspace';
import type { Item, Requirement } from '../lib/types';

function found(text: string): Requirement[] {
  return detectRequirements(text, 'msg-1').filter((r) => r.status !== 'MISSING');
}
const by = (reqs: Requirement[], key: string) => reqs.filter((r) => r.decisionKey === key);
const ai = (decision: Item['decision'], status: Item['status'], label: string, quote: string): Item => ({
  id: `ai-${label}`,
  decision,
  status,
  label,
  quote,
  source: 'ai',
});

describe('AI and rules duplicates are merged', () => {
  it('keeps one item per fact with the AI label and the exact quote', () => {
    const text = 'need websit for my gym, 3 pgs, membrship plans, contct form, bugdet 25k, hostng u handle pls';
    const out = buildVerifiedRequirementsReview(text, [
      ai('features', 'CONFIRMED', 'Membership plans', 'membrship plans'),
      ai('features', 'CONFIRMED', 'Contact form', 'contct form'),
      ai('hosting_domain', 'CONFIRMED', 'Freelancer handles hosting', 'hostng u handle pls'),
      ai('budget', 'UNCLEAR', 'Budget 25k', 'bugdet 25k'),
    ]);
    const live = out.requirements.filter((r) => r.status !== 'MISSING');
    expect(by(live, 'features')).toHaveLength(2);
    expect(by(live, 'hosting_domain')).toHaveLength(1);
    expect(by(live, 'budget')).toHaveLength(1);
    expect(by(live, 'features').map((r) => r.statement)).toEqual(['Membership plans', 'Contact form']);
  });

  it('trims a trailing full stop from AI quotes and drops nested spans', () => {
    const text = 'Around 4-5 pages. Deadline 2-3 weeks. Budget 25-30k. Need it by next Friday.';
    const out = buildVerifiedRequirementsReview(text, [
      ai('budget', 'UNCLEAR', '25-30k', '25-30k.'),
      ai('deadline', 'UNCLEAR', 'Launch by next Friday', 'next Friday.'),
    ]);
    const budgets = by(out.requirements, 'budget');
    expect(budgets).toHaveLength(1);
    const friday = by(out.requirements, 'deadline').find((r) => /friday/i.test(r.statement));
    expect(friday?.evidence.map((e) => e.quote)).toEqual(['by next Friday']);
  });

  it('never labels a budget ceiling as "Excluded"', () => {
    const text = "Budget is 20k. Actually we can't go above 15k.";
    const out = buildVerifiedRequirementsReview(text, [
      ai('budget', 'CONFIRMED', 'Excluded: budget above 15k', "can't go above 15k"),
    ]);
    expect(by(out.requirements, 'budget').some((r) => /^excluded/i.test(r.statement))).toBe(false);
    // "Actually" corrects the earlier budget, so the 20k is replaced rather than flagged.
    expect(out.replaced.map((r) => r.quote).join(' ')).toMatch(/20k/);
  });

  it('keeps a wanted and a ruled-out item apart so the clash stays visible', () => {
    const out = buildVerifiedRequirementsReview('Users must log in. Also no login.', [
      ai('features', 'CONFIRMED', 'Excluded: no login', 'login'),
    ]);
    expect(out.tensions.map((t) => t.type)).toContain('INCLUSION_VS_EXCLUSION');
  });
});

describe('Hinglish spelling variants', () => {
  it('reads chaiye, k liye, hazaar, krna h', () => {
    const reqs = found('website chaiye school k liye. admission form, gallery. budjet 30 hazaar. 15 august se pehle live krna h');
    expect(by(reqs, 'purpose')[0]?.evidence[0]?.quote).toBe('website chaiye school k liye');
    const budget = by(reqs, 'budget')[0];
    expect(budget?.status).toBe('CONFIRMED');
    expect(budget?.numericConstraint?.exact).toBe(30000);
    expect(budget?.evidence[0]?.quote).toBe('budjet 30 hazaar');
    expect(by(reqs, 'features').map((r) => r.evidence[0]?.quote)).toEqual(['admission form', 'gallery']);
  });

  it('does not turn English "me" or "he" into Hindi in an English message', () => {
    expect(correctTypos('Call me when he is free.').text).toBe('Call me when he is free.');
  });

  it('leaves brand names alone', () => {
    expect(correctTypos('Hosting on Hostinger, payments by Razorpay.').text).toBe(
      'Hosting on Hostinger, payments by Razorpay.',
    );
  });

  it('spots Hinglish messages', () => {
    expect(looksHinglish('Mujhe website chahiye jaldi')).toBe(true);
    expect(looksHinglish('We need a website for our shop')).toBe(false);
  });
});

describe('Hinglish requests', () => {
  it('reads a restaurant app request', () => {
    const reqs = found(
      'Hamare restaurant ka app banana hai. Menu dikhana hai, table booking honi chahiye. Login nahi chahiye. Paisa 50k se zyada nahi. Photos hum denge, text aap likh dena.',
    );
    expect(by(reqs, 'purpose')).toHaveLength(1);
    expect(reqs.find((r) => r.normalizedKey === 'feature.authentication')?.intent).toBe('EXCLUDE');
    expect(by(reqs, 'content_owner')).toHaveLength(2);
    expect(by(reqs, 'budget')[0]?.numericConstraint?.max).toBe(50000);
  });

  it('reads a landing page request with domain and hosting split', () => {
    const reqs = found(
      'Bhaiya ek landing page bana do, bas ek hi page. WhatsApp button daalna. Domain humare paas hai, hosting aap kar dena. 2 din me chahiye.',
    );
    expect(by(reqs, 'purpose')).toHaveLength(1);
    expect(by(reqs, 'pages')[0]?.numericConstraint?.exact).toBe(1);
    expect(by(reqs, 'hosting_domain')).toHaveLength(2);
    expect(by(reqs, 'deadline')[0]?.status).toBe('UNCLEAR');
  });

  it('does not turn look-and-feel words into features', () => {
    const reqs = found('Logo banana hai meri cafe ke liye. Modern aur simple hona chahiye. Kal tak chahiye. 2000 rupay dunga.');
    expect(by(reqs, 'features')).toHaveLength(0);
    expect(by(reqs, 'purpose')).toHaveLength(1);
    expect(by(reqs, 'budget')[0]?.numericConstraint).toMatchObject({ exact: 2000, currency: 'INR' });
  });

  it('reads Hinglish done criteria', () => {
    const reqs = found('Mobile pe bhi achha dikhna chahiye. Jab hum approve karenge tab final maana jayega.');
    expect(by(reqs, 'done_criteria')[0]?.status).toBe('CONFIRMED');
    expect(by(reqs, 'features')).toHaveLength(0);
  });

  it('asks questions in Hinglish for a Hinglish message', () => {
    const text = 'Bhai mujhe bakery ke liye website chahiye. Budget 20k hai par 15k se zyada nahi de sakte.';
    const out = buildVerifiedRequirementsReview(text, null, 'rules-only');
    const ws = createWorkspaceFromInitialReview({ requestText: text, requirements: out.requirements, trace: {} as never });
    expect(ws.questionLanguage).toBe('hinglish');
    expect(ws.questions[0]?.text).toMatch(/do budget/);
  });
});

describe('Hindi (Devanagari) requests', () => {
  const HINDI = 'मुझे अपनी दुकान के लिए एक वेबसाइट चाहिए। 5 पेज चाहिए। बजट 20000 रुपये है। दिवाली से पहले चाहिए।';

  it('reads purpose, pages, budget and deadline, quoting the Hindi words', () => {
    const reqs = found(HINDI);
    expect(by(reqs, 'purpose')[0]?.evidence[0]?.quote).toBe('मुझे अपनी दुकान के लिए एक वेबसाइट चाहिए');
    expect(by(reqs, 'pages')[0]?.evidence[0]?.quote).toBe('5 पेज');
    expect(by(reqs, 'budget')[0]?.numericConstraint).toMatchObject({ exact: 20000, currency: 'INR' });
    expect(by(reqs, 'deadline')[0]?.evidence[0]?.quote).toBe('दिवाली से पहले');
  });

  it('reads Hindi exclusions', () => {
    const reqs = found('हमें लॉगिन नहीं चाहिए। फोटो हम देंगे।');
    expect(reqs.find((r) => r.normalizedKey === 'feature.authentication')?.intent).toBe('EXCLUDE');
    expect(by(reqs, 'content_owner')[0]?.evidence[0]?.quote).toBe('फोटो हम देंगे');
  });

  it('reads Devanagari digits', () => {
    const budget = by(found('बजट २०००० रुपये है।'), 'budget')[0];
    expect(budget?.numericConstraint?.exact).toBe(20000);
    expect(budget?.evidence[0]?.quote).toBe('बजट २०००० रुपये');
  });

  it('adds a plain note and keeps Hindi out of the typo list', () => {
    expect(messageNotes(HINDI).some((n) => /Hindi words/.test(n))).toBe(true);
    expect(typoCorrections(HINDI)).toEqual([]);
  });
});

describe('more English fixes', () => {
  it('reads "dont need" without an apostrophe', () => {
    const reqs = found('Dont need login. dont need payment. need gallery and contact page. 12k');
    expect(by(reqs, 'features').filter((r) => r.intent === 'EXCLUDE')).toHaveLength(2);
  });

  it('does not read "Not sure about budget" as an exclusion', () => {
    const budget = by(found('I want a website. Not sure about budget yet.'), 'budget')[0];
    expect(budget?.status).toBe('UNCLEAR');
    expect(budget?.intent).toBe('INCLUDE');
  });

  it('does not take the "l" of "launch" as lakh', () => {
    const budget = by(found('We need a 10 page website, budget $800, launch March 15.'), 'budget')[0];
    expect(budget?.evidence[0]?.quote).toBe('budget $800');
  });

  it('reads page names in the sentence after a page count', () => {
    const reqs = found('2 pages only. Home and Contact. Rs 5000.');
    expect(reqs.filter((r) => r.normalizedKey.startsWith('deliverable.page.'))).toHaveLength(2);
  });

  it('does not call page-list names features', () => {
    const reqs = found('Pages: Home, About, Blog, Contact.');
    expect(by(reqs, 'features')).toHaveLength(0);
  });
});
