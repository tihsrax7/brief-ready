import { ANSWER_LABELS } from '../answer-link';
import { verifyCandidateToRequirement } from '../evidence/verify';
import { buildVerifiedRequirementsReview } from '../merge';
import { createAnalysisTrace } from '../trace';
import type {
  ClarificationQuestion,
  ClientAnswerValue,
  ClientResponse,
  DecisionKey,
  ProjectWorkspaceState,
  QuestionOption,
  QuestionType,
  Requirement,
  SmartQuestion,
} from '../types';
import { applyClientReplyToWorkspace } from '../workspace';

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

function toOptions(labels: string[]): QuestionOption[] {
  return labels.map((label, idx) => ({
    id: `opt-${idx + 1}-${slugifyId(label) || idx}`,
    label,
    value: label,
  }));
}

function inferPortalType(q: SmartQuestion): {
  type: QuestionType;
  options?: QuestionOption[];
} {
  if (q.options && q.options.length > 0) {
    return { type: 'SINGLE_CHOICE', options: toOptions(q.options) };
  }
  switch (q.decision) {
    case 'budget':
      return { type: 'CURRENCY' };
    case 'deadline':
      return { type: 'DATE' };
    case 'pages':
      return {
        type: 'TEXT',
        options: toOptions(['1 page (single-page)', '4 pages', '5 pages', 'Custom page list']),
      };
    case 'content_owner':
      return {
        type: 'SINGLE_CHOICE',
        options: toOptions(
          q.language === 'hinglish'
            ? [
                'Text aur photos sab client denge',
                'Photos client denge, text freelancer likhenge',
                'Content aur photos freelancer arrange karenge',
              ]
            : [
                'Client will provide all text copy and photos',
                'Client sends photos, freelancer writes text copy',
                'Freelancer handles both copywriting and assets',
              ],
        ),
      };
    case 'hosting_domain':
      return {
        type: 'SINGLE_CHOICE',
        options: toOptions(
          q.language === 'hinglish'
            ? [
                'Domain aur hosting client ke paas hai',
                'Domain client ke paas hai, hosting freelancer arrange karega',
                'Domain aur hosting dono freelancer arrange karega',
              ]
            : [
                'Client already owns domain and hosting',
                'Client owns domain, freelancer arranges hosting',
                'Freelancer sets up both domain and hosting',
              ],
        ),
      };
    case 'done_criteria':
      return {
        type: 'MULTIPLE_CHOICE',
        options: toOptions(
          q.language === 'hinglish'
            ? [
                'Mobile aur desktop pe sahi chale',
                'Saare forms / order flow test ho jayein',
                'Client final staging preview approve kare',
              ]
            : [
                'Works smoothly on mobile and desktop',
                'All forms / ordering flows tested end-to-end',
                'Client signs off on staging preview',
              ],
        ),
      };
    default:
      return { type: 'TEXT' };
  }
}

function mapPriority(priorityRank: number, q: SmartQuestion): ClarificationQuestion['priority'] {
  if (
    q.questionType === 'CONFLICT_RESOLUTION' ||
    q.questionType === 'SCOPE_CHANGE_CONFIRMATION' ||
    priorityRank <= 2
  ) {
    return 'CRITICAL';
  }
  if (priorityRank <= 5) return 'HIGH';
  return 'NORMAL';
}

const ONLINE_PAYMENT_TRIGGER_VALUES = [
  'Online payment on the site',
  'Full online payment checkout',
  'Online payment at launch',
];

/**
 * Converts SmartQuestion[] from the intelligence engine into typed, conditional
 * ClarificationQuestion[] records suitable for the interactive client portal.
 */
