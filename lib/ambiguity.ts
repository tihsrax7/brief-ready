import type {
  AmbiguityAlternative,
  AmbiguityScenario,
  Requirement,
  VagueSpan,
} from './types';

type AmbiguityTemplate = {
  conceptKey: string;
  matchKeys: string[];
  explanation: string;
  clarificationQuestion: string;
  alternatives: Array<Omit<AmbiguityAlternative, 'origin'>>;
};

const AMBIGUITY_TEMPLATES: readonly AmbiguityTemplate[] = [
  {
    conceptKey: 'online_ordering',
    matchKeys: ['feature.ordering'],
    explanation:
      'An open-ended ordering phrase can map to drastically different architectures, payment flows, and effort levels.',
    clarificationQuestion:
      'Should customers order via WhatsApp message, submit an order inquiry form, or pay online with a full shopping cart?',
    alternatives: [
      {
        id: 'alt-order-whatsapp',
        title: 'Alternative A — WhatsApp Ordering',
        description: 'Static menu with pre-filled WhatsApp order buttons.',
        possibleComponents: ['Menu catalog', 'WhatsApp order link', 'Manual order confirmation'],
        relativeComplexity: 'LOW',
        assumptions: ['No online payment gateway', 'Orders handled manually via WhatsApp'],
      },
      {
        id: 'alt-order-form',
        title: 'Alternative B — Order Request System',
        description: 'Custom order form storing requests for manual review/invoice.',
        possibleComponents: ['Order request form', 'Email/admin notifications', 'Order storage'],
        relativeComplexity: 'MEDIUM',
        assumptions: ['No live card checkout', 'Pickup/delivery details captured in form'],
      },
      {
        id: 'alt-order-ecommerce',
        title: 'Alternative C — Full E-commerce Workflow',
        description: 'Cart, online payment gateway, inventory, and order status tracking.',
        possibleComponents: ['Cart state', 'Online payment gateway', 'Order tracking', 'Delivery/pickup slots'],
        relativeComplexity: 'HIGH',
        assumptions: ['Requires merchant gateway account', 'Needs inventory & refund handling'],
      },
    ],
  },
  {
    conceptKey: 'booking_system',
    matchKeys: ['feature.booking'],
    explanation: '"Booking" can range from an inquiry form to real-time calendar slot synchronization.',
    clarificationQuestion:
      'Do you want a simple appointment request form, an embedded tool like Calendly, or a custom slot-management system?',
    alternatives: [
      {
        id: 'alt-book-form',
        title: 'Alternative A — Booking Inquiry Form',
        description: 'Collects preferred date/time and emails the business.',
        possibleComponents: ['Date/time request form', 'Email notification'],
        relativeComplexity: 'LOW',
        assumptions: ['Team confirms availability manually'],
      },
      {
        id: 'alt-book-embed',
        title: 'Alternative B — Embedded Scheduling Widget',
        description: 'Embeds Calendly, Cal.com, or existing booking provider.',
        possibleComponents: ['Third-party embed', 'Calendar sync via provider'],
        relativeComplexity: 'LOW',
        assumptions: ['Client maintains an external scheduling account'],
      },
      {
        id: 'alt-book-custom',
        title: 'Alternative C — Custom Availability & Reminders',
        description: 'Custom database of staff slots, conflict prevention, and notifications.',
        possibleComponents: ['Availability engine', 'Customer portal', 'Automated reminders'],
        relativeComplexity: 'HIGH',
        assumptions: ['Requires custom backend & cancellation rules'],
      },
    ],
  },
  {
    conceptKey: 'payment_integration',
    matchKeys: ['feature.online_payments'],
    explanation: 'Online payment requirements vary widely depending on gateway, taxes, and refunds.',
    clarificationQuestion:
      'Which payment provider should be used, and do you need instant checkout or payment links/invoices?',
    alternatives: [
      {
        id: 'alt-pay-links',
        title: 'Alternative A — Hosted Payment Links',
        description: 'Redirect or send Razorpay/Stripe payment links after confirmation.',
        possibleComponents: ['Hosted payment link', 'Manual reconciliation'],
        relativeComplexity: 'LOW',
        assumptions: ['Minimal compliance scope', 'No cart required'],
      },
      {
        id: 'alt-pay-checkout',
        title: 'Alternative B — Integrated One-Time Checkout',
        description: 'Embedded checkout session with webhook order confirmation.',
        possibleComponents: ['Gateway SDK', 'Webhook verification', 'Receipt email'],
        relativeComplexity: 'MEDIUM',
        assumptions: ['Client provides verified merchant API keys'],
      },
      {
        id: 'alt-pay-multi',
        title: 'Alternative C — Subscriptions, Invoices & Refunds',
        description: 'Recurring billing, customer billing portal, and refund workflows.',
        possibleComponents: ['Billing portal', 'Recurring webhooks', 'Tax/GST invoicing'],
        relativeComplexity: 'HIGH',
        assumptions: ['Requires accounting/tax rules & webhook resilience'],
      },
    ],
  },
  {
    conceptKey: 'user_authentication',
    matchKeys: ['feature.authentication'],
    explanation: 'Login systems can be simple passwordless sign-in or multi-role access control.',
    clarificationQuestion:
      'Who needs to log in, and do you prefer social/OTP login or email and password with roles?',
    alternatives: [
      {
        id: 'alt-auth-magic',
        title: 'Alternative A — Magic Link / OTP Sign-In',
        description: 'Passwordless email or phone OTP via managed auth provider.',
        possibleComponents: ['OTP / magic link flow', 'Session handling'],
        relativeComplexity: 'LOW',
        assumptions: ['Single user role'],
      },
      {
        id: 'alt-auth-email',
        title: 'Alternative B — Email, Password & Reset',
        description: 'Standard signup, verification, password reset, and profile page.',
        possibleComponents: ['Registration', 'Password reset', 'Email verification'],
        relativeComplexity: 'MEDIUM',
        assumptions: ['Requires transactional email setup'],
      },
      {
        id: 'alt-auth-rbac',
        title: 'Alternative C — Multi-Role Access Control',
        description: 'Distinct admin, staff, and customer permissions.',
        possibleComponents: ['Role guardrails', 'Team invites', 'Audit access'],
        relativeComplexity: 'HIGH',
        assumptions: ['Requires role matrix definition'],
      },
    ],
  },
  {
    conceptKey: 'admin_dashboard',
    matchKeys: ['feature.admin_dashboard'],
    explanation: '"Admin dashboard" can mean viewing submissions in a spreadsheet or a full custom back-office.',
    clarificationQuestion:
      'What actions must admins perform inside the dashboard (view orders, edit catalog, manage users, or export reports)?',
    alternatives: [
      {
        id: 'alt-admin-sheet',
        title: 'Alternative A — Connected Sheet / Headless CMS',
        description: 'Sync submissions to Google Sheets or use an off-the-shelf CMS.',
        possibleComponents: ['Webhook to Sheet/CMS', 'Zero custom admin UI'],
        relativeComplexity: 'LOW',
        assumptions: ['No custom role permissions needed'],
      },
      {
        id: 'alt-admin-crud',
        title: 'Alternative B — Basic CRUD Management Panel',
        description: 'Protected admin route to update items and mark order statuses.',
        possibleComponents: ['Admin login', 'List/create/edit views'],
        relativeComplexity: 'MEDIUM',
        assumptions: ['Single admin role'],
      },
      {
        id: 'alt-admin-analytics',
        title: 'Alternative C — Full Analytics & Multi-Admin Portal',
        description: 'Charts, CSV exports, filtering, and staff activity logs.',
        possibleComponents: ['Reporting queries', 'Staff roles', 'Export tools'],
        relativeComplexity: 'HIGH',
        assumptions: ['Requires defined KPIs & data retention rules'],
      },
    ],
  },
  {
    conceptKey: 'search_functionality',
    matchKeys: ['feature.search'],
    explanation: 'Search ranges from basic client filtering to indexed multi-attribute search.',
    clarificationQuestion: 'What items should users search, and do they need filters (price, category, tags)?',
    alternatives: [
      {
        id: 'alt-search-filter',
        title: 'Alternative A — Client-Side Text Filter',
        description: 'Instant title/keyword filtering for small catalogs.',
        possibleComponents: ['Search input', 'Client filter'],
        relativeComplexity: 'LOW',
        assumptions: ['Fewer than ~200 items'],
      },
      {
        id: 'alt-search-faceted',
        title: 'Alternative B — Database Search + Filters',
        description: 'Paginated server queries with category/price filters.',
        possibleComponents: ['Query API', 'Filter chips', 'Pagination'],
        relativeComplexity: 'MEDIUM',
        assumptions: ['Defined filter taxonomy'],
      },
    ],
  },
  {
    conceptKey: 'chat_functionality',
    matchKeys: ['feature.chat'],
    explanation: 'Chat can mean a WhatsApp/Crisp widget or custom real-time messaging.',
    clarificationQuestion: 'Is a WhatsApp/third-party chat widget sufficient, or do you need in-app user-to-user chat?',
    alternatives: [
      {
        id: 'alt-chat-widget',
        title: 'Alternative A — WhatsApp / Support Widget',
        description: 'Floating launcher to WhatsApp or external helpdesk widget.',
        possibleComponents: ['Launcher button', 'External chat link'],
        relativeComplexity: 'LOW',
        assumptions: ['Conversations live outside the web app'],
      },
      {
        id: 'alt-chat-realtime',
        title: 'Alternative B — In-App Real-Time Chat',
        description: 'Persistent message threads, unread counts, and notifications.',
        possibleComponents: ['WebSockets/realtime DB', 'Message history', 'Moderation'],
        relativeComplexity: 'HIGH',
        assumptions: ['Requires user accounts and storage'],
      },
    ],
  },
  {
    conceptKey: 'notifications',
    matchKeys: ['feature.notifications'],
    explanation: 'Notifications vary across email, SMS/WhatsApp, and mobile push.',
    clarificationQuestion: 'Which channels should receive notifications (email, WhatsApp/SMS, or mobile push)?',
    alternatives: [
      {
        id: 'alt-notif-email',
        title: 'Alternative A — Transactional Email Only',
        description: 'Confirmation and status emails via Resend/Postmark.',
        possibleComponents: ['Email templates', 'Trigger hooks'],
        relativeComplexity: 'LOW',
        assumptions: ['Email address collected'],
      },
      {
        id: 'alt-notif-push',
        title: 'Alternative B — Multi-Channel Push + SMS/WhatsApp',
        description: 'Device push tokens and WhatsApp Business API templates.',
        possibleComponents: ['FCM/APNs setup', 'Approved WhatsApp templates'],
        relativeComplexity: 'HIGH',
        assumptions: ['Requires third-party template approval and messaging budget'],
      },
    ],
  },
  {
    conceptKey: 'visual_style',
    matchKeys: ['project.simplicity', 'project.purpose'],
    explanation: 'Subjective adjectives like "modern", "simple", or "clean" mean very different things to different clients.',
    clarificationQuestion: 'Can you share 1 or 2 reference websites whose visual style matches what you have in mind?',
    alternatives: [
      {
        id: 'alt-style-clean',
        title: 'Alternative A — Minimal Editorial Layout',
        description: 'Typography-led layout with generous whitespace and fast load.',
        possibleComponents: ['Standard grid', 'Brand color tokens'],
        relativeComplexity: 'LOW',
        assumptions: ['No custom illustrations or heavy motion'],
      },
      {
        id: 'alt-style-brand',
        title: 'Alternative B — Custom Interactive Showcase',
        description: 'Custom visual sections, bespoke photography framing, and subtle transitions.',
        possibleComponents: ['Custom components', 'Motion transitions'],
        relativeComplexity: 'MEDIUM',
        assumptions: ['Client supplies high-res imagery'],
      },
    ],
  },
];

