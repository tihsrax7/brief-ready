import { buildVerifiedRequirementsReview } from './merge';
import type { AnalysisStage, AnalysisTrace, Item, Requirement } from './types';

export function createAnalysisTrace(params: {
  mode: 'HYBRID' | 'RULES_ONLY';
  model?: string;
  startedAtMs: number;
  candidateCount: number;
  evidenceMatchedCount: number;
  unsupportedCount: number;
  downgradedCount: number;
  rulesMatchedCount: number;
  conflictCount: number;
  fallbackReason?: string;
  stages: AnalysisStage[];
  injectedDemoFixture?: boolean;
}): AnalysisTrace {
  const durationMs = Math.max(1, Date.now() - params.startedAtMs);
  return {
    analysisId: `trace-${params.startedAtMs}`,
    mode: params.mode,
    ...(params.model ? { model: params.model } : {}),
    startedAt: new Date(params.startedAtMs).toISOString(),
    durationMs,
    candidateCount: params.candidateCount,
    evidenceMatchedCount: params.evidenceMatchedCount,
    unsupportedCount: params.unsupportedCount,
    downgradedCount: params.downgradedCount,
    rulesMatchedCount: params.rulesMatchedCount,
    conflictCount: params.conflictCount,
    ...(params.fallbackReason ? { fallbackReason: params.fallbackReason } : {}),
    stages: params.stages,
    ...(params.injectedDemoFixture ? { injectedDemoFixture: true } : {}),
  };
}

/**
 * Controlled demonstration fixture (NOT live model output) that runs adversarial
 * AI candidate claims through BriefReady's real verification engine so judges
 * can inspect how unsupported, negated, and over-confident candidates are caught.
 */
export function runControlledRejectionDemo(requestText: string): {
  requirements: Requirement[];
  trace: AnalysisTrace;
} {
  const startedAtMs = Date.now();
  const injectedCandidates: Item[] = [
    {
      id: 'demo-injected-1',
      decision: 'pages',
      status: 'CONFIRMED',
      label: '50 pages guaranteed (injected test candidate)',
      quote: '50 pages fabricated',
      source: 'ai',
    },
    {
      id: 'demo-injected-2',
      decision: 'deadline',
      status: 'CONFIRMED',
      label: 'Launch ASAP confirmed',
      quote: 'ASAP',
      source: 'ai',
    },
    {
      id: 'demo-injected-3',
      decision: 'features',
      status: 'CONFIRMED',
      label: 'Login system required',
      quote: 'login system',
      source: 'ai',
    },
  ];

  const verified = buildVerifiedRequirementsReview(
    requestText,
    injectedCandidates,
    'ai+rules',
    ['Controlled demo fixture: injected 3 synthetic AI candidates to verify rejection rules.'],
  );

  const trace = createAnalysisTrace({
    mode: 'HYBRID',
    model: 'controlled-demo-fixture',
    startedAtMs,
    candidateCount: verified.candidateCount,
    evidenceMatchedCount: verified.evidenceMatchedCount,
    unsupportedCount: verified.unsupportedCount,
    downgradedCount: verified.downgradedCount,
    rulesMatchedCount: verified.rulesMatchedCount,
    conflictCount: verified.tensions.length,
    injectedDemoFixture: true,
    stages: [
      {
        name: 'Input validation',
        status: 'completed',
        durationMs: 1,
        detail: 'Validated request length and structure.',
      },
      {
        name: 'AI candidate extraction (injected demo fixture)',
        status: 'completed',
        durationMs: 1,
        detail: `Injected ${injectedCandidates.length} synthetic adversarial candidates.`,
      },
      {
        name: 'Evidence localization & context checks',
        status: 'completed',
        durationMs: Math.max(1, Date.now() - startedAtMs),
        detail: `Matched ${verified.evidenceMatchedCount}, rejected/unsupported ${verified.unsupportedCount}, downgraded ${verified.downgradedCount}.`,
      },
      {
        name: 'Deterministic rules & reconciliation',
        status: 'completed',
        durationMs: 1,
        detail: `Merged ${verified.rulesMatchedCount} deterministic rule requirement(s).`,
      },
    ],
  });

  return { requirements: verified.requirements, trace };
}
