import { z } from 'zod';
import type { CreativeKit, QuestionLanguage, SourceMessage } from './types';

export type { ClientImage, ClientImageKind, CreativeKit } from './types';

/**
 * Brand and inspiration ("creative kit"): what the client tells us about their brand and
 * the look they like. It is collected on the client answer page, comes back either inside
 * the reply text (no-login link) or through the cloud workspace (signed-in link), and is
 * shown to the freelancer as-is. Nothing here is guessed: empty means the client said nothing.
 */

export const MAX_LINKS = 5;
export const MAX_PAST_WORK = 6;
export const MAX_IMAGES_PER_KIND = 3;
/** Pictures are shrunk in the browser first; this is the most one picture may weigh. */
export const MAX_IMAGE_BYTES = 300 * 1024;
export const MAX_IMAGE_SIDE = 1280;

export const EMPTY_KIT: CreativeKit = { inspoLinks: [], styles: [], pastWorkLiked: [] };

export const STYLE_OPTIONS: ReadonlyArray<{ id: string; en: string; hinglish: string }> = [
  { id: 'clean', en: 'Clean and simple', hinglish: 'Clean aur simple' },
  { id: 'bold', en: 'Bold and colourful', hinglish: 'Bold aur colourful' },
  { id: 'elegant', en: 'Elegant and premium', hinglish: 'Elegant aur premium' },
  { id: 'fun', en: 'Fun and playful', hinglish: 'Fun aur playful' },
  { id: 'dark', en: 'Dark mode', hinglish: 'Dark mode' },
  { id: 'traditional', en: 'Traditional and warm', hinglish: 'Traditional aur warm' },
];

export const PALETTES: ReadonlyArray<{ id: string; name: string; swatches: [string, string, string, string] }> = [
  { id: 'earthy', name: 'Earthy', swatches: ['#8a5a3b', '#c9a27e', '#e9dcc8', '#5f6b3a'] },
  { id: 'bold', name: 'Bold', swatches: ['#e63946', '#1d3557', '#f4a261', '#2a9d8f'] },
  { id: 'pastel', name: 'Pastel', swatches: ['#f7c6d0', '#c8e3d4', '#cfd8f6', '#fbe7b5'] },
  { id: 'mono', name: 'Black and white', swatches: ['#111111', '#555555', '#bbbbbb', '#ffffff'] },
  { id: 'fresh', name: 'Fresh green', swatches: ['#4f7a2b', '#93c572', '#e3f0d3', '#fdfcf7'] },
];

const HEX = /^#[0-9a-f]{6}$/i;

/** Labels the reply lines use, so BriefReady can read them back from a pasted reply. */
export const CREATIVE_LABELS = {
  brand: 'Product and brand',
  brandPhotosLink: 'Brand photos',
  inspoLinks: 'Websites I like',
  styles: 'Styles I like',
  palette: 'Colours I like',
  pastWorkLiked: 'Your work I like',
} as const;

export const CREATIVE_TEXT: Record<QuestionLanguage, {
  brandQuestion: string;
  brandHint: string;
  brandPhotos: string;
  inspoTitle: string;
  inspoHint: string;
  inspoSummary: string;
}> = {
  en: {
    brandQuestion: 'Describe your product and brand.',
    brandHint: 'What do you sell, who buys it, and how should your brand feel?',
    brandPhotos: 'Your brand pictures (logo, products, shop)',
    inspoTitle: 'Drop your inspos',
    inspoHint: 'Websites, pictures, styles and colours you like. Skip anything you are not sure about.',
    inspoSummary: 'Drop your inspos: websites, pictures, styles and colours you like.',
  },
  hinglish: {
    brandQuestion: 'Apne product aur brand ke baare mein bataiye.',
    brandHint: 'Aap kya bechte hain, kaun kharidta hai, aur brand kaisa feel hona chahiye?',
    brandPhotos: 'Aapke brand ki photos (logo, products, shop)',
    inspoTitle: 'Drop your inspos',
    inspoHint: 'Jo websites, photos, styles aur colours pasand hain. Jo pata nahi, chhod dijiye.',
    inspoSummary: 'Drop your inspos: pasand ki websites, photos, styles aur colours.',
  },
  hi: {
    brandQuestion: 'Describe your product and brand.',
    brandHint: 'What do you sell, who buys it, and how should your brand feel?',
    brandPhotos: 'Your brand pictures (logo, products, shop)',
    inspoTitle: 'Drop your inspos',
    inspoHint: 'Websites, pictures, styles and colours you like. Skip anything you are not sure about.',
    inspoSummary: 'Drop your inspos: websites, pictures, styles and colours you like.',
  },
};

