import { extractLocalClause } from '../evidence/context';
import type { Requirement } from '../types';

/**
 * Wording that pushes a feature to a later phase rather than leaving it open:
 * "login later", "phase 2", "Login baad mein dekhenge", "abhi nahi".
 * Plain hedges such as "maybe" stay UNCLEAR, because the client has not decided.
 */
const DEFERRAL_PATTERNS: readonly RegExp[] = [
  /\blater\b/i,
  /\b(?:in\s+)?(?:phase|stage|version)\s*(?:2|two|ii)\b/i,
  /\b(?:next|second|later|future)\s+(?:phase|stage|version|release)\b/i,
  /\bin\s+(?:the\s+)?future\b/i,
  /\bdown\s+the\s+line\b/i,
  /\bnot\s+(?:right\s+)?now\b/i,
  /\bba+d\s*m(?:ei?n|e|ai)\b/i,
  /\bba+d\s+(?:mein|me|m)?\s*(?:dekhte|dekhenge|dekh\s+lenge|karenge|krenge|add\s+karenge|sochenge)\b/i,
  /\b(?:agle|next|dusre|doosre)\s+(?:phase|version|stage)\b/i,
  /\babhi\s+(?:ke\s+liye\s+)?nahi\b/i,
  // "Payments can wait", "hold off on login"
  /\bcan\s+wait\b/i,
  /\bhold\s+off\b/i,
];

const NOT_NOW = /\b(?:abhi|for\s+now|right\s+now|now|yet|filhaal|filhal|is\s+baar|this\s+time)\b/i;

export function sentenceAround(text: string, start: number, end: number): string {
  const before = text.slice(0, start);
  const from = Math.max(before.lastIndexOf('.'), before.lastIndexOf('!'), before.lastIndexOf('?'), before.lastIndexOf('\n')) + 1;
  const after = text.slice(end).search(/[.!?\n]/);
  const to = after === -1 ? text.length : end + after;
  return text.slice(from, to);
}

export function isDeferredWording(text: string): boolean {
  return DEFERRAL_PATTERNS.some((p) => p.test(text));
}

/**
 * Marks feature requirements whose own clause defers them ("Login baad mein dekhenge")
 * as deferred: a settled "not in this phase" decision. They then stay out of the
 * feature evidence and the feature questions, and show under later-phase items.
 */
export function markDeferredFeatures(requirements: Requirement[], messageText: string): Requirement[] {
  return requirements.map((req) => {
    if (
      req.decisionKey !== 'features' ||
      req.deferred ||
      req.status === 'MISSING' ||
      req.origin === 'USER'
    ) {
      return req;
    }
    const span = req.evidence[0];
    if (!span) return req;
    const { clauseText } = extractLocalClause(messageText, span.start, span.end);
    if (req.intent === 'EXCLUDE') {
      // "login abhi mat banao, baad me dekhte hai" / "no login for now, maybe later":
      // a "not now" plus a "later" in the same sentence is a deferral, not a hard no.
      const sentence = sentenceAround(messageText, span.start, span.end);
      if (!NOT_NOW.test(sentence) || !isDeferredWording(sentence)) return req;
    } else if (!isDeferredWording(clauseText)) {
      return req;
    }
    return {
      ...req,
      // Settled for now (no question needed), but not part of the current scope.
      status: 'CONFIRMED',
      intent: 'UNDECIDED',
      modality: 'TENTATIVE',
      deferred: true,
      statement: `Deferred to a later phase: ${span.quote}`,
    };
  });
}