export function buildClarificationQuestions(params: {
  projectId: string;
  revisionId: string;
  workspace: ProjectWorkspaceState;
}): ClarificationQuestion[] {
  const { projectId, revisionId, workspace } = params;
  const out: ClarificationQuestion[] = [];
  let rank = 1;

  for (const sq of workspace.questions) {
    const inferred = inferPortalType(sq);
    const q: ClarificationQuestion = {
      id: `${projectId}-${revisionId}-${sq.id}`,
      projectId,
      revisionId,
      text: sq.text,
      type: inferred.type,
      required: false,
      ...(inferred.options ? { options: inferred.options } : {}),
      requirementIds: sq.linkedRequirementIds,
      decisionKeys: [sq.decision],
      priority: mapPriority(rank, sq),
      priorityRank: rank,
      status: 'OPEN',
      whyItMatters: sq.priorityReason,
      language: sq.language,
      allowsUndecided: true,
    };
    out.push(q);
    rank += 1;

    // Conditional child questions when ordering/payment parent question is present.
    const hasOnlinePaymentOption =
      inferred.options?.some((opt) => ONLINE_PAYMENT_TRIGGER_VALUES.includes(opt.value)) ?? false;

    if (hasOnlinePaymentOption) {
      out.push({
        id: `${projectId}-${revisionId}-${sq.id}-payment-currency`,
        projectId,
        revisionId,
        text:
          sq.language === 'hinglish'
            ? 'Online payments ke liye kaunsi currency aur gateway (jaise Razorpay ya Stripe) chahiye?'
            : 'Which currencies and payment provider (for example Razorpay or Stripe) are required for online payments?',
        type: 'TEXT',
        required: false,
        requirementIds: sq.linkedRequirementIds,
        decisionKeys: ['features'],
        priority: 'HIGH',
        priorityRank: rank,
        dependsOn: [
          {
            parentQuestionId: q.id,
            inValues: ONLINE_PAYMENT_TRIGGER_VALUES,
          },
        ],
        status: 'OPEN',
        whyItMatters:
          'Only needed if customers pay directly on the website; determines gateway integration and fees.',
        language: sq.language,
        allowsUndecided: true,
      });
      rank += 1;

      out.push({
        id: `${projectId}-${revisionId}-${sq.id}-payment-refunds`,
        projectId,
        revisionId,
        text:
          sq.language === 'hinglish'
            ? 'Order cancel ya refund ka process kaun handle karega?'
            : 'Who handles order cancellations and payment refunds?',
        type: 'SINGLE_CHOICE',
        required: false,
        options: toOptions([
          'Client handles refunds manually in payment dashboard',
          'Automated refund workflow required on site',
          'No refunds / custom policy',
        ]),
        requirementIds: sq.linkedRequirementIds,
        decisionKeys: ['features', 'done_criteria'],
        priority: 'NORMAL',
        priorityRank: rank,
        dependsOn: [
          {
            parentQuestionId: q.id,
            inValues: ONLINE_PAYMENT_TRIGGER_VALUES,
          },
        ],
        status: 'OPEN',
        whyItMatters: 'Clarifies whether automated refund workflows are in Phase 1 scope.',
        language: sq.language,
        allowsUndecided: true,
      });
      rank += 1;
    }
  }

  return out;
}

