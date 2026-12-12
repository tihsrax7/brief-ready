import type {
  DecisionApplicability,
  DecisionKey,
  Requirement,
  RequirementConflict,
  RiskSeverity,
  ScopeChangeNotice,
  ScopeRisk,
  Status,
} from './types';

function reqIdsFor(reqs: Requirement[], key: DecisionKey): string[] {
  return reqs.filter((r) => r.decisionKey === key).map((r) => r.id);
}

/**
 * Generates explainable qualitative planning risks from verified requirements,
 * unresolved decisions, conflicts, and post-baseline scope changes.
 * Every risk automatically disappears once its underlying condition is resolved.
 */
export function analyzeScopeRisks(params: {
  requirements: Requirement[];
  decisions: Record<DecisionKey, Status>;
  conflicts: RequirementConflict[];
  scopeChanges: ScopeChangeNotice[];
  applicability?: Record<DecisionKey, DecisionApplicability>;
}): ScopeRisk[] {
  const { requirements, decisions, conflicts, scopeChanges, applicability } = params;
  const risks: ScopeRisk[] = [];
  const isApplicable = (k: DecisionKey) => !applicability || applicability[k] !== 'NOT_APPLICABLE';

  // 1. Unresolved conflicts (CRITICAL)
  for (const conflict of conflicts) {
    if (conflict.resolution && conflict.resolution.choice !== 'MARK_UNRESOLVED') continue;
    risks.push({
      id: `risk-${conflict.id}`,
      type: `CONFLICT_${conflict.type}`,
      severity: 'CRITICAL',
      title: `The client said two different things about ${conflict.decisionKey.replace('_', ' ')}`,
      explanation: conflict.explanation,
      requirementIds: [conflict.previousRequirement.id, conflict.incomingRequirement.id],
      affectedDecisions: [conflict.decisionKey],
      possibleConsequences: [
        'If you build on the wrong one, you may have to redo work or argue about the price.',
      ],
      clarificationQuestion: `You told us two different things about ${conflict.decisionKey.replace('_', ' ')}. Which one is right?`,
      resolutionCondition: 'The client says which one is right.',
    });
  }

  // 2. Post-baseline scope expansion (HIGH)
  if (scopeChanges.length > 0) {
    risks.push({
      id: 'risk-scope-expansion',
      type: 'SCOPE_EXPANSION',
      severity: 'HIGH',
      title: `New work added after you agreed the plan (${scopeChanges.length} ${scopeChanges.length === 1 ? 'item' : 'items'})`,
      explanation: `The client asked for more after you saved the agreed plan: ${scopeChanges.map((s) => `"${s.quote}"`).join(', ')}.`,
      requirementIds: scopeChanges.map((s) => s.requirementId),
      affectedDecisions: ['features', 'budget', 'deadline'],
      possibleConsequences: [
        'Extra work can change the agreed price and finish date.',
      ],
      clarificationQuestion:
        'These are new since we agreed the plan. Should we add them now (price and date will change) or keep them for later?',
      resolutionCondition: 'The client says now or later.',
    });
  }

  // 3. Purpose missing/unclear (CRITICAL)
  if (decisions.purpose !== 'CONFIRMED') {
    risks.push({
      id: 'risk-undefined-purpose',
      type: 'UNDEFINED_SCOPE',
      severity: 'CRITICAL',
      title: 'The main goal is not clear',
      explanation: 'We do not know yet what the project is for or who it is for.',
      requirementIds: reqIdsFor(requirements, 'purpose'),
      affectedDecisions: ['purpose', 'pages', 'features'],
      possibleConsequences: [
        'The work may not match what the client really needs.',
      ],
      clarificationQuestion: 'What is this project for, and who will use it?',
      resolutionCondition: 'The client says what it is for and who will use it.',
    });
  }

  // 4. Undefined payment / ordering workflow (CRITICAL)
  const orderingReq = requirements.find(
    (r) => r.normalizedKey === 'feature.ordering' && r.status === 'UNCLEAR' && r.intent !== 'EXCLUDE',
  );
  const paymentReq = requirements.find(
    (r) =>
      r.normalizedKey === 'feature.online_payments' &&
      r.status === 'UNCLEAR' &&
      r.intent !== 'EXCLUDE',
  );

  if (orderingReq || paymentReq) {
    const target = orderingReq ?? paymentReq!;
    risks.push({
      id: 'risk-undefined-payment-ordering',
      type: 'AMBIGUOUS_CORE_FUNCTIONALITY',
      severity: 'CRITICAL',
      title: 'How people order or pay is not clear',
      explanation: `The client mentioned "${target.evidence[0]?.quote ?? target.statement}" but did not say if customers pay online, fill an order form, or order on WhatsApp.`,
      requirementIds: [target.id],
      affectedDecisions: ['features', 'budget', 'deadline', 'hosting_domain'],
      possibleConsequences: [
        'Online payment is much more work (and costs more) than a WhatsApp button or a simple order form.',
      ],
      clarificationQuestion:
        'Should customers pay on the website, fill an order form, or order on WhatsApp?',
      resolutionCondition: 'The client picks how people order and pay.',
    });
  }

  // 5. Missing/unclear pages or deliverables (HIGH)
  if (isApplicable('pages') && decisions.pages !== 'CONFIRMED') {
    risks.push({
      id: 'risk-missing-pages',
      type: 'MISSING_DELIVERABLES',
      severity: 'HIGH',
      title: 'The list of pages is not clear',
      explanation:
        decisions.pages === 'MISSING'
          ? 'The client did not say which pages they need.'
          : 'The client gave only a rough idea of the pages.',
      requirementIds: reqIdsFor(requirements, 'pages'),
      affectedDecisions: ['pages', 'content_owner', 'deadline', 'budget'],
      possibleConsequences: [
        'Without a fixed list, the number of pages can keep growing.',
      ],
      clarificationQuestion: 'Which pages should the first version have?',
      resolutionCondition: 'The client gives the list of pages.',
    });
  }

  // 6. Missing/unclear acceptance criteria (HIGH)
  if (isApplicable('done_criteria') && decisions.done_criteria !== 'CONFIRMED') {
    risks.push({
      id: 'risk-missing-done-criteria',
      type: 'UNDEFINED_ACCEPTANCE_CRITERIA',
      severity: 'HIGH',
      title: 'Nobody has said when the work counts as done',
      explanation: 'There is no agreed list of what must work before the project is finished.',
      requirementIds: reqIdsFor(requirements, 'done_criteria'),
      affectedDecisions: ['done_criteria'],
      possibleConsequences: [
        'Final approval and payment can get stuck if you each expect something different.',
      ],
      clarificationQuestion:
        'What should be working before you say it is finished? (For example: works on phones, a test order goes through)',
      resolutionCondition: 'The client lists what must work.',
    });
  }

  // 7. Unconfirmed deadline (CRITICAL if urgent words, else HIGH)
  if (isApplicable('deadline') && decisions.deadline !== 'CONFIRMED') {
    const deadlineReq = requirements.find((r) => r.decisionKey === 'deadline');
    const quote = deadlineReq?.evidence[0]?.quote ?? '';
    const isUrgent = /\b(?:asap|urgent|urgently|immediately|jaldi)\b/i.test(quote);
    const severity: RiskSeverity = isUrgent ? 'CRITICAL' : 'HIGH';

    risks.push({
      id: 'risk-unconfirmed-deadline',
      type: 'UNCONFIRMED_DEADLINE',
      severity,
      title: isUrgent ? 'They want it fast but gave no date' : 'No finish date yet',
      explanation: isUrgent
        ? `The client wrote "${quote}" but did not give a date.`
        : 'No finish date has been agreed.',
      requirementIds: reqIdsFor(requirements, 'deadline'),
      affectedDecisions: ['deadline'],
      possibleConsequences: [
        'If you expect different dates, work gets rushed or a launch day is missed.',
      ],
      clarificationQuestion: 'By which date do you need it ready?',
      resolutionCondition: 'The client gives a date.',
    });
  }

  // 8. Unconfirmed budget or currency ambiguity (HIGH)
  if (isApplicable('budget') && decisions.budget !== 'CONFIRMED') {
    const budgetReq = requirements.find((r) => r.decisionKey === 'budget');
    const hasCurrencyIssue = budgetReq?.verification.reasons.includes('CURRENCY_AMBIGUOUS');
    risks.push({
      id: 'risk-unconfirmed-budget',
      type: hasCurrencyIssue ? 'CURRENCY_AMBIGUOUS' : 'UNCONFIRMED_BUDGET',
      severity: 'HIGH',
      title: hasCurrencyIssue ? 'The budget amount or currency is not clear' : 'No budget yet',
      explanation: hasCurrencyIssue
        ? `Client stated "${budgetReq?.evidence[0]?.quote}" but did not give the currency or a top limit.`
        : 'The client has not shared a budget.',
      requirementIds: reqIdsFor(requirements, 'budget'),
      affectedDecisions: ['budget', 'features'],
      possibleConsequences: [
        'You may plan something much bigger or smaller than the client can pay for.',
      ],
      clarificationQuestion: 'What budget do you have in mind? A rough range is fine.',
      resolutionCondition: 'The client shares an amount or range.',
    });
  }

  // 9. Content ownership (MEDIUM)
  if (isApplicable('content_owner') && decisions.content_owner !== 'CONFIRMED') {
    risks.push({
      id: 'risk-content-ownership',
      type: 'MISSING_CONTENT_OWNERSHIP',
      severity: 'MEDIUM',
      title: 'Who gives the text and photos is not clear',
      explanation: 'We do not know yet who will give the text, photos and logo, or when.',
      requirementIds: reqIdsFor(requirements, 'content_owner'),
      affectedDecisions: ['content_owner', 'deadline'],
      possibleConsequences: [
        'Late text or photos often delay the launch, even when the work is ready.',
      ],
      clarificationQuestion: 'Who will send the text, photos and logo, and when?',
      resolutionCondition: 'The client says who sends the text and the photos.',
    });
  }

  // 10. Hosting & domain responsibility (MEDIUM)
  if (isApplicable('hosting_domain') && decisions.hosting_domain !== 'CONFIRMED') {
    risks.push({
      id: 'risk-hosting-domain',
      type: 'MISSING_HOSTING_RESPONSIBILITY',
      severity: 'MEDIUM',
      title: 'Website name and hosting not sorted',
      explanation: 'We do not know if the client already has a website name (domain) and hosting.',
      requirementIds: reqIdsFor(requirements, 'hosting_domain'),
      affectedDecisions: ['hosting_domain'],
      possibleConsequences: [
        'At launch day, nobody may know who sets it up or who pays the yearly bill.',
      ],
      clarificationQuestion: 'Do you already have a website name (domain) and hosting, or should we set them up for you?',
      resolutionCondition: 'The client says if they have them.',
    });
  }

  // 11. Conditional or tentative features (MEDIUM)
  const conditionalReqs = requirements.filter(
    (r) =>
      r.status !== 'MISSING' &&
      r.intent !== 'EXCLUDE' &&
      (r.modality === 'CONDITIONAL' || r.modality === 'TENTATIVE'),
  );
  if (conditionalReqs.length > 0) {
    risks.push({
      id: 'risk-conditional-features',
      type: 'CONDITIONAL_OR_TENTATIVE_FEATURES',
      severity: 'MEDIUM',
      title: `${conditionalReqs.length} ${conditionalReqs.length === 1 ? 'feature is' : 'features are'} only a maybe`,
      explanation: `Features such as ${conditionalReqs.map((r) => `"${r.evidence[0]?.quote ?? r.statement}"`).join(', ')} are a maybe: they depend on budget, a later phase, or a yes from the client.`,
      requirementIds: conditionalReqs.map((r) => r.id),
      affectedDecisions: ['features', 'budget'],
      possibleConsequences: [
        'Nobody knows if these are part of the first version.',
      ],
      clarificationQuestion: 'Should these be in the first version, or saved for later?',
      resolutionCondition: 'The client says now or later.',
    });
  }

  const order: Record<RiskSeverity, number> = {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 2,
    LOW: 3,
  };

  return risks.sort((a, b) => order[a.severity] - order[b.severity]);
}
