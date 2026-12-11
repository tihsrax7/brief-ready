import { formatCreativeLines, isKitEmpty } from './creative';
import { PROJECT_TEMPLATES } from './templates';
import type {
  AmbiguityScenario,
  CreativeKit,
  DecisionKey,
  Item,
  ProjectCategory,
  ReadinessReport,
  Requirement,
  ScopeChangeNotice,
  ScopeRisk,
  SmartQuestion,
  Status,
} from './types';

export type ChecklistItem = {
  id: string;
  label: string;
  confirmed: boolean;
};

export type Brief = {
  Project: string;
  Pages: string;
  Features: string;
  Content: string;
  Deadline: string;
  Budget: string;
  Hosting: string;
  'Done when': string;
  checklist: ChecklistItem[];
};

export type BriefEntry = {
  id: string;
  statement: string;
  quote: string | null;
  decisionKey: DecisionKey | 'other';
  note?: string;
};

export type ProfessionalBrief = Brief & {
  projectCategory: string;
  readiness: ReadinessReport;
  confirmedClientScope: BriefEntry[];
  userProposals: BriefEntry[];
  explicitExclusions: BriefEntry[];
  conditionalOrPending: BriefEntry[];
  openDecisions: Array<{ decisionKey: DecisionKey; status: Status; label: string }>;
  conditionalChecklist: ChecklistItem[];
  scopeChanges: ScopeChangeNotice[];
  risks: ScopeRisk[];
  ambiguities: AmbiguityScenario[];
  clarificationQuestions: SmartQuestion[];
  /** What the client shared about their brand and the look they like, as they wrote it. */
  brandAndInspiration: string[];
};

export const TO_BE_CONFIRMED = 'To be confirmed';

function summarizeConfirmed(items: Item[], decision: DecisionKey, decisionStatus: Status): string {
  if (decisionStatus === 'MISSING') {
    return TO_BE_CONFIRMED;
  }

  const confirmed = items.filter((item) => item.decision === decision && item.status === 'CONFIRMED');
  if (confirmed.length === 0) {
    return TO_BE_CONFIRMED;
  }

  return confirmed.map((item) => item.quote ?? item.label).join('; ');
}

function summarizeConfirmedRequirements(
  requirements: Requirement[],
  decision: DecisionKey,
  decisionStatus: Status,
): string {
  if (decisionStatus === 'MISSING') {
    return TO_BE_CONFIRMED;
  }

  const confirmed = requirements.filter(
    (r) =>
      r.decisionKey === decision &&
      r.status === 'CONFIRMED' &&
      r.intent === 'INCLUDE' &&
      r.origin !== 'USER' &&
      !r.introducedAfterBaseline,
  );
  if (confirmed.length === 0) {
    return TO_BE_CONFIRMED;
  }

  return confirmed.map((r) => r.evidence[0]?.quote ?? r.statement).join('; ');
}

export function buildBrief(items: Item[], decisions: Record<DecisionKey, Status>): Brief {
  const featureItems = items.filter((item) => item.decision === 'features' && item.status !== 'MISSING');
  const pageItems = items.filter((item) => item.decision === 'pages' && item.status === 'CONFIRMED');

  const checklist: ChecklistItem[] = [];

  for (const item of pageItems) {
    checklist.push({
      id: `chk-${item.id}`,
      label: `Page: ${item.quote ?? item.label}`,
      confirmed: true,
    });
  }

  for (const item of featureItems) {
    const text = item.quote ?? item.label;
    const isExcluded = item.note?.toLowerCase().includes('exclusion');
    if (isExcluded) {
      continue;
    }
    if (item.status === 'CONFIRMED') {
      checklist.push({
        id: `chk-${item.id}`,
        label: text,
        confirmed: true,
      });
    } else {
      checklist.push({
        id: `chk-${item.id}`,
        label: `${text} (scope to be confirmed)`,
        confirmed: false,
      });
    }
  }

  if (checklist.length === 0) {
    checklist.push({
      id: 'chk-tbc',
      label: 'Deliverables to be confirmed',
      confirmed: false,
    });
  }

  return {
    Project: summarizeConfirmed(items, 'purpose', decisions.purpose),
    Pages: summarizeConfirmed(items, 'pages', decisions.pages),
    Features: summarizeConfirmed(items, 'features', decisions.features),
    Content: summarizeConfirmed(items, 'content_owner', decisions.content_owner),
    Deadline: summarizeConfirmed(items, 'deadline', decisions.deadline),
    Budget: summarizeConfirmed(items, 'budget', decisions.budget),
    Hosting: summarizeConfirmed(items, 'hosting_domain', decisions.hosting_domain),
    'Done when': summarizeConfirmed(items, 'done_criteria', decisions.done_criteria),
    checklist,
  };
}

