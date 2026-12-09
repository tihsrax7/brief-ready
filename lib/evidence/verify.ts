import { normalizeRequirementKey } from '../normalize';
import { containsVagueWordFor } from '../rules/vague';
import type {
  Item,
  NumericConstraint,
  Requirement,
  RequirementIntent,
  RequirementModality,
  VerificationCheck,
  VerificationReasonCode,
  VerificationState,
} from '../types';
import { locateAllEvidenceSpans } from '../verify/quote';
import { checkClaimAgainstQuote } from './claim';
import { detectAiStatementContextMismatch, inspectClauseContext } from './context';
import { sentenceAround } from '../rules/deferred';
import {
  checkNumericConsistency,
  parseBudgetConstraint,
  parsePageCountConstraint,
} from './numeric';

export type VerifyCandidateOptions = {
  messageId: string;
  messageText: string;
  intentHint?: RequirementIntent;
  modalityHint?: RequirementModality;
  numericConstraint?: NumericConstraint;
  dependencies?: string[];
  normalizedKeyHint?: string;
  /**
   * Where the rule matched. When the same words appear more than once
   * ("Payment gateway chahiye. ... payment gateway ki zarurat nahi"), this keeps
   * the evidence (and its negation context) on the occurrence the rule found.
   */
  spanStart?: number;
};

/**
 * Verifies a candidate Item (from AI, rules, or user) against the source
 * message using quote localization, clause-level context inspection, numeric
 * bounds checking, and vague-word rules. Produces a canonical Requirement.
 */
