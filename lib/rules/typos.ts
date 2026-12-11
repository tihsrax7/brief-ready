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
  // Common Hinglish spelling variants, so one rule covers them all.
  chaiye: 'chahiye',
  chahie: 'chahiye',
  chaahiye: 'chahiye',
  chahiyee: 'chahiye',
  chiye: 'chahiye',
  chahye: 'chahiye',
  k: 'ke',
  nhi: 'nahi',
  nai: 'nahi',
  nahin: 'nahi',
  nahiin: 'nahi',
  krna: 'karna',
  krni: 'karni',
  krne: 'karne',
  kr: 'kar',
  krdo: 'kar do',
  krdena: 'kar dena',
  h: 'hai',
  hy: 'hai',
  hn: 'hain',
  hazaar: 'hazar',
  hajar: 'hazar',
  hazzar: 'hazar',
  hajaar: 'hazar',
  rupay: 'rupees',
  rupaye: 'rupees',
  rupiya: 'rupees',
  rupiye: 'rupees',
  rupee: 'rupees',
  rs: 'Rs',
  lac: 'lakh',
  lacs: 'lakh',
  lakhs: 'lakh',
  jldi: 'jaldi',
  jaldii: 'jaldi',
  mei: 'mein',
  mai: 'mein',
  me: 'mein',
  pe: 'pe',
  bhai: 'bhai',
  bnana: 'banana',
  bnani: 'banani',
  bnwani: 'banwani',
  dena: 'dena',
  hamare: 'humare',
  hamara: 'humara',
  hamari: 'humari',
  hame: 'hume',
  hamein: 'hume',
  humein: 'hume',
  muje: 'mujhe',
  mujhko: 'mujhe',
  websitee: 'website',
  wbsite: 'website',
  webiste: 'website',
  hjar: 'hazar',
  hzar: 'hazar',
  hzaar: 'hazar',
  hajjar: 'hazar',
  lkh: 'lakh',
  tk: 'tak',
  kl: 'kal',
  mko: 'mujhe',
  mjhe: 'mujhe',
  mujhy: 'mujhe',
  muze: 'mujhe',
  bna: 'bana',
  bnwana: 'banwana',
  bnwa: 'banwa',
  bnao: 'banao',
  bnado: 'bana do',
  banado: 'bana do',
  bnade: 'bana de',
  banade: 'bana de',
  krwana: 'karwana',
  krwani: 'karwani',
  krenge: 'karenge',
  krunga: 'karunga',
  kro: 'karo',
  krke: 'karke',
  dedo: 'de do',
  dedena: 'de dena',
  chaye: 'chahiye',
  chaiyee: 'chahiye',
  chaahie: 'chahiye',
  chahiy: 'chahiye',
  chiyee: 'chahiye',
  ni: 'nahi',
  nahii: 'nahi',
  nahee: 'nahi',
  jarurat: 'zarurat',
  zaroorat: 'zarurat',
  jaroorat: 'zarurat',
  jarorat: 'zarurat',
  zarorat: 'zarurat',
  jroorat: 'zarurat',
  jrurat: 'zarurat',
  zarurt: 'zarurat',
  pese: 'paise',
  paisee: 'paise',
  rupye: 'rupees',
  rupees: 'rupees',
  ruppees: 'rupees',
  mhine: 'mahine',
  mahina: 'mahine',
  mahiney: 'mahine',
  hfte: 'hafte',
  hafta: 'hafte',
  hafton: 'hafte',
  dino: 'din',
  ap: 'aap',
  apko: 'aapko',
  apki: 'aapki',
  apke: 'aapke',
  hm: 'hum',
  hmare: 'humare',
  hmara: 'humara',
  hamko: 'hume',
  humko: 'hume',
  lgana: 'lagana',
  lagwana: 'lagana',
  dalna: 'daalna',
  dikhao: 'dikhao',
  jaldee: 'jaldi',
  turnt: 'turant',
  phle: 'pehle',
  pehle: 'pehle',
  pahle: 'pehle',
  pahile: 'pehle',
  baadme: 'baad mein',
  badme: 'baad mein',
  baadmein: 'baad mein',
  bhejdunga: 'bhej dunga',
  bhejdenge: 'bhej denge',
  dedenge: 'de denge',
  dedunga: 'de dunga',
  dedungi: 'de dungi',
  dedege: 'de denge',
  dunga: 'dunga',
  dungi: 'dungi',
  denge: 'denge',
  likhdo: 'likh do',
  likhdena: 'likh dena',
  saman: 'saamaan',
  dukan: 'dukaan',
};

