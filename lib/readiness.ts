import { DECISION_KEYS } from './schema';
import { detectSeriousRisks } from './rules/serious-risks';
import type {
  AmbiguityScenario,
  DecisionApplicability,
  DecisionKey,
  ReadinessBlocker,
  ReadinessReport,
  ReadinessState,
  Requirement,
  RequirementConflict,
  ScopeChangeNotice,
  ScopeRisk,
  Status,
} from './types';

/** Everyday names for the 8 points, used in the plain-language reasons below. */
const PLAIN_NAME: Record<DecisionKey, string> = {
  purpose: 'Goal',
  pages: 'Pages',
  features: 'Features',
  content_owner: 'Text and photos',
  deadline: 'Finish date',
  budget: 'Budget',
  hosting_domain: 'Website name and hosting',
  done_criteria: 'When it counts as done',
};

export function evaluateReadiness(params: {
  requirements: Requirement[];
  decisions: Record<DecisionKey, Status>;
  applicability: Record<DecisionKey, DecisionApplicability>;
  conflicts: RequirementConflict[];
  risks: ScopeRisk[];
  ambiguities: AmbiguityScenario[];
  scopeChanges: ScopeChangeNotice[];
  /** Client messages, checked for serious risks (adult content without checks, deceptive asks...). */
  messages?: Array<{ id: string; text: string }>;
}): ReadinessReport {
  const { requirements, decisions, applicability, conflicts, scopeChanges } = params;
  const seriousRisks = detectSeriousRisks(params.messages ?? []).filter(
    (r) => r.kind !== 'checks_switched_off',
  );

  const confirmedCount = DECISION_KEYS.filter((k) => decisions[k] === 'CONFIRMED').length;
  const applicableKeys = DECISION_KEYS.filter((k) => applicability[k] !== 'NOT_APPLICABLE');
  const applicableConfirmed = applicableKeys.filter((k) => decisions[k] === 'CONFIRMED').length;
  const unresolvedCount = applicableKeys.filter((k) => decisions[k] !== 'CONFIRMED').length;

  const blockers: ReadinessBlocker[] = [];

  // 1. Unresolved conflicts are CRITICAL blockers
  const openConflicts = conflicts.filter(
    (c) => !c.resolution || c.resolution.choice === 'MARK_UNRESOLVED',
  );
  for (const conflict of openConflicts) {
    blockers.push({
      id: `blocker-${conflict.id}`,
      title: `Two different answers about ${conflict.decisionKey.replace('_', ' ')}`,
      reason: conflict.explanation,
      ...(conflict.decisionKey !== 'other' ? { decisionKey: conflict.decisionKey } : {}),
      severity: 'CRITICAL',
    });
  }

  // 2. Pending post-baseline scope changes
  if (scopeChanges.length > 0) {
    const pendingPostBaseline = requirements.some(
      (r) => r.introducedAfterBaseline && r.status !== 'CONFIRMED',
    );
    if (pendingPostBaseline) {
      blockers.push({
        id: 'blocker-scope-creep',
        title: 'New work added after the plan was agreed',
        reason: `${scopeChanges.length} new ${scopeChanges.length === 1 ? 'item was' : 'items were'} added after the plan was agreed. This can change the price and date.`,
        decisionKey: 'features',
        severity: 'CRITICAL',
      });
    }
  }

  // 3. Purpose unresolved
  if (decisions.purpose !== 'CONFIRMED') {
    blockers.push({
      id: 'blocker-purpose',
      title: 'The main goal is not clear yet',
      reason: 'We do not know yet what the project is for.',
      decisionKey: 'purpose',
      severity: 'CRITICAL',
    });
  }

  // 4. Core ordering / payment ambiguity
  const unclearCoreFeature = requirements.find(
    (r) =>
      (r.normalizedKey === 'feature.ordering' || r.normalizedKey === 'feature.online_payments') &&
      r.status === 'UNCLEAR' &&
      r.intent !== 'EXCLUDE',
  );
  if (unclearCoreFeature) {
    blockers.push({
      id: 'blocker-core-feature',
      title: 'How ordering works is not clear yet',
      reason: `"${unclearCoreFeature.evidence[0]?.quote ?? unclearCoreFeature.statement}" can be built in very different ways.`,
      decisionKey: 'features',
      severity: 'CRITICAL',
    });
  }

  // 5. High-severity decision gaps (pages, deadline, budget, done_criteria)
  const highKeys: DecisionKey[] = ['pages', 'deadline', 'budget', 'done_criteria'];
  for (const k of highKeys) {
    if (applicability[k] !== 'NOT_APPLICABLE' && decisions[k] !== 'CONFIRMED') {
      blockers.push({
        id: `blocker-${k}`,
        title: `${PLAIN_NAME[k]} not clear yet`,
        reason:
          decisions[k] === 'MISSING'
            ? `The client said nothing about ${PLAIN_NAME[k].toLowerCase()}.`
            : `What the client said about ${PLAIN_NAME[k].toLowerCase()} is vague. Ask them.`,
        decisionKey: k,
        severity: 'HIGH',
      });
    }
  }

  // 0. Serious risks: never ready to quote while any is open.
  blockers.unshift(
    ...seriousRisks.map((risk) => ({
      id: `blocker-${risk.id}`,
      title: `Serious risk: ${risk.title}`,
      reason: risk.why,
      severity: 'CRITICAL' as const,
    })),
  );

  // Determine ReadinessState (distinct from ClarityScore!)
  const criticalCount = blockers.filter((b) => b.severity === 'CRITICAL').length;
  let state: ReadinessState;
  let explanation: string;
  const nextActions: string[] = [];

  if (seriousRisks.length > 0) {
    state = 'NOT_READY';
    explanation = `Not ready to quote: ${seriousRisks.length} serious ${seriousRisks.length === 1 ? 'risk needs' : 'risks need'} to be settled with the client first.`;
  } else if (
    openConflicts.length > 0 ||
    decisions.purpose !== 'CONFIRMED' ||
    criticalCount >= 2 ||
    applicableConfirmed < Math.ceil(applicableKeys.length * 0.4)
  ) {
    state = 'NOT_READY';
    explanation = `Not ready yet: ${unresolvedCount} ${unresolvedCount === 1 ? 'thing still needs' : 'things still need'} an answer from the client.`;
  } else if (blockers.length > 0 || unresolvedCount > 0) {
    state = 'NEEDS_CLARIFICATION';
    explanation = `${confirmedCount} of 8 points are clear. ${unresolvedCount} still ${unresolvedCount === 1 ? 'needs' : 'need'} an answer before you fix the plan.`;
  } else if (requirements.some((r) => r.userProposed)) {
    state = 'READY_FOR_REVIEW';
    explanation =
      'Every point has an answer, but some are your own guesses. Ask the client to confirm them.';
  } else {
    state = 'READY_FOR_APPROVAL';
    explanation =
      'Every point is clear, backed by the client’s own words. Ready to send to the client for a final yes.';
  }

  if (seriousRisks.length > 0) {
    nextActions.push('Settle the serious risks with the client before you quote. The client should get proper legal advice.');
  }
  if (openConflicts.length > 0) {
    nextActions.push('Ask the client which of their two answers is right.');
  }
  if (scopeChanges.length > 0) {
    nextActions.push('Ask if the new work is added now (new price and date) or later.');
  }
  if (unresolvedCount > 0) {
    nextActions.push('Send the questions to the client.');
  }
  if (nextActions.length === 0) {
    nextActions.push('Send the final plan to the client and get a written yes before you start.');
  }

  return {
    state,
    clarityScore: { confirmed: confirmedCount, total: 8 },
    applicableScore: { confirmed: applicableConfirmed, applicable: applicableKeys.length },
    unresolvedCount,
    blockers,
    explanation,
    nextActions,
  };
}
