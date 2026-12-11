import type {
  DecisionKey,
  DiscoveredDependency,
  Requirement,
  RequirementDependencyRule,
  Status,
} from './types';

export const REQUIREMENT_DEPENDENCY_REGISTRY: ReadonlyArray<RequirementDependencyRule> = [
  {
    id: 'dep-online-payments',
    triggerKeys: ['feature.online_payments', 'feature.checkout'],
    relatedDecisionKeys: ['currencies', 'payment_provider', 'refund_workflow', 'provider_fees', 'hosting_domain'],
    explanation:
      'Online payments introduce gateway integration, supported currencies, refund handling, and transaction fee responsibilities.',
    clarificationTemplates: [
      'Which currencies and payment provider (e.g. Razorpay, Stripe) should be supported?',
      'Who handles refunds and failed-payment reconciliation?',
      'Are gateway fees borne by the business or passed to customers?',
    ],
    priority: 'CRITICAL',
  },
  {
    id: 'dep-authentication',
    triggerKeys: ['feature.login', 'feature.authentication', 'feature.user_accounts'],
    relatedDecisionKeys: ['user_roles', 'registration_flow', 'account_recovery', 'access_permissions'],
    explanation:
      'User accounts require role definitions, sign-up rules, password recovery, and access boundaries.',
    clarificationTemplates: [
      'Which user roles exist (customer, staff, admin) and what can each access?',
      'Should users register themselves or be invited by an admin?',
    ],
    priority: 'HIGH',
  },
  {
    id: 'dep-booking',
    triggerKeys: ['feature.booking', 'feature.appointment_booking'],
    relatedDecisionKeys: ['availability_rules', 'slot_capacity', 'cancellation_policy', 'time_zones'],
    explanation:
      'Booking workflows depend on slot availability, capacity limits, cancellations, and time zone handling.',
    clarificationTemplates: [
      'What are the bookable hours, slot durations, and max bookings per slot?',
      'Can customers reschedule or cancel bookings, and how should confirmations be sent?',
    ],
    priority: 'HIGH',
  },
  {
    id: 'dep-ecommerce',
    triggerKeys: ['feature.ecommerce', 'feature.product_catalog'],
    relatedDecisionKeys: ['inventory_tracking', 'product_variants', 'shipping_zones', 'returns_policy', 'features'],
    explanation:
      'Selling products online requires clarity on inventory tracking, product variants, shipping rules, and returns.',
    clarificationTemplates: [
      'Do products have variants (sizes/colors) and stock limits that need tracking?',
      'How are shipping rates and returns handled?',
    ],
    priority: 'HIGH',
  },
  {
    id: 'dep-admin-dashboard',
    triggerKeys: ['feature.admin_dashboard'],
    relatedDecisionKeys: ['authorized_users', 'editable_records', 'content_owner', 'hosting_domain'],
    explanation:
      'An admin dashboard requires authentication, specific editable data models, and hosting/database support.',
    clarificationTemplates: [
      'Which records should admins create or edit (products, orders, pages)?',
      'How many admin users need access and what roles are needed?',
    ],
    priority: 'HIGH',
  },
  {
    id: 'dep-notifications',
    triggerKeys: ['feature.notifications', 'feature.sms_reminders', 'feature.email_reminders'],
    relatedDecisionKeys: ['notification_channels', 'trigger_events', 'recipients', 'frequency'],
    explanation:
      'Notifications require agreed delivery channels, trigger events, recipients, and provider accounts.',
    clarificationTemplates: [
      'Which events trigger notifications (new order, booking, reminder) and via which channel (WhatsApp, SMS, email)?',
    ],
    priority: 'NORMAL',
  },
  {
    id: 'dep-ai-chatbot',
    triggerKeys: ['feature.chatbot', 'feature.ai_assistant'],
    relatedDecisionKeys: ['knowledge_sources', 'supported_questions', 'usage_limits', 'human_escalation'],
    explanation:
      'An AI assistant needs approved knowledge sources, fallback/human escalation, and API usage limits.',
    clarificationTemplates: [
      'What documents or FAQs should the assistant answer from, and when should it hand off to a human?',
    ],
    priority: 'NORMAL',
  },
];

