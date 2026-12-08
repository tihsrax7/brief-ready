import { DECISION_KEYS } from './schema';
import type {
  DecisionApplicability,
  DecisionKey,
  ProjectCategory,
  Requirement,
} from './types';

export type ProjectTemplate = {
  category: ProjectCategory;
  label: string;
  description: string;
  defaultApplicability: Record<DecisionKey, DecisionApplicability>;
  decisionDisplayNames: Record<DecisionKey, string>;
  extraChecklistPrompts: string[];
};

const STANDARD_LABELS: Record<DecisionKey, string> = {
  purpose: 'Project purpose',
  pages: 'Pages / deliverables',
  features: 'Features & scope',
  content_owner: 'Content ownership',
  deadline: 'Deadline',
  budget: 'Budget',
  hosting_domain: 'Hosting & domain',
  done_criteria: 'Acceptance criteria',
};

const ALL_APPLICABLE: Record<DecisionKey, DecisionApplicability> = {
  purpose: 'APPLICABLE',
  pages: 'APPLICABLE',
  features: 'APPLICABLE',
  content_owner: 'APPLICABLE',
  deadline: 'APPLICABLE',
  budget: 'APPLICABLE',
  hosting_domain: 'APPLICABLE',
  done_criteria: 'APPLICABLE',
};

export const PROJECT_TEMPLATES: Record<ProjectCategory, ProjectTemplate> = {
  website: {
    category: 'website',
    label: 'Website',
    description: 'Marketing, business, portfolio, or informational website.',
    defaultApplicability: { ...ALL_APPLICABLE },
    decisionDisplayNames: { ...STANDARD_LABELS },
    extraChecklistPrompts: ['Responsiveness (desktop & mobile)', 'SEO basics & metadata'],
  },
  ecommerce: {
    category: 'ecommerce',
    label: 'E-commerce',
    description: 'Online store with product catalog, cart, checkout, and fulfillment.',
    defaultApplicability: { ...ALL_APPLICABLE },
    decisionDisplayNames: {
      ...STANDARD_LABELS,
      pages: 'Storefront pages & catalog',
      features: 'Catalog, payments, inventory & shipping',
    },
    extraChecklistPrompts: [
      'Product catalog size & variants',
      'Payment gateway & tax/shipping rules',
      'Inventory & return policy flow',
    ],
  },
  mobile_app: {
    category: 'mobile_app',
    label: 'Mobile App',
    description: 'iOS / Android mobile application.',
    defaultApplicability: { ...ALL_APPLICABLE },
    decisionDisplayNames: {
      ...STANDARD_LABELS,
      pages: 'App screens & flows',
      hosting_domain: 'App Store / Play Store & backend hosting',
    },
    extraChecklistPrompts: [
      'Supported platforms (iOS / Android)',
      'Device permissions & push notifications',
      'Store developer accounts',
    ],
  },
  web_app: {
    category: 'web_app',
    label: 'Web Application',
    description: 'Interactive SaaS, portal, or internal web dashboard.',
    defaultApplicability: { ...ALL_APPLICABLE },
    decisionDisplayNames: {
      ...STANDARD_LABELS,
      pages: 'Views, routes & dashboards',
      hosting_domain: 'Cloud hosting, auth & domain',
    },
    extraChecklistPrompts: ['User roles & authentication', 'Data export / API integrations'],
  },
  brand_design: {
    category: 'brand_design',
    label: 'Brand Identity / Logo',
    description: 'Logo, visual identity, brand guidelines, and asset pack.',
    defaultApplicability: {
      ...ALL_APPLICABLE,
      hosting_domain: 'NOT_APPLICABLE',
      features: 'UNKNOWN_APPLICABILITY',
    },
    decisionDisplayNames: {
      ...STANDARD_LABELS,
      pages: 'Logo variations & brand deliverables',
      features: 'File formats, usage rights & revisions',
      content_owner: 'Brand brief & reference assets',
    },
    extraChecklistPrompts: [
      'Deliverable file formats (SVG, PNG, PDF)',
      'Number of concepts & revision rounds',
      'Commercial usage rights',
    ],
  },
  graphic_design: {
    category: 'graphic_design',
    label: 'Graphic Design',
    description: 'Social creatives, print collateral, pitch decks, or UI mockups.',
    defaultApplicability: {
      ...ALL_APPLICABLE,
      hosting_domain: 'NOT_APPLICABLE',
      features: 'UNKNOWN_APPLICABILITY',
    },
    decisionDisplayNames: {
      ...STANDARD_LABELS,
      pages: 'Design deliverables & sizes',
      features: 'Formats & revision limits',
    },
    extraChecklistPrompts: ['Print vs digital dimensions', 'Source files & revisions'],
  },
  video_production: {
    category: 'video_production',
    label: 'Video Production',
    description: 'Promo videos, reels, product demos, or post-production editing.',
    defaultApplicability: {
      ...ALL_APPLICABLE,
      pages: 'UNKNOWN_APPLICABILITY',
      hosting_domain: 'NOT_APPLICABLE',
    },
    decisionDisplayNames: {
      ...STANDARD_LABELS,
      pages: 'Video count & duration',
      features: 'Resolution, aspect ratio, audio & captions',
      content_owner: 'Raw footage, script & voiceover owner',
    },
    extraChecklistPrompts: [
      'Duration & aspect ratio (16:9, 9:16)',
      'Resolution & editing revision rounds',
      'Music licensing & captions',
    ],
  },
  event: {
    category: 'event',
    label: 'Event Project',
    description: 'Event microsite, registration workflow, schedule, or event production.',
    defaultApplicability: { ...ALL_APPLICABLE },
    decisionDisplayNames: {
      ...STANDARD_LABELS,
      pages: 'Event pages / schedule sections',
      features: 'Registration, capacity, ticketing & venue info',
    },
    extraChecklistPrompts: ['Attendee capacity & RSVP flow', 'Schedule & speaker lineup'],
  },
  general: {
    category: 'general',
    label: 'General / Unknown',
    description: 'Flexible fallback template checking all 8 core decisions.',
    defaultApplicability: { ...ALL_APPLICABLE },
    decisionDisplayNames: { ...STANDARD_LABELS },
    extraChecklistPrompts: [],
  },
};

