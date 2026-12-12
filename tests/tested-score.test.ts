import { describe, expect, it } from 'vitest';
import { scoreRun, type CaseResult, type PublicCase } from '@/lib/tested/score';
import type { DecisionKey, Status } from '@/lib/types';

const all = (s: Status): Record<DecisionKey, Status> => ({
  purpose: s,
  pages: s,
  features: s,
  content_owner: s,
  deadline: s,
  budget: s,
  hosting_domain: s,
  done_criteria: s,
});

const testCase = (id: string, decisions: Record<DecisionKey, Status>): PublicCase => ({
  id,
  source: 'public-post',
  sourceSite: 'Test',
  sourceUrl: 'https://example.test/post',
  title: 'Test post',
  text: 'Need a website.',
  expected: { decisions },
});

const result = (id: string, decisions: Record<DecisionKey, Status>, extra: Partial<CaseResult> = {}): CaseResult => ({
  id,
  mode: 'rules',
  ms: 10,
  decisions,
  found: [],
  confirmedCount: 0,
  confirmedQuoted: 0,
  topQuestions: [],
  ...extra,
});

describe('scoreRun', () => {
  it('counts a perfect match', () => {
    const s = scoreRun([testCase('a', all('MISSING'))], [result('a', all('MISSING'))]);
    expect(s.exact).toBe(8);
    expect(s.exactRate).toBe(1);
    expect(s.gapCatchRate).toBe(1);
    expect(s.falseConfirmed).toBe(0);
  });

  it('separates wrong Confirmed from too careful', () => {
    const want = { ...all('MISSING'), purpose: 'CONFIRMED' as Status };
    const got = { ...all('MISSING'), purpose: 'UNCLEAR' as Status, budget: 'CONFIRMED' as Status };
    const s = scoreRun([testCase('a', want)], [result('a', got)]);
    expect(s.overCautious).toBe(1);
    expect(s.falseConfirmed).toBe(1);
    expect(s.gaps).toBe(7);
    expect(s.gapsCaught).toBe(6);
    expect(s.confusion.CONFIRMED.UNCLEAR).toBe(1);
    expect(s.confusion.MISSING.CONFIRMED).toBe(1);
  });

  it('counts Unclear vs Missing mix-ups as mismatches but still as caught gaps', () => {
    const s = scoreRun([testCase('a', all('UNCLEAR'))], [result('a', all('MISSING'))]);
    expect(s.exact).toBe(0);
    expect(s.gapsCaught).toBe(8);
  });

  it('ignores results with no matching post and reports quote backing', () => {
    const s = scoreRun(
      [testCase('a', all('MISSING'))],
      [result('a', all('MISSING'), { confirmedCount: 4, confirmedQuoted: 3, ms: 30 }), result('zzz', all('CONFIRMED'))],
    );
    expect(s.posts).toBe(1);
    expect(s.quotedRate).toBe(0.75);
    expect(s.medianMs).toBe(30);
    expect(s.byDecision.budget.rate).toBe(1);
  });

  it('handles an empty run without dividing by zero', () => {
    const s = scoreRun([], []);
    expect(s.exactRate).toBe(0);
    expect(s.quotedRate).toBe(0);
  });
});

import { biggestMisses, handMarkMix } from '@/lib/tested/insights';

describe('tested insights', () => {
  it('counts hand marks per decision', () => {
    const mix = handMarkMix([testCase('a', all('MISSING')), testCase('b', { ...all('MISSING'), budget: 'CONFIRMED' })]);
    expect(mix.budget).toEqual({ CONFIRMED: 1, UNCLEAR: 0, MISSING: 1 });
    expect(mix.deadline.MISSING).toBe(2);
  });

  it('lists the worst decisions with their most common mix-up', () => {
    const cases = [testCase('a', all('UNCLEAR')), testCase('b', all('UNCLEAR'))];
    const results = [
      result('a', { ...all('UNCLEAR'), pages: 'MISSING' }),
      result('b', { ...all('UNCLEAR'), pages: 'MISSING', budget: 'CONFIRMED' }),
    ];
    const misses = biggestMisses(cases, results);
    expect(misses[0]).toEqual({ decision: 'pages', misses: 2, want: 'UNCLEAR', got: 'MISSING', topCount: 2 });
    expect(misses[1]?.decision).toBe('budget');
    expect(misses).toHaveLength(2);
  });
});
