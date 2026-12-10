/**
 * Scores BriefReady on REAL, anonymised client messages in fixtures/real/*.json.
 * It never creates messages or results by itself. With no files it says so and stops.
 *
 * Run: npm run eval:real            (uses Gemini if GEMINI_API_KEY is set, else rules only)
 *      AI_DISABLED=true npm run eval:real   (rules only)
 * Writes: docs/REAL_WORLD_RESULTS.md (counts only, no message text).
 */
import fs from 'node:fs';
import path from 'node:path';
import { handleReviewPost } from '../lib/review-service';
import { DECISION_KEYS } from '../lib/schema';
import type { DecisionKey, Requirement, Status } from '../lib/types';
import { quoteFound } from '../lib/verify/quote';

type RealCase = {
  id: string;
  source: 'real';
  consent: boolean;
  language?: string;
  channel?: string;
  text: string;
  expected: { decisions: Record<DecisionKey, Status>; notes?: string };
};

const STATUSES: Status[] = ['CONFIRMED', 'UNCLEAR', 'MISSING'];

function loadCases(dir: string): { cases: RealCase[]; skipped: string[] } {
  if (!fs.existsSync(dir)) return { cases: [], skipped: [] };
  const cases: RealCase[] = [];
  const skipped: string[] = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const c = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8')) as RealCase;
    const labelled = c.expected?.decisions && DECISION_KEYS.every((k) => STATUSES.includes(c.expected.decisions[k]));
    if (c.source !== 'real' || c.consent !== true || !c.text?.trim() || !labelled) {
      skipped.push(`${file} (needs source "real", consent true, text and all 8 labels)`);
      continue;
    }
    cases.push(c);
  }
  return { cases, skipped };
}

function pct(a: number, b: number): string {
  return b === 0 ? 'n/a' : `${((a / b) * 100).toFixed(1)}% (${a}/${b})`;
}

async function main() {
  const dir = path.resolve(process.cwd(), 'fixtures/real');
  const { cases, skipped } = loadCases(dir);
  for (const s of skipped) console.warn(`Skipped ${s}`);
  if (cases.length === 0) {
    console.log('No labelled real messages yet in fixtures/real/. Nothing to score. See docs/REAL_WORLD_TESTING.md.');
    return;
  }

  let exact = 0;
  let total = 0;
  let confirmedTotal = 0;
  let confirmedQuoted = 0;
  let falseConfirmed = 0; // app said CONFIRMED, person said not
  let missedGaps = 0; // person said UNCLEAR/MISSING, app said CONFIRMED
  let gapsTotal = 0;
  let aiRuns = 0;
  const latencies: number[] = [];
  const confusion: Record<Status, Record<Status, number>> = {
    CONFIRMED: { CONFIRMED: 0, UNCLEAR: 0, MISSING: 0 },
    UNCLEAR: { CONFIRMED: 0, UNCLEAR: 0, MISSING: 0 },
    MISSING: { CONFIRMED: 0, UNCLEAR: 0, MISSING: 0 },
  };
  const perCase: string[] = [];
  const byLanguage: Record<string, { exact: number; total: number }> = {};

  for (const c of cases) {
    const started = Date.now();
    const res = await handleReviewPost({ request: c.text });
    latencies.push(Date.now() - started);
    if (res.status !== 200) {
      perCase.push(`| ${c.id} | error ${res.status} | | |`);
      continue;
    }
    const json = res.json as { decisions: Record<DecisionKey, Status>; requirements: Requirement[]; trace: { mode: string } };
    if (json.trace.mode === 'HYBRID') aiRuns += 1;

    let caseExact = 0;
    for (const k of DECISION_KEYS) {
      const want = c.expected.decisions[k];
      const got = json.decisions[k];
      confusion[want][got] += 1;
      total += 1;
      if (want === got) {
        exact += 1;
        caseExact += 1;
      }
      if (want !== 'CONFIRMED') {
        gapsTotal += 1;
        if (got === 'CONFIRMED') missedGaps += 1;
      }
      if (got === 'CONFIRMED' && want !== 'CONFIRMED') falseConfirmed += 1;
    }
    for (const r of json.requirements.filter((x) => x.status === 'CONFIRMED')) {
      confirmedTotal += 1;
      if (r.evidence.some((e) => quoteFound(c.text, e.quote))) confirmedQuoted += 1;
    }
    const lang = c.language ?? 'unknown';
    byLanguage[lang] ??= { exact: 0, total: 0 };
    byLanguage[lang].exact += caseExact;
    byLanguage[lang].total += DECISION_KEYS.length;
    perCase.push(`| ${c.id} | ${lang} | ${caseExact}/8 | ${json.trace.mode === 'HYBRID' ? 'AI + rules' : 'Rules only'} |`);
  }

  latencies.sort((a, b) => a - b);
  const median = latencies[Math.floor(latencies.length / 2)] ?? 0;

  const lines = [
    '# Real-world test results',
    '',
    `Run on ${new Date().toISOString().slice(0, 10)} over **${cases.length} real, anonymised client messages** in \`fixtures/real/\`.`,
    'Labels were written by a person before running the app. Message text is not copied here.',
    '',
    '| Measure | Result |',
    '| --- | --- |',
    `| Decisions labelled exactly right | ${pct(exact, total)} |`,
    `| Confirmed items backed by a real quote | ${pct(confirmedQuoted, confirmedTotal)} |`,
    `| Gaps wrongly shown as Confirmed (lower is better) | ${pct(missedGaps, gapsTotal)} |`,
    `| Wrong "Confirmed" labels | ${falseConfirmed} |`,
    `| Runs that used AI + rules | ${aiRuns}/${cases.length} |`,
    `| Median time per message | ${median} ms |`,
    '',
    '## By language',
    '',
    '| Language | Exact |',
    '| --- | --- |',
    ...Object.entries(byLanguage).map(([l, v]) => `| ${l} | ${pct(v.exact, v.total)} |`),
    '',
    '## Person said (rows) vs app said (columns)',
    '',
    '| | Confirmed | Unclear | Missing |',
    '| --- | --- | --- | --- |',
    ...STATUSES.map((s) => `| ${s} | ${confusion[s].CONFIRMED} | ${confusion[s].UNCLEAR} | ${confusion[s].MISSING} |`),
    '',
    '## Per message',
    '',
    '| Id | Language | Exact | Mode |',
    '| --- | --- | --- | --- |',
    ...perCase,
    '',
  ];
  const out = path.resolve(process.cwd(), 'docs/REAL_WORLD_RESULTS.md');
  fs.writeFileSync(out, lines.join('\n'));
  console.log(lines.join('\n'));
  console.log(`Saved ${path.relative(process.cwd(), out)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