/** Keeps only http(s) links, trimmed, at most 300 characters. "www.x.com" gets https:// added. */
export function cleanLink(raw: string): string | null {
  const trimmed = raw.trim().replace(/[),.;]+$/, '');
  if (!trimmed) return null;
  const withScheme = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
  if (withScheme.length > 300) return null;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function cleanLinks(raw: readonly string[], max = MAX_LINKS): string[] {
  const out: string[] = [];
  for (const r of raw) {
    const link = cleanLink(r);
    if (link && !out.includes(link)) out.push(link);
    if (out.length >= max) break;
  }
  return out;
}

export function paletteName(id: string | undefined): string | undefined {
  if (!id) return undefined;
  return PALETTES.find((p) => p.id === id)?.name;
}

export function isKitEmpty(kit: CreativeKit | null | undefined): boolean {
  if (!kit) return true;
  return (
    !kit.brand &&
    !kit.brandPhotosLink &&
    kit.inspoLinks.length === 0 &&
    kit.styles.length === 0 &&
    !kit.palette &&
    !kit.customColour &&
    kit.pastWorkLiked.length === 0
  );
}

function oneLine(text: string, max: number): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** The reply lines the client sends back on WhatsApp or by copy-paste. */
export function formatCreativeLines(kit: CreativeKit): string[] {
  const lines: string[] = [];
  if (kit.brand?.trim()) lines.push(`${CREATIVE_LABELS.brand}: ${oneLine(kit.brand, 800)}`);
  if (kit.brandPhotosLink) lines.push(`${CREATIVE_LABELS.brandPhotosLink}: ${kit.brandPhotosLink}`);
  if (kit.inspoLinks.length > 0) lines.push(`${CREATIVE_LABELS.inspoLinks}: ${kit.inspoLinks.join(' , ')}`);
  if (kit.styles.length > 0) lines.push(`${CREATIVE_LABELS.styles}: ${kit.styles.join(', ')}`);
  const colours = [paletteName(kit.palette), kit.customColour].filter(Boolean);
  if (colours.length > 0) lines.push(`${CREATIVE_LABELS.palette}: ${colours.join(', ')}`);
  if (kit.pastWorkLiked.length > 0) {
    lines.push(`${CREATIVE_LABELS.pastWorkLiked}: ${kit.pastWorkLiked.join(' , ')}`);
  }
  return lines;
}

const LINE = new RegExp(
  `^\\s*(${Object.values(CREATIVE_LABELS)
    .map((l) => l.replace(/ /g, '\\s+'))
    .join('|')})\\s*:\\s*(.+)$`,
  'i',
);

function labelKey(label: string): keyof typeof CREATIVE_LABELS | null {
  const norm = label.toLowerCase().replace(/\s+/g, ' ');
  for (const [key, value] of Object.entries(CREATIVE_LABELS)) {
    if (value.toLowerCase() === norm) return key as keyof typeof CREATIVE_LABELS;
  }
  return null;
}

function splitLinks(value: string): string[] {
  return value.split(/\s*,\s+|\s+,\s*|\s+/).filter(Boolean);
}

/**
 * Splits a pasted reply into the brand and inspiration lines and the rest. The rest is what
 * the rules check; brand lines skip the rules so "Styles I like: Clean" is not read as a
 * vague word that needs a question.
 */