// Hinglish number words: turned into digits only right before a unit ("teen page", "do hafte").
const HINDI_NUMBERS: Record<string, string> = {
  ek: '1',
  do: '2',
  teen: '3',
  tin: '3',
  char: '4',
  chaar: '4',
  paanch: '5',
  panch: '5',
  pach: '5',
  chhe: '6',
  che: '6',
  chheh: '6',
  saat: '7',
  sat: '7',
  aath: '8',
  ath: '8',
  nau: '9',
  das: '10',
  dus: '10',
  bees: '20',
  pachas: '50',
  sau: '100',
};
const HINDI_NUMBER_UNIT =
  /^\s+(?:pages?|pgs?|din|dino|hafte|hafta|weeks?|mahine|mahina|months?|products?|options?|screens?|sections?|languages?|hazar|hazaar|hjar|lakh|lac)\b/i;

// Hinglish variants that are also English words: only expanded inside a Hinglish message.
const HINGLISH_ONLY = new Set(['k', 'h', 'me', 'mai', 'hy', 'hn', 'nai', 'kr', 'ni', 'ap', 'hm', 'tk', 'kl', 'pahile', 'sat', 'che', 'dino']);

const HINGLISH_MARKERS =
  /\b(?:chahiye|chaiye|chahie|hai|hain|nahi|nhi|karna|krna|banana|banwani|bana|mujhe|hume|humare|hamare|aap|aapko|ke\s+liye|k\s+liye|kal|tak|jaldi|paisa|wala|wali|bhi|sirf|abhi|baad|dena|denge|dunga|bhai|bhaiya|ji|aur|ki|ka|ko|kya|kaise|kab|kitna|kitne|dalne|dalna|daalna|chahte|chahta|chahti|karo|kardo|krdo|dikha|dikhao|mera|meri|mere|apna|apni|hum|tum|yeh|ye|woh|jab|tab|pe|par|liye)\b/gi;

// Words that are never English: one is enough ("4 se 5 page chahiye", "do din mein").
const STRONG_HINGLISH =
  /\b(?:chahiye|chaiye|chahie|chaye|chiye|nahi|nahin|karna|krna|karwana|banwana|banwani|mujhe|mko|mjhe|hume|humko|aapko|apko|jaldi|jldi|paisa|paise|dunga|denge|karenge|krenge|karunga|mein|hafte|mahine|agle|kitna|kharcha|hazar|hazaar|hjar|dikhao|krdo|kardo|dalne|dalna)\b/i;

export function looksHinglish(text: string): boolean {
  if (/[\u0900-\u097F]/.test(text)) return true;
  if (STRONG_HINGLISH.test(text)) return true;
  return (text.match(HINGLISH_MARKERS)?.length ?? 0) >= 2;
}

