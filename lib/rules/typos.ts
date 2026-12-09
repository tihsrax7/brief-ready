/**
 * Typo and shorthand understanding for client messages.
 *
 * Clients type fast: "bugdet 25k", "3 pgs", "contct form", "hostng u handle pls".
 * We build a corrected copy of the text for the rules engine to read, plus an
 * offset map back to the original. Evidence quotes are always mapped back to the
 * client's exact original words, so the quote shown is what the client typed.
 */

export type TypoCorrection = {
  from: string;
  to: string;
  start: number;
  end: number;
};

export type CorrectedText = {
  original: string;
  text: string;
  corrections: TypoCorrection[];
  /** Map a [start, end) span in the corrected text back to the original text. */
  toOriginal: (start: number, end: number) => { start: number; end: number };
};

// Shorthand used in chat-style client messages. Only expanded as whole words.
const SHORTHAND: Record<string, string> = {
  pg: 'page',
  pgs: 'pages',
  wk: 'week',
  wks: 'weeks',
  mnth: 'month',
  mnths: 'months',
  mth: 'month',
  mths: 'months',
  yr: 'year',
  yrs: 'years',
  hrs: 'hours',
  u: 'you',
  ur: 'your',
  pls: 'please',
  plz: 'please',
  prods: 'products',
  prod: 'product',
  dom: 'domain',
  frm: 'from',
  abt: 'about',
  ecom: 'e-commerce',
  ecomm: 'e-commerce',
  btw: 'by the way',
  approx: 'approximately',
  reqd: 'required',
  req: 'required',
  msg: 'message',
  insta: 'instagram',
  fb: 'facebook',
  wa: 'whatsapp',
  whatsap: 'whatsapp',
  watsapp: 'whatsapp',
  cod: 'cash on delivery',
  logn: 'login',
  pymt: 'payment',
  pmt: 'payment',
  pmnt: 'payment',
};

// Words the rules engine depends on. Misspellings close to these are corrected.
const DOMAIN_WORDS = [
  'website',
  'websites',
  'webpage',
  'pages',
  'budget',
  'deadline',
  'contact',
  'membership',
  'hosting',
  'domain',
  'payment',
  'payments',
  'gateway',
  'login',
  'gallery',
  'portfolio',
  'delivery',
  'booking',
  'products',
  'product',
  'catalogue',
  'catalog',
  'checkout',
  'dashboard',
  'newsletter',
  'testimonials',
  'reviews',
  'services',
  'pricing',
  'about',
  'appointment',
  'online',
  'ordering',
  'enquiry',
  'inquiry',
  'registration',
  'responsive',
  'mobile',
  'content',
  'photos',
  'images',
  'provide',
  'flexible',
  'maximum',
  'rupees',
  'january',
  'february',
  'march',
  'april',
  'august',
  'september',
  'october',
  'november',
  'december',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
  'weeks',
  'month',
  'months',
  'restaurant',
  'clinic',
  'business',
  'company',
  'ecommerce',
  'application',
  'whatsapp',
  'instagram',
  'location',
  'blog',
  'menu',
  'form',
  'logo',
  'launch',
  'design',
  'modern',
  'simple',
  'needed',
  'required',
  'handle',
  'please',
];

const DOMAIN_SET = new Set(DOMAIN_WORDS);

// Real words that sit close to a domain word but must never be "corrected".
const PROTECTED = new Set([
  'from',
  'form',
  'forms',
  'home',
  'host',
  'hosts',
  'hosted',
  'page',
  'paged',
  'paging',
  'post',
  'posts',
  'month',
  'mouth',
  'contract',
  'contacts',
  'contacted',
  'domains',
  'product',
  'budgets',
  'deadlines',
  'gateways',
  'logins',
  'logic',
  'loggin',
  'online',
  'image',
  'photo',
  'photon',
  'about',
  'abort',
  'menus',
  'mobiles',
  'design',
  'designs',
  'resign',
  'designer',
  'handled',
  'handles',
  'launch',
  'lunch',
  'provider',
  'provided',
  'provides',
  'services',
  'service',
  'served',
  'pricing',
  'prices',
  'price',
  'printing',
  'booking',
  'bookings',
  'looking',
  'cooking',
  'blogs',
  'monday',
  'mondays',
  'needs',
  'needed',
  'need',
  'seeded',
  'weekly',
  'weekend',
  'weeks',
  'week',
  'months',
  'cataloge',
]);

