import { sentenceAround } from './deferred';
import type { DecisionKey, ReplacedStatement, Requirement } from '../types';

/**
 * Trust checks that run after AI and rules items are merged:
 * - corrections: "Initially I said no checkout. Actually we need checkout" keeps only the later statement;
 * - current setup: "Abhi WhatsApp pe orders lete hain" describes today, not a request;
 * - content readiness: "depends on whether the photos are ready" touches content, so it is not Missing.
 */

// Words in the later sentence that say "this replaces what I said before".
const CORRECTION_LATER =
  /\b(?:actually|instead|correction|change\s+of\s+plans?|changed\s+(?:my|our)\s+minds?|on\s+second\s+thoughts?|scratch\s+that|update\s*:|let\s+me\s+correct|nahi\s+nahi|balki)\b|^\s*(?:ab|now)\b/i;
// Words in the earlier sentence that say "I am taking this back".
const RETRACTED_EARLIER =
  /\b(?:initially|originally|previously|at\s+first|(?:i|we)\s+(?:had\s+)?(?:said|mentioned|wrote|told\s+you)|earlier\s+(?:i|we)|pehle\s+(?:maine|humne|bola|kaha)|maine\s+(?:pehle\s+)?(?:kaha|bola)\s+tha|humne\s+(?:pehle\s+)?(?:kaha|bola)\s+tha)\b/i;

const VALUE_DECISIONS: ReadonlySet<string> = new Set<DecisionKey>(['budget', 'deadline', 'pages']);

function live(r: Requirement): boolean {
  return r.status !== 'MISSING' && !r.deferred && r.evidence.length > 0;
}

function overlaps(a: Requirement, b: Requirement): boolean {
  return a.evidence.some((x) =>
    b.evidence.some((y) => x.messageId === y.messageId && x.start < y.end && y.start < x.end),
  );
}

function sameSubjectDifferentClaim(a: Requirement, b: Requirement): boolean {
  if (overlaps(a, b)) return false;
  if (a.normalizedKey === b.normalizedKey && /^(?:feature|deliverable)\./.test(a.normalizedKey)) {
    return a.intent !== b.intent;
  }
  if (a.decisionKey === b.decisionKey && VALUE_DECISIONS.has(a.decisionKey)) {
    const qa = (a.evidence[0]?.quote ?? '').toLowerCase().trim();
    const qb = (b.evidence[0]?.quote ?? '').toLowerCase().trim();
    return qa !== qb;
  }
  return false;
}

/**
 * Drops statements the client took back later in the same message and returns them
 * separately, so the brief, the questions and the contradiction checks only see the
 * latest word. Plain contradictions without correction wording are left alone: those
 * still go to the client as a question.
 */
