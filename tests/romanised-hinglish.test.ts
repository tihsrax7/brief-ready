import { describe, expect, it } from 'vitest';
import { buildVerifiedRequirementsReview } from '../lib/merge';
import { correctTypos, looksHinglish } from '../lib/rules/typos';
import type { Requirement } from '../lib/types';

// Hindi typed in English letters, the way clients really text.
function review(text: string): Requirement[] {
  return buildVerifiedRequirementsReview(text, []).requirements.filter((r) => r.status !== 'MISSING');
}
const one = (reqs: Requirement[], key: string) => reqs.filter((r) => r.decisionKey === key);
const quotes = (reqs: Requirement[], key: string) => one(reqs, key).map((r) => r.evidence[0]?.quote);

describe('spelling variants and shorthand', () => {
  it('reads common short spellings', () => {
    const out = correctTypos('mko ek ecommerce site chiye, kl tk krdo, 10-12 hjar dunga').text;
    expect(out).toContain('mujhe');
    expect(out).toContain('chahiye');
    expect(out).toContain('kal tak');
    expect(out).toContain('hazar');
  });

  it('turns Hindi numbers into digits only before a unit', () => {
    expect(correctTypos('Teen page ki site chahiye').text).toContain('3 page');
    expect(correctTypos('do din mein kar do').text).toContain('2 din');
    // "do" as a verb stays.
    expect(correctTypos('site bana do jaldi').text).toContain('bana do');
  });

  it('reads "4 se 5" as a range and "bad me" as later', () => {
    expect(correctTypos('4 se 5 page chahiye').text).toContain('4 to 5 page');
    expect(correctTypos('login bad me karenge, abhi nahi').text).toContain('baad me');
  });

  it('spots Hinglish from small words, not English', () => {
    expect(looksHinglish('10 se 12 products dalne hai, har product ki photo')).toBe(true);
    expect(looksHinglish('We need a website with a contact form and a gallery.')).toBe(false);
  });
});

describe('purpose, pages and features', () => {
  it('finds the purpose in "X ki website" and "bana de"', () => {
    expect(quotes(review('mere gym ki website bana de, membership plans aur contact form chahiye'), 'purpose')[0]).toMatch(/gym ki website/);
    expect(quotes(review('school ki website, result check bhi ho'), 'purpose')[0]).toMatch(/school ki website/);
  });

  it('does not treat a page count as the purpose', () => {
    const reqs = review('Teen page ki site chahiye. Diwali se pehle live honi chahiye.');
    expect(quotes(reqs, 'purpose')[0]).not.toMatch(/page ki/);
    expect(one(reqs, 'pages')[0]?.status).toBe('CONFIRMED');
  });

  it('reads product counts and named payment providers', () => {
    expect(quotes(review('10 se 12 products dalne hai, har product ki photo aur price'), 'features')).toContain('10 se 12 products');
    const pay = one(review('Payment gateway chahiye, Razorpay wala. COD bhi rakhna'), 'features');
    expect(pay.find((r) => /payment/i.test(r.evidence[0]!.quote))?.status).toBe('CONFIRMED');
  });

  it('knows "payment karunga" is the client paying, not a feature', () => {
    const reqs = review('jab mobile aur laptop dono pe sahi chale tab payment karunga');
    expect(one(reqs, 'features')).toHaveLength(0);
    expect(one(reqs, 'done_criteria')).toHaveLength(1);
  });

  it('keeps "login karenge" as a feature', () => {
    const reqs = review('students login karenge aur notes download karenge');
    expect(quotes(reqs, 'features')).toContain('login');
  });

  it('picks up more than one language', () => {
    expect(one(review('site hindi aur english dono mein honi chahiye'), 'features')).toHaveLength(1);
  });
});

describe('no, not now, later', () => {
  it('reads "nahi chahiye" and "koi zarurat nahi" as a no', () => {
    const reqs = review('Hame online payment ki koi zarurat nahi hai, bas menu aur location dikha do.');
    const pay = one(reqs, 'features').find((r) => /payment/.test(r.evidence[0]!.quote));
    expect(pay?.intent).toBe('EXCLUDE');
    expect(review('website chahiye, mobile app nahi')
      .find((r) => /mobile app/.test(r.evidence[0]?.quote ?? ''))?.intent).toBe('EXCLUDE');
  });

  it('reads "abhi mat banao, baad me dekhte hai" as a later phase', () => {
    const login = review('login wala system abhi mat banao, baad me dekhte hai. pehle simple site bana do')
      .find((r) => /login/i.test(r.evidence[0]?.quote ?? ''));
    expect(login?.deferred).toBe(true);
    expect(login?.intent).toBe('UNDECIDED');
  });

  it('keeps a plain "mat banao" as a hard no', () => {
    const blog = review('blog mat banao, gallery chahiye').find((r) => /blog/i.test(r.evidence[0]?.quote ?? ''));
    expect(blog?.intent).toBe('EXCLUDE');
    expect(blog?.deferred).toBeFalsy();
  });
});

describe('money and dates', () => {
  it('reads Hinglish budgets', () => {
    expect(one(review('Rs 25,000 se upar nahi'), 'budget')[0]?.numericConstraint?.max).toBe(25000);
    expect(one(review('1.5 lakh tak'), 'budget')[0]?.status).toBe('CONFIRMED');
    expect(one(review('budget ka abhi pakka nahi'), 'budget')[0]?.status).toBe('UNCLEAR');
    expect(one(review('paisa koi problem nahi'), 'budget')[0]?.status).toBe('UNCLEAR');
  });

  it('reads Hinglish deadlines as needing an exact date', () => {
    for (const text of ['Holi tak chahiye', 'kal subah tak', 'agle hafte tk', '2-3 hafte me', 'Is mahine ke end tak']) {
      expect(one(review(text), 'deadline')[0]?.status, text).toBe('UNCLEAR');
    }
  });

  it('does not read "jaldi bata dena" as a deadline', () => {
    expect(one(review('Kitna kharcha aayega? Jaldi bata dena'), 'deadline')).toHaveLength(0);
  });
});

describe('hosting and duplicates', () => {
  it('shows "hosting ka pata nahi" once, as undecided', () => {
    const hosting = one(review('hosting ka pata nahi, aap batao kaunsa lena chahiye'), 'hosting_domain');
    expect(hosting).toHaveLength(1);
    expect(hosting[0]?.intent).toBe('UNDECIDED');
  });

  it('splits who owns the domain and who sets up hosting', () => {
    expect(one(review('domain le liya hai maine, hosting aap kar dena'), 'hosting_domain')).toHaveLength(2);
  });
});
