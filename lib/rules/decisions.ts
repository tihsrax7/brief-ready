import { detectCurrencySymbol, parseBudgetConstraint, parsePageCountConstraint } from '../evidence/numeric';
import { requirementToItem, verifyCandidateToRequirement } from '../evidence/verify';
import { DECISION_KEYS } from '../schema';
import type { DecisionKey, Item, Requirement } from '../types';
import { extractAllConcreteDates, extractDeadlineMatch } from './dates';
import { correctTypos } from './typos';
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
    // Stop before details that belong to other decisions ("... with 6 pages: Home").
    forMatch[0] = forMatch[0].replace(/\s+(?:with|having|of)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b.*$/i, '').replace(/\s*:.*$/, '');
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
  const buildMatch =
    buildPattern.exec(request) ??
    /\b(?:need|want)\s+(?:a\s+)?(?:site|website|app)\s+redesign\b|\bneed\s+one\s+for\s+(?:our|my)\s+[^.!?\n,;]+?(?=\s+(?:with|that|which|having)\b|[.!?\n,;]|$)/i.exec(request);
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

  const vaguePagesPattern =
    /\b(?:a\s+few|some|several|couple\s+of|multiple|various|many|same|kuch|thode|bahut\s+saare)\s+pages?\b|\bpages?\s+(?:same\s+as\s+(?:before|now|current)|jitne\s+chahiye)\b/gi;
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
    /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\s+pages?\b|\b(?:a\s+)?one[-\s]pager\b|\bsingle[-\s]page(?:\s+(?:site|website|app))?\b|\b(?:bas\s+|sirf\s+)?ek\s+(?:hi\s+)?page\b/gi;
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

  // A list that ends in "page(s)": "Home, services, gallery aur booking page".
  const PAGE_WORD =
    /\b(?:home|about|contact|menu|services|pricing|faq|team|portfolio|shop|blog|booking|products|gallery|careers|testimonials|events|courses)\b/gi;
  for (const m of request.matchAll(/((?:[A-Za-z]+\s*,\s*)+[A-Za-z]+\s+(?:aur|and|&)\s+([a-z]+)\s+pages?)\b/gi)) {
    const q = m[1]!;
    if ((q.match(PAGE_WORD) ?? []).length < 3) continue;
    const last = `${m[2]} ${/pages$/i.test(q) ? 'pages' : 'page'}`.toLowerCase();
    seenQuotes.add(last);
    seenQuotes.add(q.toLowerCase());
    reqs.push(
      buildVerifiedRuleReq(`rules-pages-${reqs.length + 1}`, 'pages', 'CONFIRMED', `Pages: ${q}`, q, request, messageId),
    );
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
    /\bpages?\s*(?:only|total|chahiye)?\s*(:|-|–|for|like|including|such\s+as|\.)\s*([A-Za-z0-9,&\s]+?)(?=[.!?\n]|$)/gi;
  for (const listMatch of request.matchAll(pageListAfterColon)) {
    const listText = listMatch[2] ?? '';
    // "2 pages only. Home and Contact." counts only when the next sentence is just page names.
    if (listMatch[1] === '.') {
      const pageWords = listText.match(/\b(?:home|about|contact|menu|services|pricing|faq|team|portfolio|shop|blog|booking|products|gallery|careers|testimonials)\b/gi) ?? [];
      if (pageWords.length < 2 || listText.trim().split(/\s+/).length > 10) continue;
    }
    const pageWordRegex =
      /\b(home|about|contact|menu|services|pricing|faq|team|portfolio|shop|blog|booking|checkout|adopt|volunteer|products|gallery|careers|testimonials|certifications|events|courses)\b/gi;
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
  const pageListRanges: Array<[number, number]> = [];
  for (const m of request.matchAll(/\bpages?\s*(?:chahiye\s*)?(?::|for|like|including|such\s+as)\s*[A-Za-z0-9,&\s]+?(?=[.!?\n]|$)/gi)) {
    pageListRanges.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
  // Lists that end in "page(s)": "Home, services, gallery aur booking page".
  for (const m of request.matchAll(/(?:^|(?<=[.!?\n]))[^.!?\n]*?\b(?:aur|and|&)\s+[a-z]+\s+pages?\b/gi)) {
    if ((m[0].match(/,/g) ?? []).length >= 1) pageListRanges.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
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
        /\b(?:online\s+ordering|order\s+cakes|cake\s+ordering|booking\s+system|online\s+booking|appointment\s+booking|payment\s+integration|online\s+payments?|payment\s+gateway|payments?|checkout|user\s+accounts?|login\s+system|login|log\s+in|sign\s*in|sign\s*up|authentication|admin\s+panel|admin\s+dashboard|dashboard|integrations?)\b/gi,
      label: (q) => `Feature (details needed): ${q}`,
    },
  ];

  for (const { pattern, label } of vagueFeaturePatterns) {
    for (const match of request.matchAll(pattern)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (!overlaps(start, end)) {
        occupied.push([start, end]);
        // "payment karunga" / "payment de dunga" is the client paying us, not a feature.
        if (/pay/i.test(match[0]) && /^\s*(?:karunga|karungi|karenge|kar\s+dunga|kar\s+denge|de\s+dunga|de\s+denge|dunga|denge|milega|milegi|after|on\s+delivery\s+of)/i.test(request.slice(end, end + 20))) {
          continue;
        }
        // "Salon pe hi payment hoga" / "pay at the shop" / "cash on visit" means paying offline, not a website feature.
        if (
          /^payments?$/i.test(match[0]) &&
          (/\b(?:salon|shop|dukaan|dukan|store|counter|clinic|studio|office|ghar)\s+(?:pe|par|mein|me)\s+(?:hi\s+)?$/i.test(request.slice(Math.max(0, start - 30), start)) ||
            /^\s*(?:hoga|hogi|lenge|le\s+lenge)\b/i.test(request.slice(end, end + 12)) && /\b(?:pe|par)\s+(?:hi\s+)?$/i.test(request.slice(Math.max(0, start - 8), start)) ||
            /^\s+(?:in\s+person|at\s+the\s+(?:shop|salon|store|counter|clinic)|offline|in\s+cash)\b/i.test(request.slice(end, end + 25)))
        ) {
          continue;
        }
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
          { spanStart: start },
        );
        if (req.intent === 'EXCLUDE') {
          reqs.push({
            ...req,
            status: 'CONFIRMED',
            statement: `Excluded: ${match[0]}`,
          });
        } else if (
          /payment|gateway|checkout/i.test(match[0]) &&
          /\b(?:razorpay|stripe|payu|paytm|instamojo|cashfree|phonepe|paypal)\b/i.test(
            request.slice(Math.max(0, start - 60), end + 60),
          )
        ) {
          // A named provider ("Razorpay ka payment gateway") makes it concrete.
          reqs.push({ ...req, status: 'CONFIRMED' });
        } else {
          reqs.push(req);
        }
      }
    }
  }

  const concreteFeaturePatterns: Array<{ pattern: RegExp; label: (q: string) => string }> = [
    {
      pattern:
        /\b(?:order\s+(?:request\s+)?form|order\s+requests?|our\s+menu|digital\s+menu|menu\s+is\s+visible|menu|contact\s+form|enquiry\s+form|inquiry\s+form|quote\s+request\s+form|registration\s+form|photo\s+gallery|image\s+gallery|gallery|newsletter(?:\s+signup)?|search\s+bar|search|calendar|reviews|testimonials|blog\s+section|blog|rsvp\s+form|ticket\s+booking|live\s+chat|membership\s+plans?|google\s+maps?|location\s+map|location|instagram\s+link|social\s+media\s+links?|(?:pdf\s+)?catalog(?:ue)?|filters?|cash\s+on\s+delivery|upi|donation\s+(?:button|page|form)|donations?|admission\s+form|table\s+booking|sms\s+reminders?|email\s+reminders?|whatsapp\s+button|notes\s+download|downloadable\s+notes|chat(?:bot)?|registration(?:\s+form)?|mobile\s+app|result\s+check|\d+\s*(?:(?:-|–|to)\s*\d+\s*)?products?|product\s+(?:listing|catalog(?:ue)?|page)s?|razorpay|stripe|payu|paytm|instamojo|cashfree)\b/gi,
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
      // "Pages: Home, Blog, Gallery" names pages, not features.
      if (pageListRanges.some(([s, e]) => start >= s && end <= e)) continue;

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
          { spanStart: start },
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
    // Tap-to-pick answers from the client link: "Please arrange the text and photos".
    /\bplease\s+(?:arrange|handle)\s+(?:all\s+)?(?:the\s+)?(?:text|copy|content)\s+and\s+(?:photos|images|pictures)\b(?:\s+for\s+me)?/i,
    // Hinglish: "Text aur photos main bhejunga", "Text aur photos aap arrange kar dijiye".
    /\b(?:text|content)\s+(?:aur|and|&)\s+(?:photos|images|pics)\s+(?:main|mai|mein|hum)\s+(?:bhejunga|bhejungi|bhej\s+dunga|bhej\s+dungi|denge|dunga|dungi)\b/i,
    /\b(?:text|content)\s+(?:aur|and|&)\s+(?:photos|images|pics)\s+(?:aap|tum)\s+(?:arrange|bana|likh)\s*(?:kar\s+)?(?:dijiye|do|dena|lijiye)\b/i,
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
    // Every distinct date, so "by 10 December ... launch 5 January" can be flagged as a conflict.
    const dates = extractAllConcreteDates(request);
    const reqs = dates.map((d, i) =>
      buildVerifiedRuleReq(
        `rules-deadline-${i + 1}`,
        'deadline',
        'CONFIRMED',
        `Target date: ${d.quote}`,
        d.quote,
        request,
        messageId,
        { spanStart: d.start },
      ),
    );
    return reqs.length > 0
      ? reqs
      : [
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

// Money amounts: ₹15,000 · Rs 40,000 · $2,500 · 20k · 1.5 lakh · 25-30k · 50 hazar
const MONEY_NUM = String.raw`\d(?:[\d,]*\d)?(?:\.\d+)?`;
const MONEY_SUFFIX = String.raw`(?:\s*(?:k|K|lakhs?|lacs?|L|cr(?:ores?)?|hazar|thousand)\b)`;
const CURRENCY_BEFORE = String.raw`(?:[$₹€£]\s*|\b(?:rs\.?|inr|usd|eur|gbp)\s*)`;
const CURRENCY_AFTER = String.raw`(?:\s*(?:USD|INR|EUR|GBP|CAD|AUD|dollars?|rupees?|rs\.?|bucks|\/-))`;
const MONEY_AMOUNT = `${CURRENCY_BEFORE}?${MONEY_NUM}${MONEY_SUFFIX}?(?:${CURRENCY_AFTER})?`;
// A number followed by one of these is a count, a duration or a date, never money.
const NOT_MONEY_AFTER =
  /^\s*(?:-|–|to)?\s*\d*\s*(?:pages?|pgs?|screens?|sections?|weeks?|wks?|days?|months?|mnths?|years?|yrs?|hours?|hrs?|products?|prods?|items?|people|users?|members?|students?|photos?|images?|languages?|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|am|pm|%|x\b)/i;
const BUDGET_WORD = /\b(?:budget|bajat|price|cost|pay|paisa|paise|amount|spend|quote|rate|charges?|fees?)\b/i;

function hasMoneySignal(amount: string): boolean {
  return (
    new RegExp(CURRENCY_BEFORE, 'i').test(amount) ||
    new RegExp(`${MONEY_NUM}${MONEY_SUFFIX}`, 'i').test(amount) ||
    new RegExp(`${CURRENCY_AFTER}`, 'i').test(amount)
  );
}

type BudgetHit = { start: number; end: number; quote: string; kind: 'range' | 'approx' | 'max' | 'exact' | 'nocurrency' };

/** Finds every budget statement in the text (not just the first), so conflicts can be flagged. */
export function findBudgetMentions(request: string): BudgetHit[] {
  const hits: BudgetHit[] = [];
  const taken = (s: number, e: number) => hits.some((h) => s < h.end && e > h.start);
  const add = (s: number, e: number, kind: BudgetHit['kind']) => {
    let start = s;
    let end = e;
    while (start < end && /\s/.test(request[start]!)) start += 1;
    while (end > start && /[\s,]/.test(request[end - 1]!)) end -= 1;
    if (end <= start || taken(start, end)) return;
    hits.push({ start, end, quote: request.slice(start, end), kind });
  };
  const clauseOf = (idx: number) => {
    let a = idx;
    while (a > 0 && !/[.!?\n;]/.test(request[a - 1]!)) a -= 1;
    return request.slice(a, idx);
  };

  const patterns: Array<{ re: RegExp; kind: BudgetHit['kind']; needsBudgetWord?: boolean }> = [
    // Range first, so "15-20k tak" stays one range instead of "20k tak" plus a stray "15".
    // Range: "25-30k", "₹10,000 to ₹15,000", "Budget 25 - 30 thousand"
    {
      re: new RegExp(`${MONEY_AMOUNT}\\s*(?:-|–|—|to)\\s*${MONEY_AMOUNT}`, 'gi'),
      kind: 'range',
    },
    // Max bound: "max 15k", "budget max 15k", "can't go above 15k", "not more than ₹10,000", "15k tak", "under $500"
    {
      re: new RegExp(
        String.raw`\b(?:(?:max(?:imum)?\s+budget|budget\s+(?:is\s+)?(?:max(?:imum)?|up\s+to|under|at\s+most|within|below))(?:\s+is)?|max(?:imum)?|up\s+to|under|below|within|at\s+most|not\s+more\s+than|no\s+more\s+than|(?:can\s*not|cannot|can['’]?t|won['’]?t|don['’]?t\s+want\s+to)\s+(?:go|spend|pay)\s+(?:above|beyond|over|more\s+than))\s+${MONEY_AMOUNT}|${MONEY_AMOUNT}\s+(?:max(?:imum)?|tak|ke\s+andar|ke\s+under|se\s+(?:zyada|jyada|upar|aage|uppar)\s+(?:nahi|nhi|mat|na))\b`,
        'gi',
      ),
      kind: 'max',
    },
    // Approximate: "around 15k", "20k ke aas paas", "lagbhag 1 lakh"
    {
      re: new RegExp(
        String.raw`\b(?:somewhere\s+around|around|about|roughly|approx(?:imately)?|approximately|maybe|lagbhag|~)\s*${MONEY_AMOUNT}|${MONEY_AMOUNT}\s+(?:ke\s+aas\s*paas|ke\s+around|approx(?:imately)?|or\s+so)\b`,
        'gi',
      ),
      kind: 'approx',
    },
    // Exact with a currency or lakh/k unit
    { re: new RegExp(MONEY_AMOUNT, 'gi'), kind: 'exact' },
  ];

  for (const { re, kind } of patterns) {
    for (const m of request.matchAll(re)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      const text = m[0];
      const numbers = text.match(/\d/g);
      if (!numbers) continue;
      if (NOT_MONEY_AFTER.test(request.slice(end))) continue;
      // A bare number ("6", "2027") is only money with a currency/unit or a budget word nearby.
      const signal = hasMoneySignal(text);
      const budgetWordNear = BUDGET_WORD.test(clauseOf(start).slice(-20));
      if (kind === 'approx' && !signal && !budgetWordNear) continue;
      if (kind === 'exact' || kind === 'range') {
        if (!signal && !budgetWordNear) continue;
        if (kind === 'exact' && !detectCurrencySymbol(text)) {
          // "Budget is 5000" with no currency: still a budget, currency unclear.
          add(start, end, 'nocurrency');
          continue;
        }
      }
      add(start, end, kind);
    }
  }

  return hits.sort((a, b) => a.start - b.start);
}

function detectBudget(request: string, messageId: string): Requirement[] {
  const reqs: Requirement[] = [];
  const hits = findBudgetMentions(request);

  for (const hit of hits) {
    // Quote the budget word too when it sits right before the amount ("Budget is 20k").
    const lead = /\b(?:budget|paise|paisa|bajat)\s+(?:is\s+|hai\s+|of\s+|:\s*)?$/i.exec(request.slice(Math.max(0, hit.start - 15), hit.start));
    const start = lead ? hit.start - lead[0].length : hit.start;
    const quote = request.slice(start, hit.end);
    const parsed = parseBudgetConstraint(quote);
    const id = `rules-budget-${reqs.length + 1}`;
    const extra = { numericConstraint: parsed.constraint ?? undefined, spanStart: start };

    if (hit.kind === 'range' || hit.kind === 'approx') {
      reqs.push(
        buildVerifiedRuleReq(id, 'budget', 'UNCLEAR', `Approximate or ranged budget: ${quote}`, quote, request, messageId, extra),
      );
    } else if (hit.kind === 'max') {
      reqs.push(
        buildVerifiedRuleReq(id, 'budget', 'CONFIRMED', `Maximum budget ceiling: ${quote}`, quote, request, messageId, {
          ...extra,
          normalizedKeyHint: 'constraint.budget.maximum',
        }),
      );
    } else if (hit.kind === 'nocurrency') {
      reqs.push(
        buildVerifiedRuleReq(id, 'budget', 'UNCLEAR', `Budget amount without currency: ${quote}`, quote, request, messageId, extra),
      );
    } else {
      reqs.push(buildVerifiedRuleReq(id, 'budget', 'CONFIRMED', `Stated budget: ${quote}`, quote, request, messageId, extra));
    }
  }

  if (reqs.length > 0) return reqs;

  const vagueBudgetPattern =
    /\b(?:budget\s+(?:is\s+)?(?:flexible|tight|small|low|limited|open|tbd|negotiable|not\s+sure)|flexible\s+budget|tight\s+budget|low\s+budget|no\s+fixed\s+budget|paisa\s+jitna\s+lagega|jitna\s+lagega|budget\s+(?:ki\s+)?(?:chinta|tension)\s+(?:mat|nahi)|budget\s+(?:is\s+)?(?:not\s+(?:yet\s+)?(?:decided|fixed|final(?:ised|ized)?)|undecided)|not\s+sure\s+about\s+(?:the\s+)?budget|budget\s+same\s+as\s+(?:last\s+time|before)|same\s+budget\s+as\s+(?:last\s+time|before)|budget\s+(?:ka\s+)?(?:abhi\s+)?(?:decide|fix|final|pakka|tay)\s+nahi|budget\s+baad\s+mein|budget\s+(?:thoda\s+)?(?:kam|tight|low)\s+hai|(?:paisa|paise|budget)\s+(?:koi\s+)?(?:problem|issue|dikkat|tension)\s+nahi|kitna\s+(?:kharcha|paisa|cost)\s+(?:aayega|lagega|hoga))\b/i;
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
    /\b(?:already\s+have|we\s+own|bought|registered)\s+(?:a\s+|the\s+|our\s+)?domain\b|\bdomain\s+(?:hum(?:are|ara)?|mere|mera|apna)\s+(?:paas|pass)\s+(?:hai|already\s+hai|pehle\s+se\s+hai)\b|\bdomain\s+(?:pehle\s+se|already)\s+hai\b/i.exec(
      request,
    );
  const needHostingMatch =
    /\b(?:need\s+(?:you\s+to\s+)?(?:arrange|set\s*up|handle|buy|manage)\s+hosting|arrange\s+hosting|hosting\s+(?:aap|tum|you)\s+(?:kar\s+dena|kar\s+do|dekh\s+lena|handle\s+kar\s+lena|le\s+lena|arrange\s+kar\s+dena|handle|manage|arrange))\b/i.exec(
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
    // "Hosting and domain we already have with GoDaddy", "host it on our existing domain sharmaca.in"
    /\b(?:hosting|domain)(?:\s+(?:and|&|aur|\+)\s+(?:hosting|domain))?\s+(?:we|i|hum)\s+(?:already\s+)?(?:have|own|hai)\b(?:[^.!?\n,;]|\.(?=[a-z]))*/i,
    /\b(?:our|my)\s+(?:existing|current|own)\s+(?:domain|hosting|server)\b(?:\s+[a-z0-9-]+\.[a-z]{2,}(?:\.[a-z]{2,})?)?/i,
    // Freelancer takes care of it: "hosting you handle please", "domain + hosting your side"
    /\b(?:hosting|domain)(?:\s*(?:and|&|aur|\+)\s*(?:hosting|host|domain))?\s+(?:(?:you|aap|tum)\s+(?:handle|manage|arrange|set\s*up|take\s+care\s+of|kar\s+dena|dekh\s+lena)|(?:your|aapki|aapke)\s+(?:side|taraf|end))\b[^.!?\n,;]*/i,
    /\b(?:already\s+have|we\s+own|bought|registered)\s+(?:a\s+|the\s+|our\s+)?(?:domain|hosting)\b[^.!?\n,;]*/i,
    /\b(?:hosted?\s+on|hosting\s+(?:on|with|is\s+on|at)|using|on|with)\s+(?:godaddy|namecheap|cloudflare|vercel|netlify|aws|hostinger|hostgator|bigrock|bluehost|siteground|shopify|wix|squarespace)\b/i,
    /\bdomain\s+(?:is|at)\s+[a-z0-9.-]+\.[a-z]{2,}\b/i,
    // Hinglish ownership, as in the client answer link: "Domain aur hosting client ke paas hai",
    // "Domain client ke paas hai, hosting freelancer arrange karega", "dono freelancer arrange karega".
    /\b(?:domain|hosting)(?:\s+(?:aur|and|&)\s+(?:domain|hosting))?(?:\s+dono)?\s+(?:client|freelancer|hum|humare|aap|aapke|mere|mera)\s+(?:ke\s+paas\s+(?:hai|hain)|arrange\s+(?:karega|karenge|karegi|kar\s+dega|kar\s+denge)|setup\s+(?:karega|karenge)|(?:dega|denge|lega|lenge))\b(?:[^.!?\n;]|\.(?=[a-z]))*/i,
    // Tap-to-pick answers from the client link.
    /\bplease\s+set\s*up\s+(?:the\s+)?(?:domain|hosting)(?:\s+(?:and|&|aur)\s+(?:the\s+)?(?:domain|hosting))?\s+for\s+me\b/i,
    /\b(?:domain|hosting)(?:\s+(?:aur|and|&)\s+(?:domain|hosting))?\s+(?:mere|hamare|apne)\s+paas\s+(?:pehle\s+se\s+)?(?:hai|hain)\b/i,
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
    /\b(?:domain|hosting|godaddy|namecheap|website\s+address|server|cpanel|dns)\b(?:[^.!?\n,;]|\.(?=[a-z]))*/i,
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
    /\b(?:(?:the\s+)?(?:site|website|app|project)\s+is\s+)?(?:done|finished|ready|complete)\s+(?:when|once)\s+[^.!?\n]+/i,
    /\b(?:we\s+will\s+|we['’]ll\s+)?(?:sign\s+off|accept|approve)\s+(?:it\s+)?(?:when|once|after)\s+[^.!?\n]+/i,
    /\b(?:should\s+)?works?\s+on\s+(?:mobile|phones?|desktop|tablet)(?:\s+and\s+(?:mobile|desktop|tablet))?\b/i,
    /\bmobile[-\s]responsive\b/i,
    /\bonce\s+we\s+approve[^.!?\n,;]*/i,
    /\bwhen\s+we\s+sign\s+off[^.!?\n,;]*/i,
    /\bready\s+when\s+[^.!?\n,;]*/i,
    /\bjab\s+(?:hum|main|mai|client)\s+approve\s+kar(?:enge|ungi|unga|e|ein)\b[^.!?\n]*/i,
    /\bjab\s+[^.!?\n]{3,60}?\s+(?:sahi|theek|thik|achha|accha|acha|properly)\s+(?:chale|chalega|chalegi|dikhe|ho\s+jaye)\s+tab\b[^.!?\n]*/i,
    /\bapprove\s+(?:hone|karne)\s+ke\s+baad\b[^.!?\n]*/i,
    /\bmobile\s+(?:pe|par|per|mein)\s+(?:bhi\s+)?(?:achha|acha|accha|sahi|theek|thik|badhiya)\s+(?:dikhna|dikhe|chalna|chale|lagna)\b[^.!?\n,;]*/i,
    /\b(?:works?|look(?:s)?\s+good|look(?:s)?\s+fine)\s+on\s+(?:all\s+)?(?:mobiles?|phones?)\b/i,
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

/**
 * Rules read a typo-corrected copy of the message ("bugdet" -> "budget", "3 pgs" -> "3 pages"),
 * then every evidence quote is mapped back to the client's exact original words.
 */
export function detectRequirements(request: string, messageId = 'msg-1'): Requirement[] {
  const corrected = correctTypos(request);
  const reqs = detectRequirementsOnText(corrected.text, messageId);
  if (corrected.corrections.length === 0) return reqs;
  return reqs.map((req) => {
    if (req.evidence.length === 0) return req;
    const evidence = req.evidence.map((span) => {
      const mapped = corrected.toOriginal(span.start, span.end);
      return { ...span, start: mapped.start, end: mapped.end, quote: request.slice(mapped.start, mapped.end) };
    });
    return { ...req, evidence };
  });
}

function detectRequirementsOnText(request: string, messageId: string): Requirement[] {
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
