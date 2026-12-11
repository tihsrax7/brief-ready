import type { Requirement } from '../types';
import { verifyCandidateToRequirement } from '../evidence/verify';

/**
 * Extracts requirements from common Hinglish / mixed-language Indian client
 * messages conservatively. Original Hinglish substrings are always preserved
 * as evidence quotes (never translated strings).
 */
export function detectHinglishRequirements(
  request: string,
  messageId = 'msg-1',
): Requirement[] {
  const results: Requirement[] = [];
  let seq = 0;

  const push = (
    decisionKey: Requirement['decisionKey'],
    status: Requirement['status'],
    statement: string,
    quote: string,
    extra: Partial<Parameters<typeof verifyCandidateToRequirement>[1]> = {},
  ) => {
    seq += 1;
    results.push(
      verifyCandidateToRequirement(
        {
          id: `hinglish-${decisionKey}-${seq}`,
          decision: decisionKey,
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
      ),
    );
  };

  // Purpose: "Ek website chahiye", "mujhe e-commerce site chahiye", "landing page bana do",
  // "bakery ke liye website chahiye", "restaurant ka app banana hai", "Logo banana hai meri cafe ke liye"
  const THING = String.raw`(?:website|web\s*site|site|app|store|logo|landing\s+page|portfolio|video|reel|e-?commerce\s+(?:site|store|website))`;
  const MAKE = String.raw`(?:chahiye|banana\s+hai|banani\s+hai|banwana\s+hai|banwani\s+hai|bana\s+do|bana\s+de|bana\s+dijiye|bana\s+dena|bana\s+doge|banao|edit\s+karna\s+hai|karna\s+hai|karwana\s+hai|karwani\s+hai|design\s+karwana\s+hai|design\s+karna\s+hai|redesign\s+karna\s+hai)`;
  const purposePatterns: RegExp[] = [
    new RegExp(String.raw`\b(?:[a-z-]+\s+){1,3}(?:ke|ki)\s+liye\s+(?:ek\s+)?(?:[a-z-]+\s+){0,2}${THING}\b(?:\s+${MAKE})?`, 'i'),
    new RegExp(String.raw`\b${THING}\s+${MAKE}\s+(?:meri|mere|mera|humari|humare|humara|apni|apne|apna)?\s*(?:[a-z-]+\s+){0,2}(?:ke|ki)\s+liye\b`, 'i'),
    new RegExp(String.raw`\b(?:[a-z-]+\s+){1,2}(?:ka|ki|ke)\s+(?:ek\s+)?(?:[a-z-]+\s+){0,2}${THING}\s+${MAKE}`, 'i'),
    new RegExp(String.raw`\b(?:[a-z-]+\s+){1,2}(?:ka|ki|ke)\s+(?:ek\s+)?(?:[a-z-]+\s+){0,1}(?:website|web\s*site|app)\b`, 'i'),
    new RegExp(String.raw`\b(?:ek|humko|hume|mujhe)\s+(?:[a-z-]+\s+){0,2}${THING}\s+${MAKE}`, 'i'),
    new RegExp(String.raw`\b(?:ek\s+)?${THING}\s+${MAKE}`, 'i'),
  ];
  for (const pattern of purposePatterns) {
    const m = pattern.exec(request);
    // "Teen page ki site chahiye" is a page count, not the project's purpose.
    if (m && /^(?:[a-z0-9-]+\s+)?pages?\s+(?:ka|ki|ke)\b/i.test(m[0])) continue;
    if (m) {
      push('purpose', 'CONFIRMED', `Project purpose: ${m[0]}`, m[0]);
      break;
    }
  }

  // Durations in Hinglish: "2 din mein", "1 hafte me", "agle hafte tak", "ek mahine mein"
  const durationMatch =
    /\b(?:\d+|ek|do|teen|char|paanch|das)\s*(?:-\s*\d+\s*)?(?:din|dino|hafte|hafton|hafta|mahine|mahina|week|weeks)\s+(?:mein|me|mai|ke\s+andar|tak)\b/i.exec(
      request,
    );
  if (durationMatch) {
    push('deadline', 'UNCLEAR', `Relative timeline (needs exact date): ${durationMatch[0]}`, durationMatch[0]);
  }

  // Deadline with a reference point but no exact date: "Diwali se pehle", "kal tak", "month end tak"
  const beforeEventMatch =
    /\b(?:diwali|holi|eid|christmas|navratri|ganesh\s+chaturthi|new\s+year|raksha\s+bandhan|durga\s+puja|pongal|onam|launch|event|exam(?:s)?|wedding|shaadi|sale|[a-z]+\s+(?:sale|event|launch))\s+se\s+pehle\b|\b(?:kal(?:\s+(?:subah|shaam|sham|raat|dopahar))?|parso|aaj(?:\s+(?:shaam|sham|raat))?|is\s+hafte|agle\s+hafte|is\s+mahine(?:\s+ke\s+end)?|agle\s+mahine(?:\s+ke\s+end)?|month\s+end|mahine\s+ke\s+end|next\s+week|next\s+month(?:\s+ke\s+end)?|(?:diwali|holi|eid|christmas|navratri|new\s+year|raksha\s+bandhan|durga\s+puja|pongal|onam|launch|event|sale)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\s+tak\b/i.exec(
      request,
    );
  if (beforeEventMatch) {
    push(
      'deadline',
      'UNCLEAR',
      `Timeline tied to an event or relative day (needs exact date): ${beforeEventMatch[0]}`,
      beforeEventMatch[0],
    );
  }

  // Deadline: "Jaldi bana dena", "Jaldi chahiye"
  const deadlineMatch = /\b(?:jaldi(?:\s+se)?\s+(?:bana\s+dena|chahiye|kar\s+dena)|jitna\s+jaldi\s+ho\s+sake)\b/i.exec(
    request,
  );
  if (deadlineMatch) {
    push('deadline', 'UNCLEAR', `Urgent Hinglish timeline (no exact date): ${deadlineMatch[0]}`, deadlineMatch[0]);
  }

  // Pages: "4-5 pages rakhna"
  const pagesRangeMatch = /\b\d+\s*-\s*\d+\s+pages?\s*(?:rakhna|chahiye|honge)?\b/i.exec(request);
  if (pagesRangeMatch) {
    push('pages', 'UNCLEAR', `Page count range: ${pagesRangeMatch[0]}`, pagesRangeMatch[0]);
  }

  // Budget is handled by the English budget detector, which understands
  // "20k ke aas paas", "15k tak" and ranges, so it is not repeated here.

  // Features: WhatsApp ordering ("WhatsApp pe order aana chahiye")
  const waMatch =
    /\bwhatsapp\s+(?:pe|par|per)\s+order(?:s)?\s+(?:aana\s+chahiye|aane\s+chahiye|aaye|aayenge|chahiye|lene\s+hai|lenge|aa\s+jaye)\b/i.exec(
      request,
    );
  if (waMatch) {
    push('features', 'CONFIRMED', 'WhatsApp ordering workflow', waMatch[0], {
      normalizedKeyHint: 'feature.whatsapp_ordering',
    });
  }

  // Features listed before "hona chahiye" / "chahiye":
  // "Membership plans, trainers ki details aur enquiry ka option hona chahiye"
  const NOT_FEATURE =
    /\b(?:website|site|app|design|look|style|budget|jaldi|deadline|photos?|content|logo|domain|hosting|nahi|nhi|mat|pages?|pehle|tak|before|diwali|holi|eid|christmas|navratri|kal|parso|hafte|mahine|week|month|\d+k?|modern|simple|clean|professional|accha|achha|acha|sundar|attractive|beautiful|nice|good|stylish|premium|mobile|colou?rs?|fast|hindi|english|marathi|gujarati|tamil|telugu|bengali|punjabi|kannada|malayalam|languages?|dono|payment\s+karunga)\b/i;
  for (const sentence of request.matchAll(/[^.!?\n]+/g)) {
    const listMatch =
      /^\s*(.+?)\s+(?:(?:ka|ki|ke)\s+option\s+)?(?:hona|hone|honi|bhi)?\s*(?:chahiye|chahie)\b/i.exec(
        sentence[0],
      );
    if (!listMatch?.[1]) continue;
    const listText = listMatch[1];
    // Negations, and look-and-feel sentences ("Design modern aur professional hona chahiye"), are not feature lists.
    if (/\b(?:nahi|nhi|mat|design|look|style|theme)\b/i.test(listText)) continue;
    for (const raw of listText.split(/\s*,\s*|\s+(?:aur|and|ya)\s+/i)) {
      let piece = raw.trim();
      // Keep "enquiry ka option" readable when the option phrase was split off.
      if (sentence[0].includes(`${piece} ka option`)) piece = `${piece} ka option`;
      const words = piece.split(/\s+/).length;
      if (piece.length < 3 || words > 5 || NOT_FEATURE.test(piece)) continue;
      push('features', 'CONFIRMED', `Feature: ${piece}`, piece);
    }
  }

  // Hinglish negations & deferrals on features
  const negFeatureMatch =
    /\b(?:online\s+payments?|payments?|payment\s+gateway|login|dashboard|booking|cart|checkout)\s+(?:nahi\s+chahiye|nhi\s+chahiye|nahi\s+chahie|mat\s+rakhna)\b/gi;
  for (const m of request.matchAll(negFeatureMatch)) {
    push('features', 'CONFIRMED', `Excluded: ${m[0]}`, m[0], {
      intentHint: 'EXCLUDE',
    });
  }

  const deferredFeatureMatch =
    /\b(?:online\s+payments?|payments?|login|dashboard|booking|app|chat)\s+(?:baad\s+mei?n|baad\s+me)\s+(?:karenge|dekhenge|add\s+karenge|lenge)\b/gi;
  for (const m of request.matchAll(deferredFeatureMatch)) {
    push('features', 'UNCLEAR', `Deferred feature (Phase 2 / later): ${m[0]}`, m[0], {
      modalityHint: 'TENTATIVE',
    });
  }

  const conditionalFeatureMatch =
    /\bagar\s+budget\s+(?:hua|raha|ho)\s+toh?\s+[^.!?\n,;]+/gi;
  for (const m of request.matchAll(conditionalFeatureMatch)) {
    push('features', 'UNCLEAR', `Conditional feature: ${m[0]}`, m[0], {
      modalityHint: 'CONDITIONAL',
    });
  }

  // Content responsibilities: "Photos hum bhej denge", "Content hum bhejenge", "Content aapko banana hai"
  const photosClientMatch =
    /\b(?:photos?|images?|logo)\s+(?:hum|main|mein|mai|humlog|me)\s+(?:bhejenge|bhej\s+denge|bhej\s+dunga|bhej\s+dungi|de\s+denge|de\s+dunga|de\s+dungi|dunga|dungi|denge|provide\s+karenge|provide\s+karunga)\b/i.exec(
      request,
    );
  if (photosClientMatch) {
    push('content_owner', 'CONFIRMED', `Client provides photos/assets: ${photosClientMatch[0]}`, photosClientMatch[0], {
      normalizedKeyHint: 'responsibility.content.photography',
    });
  }

  const contentClientMatch =
    /\b(?:content|text|copy)\s+(?:(?:aur|and)\s+(?:photos?|images?|logo)\s+)?(?:sab\s+|saara\s+|pura\s+)?(?:hum|main|mein|mai|humlog|me)\s+(?:bhejenge|bhej\s+denge|bhej\s+dunga|bhej\s+dungi|de\s+denge|de\s+dunga|de\s+dungi|dunga|dungi|denge|provide\s+karenge|provide\s+karunga)\b/i.exec(
      request,
    );
  if (contentClientMatch) {
    push('content_owner', 'CONFIRMED', `Client provides content: ${contentClientMatch[0]}`, contentClientMatch[0], {
      normalizedKeyHint: 'responsibility.content.copywriting',
    });
  }

  const copyAgencyMatch =
    /\b(?:content|text|copy)\s+(?:aapko|aap|tumhe|tum|aap\s+hi)\s+(?:banana\s+hai|likhna\s+hai|karna\s+hai|likh\s+dena|likh\s+do|likhoge|likhenge|likh\s+dijiye|bana\s+dena|dekh\s+lena)\b/i.exec(
      request,
    );
  if (copyAgencyMatch) {
    push('content_owner', 'CONFIRMED', `Freelancer writes content: ${copyAgencyMatch[0]}`, copyAgencyMatch[0], {
      normalizedKeyHint: 'responsibility.content.copywriting',
    });
  }

  // Hosting and domain: "hosting domain sab aapko hi karna hai", "domain le liya hai maine"
  const freelancerHostingMatch =
    /\b(?:hosting|domain)(?:\s+(?:aur\s+|and\s+|,\s*)?(?:hosting|domain))?\s+(?:sab\s+|bhi\s+)?(?:aapko|aap|tum|tumhe|tumko)\s+(?:hi\s+)?(?:karna|lena|dekhna|arrange\s+karna|setup\s+karna|kharidna)\s+(?:hai|hoga|padega)\b/i.exec(
      request,
    );
  if (freelancerHostingMatch) {
    push('hosting_domain', 'CONFIRMED', `Freelancer arranges hosting/domain: ${freelancerHostingMatch[0]}`, freelancerHostingMatch[0]);
  }
  const clientDomainMatch =
    /\bdomain\s+(?:le\s+liya|kharid\s+liya|liya\s+hua|already\s+liya|pehle\s+se\s+liya)\s+hai\b(?:\s+(?:maine|humne|hamne))?/i.exec(request);
  if (clientDomainMatch) {
    push('hosting_domain', 'CONFIRMED', `Client owns domain: ${clientDomainMatch[0]}`, clientDomainMatch[0], {
      normalizedKeyHint: 'responsibility.domain',
    });
  }

  // Languages: "hindi aur english dono mein", "3 language me chahiye: hindi, english, marathi"
  const languageMatch =
    /\b(?:hindi|english|marathi|gujarati|tamil|telugu|bengali|punjabi|kannada|malayalam|urdu)(?:\s*(?:,|aur|and|or|ya)\s*(?:hindi|english|marathi|gujarati|tamil|telugu|bengali|punjabi|kannada|malayalam|urdu))+(?:\s+(?:dono|teeno|sab)\s+(?:mein|me|mai))?/i.exec(
      request,
    );
  if (languageMatch) {
    push('features', 'CONFIRMED', `Site in more than one language: ${languageMatch[0]}`, languageMatch[0], {
      normalizedKeyHint: 'feature.multilingual',
    });
  }

  // Hosting undecided: "Hosting ka abhi decide nahi kiya"
  const hostingUndecidedMatch =
    /\b(?:hosting|domain)(?:\s+aur\s+(?:hosting|domain))?\s+(?:ka|ke\s+bare\s+mein)?\s*(?:abhi\s+)?(?:decide\s+nahi\s+kiya|socha\s+nahi|pata\s+nahi|confirm\s+nahi)\b/i.exec(
      request,
    );
  if (hostingUndecidedMatch) {
    push('hosting_domain', 'UNCLEAR', `Hosting/domain undecided: ${hostingUndecidedMatch[0]}`, hostingUndecidedMatch[0], {
      intentHint: 'UNDECIDED',
    });
  }

  return results;
}
