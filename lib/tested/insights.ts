import { DECISION_KEYS } from '../schema';
import type { DecisionKey, Status } from '../types';
import type { CaseResult, PublicCase } from './score';

/** How many posts were hand-marked Clear / Vague / Not said, per decision. */
export function handMarkMix(cases: PublicCase[]): Record<DecisionKey, Record<Status, number>> {
  const mix = Object.fromEntries(
    DECISION_KEYS.map((k) => [k, { CONFIRMED: 0, UNCLEAR: 0, MISSING: 0 }]),
  ) as Record<DecisionKey, Record<Status, number>>;
  for (const c of cases) for (const k of DECISION_KEYS) mix[k][c.expected.decisions[k]] += 1;
  return mix;
}

export type Miss = { decision: DecisionKey; misses: number; want: Status; got: Status; topCount: number };

/** Decisions where the app most often differed from the hand mark, worst first, with the most common mix-up. */
export function biggestMisses(cases: PublicCase[], results: CaseResult[]): Miss[] {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const out: Miss[] = [];
  for (const k of DECISION_KEYS) {
    const pairs = new Map<string, number>();
    let misses = 0;
    for (const r of results) {
      const c = byId.get(r.id);
      if (!c) continue;
      const want = c.expected.decisions[k];
      const got = r.decisions[k];
      if (want === got) continue;
      misses += 1;
      const key = `${want}>${got}`;
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
    if (misses === 0) continue;
    const best = [...pairs.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (!best) continue;
    const [top, topCount] = best;
    const [want, got] = top.split('>') as [Status, Status];
    out.push({ decision: k, misses, want, got, topCount });
  }
  return out.sort((a, b) => b.misses - a.misses || DECISION_KEYS.indexOf(a.decision) - DECISION_KEYS.indexOf(b.decision));
}
