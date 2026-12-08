import fs from 'node:fs';
import path from 'node:path';
import { extractItems, isAiDisabled } from '../lib/ai/extract';
import { detectConflicts } from '../lib/conflicts';
import { buildReview, buildVerifiedRequirementsReview } from '../lib/merge';
import { detectRequirements } from '../lib/rules/decisions';
import { DECISION_KEYS } from '../lib/schema';
import type { DecisionKey, Item, Review, Status } from '../lib/types';
import { createWorkspaceFromInitialReview, applyClientReplyToWorkspace } from '../lib/workspace';
import { createAnalysisTrace } from '../lib/trace';
import { quoteFound } from '../lib/verify/quote';

type Fixture = {
  id: string;
  source: 'real' | 'self-written';
  text: string;
  expected: {
    decisions: Record<DecisionKey, Status>;
  };
};

type BenchmarkCase = {
  id: string;
  category: string;
  text: string;
  expectedConfirmedKeys: string[];
  expectedExcludedKeys: string[];
  expectedUnclearKeys: string[];
  expectedMissingDecisions: DecisionKey[];
  rawAiHallucinatedCandidate: {
    id: string;
    decision: DecisionKey;
    status: 'CONFIRMED' | 'UNCLEAR';
    label: string;
    quote: string;
  };
};

type EvalStats = {
  confirmedTotal: number;
  confirmedVerified: number;
  aiQuoteDowngrades: number;
  expectedMissing: number;
  recalledMissing: number;
  totalDecisions: number;
  exactMatches: number;
  vagueFixturesWithHits: number;
  vagueFixturesExpected: number;
  missingFixturesWithHits: number;
  missingFixturesExpected: number;
  latenciesMs: number[];
};

function loadFixtures(): Fixture[] {
  const dir = path.resolve(process.cwd(), 'fixtures/requests');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8')) as Fixture);
}

function loadBenchmarkCases(): BenchmarkCase[] {
  const filePath = path.resolve(process.cwd(), 'fixtures/benchmark/cases.json');
  if (!fs.existsSync(filePath)) return [];
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as { cases: BenchmarkCase[] };
  return raw.cases;
}

function emptyStats(): EvalStats {
  return {
    confirmedTotal: 0,
    confirmedVerified: 0,
    aiQuoteDowngrades: 0,
    expectedMissing: 0,
    recalledMissing: 0,
    totalDecisions: 0,
    exactMatches: 0,
    vagueFixturesWithHits: 0,
    vagueFixturesExpected: 0,
    missingFixturesWithHits: 0,
    missingFixturesExpected: 0,
    latenciesMs: [],
  };
}

function recordFixtureMetrics(stats: EvalStats, fixture: Fixture, review: Review, latencyMs: number) {
  stats.latenciesMs.push(latencyMs);

  for (const item of review.items) {
    if (item.status === 'CONFIRMED') {
      stats.confirmedTotal += 1;
      if (quoteFound(fixture.text, item.quote)) {
        stats.confirmedVerified += 1;
      }
    }
    if (item.source === 'ai' && item.note?.includes('Quote not found')) {
      stats.aiQuoteDowngrades += 1;
    }
  }

  let hasExpectedMissing = false;
  let hasFlaggedMissing = false;

  for (const key of DECISION_KEYS) {
    const expected = fixture.expected.decisions[key];
    const actual = review.decisions[key];
    stats.totalDecisions += 1;

    if (actual === expected) {
      stats.exactMatches += 1;
    }
    if (expected === 'MISSING') {
      hasExpectedMissing = true;
      stats.expectedMissing += 1;
      if (actual === 'MISSING') {
        stats.recalledMissing += 1;
      }
    }
    if (actual === 'MISSING') {
      hasFlaggedMissing = true;
    }
  }

  if (hasExpectedMissing) {
    stats.missingFixturesExpected += 1;
    if (hasFlaggedMissing) {
      stats.missingFixturesWithHits += 1;
    }
  }

  const hasVagueWordInText =
    /\b(modern|simple|clean|asap|quickly|soon|nice|user-friendly|flexible|professional|beautiful|minimal|a few|some|etc|whenever|jaldi)\b/i.test(
      fixture.text,
    );
  if (hasVagueWordInText) {
    stats.vagueFixturesExpected += 1;
    if (review.vague.length > 0) {
      stats.vagueFixturesWithHits += 1;
    }
  }
}