export function splitCreativeLines(text: string): { kit: CreativeKit | null; rest: string } {
  const kit: CreativeKit = { inspoLinks: [], styles: [], pastWorkLiked: [] };
  const rest: string[] = [];
  let found = false;
  for (const line of text.split(/\r?\n/)) {
    const m = LINE.exec(line);
    const key = m ? labelKey(m[1]!) : null;
    if (!m || !key) {
      rest.push(line);
      continue;
    }
    found = true;
    const value = m[2]!.trim();
    switch (key) {
      case 'brand':
        kit.brand = oneLine(value, 800);
        break;
      case 'brandPhotosLink':
        kit.brandPhotosLink = cleanLink(value) ?? undefined;
        break;
      case 'inspoLinks':
        kit.inspoLinks = cleanLinks(splitLinks(value));
        break;
      case 'pastWorkLiked':
        kit.pastWorkLiked = cleanLinks(splitLinks(value), MAX_PAST_WORK);
        break;
      case 'styles':
        kit.styles = value
          .split(/\s*,\s*/)
          .map((s) => oneLine(s, 40))
          .filter(Boolean)
          .slice(0, 8);
        break;
      case 'palette': {
        for (const part of value.split(/\s*,\s*/)) {
          const p = PALETTES.find((x) => x.name.toLowerCase() === part.trim().toLowerCase());
          if (p) kit.palette = p.id;
          else if (HEX.test(part.trim())) kit.customColour = part.trim().toLowerCase();
        }
        break;
      }
    }
  }
  return { kit: found ? kit : null, rest: rest.join('\n').trim() };
}

/** Newer answers win field by field; lists are replaced only when the newer one has items. */
export function mergeCreativeKits(
  older: CreativeKit | null | undefined,
  newer: CreativeKit | null | undefined,
): CreativeKit | null {
  if (!older && !newer) return null;
  const a = older ?? EMPTY_KIT;
  const b = newer ?? EMPTY_KIT;
  const merged: CreativeKit = {
    inspoLinks: b.inspoLinks.length > 0 ? b.inspoLinks : a.inspoLinks,
    styles: b.styles.length > 0 ? b.styles : a.styles,
    pastWorkLiked: b.pastWorkLiked.length > 0 ? b.pastWorkLiked : a.pastWorkLiked,
  };
  const brand = b.brand ?? a.brand;
  const brandPhotosLink = b.brandPhotosLink ?? a.brandPhotosLink;
  const palette = b.palette ?? a.palette;
  const customColour = b.customColour ?? a.customColour;
  if (brand) merged.brand = brand;
  if (brandPhotosLink) merged.brandPhotosLink = brandPhotosLink;
  if (palette) merged.palette = palette;
  if (customColour) merged.customColour = customColour;
  return merged;
}

/** Brand and inspiration found in all the client's messages, oldest first. */
export function creativeKitFromMessages(messages: readonly SourceMessage[]): CreativeKit | null {
  let kit: CreativeKit | null = null;
  for (const m of messages) kit = mergeCreativeKits(kit, splitCreativeLines(m.text).kit);
  return kit;
}

// ---------------------------------------------------------------- server-side checks

const LinkSchema = z
  .string()
  .max(300)
  .transform((v, ctx) => {
    const link = cleanLink(v);
    if (!link) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid link' });
      return z.NEVER;
    }
    return link;
  });

export const CreativeKitSchema = z.object({
  brand: z.string().trim().max(1500).optional(),
  brandPhotosLink: LinkSchema.optional(),
  inspoLinks: z.array(LinkSchema).max(MAX_LINKS).default([]),
  styles: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  palette: z.enum(PALETTES.map((p) => p.id) as [string, ...string[]]).optional(),
  customColour: z.string().regex(HEX).optional(),
  pastWorkLiked: z.array(LinkSchema).max(MAX_PAST_WORK).default([]),
});

export const PastWorkSchema = z.array(LinkSchema).max(MAX_PAST_WORK);

const DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

/** Bytes inside a base64 picture, or null when it is not a small jpeg/png/webp picture. */
export function imageDataUrlBytes(dataUrl: string): number | null {
  if (dataUrl.length > MAX_IMAGE_BYTES * 1.4 + 64) return null;
  const m = DATA_URL.exec(dataUrl);
  if (!m) return null;
  const b64 = m[2]!;
  const bytes = Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
  return bytes > 0 && bytes <= MAX_IMAGE_BYTES ? bytes : null;
}

export const UploadImageRequestSchema = z.object({
  kind: z.enum(['brand', 'inspo']),
  dataUrl: z.string().min(30).max(Math.ceil(MAX_IMAGE_BYTES * 1.4) + 64),
});

/** Look-and-feel questions the "Drop your inspos" section already asks on the client page. */
const COVERED_BY_INSPOS = new Set(['sq-design-reference', 'sq-style-reference']);

/** The questions to show and send, without the ones the inspos section already covers. */
export function withoutInspoQuestions<T extends { id: string }>(questions: readonly T[]): T[] {
  return questions.filter((q) => !COVERED_BY_INSPOS.has(q.id));
}
