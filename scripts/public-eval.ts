/**
 * Scores BriefReady on REAL public client requests in fixtures/public/*.json
 * (job posts that people published openly, each with its source link).
 * Labels in each file were written BEFORE the app was run on that post.
 *
 * Run:
 *   AI_DISABLED=true npm run eval:public              rules only, runs the app here
 *   npm run eval:public -- --from=<responses.json>    score saved live-site responses
 *                                                     (AI + rules, collected from /api/review)
 *
 * Writes lib/tested/results-<mode>.json (read by the /tested page) and
 * docs/PUBLIC_POSTS_RESULTS.md (counts and per-post table).
 */
import fs from 'node:fs';
import path from 'node:path';
import { handleReviewPost } from '../lib/review-service';
import { DECISION_KEYS } from '../lib/schema';
import type { DecisionKey, Requirement, Status } from '../lib/types';
import { quoteFound } from '../lib/verify/quote';
import { scoreRun, type PublicCase, type CaseResult, type RunMode } from '../lib/tested/score';

const STATUSES: Status[] = ['CONFIRMED', 'UNCLEAR', 'MISSING'];

function loadCases(dir: string): PublicCase[] {
  if (!fs.existsSync(dir)) return [];
  const cases: PublicCase[] = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const c = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8')) as PublicCase;
    const labelled = c.expected?.decisions && DECISION_KEYS.every((k) => STATUSES.includes(c.expected.decisions[k]));
    if (c.source !== 'public-post' || !c.sourceUrl || !c.text?.trim() || !labelled) {
      console.warn(`Skipped ${file} (needs source "public-post", sourceUrl, text and all 8 labels)`);
      continue;
    }
    cases.push(c);
  }
  return cases;
}

type ReviewJson = {
  decisions: Record<DecisionKey, Status>;
  requirements: Requirement[];
  questions?: { decision?: string; text: string; priority?: number }[];
  trace: { mode: 'HYBRID' | 'RULES_ONLY'; durationMs?: number };
};

function toResult(c: PublicCase, json: ReviewJson, ms: number): CaseResult {
  const shown = json.requirements.filter(
    (r) => (r.status === 'CONFIRMED' || r.status === 'UNCLEAR') && r.decisionKey !== 'other' && !r.referenceOnly,
  );
  return {
    id: c.id,
    mode: json.trace.mode === 'HYBRID' ? 'ai' : 'rules',
    ms,
    decisions: json.decisions,
    found: shown.slice(0, 12).map((r) => ({
      decision: r.decisionKey as DecisionKey,
      status: r.status as 'CONFIRMED' | 'UNCLEAR',
      text: r.statement,
      quote: r.evidence[0]?.quote ?? '',
      quoteInPost: r.evidence.some((e) => quoteFound(c.text, e.quote)),
    })),
    confirmedCount: json.requirements.filter((r) => r.status === 'CONFIRMED').length,
    confirmedQuoted: json.requirements.filter(
      (r) => r.status === 'CONFIRMED' && r.evidence.some((e) => quoteFound(c.text, e.quote)),
    ).length,
    topQuestions: (json.questions ?? []).slice(0, 3).map((q) => q.text),
  };
}

async function main() {
  const fromArg = process.argv.find((a) => a.startsWith('--from='));
  const cases = loadCases(path.resolve(process.cwd(), 'fixtures/public'));
  if (cases.length === 0) {
    console.log('No labelled public posts in fixtures/public/. Nothing to score.');
    return;
  }

  const results: CaseResult[] = [];
  let mode: RunMode;
  if (fromArg) {
    const saved = JSON.parse(fs.readFileSync(fromArg.slice('--from='.length), 'utf-8')) as Record<
      string,
      { ms: number; json: ReviewJson }
    >;
    for (const c of cases) {
      const s = saved[c.id];
      if (!s) {
        console.warn(`No saved live response for ${c.id}`);
        continue;
      }
      results.push(toResult(c, s.json, s.ms));
    }
    mode = results.every((r) => r.mode === 'ai') ? 'ai' : 'mixed';
  } else {
    for (const c of cases) {
      const started = Date.now();
      const res = await handleReviewPost({ request: c.text });
      if (res.status !== 200) {
        console.warn(`${c.id}: error ${res.status}`);
        continue;
      }
      results.push(toResult(c, res.json as ReviewJson, Date.now() - started));
    }
    mode = results.every((r) => r.mode === 'rules') ? 'rules' : 'mixed';
  }

  const summary = scoreRun(cases, results);
  const outDir = path.resolve(process.cwd(), 'lib/tested');
  fs.mkdirSync(outDir, { recursive: true });
  const fileMode = mode === 'rules' ? 'rules' : 'ai';
  fs.writeFileSync(
    path.join(outDir, 'posts.json'),
    JSON.stringify(
      cases.map(({ id, sourceSite, sourceUrl, title, posted, collectedOn, anonymised, language, text, expected }) => ({
        id, sourceSite, sourceUrl, title, posted, collectedOn, anonymised, language, text, expected,
      })),
      null,
      2,
    ) + '\n',
  );
  fs.writeFileSync(
    path.join(outDir, `results-${fileMode}.json`),
    JSON.stringify({ runOn: new Date().toISOString().slice(0, 10), mode, summary, results }, null, 2) + '\n',
  );

  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const lines = [
    `## ${fileMode === 'ai' ? 'AI + rules (live site)' : 'Rules only'}: ${summary.posts} public posts`,
    '',
    '| Measure | Result |',
    '| --- | --- |',
    `| 8-decision labels matching the hand marks | ${pct(summary.exactRate)} (${summary.exact}/${summary.total}) |`,
    `| Open points caught (hand mark Unclear or Missing, app did not say Confirmed) | ${pct(summary.gapCatchRate)} (${summary.gapsCaught}/${summary.gaps}) |`,
    `| Confirmed points backed by a real quote from the post | ${pct(summary.quotedRate)} (${summary.quoted}/${summary.confirmedItems}) |`,
    `| Wrong "Confirmed" (hand mark said open) | ${summary.falseConfirmed} |`,
    `| Too careful (hand mark Confirmed, app said open) | ${summary.overCautious} |`,
    `| Median time per post | ${summary.medianMs} ms |`,
    '',
    '| Decision | Match |',
    '| --- | --- |',
    ...DECISION_KEYS.map((k) => `| ${k} | ${pct(summary.byDecision[k].rate)} (${summary.byDecision[k].exact}/${summary.byDecision[k].total}) |`),
    '',
  ];
  console.log(lines.join('\n'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
