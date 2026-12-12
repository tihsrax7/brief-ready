import { cleanLinks, MAX_PAST_WORK, mergeCreativeKits } from './creative';
import type { CreativeKit } from './types';

import { looksHinglish } from './rules/typos';
import { simulateAmbiguities } from './ambiguity';
import {
  detectFeasibilityTensions,
  detectInMessageContradictions,
  resolveRequirementConflict,
} from './conflicts';
import { deriveDecisionsFromRequirements } from './merge';
import { evaluateReadiness } from './readiness';
import { analyzeScopeRisks } from './risks';
import { buildSmartQuestions } from './rules/questions';
import { findVague } from './rules/vague';
import {
  resolveDecisionApplicability,
  suggestProjectCategory,
} from './templates';
import { createAnalysisTrace } from './trace';
import type {
  AnalysisTrace,
  ProjectCategory,
  ProjectWorkspaceState,
  ProposalInputs,
  QuestionLanguage,
  ReplacedStatement,
  Requirement,
  SourceMessage,
  Status,
} from './types';
import {
  buildReviewFromRequirements,
  createProjectRevision,
  createScopeBaseline,
  reconcileRequirementsWithReply,
} from './versions';

function recomputeDerivedWorkspace(
  partial: Omit<
    ProjectWorkspaceState,
    'decisions' | 'applicability' | 'risks' | 'ambiguities' | 'readiness' | 'questions' | 'review'
  >,
): ProjectWorkspaceState {
  const decisions = deriveDecisionsFromRequirements(partial.requirements);
  const applicability = resolveDecisionApplicability(
    partial.projectCategory,
    partial.requirements,
  );
  const risks = analyzeScopeRisks({
    requirements: partial.requirements,
    decisions,
    conflicts: partial.conflicts,
    scopeChanges: partial.scopeChanges,
    applicability,
  });
  const ambiguities = simulateAmbiguities(partial.requirements, partial.vague);
  const readiness = evaluateReadiness({
    requirements: partial.requirements,
    decisions,
    applicability,
    conflicts: partial.conflicts,
    risks,
    ambiguities,
    scopeChanges: partial.scopeChanges,
    messages: partial.messages,
  });
  const questions = buildSmartQuestions({
    decisions,
    requirements: partial.requirements,
    vague: partial.vague,
    conflicts: partial.conflicts,
    risks,
    scopeChanges: partial.scopeChanges,
    applicability,
    language: partial.questionLanguage,
    messages: partial.messages,
  });

  const mode = partial.trace.mode === 'HYBRID' ? 'ai+rules' : 'rules-only';
  const review = buildReviewFromRequirements(
    partial.requirements,
    partial.vague,
    mode,
    partial.trace.fallbackReason ? [partial.trace.fallbackReason] : [],
  );

  return {
    ...partial,
    decisions,
    applicability,
    risks,
    ambiguities,
    readiness,
    questions,
    review,
  };
}

export function createWorkspaceFromInitialReview(params: {
  requestText: string;
  requirements: Requirement[];
  trace: AnalysisTrace;
  projectCategory?: ProjectCategory;
  questionLanguage?: QuestionLanguage;
  messageId?: string;
  /** Statements the client corrected later in the same message. */
  replaced?: ReplacedStatement[];
}): ProjectWorkspaceState {
  const msgId = params.messageId ?? 'msg-1';
  const message: SourceMessage = {
    id: msgId,
    text: params.requestText,
    kind: 'INITIAL_REQUEST',
    createdAt: new Date().toISOString(),
  };

  const suggested = suggestProjectCategory(params.requestText);
  const category = params.projectCategory ?? suggested.category;
  const vague = findVague(params.requestText);
  const tensions = detectFeasibilityTensions(params.requirements, params.requestText);

  const base = recomputeDerivedWorkspace({
    projectCategory: category,
    suggestedCategory: suggested.category,
    categoryReason: suggested.reason,
    // Hinglish or Hindi messages get Hinglish questions by default; the user can switch.
    questionLanguage: params.questionLanguage ?? (looksHinglish(params.requestText) ? 'hinglish' : 'en'),
    messages: [message],
    requirements: params.requirements,
    vague,
    conflicts: tensions,
    revisions: [],
    baseline: null,
    scopeChanges: [],
    trace: params.trace,
    ...(params.replaced && params.replaced.length > 0 ? { replaced: params.replaced } : {}),
  });

  const initialRevision = createProjectRevision({
    versionNumber: 1,
    sourceMessageIds: [msgId],
    latestMessageId: msgId,
    changes: base.requirements
      .filter((r) => r.status !== 'MISSING')
      .map((r) => ({
        kind: 'ADDED' as const,
        requirementId: r.id,
        normalizedKey: r.normalizedKey,
        decisionKey: r.decisionKey,
        summary: r.statement,
        evidence: r.evidence,
      })),
    requirements: base.requirements,
    readinessState: base.readiness.state,
    scopeCreepDetected: false,
  });

  return {
    ...base,
    revisions: [initialRevision],
  };
}