export function applyCorrections(
  requirements: Requirement[],
  messageText: string,
): { requirements: Requirement[]; replaced: ReplacedStatement[] } {
  const candidates = requirements
    .filter(live)
    .sort((x, y) => (x.evidence[0]?.start ?? 0) - (y.evidence[0]?.start ?? 0));
  const dropped = new Set<string>();
  const replaced: ReplacedStatement[] = [];

  for (let i = 0; i < candidates.length; i += 1) {
    const earlier = candidates[i]!;
    if (dropped.has(earlier.id)) continue;
    const ea = earlier.evidence[0]!;
    const earlierSentence = sentenceAround(messageText, ea.start, ea.end);
    for (let j = i + 1; j < candidates.length; j += 1) {
      const later = candidates[j]!;
      const lb = later.evidence[0]!;
      if (lb.messageId !== ea.messageId || lb.start <= ea.start) continue;
      if (!sameSubjectDifferentClaim(earlier, later)) continue;
      const laterSentence = sentenceAround(messageText, lb.start, lb.end);
      if (laterSentence === earlierSentence) continue;
      if (!CORRECTION_LATER.test(laterSentence) && !RETRACTED_EARLIER.test(earlierSentence)) continue;
      dropped.add(earlier.id);
      // Strike the whole retracted phrase: "no checkout", not just "checkout".
      const lead = /\b(?:no|not|without|don'?t\s+need|do\s+not\s+need)\s+$/i.exec(messageText.slice(Math.max(0, ea.start - 20), ea.start));
      const start = lead ? ea.start - lead[0].length : ea.start;
      replaced.push({
        messageId: ea.messageId,
        quote: messageText.slice(start, ea.end),
        start,
        end: ea.end,
        replacedBy: laterSentence.trim(),
        decisionKey: earlier.decisionKey,
      });
      break;
    }
  }

  if (dropped.size === 0) return { requirements, replaced };
  // Anything else pinned to exactly the retracted words goes too (AI and rules both read it).
  const droppedSpans = replaced;
  const out = requirements.filter((r) => {
    if (dropped.has(r.id)) return false;
    if (!live(r)) return true;
    const first = r.evidence[0]!;
    return !droppedSpans.some(
      (d) =>
        d.messageId === first.messageId &&
        first.start >= d.start &&
        first.end <= d.end &&
        r.decisionKey === d.decisionKey &&
        r.intent !== 'INCLUDE',
    );
  });
  return { requirements: out, replaced };
}

// "Currently we take orders on WhatsApp", "we already use Instagram", "abhi WhatsApp pe orders lete hain".
const HABIT_EN =
  /\b(?:currently|right\s+now|at\s+the\s+moment|as\s+of\s+now|these\s+days)\b[^.!?\n]*\b(?:we|i)\s+(?:use|take|get|run|have|do|sell|manage|handle|send|receive|accept|book|post)\b|\b(?:we|i)\s+(?:currently|already|usually|normally|now)\s+(?:use|take|get|run|have|do|sell|manage|handle|send|receive|accept|book|post)\b/i;
const HABIT_HI =
  /\b(?:abhi|filhaal|filhal|abhi\s+tak|ab\s+tak|aajkal|aaj\s+kal|currently)\b[^.!?\n]*\b[a-z]+(?:te|ti)\s+(?:hain|hai|hai|he|h)\b/i;
// "chahte hain" (we want), "sochte hain" (we think) are wishes, not habits.
const WISH = /\b(?:chahiye|chahte|chahti|chahenge|chaiye|banana|banwana|banwani|want|need|would\s+like)\b/i;

export function describesCurrentSetup(sentence: string): boolean {
  if (WISH.test(sentence)) return false;
  return HABIT_EN.test(sentence) || HABIT_HI.test(sentence);
}

/**
 * A feature quoted from a sentence about what the client does today is not a request yet:
 * the freelancer still has to ask whether the new site keeps it or replaces it.
 */
export function markCurrentSetup(requirements: Requirement[], messageText: string): Requirement[] {
  return requirements.map((raw) => {
    // The AI sometimes files "Current setup: WhatsApp orders" under hosting or purpose;
    // what a client does today is a feature question.
    const req: Requirement =
      raw.decisionKey !== 'features' &&
      raw.origin === 'AI' &&
      raw.status !== 'MISSING' &&
      /^current\s+setup\b/i.test(raw.statement)
        ? { ...raw, decisionKey: 'features' }
        : raw;
    if (
      req.decisionKey !== 'features' ||
      req.status === 'MISSING' ||
      req.intent === 'EXCLUDE' ||
      req.deferred ||
      req.origin === 'USER'
    ) {
      return req;
    }
    const span = req.evidence[0];
    if (!span) return req;
    const sentence = sentenceAround(messageText, span.start, span.end);
    if (!describesCurrentSetup(sentence)) return req;
    return {
      ...req,
      status: 'UNCLEAR',
      intent: 'UNDECIDED',
      modality: 'TENTATIVE',
      currentSetup: true,
      statement: `Current setup, not a request yet: ${span.quote}`,
      verification: {
        state: 'PARTIAL',
        reasons: Array.from(new Set([...req.verification.reasons, 'CURRENT_PRACTICE' as const])),
        checks: [
          ...req.verification.checks,
          {
            code: 'CURRENT_PRACTICE',
            passed: false,
            message: 'The client describes what they do today. Ask whether the new site keeps it or replaces it.',
          },
        ],
      },
    };
  });
}

const CONTENT_READY =
  /\b(?:the\s+)?(?:photos?|pictures?|pics|images?|content|copy|logo|menu\s+card|videos?)\s+(?:are|is|will\s+be|ho\s+jaye(?:n|ngi|nge)?|aa\s+jaye(?:n|ngi|nge)?)?\s*(?:ready|taiyaar|tayyar|aa\s+jaye(?:n|ngi|nge)?|mil\s+jaye(?:n|ngi|nge)?)\b/i;

/**
 * "The date depends on whether the photos are ready" says something about content, so
 * Content owner is Unclear (who provides them, and when?), not Missing.
 */
export function markContentReadiness(
  requirements: Requirement[],
  messageText: string,
  messageId: string,
): Requirement[] {
  const hasContent = requirements.some(
    (r) => r.decisionKey === 'content_owner' && r.status !== 'MISSING',
  );
  if (hasContent) return requirements;
  const m = CONTENT_READY.exec(messageText);
  if (!m) return requirements;
  const quote = m[0].trim();
  const start = m.index + m[0].indexOf(quote);
  const added: Requirement = {
    id: `${messageId}-content-readiness`,
    decisionKey: 'content_owner',
    statement: 'Content readiness mentioned (who provides it, and when, is unclear)',
    normalizedKey: 'content.readiness',
    status: 'UNCLEAR',
    intent: 'UNDECIDED',
    modality: 'CONDITIONAL',
    evidence: [{ messageId, quote, start, end: start + quote.length }],
    verification: {
      state: 'PARTIAL',
      reasons: ['HUMAN_REVIEW_REQUIRED'],
      checks: [
        {
          code: 'HUMAN_REVIEW_REQUIRED',
          passed: false,
          message: 'The client mentions content being ready, but not who provides it or when.',
        },
      ],
    },
    origin: 'RULES',
    dependencies: [],
  };
  const withoutMissing = requirements.filter(
    (r) => !(r.decisionKey === 'content_owner' && r.status === 'MISSING'),
  );
  return [...withoutMissing, added];
}

const PHASE_SCOPE =
  /\b(?:for\s+)?(?:phase\s*(?:1|one|i)\b|first\s+phase|pehl[ae]\s+phase|v1\b|mvp\b|first\s+version|initial\s+version)/i;

/**
 * "₹30k max for phase 1" is a ceiling for phase 1, not for the whole project.
 * Keeps that scope in the budget label so it is not read as the full budget.
 */
export function markPhaseScopedBudget(requirements: Requirement[], messageText: string): Requirement[] {
  return requirements.map((req) => {
    if (req.decisionKey !== 'budget' || req.status === 'MISSING') return req;
    const span = req.evidence[0];
    if (!span || span.messageId === undefined) return req;
    const sentence = sentenceAround(messageText, span.start, span.end);
    const m = PHASE_SCOPE.exec(sentence);
    if (!m || /phase|v1|mvp|version/i.test(req.statement)) return req;
    return { ...req, statement: `${req.statement} (${m[0].replace(/^for\s+/i, '').trim()} only)` };
  });
}

/** Phase wording next to a budget ("₹30k max for phase 1"), if any. */
export function phaseScopeOf(sentence: string): string | null {
  return PHASE_SCOPE.exec(sentence)?.[0]?.replace(/^for\s+/i, '').trim() ?? null;
}

// "Our competitor has customer accounts", "their site has a blog".
const OTHER_SITE =
  /\b(?:competitors?|competition|rivals?|their\s+(?:site|website|app|store)|other\s+(?:sites?|websites?|apps?)|(?:dusr[ie]|doosr[ie])\s+(?:site|website|shop))\b/i;

/**
 * Features named only as something another business has are a reference, not a request.
 * They stay visible (Unclear, with the quote) so the freelancer can ask "now, later or never?".
 */
export function markReferenceFeatures(requirements: Requirement[], messageText: string): Requirement[] {
  return requirements.map((req) => {
    if (
      req.decisionKey !== 'features' ||
      req.status === 'MISSING' ||
      req.intent === 'EXCLUDE' ||
      req.deferred ||
      req.currentSetup ||
      req.origin === 'USER'
    ) {
      return req;
    }
    const span = req.evidence[0];
    if (!span) return req;
    const sentence = sentenceAround(messageText, span.start, span.end);
    if (!OTHER_SITE.test(sentence) || WISH.test(sentence)) return req;
    return {
      ...req,
      status: 'UNCLEAR',
      intent: 'UNDECIDED',
      modality: 'TENTATIVE',
      referenceOnly: true,
      statement: `Seen on another site, not requested: ${span.quote}`,
    };
  });
}
