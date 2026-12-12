import type {
  RequirementIntent,
  RequirementModality,
  VerificationCheck,
  VerificationReasonCode,
} from '../types';

export type ContextAnalysis = {
  intent: RequirementIntent;
  modality: RequirementModality;
  isQuestion: boolean;
  isExample: boolean;
  isNegative: boolean;
  isTentative: boolean;
  isConditional: boolean;
  isOptionalOrPreference: boolean;
  reasons: VerificationReasonCode[];
  checks: VerificationCheck[];
  clauseText: string;
};

const NEGATION_PATTERNS: readonly RegExp[] = [
  /\b(?:do\s+not|don['’]?t|does\s+not|doesn['’]?t|did\s+not|didn['’]?t|will\s+not|won['’]?t|should\s+not|shouldn['’]?t|can\s+not|cannot|can['’]?t|is\s+not|isn['’]?t|are\s+not|aren['’]?t)\s+(?:need|want|require|include|add|have|use|build)\b/i,
  /\b(?:no\s+need\s+(?:for|of)|not\s+needed|not\s+required|not\s+looking\s+for|skip|exclude|without)\b/i,
  // Contrastive negation: "need a contact form, not a booking system"
  /(?:^|[,;])\s*not\s+(?!now\b|yet\b|right\s+now\b|today\b)(?:a|an|the)?\s*[a-z0-9]/i,
  // Hinglish exclusions
  /\b(?:nahi\s+chahiye|nhi\s+chahiye|nahi\s+chahie|nahi\s+rakhna|nhi\s+rakhna|mat\s+rakhna|mat\s+dalna|ki\s+zar(?:oo|u)rat\s+nahi|zar(?:oo|u)rat\s+nahi|ki\s+zar(?:oo|u)rat\s+nhi|nahi\s+hona|nahi\s+dalna|mat\s+(?:banao|banana|dalo|daalo|daalna|lagao|lagana|rakho|rakhna|karo|add\s+karo)|koi\s+zar(?:oo|u)rat\s+nahi)\b/i,
];

// "no X" / "without X" right before the matched words, or "X not needed" / "X nahi chahiye"
// right after them. Scoped to the span so "need a login, no payments" negates only payments.
const SPAN_NEGATION_BEFORE =
  /(?:^|[^a-z])(?:no|without|koi\s+(?:bhi\s+)?nahi|na\s+hi)\s+(?:[a-z0-9-]+\s+){0,2}$/i;
const SPAN_NEGATION_AFTER =
  /^\s*(?:is\s+|are\s+)?(?:not\s+(?:needed|required|necessary|wanted)|(?:bhi\s+)?nahi\s+(?:chahiye|chahie|hai|hona|rakhna|dalna|lagana|banana)|nhi\s+chahiye|(?:ki\s+)?(?:koi\s+)?zar(?:oo|u)rat\s+nahi|mat\s+(?:rakhna|rakho|banao|banana|dalo|daalna|lagao)|(?:is\s+)?unnecessary|nahi(?=\s*(?:[,.;!]|$)))/i;

function isSpanNegated(fullText: string, spanStart: number, spanEnd: number): boolean {
  const { clauseStart, clauseEnd } = extractLocalClause(fullText, spanStart, spanEnd);
  const before = fullText.slice(Math.max(clauseStart, spanStart - 60), spanStart);
  const after = fullText.slice(spanEnd, Math.min(clauseEnd, spanEnd + 60));
  // The span itself may start with the negation ("no login").
  const own = fullText.slice(spanStart, spanEnd);
  // "We have no website yet" is context, not an exclusion of the project itself.
  if (/^\s*(?:website|web\s*site|site|app|online\s+presence)\b/i.test(own)) return false;
  return (
    SPAN_NEGATION_BEFORE.test(before) ||
    SPAN_NEGATION_AFTER.test(after) ||
    /^\s*(?:no|without)\s+/i.test(own) ||
    // The quote may already end with the Hinglish "no" ("Payment nahi").
    (/\s(?:nahi|nhi|nahin)\s*$/i.test(own) &&
      !/\b(?:pata|malum|maloom|decide|confirm|sure|ki|ya|abhi)\s+(?:nahi|nhi|nahin)\s*$/i.test(own))
  );
}

