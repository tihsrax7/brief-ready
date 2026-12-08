import { DECISION_KEYS } from './schema';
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

export function evaluateReadiness(params: {
  requirements: Requirement[];
  decisions: Record<DecisionKey, Status>;
  applicability: Record<DecisionKey, DecisionApplicability>;
  conflicts: RequirementConflict[];
  risks: ScopeRisk[];
  ambiguities: AmbiguityScenario[];
  scopeChanges: ScopeChangeNotice[];
}): ReadinessReport {
  const { requirements, decisions, applicability, conflicts, scopeChanges } = params;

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
      title: `Conflict on ${conflict.decisionKey.replace('_', ' ')}`,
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
        title: 'Post-baseline scope changes pending review',
        reason: `${scopeChanges.length} new requirement(s) added after setting the baseline affect budget and timeline.`,
        decisionKey: 'features',
        severity: 'CRITICAL',
      });
    }
  }

  // 3. Purpose unresolved
  if (decisions.purpose !== 'CONFIRMED') {
    blockers.push({
      id: 'blocker-purpose',
      title: 'Core project purpose unconfirmed',
      reason: 'The primary project deliverable and target purpose are not yet confirmed.',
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
      title: 'Core workflow implementation unclear',
      reason: `"${unclearCoreFeature.evidence[0]?.quote ?? unclearCoreFeature.statement}" has multiple incompatible technical paths.`,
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
        title: `${k.replace('_', ' ')} not confirmed`,
        reason:
          decisions[k] === 'MISSING'
            ? `No verified statement covers ${k.replace('_', ' ')}.`
            : `${k.replace('_', ' ')} remains vague or partial and requires client confirmation.`,
        decisionKey: k,
        severity: 'HIGH',
      });
    }
  }

  // Determine ReadinessState (distinct from ClarityScore!)
  const criticalCount = blockers.filter((b) => b.severity === 'CRITICAL').length;
  let state: ReadinessState;
  let explanation: string;
  const nextActions: string[] = [];

  if (
    openConflicts.length > 0 ||
    decisions.purpose !== 'CONFIRMED' ||
    criticalCount >= 2 ||
    applicableConfirmed < Math.ceil(applicableKeys.length * 0.4)
  ) {
    state = 'NOT_READY';
    explanation = `Not ready for commitment: ${criticalCount} critical blocker(s) and ${unresolvedCount} unresolved applicable decision(s).`;
  } else if (blockers.length > 0 || unresolvedCount > 0) {
    state = 'NEEDS_CLARIFICATION';
    explanation = `${confirmedCount} of 8 clarity decisions confirmed, but ${unresolvedCount} applicable decision(s) still need clarification before locking scope.`;
  } else if (requirements.some((r) => r.userProposed)) {
    state = 'READY_FOR_REVIEW';
    explanation =
      'All applicable decisions are populated, with user-proposed overrides awaiting client confirmation.';
  } else {
    state = 'READY_FOR_APPROVAL';
    explanation =
      'All applicable decisions are supported by verified client evidence with zero open conflicts. Ready to send to the client for formal approval.';
  }

  if (openConflicts.length > 0) {
    nextActions.push('Resolve conflicting client statements in the Conflicts / Review panel.');
  }
  if (scopeChanges.length > 0) {
    nextActions.push('Confirm whether post-baseline features adjust budget/deadline or move to Phase 2.');
  }
  if (unresolvedCount > 0) {
    nextActions.push('Copy and send the prioritized clarification questions to the client.');
  }
  if (nextActions.length === 0) {
    nextActions.push('Export the brief and request written client sign-off before starting build.');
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