// Hindi (Devanagari) words clients use in project messages, in the romanised
// Hinglish the rules already understand. Unknown words are left as they are.
const DEVANAGARI: Record<string, string> = {
  मुझे: 'mujhe',
  मुझको: 'mujhe',
  हमें: 'hume',
  हमको: 'hume',
  हम: 'hum',
  मैं: 'main',
  मेरी: 'meri',
  मेरे: 'mere',
  मेरा: 'mera',
  हमारी: 'humari',
  हमारे: 'humare',
  हमारा: 'humara',
  अपनी: 'apni',
  अपने: 'apne',
  अपना: 'apna',
  आप: 'aap',
  आपको: 'aapko',
  आपकी: 'aapki',
  एक: 'ek',
  दो: 'do',
  तीन: 'teen',
  चार: 'char',
  पांच: 'paanch',
  पाँच: 'paanch',
  के: 'ke',
  की: 'ki',
  का: 'ka',
  लिए: 'liye',
  लिये: 'liye',
  और: 'aur',
  या: 'ya',
  भी: 'bhi',
  सिर्फ: 'sirf',
  सिर्फ़: 'sirf',
  बस: 'bas',
  है: 'hai',
  हैं: 'hain',
  था: 'tha',
  चाहिए: 'chahiye',
  चाहिये: 'chahiye',
  नहीं: 'nahi',
  ना: 'na',
  मत: 'mat',
  ज़रूरत: 'zarurat',
  जरूरत: 'zarurat',
  वेबसाइट: 'website',
  साइट: 'site',
  ऐप: 'app',
  एप: 'app',
  लोगो: 'logo',
  वीडियो: 'video',
  पेज: 'pages',
  पेजेस: 'pages',
  पन्ने: 'pages',
  होम: 'Home',
  अबाउट: 'About',
  कॉन्टैक्ट: 'Contact',
  कांटेक्ट: 'Contact',
  संपर्क: 'contact',
  मेनू: 'menu',
  मेन्यू: 'menu',
  गैलरी: 'gallery',
  ब्लॉग: 'blog',
  फॉर्म: 'form',
  फार्म: 'form',
  बुकिंग: 'booking',
  लॉगिन: 'login',
  लोगिन: 'login',
  पेमेंट: 'payment',
  भुगतान: 'payment',
  गेटवे: 'gateway',
  ऑनलाइन: 'online',
  ऑर्डर: 'order',
  आर्डर: 'order',
  व्हाट्सएप: 'WhatsApp',
  व्हाट्सऐप: 'WhatsApp',
  डोमेन: 'domain',
  होस्टिंग: 'hosting',
  कंटेंट: 'content',
  सामग्री: 'content',
  फोटो: 'photos',
  फ़ोटो: 'photos',
  तस्वीरें: 'photos',
  टेक्स्ट: 'text',
  बजट: 'budget',
  रुपये: 'rupees',
  रुपए: 'rupees',
  रुपया: 'rupees',
  हजार: 'hazar',
  हज़ार: 'hazar',
  लाख: 'lakh',
  तक: 'tak',
  से: 'se',
  पहले: 'pehle',
  बाद: 'baad',
  में: 'mein',
  मे: 'mein',
  कल: 'kal',
  परसों: 'parso',
  दिन: 'din',
  हफ्ते: 'hafte',
  हफ़्ते: 'hafte',
  हफ्ता: 'hafta',
  महीने: 'mahine',
  महीना: 'mahina',
  अगले: 'agle',
  इस: 'is',
  जल्दी: 'jaldi',
  दिवाली: 'Diwali',
  दीवाली: 'Diwali',
  होली: 'Holi',
  डिज़ाइन: 'design',
  डिजाइन: 'design',
  बनाना: 'banana',
  बनानी: 'banani',
  बनवानी: 'banwani',
  बनवाना: 'banwana',
  बना: 'bana',
  देंगे: 'denge',
  दूंगा: 'dunga',
  दूँगा: 'dunga',
  भेजेंगे: 'bhejenge',
  लिखेंगे: 'likhenge',
  लिखना: 'likhna',
  दुकान: 'dukaan',
  स्कूल: 'school',
  रेस्टोरेंट: 'restaurant',
  क्लिनिक: 'clinic',
  कंपनी: 'company',
  बिज़नेस: 'business',
  बिजनेस: 'business',
  लेकिन: 'lekin',
  पर: 'par',
  ज़्यादा: 'zyada',
  ज्यादा: 'zyada',
  कम: 'kam',
  मोबाइल: 'mobile',
  अभी: 'abhi',
  लगभग: 'lagbhag',
};

