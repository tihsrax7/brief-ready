export type DeadlineKind = 'date' | 'relative' | 'none';

export type DeadlineMatch = {
  kind: DeadlineKind;
  quote: string | null;
  isRelativeWeekday?: boolean;
};

const MONTH_PATTERN =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

const CONCRETE_DATE_PATTERNS: readonly RegExp[] = [
  // ISO date: 2026-04-15
  /\b\d{4}-\d{1,2}-\d{1,2}\b/i,
  // Day Month [Year]: 15 March, 20 December 2026, 15th of March 2026
  new RegExp(
    `\\b(?:by\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_PATTERN}(?:,?\\s+\\d{4})?\\b`,
    'i',
  ),
  // Month Day [Year]: March 15, December 20, 2026
  new RegExp(
    `\\b(?:by\\s+)?${MONTH_PATTERN}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`,
    'i',
  ),
  // Numeric slash or dash date: 3/4/2026, 15/03/26, 03-04-2026 (excludes 24/7)
  /\b(?:by\s+)?(?!24\/7\b)(?:0?[1-9]|[12]\d|3[01])[/-](?:0?[1-9]|1[0-2]|[12]\d|3[01])[/-]\d{2,4}\b/i,
  // Short numeric date with explicit deadline preposition: by 3/4, on 15/03
  /\b(?:by|before|on)\s+(?!24\/7\b)(?:0?[1-9]|[12]\d|3[01])[/-](?:0?[1-9]|1[0-2]|[12]\d|3[01])\b/i,
  // Day of week with preposition or "this": by Friday, before Monday, on Wednesday
  /\b(?:by|before|on|this)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
];

const RELATIVE_DEADLINE_PATTERNS: readonly RegExp[] = [
  /\b(?:next|this|coming)\s+(?:week|month|quarter|weekend)\b/i,
  /\b(?:in|within)\s+(?:\d+|a|an|one|two|three|four|few|couple(?:\s+of)?)\s+(?:days?|weeks?|months?)\b/i,
  /\b(?:end\s+of\s+(?:the\s+|this\s+|next\s+)?(?:week|month|quarter))\b/i,
  /\bby\s+next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  // Durations: "in like 2 weeks", "2-3 weeks", "within 10 days", "3 weeks"
  /\b(?:(?:in|within|like|about|around|approx(?:imately)?)\s+)*(?:like\s+)?\d+\s*(?:-|–|to)\s*\d+\s*(?:days?|weeks?|months?)\b/i,
  /\b(?:(?:in|within|like|about|around|approx(?:imately)?)\s+)*\d+\s*(?:days?|weeks?|months?)\b(?!\s+(?:of\s+)?(?:support|maintenance|warranty|free|trial|ago|old|experience))/i,
];

const NON_DATE_PATTERNS: readonly RegExp[] = [
  /\b(?:asap|soon|urgent|urgently|no\s+rush|whenever|right\s+away|immediately|at\s+the\s+earliest|jaldi\b(?!\s+(?:se\s+)?(?:bata|batao|batana|batado|reply|jawab|call|message|msg|quote)))\b/i,
];

export function extractDeadlineMatch(request: string): DeadlineMatch {
  if (!request.trim()) {
    return { kind: 'none', quote: null };
  }

  for (const pattern of CONCRETE_DATE_PATTERNS) {
    const match = pattern.exec(request);
    if (match) {
      const isWeekday = /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(
        match[0],
      );
      return { kind: 'date', quote: match[0], isRelativeWeekday: isWeekday };
    }
  }

  for (const pattern of RELATIVE_DEADLINE_PATTERNS) {
    const match = pattern.exec(request);
    if (match) {
      return { kind: 'relative', quote: match[0] };
    }
  }

  for (const pattern of NON_DATE_PATTERNS) {
    const match = pattern.exec(request);
    if (match) {
      return { kind: 'none', quote: match[0] };
    }
  }

  return { kind: 'none', quote: null };
}

export function classifyDeadline(request: string): DeadlineKind {
  return extractDeadlineMatch(request).kind;
}

/** Every concrete calendar date in the text, in order, without overlaps. */
export function extractAllConcreteDates(request: string): Array<{ quote: string; start: number }> {
  const hits: Array<{ quote: string; start: number; end: number }> = [];
  for (const pattern of CONCRETE_DATE_PATTERNS) {
    const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
    for (const m of request.matchAll(global)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (hits.some((h) => start < h.end && end > h.start)) continue;
      hits.push({ quote: m[0], start, end });
    }
  }
  return hits.sort((a, b) => a.start - b.start).map(({ quote, start }) => ({ quote, start }));
}
