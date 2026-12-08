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
      title: `Unresolved conflict on ${conflict.decisionKey.replace('_', ' ')}`,
      explanation: conflict.explanation,
      requirementIds: [conflict.previousRequirement.id, conflict.incomingRequirement.id],
      affectedDecisions: [conflict.decisionKey],
      possibleConsequences: [
        'Building against conflicting assumptions can trigger rework or budget disputes.',
      ],
      clarificationQuestion: `We have two differing notes on ${conflict.decisionKey.replace('_', ' ')}. Which one should we follow?`,
      resolutionCondition: 'Resolve the conflict by confirming which statement holds.',
    });
  }

  // 2. Post-baseline scope expansion (HIGH)
  if (scopeChanges.length > 0) {
    risks.push({
      id: 'risk-scope-expansion',
      type: 'SCOPE_EXPANSION',
      severity: 'HIGH',
      title: `Post-baseline scope expansion (${scopeChanges.length} new ${scopeChanges.length === 1 ? 'item' : 'items'})`,
      explanation: `New work was requested after setting the working baseline: ${scopeChanges.map((s) => `"${s.quote}"`).join(', ')}.`,
      requirementIds: scopeChanges.map((s) => s.requirementId),
      affectedDecisions: ['features', 'budget', 'deadline'],
      possibleConsequences: [
        'Adding new capabilities after baseline may invalidate the previously agreed budget and timeline.',
      ],
      clarificationQuestion:
        'Since these features were added after our initial scope baseline, should we update the timeline and budget or defer them to a later phase?',
      resolutionCondition: 'Client confirms whether new scope is included with revised constraints or deferred.',
    });
  }

  // 3. Purpose missing/unclear (CRITICAL)
  if (decisions.purpose !== 'CONFIRMED') {
    risks.push({
      id: 'risk-undefined-purpose',
      type: 'UNDEFINED_SCOPE',
      severity: 'CRITICAL',
      title: 'Undefined core project purpose',
      explanation: 'The primary goal or target deliverable of the project is not clearly confirmed.',
      requirementIds: reqIdsFor(requirements, 'purpose'),
      affectedDecisions: ['purpose', 'pages', 'features'],
      possibleConsequences: [
        'Design and technical architecture choices may miss the client’s actual business goal.',
      ],
      clarificationQuestion: 'What is the main goal of this project and who is the primary audience?',
      resolutionCondition: 'Client confirms the core deliverable and audience.',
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
      title: 'Undefined ordering or payment workflow',
      explanation: `The client mentioned "${target.evidence[0]?.quote ?? target.statement}" without specifying whether customers pay online, submit an order request form, or order via WhatsApp.`,
      requirementIds: [target.id],
      affectedDecisions: ['features', 'budget', 'deadline', 'hosting_domain'],
      possibleConsequences: [
        'Full e-commerce payment processing requires backend order handling, security checks, and substantially more testing than a WhatsApp button or request form.',
      ],
      clarificationQuestion:
        'Should customers pay directly on the website, submit an order inquiry form, or send orders through WhatsApp?',
      resolutionCondition: 'Client confirms the ordering and payment model.',
    });
  }

  // 5. Missing/unclear pages or deliverables (HIGH)
  if (isApplicable('pages') && decisions.pages !== 'CONFIRMED') {
    risks.push({
      id: 'risk-missing-pages',
      type: 'MISSING_DELIVERABLES',
      severity: 'HIGH',
      title: 'Unconfirmed page count and deliverables',
      explanation:
        decisions.pages === 'MISSING'
          ? 'No page count or specific page list was provided.'
          : 'Page scope is approximate or open-ended.',
      requirementIds: reqIdsFor(requirements, 'pages'),
      affectedDecisions: ['pages', 'content_owner', 'deadline', 'budget'],
      possibleConsequences: [
        'Uncapped page expectations often cause scope creep during design and content handoff.',
      ],
      clarificationQuestion: 'Which exact pages or sections should be included in the initial launch?',
      resolutionCondition: 'Client confirms the exact page list or count.',
    });
  }

  // 6. Missing/unclear acceptance criteria (HIGH)
  if (isApplicable('done_criteria') && decisions.done_criteria !== 'CONFIRMED') {
    risks.push({
      id: 'risk-missing-done-criteria',
      type: 'UNDEFINED_ACCEPTANCE_CRITERIA',
      severity: 'HIGH',
      title: 'Undefined acceptance criteria ("done" state)',
      explanation: 'There is no confirmed definition of what checks or approvals mark the project complete.',
      requirementIds: reqIdsFor(requirements, 'done_criteria'),
      affectedDecisions: ['done_criteria'],
      possibleConsequences: [
        'Final sign-off and milestone payment can stall when completion expectations differ.',
      ],
      clarificationQuestion:
        'What specific checks (for example: mobile responsiveness, test order flow, staging sign-off) will mark the project ready to launch?',
      resolutionCondition: 'Client confirms measurable acceptance criteria.',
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
      title: isUrgent ? 'Urgent wording without concrete launch date' : 'Unconfirmed target deadline',
      explanation: isUrgent
        ? `Client used urgent wording ("${quote}") without giving a calendar launch date.`
        : 'No fixed calendar launch date has been confirmed.',
      requirementIds: reqIdsFor(requirements, 'deadline'),
      affectedDecisions: ['deadline'],
      possibleConsequences: [
        'Mismatched timeline expectations can force rushed cuts or missed launch events.',
      ],
      clarificationQuestion: 'What exact calendar date do you need the project live by?',
      resolutionCondition: 'Client confirms a calendar date.',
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
      title: hasCurrencyIssue ? 'Budget currency or bound ambiguous' : 'Unconfirmed budget constraint',
      explanation: hasCurrencyIssue
        ? `Client stated "${budgetReq?.evidence[0]?.quote}" without confirming the exact currency or firm ceiling.`
        : 'No confirmed budget or ceiling has been established.',
      requirementIds: reqIdsFor(requirements, 'budget'),
      affectedDecisions: ['budget', 'features'],
      possibleConsequences: [
        'Proposal effort may target the wrong complexity tier if budget expectations are mismatched.',
      ],
      clarificationQuestion: 'What budget range and currency are you working with for this release?',
      resolutionCondition: 'Client confirms budget figure/ceiling and currency.',
    });
  }

  // 9. Content ownership (MEDIUM)
  if (isApplicable('content_owner') && decisions.content_owner !== 'CONFIRMED') {
    risks.push({
      id: 'risk-content-ownership',
      type: 'MISSING_CONTENT_OWNERSHIP',
      severity: 'MEDIUM',
      title: 'Incomplete content and asset ownership',
      explanation: 'It is not yet confirmed who will supply all written copy, photos, and branding assets (and when).',
      requirementIds: reqIdsFor(requirements, 'content_owner'),
      affectedDecisions: ['content_owner', 'deadline'],
      possibleConsequences: [
        'Missing copy or photos frequently delay launches even when development finishes on time.',
      ],
      clarificationQuestion: 'Who will provide the written text, photos, and logo, and when will they be ready?',
      resolutionCondition: 'Client confirms owners for both copy and visual assets.',
    });
  }

  // 10. Hosting & domain responsibility (MEDIUM)
  if (isApplicable('hosting_domain') && decisions.hosting_domain !== 'CONFIRMED') {
    risks.push({
      id: 'risk-hosting-domain',
      type: 'MISSING_HOSTING_RESPONSIBILITY',
      severity: 'MEDIUM',
      title: 'Hosting or domain setup unresolved',
      explanation: 'Domain ownership, hosting provider, or account access has not been fully confirmed.',
      requirementIds: reqIdsFor(requirements, 'hosting_domain'),
      affectedDecisions: ['hosting_domain'],
      possibleConsequences: [
        'Deployment and recurring hosting billing responsibilities can become ambiguous at launch.',
      ],
      clarificationQuestion: 'Do you already have a domain and hosting account, or should we set one up under your account?',
      resolutionCondition: 'Client confirms domain and hosting setup.',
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
      title: `${conditionalReqs.length} conditional or tentative ${conditionalReqs.length === 1 ? 'feature' : 'features'} pending`,
      explanation: `Features such as ${conditionalReqs.map((r) => `"${r.evidence[0]?.quote ?? r.statement}"`).join(', ')} depend on budget, later phases, or confirmation.`,
      requirementIds: conditionalReqs.map((r) => r.id),
      affectedDecisions: ['features', 'budget'],
      possibleConsequences: [
        'Leaving conditional features unclarified can cause confusion over whether they belong in Phase 1.',
      ],
      clarificationQuestion: 'Should these optional or tentative items be included in Phase 1 or saved for a later phase?',
      resolutionCondition: 'Client confirms Phase 1 inclusion or deferral.',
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