function matchesRule(req: Requirement, rule: RequirementDependencyRule): boolean {
  if (rule.triggerKeys.some((k) => req.normalizedKey === k || req.normalizedKey.startsWith(`${k}.`))) {
    return true;
  }
  const text = `${req.statement} ${req.evidence[0]?.quote ?? ''}`.toLowerCase();
  if (rule.id === 'dep-online-payments' && /\b(?:payment\s+gateway|online\s+pay|stripe|razorpay|checkout)\b/.test(text)) {
    return true;
  }
  if (rule.id === 'dep-authentication' && /\b(?:login|sign\s*in|user\s+account|auth(?:entication)?|customer\s+account)\b/.test(text)) {
    return true;
  }
  if (rule.id === 'dep-booking' && /\b(?:booking|appointment|slot|rsvp|table\s+booking)\b/.test(text)) {
    return true;
  }
  if (rule.id === 'dep-ecommerce' && /\b(?:e-?commerce|products?|catalog|inventory|shipping)\b/.test(text)) {
    return true;
  }
  if (rule.id === 'dep-admin-dashboard' && /\b(?:admin\s+(?:panel|dashboard)|dashboard)\b/.test(text)) {
    return true;
  }
  if (rule.id === 'dep-notifications' && /\b(?:notification|sms\s+reminder|email\s+reminder)\b/.test(text)) {
    return true;
  }
  if (rule.id === 'dep-ai-chatbot' && /\b(?:chatbot|ai\s+assistant)\b/.test(text)) {
    return true;
  }
  return false;
}

/**
 * Discovers downstream technical/scope decisions implied by requested features.
 * Excluded, deferred, and reference-only features do not trigger active follow-ups.
 */
export function discoverRequirementDependencies(
  requirements: Requirement[],
  decisions: Record<DecisionKey, Status>,
): DiscoveredDependency[] {
  const discovered: DiscoveredDependency[] = [];
  const seenRuleReq = new Set<string>();

  for (const req of requirements) {
    if (req.status === 'MISSING') continue;

    for (const rule of REQUIREMENT_DEPENDENCY_REGISTRY) {
      if (!matchesRule(req, rule)) continue;
      const dedupKey = `${rule.id}:${req.normalizedKey}`;
      if (seenRuleReq.has(dedupKey)) continue;
      seenRuleReq.add(dedupKey);

      if (req.intent === 'EXCLUDE') {
        discovered.push({
          ruleId: rule.id,
          triggerRequirementId: req.id,
          triggerStatement: req.statement,
          ...(req.evidence[0]?.quote ? { triggerQuote: req.evidence[0].quote } : {}),
          relatedDecisionKeys: rule.relatedDecisionKeys,
          explanation: rule.explanation,
          suggestedQuestions: [],
          priority: rule.priority,
          suppressedReason: 'Excluded from current scope — downstream questions suppressed.',
        });
        continue;
      }

      if (req.deferred || req.referenceOnly) {
        discovered.push({
          ruleId: rule.id,
          triggerRequirementId: req.id,
          triggerStatement: req.statement,
          ...(req.evidence[0]?.quote ? { triggerQuote: req.evidence[0].quote } : {}),
          relatedDecisionKeys: rule.relatedDecisionKeys,
          explanation: rule.explanation,
          suggestedQuestions: [],
          priority: rule.priority,
          suppressedReason: req.deferred
            ? 'Deferred to a later phase — active Phase 1 questions suppressed.'
            : 'Mentioned only on a reference/competitor site — confirm inclusion first.',
        });
        continue;
      }

      // Parent-first prioritization: if the parent requirement itself is still UNCLEAR,
      // ask whether the feature is included before asking detailed implementation questions.
      const parentConfirmed = req.status === 'CONFIRMED' && decisions.features !== 'MISSING';
      const suggestedQuestions = parentConfirmed
        ? rule.clarificationTemplates
        : [`Confirm whether “${req.evidence[0]?.quote ?? req.statement}” is included in Phase 1 before finalizing details.`];

      discovered.push({
        ruleId: rule.id,
        triggerRequirementId: req.id,
        triggerStatement: req.statement,
        ...(req.evidence[0]?.quote ? { triggerQuote: req.evidence[0].quote } : {}),
        relatedDecisionKeys: rule.relatedDecisionKeys,
        explanation: rule.explanation,
        suggestedQuestions,
        priority: rule.priority,
      });
    }
  }

  return discovered;
}
