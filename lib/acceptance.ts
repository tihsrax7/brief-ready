import type { AcceptanceCriterionItem, Requirement, VagueSpan } from './types';

const SUBJECTIVE_PATTERN =
  /\b(?:fast|speed|modern|clean|nice|professional|good\s+ux|user[-\s]?friendly|beautiful|minimal|premium|smooth|achha|accha|acha|badhiya)\b/i;

/**
 * Separates confirmed measurable acceptance criteria from subjective preferences,
 * non-functional requirements without targets, and developer-proposed verification tests.
 */
export function analyzeAcceptanceCriteria(
  requirements: Requirement[],
  vague: VagueSpan[],
): AcceptanceCriterionItem[] {
  const items: AcceptanceCriterionItem[] = [];
  const seen = new Set<string>();

  for (const req of requirements) {
    if (req.status === 'MISSING' || req.intent === 'EXCLUDE') continue;
    const quote = req.evidence[0]?.quote ?? req.unverifiedQuote;
    const text = `${req.statement} ${quote ?? ''}`;

    if (req.decisionKey === 'done_criteria') {
      const isSubjectiveOnly = SUBJECTIVE_PATTERN.test(text) && !/\b(?:approve|sign\s*off|mobile|responsive|test|when|once|jab)\b/i.test(text);
      const item: AcceptanceCriterionItem = {
        id: `ac-${req.id}`,
        kind: isSubjectiveOnly
          ? 'SUBJECTIVE_PREFERENCE'
          : req.status === 'CONFIRMED'
            ? 'CLIENT_CONFIRMED'
            : 'NON_FUNCTIONAL',
        statement: req.statement,
        ...(quote ? { quote } : {}),
        measurable: !isSubjectiveOnly && req.status === 'CONFIRMED',
        adopted: req.status === 'CONFIRMED' && !isSubjectiveOnly,
        requiresClientConfirmation: req.status !== 'CONFIRMED' || isSubjectiveOnly,
      };
      items.push(item);
      seen.add(item.statement.toLowerCase());
      continue;
    }

    if (SUBJECTIVE_PATTERN.test(text) && req.decisionKey !== 'purpose') {
      const key = `subj:${quote ?? req.statement}`.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        items.push({
          id: `ac-subj-${req.id}`,
          kind: 'SUBJECTIVE_PREFERENCE',
          statement: `Subjective quality preference (“${quote ?? req.statement}”) — agree on a measurable check before sign-off.`,
          ...(quote ? { quote } : {}),
          measurable: false,
          adopted: false,
          requiresClientConfirmation: true,
        });
      }
    }
  }

  for (const v of vague) {
    if (SUBJECTIVE_PATTERN.test(v.word)) {
      const key = `vague:${v.word.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        items.push({
          id: `ac-vague-${v.start}`,
          kind: 'NON_FUNCTIONAL',
          statement: `Unbounded quality phrase “${v.word}” — define concrete acceptance check (do not invent arbitrary speed/score numbers).`,
          quote: v.word,
          measurable: false,
          adopted: false,
          requiresClientConfirmation: true,
        });
      }
    }
  }

  // Generate concrete proposed verification checks based on requested features
  const hasOrdering = requirements.some(
    (r) =>
      r.intent === 'INCLUDE' &&
      !r.deferred &&
      (r.normalizedKey.startsWith('feature.whatsapp_ordering') ||
        r.normalizedKey.startsWith('feature.online_payments') ||
        r.normalizedKey.startsWith('feature.ordering')),
  );
  const hasContactOrForm = requirements.some(
    (r) =>
      r.intent === 'INCLUDE' &&
      !r.deferred &&
      /contact|form|inquiry|enquiry|booking/i.test(`${r.normalizedKey} ${r.statement}`),
  );
  const hasPages = requirements.some(
    (r) => r.decisionKey === 'pages' && r.status !== 'MISSING' && r.intent !== 'EXCLUDE',
  );

  if (hasPages) {
    items.push({
      id: 'ac-proposed-nav',
      kind: 'PROPOSED_TEST',
      statement: 'All confirmed pages and navigation links load cleanly without broken routes.',
      measurable: true,
      adopted: false,
      requiresClientConfirmation: true,
    });
  }
  if (hasContactOrForm) {
    items.push({
      id: 'ac-proposed-form',
      kind: 'PROPOSED_TEST',
      statement: 'Form submissions deliver reliably to the agreed email address or WhatsApp target.',
      measurable: true,
      adopted: false,
      requiresClientConfirmation: true,
    });
  }
  if (hasOrdering) {
    items.push({
      id: 'ac-proposed-ordering',
      kind: 'PROPOSED_TEST',
      statement: 'End-to-end ordering workflow completes and records/sends order details as agreed.',
      measurable: true,
      adopted: false,
      requiresClientConfirmation: true,
    });
  }
  items.push({
    id: 'ac-proposed-responsive',
    kind: 'PROPOSED_TEST',
    statement: 'Confirmed screens are usable across mobile (375px) and desktop viewports with no clipped controls.',
    measurable: true,
    adopted: false,
    requiresClientConfirmation: true,
  });

  return items;
}