export function applyClientReplyToWorkspace(params: {
  state: ProjectWorkspaceState;
  replyText: string;
  replyRequirements: Requirement[];
  replyTrace: AnalysisTrace;
  replyMessageId?: string;
  /** Statements the client corrected later inside this reply. */
  replyReplaced?: ReplacedStatement[];
}): ProjectWorkspaceState {
  const { state, replyText, replyTrace } = params;
  const nextMsgId = params.replyMessageId ?? `msg-${state.messages.length + 1}`;
  // AI ids restart at "1" for every message. Two requirements with one id make
  // a scope choice (Accept / Defer / Reject) land on both, so give clashes a new id.
  const takenIds = new Set(state.requirements.map((r) => r.id));
  const replyRequirements = params.replyRequirements.map((r) => {
    if (!takenIds.has(r.id)) {
      takenIds.add(r.id);
      return r;
    }
    let id = `${nextMsgId}-${r.id}`;
    for (let n = 2; takenIds.has(id); n++) id = `${nextMsgId}-${r.id}-${n}`;
    takenIds.add(id);
    return { ...r, id };
  });
  const replyMessage: SourceMessage = {
    id: nextMsgId,
    text: replyText,
    kind: 'CLIENT_REPLY',
    createdAt: new Date().toISOString(),
  };

  const reconciled = reconcileRequirementsWithReply(
    state.requirements,
    replyRequirements,
    replyMessage,
    state.baseline,
  );

  // Merge prior open/resolved conflicts with newly detected conflicts
  // Conflicts the reply has now answered are closed.
  const settledKeys = new Set(reconciled.settledKeys);
  const settledDecisions = new Set<string>(reconciled.settledDecisions);
  const existingUnresolvedConflicts = state.conflicts.filter(
    (c) =>
      c.type !== 'FEASIBILITY_TENSION' &&
      c.type !== 'INCOMPATIBLE_CHOICE' &&
      !settledKeys.has(c.normalizedKey) &&
      !settledKeys.has(c.previousRequirement.normalizedKey) &&
      !(settledDecisions.has(c.decisionKey) &&
        (c.type === 'BUDGET_CONTRADICTION' || c.type === 'NUMERIC_CONTRADICTION')),
  );
  const mergedConflicts = [
    ...existingUnresolvedConflicts,
    ...reconciled.conflicts.filter(
      (nc) =>
        !existingUnresolvedConflicts.some(
          (ec) =>
            ec.normalizedKey === nc.normalizedKey &&
            ec.incomingRequirement.id === nc.incomingRequirement.id,
        ),
    ),
  ];
  // The reply can contradict itself too ("budget 20k ... max 15k" in one reply).
  for (const tension of detectInMessageContradictions(replyRequirements, replyText)) {
    if (!mergedConflicts.some((c) => c.id === tension.id)) {
      mergedConflicts.push(tension);
    }
  }

  const replyVague = findVague(replyText);
  const combinedVague = [...state.vague, ...replyVague];
  const combinedMessages = [...state.messages, replyMessage];
  const combinedScopeChanges = [...state.scopeChanges, ...reconciled.scopeChanges];

  const mergedTrace = createAnalysisTrace({
    mode: state.trace.mode === 'HYBRID' || replyTrace.mode === 'HYBRID' ? 'HYBRID' : 'RULES_ONLY',
    model: replyTrace.model ?? state.trace.model,
    startedAtMs: Date.now() - replyTrace.durationMs,
    candidateCount: replyTrace.candidateCount,
    evidenceMatchedCount: replyTrace.evidenceMatchedCount,
    unsupportedCount: replyTrace.unsupportedCount,
    downgradedCount: replyTrace.downgradedCount,
    rulesMatchedCount: replyTrace.rulesMatchedCount,
    conflictCount: mergedConflicts.length,
    fallbackReason: replyTrace.fallbackReason ?? state.trace.fallbackReason,
    stages: replyTrace.stages,
  });

  const nextBase = recomputeDerivedWorkspace({
    projectCategory: state.projectCategory,
    suggestedCategory: state.suggestedCategory,
    categoryReason: state.categoryReason,
    questionLanguage: state.questionLanguage,
    messages: combinedMessages,
    requirements: reconciled.requirements,
    vague: combinedVague,
    conflicts: mergedConflicts,
    revisions: state.revisions,
    baseline: state.baseline,
    scopeChanges: combinedScopeChanges,
    trace: mergedTrace,
    ...(state.proposal ? { proposal: state.proposal } : {}),
    ...(state.scopeDecisions ? { scopeDecisions: state.scopeDecisions } : {}),
    ...(state.creative ? { creative: state.creative } : {}),
    ...(state.pastWork ? { pastWork: state.pastWork } : {}),
    ...((state.replaced?.length ?? 0) + (params.replyReplaced?.length ?? 0) > 0
      ? { replaced: [...(state.replaced ?? []), ...(params.replyReplaced ?? [])] }
      : {}),
  });

  const latestRev = state.revisions[state.revisions.length - 1];
  const nextRevision = createProjectRevision({
    versionNumber: state.revisions.length + 1,
    parentRevisionId: latestRev?.id,
    sourceMessageIds: combinedMessages.map((m) => m.id),
    latestMessageId: nextMsgId,
    changes: reconciled.changes,
    requirements: nextBase.requirements,
    readinessState: nextBase.readiness.state,
    scopeCreepDetected: reconciled.scopeChanges.length > 0,
  });

  return {
    ...nextBase,
    revisions: [...state.revisions, nextRevision],
  };
}

