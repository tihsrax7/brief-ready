import { describe, expect, it } from 'vitest';
import { buildVerifiedRequirementsReview } from '../lib/merge';
import { buildSmartQuestions } from '../lib/rules/questions';
import { findVague } from '../lib/rules/vague';

const GYM =
  'Bhai ek premium website chahiye apne gym ke liye. Membership plans, trainers ki details aur enquiry ka option hona chahiye. Online payment nahi chahiye abhi. Login baad mein dekhenge. Budget 15k tak hai. Photos hum bhej denge lekin content tumhe banana padega. Design ekdum modern aur professional hona chahiye. Jaldi se bana dena.';

function features(text: string) {
  const out = buildVerifiedRequirementsReview(text, null, 'rules-only');
  return { out, feats: out.requirements.filter((r) => r.decisionKey === 'features') };
}

describe('deferred features (regression: Hinglish gym request)', () => {
  it('treats "Login baad mein dekhenge" as deferred, not as an open feature', () => {
    const { feats } = features(GYM);
    const login = feats.find((r) => r.normalizedKey === 'feature.authentication');
    expect(login?.deferred).toBe(true);
    expect(login?.status).toBe('CONFIRMED');
    expect(login?.intent).toBe('UNDECIDED');
  });

  it('uses membership plans, trainer details and enquiry as the features', () => {
    const { feats } = features(GYM);
    const included = feats
      .filter((r) => r.intent === 'INCLUDE' && r.status === 'CONFIRMED')
      .map((r) => r.evidence[0]?.quote);
    expect(included).toEqual(['Membership plans', 'trainers ki details', 'enquiry ka option']);
    expect(feats.some((r) => /professional|modern/i.test(r.evidence[0]?.quote ?? ''))).toBe(false);
    expect(feats.find((r) => r.normalizedKey === 'feature.online_payments')?.intent).toBe('EXCLUDE');
  });

  it('asks no question about login', () => {
    const { out } = features(GYM);
    const questions = buildSmartQuestions({
      decisions: out.review.decisions,
      requirements: out.requirements,
      vague: findVague(GYM),
    });
    expect(out.review.decisions.features).toBe('CONFIRMED');
    expect(questions.some((q) => /login/i.test(q.text))).toBe(false);
  });

  it('also defers English "later" and "phase 2" wording', () => {
    const { feats } = features('We need a site for our salon with a gallery. Online booking can come in phase 2. Login later.');
    expect(feats.filter((r) => r.deferred).map((r) => r.evidence[0]?.quote)).toEqual([
      'Online booking',
      'Login',
    ]);
  });

  it('keeps plain "maybe" items open', () => {
    const { feats } = features('We need a site for our salon. Maybe a login for members.');
    const login = feats.find((r) => r.normalizedKey === 'feature.authentication');
    expect(login?.deferred).toBeUndefined();
    expect(login?.status).toBe('UNCLEAR');
  });
});
