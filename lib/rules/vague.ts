import type { VagueSpan } from '../types';

export const VAGUE_WORDS: readonly string[] = [
  'modern',
  'simple',
  'clean',
  'ASAP',
  'quickly',
  'soon',
  'nice',
  'user-friendly',
  'flexible',
  'professional',
  'beautiful',
  'minimal',
  'a few',
  'some',
  'etc',
  'whenever',
  'flexible budget',
  'jaldi',
  // Hinglish and Hindi vague words
  'jaldi se',
  'jitna jaldi',
  'turant',
  'accha',
  'achha',
  'acha',
  'sundar',
  'badhiya',
  'mast',
  'ekdum',
  'attractive',
  'stylish',
  'premium',
  'अच्छा',
  'सुंदर',
  'जल्दी',
  'सिंपल',
  'मॉडर्न',
] as const;

const SORTED_VAGUE_WORDS = [...VAGUE_WORDS].sort((a, b) => b.length - a.length);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPhraseRegex(phrase: string): RegExp {
  const parts = phrase.trim().split(/\s+/).map(escapeRegex);
  const body = parts.join('\\s+');
  return new RegExp(`(?<![A-Za-z0-9_])${body}(?![A-Za-z0-9_])`, 'gi');
}

export function findVague(request: string): VagueSpan[] {
  if (!request) {
    return [];
  }

  const occupied = new Uint8Array(request.length);
  const spans: VagueSpan[] = [];

  for (const phrase of SORTED_VAGUE_WORDS) {
    const regex = buildPhraseRegex(phrase);
    let match: RegExpExecArray | null;

    while ((match = regex.exec(request)) !== null) {
      const start = match.index;
      const end = start + match[0].length;

      let overlaps = false;
      for (let i = start; i < end; i++) {
        if (occupied[i] === 1) {
          overlaps = true;
          break;
        }
      }

      if (!overlaps) {
        for (let i = start; i < end; i++) {
          occupied[i] = 1;
        }
        spans.push({
          start,
          end,
          word: match[0],
        });
      }
    }
  }

  return spans.sort((a, b) => a.start - b.start);
}

export function containsVagueWord(text: string): string | null {
  const spans = findVague(text);
  return spans[0]?.word ?? null;
}

// Words that only say "fast". They make a deadline unclear, but not the purpose,
// pages or features that happen to sit in the same sentence ("website for my cafe asap").
const TIMING_WORDS = new Set(
  ['asap', 'quickly', 'soon', 'whenever', 'jaldi', 'jaldi se', 'jitna jaldi', 'turant', 'जल्दी'].map(
    (w) => w.toLowerCase(),
  ),
);

/** Like containsVagueWord, but ignores timing words unless the decision is the deadline. */
export function containsVagueWordFor(text: string, decision: string): string | null {
  const spans = findVague(text);
  const hit = spans.find((s) => decision === 'deadline' || !TIMING_WORDS.has(s.word.toLowerCase()));
  return hit?.word ?? null;
}