/** Formats a single structured client answer into a canonical label line for reply verification. */
export function formatStructuredAnswerLine(
  question: ClarificationQuestion,
  value: string | string[] | number | boolean,
  structured?: ClientAnswerValue,
): { line: string | null; undecided: boolean } {
  if (structured?.undecided || structured?.budgetMode === 'UNDECIDED') {
    return { line: null, undecided: true };
  }

  const primaryDecision: DecisionKey = question.decisionKeys[0] ?? 'features';
  const label = ANSWER_LABELS[primaryDecision];

  if (question.type === 'CURRENCY' && structured) {
    const cur = structured.currency ?? '₹';
    // The client may type the amount in the free-text box instead of the number box.
    if (structured.amount === undefined && structured.budgetMode !== 'RANGE') {
      const typed = new Set(
        [structured.text, typeof value === 'string' ? value : '']
          .map((t) => (t ?? '').replace(/[₹$€£,\s]|rs\.?|inr/gi, ''))
          .filter(Boolean),
      );
      const only = typed.size === 1 ? [...typed][0]!.match(/^(\d+(?:\.\d+)?)(k)?$/i) : null;
      if (only) {
        const n = Math.round(Number(only[1]) * (only[2] ? 1000 : 1));
        if (Number.isFinite(n) && n > 0) structured = { ...structured, amount: n };
      }
    }
    if (structured.budgetMode === 'RANGE' && structured.amount !== undefined && structured.rangeMax !== undefined) {
      return {
        line: `${label}: ${cur}${structured.amount} to ${cur}${structured.rangeMax}.`,
        undecided: false,
      };
    }
    if (structured.budgetMode === 'MAX' && structured.amount !== undefined) {
      return {
        line: `${label}: max ${cur}${structured.amount}.`,
        undecided: false,
      };
    }
    if (structured.amount !== undefined) {
      return {
        line: `${label}: ${cur}${structured.amount} fixed.`,
        undecided: false,
      };
    }
  }

  if (question.type === 'DATE') {
    const dateVal = structured?.date?.trim() || (typeof value === 'string' ? value.trim() : '');
    if (!dateVal || /^not\s+decided$/i.test(dateVal)) {
      return { line: null, undecided: true };
    }
    return { line: `${label}: launch by ${dateVal}.`, undecided: false };
  }

  if (Array.isArray(value)) {
    const cleaned = value.map((v) => v.trim()).filter(Boolean);
    if (cleaned.length === 0) return { line: null, undecided: true };
    const extra = structured?.text?.trim();
    const combined = extra ? `${cleaned.join(', ')}. ${extra}` : cleaned.join(', ');
    return { line: `${label}: ${combined}.`, undecided: false };
  }

  if (typeof value === 'boolean') {
    return { line: `${label}: ${value ? 'Yes' : 'No'}.`, undecided: false };
  }

  const str = String(value).trim().replace(/\s+/g, ' ');
  const extra = structured?.text?.trim().replace(/\s+/g, ' ');
  // The typed text often is the value itself: never send it twice.
  const combined = [str, extra && extra !== str ? extra : ''].filter(Boolean).join('. ');
  if (!combined || /^(?:not\s+decided|undecided|skip|unsure)$/i.test(combined)) {
    return { line: null, undecided: true };
  }
  return { line: `${label}: ${combined}.`.replace(/\.\.$/, '.'), undecided: false };
}

function buildDirectRequirementForAnswer(
  question: ClarificationQuestion,
  lineText: string,
  fullReplyText: string,
  messageId: string,
  index: number,
  structured?: ClientAnswerValue,
): Requirement | null {
  const decision = question.decisionKeys[0] ?? 'features';
  const spanStart = fullReplyText.indexOf(lineText);
  const quote = lineText.replace(/\.$/, '');
  const body = quote.replace(/^[A-Za-z\s]+:\s*/, '').trim();

  if (decision === 'content_owner') {
    if (/client\s+will\s+provide\s+all|client\s+denge|client\s+provides/i.test(body)) {
      return verifyCandidateToRequirement(
        {
          id: `${messageId}-portal-content-${index}`,
          decision: 'content_owner',
          status: 'CONFIRMED',
          label: `Content ownership: ${body}`,
          quote: body,
          source: 'rules',
        },
        { messageId, messageText: fullReplyText, spanStart: spanStart >= 0 ? spanStart : undefined },
      );
    }
    if (/freelancer\s+handles|client\s+sends\s+photos.*freelancer\s+writes/i.test(body)) {
      return verifyCandidateToRequirement(
        {
          id: `${messageId}-portal-content-${index}`,
          decision: 'content_owner',
          status: 'CONFIRMED',
          label: `Content ownership: ${body}`,
          quote: body,
          source: 'rules',
        },
        { messageId, messageText: fullReplyText, spanStart: spanStart >= 0 ? spanStart : undefined },
      );
    }
  }

  if (decision === 'hosting_domain') {
    if (/client\s+already\s+owns|freelancer\s+sets\s+up|freelancer\s+arranges|client\s+owns\s+domain/i.test(body)) {
      return verifyCandidateToRequirement(
        {
          id: `${messageId}-portal-hosting-${index}`,
          decision: 'hosting_domain',
          status: 'CONFIRMED',
          label: `Hosting/domain: ${body}`,
          quote: body,
          source: 'rules',
        },
        { messageId, messageText: fullReplyText, spanStart: spanStart >= 0 ? spanStart : undefined },
      );
    }
  }

  if (decision === 'done_criteria') {
    return verifyCandidateToRequirement(
      {
        id: `${messageId}-portal-done-${index}`,
        decision: 'done_criteria',
        status: 'CONFIRMED',
        label: `Done criteria: ${body}`,
        quote: body,
        source: 'rules',
      },
      { messageId, messageText: fullReplyText, spanStart: spanStart >= 0 ? spanStart : undefined },
    );
  }

  if (decision === 'budget' && structured?.budgetMode === 'FIXED' && structured.amount !== undefined) {
    const cur = structured.currency ?? '₹';
    return verifyCandidateToRequirement(
      {
        id: `${messageId}-portal-budget-${index}`,
        decision: 'budget',
        status: 'CONFIRMED',
        label: `Stated budget: ${body}`,
        quote: body,
        source: 'rules',
      },
      {
        messageId,
        messageText: fullReplyText,
        spanStart: spanStart >= 0 ? spanStart : undefined,
        numericConstraint: {
          kind: 'budget',
          exact: structured.amount,
          approximate: false,
          currency: cur,
          raw: body,
        },
      },
    );
  }

  return null;
}

