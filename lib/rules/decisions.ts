import { parseBudgetConstraint, parsePageCountConstraint } from '../evidence/numeric';
import { requirementToItem, verifyCandidateToRequirement } from '../evidence/verify';
import { DECISION_KEYS } from '../schema';
import type { DecisionKey, Item, Requirement } from '../types';
import { extractDeadlineMatch } from './dates';
import { detectHinglishRequirements } from './hinglish';

function buildVerifiedRuleReq(
  id: string,
  decision: DecisionKey,
  status: 'CONFIRMED' | 'UNCLEAR' | 'MISSING',
  statement: string,
  quote: string | null,
  request: string,
  messageId: string,
  extra: Partial<Parameters<typeof verifyCandidateToRequirement>[1]> = {},
): Requirement {
  return verifyCandidateToRequirement(
    {
      id: `${messageId}-${id}`,
      decision,
      status,
      label: statement,
      quote,
      source: 'rules',
    },
    {
      messageId,
      messageText: request,
      ...extra,
    },
  );
}

function detectPurpose(request: string, messageId: string): Requirement[] {
  const concreteForPattern =
    /\b(?:website|web\s+app|mobile\s+app|app|site|e-commerce\s+store|online\s+store|store|shop|platform|portal|landing\s+page|portfolio|blog|logo|brand\s+identity|video|event\s+page)\s+(?:for|about)\s+[^.!?\n,;]+/i;
  const forMatch = concreteForPattern.exec(request);
  if (forMatch) {
    return [
      buildVerifiedRuleReq(
        'rules-purpose-1',
        'purpose',
        'CONFIRMED',
        `Project purpose: ${forMatch[0]}`,
        forMatch[0],
        request,
        messageId,
      ),
    ];
  }

  const buildPattern =
    /\b(?:redesign|build|create|launch|make|need|want)\s+(?:a|an|our|my|the)\s+(?:[A-Za-z0-9'’-]+\s+){0,3}(?:website|web\s+app|mobile\s+app|app|site|store|shop|platform|portal|landing\s+page|portfolio|blog|logo|video)\b/i;
  const buildMatch = buildPattern.exec(request);
  if (buildMatch) {
    return [
      buildVerifiedRuleReq(
        'rules-purpose-1',
        'purpose',
        'CONFIRMED',
        `Project purpose: ${buildMatch[0]}`,
        buildMatch[0],
        request,
        messageId,
      ),
    ];
  }

  return [];
}

function detectPages(request: string, messageId: string): Requirement[] {
  const reqs: Requirement[] = [];
  const seenQuotes = new Set<string>();

  const rangePattern =
    /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:-|–|—|to)\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+pages?\b/gi;
  for (const match of request.matchAll(rangePattern)) {
    const q = match[0];
    if (!seenQuotes.has(q.toLowerCase())) {
      seenQuotes.add(q.toLowerCase());
      const parsed = parsePageCountConstraint(q);
      reqs.push(
        buildVerifiedRuleReq(
          `rules-pages-${reqs.length + 1}`,
          'pages',
          'UNCLEAR',
          `Page count range: ${q}`,
          q,
          request,
          messageId,
          { numericConstraint: parsed.constraint ?? undefined },
        ),
      );
    }
  }

  const vaguePagesPattern = /\b(?:a\s+few|some|several|couple\s+of|multiple|various|many)\s+pages?\b/gi;
  for (const match of request.matchAll(vaguePagesPattern)) {
    const q = match[0];
    if (!seenQuotes.has(q.toLowerCase())) {
      seenQuotes.add(q.toLowerCase());
      reqs.push(
        buildVerifiedRuleReq(
          `rules-pages-${reqs.length + 1}`,
          'pages',
          'UNCLEAR',
          `Unspecified pages: ${q}`,
          q,
          request,
          messageId,
        ),
      );
    }
  }

  const concreteCountPattern =
    /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\s+pages?\b|\b(?:a\s+)?one[-\s]pager\b|\bsingle[-\s]page(?:\s+(?:site|website|app))?\b/gi;
  for (const match of request.matchAll(concreteCountPattern)) {
    const q = match[0];
    const alreadyInRange = [...seenQuotes].some((sq) => sq.includes(q.toLowerCase()));
    if (!alreadyInRange && !seenQuotes.has(q.toLowerCase())) {
      seenQuotes.add(q.toLowerCase());
      const parsed = parsePageCountConstraint(q);
      reqs.push(
        buildVerifiedRuleReq(
          `rules-pages-${reqs.length + 1}`,
          'pages',
          'CONFIRMED',
          `Pages specified: ${q}`,
          q,
          request,
          messageId,
          { numericConstraint: parsed.constraint ?? undefined },
        ),
      );
    }
  }

  const namedPagesPattern =
    /\b(?:home|about|contact|menu|services|pricing|faq|team|portfolio|shop|blog|booking|checkout|adopt|volunteer|privacy|terms)\s+pages?\b/gi;
  for (const match of request.matchAll(namedPagesPattern)) {
    const q = match[0];
    if (!seenQuotes.has(q.toLowerCase())) {
      seenQuotes.add(q.toLowerCase());
      reqs.push(
        buildVerifiedRuleReq(
          `rules-pages-${reqs.length + 1}`,
          'pages',
          'CONFIRMED',
          `Named page: ${q}`,
          q,
          request,
          messageId,
        ),
      );
    }
  }

  // Also detect list of page names right after "pages:" (e.g. "four pages: Home, Menu, About and Contact")
  const pageListAfterColon =
    /\bpages?\s*:\s*([A-Za-z0-9,\s]+?)(?=[.!?\n]|$)/gi;
  for (const listMatch of request.matchAll(pageListAfterColon)) {
    const listText = listMatch[1] ?? '';
    const pageWordRegex =
      /\b(home|about|contact|menu|services|pricing|faq|team|portfolio|shop|blog|booking|checkout|adopt|volunteer)\b/gi;
    for (const pm of listText.matchAll(pageWordRegex)) {
      const pageToken = pm[0];
      const alreadyCaptured = reqs.some(
        (r) => r.normalizedKey === `deliverable.page.${pageToken.toLowerCase()}`,
      );
      if (!alreadyCaptured) {
        reqs.push(
          buildVerifiedRuleReq(
            `rules-pages-${reqs.length + 1}`,
            'pages',
            'CONFIRMED',
            `Named page: ${pageToken}`,
            pageToken,
            request,
            messageId,
            { normalizedKeyHint: `deliverable.page.${pageToken.toLowerCase()}` },
          ),
        );
      }
    }
  }

  return reqs;
}

function detectFeatures(request: string, messageId: string): Requirement[] {
  const reqs: Requirement[] = [];
  const occupied: Array<[number, number]> = [];

  const overlaps = (start: number, end: number) =>
    occupied.some(([s, e]) => start < e && end > s);

  // Explicit WhatsApp ordering is concrete & clear
  const whatsappOrderPattern =
    /\b(?:order(?:ing)?\s+(?:through|via|on)\s+whatsapp|whatsapp\s+order(?:ing)?|whatsapp\s+button)\b/gi;
  for (const match of request.matchAll(whatsappOrderPattern)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (!overlaps(start, end)) {
      occupied.push([start, end]);
      reqs.push(
        buildVerifiedRuleReq(
          `rules-features-${reqs.length + 1}`,
          'features',
          'CONFIRMED',
          `Feature: ${match[0]}`,
          match[0],
          request,
          messageId,
          { normalizedKeyHint: 'feature.whatsapp_ordering' },
        ),
      );
    }
  }

  const vagueFeaturePatterns: Array<{ pattern: RegExp; label: (q: string) => string }> = [
    {
      pattern: /\ba\s+way\s+(?:for\s+\w+\s+)?to\s+[^.!?\n,;]+/gi,
      label: (q) => `Feature (scope unclear): ${q}`,
    },
    {
      pattern:
        /\b(?:online\s+ordering|order\s+cakes|cake\s+ordering|booking\s+system|online\s+booking|appointment\s+booking|payment\s+integration|online\s+payments?|payment\s+gateway|payments?|checkout|user\s+accounts?|login\s+system|login|sign\s*up|authentication|admin\s+panel|admin\s+dashboard|dashboard|integrations?)\b/gi,
      label: (q) => `Feature (details needed): ${q}`,
    },
  ];

  for (const { pattern, label } of vagueFeaturePatterns) {
    for (const match of request.matchAll(pattern)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (!overlaps(start, end)) {
        occupied.push([start, end]);
        // verifyCandidateToRequirement inspects local clause context:
        // if negated ("don't need a login system"), intent becomes EXCLUDE and status CONFIRMED;
        // if positive without details, remains UNCLEAR!
        const req = buildVerifiedRuleReq(
          `rules-features-${reqs.length + 1}`,
          'features',
          'UNCLEAR',
          label(match[0]),
          match[0],
          request,
          messageId,
        );
        if (req.intent === 'EXCLUDE') {
          reqs.push({
            ...req,
            status: 'CONFIRMED',
            statement: `Excluded: ${match[0]}`,
          });
        } else {
          reqs.push(req);
        }
      }
    }
  }

  const concreteFeaturePatterns: Array<{ pattern: RegExp; label: (q: string) => string }> = [
    {
      pattern:
        /\b(?:our\s+menu|digital\s+menu|menu\s+is\s+visible|menu|contact\s+form|photo\s+gallery|image\s+gallery|gallery|newsletter(?:\s+signup)?|search\s+bar|search|calendar|reviews|testimonials|blog\s+section|rsvp\s+form|ticket\s+booking|live\s+chat)\b/gi,
      label: (q) => `Feature: ${q}`,
    },
  ];

  for (const { pattern, label } of concreteFeaturePatterns) {
    for (const match of request.matchAll(pattern)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      // Avoid matching "menu" inside "Menu page" if already part of named pages list
      const after = request.slice(end, end + 6);
      if (/^\s+page\b/i.test(after)) continue;

      if (!overlaps(start, end)) {
        occupied.push([start, end]);
        const req = buildVerifiedRuleReq(
          `rules-features-${reqs.length + 1}`,
          'features',
          'CONFIRMED',
          label(match[0]),
          match[0],
          request,
          messageId,
        );
        if (req.intent === 'EXCLUDE') {
          reqs.push({
            ...req,
            status: 'CONFIRMED',
            statement: `Excluded: ${match[0]}`,
          });
        } else {
          reqs.push(req);
        }
      }
    }
  }

  return reqs;
}

function detectContentOwner(request: string, messageId: string): Requirement[] {
  const reqs: Requirement[] = [];

  const confirmedPatterns: readonly RegExp[] = [
    /\b(?:we|i|client)\s+(?:will|['’]ll)?\s*(?:provide|send|supply|have)\s+(?:all\s+)?(?:the\s+)?(?:copy|text|content)\s+and\s+(?:photos|images|pictures|media|assets)\b/i,
    /\b(?:we|i|client)\s+(?:will|['’]ll)?\s*(?:provide|send|supply|have)\s+(?:all\s+)?(?:the\s+)?(?:photos|images|pictures)\s+and\s+(?:text|copy|content)\b/i,
    /\b(?:we|i)\s+(?:already\s+)?have\s+all\s+(?:the\s+)?(?:text|copy|content|photos|images|assets)\b/i,
  ];

  for (const pattern of confirmedPatterns) {
    const match = pattern.exec(request);
    if (match) {
      return [
        buildVerifiedRuleReq(
          'rules-content-1',
          'content_owner',
          'CONFIRMED',
          `Content ownership: ${match[0]}`,
          match[0],
          request,
          messageId,
        ),
      ];
    }
  }

  // Split photo and copy responsibilities: "We will send photos; you write the text."
  const photoSendMatch =
    /\b(?:we|i)\s*(?:['’]ll|\s+will)?\s*(?:send|provide|share|give)\s+(?:you\s+)?(?:our\s+|the\s+)?(?:photos|images|pictures|logo)(?:\s+(?:later|soon))?\b/i.exec(
      request,
    );
  const copyAgencyMatch =
    /\b(?:you|freelancer|agency)\s+(?:will|['’]ll|can)?\s*write\s+(?:all\s+)?(?:the\s+)?(?:copy|text|content)\b/i.exec(
      request,
    );

  if (photoSendMatch && copyAgencyMatch) {
    const photoLater = /\b(?:later|soon)\b/i.test(photoSendMatch[0]);
    reqs.push(
      buildVerifiedRuleReq(
        'rules-content-photos',
        'content_owner',
        photoLater ? 'UNCLEAR' : 'CONFIRMED',
        `Client provides photos: ${photoSendMatch[0]}`,
        photoSendMatch[0],
        request,
        messageId,
        { normalizedKeyHint: 'responsibility.content.photography' },
      ),
    );
    reqs.push(
      buildVerifiedRuleReq(
        'rules-content-copy',
        'content_owner',
        'CONFIRMED',
        `Freelancer writes copy: ${copyAgencyMatch[0]}`,
        copyAgencyMatch[0],
        request,
        messageId,
        { normalizedKeyHint: 'responsibility.content.copywriting' },
      ),
    );
    return reqs;
  }

  if (photoSendMatch) {
    return [
      buildVerifiedRuleReq(
        'rules-content-1',
        'content_owner',
        'UNCLEAR',
        `Partial or unscheduled content ownership (copywriting unresolved): ${photoSendMatch[0]}`,
        photoSendMatch[0],
        request,
        messageId,
      ),
    ];
  }

  if (copyAgencyMatch) {
    return [
      buildVerifiedRuleReq(
        'rules-content-1',
        'content_owner',
        'UNCLEAR',
        `Copywriting assigned (visual assets unresolved): ${copyAgencyMatch[0]}`,
        copyAgencyMatch[0],
        request,
        messageId,
      ),
    ];
  }

  const havePartialMatch =
    /\b(?:we\s+have|got)\s+(?:our|a|the)\s+(?:logo|photos|images|copy|text)\b/i.exec(request);
  if (havePartialMatch) {
    return [
      buildVerifiedRuleReq(
        'rules-content-1',
        'content_owner',
        'UNCLEAR',
        `Partial content assets: ${havePartialMatch[0]}`,
        havePartialMatch[0],
        request,
        messageId,
      ),
    ];
  }

  return [];
}

function detectDeadline(request: string, messageId: string): Requirement[] {
  const match = extractDeadlineMatch(request);

  if (match.kind === 'date' && match.quote) {
    return [
      buildVerifiedRuleReq(
        'rules-deadline-1',
        'deadline',
        'CONFIRMED',
        `Target date: ${match.quote}`,
        match.quote,
        request,
        messageId,
      ),
    ];
  }

  if (match.kind === 'relative' && match.quote) {
    return [
      buildVerifiedRuleReq(
        'rules-deadline-1',
        'deadline',
        'UNCLEAR',
        `Relative timeline (needs exact date): ${match.quote}`,
        match.quote,
        request,
        messageId,
      ),
    ];
  }

  if (match.kind === 'none' && match.quote) {
    return [
      buildVerifiedRuleReq(
        'rules-deadline-1',
        'deadline',
        'UNCLEAR',
        `Vague urgency (not a date): ${match.quote}`,
        match.quote,
        request,
        messageId,
      ),
    ];
  }

  const vagueTimelinePattern =
    /\b(?:deadline|timeline|launch\s+date|due\s+date)\s+(?:is\s+)?(?:flexible|open|tbd|unknown|not\s+set)\b/i;
  const vagueMatch = vagueTimelinePattern.exec(request);
  if (vagueMatch) {
    return [
      buildVerifiedRuleReq(
        'rules-deadline-1',
        'deadline',
        'UNCLEAR',
        `Unspecified timeline: ${vagueMatch[0]}`,
        vagueMatch[0],
        request,
        messageId,
      ),
    ];
  }

  return [];
}

function detectBudget(request: string, messageId: string): Requirement[] {
  // Range or approximate budget
  const approxOrRangePattern =
    /\b(?:somewhere\s+around|around|about|roughly|approx(?:imately)?|maybe)\s+(?:[$₹€£]\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?|\d[\d,]*(?:\.\d+)?\s*(?:[kKmM]|USD|INR|EUR|GBP|dollars?|rupees?|rs\.?))\b|(?:[$₹€£]\s*)?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?\s*(?:-|–|—|to)\s*(?:[$₹€£]\s*)?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?/i;
  const approxMatch = approxOrRangePattern.exec(request);
  if (approxMatch) {
    const parsed = parseBudgetConstraint(approxMatch[0]);
    return [
      buildVerifiedRuleReq(
        'rules-budget-1',
        'budget',
        'UNCLEAR',
        `Approximate or ranged budget: ${approxMatch[0]}`,
        approxMatch[0],
        request,
        messageId,
        { numericConstraint: parsed.constraint ?? undefined },
      ),
    ];
  }

  // Max-bound or exact concrete budget with currency
  const maxConcretePattern =
    /\b(?:max(?:imum)?\s+budget(?:\s+is)?|budget\s+(?:is\s+)?(?:up\s+to|under|at\s+most)|up\s+to|under)\s+(?:[$₹€£]\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?|\b(?:rs\.?|inr|usd|eur|gbp)\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?)/i;
  const maxMatch = maxConcretePattern.exec(request);
  if (maxMatch) {
    const parsed = parseBudgetConstraint(maxMatch[0]);
    return [
      buildVerifiedRuleReq(
        'rules-budget-1',
        'budget',
        'CONFIRMED',
        `Maximum budget ceiling: ${maxMatch[0]}`,
        maxMatch[0],
        request,
        messageId,
        {
          numericConstraint: parsed.constraint ?? undefined,
          normalizedKeyHint: 'constraint.budget.maximum',
        },
      ),
    ];
  }

  const concreteBudgetPattern =
    /(?:[$₹€£]\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKmM])?|\b(?:rs\.?|inr|usd|eur|gbp)\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKmM])?\b|\b\d[\d,]*(?:\.\d+)?(?:\s?[kKmM])?\s?(?:USD|INR|EUR|GBP|CAD|AUD|dollars|rupees|rs\.?|bucks)\b)/i;
  const concreteMatch = concreteBudgetPattern.exec(request);
  if (concreteMatch) {
    const parsed = parseBudgetConstraint(concreteMatch[0]);
    return [
      buildVerifiedRuleReq(
        'rules-budget-1',
        'budget',
        'CONFIRMED',
        `Stated budget: ${concreteMatch[0]}`,
        concreteMatch[0],
        request,
        messageId,
        { numericConstraint: parsed.constraint ?? undefined },
      ),
    ];
  }

  // Ambiguous numeric without currency: "budget is 10k"
  const currencyMissingPattern = /\bbudget\s+(?:is\s+)?\d[\d,]*(?:\.\d+)?\s*[kKmM]\b/i;
  const missingCurrMatch = currencyMissingPattern.exec(request);
  if (missingCurrMatch) {
    const parsed = parseBudgetConstraint(missingCurrMatch[0]);
    return [
      buildVerifiedRuleReq(
        'rules-budget-1',
        'budget',
        'UNCLEAR',
        `Budget amount without currency: ${missingCurrMatch[0]}`,
        missingCurrMatch[0],
        request,
        messageId,
        { numericConstraint: parsed.constraint ?? undefined },
      ),
    ];
  }

  const vagueBudgetPattern =
    /\b(?:budget\s+(?:is\s+)?(?:flexible|tight|small|low|limited|open|tbd|negotiable|not\s+sure)|flexible\s+budget|tight\s+budget|low\s+budget|no\s+fixed\s+budget)\b/i;
  const vagueMatch = vagueBudgetPattern.exec(request);
  if (vagueMatch) {
    return [
      buildVerifiedRuleReq(
        'rules-budget-1',
        'budget',
        'UNCLEAR',
        `Unclear budget: ${vagueMatch[0]}`,
        vagueMatch[0],
        request,
        messageId,
      ),
    ];
  }

  return [];
}

function detectHostingDomain(request: string, messageId: string): Requirement[] {
  const reqs: Requirement[] = [];

  // Split: "already have a domain, but need you to arrange hosting"
  const haveDomainMatch =
    /\b(?:already\s+have|we\s+own|bought|registered)\s+(?:a\s+|the\s+|our\s+)?domain\b/i.exec(
      request,
    );
  const needHostingMatch =
    /\b(?:need\s+(?:you\s+to\s+)?(?:arrange|set\s*up|handle|buy|manage)\s+hosting|arrange\s+hosting)\b/i.exec(
      request,
    );

  if (haveDomainMatch && needHostingMatch) {
    reqs.push(
      buildVerifiedRuleReq(
        'rules-domain-1',
        'hosting_domain',
        'CONFIRMED',
        `Client owns domain: ${haveDomainMatch[0]}`,
        haveDomainMatch[0],
        request,
        messageId,
        { normalizedKeyHint: 'responsibility.domain' },
      ),
    );
    reqs.push(
      buildVerifiedRuleReq(
        'rules-hosting-1',
        'hosting_domain',
        'UNCLEAR',
        `Freelancer to arrange hosting (provider/account unspecified): ${needHostingMatch[0]}`,
        needHostingMatch[0],
        request,
        messageId,
        { normalizedKeyHint: 'responsibility.hosting' },
      ),
    );
    return reqs;
  }

  const confirmedPatterns: readonly RegExp[] = [
    /\b(?:already\s+have|we\s+own|bought|registered)\s+(?:a\s+|the\s+|our\s+)?(?:domain|hosting)\b[^.!?\n,;]*/i,
    /\b(?:hosted?\s+on|using|on)\s+(?:godaddy|namecheap|cloudflare|vercel|netlify|aws|hostinger|bluehost|siteground|shopify|wix|squarespace)\b/i,
    /\bdomain\s+(?:is|at)\s+[a-z0-9.-]+\.[a-z]{2,}\b/i,
  ];

  for (const pattern of confirmedPatterns) {
    const match = pattern.exec(request);
    if (match) {
      return [
        buildVerifiedRuleReq(
          'rules-hosting-1',
          'hosting_domain',
          'CONFIRMED',
          `Hosting/domain: ${match[0]}`,
          match[0],
          request,
          messageId,
        ),
      ];
    }
  }

  const unclearPatterns: readonly RegExp[] = [
    /\b(?:domain|hosting|godaddy|namecheap|website\s+address|server|cpanel|dns)\b[^.!?\n,;]*/i,
  ];

  for (const pattern of unclearPatterns) {
    const match = pattern.exec(request);
    if (match) {
      return [
        buildVerifiedRuleReq(
          'rules-hosting-1',
          'hosting_domain',
          'UNCLEAR',
          `Hosting/domain mentioned (ownership/setup unclear): ${match[0]}`,
          match[0],
          request,
          messageId,
        ),
      ];
    }
  }

  return [];
}

function detectDoneCriteria(request: string, messageId: string): Requirement[] {
  const confirmedPatterns: readonly RegExp[] = [
    /\b(?:project\s+is\s+)?complete\s+when\s+[^.!?\n]+/i,
    /\b(?:should\s+)?works?\s+on\s+(?:mobile|phones?|desktop|tablet)(?:\s+and\s+(?:mobile|desktop|tablet))?\b/i,
    /\bmobile[-\s]responsive\b/i,
    /\bonce\s+we\s+approve[^.!?\n,;]*/i,
    /\bwhen\s+we\s+sign\s+off[^.!?\n,;]*/i,
    /\bready\s+when\s+[^.!?\n,;]*/i,
  ];

  for (const pattern of confirmedPatterns) {
    const match = pattern.exec(request);
    if (match) {
      return [
        buildVerifiedRuleReq(
          'rules-done-1',
          'done_criteria',
          'CONFIRMED',
          `Done criteria: ${match[0]}`,
          match[0],
          request,
          messageId,
        ),
      ];
    }
  }

  const unclearPatterns: readonly RegExp[] = [
    /\b(?:once\s+(?:it\s+)?looks?\s+(?:good|nice|great)|after\s+launch|ready\s+to\s+launch)\b/i,
  ];

  for (const pattern of unclearPatterns) {
    const match = pattern.exec(request);
    if (match) {
      return [
        buildVerifiedRuleReq(
          'rules-done-1',
          'done_criteria',
          'UNCLEAR',
          `Unclear done criteria: ${match[0]}`,
          match[0],
          request,
          messageId,
        ),
      ];
    }
  }

  return [];
}

const DETECTORS: Record<DecisionKey, (request: string, messageId: string) => Requirement[]> = {
  purpose: detectPurpose,
  pages: detectPages,
  features: detectFeatures,
  content_owner: detectContentOwner,
  deadline: detectDeadline,
  budget: detectBudget,
  hosting_domain: detectHostingDomain,
  done_criteria: detectDoneCriteria,
};

const MISSING_LABELS: Record<DecisionKey, string> = {
  purpose: 'Project purpose not stated',
  pages: 'Pages or screens not specified',
  features: 'Features not specified',
  content_owner: 'Content owner not specified',
  deadline: 'Deadline not specified',
  budget: 'Budget not specified',
  hosting_domain: 'Hosting and domain not specified',
  done_criteria: 'Done criteria not specified',
};

export function detectRequirements(request: string, messageId = 'msg-1'): Requirement[] {
  const reqs: Requirement[] = [];
  const hinglish = request.trim() ? detectHinglishRequirements(request, messageId) : [];

  for (const key of DECISION_KEYS) {
    const englishFound = request.trim() ? DETECTORS[key](request, messageId) : [];
    const hinglishForKey = hinglish.filter((h) => h.decisionKey === key);

    const combined = [...englishFound];
    for (const hReq of hinglishForKey) {
      const hQuote = hReq.evidence[0]?.quote.toLowerCase();
      const alreadyCovered = combined.some(
        (e) =>
          e.normalizedKey === hReq.normalizedKey &&
          e.intent === hReq.intent &&
          (hQuote ? e.evidence.some((sp) => sp.quote.toLowerCase().includes(hQuote) || hQuote.includes(sp.quote.toLowerCase())) : false),
      );
      if (!alreadyCovered) {
        combined.push(hReq);
      }
    }

    if (combined.length > 0) {
      reqs.push(...combined);
    } else {
      reqs.push(
        buildVerifiedRuleReq(
          `rules-${key}-missing`,
          key,
          'MISSING',
          MISSING_LABELS[key],
          null,
          request,
          messageId,
        ),
      );
    }
  }

  return reqs;
}

export function detectDecisions(request: string): Item[] {
  return detectRequirements(request).map(requirementToItem);
}