export function updateRequirementStatusInWorkspace(
  state: ProjectWorkspaceState,
  requirementId: string,
  nextStatus: Status,
): ProjectWorkspaceState {
  const updatedReqs = state.requirements.map((req) => {
    if (req.id !== requirementId) return req;
    const hasEvidence = req.evidence.length > 0;
    return {
      ...req,
      status: nextStatus,
      origin: 'USER' as const,
      userProposed: !hasEvidence && nextStatus !== 'MISSING',
      introducedAfterBaseline:
        nextStatus === 'CONFIRMED' ? false : req.introducedAfterBaseline,
      verification: {
        ...req.verification,
        state: hasEvidence ? ('SUPPORTED' as const) : ('NEEDS_REVIEW' as const),
        reasons: Array.from(new Set([...req.verification.reasons, 'USER_CONFIRMED' as const])),
      },
    };
  });

  return recomputeDerivedWorkspace({
    ...state,
    requirements: updatedReqs,
  });
}

export function resolveConflictInWorkspace(
  state: ProjectWorkspaceState,
  conflictId: string,
  choice: 'KEEP_PREVIOUS' | 'ACCEPT_NEW' | 'MARK_UNRESOLVED',
): ProjectWorkspaceState {
  const resolved = resolveRequirementConflict(
    state.requirements,
    state.conflicts,
    conflictId,
    choice,
  );
  return recomputeDerivedWorkspace({
    ...state,
    requirements: resolved.requirements,
    conflicts: resolved.conflicts,
  });
}

export function setWorkspaceBaseline(state: ProjectWorkspaceState): ProjectWorkspaceState {
  const latestRev = state.revisions[state.revisions.length - 1];
  const baseline = createScopeBaseline(latestRev?.id ?? 'rev-1', state.requirements);
  return {
    ...state,
    baseline,
  };
}

export function selectAmbiguityProposalInWorkspace(
  state: ProjectWorkspaceState,
  scenarioId: string,
  alternativeId: string,
): ProjectWorkspaceState {
  return {
    ...state,
    ambiguities: state.ambiguities.map((amb) =>
      amb.id === scenarioId
        ? { ...amb, userProposedAlternativeId: alternativeId }
        : amb,
    ),
  };
}

export function setProjectCategoryInWorkspace(
  state: ProjectWorkspaceState,
  category: ProjectCategory,
): ProjectWorkspaceState {
  return recomputeDerivedWorkspace({
    ...state,
    projectCategory: category,
  });
}

export function setQuestionLanguageInWorkspace(
  state: ProjectWorkspaceState,
  language: QuestionLanguage,
): ProjectWorkspaceState {
  return recomputeDerivedWorkspace({
    ...state,
    questionLanguage: language,
  });
}

/** Saves the freelancer's proposal prices and wording on the workspace (no re-analysis needed). */
export function setProposalInputsInWorkspace(
  state: ProjectWorkspaceState,
  proposal: ProposalInputs,
): ProjectWorkspaceState {
  return { ...state, proposal };
}

/** Adds the brand and inspiration the client shared (newer answers win, field by field). */
export function setCreativeInWorkspace(
  state: ProjectWorkspaceState,
  kit: CreativeKit | null,
): ProjectWorkspaceState {
  const merged = mergeCreativeKits(state.creative, kit);
  return merged ? { ...state, creative: merged } : state;
}

/** Saves the freelancer's past website links offered on the client page. */
export function setPastWorkInWorkspace(
  state: ProjectWorkspaceState,
  links: string[],
): ProjectWorkspaceState {
  const clean = cleanLinks(links, MAX_PAST_WORK);
  const { pastWork: _old, ...rest } = state;
  void _old;
  return clean.length > 0 ? { ...rest, pastWork: clean } : rest;
}
