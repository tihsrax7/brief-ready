import { deduplicateRequirements, detectFeasibilityTensions } from './conflicts';
import { requirementToItem, verifyCandidateToRequirement } from './evidence/verify';
import { detectRequirements } from './rules/decisions';
import { markDeferredFeatures } from './rules/deferred';
import { messageNotes, typoCorrections } from './rules/input-notes';
import { buildQuestions } from './rules/questions';
import { findVague } from './rules/vague';
import { DECISION_KEYS } from './schema';
import type {
  DecisionKey,
  Item,
  Requirement,
  RequirementConflict,
  Review,
  Status,
  VagueSpan,
} from './types';

export function deriveDecisions(items: Item[]): Record<DecisionKey, Status> {
  const decisions = {} as Record<DecisionKey, Status>;

  for (const key of DECISION_KEYS) {
    const group = items.filter((item) => item.decision === key && item.status !== 'MISSING');
    if (group.length === 0) {
      decisions[key] = 'MISSING';
    } else if (group.some((item) => item.status === 'UNCLEAR')) {
      decisions[key] = 'UNCLEAR';
    } else {
      decisions[key] = 'CONFIRMED';
    }
  }

  return decisions;
}

export function deriveDecisionsFromRequirements(
  requirements: Requirement[],
): Record<DecisionKey, Status> {
  const decisions = {} as Record<DecisionKey, Status>;

  for (const key of DECISION_KEYS) {
    const group = requirements.filter((r) => r.decisionKey === key && r.status !== 'MISSING');
    if (group.length === 0) {
      decisions[key] = 'MISSING';
    } else if (group.some((r) => r.status === 'UNCLEAR')) {
      decisions[key] = 'UNCLEAR';
    } else {
      decisions[key] = 'CONFIRMED';
    }
  }

  return decisions;
}

export function recomputeReviewFromItems(
  items: Item[],
  vague: VagueSpan[],
  mode: 'ai+rules' | 'rules-only',
  warnings: string[] = [],
): Review {
  const decisions = deriveDecisions(items);
  const confirmed = DECISION_KEYS.filter((key) => decisions[key] === 'CONFIRMED').length;
  const questions = buildQuestions(decisions, items, vague);

  return {
    items,
    decisions,
    vague,
    clarity: { confirmed, total: 8 },
    questions,
    mode,
    warnings,
  };
}

export type VerifiedBuildOutput = {
  review: Review;
  requirements: Requirement[];
  tensions: RequirementConflict[];
  candidateCount: number;
  evidenceMatchedCount: number;
  unsupportedCount: number;
  downgradedCount: number;
  rulesMatchedCount: number;
  /** Typos and shorthand the rules read past ("bugdet" -> "budget"). Quotes stay as typed. */
  corrections: Array<{ from: string; to: string }>;
};

export function buildVerifiedRequirementsReview(
  request: string,
  aiItems: Item[] | null | undefined,
  mode: 'ai+rules' | 'rules-only' = 'ai+rules',
  warnings: string[] = [],
  messageId = 'msg-1',
): VerifiedBuildOutput {
  const vague = findVague(request);
  const ruleReqs = detectRequirements(request, messageId);
  const rulesMatchedCount = ruleReqs.filter((r) => r.status !== 'MISSING').length;

  const hasAi = Array.isArray(aiItems) && mode !== 'rules-only';
  const effectiveMode: 'ai+rules' | 'rules-only' = hasAi ? 'ai+rules' : 'rules-only';

  let evidenceMatchedCount = 0;
  let unsupportedCount = 0;
  let downgradedCount = 0;

  const aiReqs: Requirement[] = hasAi
    ? aiItems.map((raw) => {
        const aiItem: Item = { ...raw, source: 'ai' };
        const verified = verifyCandidateToRequirement(aiItem, {
          messageId,
          messageText: request,
        });
        if (verified.evidence.length > 0) {
          evidenceMatchedCount += 1;
        } else if (aiItem.status !== 'MISSING') {
          unsupportedCount += 1;
        }
        if (aiItem.status === 'CONFIRMED' && verified.status !== 'CONFIRMED') {
          downgradedCount += 1;
        }
        return verified;
      })
    : [];

  const combined = [...ruleReqs, ...aiReqs];
  const dedupedReqs = markDeferredFeatures(deduplicateRequirements(combined), request);
  const tensions = detectFeasibilityTensions(dedupedReqs, request);
  const items = dedupedReqs.map(requirementToItem);
  const allWarnings = Array.from(new Set([...warnings, ...messageNotes(request)]));
  const review = recomputeReviewFromItems(items, vague, effectiveMode, allWarnings);

  return {
    review,
    corrections: typoCorrections(request),
    requirements: dedupedReqs,
    tensions,
    candidateCount: hasAi ? aiItems.length : 0,
    evidenceMatchedCount,
    unsupportedCount,
    downgradedCount,
    rulesMatchedCount,
  };
}

export function buildReview(
  request: string,
  aiItems: Item[] | null | undefined,
  mode: 'ai+rules' | 'rules-only' = 'ai+rules',
  warnings: string[] = [],
): Review {
  return buildVerifiedRequirementsReview(request, aiItems, mode, warnings).review;
}
