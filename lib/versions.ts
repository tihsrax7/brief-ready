import { deduplicateRequirements, detectConflicts, detectFeasibilityTensions } from './conflicts';
import { requirementToItem } from './evidence/verify';
import { deriveDecisionsFromRequirements, recomputeReviewFromItems } from './merge';
import { DECISION_KEYS } from './schema';
import type {
  DecisionKey,
  ProjectRevision,
  ReadinessState,
  Requirement,
  RequirementChange,
  RequirementConflict,
  ScopeBaseline,
  ScopeChangeNotice,
  SourceMessage,
} from './types';

function isOrderingClarification(existing: Requirement, incoming: Requirement): boolean {
  return (
    existing.normalizedKey === 'feature.ordering' &&
    existing.status === 'UNCLEAR' &&
    (incoming.normalizedKey === 'feature.whatsapp_ordering' ||
      incoming.normalizedKey === 'feature.online_payments' ||
      incoming.normalizedKey === 'feature.ordering') &&
    incoming.status === 'CONFIRMED'
  );
}

function isContentClarification(existing: Requirement, incoming: Requirement): boolean {
  return (
    existing.decisionKey === 'content_owner' &&
    existing.status === 'UNCLEAR' &&
    incoming.decisionKey === 'content_owner' &&
    incoming.status === 'CONFIRMED'
  );
}

function isHostingSplitClarification(existing: Requirement, incoming: Requirement): boolean {
  return (
    existing.decisionKey === 'hosting_domain' &&
    existing.status === 'UNCLEAR' &&
    incoming.decisionKey === 'hosting_domain' &&
    (incoming.normalizedKey === 'responsibility.domain' ||
      incoming.normalizedKey === 'responsibility.hosting' ||
      incoming.normalizedKey === 'responsibility.hosting_domain')
  );
}

function isBudgetClarification(existing: Requirement, incoming: Requirement): boolean {
  return (
    existing.decisionKey === 'budget' &&
    existing.status === 'UNCLEAR' &&
    incoming.decisionKey === 'budget' &&
    incoming.status === 'CONFIRMED'
  );
}

export function createScopeBaseline(
  revisionId: string,
  requirements: Requirement[],
  note = 'Working scope baseline set by freelancer (not legal client sign-off).',
): ScopeBaseline {
  const includedConfirmed = requirements.filter(
    (r) => r.status !== 'MISSING' && r.intent !== 'EXCLUDE',
  );
  return {
    id: `baseline-${revisionId}`,
    createdAt: new Date().toISOString(),
    revisionId,
    requirementIds: includedConfirmed.map((r) => r.id),
    normalizedKeys: Array.from(new Set(includedConfirmed.map((r) => r.normalizedKey))),
    note,
  };
}

export type ReconcileReplyOutput = {
  requirements: Requirement[];
  conflicts: RequirementConflict[];
  changes: RequirementChange[];
  scopeChanges: ScopeChangeNotice[];
  resolvedDecisions: DecisionKey[];
};

/**
 * Reconciles existing verified requirements against verified requirements from
 * a newly received client reply, preserving all prior evidence and provenance,
 * resolving open/unclear items, surfacing contradictions without overwriting
 * unrelated requirements, and detecting post-baseline scope creep.
 */