export function verifyCandidateToRequirement(
  item: Item,
  options: VerifyCandidateOptions,
): Requirement {
  const { messageId, messageText } = options;
  const origin = item.source === 'ai' ? 'AI' : item.source === 'user' ? 'USER' : 'RULES';

  const normalizedKey =
    options.normalizedKeyHint ??
    normalizeRequirementKey(item.decision, item.label, item.quote);

  if (item.status === 'MISSING') {
    return {
      id: item.id,
      decisionKey: item.decision,
      statement: item.label,
      normalizedKey,
      status: 'MISSING',
      intent: 'UNDECIDED',
      modality: 'REQUIRED',
      evidence: [],
      verification: {
        state: 'UNSUPPORTED',
        reasons: ['EVIDENCE_NOT_FOUND'],
        checks: [
          {
            code: 'EVIDENCE_NOT_FOUND',
            passed: false,
            message: 'Decision was not addressed in the client message.',
          },
        ],
      },
      origin,
      dependencies: options.dependencies ?? [],
    };
  }

  if (item.source === 'user') {
    const spans = item.quote ? locateAllEvidenceSpans(messageId, messageText, item.quote) : [];
    return {
      id: item.id,
      decisionKey: item.decision,
      statement: item.label,
      normalizedKey,
      status: item.status,
      intent: options.intentHint ?? 'INCLUDE',
      modality: options.modalityHint ?? 'REQUIRED',
      evidence: spans,
      verification: {
        state: spans.length > 0 ? 'SUPPORTED' : 'NEEDS_REVIEW',
        reasons: ['USER_CONFIRMED'],
        checks: [
          {
            code: 'USER_CONFIRMED',
            passed: true,
            message:
              spans.length > 0
                ? 'User-reviewed requirement backed by source evidence.'
                : 'User-confirmed override (not directly quoted from client text).',
          },
        ],
      },
      origin: 'USER',
      dependencies: options.dependencies ?? [],
      userProposed: spans.length === 0,
    };
  }

  // Locate exact original-text spans
  const allSpans = locateAllEvidenceSpans(messageId, messageText, item.quote);
  const pinned =
    options.spanStart !== undefined
      ? allSpans.filter((sp) => sp.start === options.spanStart)
      : [];
  let spans = pinned.length > 0 ? pinned : allSpans;
  // An AI "Excluded: X" item should be judged on the occurrence that is actually negated.
  if (origin === 'AI' && spans.length > 1 && /\b(?:excluded|not\s+needed|no\s+)/i.test(item.label)) {
    const negatedIdx = spans.findIndex(
      (sp) => inspectClauseContext(messageText, sp.start, sp.end).isNegative,
    );
    if (negatedIdx > 0) {
      spans = [spans[negatedIdx]!, ...spans.filter((_, i) => i !== negatedIdx)];
    }
  }
  if (spans.length === 0) {
    return {
      id: item.id,
      decisionKey: item.decision,
      statement: item.label,
      normalizedKey,
      status: 'UNCLEAR',
      intent: 'UNDECIDED',
      modality: 'TENTATIVE',
      evidence: [],
      verification: {
        state: 'UNSUPPORTED',
        reasons: ['EVIDENCE_NOT_FOUND'],
        checks: [
          {
            code: 'EVIDENCE_NOT_FOUND',
            passed: false,
            message: 'Quoted phrase could not be located in the source message.',
          },
        ],
      },
      origin,
      dependencies: options.dependencies ?? [],
      ...(item.quote ? { unverifiedQuote: item.quote } : {}),
    };
  }

  const primarySpan = spans[0]!;
  const rawCtx = inspectClauseContext(messageText, primarySpan.start, primarySpan.end);
  // "Not sure about budget", "no rush" or "don't have a deadline" are not exclusions:
  // only features, pages and hosting can be ruled out of scope.
  const canExclude = ['features', 'pages', 'hosting_domain', 'other'].includes(item.decision);
  const ctx =
    rawCtx.isNegative && !canExclude
      ? {
          ...rawCtx,
          isNegative: false,
          intent: 'INCLUDE' as const,
          reasons: rawCtx.reasons.filter((r) => r !== 'NEGATION_DETECTED'),
          checks: rawCtx.checks.filter((c) => c.code !== 'NEGATION_DETECTED'),
        }
      : rawCtx;
  const reasons: VerificationReasonCode[] = [...ctx.reasons];
  const checks: VerificationCheck[] = [...ctx.checks];

  let intent: RequirementIntent = options.intentHint ?? ctx.intent;
  const modality: RequirementModality = options.modalityHint ?? ctx.modality;
  let status = item.status;

  // Semantic contradiction check on AI candidates (e.g. AI claimed INCLUDE when clause is negated)
  if (origin === 'AI' && detectAiStatementContextMismatch(item.label, ctx)) {
    reasons.push('CONTEXT_MISMATCH');
    checks.push({
      code: 'CONTEXT_MISMATCH',
      passed: false,
      message: 'AI interpretation conflicts with negation/polarity in the local source clause.',
    });
    if (ctx.isNegative) {
      intent = 'EXCLUDE';
      status = 'CONFIRMED';
    } else {
      status = 'UNCLEAR';
    }
  }

  // A real quote can still back the wrong claim: the feature the AI names must be in its quote,
  // and a "Deferred" claim must sit in a sentence that defers something.
  let claimMismatch = false;
  if (origin === 'AI' && (item.decision === 'features' || item.decision === 'other')) {
    const sentence = sentenceAround(messageText, primarySpan.start, primarySpan.end);
    const claim = checkClaimAgainstQuote(item.label, primarySpan.quote, sentence);
    if (!claim.ok) {
      claimMismatch = true;
      reasons.push('CLAIM_NOT_IN_QUOTE');
      checks.push({ code: 'CLAIM_NOT_IN_QUOTE', passed: false, message: claim.message });
      status = 'UNCLEAR';
      if (intent === 'EXCLUDE' && !ctx.isNegative) intent = 'UNDECIDED';
    }
  }

  // Tentative, conditional, optional, example, or open-question clauses cannot be CONFIRMED deliverables
  if (ctx.isTentative || ctx.isConditional || ctx.isOptionalOrPreference || ctx.isExample || ctx.isQuestion) {
    if (status === 'CONFIRMED' && intent !== 'EXCLUDE') {
      status = 'UNCLEAR';
    }
  }

  // Numeric & currency consistency check
  let numericConstraint = options.numericConstraint;
  if (item.decision === 'budget') {
    const parsedBudget = parseBudgetConstraint(primarySpan.quote);
    if (parsedBudget.constraint) {
      numericConstraint = numericConstraint ?? parsedBudget.constraint;
      reasons.push(...parsedBudget.reasons);
      checks.push(...parsedBudget.checks);
    }
  } else if (item.decision === 'pages') {
    const parsedPages = parsePageCountConstraint(primarySpan.quote);
    if (parsedPages.constraint) {
      numericConstraint = numericConstraint ?? parsedPages.constraint;
      reasons.push(...parsedPages.reasons);
      checks.push(...parsedPages.checks);
    }
  }

  if (origin === 'AI') {
    const numCheck = checkNumericConsistency(item.label, primarySpan.quote);
    if (!numCheck.consistent) {
      reasons.push(...numCheck.reasons);
      checks.push(...numCheck.checks);
      status = 'UNCLEAR';
    }
  }

  if (
    numericConstraint &&
    (numericConstraint.approximate ||
      (numericConstraint.min !== undefined && numericConstraint.max !== undefined && numericConstraint.kind === 'budget') ||
      (numericConstraint.kind === 'budget' && !numericConstraint.currency))
  ) {
    if (status === 'CONFIRMED') {
      status = 'UNCLEAR';
    }
  }

  // Vague wording override (except explicit exclusions or concrete quotes without vague hits)
  const vagueHit = containsVagueWordFor(primarySpan.quote, item.decision);
  if (vagueHit && status === 'CONFIRMED' && intent !== 'EXCLUDE') {
    status = 'UNCLEAR';
    reasons.push('VAGUE_LANGUAGE');
    checks.push({
      code: 'VAGUE_LANGUAGE',
      passed: false,
      message: `Contains subjective/vague wording: "${vagueHit}".`,
    });
  }

  const dedupedReasons = Array.from(new Set(reasons));
  let state: VerificationState = 'SUPPORTED';
  if (
    dedupedReasons.includes('CONTEXT_MISMATCH') ||
    dedupedReasons.includes('NUMERIC_MISMATCH') ||
    dedupedReasons.includes('CLAIM_NOT_IN_QUOTE')
  ) {
    state = 'NEEDS_REVIEW';
  } else if (status === 'UNCLEAR') {
    state = dedupedReasons.length > 0 ? 'PARTIAL' : 'NEEDS_REVIEW';
  }

  return {
    id: item.id,
    decisionKey: item.decision,
    statement: claimMismatch
      ? `Check this: ${primarySpan.quote}`
      : origin === 'AI' && ctx.isNegative && intent === 'EXCLUDE'
        ? `Excluded: ${primarySpan.quote}`
        : item.label,
    normalizedKey,
    status,
    intent,
    modality,
    evidence: spans,
    verification: {
      state,
      reasons: dedupedReasons,
      checks,
    },
    origin,
    dependencies: options.dependencies ?? [],
    ...(numericConstraint ? { numericConstraint } : {}),
  };
}

