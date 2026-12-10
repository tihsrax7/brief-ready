import { z } from 'zod';
import type { DecisionKey, QuestionLanguage, SmartQuestion } from './types';

/**
 * Client answer link. The questions travel inside the link itself (after "#", which
 * browsers never send to a server), so there is no database and nothing is stored.
 * The client taps or types answers and sends them back on WhatsApp or by copy-paste;
 * the freelancer pastes that reply into BriefReady like any other client reply.
 */

export const MAX_LINK_QUESTIONS = 5;

const DecisionSchema = z.enum([
  'purpose',
  'pages',
  'features',
  'content_owner',
  'deadline',
  'budget',
  'hosting_domain',
  'done_criteria',
]);

const PayloadSchema = z.object({
  v: z.literal(1),
  l: z.enum(['en', 'hinglish']),
  p: z.string().max(120).optional(),
  f: z.string().max(80).optional(),
  q: z
    .array(
      z.object({
        d: DecisionSchema,
        t: z.string().min(1).max(400),
        o: z.array(z.string().min(1).max(80)).max(4).optional(),
      }),
    )
    .min(1)
    .max(MAX_LINK_QUESTIONS),
});

export type AnswerLinkPayload = z.infer<typeof PayloadSchema>;

export type ClientAnswer = { choice?: string; text?: string };

/** Labels that the rules understand when the reply comes back ("Deadline: 20 Dec"). */
export const ANSWER_LABELS: Record<DecisionKey, string> = {
  purpose: 'Purpose',
  pages: 'Pages',
  features: 'Features',
  content_owner: 'Content',
  deadline: 'Deadline',
  budget: 'Budget',
  hosting_domain: 'Hosting and domain',
  done_criteria: 'Done when',
};

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(data: string): string {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function buildAnswerPayload(
  questions: SmartQuestion[],
  options: { language?: QuestionLanguage; projectTitle?: string; freelancerName?: string } = {},
): AnswerLinkPayload {
  const sorted = [...questions].sort((a, b) => a.priority - b.priority).slice(0, MAX_LINK_QUESTIONS);
  return {
    v: 1,
    l: options.language === 'hinglish' ? 'hinglish' : 'en',
    ...(options.projectTitle ? { p: options.projectTitle.slice(0, 120) } : {}),
    ...(options.freelancerName ? { f: options.freelancerName.slice(0, 80) } : {}),
    q: sorted.map((q) => ({
      d: q.decision,
      t: q.text.slice(0, 400),
      ...(q.options && q.options.length > 0 ? { o: q.options.slice(0, 4).map((o) => o.slice(0, 80)) } : {}),
    })),
  };
}

export function encodeAnswerPayload(payload: AnswerLinkPayload): string {
  return toBase64Url(JSON.stringify(payload));
}

/** Reads a link hash ("#a=..."). Returns null for anything broken or tampered with. */
export function decodeAnswerPayload(hash: string): AnswerLinkPayload | null {
  const m = /(?:^#?|&)a=([A-Za-z0-9_-]+)/.exec(hash);
  if (!m || m[1]!.length > 8000) return null;
  try {
    const parsed = PayloadSchema.safeParse(JSON.parse(fromBase64Url(m[1]!)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function answerLinkUrl(origin: string, payload: AnswerLinkPayload): string {
  return `${origin.replace(/\/$/, '')}/answer#a=${encodeAnswerPayload(payload)}`;
}

/**
 * The reply the client sends back. One line per answered question, led by a plain label
 * so BriefReady's rules can file it ("Budget: 25k", "Deadline: 20 Dec"). Question text is
 * left out on purpose: its words ("online payment", "WhatsApp") are not the client's.
 */
export function formatClientAnswers(payload: AnswerLinkPayload, answers: ClientAnswer[]): string {
  const lines: string[] = [];
  payload.q.forEach((q, i) => {
    const a = answers[i];
    const choice = a?.choice?.trim();
    const text = a?.text?.trim().replace(/\s+/g, ' ');
    if (!choice && !text) return;
    const body = [choice, text].filter(Boolean).join('. ');
    lines.push(`${ANSWER_LABELS[q.d]}: ${body}.`.replace(/\.\.$/, '.'));
  });
  return lines.join('\n');
}

/** WhatsApp share link with the text filled in; the client picks the chat. */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** The message the freelancer sends with the link. */
export function linkInviteText(url: string, language: QuestionLanguage, count: number): string {
  return language === 'hinglish'
    ? `Quote final karne se pehle bas ${count} chhote sawaal hain. Is link pe 1 minute mein jawab de dijiye: ${url}`
    : `Before I finalise the quote, I have ${count} quick questions. You can answer them here in about a minute: ${url}`;
}