const DEVANAGARI_DIGITS = '०१२३४५६७८९';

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
  // Brand and product names that look like typos of domain words.
  'hostinger',
  'hostgator',
  'godaddy',
  'namecheap',
  'wordpress',
  'shopify',
  'webflow',
  'squarespace',
  'razorpay',
  'paytm',
  'phonepe',
  'instamojo',
  'cashfree',
  'bigrock',
  'bluehost',
  'netlify',
  'vercel',
  'firebase',
  'canva',
  'figma',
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
export function suggestWord(token: string, hinglish = false): string | null {
  const lower = token.toLowerCase();
  if (DEVANAGARI[token]) return DEVANAGARI[token]!;
  if (/[\u0900-\u097F]/.test(token)) return null;
  if (SHORTHAND[lower] && (hinglish || !HINGLISH_ONLY.has(lower))) {
    return SHORTHAND[lower] === lower ? null : SHORTHAND[lower]!;
  }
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
  // Multi-word expansions ("cod" -> "cash on delivery") and non-Latin input stay as written.
  if (/\s/.test(replacement) || /[^\x00-\x7F]/.test(original)) return replacement;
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

  const hinglish = looksHinglish(original);
  for (const m of original.matchAll(/[A-Za-z]+|[\u0900-\u0963\u0966-\u097F]+|[\u0964]/g)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    // Devanagari full stop (danda) and digits become their plain forms.
    if (m[0] === '\u0964' || /^[०-९]+$/.test(m[0])) {
      const plain = m[0] === '\u0964' ? '.' : [...m[0]].map((ch) => String(DEVANAGARI_DIGITS.indexOf(ch))).join('');
      pushIdentity(last, start);
      segments.push({ cStart: text.length, cEnd: text.length + plain.length, oStart: start, oEnd: end, replaced: true });
      text += plain;
      corrections.push({ from: m[0], to: plain, start, end });
      last = end;
      continue;
    }
    // Leave parts of emails, URLs, domains and hyphenated words untouched.
    const prev = original[start - 1] ?? '';
    const next = original[end] ?? '';
    if (/[@./_\-\d]/.test(prev) || /[@_\d]/.test(next) || (next === '.' && /[A-Za-z]/.test(original[end + 1] ?? ''))) {
      continue;
    }
    // Context-only readings in Hinglish messages: "teen page" -> "3 page", "4 se 5" -> "4 to 5",
    // "bad me" -> "baad mein" (but "bad design" stays).
    if (hinglish) {
      const lowerTok = m[0].toLowerCase();
      const after = original.slice(end, end + 20);
      const before = original.slice(Math.max(0, start - 12), start);
      let contextual: string | null = null;
      if (HINDI_NUMBERS[lowerTok] && HINDI_NUMBER_UNIT.test(after)) contextual = HINDI_NUMBERS[lowerTok]!;
      else if (lowerTok === 'se' && /\d\s*$/.test(before) && /^\s*\d/.test(after)) contextual = 'to';
      else if (lowerTok === 'bad' && /^\s*(?:me|mein|mai|mei|main)\b/i.test(after)) contextual = 'baad';
      if (contextual) {
        pushIdentity(last, start);
        segments.push({ cStart: text.length, cEnd: text.length + contextual.length, oStart: start, oEnd: end, replaced: true });
        text += contextual;
        corrections.push({ from: m[0], to: contextual, start, end });
        last = end;
        continue;
      }
    }
    // A capitalised word in mid-sentence is usually a name ("Hostinger", "Swiggy"): only shorthand applies.
    const midSentence = start > 0 && !/[.!?\n]\s*$/.test(original.slice(Math.max(0, start - 3), start));
    const isName = /^[A-Z][a-z]/.test(m[0]) && midSentence;
    const suggestion = isName
      ? SHORTHAND[m[0].toLowerCase()] && !HINGLISH_ONLY.has(m[0].toLowerCase())
        ? SHORTHAND[m[0].toLowerCase()]!
        : null
      : suggestWord(m[0], hinglish);
    if (!suggestion || suggestion === m[0].toLowerCase() || suggestion === m[0]) continue;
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