/**
 * Converts a verified Requirement back to the backwards-compatible Item contract.
 */
export function requirementToItem(req: Requirement): Item {
  const quote =
    req.status === 'MISSING' ? null : (req.evidence[0]?.quote ?? req.unverifiedQuote ?? null);
  const noteParts: string[] = [];

  if (req.verification.reasons.includes('EVIDENCE_NOT_FOUND') && req.status !== 'MISSING') {
    noteParts.push('Quote not found');
  } else if (req.verification.reasons.includes('CLAIM_NOT_IN_QUOTE')) {
    noteParts.push('AI claim not supported by its quote');
  } else if (req.verification.reasons.includes('CURRENT_PRACTICE')) {
    noteParts.push('Current setup, not a request yet');
  } else if (req.intent === 'EXCLUDE') {
    noteParts.push('Explicit exclusion');
  } else if (req.verification.reasons.includes('CONDITIONAL_REQUIREMENT')) {
    noteParts.push('Conditional requirement');
  } else if (req.verification.reasons.includes('TENTATIVE_LANGUAGE')) {
    noteParts.push('Tentative / deferred');
  } else if (req.verification.reasons.includes('CURRENCY_AMBIGUOUS')) {
    noteParts.push('Currency unspecified');
  } else if (req.verification.reasons.includes('VAGUE_LANGUAGE')) {
    const vagueCheck = req.verification.checks.find((c) => c.code === 'VAGUE_LANGUAGE');
    if (vagueCheck) noteParts.push(vagueCheck.message);
  } else if (req.verification.reasons.includes('CONTEXT_MISMATCH')) {
    noteParts.push('AI statement conflicted with source context');
  }

  if (req.introducedAfterBaseline) {
    noteParts.push('Added after baseline');
  }

  const note = noteParts.length > 0 ? noteParts.join(' · ') : undefined;

  return {
    id: req.id,
    decision: req.decisionKey,
    status: req.status,
    label: req.statement,
    quote,
    ...(note ? { note } : {}),
    source: req.origin === 'AI' ? 'ai' : req.origin === 'USER' ? 'user' : 'rules',
  };
}
