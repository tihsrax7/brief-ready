import type { DecisionKey } from './types';

const FEATURE_KEY_MAP: Array<[RegExp, string]> = [
  [/\b(?:login|log\s*in|sign\s*in|sign\s*up|auth(?:entication)?|user\s+accounts?)\b/i, 'feature.authentication'],
  [/\b(?:online\s+payments?|payment\s+gateway|payments?|checkout|stripe|razorpay|upi)\b/i, 'feature.online_payments'],
  [/\b(?:whatsapp\s+(?:pe\s+)?order(?:ing)?|order\s+(?:via|through|on)\s+whatsapp|whatsapp\s+button)\b/i, 'feature.whatsapp_ordering'],
  [/\b(?:order\s+cakes|cake\s+ordering|online\s+ordering|order\s+request|ordering|order\s+form)\b/i, 'feature.ordering'],
  [/\b(?:admin\s+dashboard|admin\s+panel|dashboard)\b/i, 'feature.admin_dashboard'],
  [/\b(?:contact\s+form|inquiry\s+form)\b/i, 'feature.contact_form'],
  [/\b(?:appointment\s+booking|online\s+booking|booking\s+system|booking)\b/i, 'feature.booking'],
  [/\b(?:our\s+menu|digital\s+menu|menu)\b/i, 'feature.menu'],
  [/\b(?:photo\s+gallery|image\s+gallery|gallery)\b/i, 'feature.gallery'],
  [/\b(?:search\s+bar|search)\b/i, 'feature.search'],
  [/\b(?:newsletter(?:\s+signup)?)\b/i, 'feature.newsletter'],
  [/\b(?:live\s+chat|chat)\b/i, 'feature.chat'],
  [/\b(?:notifications?|push\s+notifications?)\b/i, 'feature.notifications'],
  [/\b(?:product\s+catalog|catalog)\b/i, 'feature.product_catalog'],
  [/\b(?:analytics)\b/i, 'feature.analytics'],
  [/\b(?:multilingual|multi[-\s]language)\b/i, 'feature.multilingual'],
  [/\b(?:rsvp\s+form|rsvp)\b/i, 'feature.rsvp'],
  [/\b(?:ticket\s+booking|tickets?)\b/i, 'feature.ticketing'],
  [/\b(?:cart|shopping\s+cart)\b/i, 'feature.cart'],
  [/\b(?:blog(?:\s+section)?)\b/i, 'feature.blog'],
  [/\b(?:calendar)\b/i, 'feature.calendar'],
  [/\b(?:reviews|testimonials)\b/i, 'feature.reviews'],
];

const PAGE_NAMES = [
  'home',
  'about',
  'contact',
  'menu',
  'services',
  'pricing',
  'faq',
  'team',
  'portfolio',
  'shop',
  'blog',
  'booking',
  'checkout',
  'adopt',
  'volunteer',
  'privacy',
  'terms',
];

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

/**
 * Maps a requirement statement/quote into a stable semantic key so compatible
 * additions (e.g., Menu page + Contact page) never collide while contradictory
 * changes to the same requirement (e.g., budget or authentication) are paired.
 */
export function normalizeRequirementKey(
  decisionKey: DecisionKey | 'other',
  statement: string,
  quote?: string | null,
): string {
  const combined = `${statement} ${quote ?? ''}`.trim();

  if (decisionKey === 'features') {
    for (const [pattern, key] of FEATURE_KEY_MAP) {
      if (pattern.test(combined)) {
        return key;
      }
    }
    return `feature.${slugify(quote || statement) || 'unspecified'}`;
  }

  if (decisionKey === 'pages') {
    for (const page of PAGE_NAMES) {
      if (new RegExp(`\\b${page}\\b`, 'i').test(combined)) {
        return `deliverable.page.${page}`;
      }
    }
    if (/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+pages?\b|\bone[-\s]pager\b|\bsingle[-\s]page\b|\bek\s+(?:hi\s+)?page\b/i.test(combined)) {
      return 'deliverable.pages.count';
    }
    return `deliverable.pages.${slugify(quote || statement) || 'unspecified'}`;
  }

  if (decisionKey === 'budget') {
    if (/\b(?:max(?:imum)?|up\s+to|at\s+most|under|tak)\b/i.test(combined)) {
      return 'constraint.budget.maximum';
    }
    return 'constraint.budget';
  }

  if (decisionKey === 'deadline') {
    return 'constraint.deadline';
  }

  if (decisionKey === 'content_owner') {
    const hasPhotos = /\b(?:photos?|images?|pictures?|media|screen\s+recordings?)\b/i.test(combined);
    const hasCopy = /\b(?:copy|text|written|content)\b/i.test(combined);
    const hasLogo = /\b(?:logo|branding)\b/i.test(combined);
    if (hasPhotos && !hasCopy) return 'responsibility.content.photography';
    if (hasCopy && !hasPhotos) return 'responsibility.content.copywriting';
    if (hasLogo && !hasPhotos && !hasCopy) return 'responsibility.content.branding';
    return 'responsibility.content.all';
  }

  if (decisionKey === 'hosting_domain') {
    const hasDomain = /\bdomain\b/i.test(combined);
    const hasHosting = /\b(?:hosting|hosted|server|vercel|netlify|cloudflare|aws)\b/i.test(combined);
    if (hasDomain && !hasHosting) return 'responsibility.domain';
    if (hasHosting && !hasDomain) return 'responsibility.hosting';
    return 'responsibility.hosting_domain';
  }

  if (decisionKey === 'done_criteria') {
    if (/\b(?:mobile|desktop|responsive)\b/i.test(combined)) {
      return 'acceptance.responsiveness';
    }
    if (/\b(?:approve|sign\s*off)\b/i.test(combined)) {
      return 'acceptance.signoff';
    }
    return 'acceptance.criteria';
  }

  if (decisionKey === 'purpose') {
    return 'project.purpose';
  }

  return `other.${slugify(quote || statement) || 'item'}`;
}
