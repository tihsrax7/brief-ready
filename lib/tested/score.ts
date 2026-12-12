import { DECISION_KEYS } from '../schema';
import type { DecisionKey, Status } from '../types';

/** One real public client request (a published job post) with hand marks written before any run. */
export type PublicCase = {
  id: string;
  source: 'public-post';
  sourceSite: string;
  sourceUrl: string;
  title: string;
  posted?: string;
  collectedOn?: string;
  anonymised?: string;
  language?: string;
  labelledBy?: string;
  text: string;
  expected: { decisions: Record<DecisionKey, Status> };
};

export type RunMode = 'ai' | 'rules' | 'mixed';

export type FoundItem = {
  decision: DecisionKey;
  status: 'CONFIRMED' | 'UNCLEAR';
  text: string;
  quote: string;
  quoteInPost: boolean;
};

/** What BriefReady returned for one post, trimmed to what the results page shows. */
export type CaseResult = {
  id: string;
  mode: 'ai' | 'rules';
  ms: number;
  decisions: Record<DecisionKey, Status>;
  found: FoundItem[];
  confirmedCount: number;
  confirmedQuoted: number;
  topQuestions: string[];
};

export type RunSummary = {
  posts: number;
  total: number;
  exact: number;
  exactRate: number;
  gaps: number;
  gapsCaught: number;
  gapCatchRate: number;
  confirmedItems: number;
  quoted: number;
  quotedRate: number;
  falseConfirmed: number;
  overCautious: number;
  medianMs: number;
  byDecision: Record<DecisionKey, { exact: number; total: number; rate: number }>;
  /** rows = hand mark, columns = app */
  confusion: Record<Status, Record<Status, number>>;
};

const rate = (a: number, b: number) => (b === 0 ? 0 : a / b);

/**
 * Compares app decisions with hand marks. Pure: same inputs give the same summary.
 * "Gap caught" = the hand mark said Unclear or Missing and the app did NOT say Confirmed,
 * which is the failure that hurts a freelancer most (quoting on something never agreed).
 */
export function scoreRun(cases: PublicCase[], results: CaseResult[]): RunSummary {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const byDecision = Object.fromEntries(DECISION_KEYS.map((k) => [k, { exact: 0, total: 0, rate: 0 }])) as RunSummary['byDecision'];
  const confusion: RunSummary['confusion'] = {
    CONFIRMED: { CONFIRMED: 0, UNCLEAR: 0, MISSING: 0 },
    UNCLEAR: { CONFIRMED: 0, UNCLEAR: 0, MISSING: 0 },
    MISSING: { CONFIRMED: 0, UNCLEAR: 0, MISSING: 0 },
  };
  let total = 0;
  let exact = 0;
  let gaps = 0;
  let gapsCaught = 0;
  let falseConfirmed = 0;
  let overCautious = 0;
  let confirmedItems = 0;
  let quoted = 0;
  let posts = 0;
  const times: number[] = [];

  for (const r of results) {
    const c = byId.get(r.id);
    if (!c) continue;
    posts += 1;
    times.push(r.ms);
    confirmedItems += r.confirmedCount;
    quoted += r.confirmedQuoted;
    for (const k of DECISION_KEYS) {
      const want = c.expected.decisions[k];
      const got = r.decisions[k];
      total += 1;
      byDecision[k].total += 1;
      confusion[want][got] += 1;
      if (want === got) {
        exact += 1;
        byDecision[k].exact += 1;
      }
      if (want !== 'CONFIRMED') {
        gaps += 1;
        if (got !== 'CONFIRMED') gapsCaught += 1;
        else falseConfirmed += 1;
      } else if (got !== 'CONFIRMED') {
        overCautious += 1;
      }
    }
  }
  for (const k of DECISION_KEYS) byDecision[k].rate = rate(byDecision[k].exact, byDecision[k].total);
  times.sort((a, b) => a - b);

  return {
    posts,
    total,
    exact,
    exactRate: rate(exact, total),
    gaps,
    gapsCaught,
    gapCatchRate: rate(gapsCaught, gaps),
    confirmedItems,
    quoted,
    quotedRate: rate(quoted, confirmedItems),
    falseConfirmed,
    overCautious,
    medianMs: times[Math.floor(times.length / 2)] ?? 0,
    byDecision,
    confusion,
  };
}