export function reconcileRequirementsWithReply(
  existingRequirements: Requirement[],
  replyRequirements: Requirement[],
  replyMessage: SourceMessage,
  baseline: ScopeBaseline | null,
): ReconcileReplyOutput {
  const prevDecisions = deriveDecisionsFromRequirements(existingRequirements);
  const incomingNonMissing = replyRequirements.filter((r) => r.status !== 'MISSING');

  // Remove MISSING placeholders for decisions now addressed by incoming reply
  const addressedDecisions = new Set(incomingNonMissing.map((r) => r.decisionKey));
  let working = existingRequirements.filter(
    (r) => !(r.status === 'MISSING' && addressedDecisions.has(r.decisionKey)),
  );

  // Detect conflicts between existing requirements and incoming reply
  const rawConflicts = detectConflicts(
    working.filter((r) => r.status !== 'MISSING'),
    incomingNonMissing,
  );
  const conflictedIncomingIds = new Set(rawConflicts.map((c) => c.incomingRequirement.id));

  const changes: RequirementChange[] = [];
  const scopeChanges: ScopeChangeNotice[] = [];

  for (const inc of incomingNonMissing) {
    if (conflictedIncomingIds.has(inc.id)) {
      const conflict = rawConflicts.find((c) => c.incomingRequirement.id === inc.id);
      changes.push({
        kind: 'CONTRADICTION',
        requirementId: inc.id,
        normalizedKey: inc.normalizedKey,
        decisionKey: inc.decisionKey,
        summary: conflict?.explanation ?? `Conflict on ${inc.normalizedKey}`,
        evidence: inc.evidence,
      });
      continue;
    }

    // Check if incoming clarifies an existing UNCLEAR item
    const clarifiedTargets = working.filter(
      (ex) =>
        ex.status === 'UNCLEAR' &&
        (ex.normalizedKey === inc.normalizedKey ||
          isOrderingClarification(ex, inc) ||
          isContentClarification(ex, inc) ||
          isHostingSplitClarification(ex, inc) ||
          isBudgetClarification(ex, inc)),
    );

    if (clarifiedTargets.length > 0 && inc.status === 'CONFIRMED') {
      const targetIds = new Set(clarifiedTargets.map((t) => t.id));
      working = working.filter((r) => !targetIds.has(r.id));
      working.push(inc);
      changes.push({
        kind: 'CLARIFIED',
        requirementId: inc.id,
        normalizedKey: inc.normalizedKey,
        decisionKey: inc.decisionKey,
        summary: `Clarified "${inc.statement}" from reply.`,
        evidence: inc.evidence,
      });
      continue;
    }

    // Check if identical/duplicate already exists
    const duplicate = working.find(
      (ex) =>
        ex.normalizedKey === inc.normalizedKey &&
        ex.intent === inc.intent &&
        ex.status === inc.status,
    );
    if (duplicate) {
      working = deduplicateRequirements([...working, inc]);
      continue;
    }

    // Check if this is post-baseline scope expansion
    const isScopeExpansion =
      baseline !== null &&
      inc.intent === 'INCLUDE' &&
      !baseline.normalizedKeys.includes(inc.normalizedKey);

    if (isScopeExpansion) {
      const flaggedReq: Requirement = {
        ...inc,
        status: 'UNCLEAR',
        introducedAfterBaseline: true,
        verification: {
          ...inc.verification,
          state: 'NEEDS_REVIEW',
          reasons: Array.from(new Set([...inc.verification.reasons, 'HUMAN_REVIEW_REQUIRED'])),
          checks: [
            ...inc.verification.checks,
            {
              code: 'HUMAN_REVIEW_REQUIRED',
              passed: false,
              message: 'Introduced after scope baseline; pending scope change approval.',
            },
          ],
        },
      };
      working.push(flaggedReq);

      const affectedKeys: string[] = [];
      if (
        inc.normalizedKey === 'feature.online_payments' &&
        working.some((w) => w.normalizedKey === 'feature.whatsapp_ordering')
      ) {
        affectedKeys.push('feature.whatsapp_ordering');
      }

      const implications: string[] = [
        'New scope introduced after baseline; review impact on delivery schedule and cost before accepting.',
      ];
      if (affectedKeys.includes('feature.whatsapp_ordering')) {
        implications.push(
          'Online payments may alter or replace the existing WhatsApp ordering workflow.',
        );
      }
      if (inc.normalizedKey === 'feature.admin_dashboard') {
        implications.push(
          'An admin dashboard introduces authentication, data management, and role-access considerations.',
        );
      }

      scopeChanges.push({
        id: `scope-${inc.id}`,
        requirementId: inc.id,
        statement: inc.statement,
        quote: inc.evidence[0]?.quote ?? inc.statement,
        messageId: replyMessage.id,
        createdAt: replyMessage.createdAt,
        affectsNormalizedKeys: affectedKeys,
        reopensDecisions: ['budget', 'deadline'],
        implications,
      });

      changes.push({
        kind: 'SCOPE_EXPANSION',
        requirementId: inc.id,
        normalizedKey: inc.normalizedKey,
        decisionKey: inc.decisionKey,
        summary: `Post-baseline scope addition: "${inc.statement}".`,
        evidence: inc.evidence,
      });
    } else {
      working.push(inc);
      changes.push({
        kind: inc.status === 'UNCLEAR' ? 'NEW_AMBIGUITY' : 'ADDED',
        requirementId: inc.id,
        normalizedKey: inc.normalizedKey,
        decisionKey: inc.decisionKey,
        summary: `Added "${inc.statement}" from client reply.`,
        evidence: inc.evidence,
      });
    }
  }

  // Ensure every DecisionKey without items retains a MISSING placeholder
  for (const key of DECISION_KEYS) {
    if (!working.some((r) => r.decisionKey === key)) {
      working.push({
        id: `rules-${key}-missing`,
        decisionKey: key,
        statement: `${key} not specified`,
        normalizedKey: `${key}.missing`,
        status: 'MISSING',
        intent: 'UNDECIDED',
        modality: 'REQUIRED',
        evidence: [],
        verification: {
          state: 'UNSUPPORTED',
          reasons: ['EVIDENCE_NOT_FOUND'],
          checks: [],
        },
        origin: 'RULES',
        dependencies: [],
      });
    }
  }

  const deduped = deduplicateRequirements(working);
  const fullCombinedText = deduped
    .flatMap((r) => r.evidence.map((e) => e.quote))
    .join(' ');
  const tensions = detectFeasibilityTensions(deduped, fullCombinedText);

  const nextDecisions = deriveDecisionsFromRequirements(deduped);
  const resolvedDecisions: DecisionKey[] = [];
  for (const key of DECISION_KEYS) {
    if (prevDecisions[key] !== 'CONFIRMED' && nextDecisions[key] === 'CONFIRMED') {
      resolvedDecisions.push(key);
      changes.push({
        kind: 'RESOLVED_DECISION',
        requirementId: `decision-${key}`,
        normalizedKey: key,
        decisionKey: key,
        summary: `Decision "${key}" resolved to CONFIRMED.`,
        evidence: [],
      });
    }
  }

  return {
    requirements: deduped,
    conflicts: [...rawConflicts, ...tensions],
    changes,
    scopeChanges,
    resolvedDecisions,
  };
}