export function suggestProjectCategory(text: string): {
  category: ProjectCategory;
  reason: string;
} {
  const lower = text.toLowerCase();

  if (/\b(?:online\s+store|e-?commerce|checkout|shopping\s+cart|product\s+catalog|shopify)\b/i.test(lower)) {
    return {
      category: 'ecommerce',
      reason: 'Detected e-commerce keywords (store/catalog/checkout).',
    };
  }
  if (/\b(?:mobile\s+app|ios|android|play\s+store|app\s+store)\b/i.test(lower)) {
    return {
      category: 'mobile_app',
      reason: 'Detected mobile platform keywords (mobile app/iOS/Android).',
    };
  }
  if (/\b(?:web\s+app|saas|dashboard|portal|admin\s+panel)\b/i.test(lower)) {
    return {
      category: 'web_app',
      reason: 'Detected web application keywords (web app/SaaS/dashboard).',
    };
  }
  if (/\b(?:logo|brand\s+identity|branding|brand\s+kit)\b/i.test(lower) && !/\bwebsite|site\b/i.test(lower)) {
    return {
      category: 'brand_design',
      reason: 'Detected brand/logo keywords without website deliverables.',
    };
  }
  if (/\b(?:promo\s+video|video|reel|editing|footage|animation)\b/i.test(lower) && !/\bwebsite|site\b/i.test(lower)) {
    return {
      category: 'video_production',
      reason: 'Detected video production keywords.',
    };
  }
  if (/\b(?:event|hackathon|conference|workshop|rsvp|ticketing)\b/i.test(lower)) {
    return {
      category: 'event',
      reason: 'Detected event keywords (event/conference/RSVP/tickets).',
    };
  }
  if (/\b(?:website|site|landing\s+page|one-pager|portfolio|web\s+design)\b/i.test(lower)) {
    return {
      category: 'website',
      reason: 'Detected website keywords.',
    };
  }

  return {
    category: 'general',
    reason: 'No single category dominated; using general 8-decision template.',
  };
}

export function resolveDecisionApplicability(
  category: ProjectCategory,
  requirements: Requirement[],
): Record<DecisionKey, DecisionApplicability> {
  const base = { ...PROJECT_TEMPLATES[category].defaultApplicability };

  // If the client actually brought up a decision marked NOT_APPLICABLE (e.g. hosting),
  // promote it to APPLICABLE so evidence is never ignored.
  for (const key of DECISION_KEYS) {
    if (base[key] !== 'APPLICABLE') {
      const hasEvidence = requirements.some(
        (r) => r.decisionKey === key && r.status !== 'MISSING',
      );
      if (hasEvidence) {
        base[key] = 'APPLICABLE';
      }
    }
  }

  return base;
}