function pct(num: number, den: number): string {
  if (den === 0) return 'N/A';
  return `${((num / den) * 100).toFixed(1)}%`;
}

function percentile(values: number[], p: number): string {
  if (values.length === 0) return 'N/A';
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return `${sorted[idx]!.toFixed(2)} ms`;
}

async function main() {
  const fixtures = loadFixtures();
  const benchmarkCases = loadBenchmarkCases();
  const hasApiKey = Boolean(process.env.ANTHROPIC_API_KEY?.trim()) && !isAiDisabled();

  const rulesStats = emptyStats();
  const aiStats = emptyStats();
  const rows: string[] = [];

  for (const fixture of fixtures) {
    const t0 = performance.now();
    const rulesReview = buildReview(fixture.text, null, 'rules-only');
    const t1 = performance.now();
    recordFixtureMetrics(rulesStats, fixture, rulesReview, t1 - t0);

    const rulesMatches = DECISION_KEYS.filter(
      (k) => rulesReview.decisions[k] === fixture.expected.decisions[k],
    ).length;

    let aiCell = 'skipped (no API key)';
    if (hasApiKey) {
      const a0 = performance.now();
      const aiItems = await extractItems(fixture.text);
      const aiReview = buildReview(
        fixture.text,
        aiItems,
        aiItems === null ? 'rules-only' : 'ai+rules',
      );
      const a1 = performance.now();
      recordFixtureMetrics(aiStats, fixture, aiReview, a1 - a0);
      const aiMatches = DECISION_KEYS.filter(
        (k) => aiReview.decisions[k] === fixture.expected.decisions[k],
      ).length;
      aiCell = `${aiReview.clarity.confirmed}/8 (${aiMatches}/8 match, ${aiReview.mode})`;
    }

    rows.push(
      `| ${fixture.id} | ${fixture.source} | ${rulesReview.clarity.confirmed}/8 | ${rulesMatches}/8 | ${rulesReview.vague.length} | ${aiCell} |`,
    );
  }

  // Phase 14 Adversarial & Semantic Benchmark (Mode A Raw vs Mode B Rules vs Mode C Verified Hybrid)
  let rawUnsupportedConfirmed = 0;
  let rawTotalConfirmed = 0;
  let hybridUnsupportedConfirmed = 0;
  let hybridTotalConfirmed = 0;
  let hybridDowngradedOrCorrected = 0;
  let negationExpected = 0;
  let negationCorrect = 0;
  let validEvidenceSpans = 0;
  let totalEvidenceSpans = 0;

  const benchRows: string[] = [];

  for (const bc of benchmarkCases) {
    const rawCand: Item = {
      ...bc.rawAiHallucinatedCandidate,
      source: 'ai',
    };
    if (rawCand.status === 'CONFIRMED') {
      rawTotalConfirmed += 1;
      rawUnsupportedConfirmed += 1;
    }

    const modeB = buildVerifiedRequirementsReview(bc.text, null, 'rules-only');
    const modeC = buildVerifiedRequirementsReview(bc.text, [rawCand], 'ai+rules');

    const caught = modeC.downgradedCount > 0 || modeC.unsupportedCount > 0 ||
      modeC.requirements.some((r) => r.verification.reasons.includes('CONTEXT_MISMATCH'));
    if (caught) hybridDowngradedOrCorrected += 1;

    for (const req of modeC.requirements) {
      for (const sp of req.evidence) {
        totalEvidenceSpans += 1;
        if (bc.text.slice(sp.start, sp.end) === sp.quote) {
          validEvidenceSpans += 1;
        }
      }
      if (req.status === 'CONFIRMED' && req.intent === 'INCLUDE') {
        hybridTotalConfirmed += 1;
        const expected =
          bc.expectedConfirmedKeys.includes(req.normalizedKey) ||
          req.normalizedKey === 'project.purpose';
        if (!expected) {
          hybridUnsupportedConfirmed += 1;
        }
      }
    }

    for (const exclKey of bc.expectedExcludedKeys) {
      negationExpected += 1;
      const matchedExcl = modeB.requirements.find(
        (r) => r.normalizedKey === exclKey && r.intent === 'EXCLUDE',
      );
      if (matchedExcl) negationCorrect += 1;
    }

    benchRows.push(
      `| ${bc.id} | ${bc.category} | Unchecked candidate: ${rawCand.status} | Verified Hybrid caught: ${caught ? 'YES' : 'NO'} |`,
    );
  }

  // Conflict precision & recall check across 4 explicit conflict/compatible pairs
  const conflictTests = [
    {
      a: 'Add a menu page.',
      b: 'Also add a contact page.',
      expectConflict: false,
    },
    {
      a: 'Budget is ₹15,000.',
      b: 'Maximum budget is ₹10,000.',
      expectConflict: true,
    },
    {
      a: 'We need four pages.',
      b: 'Actually, make it six pages.',
      expectConflict: true,
    },
    {
      a: 'Need online payments.',
      b: 'We do not need online payments.',
      expectConflict: true,
    },
  ];
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const ct of conflictTests) {
    const rA = detectRequirements(ct.a, 'msg-1').filter((r) => r.status !== 'MISSING');
    const rB = detectRequirements(ct.b, 'msg-2').filter((r) => r.status !== 'MISSING');
    const found = detectConflicts(rA, rB).length > 0;
    if (found && ct.expectConflict) tp += 1;
    if (found && !ct.expectConflict) fp += 1;
    if (!found && ct.expectConflict) fn += 1;
  }

  // Multi-reply resolution evaluation
  const replyCases = [
    {
      id: 'reply-1-bakery',
      request:
        "Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes. Can you get it done ASAP? Budget is flexible. We'll send photos later. We don't need a login system.",
      reply:
        'We need four pages: Home, Menu, About and Contact. Customers should order through WhatsApp. Maximum budget is ₹15,000. We will provide all photos and text.',
      expectedResolved: ['pages', 'features', 'content_owner', 'budget'] as DecisionKey[],
    },
    {
      id: 'reply-2-still-vague',
      request: 'Need a website for our dental clinic. ASAP please.',
      reply: 'Launch next week, budget is flexible.',
      expectedResolved: [] as DecisionKey[],
    },
    {
      id: 'reply-4-content-done',
      request: 'Need a landing page for our workshop.',
      reply: 'We will provide all copy and photos. Works on mobile once we approve.',
      expectedResolved: ['content_owner', 'done_criteria'] as DecisionKey[],
    },
    {
      id: 'reply-5-hosting',
      request: 'Need an event page for our music night.',
      reply: 'Hosted on Netlify. Budget is $800.',
      expectedResolved: ['hosting_domain', 'budget'] as DecisionKey[],
    },
  ];

  let expectedOpenResolved = 0;
  let actualOpenResolved = 0;
  const replyRows: string[] = [];

  for (const rc of replyCases) {
    const initOut = buildVerifiedRequirementsReview(rc.request, null, 'rules-only', [], 'msg-1');
    const ws0 = createWorkspaceFromInitialReview({
      requestText: rc.request,
      requirements: initOut.requirements,
      trace: createAnalysisTrace({
        mode: 'RULES_ONLY',
        startedAtMs: Date.now(),
        candidateCount: 0,
        evidenceMatchedCount: 0,
        unsupportedCount: 0,
        downgradedCount: 0,
        rulesMatchedCount: initOut.rulesMatchedCount,
        conflictCount: 0,
        stages: [],
      }),
    });
    const repOut = buildVerifiedRequirementsReview(rc.reply, null, 'rules-only', [], 'msg-2');
    const ws1 = applyClientReplyToWorkspace({
      state: ws0,
      replyText: rc.reply,
      replyRequirements: repOut.requirements,
      replyTrace: createAnalysisTrace({
        mode: 'RULES_ONLY',
        startedAtMs: Date.now(),
        candidateCount: 0,
        evidenceMatchedCount: 0,
        unsupportedCount: 0,
        downgradedCount: 0,
        rulesMatchedCount: repOut.rulesMatchedCount,
        conflictCount: 0,
        stages: [],
      }),
      replyMessageId: 'msg-2',
    });

    expectedOpenResolved += rc.expectedResolved.length;
    const matched = rc.expectedResolved.filter((k) => ws1.decisions[k] === 'CONFIRMED');
    actualOpenResolved += matched.length;
    replyRows.push(
      `| ${rc.id} | ${matched.length}/${rc.expectedResolved.length} | ${ws0.readiness.clarityScore.confirmed}/8 -> ${ws1.readiness.clarityScore.confirmed}/8 | ${ws0.readiness.state} -> ${ws1.readiness.state} |`,
    );
  }

  const lines: string[] = [
    '# BriefReady Evaluation Results',
    '',
    `Run date: ${new Date().toISOString()}`,
    `Dataset composition: ${fixtures.length} self-written core fixtures, ${benchmarkCases.length} synthetic adversarial/semantic cases, 0 real anonymized cases (awaiting independent collection).`,
    '',
    '## Summary Metrics — Mode B (Rules-Only) on 16 Core Fixtures',
    '',
    `| Metric | Result | Target |`,
    `| --- | --- | --- |`,
    `| CONFIRMED items with verified quote | ${pct(rulesStats.confirmedVerified, rulesStats.confirmedTotal)} (${rulesStats.confirmedVerified}/${rulesStats.confirmedTotal}) | 100% |`,
    `| Missing-decision recall | ${pct(rulesStats.recalledMissing, rulesStats.expectedMissing)} (${rulesStats.recalledMissing}/${rulesStats.expectedMissing}) | >= 80% |`,
    `| Exact-match accuracy vs hand labels | ${pct(rulesStats.exactMatches, rulesStats.totalDecisions)} (${rulesStats.exactMatches}/${rulesStats.totalDecisions}) | reported |`,
    `| Vague words flagged (rules-only) | ${rulesStats.vagueFixturesWithHits}/${rulesStats.vagueFixturesExpected} fixtures | 100% |`,
    `| Missing decisions flagged (rules-only) | ${rulesStats.missingFixturesWithHits}/${rulesStats.missingFixturesExpected} fixtures | 100% |`,
    `| Median / P95 rules-only latency | ${percentile(rulesStats.latenciesMs, 0.5)} / ${percentile(rulesStats.latenciesMs, 0.95)} | low latency |`,
    '',
    '## Mode A (Unchecked AI Candidates) vs Mode C (BriefReady Evidence Firewall) — 10 Synthetic Cases',
    '',
    '> [!NOTE]',
    '> Mode A simulates unchecked AI candidate claims (negation reversal, fabricated quotes, currency assumptions, tentative/conditional over-confirmation). Live Anthropic API runs remain skipped when `ANTHROPIC_API_KEY` is unset.',
    '',
    `| Metric | Mode A (Unchecked Candidate) | Mode C (BriefReady Verified) |`,
    `| --- | --- | --- |`,
    `| Unsupported confirmed assertion rate | ${pct(rawUnsupportedConfirmed, rawTotalConfirmed)} (${rawUnsupportedConfirmed}/${rawTotalConfirmed}) | ${pct(hybridUnsupportedConfirmed, hybridTotalConfirmed)} (${hybridUnsupportedConfirmed}/${hybridTotalConfirmed}) |`,
    `| Adversarial candidates caught / downgraded | 0/${benchmarkCases.length} | ${hybridDowngradedOrCorrected}/${benchmarkCases.length} (${pct(hybridDowngradedOrCorrected, benchmarkCases.length)}) |`,
    `| Evidence span offset validity | N/A | ${pct(validEvidenceSpans, totalEvidenceSpans)} (${validEvidenceSpans}/${totalEvidenceSpans}) |`,
    `| Negation accuracy (rules + context) | 0/${negationExpected} | ${negationCorrect}/${negationExpected} (${pct(negationCorrect, negationExpected)}) |`,
    `| Conflict precision / recall (4 pairs) | N/A | Precision ${pct(tp, tp + fp)} (${tp}/${tp + fp}) · Recall ${pct(tp, tp + fn)} (${tp}/${tp + fn}) |`,
    '',
    '## Summary Metrics — Live AI + Rules Mode',
    '',
    hasApiKey
      ? [
          `| Metric | Result | Target |`,
          `| --- | --- | --- |`,
          `| CONFIRMED items with verified quote | ${pct(aiStats.confirmedVerified, aiStats.confirmedTotal)} (${aiStats.confirmedVerified}/${aiStats.confirmedTotal}) | 100% |`,
          `| AI items caught & downgraded by quote checker | ${aiStats.aiQuoteDowngrades} | tracked |`,
          `| Missing-decision recall | ${pct(aiStats.recalledMissing, aiStats.expectedMissing)} (${aiStats.recalledMissing}/${aiStats.expectedMissing}) | >= 80% |`,
          `| Exact-match accuracy vs hand labels | ${pct(aiStats.exactMatches, aiStats.totalDecisions)} (${aiStats.exactMatches}/${aiStats.totalDecisions}) | reported |`,
          `| Median / P95 live AI latency | ${percentile(aiStats.latenciesMs, 0.5)} / ${percentile(aiStats.latenciesMs, 0.95)} | tracked |`,
        ].join('\n')
      : '> [!NOTE]\n> Live AI mode (`ai+rules`) was **SKIPPED** during this run because `ANTHROPIC_API_KEY` is not set in the environment. Set `ANTHROPIC_API_KEY` and re-run `npm run eval` to populate live AI metrics.',
    '',
    '## Versioned Client Reply Loop Evaluation (Rules-Only)',
    '',
    `Open fields resolved correctly: **${actualOpenResolved}/${expectedOpenResolved}** (${pct(actualOpenResolved, expectedOpenResolved)})`,
    '',
    '| Case | Open Fields Resolved | Clarity Change | Readiness Change |',
    '| --- | --- | --- | --- |',
    ...replyRows,
    '',
    '## Synthetic Adversarial Benchmark Cases',
    '',
    '| Benchmark ID | Category | Mode A Raw | Mode C BriefReady |',
    '| --- | --- | --- | --- |',
    ...benchRows,
    '',
    '## Per-Fixture Breakdown (16 Core Self-Written Fixtures)',
    '',
    '| Fixture ID | Source | Rules Clarity | Rules Exact Match | Vague Hits | AI + Rules |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ];

  const report = lines.join('\n');
  fs.writeFileSync(path.resolve(process.cwd(), 'eval-results.md'), report, 'utf-8');
  fs.mkdirSync(path.resolve(process.cwd(), 'docs'), { recursive: true });
  fs.writeFileSync(path.resolve(process.cwd(), 'docs/EVALUATION_RESULTS.md'), report, 'utf-8');
  console.log(report);
}

main().catch((err) => {
  console.error('Eval failed:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