export function buildProfessionalBrief(params: {
  requirements: Requirement[];
  decisions: Record<DecisionKey, Status>;
  projectCategory: ProjectCategory;
  readiness: ReadinessReport;
  risks: ScopeRisk[];
  ambiguities: AmbiguityScenario[];
  scopeChanges: ScopeChangeNotice[];
  questions: SmartQuestion[];
  creative?: CreativeKit | null;
}): ProfessionalBrief {
  const {
    requirements,
    decisions,
    projectCategory,
    readiness,
    risks,
    ambiguities,
    scopeChanges,
    questions,
  } = params;

  const template = PROJECT_TEMPLATES[projectCategory];

  const toEntry = (r: Requirement): BriefEntry => ({
    id: r.id,
    statement: r.statement,
    quote: r.evidence[0]?.quote ?? r.unverifiedQuote ?? null,
    decisionKey: r.decisionKey,
    ...(r.verification.reasons.length > 0
      ? { note: r.verification.reasons.join(', ') }
      : {}),
  });

  const confirmedClientScope = requirements
    .filter(
      (r) =>
        r.status === 'CONFIRMED' &&
        r.intent === 'INCLUDE' &&
        r.origin !== 'USER' &&
        !r.userProposed &&
        !r.introducedAfterBaseline,
    )
    .map(toEntry);

  const userProposals = requirements
    .filter((r) => (r.origin === 'USER' || r.userProposed) && r.status !== 'MISSING')
    .map(toEntry);

  const explicitExclusions = requirements
    .filter((r) => r.intent === 'EXCLUDE' && r.status !== 'MISSING')
    .map(toEntry);

  const conditionalOrPending = requirements
    .filter(
      (r) =>
        r.status !== 'MISSING' &&
        r.intent !== 'EXCLUDE' &&
        (r.status === 'UNCLEAR' ||
          r.modality === 'CONDITIONAL' ||
          r.modality === 'TENTATIVE' ||
          r.introducedAfterBaseline),
    )
    .map(toEntry);

  const openDecisions = (Object.keys(decisions) as DecisionKey[])
    .filter((k) => decisions[k] !== 'CONFIRMED')
    .map((k) => ({
      decisionKey: k,
      status: decisions[k],
      label: template.decisionDisplayNames[k],
    }));

  // Confirmed deliverables checklist excludes negated, unsupported, tentative, and hypothetical items
  const checklist: ChecklistItem[] = [];
  for (const r of requirements) {
    if (
      r.status === 'CONFIRMED' &&
      r.intent === 'INCLUDE' &&
      r.origin !== 'USER' &&
      !r.introducedAfterBaseline &&
      (r.decisionKey === 'pages' || r.decisionKey === 'features')
    ) {
      checklist.push({
        id: `chk-${r.id}`,
        label: r.evidence[0]?.quote ?? r.statement,
        confirmed: true,
      });
    }
  }

  if (checklist.length === 0) {
    checklist.push({
      id: 'chk-tbc',
      label: 'Confirmed deliverables to be finalized after client clarification',
      confirmed: false,
    });
  }

  const conditionalChecklist: ChecklistItem[] = conditionalOrPending
    .filter((r) => r.decisionKey === 'features' || r.decisionKey === 'pages')
    .map((r) => ({
      id: `cond-${r.id}`,
      label: `${r.quote ?? r.statement} (pending confirmation)`,
      confirmed: false,
    }));

  const brandAndInspiration =
    params.creative && !isKitEmpty(params.creative) ? formatCreativeLines(params.creative) : [];

  return {
    brandAndInspiration,
    Project: summarizeConfirmedRequirements(requirements, 'purpose', decisions.purpose),
    Pages: summarizeConfirmedRequirements(requirements, 'pages', decisions.pages),
    Features: summarizeConfirmedRequirements(requirements, 'features', decisions.features),
    Content: summarizeConfirmedRequirements(requirements, 'content_owner', decisions.content_owner),
    Deadline: summarizeConfirmedRequirements(requirements, 'deadline', decisions.deadline),
    Budget: summarizeConfirmedRequirements(requirements, 'budget', decisions.budget),
    Hosting: summarizeConfirmedRequirements(requirements, 'hosting_domain', decisions.hosting_domain),
    'Done when': summarizeConfirmedRequirements(
      requirements,
      'done_criteria',
      decisions.done_criteria,
    ),
    checklist,
    projectCategory: template.label,
    readiness,
    confirmedClientScope,
    userProposals,
    explicitExclusions,
    conditionalOrPending,
    openDecisions,
    conditionalChecklist,
    scopeChanges,
    risks,
    ambiguities,
    clarificationQuestions: questions,
  };
}