const STYLE_VAGUE_WORDS = new Set(['modern', 'simple', 'clean', 'minimal', 'beautiful', 'nice', 'professional']);

export function simulateAmbiguities(
  requirements: Requirement[],
  vagueSpans: VagueSpan[],
): AmbiguityScenario[] {
  const scenarios: AmbiguityScenario[] = [];
  const usedConcepts = new Set<string>();

  for (const req of requirements) {
    if (req.status !== 'UNCLEAR' || req.intent === 'EXCLUDE') continue;

    for (const tpl of AMBIGUITY_TEMPLATES) {
      if (usedConcepts.has(tpl.conceptKey)) continue;
      if (!tpl.matchKeys.includes(req.normalizedKey)) continue;

      usedConcepts.add(tpl.conceptKey);
      scenarios.push({
        id: `amb-${tpl.conceptKey}-${req.id}`,
        requirementId: req.id,
        conceptKey: tpl.conceptKey,
        sourceEvidence: req.evidence,
        explanation: tpl.explanation,
        alternatives: tpl.alternatives.map((a) => ({
          ...a,
          origin: 'RULES_TEMPLATE',
        })),
        clarificationQuestion: tpl.clarificationQuestion,
      });
    }
  }

  // Also trigger visual_style simulator if subjective style words were flagged in vagueSpans
  const styleVague = vagueSpans.filter((v) => STYLE_VAGUE_WORDS.has(v.word.toLowerCase()));
  if (styleVague.length > 0 && !usedConcepts.has('visual_style')) {
    const styleTpl = AMBIGUITY_TEMPLATES.find((t) => t.conceptKey === 'visual_style');
    const purposeReq = requirements.find((r) => r.decisionKey === 'purpose');
    if (styleTpl) {
      scenarios.push({
        id: 'amb-visual_style',
        requirementId: purposeReq?.id ?? 'style-vague',
        conceptKey: 'visual_style',
        sourceEvidence: styleVague.slice(0, 3).map((v) => ({
          messageId: 'msg-1',
          quote: v.word,
          start: v.start,
          end: v.end,
        })),
        explanation: styleTpl.explanation,
        alternatives: styleTpl.alternatives.map((a) => ({
          ...a,
          origin: 'RULES_TEMPLATE',
        })),
        clarificationQuestion: styleTpl.clarificationQuestion,
      });
    }
  }

  return scenarios;
}
