import { describe, expect, it } from 'vitest';
import { analyzeAcceptanceCriteria } from '@/lib/acceptance';
import { createProposalSnapshot, fromMinorUnits, toMinorUnits } from '@/lib/collab/proposal-lifecycle';
import { computeProposalIntegrityHash, verifyProposalIntegrityHash } from '@/lib/collab/tokens';
import { discoverRequirementDependencies } from '@/lib/dependencies';
import { analyzeTechnicalFeasibility } from '@/lib/feasibility';
import { buildVerifiedRequirementsReview } from '@/lib/merge';
import { createAnalysisTrace } from '@/lib/trace';
import { createWorkspaceFromInitialReview } from '@/lib/workspace';

function buildWs(text: string) {
  const out = buildVerifiedRequirementsReview(text, null, 'rules-only', [], 'msg-1');
  const trace = createAnalysisTrace({
    mode: 'RULES_ONLY',
    startedAtMs: Date.now() - 2,
    candidateCount: 0,
    evidenceMatchedCount: 0,
    unsupportedCount: 0,
    downgradedCount: 0,
    rulesMatchedCount: out.rulesMatchedCount,
    conflictCount: out.tensions.length,
    stages: [],
  });
  return createWorkspaceFromInitialReview({ requestText: text, requirements: out.requirements, trace });
}

describe('Round 3 Intelligence Modules', () => {
  it('discovers dependencies for active features and suppresses excluded/deferred ones', () => {
    const ws = buildWs(
      'Need a booking system with Razorpay payment gateway. No login system needed. Admin dashboard later in phase 2.',
    );
    const deps = discoverRequirementDependencies(ws.requirements, ws.decisions);

    const paymentDep = deps.find((d) => d.ruleId === 'dep-online-payments');
    expect(paymentDep).toBeDefined();
    expect(paymentDep?.suppressedReason).toBeUndefined();
    expect(paymentDep?.suggestedQuestions.length).toBeGreaterThan(0);

    const authDep = deps.find((d) => d.ruleId === 'dep-authentication');
    expect(authDep?.suppressedReason).toMatch(/excluded/i);

    const adminDep = deps.find((d) => d.ruleId === 'dep-admin-dashboard');
    expect(adminDep?.suppressedReason).toMatch(/later phase/i);
  });

  it('keeps subjective quality words distinct from confirmed acceptance criteria', () => {
    const ws = buildWs('Need a modern, fast website with 4 pages and a contact form.');
    expect(ws.decisions.done_criteria).toBe('MISSING');

    const criteria = analyzeAcceptanceCriteria(ws.requirements, ws.vague);
    expect(criteria.some((c) => c.kind === 'NON_FUNCTIONAL' || c.kind === 'SUBJECTIVE_PREFERENCE')).toBe(true);
    expect(criteria.some((c) => c.kind === 'PROPOSED_TEST' && c.adopted === false)).toBe(true);
  });

  it('surfaces categorized technical feasibility warnings with evidence', () => {
    const ws = buildWs(
      'Build a static website with no backend, admin dashboard, and Razorpay payment gateway. No login needed. Launch on 20 December. Budget max ₹15,000.',
    );
    const warnings = analyzeTechnicalFeasibility({
      requirements: ws.requirements,
      decisions: ws.decisions,
      conflicts: ws.conflicts,
      fullText: ws.messages[0]!.text,
    });

    expect(warnings.some((w) => w.category === 'ARCHITECTURAL_DEPENDENCY')).toBe(true);
    expect(warnings.some((w) => w.category === 'SECURITY_CONCERN')).toBe(true);
    expect(warnings.some((w) => w.category === 'FEASIBILITY_CONCERN')).toBe(true);
  });

  it('computes exact minor units and deterministic SHA-256 proposal integrity hashes', () => {
    expect(toMinorUnits(14999.99)).toBe(1499999);
    expect(fromMinorUnits(1499999)).toBe(14999.99);

    const ws = buildWs('Need a 5-page bakery site with WhatsApp ordering. Budget ₹15,000.');
    const snap = createProposalSnapshot({
      projectId: 'proj_test',
      revisionId: 'rev-1',
      version: 1,
      workspace: ws,
      issueImmediately: true,
    });

    expect(verifyProposalIntegrityHash(snap)).toBe(true);
    const tampered = { ...snap, totalMinorUnits: snap.totalMinorUnits + 100 };
    expect(verifyProposalIntegrityHash(tampered)).toBe(false);
    expect(computeProposalIntegrityHash(snap)).toBe(snap.integrityHash);
  });
});