function damerauLevenshtein(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) d[i]![0] = i;
  for (let j = 0; j < cols; j += 1) d[0]![j] = j;
  for (let i = 1; i < rows; i += 1) {
    let rowMin = Infinity;
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length]![b.length]!;
}

/** Best domain-word correction for a single lowercase token, or null. */
export function suggestWord(token: string): string | null {
  const lower = token.toLowerCase();
  if (SHORTHAND[lower]) return SHORTHAND[lower]!;
  if (lower.length < 5 || DOMAIN_SET.has(lower) || PROTECTED.has(lower)) return null;
  if (!/^[a-z]+$/.test(lower)) return null;

  const maxDist = lower.length >= 8 ? 2 : 1;
  let best: string | null = null;
  let bestDist = maxDist + 1;
  for (const word of DOMAIN_WORDS) {
    // Typos almost never change the first letter.
    if (word[0] !== lower[0]) continue;
    // Inflections of a real word are not typos ("require" vs "required", "service" vs "services").
    if (
      [`${lower}s`, `${lower}d`, `${lower}r`, `${lower}ed`, `${lower}es`].includes(word) ||
      [`${word}s`, `${word}d`, `${word}r`, `${word}ed`, `${word}es`].includes(lower)
    ) {
      continue;
    }
    const dist = damerauLevenshtein(lower, word, maxDist);
    if (dist < bestDist) {
      best = word;
      bestDist = dist;
    } else if (dist === bestDist && best !== null && dist <= maxDist) {
      // Two equally close candidates: too risky to guess.
      best = null;
    }
  }
  return bestDist <= maxDist ? best : null;
}

function matchCase(original: string, replacement: string): string {
  if (original.length > 1 && original === original.toUpperCase()) return replacement.toUpperCase();
  if (original[0] && original[0] === original[0].toUpperCase()) {
    return replacement[0]!.toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

type Segment = { cStart: number; cEnd: number; oStart: number; oEnd: number; replaced: boolean };

export function correctTypos(original: string): CorrectedText {
  const corrections: TypoCorrection[] = [];
  const segments: Segment[] = [];
  let text = '';
  let last = 0;

  const pushIdentity = (oStart: number, oEnd: number) => {
    if (oEnd <= oStart) return;
    segments.push({ cStart: text.length, cEnd: text.length + (oEnd - oStart), oStart, oEnd, replaced: false });
    text += original.slice(oStart, oEnd);
  };

  for (const m of original.matchAll(/[A-Za-z]+/g)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    // Leave parts of emails, URLs, domains and hyphenated words untouched.
    const prev = original[start - 1] ?? '';
    const next = original[end] ?? '';
    if (/[@./_\-\d]/.test(prev) || /[@_\d]/.test(next) || (next === '.' && /[A-Za-z]/.test(original[end + 1] ?? ''))) {
      continue;
    }
    const suggestion = suggestWord(m[0]);
    if (!suggestion || suggestion === m[0].toLowerCase()) continue;
    pushIdentity(last, start);
    const replacement = matchCase(m[0], suggestion);
    segments.push({ cStart: text.length, cEnd: text.length + replacement.length, oStart: start, oEnd: end, replaced: true });
    text += replacement;
    corrections.push({ from: m[0], to: replacement, start, end });
    last = end;
  }
  pushIdentity(last, original.length);

  const toOriginalPos = (pos: number, isEnd: boolean): number => {
    if (corrections.length === 0) return pos;
    for (const seg of segments) {
      const inside = isEnd ? pos > seg.cStart && pos <= seg.cEnd : pos >= seg.cStart && pos < seg.cEnd;
      if (!inside) continue;
      if (seg.replaced) return isEnd ? seg.oEnd : seg.oStart;
      return seg.oStart + (pos - seg.cStart);
    }
    return isEnd ? original.length : 0;
  };

  return {
    original,
    text,
    corrections,
    toOriginal: (start, end) => {
      const s = toOriginalPos(start, false);
      const e = Math.max(s, toOriginalPos(end, true));
      return { start: s, end: e };
    },
  };
}