const TENTATIVE_PATTERNS: readonly RegExp[] = [
  /\b(?:maybe|might|possibly|perhaps|eventually|in\s+the\s+future|phase\s*2|later\s+on|we['’]?ll\s+see|not\s+sure\s+(?:if|about|yet)|uncertain|undecided|tentative)\b/i,
  // Hinglish tentative / deferred
  /\b(?:baad\s+mei?n|baad\s+me|dekh\s+lenge|dekhenge|shayad|abhi\s+decide\s+nahi|abhi\s+confirm\s+nahi)\b/i,
];

const CONDITIONAL_PATTERNS: readonly RegExp[] = [
  /\b(?:only\s+if|if\s+budget\s+permits|if\s+we\s+have(?:\s+enough)?\s+budget|if\s+possible|if\s+necessary|if\s+needed|if\s+time\s+permits|depending\s+on|provided\s+that|subject\s+to)\b/i,
  // Hinglish conditional
  /\b(?:agar\s+budget|agar\s+time|agar\s+possible|agar\s+ho\s+sake|budget\s+hua\s+toh?)\b/i,
];

const OPTIONAL_PREF_PATTERNS: readonly RegExp[] = [
  /\b(?:would\s+be\s+nice|nice\s+to\s+have|good\s+to\s+have|optional|bonus\s+if|ideally|prefer(?:ably)?)\b/i,
];

const EXAMPLE_PATTERNS: readonly RegExp[] = [
  /\b(?:for\s+example|e\.g\.|such\s+as|like\s+(?:a|an|something))\b/i,
];

const QUESTION_START_PATTERN =
  /^\s*(?:do\s+we|should\s+we|would\s+we|could\s+we|is\s+it|what\s+if|kya\s+hume|whether\s+to)\b/i;

const POLITE_REQUEST_QUESTION_PATTERN =
  /^\s*(?:can\s+you|could\s+you|would\s+you|will\s+you)\s+(?:build|make|create|design|develop|edit|redesign|help)\b/i;

/**
 * Extracts both the tight local clause (split on , ; and contrast words) and
 * the full sentence (split on . ! ? \n) so introductory markers like
 * "For example, ..." are preserved while negation stays tightly scoped.
 */
export function extractLocalClause(
  fullText: string,
  spanStart: number,
  spanEnd: number,
): { clauseText: string; sentenceText: string; clauseStart: number; clauseEnd: number } {
  if (!fullText) {
    return { clauseText: '', sentenceText: '', clauseStart: 0, clauseEnd: 0 };
  }

  const safeStart = Math.max(0, Math.min(spanStart, fullText.length));
  const safeEnd = Math.max(safeStart, Math.min(spanEnd, fullText.length));

  const sentenceSeparators = /[.!?\n]/;
  let sentStart = safeStart;
  while (sentStart > 0 && !sentenceSeparators.test(fullText[sentStart - 1]!)) {
    sentStart -= 1;
  }
  let sentEnd = safeEnd;
  while (sentEnd < fullText.length && !sentenceSeparators.test(fullText[sentEnd]!)) {
    sentEnd += 1;
  }
  if (sentEnd < fullText.length && fullText[sentEnd] === '?') {
    sentEnd += 1;
  }
  const sentenceText = fullText.slice(sentStart, sentEnd).trim();

  const separators = /[.!?\n,;]/;
  let clauseStart = safeStart;
  while (clauseStart > 0 && !separators.test(fullText[clauseStart - 1]!)) {
    clauseStart -= 1;
  }

  let clauseEnd = safeEnd;
  while (clauseEnd < fullText.length && !separators.test(fullText[clauseEnd]!)) {
    clauseEnd += 1;
  }
  if (clauseEnd < fullText.length && fullText[clauseEnd] === '?') {
    clauseEnd += 1;
  }

  // Also isolate around contrastive " but " / " however " inside the clause
  const rawClause = fullText.slice(clauseStart, clauseEnd);
  const relStart = safeStart - clauseStart;
  const relEnd = safeEnd - clauseStart;
  const contrastRegex = /\b(?:but|however|instead\s+of|rather\s+than)\b/gi;
  let localStart = 0;
  let localEnd = rawClause.length;

  for (const m of rawClause.matchAll(contrastRegex)) {
    const idx = m.index ?? 0;
    if (idx + m[0].length <= relStart) {
      localStart = Math.max(localStart, idx);
    } else if (idx >= relEnd) {
      localEnd = Math.min(localEnd, idx);
    }
  }

  const trimmed = rawClause.slice(localStart, localEnd).trim();
  return {
    clauseText: trimmed,
    sentenceText,
    clauseStart: clauseStart + localStart,
    clauseEnd: clauseStart + localEnd,
  };
}

/**
 * Analyzes clause-level polarity, modality, and contextual guardrails around
 * an evidence span inside fullText.
 */
export function inspectClauseContext(
  fullText: string,
  spanStart: number,
  spanEnd: number,
): ContextAnalysis {
  const { clauseText, sentenceText } = extractLocalClause(fullText, spanStart, spanEnd);
  const reasons: VerificationReasonCode[] = [];
  const checks: VerificationCheck[] = [];

  const isNegative =
    NEGATION_PATTERNS.some((p) => p.test(clauseText)) || isSpanNegated(fullText, spanStart, spanEnd);
  const isTentative = TENTATIVE_PATTERNS.some((p) => p.test(clauseText));
  const isConditional =
    CONDITIONAL_PATTERNS.some((p) => p.test(clauseText)) ||
    CONDITIONAL_PATTERNS.some((p) => p.test(sentenceText));
  const isOptionalOrPreference = OPTIONAL_PREF_PATTERNS.some((p) => p.test(clauseText));
  const isExample =
    EXAMPLE_PATTERNS.some((p) => p.test(clauseText)) ||
    /^\s*(?:for\s+example|e\.g\.|such\s+as)\b/i.test(sentenceText);
  const isPoliteRequest = POLITE_REQUEST_QUESTION_PATTERN.test(sentenceText);
  const isQuestion =
    !isPoliteRequest &&
    (clauseText.trim().endsWith('?') ||
      sentenceText.trim().endsWith('?') ||
      QUESTION_START_PATTERN.test(clauseText));

  let intent: RequirementIntent = 'INCLUDE';
  let modality: RequirementModality = 'REQUIRED';

  if (isNegative) {
    intent = 'EXCLUDE';
    reasons.push('NEGATION_DETECTED');
    checks.push({
      code: 'NEGATION_DETECTED',
      passed: false,
      message: 'Negation or exclusion phrase detected in local clause.',
    });
  } else if (isQuestion) {
    intent = 'UNDECIDED';
    modality = 'TENTATIVE';
    reasons.push('HUMAN_REVIEW_REQUIRED');
    checks.push({
      code: 'HUMAN_REVIEW_REQUIRED',
      passed: false,
      message: 'Statement is phrased as an open question rather than a confirmed requirement.',
    });
  }

  if (isConditional) {
    modality = 'CONDITIONAL';
    reasons.push('CONDITIONAL_REQUIREMENT');
    checks.push({
      code: 'CONDITIONAL_REQUIREMENT',
      passed: false,
      message: 'Conditional dependency detected (depends on budget, time, or approval).',
    });
  } else if (isTentative || isExample) {
    modality = 'TENTATIVE';
    reasons.push('TENTATIVE_LANGUAGE');
    checks.push({
      code: 'TENTATIVE_LANGUAGE',
      passed: false,
      message: isExample
        ? 'Illustrative example language detected rather than confirmed deliverable.'
        : 'Tentative or deferred wording detected.',
    });
  } else if (isOptionalOrPreference) {
    modality = isOptionalOrPreference && /prefer|ideally/i.test(clauseText) ? 'PREFERRED' : 'OPTIONAL';
    reasons.push('OPTIONAL_REQUIREMENT');
    checks.push({
      code: 'OPTIONAL_REQUIREMENT',
      passed: false,
      message: 'Expressed as optional or preference rather than firm requirement.',
    });
  }

  if (checks.length === 0) {
    checks.push({
      code: 'CONTEXT_MISMATCH',
      passed: true,
      message: 'No negation, tentative, conditional, or question blockers detected in local clause.',
    });
  }

  return {
    intent,
    modality,
    isQuestion,
    isExample,
    isNegative,
    isTentative,
    isConditional,
    isOptionalOrPreference,
    reasons,
    checks,
    clauseText,
  };
}

/**
 * Checks whether an AI-extracted statement contradicts the polarity of the
 * local source clause (e.g. AI outputs "Online payments required" when source
 * says "We do not need online payments").
 */
export function detectAiStatementContextMismatch(
  statement: string,
  context: ContextAnalysis,
): boolean {
  const lower = statement.toLowerCase();
  const statementClaimsExclusion =
    /\b(excluded|not\s+needed|not\s+required|no\s+|without|omitted|exclude)\b/i.test(lower);

  if (context.isNegative && !statementClaimsExclusion) {
    return true;
  }
  if (!context.isNegative && statementClaimsExclusion) {
    return true;
  }
  return false;
}
