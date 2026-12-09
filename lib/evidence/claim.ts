import { isDeferredWording } from '../rules/deferred';
import { correctTypos } from '../rules/typos';

/**
 * A quote can be copied perfectly and still not say what the AI label claims
 * ("Deferred: payments" pinned to "we need checkout at launch"). These checks make sure
 * the claim's subject appears in its own quote, and that a "Deferred" claim sits in a
 * sentence that actually defers something.
 */

const PREFIX =
  /^(?:excluded|deferred(?:\s+to\s+a\s+later\s+phase)?|later(?:\s+phase)?|phase\s*(?:2|two)|not\s+needed|feature(?:\s*\([^)]*\))?|optional|maybe|possible|requested|wants?)\s*[:\-–]\s*/i;

// Words that say nothing about the subject of a feature claim.
const STOP = new Set([
  'the', 'and', 'for', 'with', 'via', 'from', 'into', 'onto', 'their', 'your', 'our', 'its', 'this', 'that',
  'feature', 'features', 'deferred', 'excluded', 'later', 'phase', 'needed', 'required', 'requirement',
  'details', 'detail', 'unspecified', 'unclear', 'flow', 'tool', 'option', 'options', 'support', 'integration',
  'website', 'site', 'page', 'pages', 'section', 'system', 'functionality', 'capability', 'ability', 'basic',
  'simple', 'custom', 'client', 'need', 'needs', 'want', 'wants', 'add', 'allow', 'enable', 'setup', 'set',
  'take', 'takes', 'taking', 'use', 'using', 'have', 'has', 'show', 'showing', 'display', 'customers',
  'customer', 'users', 'user', 'people', 'link', 'links', 'not', 'yet', 'now', 'launch', 'current',
]);

// Same thing, different words. "checkout" is kept out of the payment group on purpose:
// a checkout can exist without online payment (cash on delivery, order request).
const GROUPS: string[][] = [
  ['payment', 'payments', 'pay', 'upi', 'razorpay', 'stripe', 'paytm', 'gateway', 'online'],
  ['login', 'signin', 'sign', 'account', 'accounts', 'signup', 'register', 'registration', 'auth', 'authentication', 'members', 'member'],
  ['booking', 'bookings', 'book', 'appointment', 'appointments', 'reservation', 'reservations', 'schedule', 'calendar'],
  ['contact', 'enquiry', 'inquiry', 'enquiries', 'inquiries', 'form', 'forms'],
  ['gallery', 'photos', 'photo', 'portfolio', 'images', 'pictures', 'pics'],
  ['order', 'orders', 'ordering'],
  ['instagram', 'insta', 'social', 'facebook'],
  ['shop', 'store', 'ecommerce', 'products', 'product', 'catalog', 'catalogue', 'cart'],
  ['map', 'maps', 'location', 'directions', 'address'],
  ['blog', 'articles', 'posts', 'news'],
  ['delivery', 'shipping', 'tracking', 'track'],
];

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-zऀ-ॿ]+/g) ?? []).filter((w) => w.length >= 3);
}

function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    const n = Math.min(5, a.length, b.length);
    if (a.slice(0, n) === b.slice(0, n)) return true;
  }
  return GROUPS.some((g) => g.includes(a) && g.includes(b));
}

/** Subject words of a feature label: "Deferred: Online payment (gateway tbd)" -> ["online", "payment"]. */
export function claimSubjectWords(label: string): string[] {
  const core = label.replace(PREFIX, '').replace(/\([^)]*\)/g, ' ');
  return words(core).filter((w) => !STOP.has(w));
}

export type ClaimCheck = { ok: true } | { ok: false; message: string };

export function checkClaimAgainstQuote(label: string, quote: string, sentence: string): ClaimCheck {
  const subject = claimSubjectWords(label);
  if (subject.length > 0) {
    const quoteWords = [...words(quote), ...words(correctTypos(quote).text)];
    const found = subject.some((s) => quoteWords.some((q) => sameWord(s, q)));
    if (!found) {
      return {
        ok: false,
        message: `The claim “${label}” names something its quote “${quote}” does not say.`,
      };
    }
  }
  if (/^\s*(?:deferred|later(?:\s+phase)?|phase\s*(?:2|two))\b/i.test(label) && !isDeferredWording(sentence)) {
    return {
      ok: false,
      message: `The claim “${label}” says later, but the quoted sentence does not defer anything.`,
    };
  }
  return { ok: true };
}