/**
 * Reconciles structured portal answers into the workspace deterministically
 * (without calling Gemini) and produces updated questions and response statuses.
 */
export function reconcilePortalResponses(params: {
  projectId: string;
  sessionId: string;
  submissionId: string;
  workspace: ProjectWorkspaceState;
  questions: ClarificationQuestion[];
  submittedAnswers: Array<{
    questionId: string;
    value: string | string[] | number | boolean;
    structuredValue?: ClientAnswerValue;
  }>;
  submittedAt: string;
}): {
  nextWorkspace: ProjectWorkspaceState;
  responses: ClientResponse[];
  updatedQuestions: ClarificationQuestion[];
  replyText: string;
  hasApplicableUpdates: boolean;
} {
  const { projectId, sessionId, submissionId, workspace, questions, submittedAnswers, submittedAt } = params;
  const questionMap = new Map(questions.map((q) => [q.id, q]));

  const lines: string[] = [];
  const lineEntries: Array<{
    question: ClarificationQuestion;
    line: string | null;
    undecided: boolean;
    rawAnswer: (typeof submittedAnswers)[number];
  }> = [];

  for (const ans of submittedAnswers) {
    const q = questionMap.get(ans.questionId);
    if (!q) continue;
    const formatted = formatStructuredAnswerLine(q, ans.value, ans.structuredValue);
    if (formatted.line) lines.push(formatted.line);
    lineEntries.push({ question: q, ...formatted, rawAnswer: ans });
  }

  const replyText = lines.join('\n');
  const nextMsgId = `msg-${workspace.messages.length + 1}`;

  if (!replyText.trim()) {
    const responses: ClientResponse[] = lineEntries.map((entry, idx) => ({
      id: `resp_${submissionId}_${idx + 1}`,
      submissionId,
      projectId,
      sessionId,
      questionId: entry.question.id,
      value: entry.rawAnswer.value,
      ...(entry.rawAnswer.structuredValue ? { structuredValue: entry.rawAnswer.structuredValue } : {}),
      submittedAt,
      status: 'NEEDS_REVIEW',
      reconciliationNote: 'Client marked this item as not decided yet.',
    }));
    const updatedQuestions = questions.map((q) =>
      lineEntries.some((e) => e.question.id === q.id)
        ? { ...q, status: 'NEEDS_FOLLOW_UP' as const }
        : q,
    );
    return {
      nextWorkspace: workspace,
      responses,
      updatedQuestions,
      replyText: '',
      hasApplicableUpdates: false,
    };
  }

  const startedAtMs = Date.now();
  const rulesResult = buildVerifiedRequirementsReview(
    replyText,
    null,
    'rules-only',
    [],
    nextMsgId,
  );
  const directReqs: Requirement[] = [];

  lineEntries.forEach((entry, idx) => {
    if (!entry.line) return;
    const direct = buildDirectRequirementForAnswer(
      entry.question,
      entry.line,
      replyText,
      nextMsgId,
      idx + 1,
      entry.rawAnswer.structuredValue,
    );
    if (direct) directReqs.push(direct);
  });

  const combinedReqs = [...rulesResult.requirements, ...directReqs];
  const trace = createAnalysisTrace({
    mode: 'RULES_ONLY',
    startedAtMs,
    candidateCount: combinedReqs.length,
    evidenceMatchedCount: combinedReqs.filter((r) => r.evidence.length > 0).length,
    unsupportedCount: 0,
    downgradedCount: 0,
    rulesMatchedCount: combinedReqs.length,
    conflictCount: 0,
    stages: [
      {
        name: 'portal_structured_mapping',
        status: 'completed',
        durationMs: Math.max(1, Date.now() - startedAtMs),
        detail: `Mapped ${lines.length} structured client portal answer(s) deterministically without AI call.`,
      },
    ],
  });

  const nextWorkspace = applyClientReplyToWorkspace({
    state: workspace,
    replyText,
    replyRequirements: combinedReqs,
    replyTrace: trace,
    replyMessageId: nextMsgId,
    ...(rulesResult.replaced.length > 0 ? { replyReplaced: rulesResult.replaced } : {}),
  });

  const responses: ClientResponse[] = lineEntries.map((entry, idx) => {
    if (entry.undecided || !entry.line) {
      return {
        id: `resp_${submissionId}_${idx + 1}`,
        submissionId,
        projectId,
        sessionId,
        questionId: entry.question.id,
        value: entry.rawAnswer.value,
        ...(entry.rawAnswer.structuredValue ? { structuredValue: entry.rawAnswer.structuredValue } : {}),
        submittedAt,
        status: 'NEEDS_REVIEW',
        reconciliationNote: 'Left undecided by client; decision remains open.',
      };
    }

    const primaryDecision = entry.question.decisionKeys[0];
    const hasOpenConflict = primaryDecision
      ? nextWorkspace.conflicts.some(
          (c) =>
            c.decisionKey === primaryDecision &&
            (!c.resolution || c.resolution.choice === 'MARK_UNRESOLVED'),
        )
      : false;

    return {
      id: `resp_${submissionId}_${idx + 1}`,
      submissionId,
      projectId,
      sessionId,
      questionId: entry.question.id,
      value: entry.rawAnswer.value,
      ...(entry.rawAnswer.structuredValue ? { structuredValue: entry.rawAnswer.structuredValue } : {}),
      submittedAt,
      status: hasOpenConflict ? 'NEEDS_REVIEW' : 'RECONCILED',
      normalizedText: entry.line,
      reconciliationNote: hasOpenConflict
        ? 'Answer conflicted with an earlier confirmed requirement; flagged for freelancer review.'
        : 'Reconciled into project revision.',
    };
  });

  // Preserve answered/follow-up statuses on current questions and append any newly surfaced follow-ups
  const answeredIds = new Map(
    responses.map((r) => [
      r.questionId,
      r.status === 'RECONCILED' ? ('RESOLVED' as const) : ('NEEDS_FOLLOW_UP' as const),
    ]),
  );

  const nextRevId = nextWorkspace.revisions[nextWorkspace.revisions.length - 1]?.id ?? `rev-${nextWorkspace.revisions.length}`;
  const existingUpdated = questions.map((q) => {
    const newStatus = answeredIds.get(q.id);
    return newStatus ? { ...q, status: newStatus } : q;
  });

  const stillOpenDecisions = new Set(
    existingUpdated.filter((q) => q.status === 'OPEN').flatMap((q) => q.decisionKeys),
  );
  const generatedFollowUps = buildClarificationQuestions({
    projectId,
    revisionId: nextRevId,
    workspace: nextWorkspace,
  }).filter((fq) => !fq.decisionKeys.some((dk) => stillOpenDecisions.has(dk)) && !existingUpdated.some((eq) => eq.text === fq.text));

  return {
    nextWorkspace,
    responses,
    updatedQuestions: [...existingUpdated, ...generatedFollowUps],
    replyText,
    hasApplicableUpdates: true,
  };
}
