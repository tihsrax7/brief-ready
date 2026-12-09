import { deduplicateRequirements, detectFeasibilityTensions } from './conflicts';
import { requirementToItem, verifyCandidateToRequirement } from './evidence/verify';
import { detectRequirements } from './rules/decisions';
import {
  applyCorrections,
  markContentReadiness,
  markCurrentSetup,
  markPhaseScopedBudget,
  markReferenceFeatures,
} from './rules/corrections';
import { markDeferredFeatures } from './rules/deferred';
import { messageNotes, typoCorrections } from './rules/input-notes';
import { buildQuestions } from './rules/questions';
import { findVague } from './rules/vague';
import { DECISION_KEYS } from './schema';
import type {
  DecisionKey,
  Item,
  ReplacedStatement,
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

const STRICTNESS: Record<Status, number> = { UNCLEAR: 3, CONFIRMED: 2, MISSING: 1 };

function spansTouch(a: Requirement, b: Requirement): boolean {
  return a.evidence.some((sa) =>
    b.evidence.some((sb) => sa.messageId === sb.messageId && sa.start < sb.end && sb.start < sa.end),
  );
}

function primaryOverlap(a: Requirement, b: Requirement): boolean {
  const pa = a.evidence[0];
  const pb = b.evidence[0];
  if (!pa || !pb || pa.messageId !== pb.messageId) return false;
  return pa.start < pb.end && pb.start < pa.end;
}

/**
 * AI and rules often find the same fact with different wording ("Membership plans" and
 * "Feature: membership plans", "Budget 25-30k" and "25-30k"). When two items of the same
 * decision and intent point at the same words in the message, keep one: the clearer AI
 * label, the stricter status, every evidence span, and the rules' numeric reading.
 */
export function mergeSameEvidence(requirements: Requirement[]): Requirement[] {
  const out: Requirement[] = [];
  for (const req of requirements) {
    if (req.status === 'MISSING' || req.evidence.length === 0) {
      out.push(req);
      continue;
    }
    const idx = out.findIndex(
      (o) =>
        o.status !== 'MISSING' &&
        o.decisionKey === req.decisionKey &&
        (o.intent === req.intent ||
          // "hosting ka pata nahi" read once as a mention and once as undecided: one item.
          (o.decisionKey !== 'features' &&
            o.intent !== 'EXCLUDE' &&
            req.intent !== 'EXCLUDE' &&
            primaryOverlap(o, req))) &&
        Boolean(o.deferred) === Boolean(req.deferred) &&
        (primaryOverlap(o, req) ||
          (spansTouch(o, req) && (o.origin !== req.origin || o.normalizedKey === req.normalizedKey))),
    );
    if (idx === -1) {
      out.push(req);
      continue;
    }
    const existing = out[idx]!;
    const ai = existing.origin === 'AI' ? existing : req.origin === 'AI' ? req : existing;
    const other = ai === existing ? req : existing;
    const status = STRICTNESS[req.status] > STRICTNESS[existing.status] ? req.status : existing.status;
    const seen = new Set<string>();
    const evidence = [...ai.evidence, ...other.evidence].filter((sp) => {
      const key = `${sp.messageId}:${sp.start}:${sp.end}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // An AI label that says "Excluded" on something the client did not exclude reads wrong.
    const aiLabelMisleads =
      (/^excluded\b/i.test(ai.statement) && ai.intent !== 'EXCLUDE') ||
      ai.verification.reasons.includes('CLAIM_NOT_IN_QUOTE');
    // When the two reads disagree on intent, "undecided" is the safer one to show.
    const undecided = existing.intent !== req.intent ? (existing.intent === 'UNDECIDED' ? existing : req) : null;
    // Keep a stable key: a rules key ("feature.contact_form") links to risks and templates.
    const keepKey = other.origin === 'RULES' ? other.normalizedKey : ai.normalizedKey;
    const misread = (r: Requirement) => r.verification.reasons.includes('CLAIM_NOT_IN_QUOTE');
    // Prefer a label that its quote supports; drop the "misread" flag once one is kept.
    const goodLabel = [ai, other].find((r) => !misread(r));
    const excludedMislabel = /^excluded\b/i.test(ai.statement) && ai.intent !== 'EXCLUDE';
    const statement = undecided
      ? undecided.statement
      : excludedMislabel
        ? other.statement
        : aiLabelMisleads
          ? (goodLabel ?? other).statement
          : ai.statement;
    const keepMisread = !goodLabel;
    out[idx] = {
      ...ai,
      statement,
      intent: undecided ? 'UNDECIDED' : ai.intent,
      status,
      normalizedKey: keepKey,
      evidence,
      verification: {
        ...ai.verification,
        reasons: Array.from(new Set([...ai.verification.reasons, ...other.verification.reasons])).filter(
          (code) => keepMisread || code !== 'CLAIM_NOT_IN_QUOTE',
        ),
        checks: [...ai.verification.checks, ...other.verification.checks],
        state: status === 'UNCLEAR' && ai.verification.state === 'SUPPORTED' ? other.verification.state : ai.verification.state,
      },
      ...(other.numericConstraint || ai.numericConstraint
        ? { numericConstraint: other.numericConstraint ?? ai.numericConstraint }
        : {}),
    };
  }
  return out.map((req) => ({ ...req, evidence: dropNestedSpans(req.evidence) }));
}

/** Drop a span that sits inside a longer one ("next Friday" inside "by next Friday"). */
function dropNestedSpans(spans: Requirement['evidence']): Requirement['evidence'] {
  return spans.filter(
    (sp) =>
      !spans.some(
        (o) =>
          o !== sp &&
          o.messageId === sp.messageId &&
          o.start <= sp.start &&
          o.end >= sp.end &&
          o.end - o.start > sp.end - sp.start,
      ),
  );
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
  /** Statements the client took back later in the message ("Initially I said..."). */
  replaced: ReplacedStatement[];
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
        // Gemini sometimes copies the full stop or comma after a phrase ("25-30k.").
        const quote = raw.quote ? raw.quote.trim().replace(/[\s.,;:!]+$/, '') || raw.quote : raw.quote;
        const aiItem: Item = { ...raw, quote, source: 'ai' };
        const verified = verifyCandidateToRequirement(aiItem, {
          messageId,
          messageText: request,
        });
        if (verified.evidence.length > 0) {
          evidenceMatchedCount += 1;
        } else if (aiItem.status !== 'MISSING') {
          unsupportedCount += 1;
        }
        if (
          (aiItem.status === 'CONFIRMED' && verified.status !== 'CONFIRMED') ||
          verified.verification.reasons.includes('CLAIM_NOT_IN_QUOTE')
        ) {
          downgradedCount += 1;
        }
        return verified;
      })
    : [];

  const combined = [...ruleReqs, ...aiReqs];
  // Mark deferred and current-setup items before merging, so "checkout at launch" is not
  // folded into "payments can wait" just because both are about payments.
  const mark = (reqs: Requirement[]) =>
    markReferenceFeatures(markCurrentSetup(markDeferredFeatures(reqs, request), request), request);
  const merged = mark(mergeSameEvidence(deduplicateRequirements(mark(combined))));
  const corrected = applyCorrections(merged, request);
  const dedupedReqs = markPhaseScopedBudget(
    markContentReadiness(corrected.requirements, request, messageId),
    request,
  );
  const tensions = detectFeasibilityTensions(dedupedReqs, request);
  const items = dedupedReqs.map(requirementToItem);
  const allWarnings = Array.from(new Set([...warnings, ...messageNotes(request)]));
  const review = recomputeReviewFromItems(items, vague, effectiveMode, allWarnings);

  return {
    review,
    corrections: typoCorrections(request),
    replaced: corrected.replaced,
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