export function createProjectRevision(params: {
  versionNumber: number;
  parentRevisionId?: string;
  sourceMessageIds: string[];
  latestMessageId: string;
  changes: RequirementChange[];
  requirements: Requirement[];
  readinessState: ReadinessState;
  scopeCreepDetected: boolean;
}): ProjectRevision {
  const decisions = deriveDecisionsFromRequirements(params.requirements);
  const clarityConfirmed = DECISION_KEYS.filter((k) => decisions[k] === 'CONFIRMED').length;

  return {
    id: `rev-${params.versionNumber}`,
    versionNumber: params.versionNumber,
    ...(params.parentRevisionId ? { parentRevisionId: params.parentRevisionId } : {}),
    createdAt: new Date().toISOString(),
    sourceMessageIds: [...params.sourceMessageIds],
    latestMessageId: params.latestMessageId,
    changes: params.changes,
    clarityConfirmed,
    readinessState: params.readinessState,
    scopeCreepDetected: params.scopeCreepDetected,
  };
}

export function buildReviewFromRequirements(
  requirements: Requirement[],
  vague: ReturnType<typeof recomputeReviewFromItems>['vague'],
  mode: 'ai+rules' | 'rules-only',
  warnings: string[] = [],
) {
  return recomputeReviewFromItems(
    requirements.map(requirementToItem),
    vague,
    mode,
    warnings,
  );
}
