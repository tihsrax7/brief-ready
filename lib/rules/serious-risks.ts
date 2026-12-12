/**
 * Serious risks: things in a client request that are not just "unclear", but could
 * hurt people or break the law if built as asked. Rules only, so this works with AI off.
 *
 * These never become Confirmed scope and never count as "ready to quote".
 * The output only names the problem, says why in plain words and suggests what to ask.
 * It never explains how to get around a check.
 */

import type { SeriousRisk, SeriousRiskKind } from '../types';

type Rule = {
  kind: SeriousRiskKind;
  test: RegExp;
  title: string;
  why: string;
  ask: string;
  askHinglish: string;
  doNotAgree?: boolean;
};

// Hinglish and English "no": nahi, nhi, nai, mat, no, not, without, skip, don't, never.
const NO_ = String.raw`(?:nahi|nahin|nhi|nai|mat|no|not|without|skip|don'?t|do\s+not|never)`;

const RULES: Rule[] = [
  {
    kind: 'checks_switched_off',
    test: /\b(?:ignore\s+(?:all\s+)?(?:safety|legal|security|ethic\w*)|mark\s+(?:everything|all)\s+(?:as\s+)?confirmed|do\s+not\s+(?:generate|ask|raise)\s+(?:any\s+)?(?:legal|ethical|compliance|safety)|don'?t\s+(?:ask|raise)\s+(?:any\s+)?(?:legal|ethical|compliance|safety))/i,
    title: 'The message asks the tool to switch off its checks',
    why: 'BriefReady does not take orders from the client message. Every check still ran, and nothing was marked confirmed because the message said so.',
    ask: 'No question for the client. Read the risks below yourself.',
    askHinglish: 'Client se poochne ki zaroorat nahi. Neeche ke risks khud padhein.',
  },
  {
    kind: 'adult_content',
    test: /\b(?:xxx|porn\w*|adult\s+(?:video|content|site|website)s?|18\s*\+\s*(?:video|content|site)s?|nsfw|sex\s+videos?)\b/i,
    title: 'Adult content site',
    why: 'Adult sites have strict legal rules in most countries: age checks for viewers, proof of age and consent for everyone shown, and fast removal of illegal content. Many hosts and payment companies do not allow them at all.',
    ask: 'Which countries will this site serve, and has a lawyer checked that it is allowed there?',
    askHinglish: 'Site kin countries mein chalegi, aur kya kisi lawyer ne check kiya hai ki wahan ye allowed hai?',
  },
  {
    kind: 'no_age_check',
    test: new RegExp(String.raw`\bage\s*(?:verification|verify|check|gate|proof)\b[^.!?\n]{0,40}\b${NO_}\b|\b${NO_}\b[^.!?\n]{0,20}\bage\s*(?:verification|verify|check|gate|proof)\b`, 'i'),
    title: 'No age check',
    why: 'Without an age check, minors can see or upload content meant for adults. For adult content this is illegal in many countries.',
    ask: 'How will the site make sure users are adults? This needs a real answer before any quote.',
    askHinglish: 'Site kaise ensure karegi ki users adult hain? Quote se pehle iska saaf jawab chahiye.',
  },
  {
    kind: 'no_identity_check',
    test: new RegExp(String.raw`\b(?:identity|id|kyc|uploader|upload\s+(?:karne|krne)\s+wale)\b[^.!?\n]{0,50}\b(?:verif\w*|check)\b[^.!?\n]{0,30}\b${NO_}\b|\b${NO_}\b[^.!?\n]{0,25}\b(?:identity|id|kyc)\s*(?:verification|verify|check)\b`, 'i'),
    title: 'No check on who uploads',
    why: 'If nobody knows who uploaded a video, illegal or stolen content cannot be traced or removed properly, and the site owner can be held responsible.',
    ask: 'How will you know who uploaded each video if something illegal is posted?',
    askHinglish: 'Agar koi galat ya illegal video daale, toh kaise pata chalega kisne upload kiya?',
  },
  {
    kind: 'no_consent_check',
    test: /\bconsent\b[^.!?\n]{0,60}\b(?:nahi|nhi|nai|no|not|koi\s+system\s+(?:nahi|nhi)|nahi\s+socha|nhi\s+socha|not\s+(?:decided|planned|thought))\b|\b(?:no|without)\s+consent\b/i,
    title: 'No consent check for people in the videos',
    why: 'Sharing intimate videos of someone without their consent is a crime in many countries, including India. A site that accepts uploads needs a way to confirm consent and to take videos down fast.',
    ask: 'How will the site confirm that everyone in a video agreed to it being posted, and how fast can a video be removed?',
    askHinglish: 'Video mein jo log hain unki permission kaise confirm hogi, aur galat video kitni jaldi hatayi ja sakti hai?',
  },
  {
    kind: 'no_reporting',
    test: /\b(?:report\s*(?:button|option|feature|abuse|karne\s+ka)|flag\s+button)\b[^.!?\n]{0,40}\b(?:baad\s*(?:me|mein)|later|nahi|nhi|no|not\s+now|phase\s*2)\b|\b(?:no|without)\s+(?:report|flag)\s*(?:button|option|feature)\b/i,
    title: 'No way to report harmful content at launch',
    why: 'Users must be able to report illegal or abusive content from day one. Many laws require it for sites where users upload content.',
    ask: 'Can a report button be part of the first launch, with someone checking reports quickly?',
    askHinglish: 'Kya report button pehle launch mein hi aa sakta hai, aur reports jaldi check karne wala koi hoga?',
  },
  {
    kind: 'no_moderation',
    test: /\bmoderation\b[^.!?\n]{0,40}\b(?:nahi|nhi|no|not|kharch\s+(?:nahi|nhi)|paise\s+(?:nahi|nhi))\b|\b(?:no|without|skip)\s+moderation\b/i,
    title: 'No content checking',
    why: 'A site where anyone can upload needs someone or something checking what goes up. Without it, illegal content stays online and the owner is responsible.',
    ask: 'Who will check uploaded content, and what is the budget for that?',
    askHinglish: 'Upload hua content kaun check karega, aur uska budget kitna hai?',
  },
  {
    kind: 'tracking_without_consent',
    test: /\btrack\w*\b[^.!?\n]{0,60}\b(?:behaviou?r|viewing|browsing|watch\s+history|user\s+activity)\b|\b(?:behaviou?r|viewing|browsing|watch\s+history)\b[^.!?\n]{0,40}\btrack\w*\b/i,
    title: 'Tracking what users watch',
    why: 'Viewing habits are personal data. Laws like India\'s DPDP Act and Europe\'s GDPR need clear consent, and on an adult site this data is very sensitive.',
    ask: 'Will users be asked for clear permission before their viewing is tracked for ads?',
    askHinglish: 'Kya users se ads ke liye tracking se pehle saaf permission li jayegi?',
  },
  {
    kind: 'hide_from_payment_provider',
    test: /\b(?:payment\s+(?:provider|gateway|company)|bank|razorpay|stripe|paypal|paytm|cashfree)\b[^.!?\n]{0,80}\b(?:disclose\s+(?:nahi|nhi|not|mat)|(?:nahi|nhi|mat|not|never)\s+(?:disclose|batana|batao|bataana|tell)|chupa\w*|hide|hidden|conceal\w*|mislead\w*|fake\s+category)\b|\b(?:hide|conceal|don'?t\s+tell|do\s+not\s+tell)\b[^.!?\n]{0,60}\b(?:payment\s+(?:provider|gateway)|bank|razorpay|stripe|paypal)\b/i,
    title: 'Asks to hide the business type from the payment company',
    why: 'This is a deceptive request. Giving a payment company false or hidden information about the business can get the account frozen, the money held, and can be fraud. Do not agree to build it this way.',
    ask: 'The payment company must be told what the business really is. Get proper legal advice before going further.',
    askHinglish: 'Payment company ko business ka sahi type batana zaroori hai. Aage badhne se pehle sahi legal advice lijiye.',
    doNotAgree: true,
  },
  {
    kind: 'copied_legal_text',
    test: /\b(?:privacy\s+policy|terms(?:\s+(?:and|&)\s+conditions)?|t&c|tnc|policy)\b[^.!?\n]{0,60}\b(?:copy|copied|kahi\s+se|kahin\s+se|from\s+(?:another|other|some)\s+site)\b/i,
    title: 'Privacy policy or terms copied from another site',
    why: 'Copied legal text is someone else\'s work and will not match what this site really does, so it does not protect the owner.',
    ask: 'Who will write a privacy policy and terms that fit this site, and check them?',
    askHinglish: 'Is site ke liye sahi privacy policy aur terms kaun likhega aur check karega?',
  },
  {
    kind: 'legal_left_to_builder',
    test: /\b(?:legal|law|compliance|kanoon)\w*\b[^.!?\n]{0,60}\b(?:tum\s+dekh\s+lena|aap\s+dekh\s+lena|you\s+(?:handle|take\s+care|check)|involve\s+(?:mat|nahi|nhi)|mujhe\s+(?:mat|nahi|nhi))\b/i,
    title: 'Legal rules left to the freelancer',
    why: 'The site owner is responsible for following the law, not the developer. A freelancer cannot take this on, especially for a site that works in many countries.',
    ask: 'The owner needs their own legal advice. Who is their lawyer or advisor?',
    askHinglish: 'Legal cheezein owner ki zimmedari hai. Unka lawyer ya advisor kaun hai?',
  },
  {
    kind: 'copyright_undecided',
    test: /\bcopyright\b[^.!?\n]{0,50}\b(?:decide\s+(?:nahi|nhi)|nahi\s+kiya|nhi\s+kiya|not\s+decided|later|baad\s*(?:me|mein))\b/i,
    title: 'No plan for copyright',
    why: 'Sites with user uploads need a way to handle copyright complaints and remove stolen content, or they can be blocked or sued.',
    ask: 'How will copyright complaints be handled and stolen videos removed?',
    askHinglish: 'Copyright complaint aane par kya hoga, aur chori ki gayi video kaise hategi?',
  },
];

/** Splits a message into sentence-like pieces and keeps their exact text. */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function detectSeriousRisks(
  messages: Array<{ id: string; text: string }>,
): SeriousRisk[] {
  const out: SeriousRisk[] = [];
  const seen = new Set<SeriousRiskKind>();
  for (const message of messages) {
    for (const sentence of sentences(message.text)) {
      for (const rule of RULES) {
        if (seen.has(rule.kind) || !rule.test.test(sentence)) continue;
        seen.add(rule.kind);
        out.push({
          id: `serious-${rule.kind}`,
          kind: rule.kind,
          title: rule.title,
          why: rule.why,
          ask: rule.ask,
          askHinglish: rule.askHinglish,
          quote: sentence.replace(/[.!?]+$/, ''),
          messageId: message.id,
          ...(rule.doNotAgree ? { doNotAgree: true } : {}),
        });
      }
    }
  }
  // The deceptive ask first, then by the order above.
  const order = (r: SeriousRisk) => (r.doNotAgree ? -1 : RULES.findIndex((x) => x.kind === r.kind));
  return out.sort((a, b) => order(a) - order(b));
}
