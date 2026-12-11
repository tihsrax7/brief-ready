import type {
  DecisionKey,
  FeasibilityWarning,
  Requirement,
  RequirementConflict,
  Status,
} from './types';

/**
 * Produces categorized, evidence-linked technical feasibility warnings without
 * silently adding requirements or fabricating cost/duration numbers.
 */
export function analyzeTechnicalFeasibility(params: {
  requirements: Requirement[];
  decisions: Record<DecisionKey, Status>;
  conflicts: RequirementConflict[];
  fullText: string;
}): FeasibilityWarning[] {
  const { requirements, decisions, conflicts, fullText } = params;
  const warnings: FeasibilityWarning[] = [];

  const active = requirements.filter(
    (r) => r.status !== 'MISSING' && r.intent !== 'EXCLUDE' && !r.deferred && !r.referenceOnly,
  );
  const excluded = requirements.filter((r) => r.intent === 'EXCLUDE');

  // 1. Open logical contradictions from conflict engine
  for (const c of conflicts) {
    if (c.resolution && c.resolution.choice !== 'MARK_UNRESOLVED') continue;
    if (c.type === 'FEASIBILITY_TENSION' || c.type === 'INCOMPATIBLE_CHOICE') continue;
    warnings.push({
      id: `fw-conflict-${c.id}`,
      category: 'LOGICAL_CONTRADICTION',
      severity: 'CRITICAL',
      requirementIds: [c.previousRequirement.id, c.incomingRequirement.id],
      sourceEvidence: [
        c.previousRequirement.evidence[0]?.quote ?? c.previousRequirement.statement,
        c.incomingRequirement.evidence[0]?.quote ?? c.incomingRequirement.statement,
      ],
      title: `Contradiction on ${c.decisionKey.replace('_', ' ')}`,
      explanation: c.explanation,
      consequence: 'Building on one statement invalidates the other and risks unpaid rework.',
      suggestedClarification: 'Ask the client which requirement or constraint holds for Phase 1.',
      resolutionCondition: 'Client confirms one option or resolves the conflict.',
    });
  }

  // 2. Static site / no backend vs dynamic accounts / admin dashboard / order tracking
  const noBackendOrStatic =
    /\b(?:static\s+(?:site|website)|no\s+backend|without\s+(?:a\s+)?backend)\b/i.test(fullText) ||
    excluded.some((r) => /backend|database|server/i.test(r.statement));
  const needsPersistence = active.filter((r) =>
    /login|authentication|user_accounts|admin_dashboard|booking|order_tracking/i.test(
      `${r.normalizedKey} ${r.statement}`,
    ),
  );
  if (noBackendOrStatic && needsPersistence.length > 0) {
    warnings.push({
      id: 'fw-static-vs-persistence',
      category: 'ARCHITECTURAL_DEPENDENCY',
      severity: 'HIGH',
      requirementIds: needsPersistence.map((r) => r.id),
      sourceEvidence: needsPersistence.map((r) => r.evidence[0]?.quote ?? r.statement),
      title: 'Dynamic feature requested alongside static/no-backend expectation',
      explanation:
        'User accounts, admin dashboards, or live order tracking require persistent storage and server/external auth services.',
      consequence: 'A purely static site cannot store accounts or admin updates without an external backend/API.',
      suggestedClarification:
        'Confirm whether an external backend/BaaS (e.g. Firebase/Supabase) is acceptable or drop dynamic accounts.',
      resolutionCondition: 'Backend architecture or feature exclusion is confirmed.',
    });
  }

  // 3. Private customer data / admin dashboard without authentication
  const hasAdminOrOrders = active.find((r) =>
    /admin_dashboard|order_tracking|customer_data/i.test(`${r.normalizedKey} ${r.statement}`),
  );
  const authExcluded = excluded.some((r) =>
    /login|authentication|user_accounts/i.test(`${r.normalizedKey} ${r.statement}`),
  );
  if (hasAdminOrOrders && authExcluded) {
    warnings.push({
      id: 'fw-security-no-auth',
      category: 'SECURITY_CONCERN',
      severity: 'CRITICAL',
      requirementIds: [hasAdminOrOrders.id],
      sourceEvidence: [hasAdminOrOrders.evidence[0]?.quote ?? hasAdminOrOrders.statement],
      title: 'Admin or customer data workflow requested while login is excluded',
      explanation:
        'Exposing an admin dashboard or customer order records without authentication allows unauthorized access.',
      consequence: 'Customer and business data would be publicly accessible if no access control exists.',
      suggestedClarification:
        'Confirm admin authentication is required to protect the dashboard even if customers do not log in.',
      resolutionCondition: 'Admin access control is explicitly confirmed.',
    });
  }

  // 4. Online payments without operational/hosting clarity
  const onlinePay = active.find((r) => r.normalizedKey === 'feature.online_payments');
  if (onlinePay && decisions.hosting_domain !== 'CONFIRMED') {
    warnings.push({
      id: 'fw-payments-ops',
      category: 'OPERATIONAL_RESPONSIBILITY',
      severity: 'HIGH',
      requirementIds: [onlinePay.id],
      sourceEvidence: [onlinePay.evidence[0]?.quote ?? onlinePay.statement],
      title: 'Online payments requested without merchant/hosting ownership confirmed',
      explanation:
        'Online payment gateways require verified merchant KYC, SSL hosting, and clear responsibility for gateway accounts.',
      consequence: 'Checkout cannot go live without client merchant credentials and SSL-enabled hosting.',
      suggestedClarification:
        'Confirm which payment provider account will be used and who manages hosting/SSL.',
      resolutionCondition: 'Payment provider and hosting responsibility are confirmed.',
    });
  }

  // 5. Fixed launch date with unresolved content ownership
  if (decisions.deadline === 'CONFIRMED' && decisions.content_owner !== 'CONFIRMED') {
    const deadlineReq = active.find((r) => r.decisionKey === 'deadline');
    warnings.push({
      id: 'fw-deadline-vs-content',
      category: 'FEASIBILITY_CONCERN',
      severity: 'HIGH',
      requirementIds: deadlineReq ? [deadlineReq.id] : [],
      sourceEvidence: deadlineReq ? [deadlineReq.evidence[0]?.quote ?? deadlineReq.statement] : [],
      title: 'Confirmed deadline with unresolved content/asset delivery',
      explanation:
        'A fixed launch date depends on timely text copy, product data, and photography from the agreed owner.',
      consequence: 'Late client content handoff can make the target launch date infeasible without scope adjustments.',
      suggestedClarification:
        'Confirm who provides copy/photos and agree on a content handoff date ahead of launch.',
      resolutionCondition: 'Content owner and delivery expectations are confirmed.',
    });
  }

  // 6. Extensive custom scope with restrictive low budget ceiling
  const budgetReq = active.find((r) => r.decisionKey === 'budget' && r.numericConstraint);
  const featureCount = active.filter((r) => r.decisionKey === 'features').length;
  const maxBudget = budgetReq?.numericConstraint?.max ?? budgetReq?.numericConstraint?.exact;
  if (
    budgetReq &&
    maxBudget !== undefined &&
    (budgetReq.numericConstraint?.currency === '₹' || !budgetReq.numericConstraint?.currency) &&
    maxBudget <= 20_000 &&
    featureCount >= 3 &&
    active.some((r) => /online_payments|admin_dashboard|booking|ecommerce/i.test(r.normalizedKey))
  ) {
    warnings.push({
      id: 'fw-scope-vs-budget',
      category: 'FEASIBILITY_CONCERN',
      severity: 'HIGH',
      requirementIds: [budgetReq.id],
      sourceEvidence: [budgetReq.evidence[0]?.quote ?? budgetReq.statement],
      title: 'Multi-feature custom workflow alongside tight budget ceiling',
      explanation: `The request combines ${featureCount} active feature areas (including custom backend/gateway workflows) with “${budgetReq.evidence[0]?.quote ?? budgetReq.statement}”.`,
      consequence:
        'Delivering all requested capabilities inside this ceiling may require phasing optional features into Phase 2.',
      suggestedClarification:
        'Confirm which features are mandatory for Phase 1 vs deferred if pricing exceeds the ceiling.',
      resolutionCondition: 'Phase 1 scope priority or revised budget is confirmed.',
    });
  }

  return warnings;
}
